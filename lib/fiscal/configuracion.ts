import type { ConfiguracionFiscal, Prisma, Rol } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/**
 * Configuración fiscal (una fila, id = 1). Si todavía no existe se devuelven
 * los valores por omisión sin escribir nada: la facturación arranca apagada.
 */
export type Configuracion = Omit<ConfiguracionFiscal, "actualizadoEn">;

export const CONFIGURACION_INICIAL: Configuracion = {
  id: 1,
  facturacionActiva: false,
  activadaEn: null,
  modoEmision: "AUTOMATICA",
  cajeroPuedeEmitir: true,
  clasificacionPorOmision: "EXENTO",
  razonSocial: null,
  nombreComercial: null,
  rtn: null,
  direccion: null,
  telefono: null,
  correo: null,
};

type Lector = Pick<Prisma.TransactionClient, "configuracionFiscal">;

export async function leerConfiguracionFiscal(db: Lector = prisma): Promise<Configuracion> {
  const fila = await db.configuracionFiscal.findUnique({
    where: { id: 1 },
    omit: { actualizadoEn: true },
  });
  return fila ?? CONFIGURACION_INICIAL;
}

/** ¿La facturación está encendida? Atajo para pantallas que solo muestran u ocultan campos. */
export async function facturacionActiva(): Promise<boolean> {
  return (await leerConfiguracionFiscal()).facturacionActiva;
}

/**
 * Permiso `fiscal_emitir` (FIS-PER-02, configurable por rol): el
 * administrador siempre; el empleado de caja según la configuración.
 */
export function puedeEmitirSegun(rol: Rol, configuracion: Configuracion): boolean {
  return rol === "ADMINISTRADOR" || configuracion.cajeroPuedeEmitir;
}

/** Datos del emisor que la factura no puede dejar de imprimir. */
export function faltantesEmisor(configuracion: Configuracion): string[] {
  const faltan: string[] = [];
  if (!configuracion.razonSocial) faltan.push("razón social");
  if (!configuracion.rtn) faltan.push("RTN");
  if (!configuracion.direccion) faltan.push("dirección");
  return faltan;
}
