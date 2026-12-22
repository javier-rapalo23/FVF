import { prisma } from "@/lib/prisma";

import { motivoNoAsignable, type Gestor } from "./gestion";

/**
 * Roles para el selector del formulario de usuario, con el motivo por el que
 * quien edita no puede asignar cada uno. El Administrador va primero.
 */
export async function rolesParaAsignar(gestor: Gestor) {
  const roles = await prisma.rol.findMany({
    select: { id: true, nombre: true, descripcion: true, esSistema: true, permisos: true },
    orderBy: [{ esSistema: "desc" }, { nombre: "asc" }],
  });
  return roles.map((rol) => ({ ...rol, noAsignable: motivoNoAsignable(gestor, rol) }));
}
