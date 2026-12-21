"use server";

import { requerirUsuarioActivo } from "@/lib/acceso";
import { registrarSinFallar } from "@/lib/fiscal/bitacora";
import { prisma } from "@/lib/prisma";

/**
 * Anota en la bitácora cada impresión de una factura (FIS-IMP-06). Es
 * best-effort: nunca lanza, para que la impresión no dependa de esto.
 */
export async function registrarImpresionFactura(documentoId: number): Promise<void> {
  try {
    const usuario = await requerirUsuarioActivo();
    if (!usuario || !Number.isInteger(documentoId) || documentoId <= 0) return;

    const documento = await prisma.documentoFiscal.findUnique({
      where: { id: documentoId },
      select: { id: true, caiId: true, numeroCompleto: true, venta: { select: { sucursalId: true } } },
    });
    if (!documento) return;
    if (usuario.rol !== "ADMINISTRADOR" && documento.venta?.sucursalId !== usuario.sucursalId) {
      return;
    }

    await registrarSinFallar({
      accion: "reimpresion",
      usuarioId: usuario.id,
      documentoId: documento.id,
      caiId: documento.caiId,
      detalle: { numero: documento.numeroCompleto, formato: "ticket_80mm" },
    });
  } catch (error) {
    console.error("[fiscal] no se pudo registrar la impresión", error);
  }
}
