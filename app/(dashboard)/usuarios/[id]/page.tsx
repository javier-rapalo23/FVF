import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Etiqueta } from "@/components/ui/etiqueta";
import { EncabezadoPagina, EstadoVacio, Volver } from "@/components/ui/pagina";
import { requerirUsuarioActivo } from "@/lib/acceso";
import { prisma } from "@/lib/prisma";
import { rolesParaAsignar } from "@/lib/usuarios/consultas";
import { motivoUsuarioNoEditable } from "@/lib/usuarios/gestion";

import { guardarUsuario } from "../actions";
import { FormularioUsuario } from "../_components/formulario-usuario";

export const metadata: Metadata = {
  title: "Editar usuario | Inversiones Ferrera",
};

export default async function EditarUsuarioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const gestor = await requerirUsuarioActivo();
  if (!gestor) redirect("/api/sesion/cerrar");

  const [usuario, sucursales, roles] = await Promise.all([
    prisma.usuario.findUnique({
      where: { id },
      select: {
        id: true,
        nombre: true,
        email: true,
        rolId: true,
        sucursalId: true,
        activo: true,
        rol: { select: { id: true, nombre: true, esSistema: true, permisos: true } },
      },
    }),
    prisma.sucursal.findMany({
      select: { id: true, nombre: true },
      orderBy: { nombre: "asc" },
    }),
    rolesParaAsignar(gestor),
  ]);
  if (!usuario) notFound();

  const esPropio = gestor.id === usuario.id;
  const noEditable = motivoUsuarioNoEditable(gestor, usuario);

  return (
    <section>
      <Volver href="/usuarios">Usuarios</Volver>
      <EncabezadoPagina
        titulo={usuario.nombre}
        meta={
          esPropio ? (
            <Etiqueta tono="info">Tu usuario</Etiqueta>
          ) : usuario.activo ? null : (
            <Etiqueta>Inactivo</Etiqueta>
          )
        }
      />

      {noEditable ? (
        <div className="max-w-4xl">
          <EstadoVacio icono="usuarios" titulo={`Rol: ${usuario.rol.nombre}`}>
            {noEditable}
          </EstadoVacio>
        </div>
      ) : (
        <FormularioUsuario
          accion={guardarUsuario.bind(null, usuario.id)}
          esNuevo={false}
          esPropio={esPropio}
          sucursales={sucursales}
          roles={roles}
          inicial={{
            nombre: usuario.nombre,
            email: usuario.email,
            rolId: usuario.rolId,
            sucursalId: usuario.sucursalId,
            activo: usuario.activo,
          }}
        />
      )}
    </section>
  );
}
