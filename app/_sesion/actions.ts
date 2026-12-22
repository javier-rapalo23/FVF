"use server";

import { auth, actualizarSesion } from "@/lib/auth";
import { leerUsuarioVigente } from "@/lib/acceso";
import { sesionDesactualizada } from "@/lib/sesion";

export type EstadoSesion = "vigente" | "desactualizada" | "inactiva";

/**
 * Compara el JWT de quien llama con la base, como hace el layout. La usa
 * `VigilarSesion` en cada navegación interna, que no vuelve a renderizar el
 * layout: sin esto, un permiso quitado seguiría abriendo pantallas hasta la
 * próxima recarga completa.
 */
export async function estadoSesion(): Promise<EstadoSesion> {
  const sesion = await auth();
  const vigente = await leerUsuarioVigente(Number(sesion?.user?.id));
  if (!sesion?.user || !vigente?.activo) return "inactiva";
  return sesionDesactualizada(sesion.user, vigente) ? "desactualizada" : "vigente";
}

/**
 * Vuelve a emitir el JWT con el rol, los permisos y la sucursal vigentes en la
 * base (ver el `jwt` de `lib/auth.ts`). Lo dispara `RefrescarSesion` cuando el
 * layout detecta que el JWT quedó atrás. Devuelve `false` si no hay sesión o
 * el usuario ya no está activo: entonces hay que cerrar la sesión.
 *
 * Solo toca la sesión de quien la llama.
 */
export async function refrescarSesion(): Promise<boolean> {
  const sesion = await auth();
  const vigente = await leerUsuarioVigente(Number(sesion?.user?.id));
  if (!vigente?.activo) return false;

  await actualizarSesion({});
  return true;
}
