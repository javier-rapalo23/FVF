"use server";

import { revalidatePath } from "next/cache";

import { requerirUsuarioActivo, tiene, type UsuarioActivo } from "@/lib/acceso";
import type { Permiso } from "@/lib/permisos";
import { registrarConteo, registrarConteoLote, registrarMerma } from "@/lib/inventario/ajustar";
import {
  ErrorInventario,
  type ResultadoAjuste,
  type ResultadoConteoLote,
} from "@/lib/inventario/tipos";

/*
 * Server actions de inventario. Se pueden invocar desde cualquier pantalla con
 * sesión: cada una vuelve a confirmar contra la base que el usuario existe,
 * está activo y tiene `inventario.ajustar`.
 */

async function conPermiso(permiso: Permiso): Promise<UsuarioActivo> {
  const usuario = await requerirUsuarioActivo();
  if (!usuario || !tiene(usuario, permiso)) {
    throw new ErrorInventario("SIN_PERMISO", "Tu usuario no tiene permiso para esta acción.");
  }
  return usuario;
}

function revalidarAfectadas() {
  revalidatePath("/inventario", "layout");
  revalidatePath("/productos");
  revalidatePath("/caja");
}

export async function registrarConteoAccion(payload: unknown): Promise<ResultadoAjuste> {
  try {
    const ajuste = await registrarConteo(await conPermiso("inventario.ajustar"), payload);
    revalidarAfectadas();
    return { ok: true, ...ajuste };
  } catch (error) {
    if (error instanceof ErrorInventario) return error.serializar();
    throw error;
  }
}

export async function registrarMermaAccion(payload: unknown): Promise<ResultadoAjuste> {
  try {
    const ajuste = await registrarMerma(await conPermiso("inventario.ajustar"), payload);
    revalidarAfectadas();
    return { ok: true, ...ajuste };
  } catch (error) {
    if (error instanceof ErrorInventario) return error.serializar();
    throw error;
  }
}

export async function registrarConteoLoteAccion(payload: unknown): Promise<ResultadoConteoLote> {
  try {
    const resultado = await registrarConteoLote(await conPermiso("inventario.ajustar"), payload);
    revalidarAfectadas();
    return resultado;
  } catch (error) {
    if (error instanceof ErrorInventario) return error.serializar();
    throw error;
  }
}
