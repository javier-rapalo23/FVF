import { auth } from "@/lib/auth";
import { permisosEfectivos, tieneAlguno, type Accesos, type Permiso } from "@/lib/permisos";
import { prisma } from "@/lib/prisma";
import { SELECT_VIGENTE, type UsuarioVigente } from "@/lib/sesion";

export { tiene, tieneAlguno, veSucursal } from "@/lib/permisos";

export type UsuarioActivo = Accesos & {
  id: number;
  nombre: string;
  rolId: number;
  rolNombre: string;
  permisos: readonly Permiso[];
  sucursalId: number | null;
};

/** Pasa un usuario leído con `SELECT_VIGENTE` a la forma que usan las guardias. */
export function aUsuarioActivo(usuario: UsuarioVigente): UsuarioActivo {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    rolId: usuario.rol.id,
    rolNombre: usuario.rol.nombre,
    esSistema: usuario.rol.esSistema,
    permisos: permisosEfectivos(usuario.rol),
    sucursalId: usuario.sucursalId,
  };
}

/** Usuario por id con su rol, activo o no. `null` si no existe. */
export async function leerUsuarioVigente(id: number): Promise<UsuarioVigente | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  return prisma.usuario.findUnique({ where: { id }, select: SELECT_VIGENTE });
}

/**
 * Usuario de la sesión, confirmado contra la base: existe y está activo.
 *
 * Es la guardia de los Route Handlers de /api (que el middleware no cubre), de
 * las server actions y de las pantallas que muestran u ocultan acciones según
 * los permisos. No se confía en el JWT: el rol, los permisos y la sucursal que
 * se devuelven son los vigentes en la base.
 *
 * Devuelve `null` en vez de lanzar para que cada llamador responda a su modo
 * (401 en la API, redirect en una página).
 */
export async function requerirUsuarioActivo(): Promise<UsuarioActivo | null> {
  const sesion = await auth();
  const usuario = await leerUsuarioVigente(Number(sesion?.user?.id));
  return usuario?.activo ? aUsuarioActivo(usuario) : null;
}

/**
 * Guardia de las server actions: exige al menos uno de los permisos.
 *
 * El middleware protege las páginas, pero una server action se puede invocar
 * desde cualquier ruta en la que el usuario tenga sesión (por ejemplo, un
 * empleado desde /caja). Por eso cada acción que escribe vuelve a validar
 * acá, del lado del servidor y contra la base: a un usuario desactivado o con
 * menos permisos no le alcanza con un token viejo.
 *
 * No vive en `permisos.ts` porque ese módulo corre en el Edge Runtime del
 * middleware y no puede importar Auth.js con Prisma.
 */
export async function exigirPermiso(...permisos: Permiso[]): Promise<UsuarioActivo> {
  const usuario = await requerirUsuarioActivo();
  if (!usuario || !tieneAlguno(usuario, permisos)) {
    throw new Error("No tenés permiso para esta acción.");
  }
  return usuario;
}

