import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";

import { clasesBoton } from "@/components/ui/boton";
import { CLASES_SELECT_SUELTO } from "@/components/ui/campo";
import { Etiqueta } from "@/components/ui/etiqueta";
import { EncabezadoPagina, EstadoVacio, Pestanas } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { cantidad as formatoCantidad, formatoMoneda } from "@/lib/formato";
import { leerParametros, type ParametrosBusqueda } from "@/lib/listados";
import { prisma } from "@/lib/prisma";
import { consultaDePeriodo, leerPeriodo } from "@/lib/reportes/periodo";
import {
  agruparPorCategoria,
  ORDENES_PRODUCTO,
  ordenarProductos,
  totalDeFilas,
  ventasPorProducto,
  type OrdenProducto,
} from "@/lib/reportes/productos";
import type { Margen } from "@/lib/reportes/ventas";

import { Bloque, Filtro, FiltrosPeriodo, PESTANAS_REPORTES, PORCENTAJE, textoPeriodo } from "../_components/piezas";

export const metadata: Metadata = { title: "Ventas por producto | Inversiones Ferrera" };

/** Ventas y márgenes por producto y por categoría (sección 5.2 de Especificacion_Reportes.md). */
export default async function ReporteProductosPage({ searchParams }: { searchParams: ParametrosBusqueda }) {
  const parametros = await leerParametros(searchParams);
  const [sucursales, categorias] = await Promise.all([
    prisma.sucursal.findMany({ select: { id: true, nombre: true }, orderBy: { id: "asc" } }),
    prisma.categoria.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: "asc" } }),
  ]);
  const { periodo, error } = leerPeriodo(
    parametros,
    sucursales.map((s) => s.id),
  );

  const vista = parametros.vista === "categorias" ? "categorias" : "productos";
  const categoriaPedida = Number(parametros.categoria);
  const categoriaId = categorias.some((c) => c.id === categoriaPedida) ? categoriaPedida : undefined;
  const orden: OrdenProducto = ORDENES_PRODUCTO.find((o) => o.valor === parametros.orden)?.valor ?? "ventas";

  const filas = ordenarProductos(
    await ventasPorProducto(prisma, periodo.rango, periodo.sucursalId, categoriaId),
    orden,
  );
  const porCategoria = agruparPorCategoria(filas);
  const total = totalDeFilas(filas);

  // Parámetros propios de esta pantalla: se conservan al cambiar de período o de vista.
  const propios: Record<string, string> = {
    ...(vista === "categorias" ? { vista } : {}),
    ...(categoriaId !== undefined ? { categoria: String(categoriaId) } : {}),
    ...(orden !== "ventas" ? { orden } : {}),
  };
  const sinVista = Object.fromEntries(Object.entries(propios).filter(([clave]) => clave !== "vista"));
  const enlaceVista = (v: "productos" | "categorias") =>
    `/reportes/productos?${consultaDePeriodo(periodo, v === "categorias" ? { ...sinVista, vista: v } : sinVista)}`;
  const enlaceExportar = `/api/reportes/productos/exportar?${consultaDePeriodo(periodo, {
    ...(categoriaId !== undefined ? { categoria: String(categoriaId) } : {}),
    orden,
  })}`;

  return (
    <section>
      <EncabezadoPagina
        titulo="Reportes"
        descripcion="Cuánto se vendió de cada producto y cuánto dejó. El margen usa el costo guardado en cada venta; las ventas sin costo se informan aparte."
      />
      <Pestanas items={PESTANAS_REPORTES} activa="/reportes/productos" />

      <FiltrosPeriodo
        ruta="/reportes/productos"
        periodo={periodo}
        sucursales={sucursales}
        error={error}
        extra={vista === "categorias" ? { vista } : {}}
      >
        <Filtro etiqueta="Categoría">
          <select
            name="categoria"
            defaultValue={categoriaId ?? ""}
            className={`h-9 w-auto text-[13px] ${CLASES_SELECT_SUELTO}`}
          >
            <option value="">Todas</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Filtro>
        {vista === "productos" ? (
          <Filtro etiqueta="Ordenar por">
            <select name="orden" defaultValue={orden} className={`h-9 w-auto text-[13px] ${CLASES_SELECT_SUELTO}`}>
              {ORDENES_PRODUCTO.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.label}
                </option>
              ))}
            </select>
          </Filtro>
        ) : null}
      </FiltrosPeriodo>

      {filas.length === 0 ? (
        <EstadoVacio icono="reportes" titulo="Sin ventas en este período">
          No hay ventas de productos entre el {textoPeriodo(periodo)} con estos filtros.
        </EstadoVacio>
      ) : (
        <Bloque
          titulo={vista === "categorias" ? "Por categoría" : `${filas.length} ${filas.length === 1 ? "producto" : "productos"}`}
          acciones={
            <div className="flex items-center gap-2">
              <nav className="flex rounded-md border border-borde p-0.5 text-[12px]" aria-label="Vista">
                {(["productos", "categorias"] as const).map((v) => (
                  <Link
                    key={v}
                    href={enlaceVista(v)}
                    aria-current={vista === v ? "page" : undefined}
                    className={`rounded px-2.5 py-1 ${vista === v ? "bg-superficie-suave font-medium text-tinta" : "text-tinta-media hover:text-tinta"}`}
                  >
                    {v === "productos" ? "Por producto" : "Por categoría"}
                  </Link>
                ))}
              </nav>
              {vista === "productos" ? (
                <a href={enlaceExportar} download className={clasesBoton("secundario", "sm")}>
                  Exportar CSV
                </a>
              ) : null}
            </div>
          }
        >
          {vista === "productos" ? (
            <Tabla
              columnas={[
                { label: "Producto" },
                { label: "Cantidad", derecha: true, ocultaMovil: true },
                { label: "Ventas", derecha: true },
                { label: "Costo", derecha: true, ocultaMovil: true },
                { label: "Margen", derecha: true },
                { label: "Margen %", derecha: true },
              ]}
            >
              {filas.map((f) => (
                <Fila key={f.productoId}>
                  <Celda>
                    <Link href={`/productos/${f.productoId}`} className="underline-offset-2 hover:underline">
                      {f.nombre}
                    </Link>
                    <span className="ml-1.5 text-[11px] text-tinta-suave">{f.categoria}</span>
                    {f.ventasSinCosto.gt(0) ? (
                      <Etiqueta tono="alerta" className="ml-1.5">
                        {f.ventasConCosto.isZero() ? "Sin costo" : `${formatoMoneda(f.ventasSinCosto)} sin costo`}
                      </Etiqueta>
                    ) : null}
                  </Celda>
                  <Celda derecha ocultaMovil className="cifras whitespace-nowrap text-tinta-media">
                    {formatoCantidad(f.cantidad, f.unidad)}
                  </Celda>
                  <Celda derecha className="cifras whitespace-nowrap font-medium">
                    {formatoMoneda(f.ventas)}
                  </Celda>
                  <CeldasMargen fila={f} />
                </Fila>
              ))}
              <FilaTotal total={total} columnasAntes={2} />
            </Tabla>
          ) : (
            <Tabla
              columnas={[
                { label: "Categoría" },
                { label: "Productos", derecha: true, ocultaMovil: true },
                { label: "Ventas", derecha: true },
                { label: "Costo", derecha: true, ocultaMovil: true },
                { label: "Margen", derecha: true },
                { label: "Margen %", derecha: true },
              ]}
            >
              {porCategoria.map((c) => (
                <Fila key={c.categoriaId}>
                  <Celda>
                    <Link
                      href={`/reportes/productos?${consultaDePeriodo(periodo, { categoria: String(c.categoriaId) })}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {c.categoria}
                    </Link>
                    {c.ventasSinCosto.gt(0) ? (
                      <Etiqueta tono="alerta" className="ml-1.5">
                        {formatoMoneda(c.ventasSinCosto)} sin costo
                      </Etiqueta>
                    ) : null}
                  </Celda>
                  <Celda derecha ocultaMovil className="cifras text-tinta-media">
                    {c.productos}
                  </Celda>
                  <Celda derecha className="cifras whitespace-nowrap font-medium">
                    {formatoMoneda(c.ventas)}
                  </Celda>
                  <CeldasMargen fila={c} />
                </Fila>
              ))}
              <FilaTotal total={total} columnasAntes={2} />
            </Tabla>
          )}
          {total.ventasSinCosto.gt(0) ? (
            <p className="mt-2 text-[12px] text-tinta-suave">
              {formatoMoneda(total.ventasSinCosto)} en ventas sin costo registrado no entran en el costo, el margen
              ni su porcentaje.
            </p>
          ) : null}
        </Bloque>
      )}
    </section>
  );
}

function CeldasMargen({ fila }: { fila: Margen }) {
  const sinCosto = fila.margenPorcentaje === null;
  return (
    <>
      <Celda derecha ocultaMovil className="cifras whitespace-nowrap text-tinta-media">
        {sinCosto ? "—" : formatoMoneda(fila.costo)}
      </Celda>
      <Celda derecha className="cifras whitespace-nowrap">
        {sinCosto ? "—" : formatoMoneda(fila.margen)}
      </Celda>
      <Celda
        derecha
        className={`cifras whitespace-nowrap ${fila.margen.lt(0) ? "text-peligro-tinta" : "text-tinta-media"}`}
      >
        {fila.margenPorcentaje ? `${PORCENTAJE.format(fila.margenPorcentaje.toNumber())} %` : "—"}
      </Celda>
    </>
  );
}

function FilaTotal({ total, columnasAntes }: { total: Margen & { ventas: Prisma.Decimal }; columnasAntes: number }) {
  return (
    <tr className="border-t border-borde-fuerte bg-superficie-suave font-medium">
      <Celda>Total</Celda>
      {columnasAntes > 1 ? <Celda ocultaMovil>{""}</Celda> : null}
      <Celda derecha className="cifras whitespace-nowrap">
        {formatoMoneda(total.ventas)}
      </Celda>
      <CeldasMargen fila={total} />
    </tr>
  );
}
