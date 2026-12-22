"use server";

import { revalidatePath } from "next/cache";

import { requerirUsuarioActivo, tiene, type UsuarioActivo } from "@/lib/acceso";
import type { Permiso } from "@/lib/permisos";
import { anularCompra } from "@/lib/compras/anular";
import { registrarCompra } from "@/lib/compras/registrar";
import {
  ErrorCompra,
  type ResultadoAnulacionCompra,
  type ResultadoRegistroCompra,
} from "@/lib/compras/tipos";
import { prisma } from "@/lib/prisma";

/*
 * Server actions de compras. Como cualquier server action, se pueden invocar
 * desde cualquier pantalla con sesión: cada una vuelve a confirmar contra la
 * base que el usuario existe, está activo y tiene el permiso de la acción.
 */

async function conPermiso(permiso: Permiso): Promise<UsuarioActivo> {
  const usuario = await requerirUsuarioActivo();
  if (!usuario || !tiene(usuario, permiso)) {
    throw new ErrorCompra("SIN_PERMISO", "Tu usuario no tiene permiso para esta acción.");
  }
  return usuario;
}

function revalidarAfectadas(compraId?: number) {
  revalidatePath("/compras");
  if (compraId) revalidatePath(`/compras/${compraId}`);
  revalidatePath("/productos", "layout");
  revalidatePath("/proveedores", "layout");
}

export async function registrarCompraAccion(payload: unknown): Promise<ResultadoRegistroCompra> {
  try {
    const usuario = await conPermiso("compras.registrar");
    const resultado = await registrarCompra(usuario, payload);
    if (resultado.ok) revalidarAfectadas(resultado.compraId);
    return resultado;
  } catch (error) {
    if (error instanceof ErrorCompra) return error.serializar();
    throw error;
  }
}

export async function anularCompraAccion(
  compraId: number,
  motivo: string,
): Promise<ResultadoAnulacionCompra> {
  try {
    const usuario = await conPermiso("compras.anular");
    if (!Number.isInteger(compraId) || compraId <= 0) {
      throw new ErrorCompra("COMPRA_NO_ENCONTRADA", "La compra no existe.");
    }
    const resultado = await anularCompra(usuario, compraId, motivo);
    revalidarAfectadas(compraId);
    return resultado;
  } catch (error) {
    if (error instanceof ErrorCompra) return error.serializar();
    throw error;
  }
}

/**
 * Compras vigentes del mismo proveedor con el mismo número de factura. Solo
 * para avisar: una factura repetida puede ser un error de tipeo o una entrega
 * dividida, así que no se bloquea.
 */
export async function buscarFacturaRepetida(
  proveedorId: number,
  numeroFactura: string,
): Promise<{ id: number; fecha: string }[]> {
  await conPermiso("compras.registrar");
  const numero = numeroFactura.trim();
  if (!Number.isInteger(proveedorId) || proveedorId <= 0 || !numero) return [];

  const compras = await prisma.compra.findMany({
    where: {
      proveedorId,
      anulada: false,
      numeroFactura: { equals: numero, mode: "insensitive" },
    },
    select: { id: true, fecha: true },
    orderBy: { fecha: "desc" },
    take: 5,
  });
  return compras.map((c) => ({ id: c.id, fecha: c.fecha.toISOString() }));
}
