import {
  CATALOGO,
  permisosEfectivos,
  tiene,
  type Accesos,
  type Permiso,
} from "@/lib/permisos";

/**
 * Reglas de quién puede gestionar qué (Especificacion_Usuarios_Roles.md, 4.2).
 *
 * El Administrador no tiene límites. Quien tiene `usuarios.gestionar` sin ser
 * Administrador no da lo que no tiene, no toca el rol Administrador ni a sus
 * usuarios, y no edita su propio rol.
 *
 * Funciones puras: las usan las server actions (que deciden) y las pantallas
 * (que solo deshabilitan lo que el servidor rechazaría). Sin Prisma ni Node.
 */

export type Gestor = Accesos & { rolId: number };

export type RolGestionado = Accesos & { id: number };

/** ¿Tiene el gestor todos estos permisos? Solo así puede darlos. */
export function puedeOtorgar(gestor: Gestor, permisos: readonly Permiso[]): boolean {
  return gestor.esSistema || permisos.every((permiso) => tiene(gestor, permiso));
}

/** Por qué el gestor no puede asignar este rol a un usuario, o `null` si puede. */
export function motivoNoAsignable(gestor: Gestor, rol: RolGestionado): string | null {
  if (gestor.esSistema) return null;
  if (rol.esSistema) return "Solo un administrador asigna el rol Administrador.";
  if (!puedeOtorgar(gestor, permisosEfectivos(rol))) {
    return "Tiene permisos que vos no tenés.";
  }
  return null;
}

/** Por qué el gestor no puede editar este rol, o `null` si puede. */
export function motivoRolNoEditable(gestor: Gestor, rol: RolGestionado): string | null {
  if (rol.esSistema) return "El rol Administrador tiene todos los permisos y no se edita.";
  if (gestor.esSistema) return null;
  if (rol.id === gestor.rolId) return "No podés editar tu propio rol.";
  if (!puedeOtorgar(gestor, permisosEfectivos(rol))) {
    return "Este rol tiene permisos que vos no tenés.";
  }
  return null;
}

/** Por qué el gestor no puede editar a este usuario, o `null` si puede. */
export function motivoUsuarioNoEditable(
  gestor: Gestor,
  usuario: { rol: RolGestionado },
): string | null {
  if (gestor.esSistema) return null;
  return motivoNoAsignable(gestor, usuario.rol) === null
    ? null
    : "Tiene un rol con permisos que vos no tenés: solo lo edita un administrador.";
}

/** ¿El rol obliga a tener sucursal? Sí, si no ve todas. */
export function exigeSucursal(rol: Accesos): boolean {
  return !tiene(rol, "alcance.todas_sucursales");
}

/**
 * Resumen legible de lo que habilita un rol, por bloque del catálogo: lo usa
 * la pantalla de usuarios para mostrar qué podrá hacer con el rol elegido.
 */
export function resumenDePermisos(
  rol: Accesos,
): readonly { titulo: string; permisos: readonly string[] }[] {
  const efectivos = new Set<string>(permisosEfectivos(rol));
  return CATALOGO.map((bloque) => ({
    titulo: bloque.titulo,
    permisos: bloque.permisos.filter((p) => efectivos.has(p.clave)).map((p) => p.etiqueta),
  })).filter((bloque) => bloque.permisos.length > 0);
}
