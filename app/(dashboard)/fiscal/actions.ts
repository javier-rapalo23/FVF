"use server";

import type { ClasificacionFiscal, ModoCai, ModoEmision, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { exigirAdministrador } from "@/lib/acceso";
import { esDiaValido, diaDelNegocio } from "@/lib/fecha";
import { registrarEnBitacora } from "@/lib/fiscal/bitacora";
import {
  CLASIFICACIONES,
  ETIQUETA_TIPO_DOCUMENTO,
  TIPOS_HABILITADOS,
  type TipoDocumento,
} from "@/lib/fiscal/catalogos";
import { faltantesEmisor, leerConfiguracionFiscal } from "@/lib/fiscal/configuracion";
import { campoDuplicado, leerFormulario, type EstadoFormulario } from "@/lib/formulario";
import { prisma } from "@/lib/prisma";

const MODOS_EMISION = ["AUTOMATICA", "A_PEDIDO"] as const satisfies readonly ModoEmision[];
const MODOS_CAI = ["SISTEMA", "TALONARIO"] as const satisfies readonly ModoCai[];

async function administradorId(): Promise<number> {
  const usuario = await exigirAdministrador();
  return Number(usuario.id);
}

function revalidarFiscal() {
  revalidatePath("/fiscal", "layout");
  revalidatePath("/caja", "layout");
  revalidatePath("/productos", "layout");
  revalidatePath("/clientes", "layout");
}

// ----------------------------------------------------------- Configuración

/**
 * Guarda la configuración fiscal, incluido el interruptor. Encender exige los
 * datos del emisor que la factura imprime. Apagar no borra nada: lo emitido
 * se sigue viendo y reimprimiendo.
 */
export async function guardarConfiguracion(
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const usuarioId = await administradorId();

  const f = leerFormulario(datos);
  const nueva = {
    facturacionActiva: f.booleano("facturacionActiva"),
    modoEmision: f.opcion("modoEmision", MODOS_EMISION),
    cajeroPuedeEmitir: f.booleano("cajeroPuedeEmitir"),
    clasificacionPorOmision: f.opcion<ClasificacionFiscal>(
      "clasificacionPorOmision",
      CLASIFICACIONES,
    ),
    razonSocial: f.textoOpcional("razonSocial", { max: 120 }),
    nombreComercial: f.textoOpcional("nombreComercial", { max: 120 }),
    rtn: f.rtn("rtn"),
    direccion: f.textoOpcional("direccion", { max: 250 }),
    telefono: f.textoOpcional("telefono", { max: 30 }),
    correo: f.correo("correo"),
  };

  const anterior = await leerConfiguracionFiscal();
  const faltan = nueva.facturacionActiva ? faltantesEmisor({ ...anterior, ...nueva }) : [];
  for (const campo of ["razonSocial", "rtn", "direccion"] as const) {
    if (nueva.facturacionActiva && !nueva[campo]) f.fallar(campo, "Obligatorio para facturar.");
  }
  if (!f.valido) {
    return f.estado(
      faltan.length > 0 ? `Para encender la facturación faltan: ${faltan.join(", ")}.` : null,
    );
  }

  const activadaEn =
    nueva.facturacionActiva && !anterior.facturacionActiva ? new Date() : anterior.activadaEn;

  // Solo lo que cambió, con su valor anterior: es lo que se audita.
  const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
  for (const [campo, valor] of Object.entries(nueva)) {
    const previo = anterior[campo as keyof typeof nueva];
    if (previo !== valor) cambios[campo] = { antes: previo, despues: valor };
  }

  await prisma.$transaction(async (tx) => {
    await tx.configuracionFiscal.upsert({
      where: { id: 1 },
      update: { ...nueva, activadaEn },
      create: { id: 1, ...nueva, activadaEn },
    });
    if (Object.keys(cambios).length > 0) {
      await registrarEnBitacora(tx, {
        accion: "configuracion",
        usuarioId,
        detalle: cambios as Prisma.InputJsonValue,
      });
    }
  });

  revalidarFiscal();
  return {
    error: null,
    errores: {},
    exito:
      "facturacionActiva" in cambios
        ? nueva.facturacionActiva
          ? "Facturación fiscal encendida."
          : "Facturación fiscal apagada. Lo ya emitido se conserva."
        : "Configuración guardada.",
  };
}

// --------------------------------------------------------------------- CAI

/** Campos que forman la numeración: con documentos emitidos no se tocan (FIS-CAI-04). */
const CAMPOS_NUMERACION = [
  "codigo",
  "codigoEstablecimiento",
  "codigoPuntoEmision",
  "codigoTipoDocumento",
  "rangoDesde",
  "rangoHasta",
] as const;

function leerCai(datos: FormData) {
  const f = leerFormulario(datos);

  const codigo = f.texto("codigo", { max: 50 }).toUpperCase().replace(/\s+/g, "");
  if (codigo && codigo.length < 4) f.fallar("codigo", "Mínimo 4 caracteres.");
  else if (codigo && !/^[A-Z0-9-]+$/.test(codigo)) f.fallar("codigo", "Solo letras, números y guiones.");

  const digitos = (campo: string, largo: number) => {
    const valor = f.texto(campo, { max: largo });
    if (valor && !new RegExp(`^\\d{${largo}}$`).test(valor)) {
      f.fallar(campo, `Exactamente ${largo} dígitos.`);
    }
    return valor;
  };

  const rangoDesde = f.entero("rangoDesde", { min: 1 });
  const rangoHasta = f.entero("rangoHasta", { min: 1 });
  if (rangoHasta > 99_999_999) f.fallar("rangoHasta", "Máximo 99999999 (8 dígitos).");
  if (Number.isInteger(rangoDesde) && Number.isInteger(rangoHasta) && rangoHasta < rangoDesde) {
    f.fallar("rangoHasta", "Tiene que ser mayor o igual al inicio del rango.");
  }

  const fechaLimite = f.texto("fechaLimite", { max: 10 });
  if (fechaLimite && !esDiaValido(fechaLimite)) f.fallar("fechaLimite", "Fecha inválida.");

  const alertaPorcentaje = f.entero("alertaPorcentaje", { min: 1 });
  if (alertaPorcentaje > 100) f.fallar("alertaPorcentaje", "Entre 1 y 100.");
  const alertaDiasPrevios = f.entero("alertaDiasPrevios", { min: 0 });
  if (alertaDiasPrevios > 365) f.fallar("alertaDiasPrevios", "Entre 0 y 365.");

  const cai = {
    codigo,
    codigoEstablecimiento: digitos("codigoEstablecimiento", 3),
    codigoPuntoEmision: digitos("codigoPuntoEmision", 3),
    codigoTipoDocumento: digitos("codigoTipoDocumento", 2),
    rangoDesde,
    rangoHasta,
    fechaLimite,
    modo: f.opcion("modo", MODOS_CAI),
    alertaPorcentaje,
    alertaDiasPrevios,
    notas: f.textoLargo("notas"),
  };
  return { f, cai };
}

/**
 * Alta (`id` null) o corrección de un CAI. Se usa enlazada con `.bind`.
 *
 * - Alta: si ya hay un CAI de ese tipo sin documentos, se rechaza: se corrige
 *   el existente (FIS-CAI-03). Si no, desactiva el activo del mismo tipo en
 *   la misma transacción (FIS-CAI-02).
 * - Corrección: con documentos emitidos la numeración queda fija
 *   (FIS-CAI-04); sin documentos, corregirla reinicia el contador (FIS-CAI-05).
 */
export async function guardarCai(
  id: number | null,
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const usuarioId = await administradorId();
  const { f, cai } = leerCai(datos);
  const tipo =
    id === null ? f.opcion<TipoDocumento>("tipoDocumento", TIPOS_HABILITADOS) : null;

  if (id === null && cai.fechaLimite && cai.fechaLimite < diaDelNegocio()) {
    f.fallar("fechaLimite", "La fecha límite ya pasó.");
  }
  if (!f.valido) return f.estado();

  const fechaLimite = new Date(`${cai.fechaLimite}T00:00:00.000Z`);

  try {
    if (id === null && tipo) {
      const sinUsar = await prisma.cai.findFirst({
        where: { tipoDocumento: tipo, documentos: { none: {} } },
        select: { id: true, codigo: true },
      });
      if (sinUsar) {
        return f.estado(
          `Ya hay un CAI de ${ETIQUETA_TIPO_DOCUMENTO[tipo].toLowerCase()} sin documentos emitidos ` +
            `(${sinUsar.codigo}). Corregí ese en vez de cargar otro.`,
        );
      }

      await prisma.$transaction(async (tx) => {
        const anterior = await tx.cai.findUnique({ where: { tipoActivo: tipo }, select: { id: true } });
        if (anterior) {
          await tx.cai.update({
            where: { id: anterior.id },
            data: { estado: "INACTIVO", tipoActivo: null },
          });
        }
        const nuevo = await tx.cai.create({
          data: {
            ...cai,
            fechaLimite,
            tipoDocumento: tipo,
            tipoActivo: tipo,
            estado: "ACTIVO",
            ultimoCorrelativo: cai.rangoDesde - 1,
          },
          select: { id: true },
        });
        await registrarEnBitacora(tx, {
          accion: "cai_alta",
          usuarioId,
          caiId: nuevo.id,
          detalle: { ...cai, tipoDocumento: tipo, desactivado: anterior?.id ?? null },
        });
      });
    } else if (id !== null) {
      const resultado = await prisma.$transaction(async (tx) => {
        // Bloqueo: una emisión simultánea no puede colarse entre contar los
        // documentos y cambiar la numeración.
        await tx.$queryRaw`SELECT "id" FROM "Cai" WHERE "id" = ${id} FOR UPDATE`;
        const actual = await tx.cai.findUnique({
          where: { id },
          include: { _count: { select: { documentos: true } } },
        });
        if (!actual) return "El CAI ya no existe. Recargá la página." as const;

        const cambiaNumeracion = CAMPOS_NUMERACION.some((campo) => actual[campo] !== cai[campo]);
        if (cambiaNumeracion && actual._count.documentos > 0) {
          return `Este CAI ya tiene ${actual._count.documentos} documento(s) emitido(s): su código, sus códigos y su rango no se cambian. Solo el modo, la fecha límite, las alertas y las notas.`;
        }

        await tx.cai.update({
          where: { id },
          data: {
            ...cai,
            fechaLimite,
            ...(cambiaNumeracion ? { ultimoCorrelativo: cai.rangoDesde - 1 } : {}),
          },
        });

        const cambios: Record<string, { antes: unknown; despues: unknown }> = {};
        for (const [campo, valor] of Object.entries(cai)) {
          const previo =
            campo === "fechaLimite"
              ? actual.fechaLimite.toISOString().slice(0, 10)
              : actual[campo as keyof typeof actual];
          if (previo !== valor) cambios[campo] = { antes: previo, despues: valor };
        }
        await registrarEnBitacora(tx, {
          accion: "cai_cambio",
          usuarioId,
          caiId: id,
          detalle: { cambios, contadorReiniciado: cambiaNumeracion } as Prisma.InputJsonValue,
        });
        return null;
      });

      if (resultado) return f.estado(resultado);
    }
  } catch (error) {
    if (campoDuplicado(error, ["codigo"])) {
      f.fallar("codigo", "Ese código de CAI ya está cargado.");
      return f.estado();
    }
    if (campoDuplicado(error, ["tipoActivo"])) {
      return f.estado("Otro administrador activó un CAI de este tipo al mismo tiempo. Recargá la página.");
    }
    throw error;
  }

  revalidarFiscal();
  redirect(`/fiscal/cai?guardado=${encodeURIComponent(cai.codigo)}`);
}

/**
 * Activa o desactiva un CAI. Activar desactiva el que estuviera activo del
 * mismo tipo, en la misma transacción (FIS-CAI-02). Nunca se borra.
 */
export async function cambiarEstadoCai(id: number, activar: boolean): Promise<void> {
  const usuarioId = await administradorId();

  await prisma.$transaction(async (tx) => {
    const cai = await tx.cai.findUnique({
      where: { id },
      select: { id: true, tipoDocumento: true, estado: true },
    });
    if (!cai || (cai.estado === "ACTIVO") === activar) return;

    let desactivado: number | null = null;
    if (activar) {
      const otro = await tx.cai.findUnique({
        where: { tipoActivo: cai.tipoDocumento },
        select: { id: true },
      });
      if (otro) {
        await tx.cai.update({ where: { id: otro.id }, data: { estado: "INACTIVO", tipoActivo: null } });
        desactivado = otro.id;
      }
    }

    await tx.cai.update({
      where: { id },
      data: activar
        ? { estado: "ACTIVO", tipoActivo: cai.tipoDocumento }
        : { estado: "INACTIVO", tipoActivo: null },
    });
    await registrarEnBitacora(tx, {
      accion: "cai_cambio",
      usuarioId,
      caiId: id,
      detalle: { estado: { antes: cai.estado, despues: activar ? "ACTIVO" : "INACTIVO" }, desactivado },
    });
  });

  revalidarFiscal();
}
