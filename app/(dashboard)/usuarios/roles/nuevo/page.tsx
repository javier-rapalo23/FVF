import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { EncabezadoPagina, Volver } from "@/components/ui/pagina";
import { requerirUsuarioActivo } from "@/lib/acceso";

import { guardarRol } from "../actions";
import { FormularioRol } from "../_components/formulario-rol";

export const metadata: Metadata = {
  title: "Nuevo rol | Inversiones Ferrera",
};

export default async function NuevoRolPage() {
  const gestor = await requerirUsuarioActivo();
  if (!gestor) redirect("/api/sesion/cerrar");

  return (
    <section>
      <Volver href="/usuarios/roles">Roles</Volver>
      <EncabezadoPagina
        titulo="Nuevo rol"
        descripcion="Marcá, módulo por módulo, qué puede hacer quien tenga este rol."
      />

      <FormularioRol
        accion={guardarRol.bind(null, null)}
        inicial={{ nombre: "", descripcion: "", permisos: [] }}
        rolId={null}
        // `permisos` ya son los efectivos: el Administrador los tiene todos.
        otorgables={gestor.permisos}
        usuarios={0}
        soloLectura={null}
      />
    </section>
  );
}
