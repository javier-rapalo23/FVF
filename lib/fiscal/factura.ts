import type { Cai } from "@prisma/client";

import { textoCantidad, textoMonto } from "@/lib/calculos";
import { diaDelNegocio } from "@/lib/fecha";
import { prisma } from "@/lib/prisma";

import { FORMA_PAGO, FORMATO_VERSION, type TipoDocumento } from "./catalogos";
import { desgloseIsv, numeroFiscal, type Desglose } from "./calculos";
import type { Configuracion } from "./configuracion";
import type { ClienteFactura, LineaFactura, SnapshotFactura } from "./tipos";

/** Todo lo que hace falta de una venta para facturarla. */
export async function cargarVentaParaFactura(ventaId: number) {
  return prisma.venta.findUnique({
    where: { id: ventaId },
    select: {
      id: true,
      fecha: true,
      total: true,
      metodoPago: true,
      anulada: true,
      sucursalId: true,
      sucursal: { select: { nombre: true } },
      usuario: { select: { nombre: true } },
      cliente: {
        select: {
          nombre: true,
          rtn: true,
          direccion: true,
          telefono: true,
          constanciaExonerado: true,
          registroSag: true,
        },
      },
      detalles: {
        select: {
          cantidad: true,
          precioUnitario: true,
          subtotal: true,
          producto: { select: { nombre: true, unidadVenta: true, clasificacionFiscal: true } },
        },
        orderBy: { id: "asc" },
      },
      documentoFiscal: { select: { id: true, numeroCompleto: true } },
    },
  });
}

export type VentaParaFactura = NonNullable<Awaited<ReturnType<typeof cargarVentaParaFactura>>>;

/** Adquiriente escrito al emitir, solo si la venta no tiene cliente. */
export type Adquiriente = { nombre: string; rtn: string | null };

export type FacturaArmada = {
  /** Snapshot sin número ni CAI: eso se completa con la fila del CAI bloqueada. */
  base: Omit<SnapshotFactura, "numero" | "cai" | "fechaEmision" | "emitidoEn" | "emitidoPor">;
  desglose: Desglose;
};

/**
 * Arma la factura de una venta. Lo usan la vista previa y la emisión, así lo
 * que se ve antes de emitir es lo que se imprime (FIS-SNP-05).
 *
 * El precio de góndola ya trae el ISV: todas las líneas van con ISV incluido.
 * La clasificación es la del producto al emitir, o la por omisión.
 */
export function armarFactura(
  venta: VentaParaFactura,
  configuracion: Configuracion,
  opciones: { adquiriente?: Adquiriente | null; ordenCompraExenta?: string | null } = {},
): FacturaArmada {
  const lineas: LineaFactura[] = venta.detalles.map((detalle) => ({
    descripcion: detalle.producto.nombre,
    unidadVenta: detalle.producto.unidadVenta,
    cantidad: textoCantidad(detalle.cantidad),
    precioUnitario: textoMonto(detalle.precioUnitario),
    subtotal: textoMonto(detalle.subtotal),
    clasificacion: detalle.producto.clasificacionFiscal ?? configuracion.clasificacionPorOmision,
  }));

  const desglose = desgloseIsv(
    lineas.map((linea) => ({
      monto: linea.subtotal,
      clasificacion: linea.clasificacion,
      isvIncluido: true,
    })),
    venta.total,
  );

  const cliente: ClienteFactura = venta.cliente
    ? {
        nombre: venta.cliente.nombre,
        rtn: venta.cliente.rtn,
        direccion: venta.cliente.direccion,
        telefono: venta.cliente.telefono,
        constanciaExonerado: venta.cliente.constanciaExonerado,
        registroSag: venta.cliente.registroSag,
      }
    : {
        nombre: opciones.adquiriente?.nombre || "Consumidor final",
        rtn: opciones.adquiriente?.rtn ?? null,
        direccion: null,
        telefono: null,
        constanciaExonerado: null,
        registroSag: null,
      };

  return {
    desglose,
    base: {
      formatoVersion: FORMATO_VERSION,
      tipoDocumento: "factura",
      fechaOperacion: diaDelNegocio(venta.fecha),
      empresa: {
        razonSocial: configuracion.razonSocial ?? "",
        nombreComercial: configuracion.nombreComercial,
        rtn: configuracion.rtn ?? "",
        direccion: configuracion.direccion ?? "",
        telefono: configuracion.telefono,
        correo: configuracion.correo,
      },
      cliente,
      ordenCompraExenta: opciones.ordenCompraExenta ?? null,
      lineas,
      desglose: {
        exento: textoMonto(desglose.exento),
        exonerado: textoMonto(desglose.exonerado),
        gravado15: textoMonto(desglose.gravado15),
        isv15: textoMonto(desglose.isv15),
        gravado18: textoMonto(desglose.gravado18),
        isv18: textoMonto(desglose.isv18),
        total: textoMonto(desglose.total),
      },
      formaPago: FORMA_PAGO[venta.metodoPago],
      sucursal: venta.sucursal.nombre,
      cajero: venta.usuario.nombre,
      controlInterno: `V-${String(venta.id).padStart(6, "0")}`,
    },
  };
}

/** Número completo de un correlativo del CAI. */
export function numeroDeCai(
  cai: Pick<Cai, "codigoEstablecimiento" | "codigoPuntoEmision" | "codigoTipoDocumento">,
  correlativo: number,
): string {
  return numeroFiscal(
    cai.codigoEstablecimiento,
    cai.codigoPuntoEmision,
    cai.codigoTipoDocumento,
    correlativo,
  );
}

/** Completa el snapshot con lo que se decide con el CAI bloqueado. */
export function completarSnapshot(
  armada: FacturaArmada,
  cai: Cai,
  correlativo: number,
  emitidoEn: Date,
  emitidoPor: string,
  tipoDocumento: TipoDocumento = "factura",
): SnapshotFactura {
  return {
    ...armada.base,
    tipoDocumento,
    numero: numeroDeCai(cai, correlativo),
    cai: {
      codigo: cai.codigo,
      rangoDesde: numeroDeCai(cai, cai.rangoDesde),
      rangoHasta: numeroDeCai(cai, cai.rangoHasta),
      fechaLimite: cai.fechaLimite.toISOString().slice(0, 10),
      modo: cai.modo,
    },
    fechaEmision: diaDelNegocio(emitidoEn),
    emitidoEn: emitidoEn.toISOString(),
    emitidoPor,
  };
}

/** `Cai` de Prisma → datos de `evaluarCai`. */
export function datosParaEvaluar(cai: Cai) {
  return {
    estado: cai.estado,
    rangoDesde: cai.rangoDesde,
    rangoHasta: cai.rangoHasta,
    ultimoCorrelativo: cai.ultimoCorrelativo,
    fechaLimite: cai.fechaLimite.toISOString().slice(0, 10),
    alertaPorcentaje: cai.alertaPorcentaje,
    alertaDiasPrevios: cai.alertaDiasPrevios,
  };
}
