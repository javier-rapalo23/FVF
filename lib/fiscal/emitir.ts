import { Prisma, type Cai } from "@prisma/client";

import type { UsuarioActivo } from "@/lib/acceso";
import { tiene, veSucursal } from "@/lib/permisos";
import { diaDelNegocio } from "@/lib/fecha";
import { prisma } from "@/lib/prisma";
import { ErrorVenta } from "@/lib/ventas/tipos";

import { registrarEnBitacora } from "./bitacora";
import { TIPO_POR_ORIGEN } from "./catalogos";
import { desgloseATexto, evaluarCai } from "./calculos";
import {
  faltantesEmisor,
  leerConfiguracionFiscal,
  type Configuracion,
} from "./configuracion";
import {
  armarFactura,
  cargarVentaParaFactura,
  completarSnapshot,
  datosParaEvaluar,
  numeroDeCai,
  type Adquiriente,
  type VentaParaFactura,
} from "./factura";
import type { EstadoFiscalVenta, VistaPreviaEmision } from "./tipos";

/**
 * La emisión hace cola en el bloqueo del CAI: varias cajas pueden emitir a la
 * vez (FIS-NUM-09). Todo lo que no necesita el bloqueo se arma antes.
 */
const OPCIONES_TRANSACCION = { maxWait: 10_000, timeout: 20_000 };

const TIPO = TIPO_POR_ORIGEN.venta;

export type OpcionesEmision = {
  /** Solo en modo talonario: el número impreso en el papel. */
  correlativo: number | null;
  ordenCompraExenta: string | null;
  /** Solo si la venta no tiene cliente. */
  adquiriente: Adquiriente | null;
};

// ------------------------------------------------------------- Validación

function invalido(mensaje: string): never {
  throw new ErrorVenta("PAYLOAD_INVALIDO", 400, mensaje);
}

export function validarPayloadEmision(crudo: unknown): OpcionesEmision {
  const p = (typeof crudo === "object" && crudo !== null ? crudo : {}) as Record<
    string,
    unknown
  >;

  let correlativo: number | null = null;
  if (p.correlativo !== null && p.correlativo !== undefined && p.correlativo !== "") {
    const numero = Number(p.correlativo);
    if (!Number.isInteger(numero) || numero < 1 || numero > 99_999_999) {
      throw new ErrorVenta("NUMERO_INVALIDO", 400, "El número del talonario no es válido.");
    }
    correlativo = numero;
  }

  const limpio = (valor: unknown, max: number, campo: string): string | null => {
    if (valor === null || valor === undefined) return null;
    if (typeof valor !== "string") invalido(`"${campo}" debe ser texto.`);
    const texto = valor.trim().replace(/\s+/g, " ");
    if (texto.length > max) invalido(`"${campo}" admite hasta ${max} caracteres.`);
    return texto || null;
  };

  const ordenCompraExenta = limpio(p.ordenCompraExenta, 50, "ordenCompraExenta");

  let adquiriente: Adquiriente | null = null;
  if (typeof p.adquiriente === "object" && p.adquiriente !== null) {
    const a = p.adquiriente as Record<string, unknown>;
    const nombre = limpio(a.nombre, 120, "adquiriente.nombre");
    const rtnCrudo = limpio(a.rtn, 20, "adquiriente.rtn");
    let rtn: string | null = null;
    if (rtnCrudo) {
      rtn = rtnCrudo.replace(/[\s-]/g, "");
      if (!/^\d{14}$/.test(rtn)) invalido("El RTN lleva 14 dígitos.");
    }
    if (rtn && !nombre) invalido("Con RTN hay que escribir el nombre o la razón social.");
    if (nombre) adquiriente = { nombre, rtn };
  }

  return { correlativo, ordenCompraExenta, adquiriente };
}

// ---------------------------------------------------------- Precondiciones

