import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/** Acciones de la bitácora fiscal (FIS-AUD-01, más `configuracion`). */
export type AccionFiscal =
  | "emision"
  | "anulacion"
  | "reimpresion"
  | "cai_alta"
  | "cai_cambio"
  | "configuracion";

export type EntradaBitacora = {
  accion: AccionFiscal;
  usuarioId: number;
  documentoId?: number | null;
  caiId?: number | null;
  detalle?: Prisma.InputJsonValue;
};

type Escritor = Pick<Prisma.TransactionClient, "bitacoraFiscal">;

/**
 * Escribe en la bitácora. Las acciones que cambian datos fiscales la llaman
 * con su `tx`, así la entrada vive o muere con la operación (FIS-AUD-03).
 */
export async function registrarEnBitacora(db: Escritor, entrada: EntradaBitacora) {
  await db.bitacoraFiscal.create({
    data: {
      accion: entrada.accion,
      usuarioId: entrada.usuarioId,
      documentoId: entrada.documentoId ?? null,
      caiId: entrada.caiId ?? null,
      detalle: entrada.detalle ?? undefined,
    },
  });
}

/** Para la reimpresión: si la bitácora falla, imprimir no falla (FIS-IMP-06). */
export async function registrarSinFallar(entrada: EntradaBitacora) {
  try {
    await registrarEnBitacora(prisma, entrada);
  } catch (error) {
    console.error("[fiscal] no se pudo escribir la bitácora", error);
  }
}
