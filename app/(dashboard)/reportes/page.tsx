import type { Metadata } from "next";
import Link from "next/link";

import { EncabezadoPagina, EstadoVacio, Pestanas } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { aDecimal } from "@/lib/calculos";
import { cantidad as formatoCantidad, formatoMoneda } from "@/lib/formato";
import { leerParametros, type ParametrosBusqueda } from "@/lib/listados";
import { prisma } from "@/lib/prisma";
import { consultaDePeriodo, leerPeriodo } from "@/lib/reportes/periodo";
import { ordenarProductos, ventasPorProducto } from "@/lib/reportes/productos";
import {
  totalesDeVentas,
  ventasPorCanal,
  ventasPorDia,
  ventasPorMetodo,
  ventasPorSucursal,
} from "@/lib/reportes/ventas";

import { NOMBRE_METODO } from "../caja/_components/opciones";
import {
  BarrasVentas,
  Bloque,
  EnlaceSecundario,
  FiltrosPeriodo,
  Indicador,
  PESTANAS_REPORTES,
  PORCENTAJE,
  Reparto,
  textoPeriodo,
} from "./_components/piezas";

export const metadata: Metadata = { title: "Reportes | Inversiones Ferrera" };

const NOMBRE_CANAL = { LOCAL: "En el local", PEDIDO: "Pedido" } as const;
const PRODUCTOS_TABLERO = 10;

/**
 * Tablero de ventas del administrador (sección 5.1 de Especificacion_Reportes.md).
 * Solo administrador: lo resuelve el middleware con `lib/permissions.ts`.
 */