/** FIS-EMI-01/02: facturación encendida, permiso y venta visible para el usuario. */
async function precondiciones(
  usuario: UsuarioActivo,
  ventaId: number,
): Promise<{ configuracion: Configuracion; venta: VentaParaFactura }> {
  const configuracion = await leerConfiguracionFiscal();
  if (!configuracion.facturacionActiva) {
    throw new ErrorVenta(
      "FISCAL_DESACTIVADA",
      409,
      "La facturación fiscal está apagada. Se enciende en Facturación.",
    );
  }
  // Permiso `fiscal.emitir` del rol (FIS-PER-02).
  if (!tiene(usuario, "fiscal.emitir")) {
    throw new ErrorVenta("SIN_PERMISO", 403, "Tu usuario no tiene permiso para emitir facturas.");
  }

  const faltan = faltantesEmisor(configuracion);
  if (faltan.length > 0) {
    throw new ErrorVenta(
      "FISCAL_DESACTIVADA",
      409,
      `Faltan datos del emisor para facturar: ${faltan.join(", ")}.`,
    );
  }

  const venta = await cargarVentaParaFactura(ventaId);
  // Sin alcance a todas las sucursales, solo factura las de la suya: las mismas que puede ver.
  if (!venta || !veSucursal(usuario, venta.sucursalId)) {
    throw new ErrorVenta("VENTA_NO_ENCONTRADA", 404, "La venta no existe.");
  }
  if (venta.anulada) {
    throw new ErrorVenta("VENTA_ANULADA", 409, "La venta está anulada: no se puede facturar.");
  }
  if (venta.documentoFiscal) {
    throw new ErrorVenta(
      "FACTURA_YA_EMITIDA",
      409,
      `La venta ya tiene la factura ${venta.documentoFiscal.numeroCompleto}.`,
      { documentoId: venta.documentoFiscal.id, numero: venta.documentoFiscal.numeroCompleto },
    );
  }

  return { configuracion, venta };
}

function sinCai(): never {
  throw new ErrorVenta("SIN_CAI", 409, "No hay un CAI activo para facturas.");
}

/** Correlativo a usar, según el modo del CAI (FIS-NUM-05/06). */
function correlativoSegunModo(cai: Cai, siguiente: number, tecleado: number | null): number {
  if (cai.modo === "SISTEMA") return siguiente;

  if (tecleado === null) {
    throw new ErrorVenta(
      "NUMERO_INVALIDO",
      400,
      "El CAI de facturas es de talonario: escribí el número impreso en el papel.",
    );
  }
  if (tecleado < cai.rangoDesde || tecleado > cai.rangoHasta) {
    throw new ErrorVenta(
      "NUMERO_INVALIDO",
      400,
      `El número tiene que estar entre ${cai.rangoDesde} y ${cai.rangoHasta}.`,
    );
  }
  return tecleado;
}

// ------------------------------------------------------------ Vista previa

/**
 * Qué pasaría al emitir: próximo número o el motivo por el que no se puede.
 * Lee el CAI sin bloquearlo y no consume números (FIS-PRV-01).
 */
export async function vistaPreviaEmision(
  usuario: UsuarioActivo,
  ventaId: number,
): Promise<VistaPreviaEmision> {
  const { configuracion, venta } = await precondiciones(usuario, ventaId);
  const armada = armarFactura(venta, configuracion);
  const vista: VistaPreviaEmision = {
    motivo: null,
    proximoNumero: null,
    modo: null,
    rango: null,
    cliente: venta.cliente ? { nombre: venta.cliente.nombre, rtn: venta.cliente.rtn } : null,
    desglose: desgloseATexto(armada.desglose),
  };

  const cai = await prisma.cai.findUnique({ where: { tipoActivo: TIPO } });
  if (!cai) return { ...vista, motivo: "No hay un CAI activo para facturas." };

  const evaluacion = evaluarCai(datosParaEvaluar(cai), diaDelNegocio());
  vista.modo = cai.modo;
  vista.rango = { desde: cai.rangoDesde, hasta: cai.rangoHasta };
  if (!evaluacion.puedeEmitir) return { ...vista, motivo: evaluacion.motivo };
  if (cai.modo === "SISTEMA" && evaluacion.siguienteCorrelativo !== null) {
    vista.proximoNumero = numeroDeCai(cai, evaluacion.siguienteCorrelativo);
  }
  return vista;
}

