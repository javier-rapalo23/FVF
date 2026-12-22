import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { RefrescarSesion } from "@/app/_sesion/refrescar-sesion";
import { Boton } from "@/components/ui/boton";
import { Marca } from "@/components/ui/marca";
import { EstadoVacio } from "@/components/ui/pagina";
import { aUsuarioActivo, leerUsuarioVigente } from "@/lib/acceso";
import { auth, signOut } from "@/lib/auth";
import { RUTA_SIN_ACCESO, rutaPorDefecto } from "@/lib/permisos";
import { sesionDesactualizada } from "@/lib/sesion";

export const metadata: Metadata = { title: "Sin acceso | Inversiones Ferrera" };

/**
 * Destino de quien tiene sesión pero ningún módulo: su rol no tiene permisos.
 * Fuera del layout del dashboard porque no hay navegación que mostrar.
 *
 * También recibe un JWT desactualizado (por ejemplo, de antes de los roles
 * configurables, que no trae permisos): lo refresca, y si con los permisos
 * vigentes ya puede entrar a algo, lo manda ahí.
 */
export default async function SinAccesoPage() {
  const sesion = await auth();
  if (!sesion?.user) redirect("/login");

  const vigente = await leerUsuarioVigente(Number(sesion.user.id));
  if (!vigente?.activo) redirect("/api/sesion/cerrar");
  if (sesionDesactualizada(sesion.user, vigente)) return <RefrescarSesion />;

  const destino = rutaPorDefecto(aUsuarioActivo(vigente));
  if (destino !== RUTA_SIN_ACCESO) redirect(destino);

  async function cerrarSesion() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-lienzo px-6">
      <Marca />
      <div className="w-full max-w-md">
        <EstadoVacio
          icono="usuarios"
          titulo="Tu usuario todavía no tiene acceso a ningún módulo"
          accion={
            <form action={cerrarSesion}>
              <Boton type="submit" variante="secundario">
                Cerrar sesión
              </Boton>
            </form>
          }
        >
          Tu rol ({vigente.rol.nombre}) no tiene permisos. Pedile a un administrador que te los
          asigne y volvé a entrar.
        </EstadoVacio>
      </div>
    </main>
  );
}
