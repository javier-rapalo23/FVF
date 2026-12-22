import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";

import { clasesBoton } from "@/components/ui/boton";
import { Etiqueta } from "@/components/ui/etiqueta";
import { BarraFiltros } from "@/components/ui/filtros";
import { Icono } from "@/components/ui/icono";
import { AvisoGuardado, EncabezadoPagina, EstadoVacio, Pestanas } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { auth } from "@/lib/auth";
import { diaDelNegocio, formatoHora } from "@/lib/fecha";
import { fecha } from "@/lib/formato";
import {
  filtroActivo,
  leerParametros,
  OPCIONES_ESTADO,
  type ParametrosBusqueda,
} from "@/lib/listados";
import { prisma } from "@/lib/prisma";

import { PESTANAS_USUARIOS } from "./_components/pestanas";

export const metadata: Metadata = {
  title: "Usuarios | Inversiones Ferrera",
};

const MS_DIA = 86_400_000;

/** "Hoy 14:05", "Ayer", "Hace 3 días" o la fecha, según el día del negocio. */
function ultimoAcceso(instante: Date | null): string {
  if (!instante) return "Nunca";
  const dias = Math.round(
    (Date.parse(diaDelNegocio()) - Date.parse(diaDelNegocio(instante))) / MS_DIA,
  );
  if (dias <= 0) return `Hoy ${formatoHora(instante)}`;
  if (dias === 1) return "Ayer";
  if (dias < 30) return `Hace ${dias} días`;
  return fecha(instante);
}

export default async function UsuariosPage({
  searchParams,
}: {
  searchParams: ParametrosBusqueda;
}) {
  const parametros = await leerParametros(searchParams);
  const { q = "", rol = "", estado = "" } = parametros;

  const where: Prisma.UsuarioWhereInput = { ...filtroActivo(estado) };
  if (q) {
    where.OR = [
      { nombre: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }
  if (/^\d{1,9}$/.test(rol)) where.rolId = Number(rol);

  const [usuarios, roles, sesion] = await Promise.all([
    prisma.usuario.findMany({
      where,
      select: {
        id: true,
        nombre: true,
        email: true,
        activo: true,
        ultimoAccesoEn: true,
        rol: { select: { nombre: true, esSistema: true } },
        sucursal: { select: { nombre: true } },
      },
      orderBy: [{ activo: "desc" }, { nombre: "asc" }],
    }),
    prisma.rol.findMany({
      select: { id: true, nombre: true },
      orderBy: [{ esSistema: "desc" }, { nombre: "asc" }],
    }),
    auth(),
  ]);

  return (
    <section>
      <EncabezadoPagina
        titulo="Usuarios"
        descripcion="Quién puede entrar al sistema, con qué rol y en qué sucursal. Lo que puede hacer cada uno lo define su rol."
        acciones={
          <Link href="/usuarios/nuevo" className={clasesBoton("primario")}>
            <Icono nombre="mas" tamano={16} />
            Nuevo usuario
          </Link>
        }
      />
      <Pestanas items={PESTANAS_USUARIOS} activa="/usuarios" />

      <AvisoGuardado nombre={parametros.guardado} />

      <BarraFiltros
        placeholder="Buscar por nombre o email"
        valores={parametros}
        filtros={[
          {
            nombre: "rol",
            etiqueta: "Rol",
            opciones: [
              { valor: "", label: "Todos los roles" },
              ...roles.map((r) => ({ valor: String(r.id), label: r.nombre })),
            ],
          },
          { nombre: "estado", etiqueta: "Estado", opciones: OPCIONES_ESTADO },
        ]}
      />

      {usuarios.length === 0 ? (
        <EstadoVacio icono="buscar" titulo="Sin resultados">
          Ningún usuario coincide con la búsqueda.
        </EstadoVacio>
      ) : (
        <Tabla
          columnas={[
            { label: "Usuario" },
            { label: "Rol" },
            { label: "Sucursal", ocultaMovil: true },
            { label: "Último acceso", ocultaMovil: true },
          ]}
        >
          {usuarios.map((usuario) => (
            <Fila key={usuario.id} atenuada={!usuario.activo}>
              <Celda>
                <span className="flex items-center gap-2">
                  <Link
                    href={`/usuarios/${usuario.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {usuario.nombre}
                  </Link>
                  {sesion?.user.id === String(usuario.id) ? (
                    <Etiqueta tono="info">Vos</Etiqueta>
                  ) : null}
                  {usuario.activo ? null : <Etiqueta>Inactivo</Etiqueta>}
                </span>
                <span className="mt-0.5 block text-[12px] text-tinta-suave">
                  {usuario.email}
                </span>
              </Celda>
              <Celda>
                <Etiqueta tono={usuario.rol.esSistema ? "exito" : "neutro"}>
                  {usuario.rol.nombre}
                </Etiqueta>
              </Celda>
              <Celda ocultaMovil className="text-tinta-media">
                {usuario.sucursal?.nombre ?? "—"}
              </Celda>
              <Celda ocultaMovil className="cifras whitespace-nowrap text-tinta-media">
                {ultimoAcceso(usuario.ultimoAccesoEn)}
              </Celda>
            </Fila>
          ))}
        </Tabla>
      )}
    </section>
  );
}
