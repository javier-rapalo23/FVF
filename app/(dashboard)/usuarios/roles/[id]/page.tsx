import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Etiqueta } from "@/components/ui/etiqueta";
import { EncabezadoPagina, Volver } from "@/components/ui/pagina";
import { requerirUsuarioActivo } from "@/lib/acceso";
import { permisosEfectivos } from "@/lib/permisos";
import { prisma } from "@/lib/prisma";
import { motivoRolNoEditable } from "@/lib/usuarios/gestion";

import { guardarRol } from "../actions";
import { FormularioRol } from "../_components/formulario-rol";

export const metadata: Metadata = {
  title: "Editar rol | Inversiones Ferrera",
};

export default async function EditarRolPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const gestor = await requerirUsuarioActivo();
  if (!gestor) redirect("/api/sesion/cerrar");

  const rol = await prisma.rol.findUnique({
    where: { id },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      esSistema: true,
      permisos: true,
      _count: { select: { usuarios: { where: { activo: true } } } },
    },
  });
  if (!rol) notFound();

  return (
    <section>
      <Volver href="/usuarios/roles">Roles</Volver>
      <EncabezadoPagina
        titulo={rol.nombre}
        meta={
          rol.esSistema ? (
            <Etiqueta tono="exito">Sistema</Etiqueta>
          ) : rol.id === gestor.rolId ? (
            <Etiqueta tono="info">Tu rol</Etiqueta>
          ) : null
        }
      />

      <FormularioRol
        accion={guardarRol.bind(null, rol.id)}
        inicial={{
          nombre: rol.nombre,
          descripcion: rol.descripcion ?? "",
          permisos: permisosEfectivos(rol),
        }}
        rolId={rol.id}
        otorgables={gestor.permisos}
        usuarios={rol._count.usuarios}
        soloLectura={motivoRolNoEditable(gestor, rol)}
      />
    </section>
  );
}
