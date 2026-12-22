import { redirect } from "next/navigation";

import { Icono } from "@/components/ui/icono";
import { Marca } from "@/components/ui/marca";
import { RefrescarSesion } from "@/app/_sesion/refrescar-sesion";
import { VigilarSesion } from "@/app/_sesion/vigilar-sesion";
import { aUsuarioActivo, leerUsuarioVigente, tiene } from "@/lib/acceso";
import { auth, signOut } from "@/lib/auth";
import { modulosVisibles, navegacionPorGrupo } from "@/lib/permisos";
import { prisma } from "@/lib/prisma";
import { sesionDesactualizada } from "@/lib/sesion";

import { AlternarTema } from "./_components/alternar-tema";
import { CerrarSesion } from "./_components/cerrar-sesion";
import { EstadoConexion } from "./_components/estado-conexion";
import { NavLateral } from "./_components/nav-lateral";
import { NavMovil } from "./_components/nav-movil";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // El middleware ya bloqueó el acceso sin sesión; esto es la red de seguridad
  // del lado del servidor y además nos da los datos del usuario para la nav.
  const sesion = await auth();
  if (!sesion?.user) redirect("/login");

  const { user } = sesion;

  const [vigente, sucursal] = await Promise.all([
    leerUsuarioVigente(Number(user.id)),
    user.sucursalId
      ? prisma.sucursal.findUnique({
          where: { id: user.sucursalId },
          select: { nombre: true },
        })
      : null,
  ]);

  // Desactivado (o borrado): la sesión se cierra.
  if (!vigente?.activo) redirect("/api/sesion/cerrar");

  // El JWT guarda rol, permisos y sucursal del momento del login. Si un
  // administrador cambió el rol o la sucursal del usuario, o editó los
  // permisos del rol, el JWT se refresca sin pedir la contraseña: editar un
  // rol no debe sacar de la caja a todos los que lo tienen.
  if (sesionDesactualizada(user, vigente)) return <RefrescarSesion />;

  const accesos = aUsuarioActivo(vigente);

  const iniciales = (user.name ?? "")
    .split(" ")
    .slice(0, 2)
    .map((parte) => parte[0] ?? "")
    .join("")
    .toUpperCase();

  async function cerrarSesion() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <div className="flex min-h-screen flex-col">
      <VigilarSesion />
      <header className="no-imprimir sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-borde bg-superficie px-4">
        <div className="flex items-center gap-4">
          <Marca />

          {sucursal ? (
            <>
              <span aria-hidden className="h-5 w-px bg-borde" />
              <span className="flex items-center gap-1.5 text-[13px] text-tinta-media">
                <span className="text-tinta-suave">
                  <Icono nombre="tienda" tamano={15} />
                </span>
                {sucursal.nombre}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <EstadoConexion
            usuario={{
              id: accesos.id,
              sincronizaAjenas: tiene(accesos, "ventas.sincronizar_ajenas"),
            }}
          />

          <div className="hidden text-right leading-tight sm:block">
            <p className="text-[13px] font-medium text-tinta">{user.name}</p>
            <p className="text-[11px] text-tinta-suave">{accesos.rolNombre}</p>
          </div>

          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-borde bg-superficie-suave font-mono text-[11px] font-medium text-tinta-media">
            {iniciales || "—"}
          </span>

          <AlternarTema />

          <CerrarSesion accion={cerrarSesion} usuarioId={Number(user.id)} />
        </div>
      </header>

      <NavMovil modulos={modulosVisibles(accesos)} />

      <div className="flex flex-1">
        <aside className="no-imprimir sticky top-14 hidden h-[calc(100vh-3.5rem)] w-[248px] shrink-0 overflow-y-auto border-r border-borde px-3 py-5 md:block">
          <NavLateral secciones={navegacionPorGrupo(accesos)} />
        </aside>

        <main className="min-w-0 flex-1 px-6 py-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}
