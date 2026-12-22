import type { Metadata } from "next";
import Link from "next/link";

import { clasesBoton } from "@/components/ui/boton";
import { Etiqueta } from "@/components/ui/etiqueta";
import { Icono } from "@/components/ui/icono";
import { AvisoGuardado, EncabezadoPagina, Pestanas } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { leerParametros, type ParametrosBusqueda } from "@/lib/listados";
import { permisosEfectivos } from "@/lib/permisos";
import { prisma } from "@/lib/prisma";

import { PESTANAS_USUARIOS } from "../_components/pestanas";

export const metadata: Metadata = {
  title: "Roles | Inversiones Ferrera",
};

export default async function RolesPage({ searchParams }: { searchParams: ParametrosBusqueda }) {
  const parametros = await leerParametros(searchParams);

  const roles = await prisma.rol.findMany({
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      esSistema: true,
      permisos: true,
      _count: { select: { usuarios: { where: { activo: true } } } },
    },
    orderBy: [{ esSistema: "desc" }, { nombre: "asc" }],
  });

  return (
    <section>
      <EncabezadoPagina
        titulo="Usuarios"
        descripcion="Cada rol es un conjunto de permisos. Un usuario puede hacer exactamente lo que permite su rol."
        acciones={
          <Link href="/usuarios/roles/nuevo" className={clasesBoton("primario")}>
            <Icono nombre="mas" tamano={16} />
            Nuevo rol
          </Link>
        }
      />
      <Pestanas items={PESTANAS_USUARIOS} activa="/usuarios/roles" />

      <AvisoGuardado nombre={parametros.guardado} />
      {parametros.borrado === "1" ? (
        <p
          role="status"
          className="mb-4 flex items-center gap-1.5 rounded-lg bg-exito-fondo px-3.5 py-2.5 text-[13px] text-exito-tinta"
        >
          <Icono nombre="check" tamano={15} />
          Rol borrado.
        </p>
      ) : null}

      <Tabla
        columnas={[
          { label: "Rol" },
          { label: "Usuarios activos", derecha: true },
          { label: "Permisos", derecha: true, ocultaMovil: true },
        ]}
      >
        {roles.map((rol) => (
          <Fila key={rol.id}>
            <Celda>
              <span className="flex items-center gap-2">
                <Link
                  href={`/usuarios/roles/${rol.id}`}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {rol.nombre}
                </Link>
                {rol.esSistema ? <Etiqueta tono="exito">Sistema</Etiqueta> : null}
              </span>
              {rol.descripcion ? (
                <span className="mt-0.5 block max-w-xl text-[12px] text-tinta-suave">
                  {rol.descripcion}
                </span>
              ) : null}
            </Celda>
            <Celda derecha className="cifras">
              {rol._count.usuarios === 0 ? (
                <span className="text-tinta-suave">—</span>
              ) : (
                <Link
                  href={`/usuarios?rol=${rol.id}`}
                  className="underline-offset-2 hover:underline"
                >
                  {rol._count.usuarios}
                </Link>
              )}
            </Celda>
            <Celda derecha ocultaMovil className="cifras text-tinta-media">
              {rol.esSistema ? "Todos" : permisosEfectivos(rol).length || "Ninguno"}
            </Celda>
          </Fila>
        ))}
      </Tabla>
    </section>
  );
}