/** En talonario, avisa antes de guardar si el número ya se usó (FIS-NUM-06). */
export async function numeroTalonarioUsado(correlativo: number): Promise<string | null> {
  const cai = await prisma.cai.findUnique({ where: { tipoActivo: TIPO }, select: { id: true } });
  if (!cai) return null;
  const usado = await prisma.documentoFiscal.findUnique({
    where: { caiId_correlativo: { caiId: cai.id, correlativo } },
    select: { numeroCompleto: true },
  });
  return usado?.numeroCompleto ?? null;
}

// ---------------------------------------------------------------- Emisión

/**
 * Emite la factura de una venta (estandar-fiscal.md §6). El correlativo sale
 * de la fila del CAI bloqueada con SELECT … FOR UPDATE en la misma
 * transacción que crea el documento: si algo falla, el rollback devuelve el
 * contador y el número no se consume (FIS-NUM-03).
 */
export async function emitirFacturaDeVenta(
  usuario: UsuarioActivo,
  ventaId: number,
  opciones: OpcionesEmision,
): Promise<{ documentoId: number; numero: string }> {
  const { configuracion, venta } = await precondiciones(usuario, ventaId);

  // Armado fuera del bloqueo (FIS-NUM-09). El adquiriente escrito a mano solo
  // aplica a una venta sin cliente: si tiene, se factura a ese cliente.
  const armada = armarFactura(venta, configuracion, {
    adquiriente: venta.cliente ? null : opciones.adquiriente,
    ordenCompraExenta: opciones.ordenCompraExenta,
  });

  const activo = await prisma.cai.findUnique({ where: { tipoActivo: TIPO }, select: { id: true } });
  if (!activo) sinCai();

  try {
    return await prisma.$transaction(async (tx) => {
      // 1. Bloqueo del CAI: las demás emisiones esperan acá su turno.
      await tx.$queryRaw`SELECT "id" FROM "Cai" WHERE "id" = ${activo.id} FOR UPDATE`;
      const cai = await tx.cai.findUnique({ where: { id: activo.id } });
      // Pudo haberse desactivado mientras se esperaba el bloqueo.
      if (!cai || cai.tipoActivo !== TIPO) sinCai();

      // 2. Bloqueo de la venta: una anulación simultánea espera o se ve acá.
      const [fila] = await tx.$queryRaw<{ anulada: boolean }[]>`
        SELECT "anulada" FROM "Venta" WHERE "id" = ${venta.id} FOR UPDATE`;
      if (!fila || fila.anulada) {
        throw new ErrorVenta("VENTA_ANULADA", 409, "La venta está anulada: no se puede facturar.");
      }
      const previo = await tx.documentoFiscal.findUnique({
        where: { ventaId: venta.id },
        select: { numeroCompleto: true },
      });
      if (previo) {
        throw new ErrorVenta(
          "FACTURA_YA_EMITIDA",
          409,
          `La venta ya tiene la factura ${previo.numeroCompleto}.`,
        );
      }

      // 3. Con la fila bloqueada: ¿se puede emitir hoy? (FIS-EMI-05)
      const emitidoEn = new Date();
      const evaluacion = evaluarCai(datosParaEvaluar(cai), diaDelNegocio(emitidoEn));
      if (!evaluacion.puedeEmitir || evaluacion.siguienteCorrelativo === null) {
        throw new ErrorVenta("CAI_NO_EMITE", 409, evaluacion.motivo ?? "El CAI no puede emitir.");
      }
      const correlativo = correlativoSegunModo(
        cai,
        evaluacion.siguienteCorrelativo,
        opciones.correlativo,
      );

      const snapshot = completarSnapshot(armada, cai, correlativo, emitidoEn, usuario.nombre);
      const d = armada.desglose;

      const documento = await tx.documentoFiscal.create({
        data: {
          caiId: cai.id,
          tipoDocumento: TIPO,
          correlativo,
          numeroCompleto: snapshot.numero,
          fechaOperacion: new Date(`${snapshot.fechaOperacion}T00:00:00.000Z`),
          emitidoEn,
          emitidoPorId: usuario.id,
          ventaId: venta.id,
          total: d.total,
          importeExento: d.exento,
          importeExonerado: d.exonerado,
          importeGravado15: d.gravado15,
          isv15: d.isv15,
          importeGravado18: d.gravado18,
          isv18: d.isv18,
          ordenCompraExenta: snapshot.ordenCompraExenta,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          formatoVersion: snapshot.formatoVersion,
        },
        select: { id: true },
      });

      // En talonario los números llegan desordenados: el contador queda en el
      // mayor usado para no volver a ofrecer uno ya emitido (FIS-NUM-07).
      await tx.cai.update({
        where: { id: cai.id },
        data: { ultimoCorrelativo: Math.max(cai.ultimoCorrelativo, correlativo) },
      });

      await registrarEnBitacora(tx, {
        accion: "emision",
        usuarioId: usuario.id,
        documentoId: documento.id,
        caiId: cai.id,
        detalle: {
          numero: snapshot.numero,
          ventaId: venta.id,
          total: snapshot.desglose.total,
          modo: cai.modo,
        },
      });

      return { documentoId: documento.id, numero: snapshot.numero };
    }, OPCIONES_TRANSACCION);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const objetivo = JSON.stringify(error.meta?.target ?? "");
      if (objetivo.includes("ventaId")) {
        throw new ErrorVenta("FACTURA_YA_EMITIDA", 409, "La venta ya tiene factura.");
      }
      throw new ErrorVenta(
        "NUMERO_USADO",
        409,
        "Ese número de factura ya está emitido. Revisá el talonario.",
      );
    }
    throw error;
  }
}