export default async function ReportesPage({ searchParams }: { searchParams: ParametrosBusqueda }) {
  const parametros = await leerParametros(searchParams);
  const sucursales = await prisma.sucursal.findMany({
    select: { id: true, nombre: true },
    orderBy: { id: "asc" },
  });
  const { periodo, error } = leerPeriodo(
    parametros,
    sucursales.map((s) => s.id),
  );
  const { rango, sucursalId } = periodo;

  const [actual, anterior, barras, metodos, canales, porSucursal, productos] = await Promise.all([
    totalesDeVentas(prisma, rango, sucursalId),
    totalesDeVentas(prisma, periodo.anterior.rango, sucursalId),
    ventasPorDia(prisma, periodo, rango, sucursalId),
    ventasPorMetodo(prisma, rango, sucursalId),
    ventasPorCanal(prisma, rango, sucursalId),
    sucursalId === undefined && sucursales.length > 1 ? ventasPorSucursal(prisma, rango) : Promise.resolve([]),
    ventasPorProducto(prisma, rango, sucursalId),
  ]);

  const nombreSucursal = new Map(sucursales.map((s) => [s.id, s.nombre]));
  const masVendidos = ordenarProductos(productos, "ventas").slice(0, PRODUCTOS_TABLERO);
  const textoAnterior = `vs. ${textoPeriodo(periodo.anterior)}`;

  return (
    <section>
      <EncabezadoPagina
        titulo="Reportes"
        descripcion="Ventas y márgenes del período, comparados con el período anterior. Las ventas anuladas no cuentan."
      />
      <Pestanas items={PESTANAS_REPORTES} activa="/reportes" />
      <FiltrosPeriodo ruta="/reportes" periodo={periodo} sucursales={sucursales} error={error} />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador
          titulo="Ventas"
          valor={formatoMoneda(actual.total)}
          detalle={textoAnterior}
          actual={actual.total}
          anterior={anterior.total}
        />
        <Indicador
          titulo="Cantidad de ventas"
          valor={String(actual.cantidad)}
          detalle={`${anterior.cantidad} en el período anterior`}
          actual={aDecimal(actual.cantidad)}
          anterior={aDecimal(anterior.cantidad)}
        />
        <Indicador
          titulo="Ticket promedio"
          valor={actual.ticketPromedio ? formatoMoneda(actual.ticketPromedio) : "—"}
          detalle={anterior.ticketPromedio ? `${formatoMoneda(anterior.ticketPromedio)} antes` : "Sin ventas antes"}
          actual={actual.ticketPromedio ?? aDecimal(0)}
          anterior={anterior.ticketPromedio ?? aDecimal(0)}
        />
        <Indicador
          titulo="Margen bruto"
          valor={formatoMoneda(actual.margen)}
          detalle={
            actual.margenPorcentaje
              ? `${PORCENTAJE.format(actual.margenPorcentaje.toNumber())} % de las ventas con costo`
              : "Sin ventas con costo"
          }
          actual={actual.margen}
          anterior={anterior.margen}
        />
      </div>

      {actual.ventasSinCosto.gt(0) ? (
        <p className="-mt-2 mb-5 rounded-md bg-alerta-fondo px-3 py-2 text-[12px] text-alerta-tinta">
          {formatoMoneda(actual.ventasSinCosto)} en ventas de productos sin costo registrado: no entran en el
          margen. Se corrige registrando una compra de esos productos.{" "}
          <Link href={`/reportes/productos?${consultaDePeriodo(periodo, { orden: "margen-pct" })}`} className="underline underline-offset-2">
            Ver cuáles
          </Link>
        </p>
      ) : null}

      {actual.cantidad === 0 ? (
        <EstadoVacio icono="reportes" titulo="Sin ventas en este período">
          No hay ventas registradas entre el {textoPeriodo(periodo)}
          {sucursalId !== undefined ? ` en ${nombreSucursal.get(sucursalId)}` : ""}. Probá con otro período.
        </EstadoVacio>
      ) : (
        <>
          <Bloque titulo={barras.length > 0 && barras[0]!.desde !== barras[0]!.hasta ? "Ventas por semana" : "Ventas por día"}>
            <BarrasVentas barras={barras} />
          </Bloque>

          <div className="grid gap-x-4 lg:grid-cols-2">
            <Bloque titulo="Por método de pago">
              <Reparto
                total={actual.total}
                filas={metodos.map((m) => ({ clave: m.clave, nombre: NOMBRE_METODO[m.clave], total: m.total, cantidad: m.cantidad }))}
              />
            </Bloque>
            <Bloque titulo="Por canal">
              <Reparto
                total={actual.total}
                filas={canales.map((c) => ({ clave: c.clave, nombre: NOMBRE_CANAL[c.clave], total: c.total, cantidad: c.cantidad }))}
              />
            </Bloque>
            {porSucursal.length > 0 ? (
              <Bloque titulo="Por sucursal">
                <Reparto
                  total={actual.total}
                  filas={porSucursal.map((s) => ({
                    clave: String(s.clave),
                    nombre: nombreSucursal.get(s.clave) ?? `Sucursal ${s.clave}`,
                    total: s.total,
                    cantidad: s.cantidad,
                  }))}
                />
              </Bloque>
            ) : null}
          </div>

          <Bloque
            titulo="Productos más vendidos"
            acciones={
              <EnlaceSecundario href={`/reportes/productos?${consultaDePeriodo(periodo)}`}>
                Ver todos los productos
              </EnlaceSecundario>
            }
          >
            <Tabla
              columnas={[
                { label: "Producto" },
                { label: "Cantidad", derecha: true, ocultaMovil: true },
                { label: "Ventas", derecha: true },
                { label: "Margen", derecha: true, ocultaMovil: true },
              ]}
            >
              {masVendidos.map((p) => (
                <Fila key={p.productoId}>
                  <Celda>
                    <Link href={`/productos/${p.productoId}`} className="underline-offset-2 hover:underline">
                      {p.nombre}
                    </Link>
                    <span className="ml-1.5 text-[11px] text-tinta-suave">{p.categoria}</span>
                  </Celda>
                  <Celda derecha ocultaMovil className="cifras whitespace-nowrap text-tinta-media">
                    {formatoCantidad(p.cantidad, p.unidad)}
                  </Celda>
                  <Celda derecha className="cifras whitespace-nowrap font-medium">
                    {formatoMoneda(p.ventas)}
                  </Celda>
                  <Celda derecha ocultaMovil className="cifras whitespace-nowrap">
                    {p.margenPorcentaje ? (
                      <>
                        {formatoMoneda(p.margen)}
                        <span className="ml-1.5 text-tinta-suave">{PORCENTAJE.format(p.margenPorcentaje.toNumber())} %</span>
                      </>
                    ) : (
                      <span className="text-alerta-tinta">sin costo</span>
                    )}
                  </Celda>
                </Fila>
              ))}
            </Tabla>
          </Bloque>
        </>
      )}
    </section>
  );
}
