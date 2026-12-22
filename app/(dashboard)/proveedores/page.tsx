import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { clasesBoton } from "@/components/ui/boton";
import { Etiqueta } from "@/components/ui/etiqueta";
import { BarraFiltros } from "@/components/ui/filtros";
import { Icono } from "@/components/ui/icono";
import { AvisoGuardado, EncabezadoPagina, EstadoVacio } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { saldosDeProveedores } from "@/lib/compras/saldo";
import { formatoMoneda } from "@/lib/formato";
import {
  filtroActivo,
  leerParametros,
  OPCIONES_ESTADO,
  type ParametrosBusqueda,
} from "@/lib/listados";
import { requerirUsuarioActivo, tiene } from "@/lib/acceso";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Proveedores | Inversiones Ferrera",
};

export default async function ProveedoresPage({
  searchParams,
}: {
  searchParams: ParametrosBusqueda;
}) {
  const usuario = await requerirUsuarioActivo();
  if (!usuario) redirect("/api/sesion/cerrar");
  // Sin `proveedores.editar` el listado es de consulta: sin alta ni edición.
  const edita = tiene(usuario, "proveedores.editar");

  const parametros = await leerParametros(searchParams);
  const { q = "", estado = "" } = parametros;

  const where: Prisma.ProveedorWhereInput = { ...filtroActivo(estado) };
  if (q) {
    // El RTN se guarda sin guiones: "0801-1990" también tiene que encontrarlo.
    const digitos = q.replace(/\D/g, "");
    where.OR = [
      { nombre: { contains: q, mode: "insensitive" } },
      { telefono: { contains: q } },
      ...(digitos.length >= 4 ? [{ rtn: { contains: digitos } }] : []),
    ];
  }

  const [proveedores, total] = await Promise.all([
    prisma.proveedor.findMany({
      where,
      select: {
        id: true,
        nombre: true,
        telefono: true,
        activo: true,
        _count: { select: { productos: true, compras: true } },
      },
      orderBy: { nombre: "asc" },
    }),
    prisma.proveedor.count(),
  ]);

  const saldos = await saldosDeProveedores(
    prisma,
    proveedores.map((p) => p.id),
  );

  return (
    <section>
      <EncabezadoPagina
        titulo="Proveedores"
        descripcion="A quién se le compra la mercadería. Las compras y la cuenta por pagar se cargan en sus propios módulos."
        acciones={
          edita ? (
            <Link href="/proveedores/nuevo" className={clasesBoton("primario")}>
              <Icono nombre="mas" tamano={16} />
              Nuevo proveedor
            </Link>
          ) : null
        }
      />

      <AvisoGuardado nombre={parametros.guardado} />

      {total === 0 ? (
        <EstadoVacio
          icono="proveedores"
          titulo="Todavía no hay proveedores"
          accion={
            edita ? (
              <Link href="/proveedores/nuevo" className={clasesBoton("primario")}>
                Cargar el primero
              </Link>
            ) : null
          }
        >
          Hace falta al menos uno para registrar compras de mercadería.
        </EstadoVacio>
      ) : (
        <>
          <BarraFiltros
            placeholder="Buscar por nombre, teléfono o RTN"
            valores={parametros}
            filtros={[{ nombre: "estado", etiqueta: "Estado", opciones: OPCIONES_ESTADO }]}
          />

          {proveedores.length === 0 ? (
            <EstadoVacio icono="buscar" titulo="Sin resultados">
              Ningún proveedor coincide con la búsqueda.
            </EstadoVacio>
          ) : (
            <>
              <Tabla
                columnas={[
                  { label: "Proveedor" },
                  { label: "Teléfono" },
                  { label: "Productos", derecha: true, ocultaMovil: true },
                  { label: "Compras", derecha: true, ocultaMovil: true },
                  { label: "Saldo por pagar", derecha: true },
                  ...(edita ? [{ label: "Acciones", derecha: true }] : []),
                ]}
              >
                {proveedores.map((proveedor) => (
                  <Fila key={proveedor.id} atenuada={!proveedor.activo}>
                    <Celda>
                      <Link
                        href={`/proveedores/${proveedor.id}`}
                        className="font-medium underline-offset-2 hover:underline"
                      >
                        {proveedor.nombre}
                      </Link>
                      {proveedor.activo ? null : (
                        <Etiqueta className="ml-2">Inactivo</Etiqueta>
                      )}
                    </Celda>
                    <Celda className="cifras text-tinta-media">
                      {proveedor.telefono ?? "—"}
                    </Celda>
                    <Celda derecha ocultaMovil className="cifras text-tinta-media">
                      {proveedor._count.productos}
                    </Celda>
                    <Celda derecha ocultaMovil className="cifras text-tinta-media">
                      {proveedor._count.compras}
                    </Celda>
                    <SaldoCelda saldo={saldos.get(proveedor.id)?.toString() ?? "0"} />
                    {edita ? (
                      <Celda derecha>
                        <Link
                          href={`/proveedores/${proveedor.id}/editar`}
                          className={clasesBoton("fantasma", "sm")}
                          aria-label={`Editar ${proveedor.nombre}`}
                        >
                          <Icono nombre="editar" tamano={15} />
                          Editar
                        </Link>
                      </Celda>
                    ) : null}
                  </Fila>
                ))}
              </Tabla>

              <p className="mt-3 text-[12px] text-tinta-suave">
                {proveedores.length} de {total} proveedores
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

function SaldoCelda({ saldo }: { saldo: string }) {
  const valor = Number(saldo);
  return (
    <Celda
      derecha
      className={`cifras whitespace-nowrap ${valor > 0 ? "font-medium text-tinta" : "text-tinta-suave"}`}
    >
      {valor === 0 ? "—" : formatoMoneda(saldo)}
    </Celda>
  );
}