// --------------------------------------------------------- Tras el cobro

/**
 * Lo que la caja necesita saber después de cobrar una venta online. En modo
 * automático intenta emitir; si no puede, la venta queda pendiente y el motivo
 * se muestra (FIS-PRV-03). La venta ya está registrada: un fallo fiscal nunca
 * la deshace.
 *
 * Devuelve `undefined` con la facturación apagada.
 */
export async function estadoFiscalTrasCobro(
  usuario: UsuarioActivo,
  ventaId: number,
): Promise<EstadoFiscalVenta | undefined> {
  const configuracion = await leerConfiguracionFiscal();
  if (!configuracion.facturacionActiva) return undefined;

  const existente = await prisma.documentoFiscal.findUnique({
    where: { ventaId },
    select: { id: true, numeroCompleto: true },
  });
  if (existente) {
    return { estado: "EMITIDA", documentoId: existente.id, numero: existente.numeroCompleto };
  }

  const puedeEmitir = tiene(usuario, "fiscal.emitir");
  if (configuracion.modoEmision === "A_PEDIDO") return { estado: "SIN_EMITIR", puedeEmitir };
  if (!puedeEmitir) {
    return {
      estado: "PENDIENTE",
      puedeEmitir,
      motivo: "Tu usuario no emite facturas: queda pendiente para alguien con ese permiso.",
    };
  }

  try {
    const emitida = await emitirFacturaDeVenta(usuario, ventaId, {
      correlativo: null,
      ordenCompraExenta: null,
      adquiriente: null,
    });
    return { estado: "EMITIDA", ...emitida };
  } catch (error) {
    if (error instanceof ErrorVenta) {
      if (error.codigo === "FACTURA_YA_EMITIDA") return estadoFiscalTrasCobro(usuario, ventaId);
      return { estado: "PENDIENTE", puedeEmitir, motivo: error.message };
    }
    console.error("[fiscal] la emisión automática falló", error);
    return {
      estado: "PENDIENTE",
      puedeEmitir,
      motivo: "No se pudo emitir la factura. La venta quedó registrada: emitila desde su detalle.",
    };
  }
}

