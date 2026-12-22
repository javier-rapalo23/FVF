import type { Prisma } from "@prisma/client";

import { permisosEfectivos, type Permiso } from "@/lib/permisos";

/**
 * Lo que se lee de un usuario para saber qué puede hacer. Lo usan el login y
 * el refresco del JWT (`lib/auth.ts`) y las guardias del servidor
 * (`lib/acceso.ts`), así que todos miran lo mismo.
 */
export const SELECT_VIGENTE = {
  id: true,
  nombre: true,
  activo: true,
  sucursalId: true,
  rol: { select: { id: true, nombre: true, version: true, esSistema: true, permisos: true } },
} satisfies Prisma.UsuarioSelect;

export type UsuarioVigente = Prisma.UsuarioGetPayload<{ select: typeof SELECT_VIGENTE }>;

/** Datos de acceso que viajan en el JWT y en la sesión. */
export type DatosSesion = {
  rolId: number;
  rolVersion: number;
  esSistema: boolean;
  /**
   * Permisos efectivos del rol. Vacío para el de sistema: `esSistema` ya vale
   * por todos, incluidos los que se agreguen al catálogo después del login.
   */
  permisos: Permiso[];
  sucursalId: number | null;
};

export function datosDeSesion(usuario: UsuarioVigente): DatosSesion {
  return {
    rolId: usuario.rol.id,
    rolVersion: usuario.rol.version,
    esSistema: usuario.rol.esSistema,
    permisos: usuario.rol.esSistema ? [] : permisosEfectivos(usuario.rol),
    sucursalId: usuario.sucursalId,
  };
}

/**
 * ¿El JWT quedó atrás respecto de la base? Pasa cuando un administrador le
 * cambió al usuario el rol o la sucursal, o editó los permisos del rol.
 */
export function sesionDesactualizada(
  jwt: Pick<DatosSesion, "rolId" | "rolVersion" | "sucursalId">,
  vigente: UsuarioVigente,
): boolean {
  return (
    jwt.rolId !== vigente.rol.id ||
    jwt.rolVersion !== vigente.rol.version ||
    jwt.sucursalId !== vigente.sucursalId
  );
}
