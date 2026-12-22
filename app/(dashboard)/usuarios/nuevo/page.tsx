import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { EncabezadoPagina, Volver } from "@/components/ui/pagina";
import { requerirUsuarioActivo } from "@/lib/acceso";
import { prisma } from "@/lib/prisma";
import { rolesParaAsignar } from "@/lib/usuarios/consultas";

import { guardarUsuario } from "../actions";
import { FormularioUsuario } from "../_components/formulario-usuario";

export const metadata: Metadata = {
  title: "Nuevo usuario | Inversiones Ferrera",
};

export default async function NuevoUsuarioPage() {
  const gestor = await requerirUsuarioActivo();
  if (!gestor) redirect("/api/sesion/cerrar");

  const [sucursales, roles] = await Promise.all([
    prisma.sucursal.findMany({
      select: { id: true, nombre: true },
      orderBy: { nombre: "asc" },
    }),
    rolesParaAsignar(gestor),
  ]);

  // Se propone el primer rol asignable que no sea de sistema (en una
  // instalación nueva, "Empleado de caja").
  const propuesto = roles.find((rol) => !rol.esSistema && rol.noAsignable === null) ?? null;

  return (
    <section>
      <Volver href="/usuarios">Usuarios</Volver>
      <EncabezadoPagina titulo="Nuevo usuario" />

      <FormularioUsuario
        accion={guardarUsuario.bind(null, null)}
        esNuevo
        esPropio={false}
        sucursales={sucursales}
        roles={roles}
        inicial={{
          nombre: "",
          email: "",
          rolId: propuesto?.id ?? null,
          // Con una sola sucursal (el MVP), se preselecciona.
          sucursalId: sucursales.length === 1 ? sucursales[0]!.id : null,
          activo: true,
        }}
      />
    </section>
  );
}
