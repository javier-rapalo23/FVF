import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { EncabezadoPagina, Pestanas, Tarjeta } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { aDecimal } from "@/lib/calculos";
import { diaDelNegocio } from "@/lib/fecha";
import { cantidad as formatoCantidad, formatoMoneda } from "@/lib/formato";
import { leerParametros, type ParametrosBusqueda } from "@/lib/listados";
import { prisma } from "@/lib/prisma";
import { leerPeriodo } from "@/lib/reportes/periodo";
import {
  DIAS_SIN_MOVIMIENTO,
  mermasDelPeriodo,
  sinMovimiento,
  stockBajo,
  valorDelInventario,
  type ValorInventario,
} from "@/lib/reportes/stock";

import {
  Bloque,
  fechaCorta,
  FiltrosPeriodo,
  Indicador,
  PESTANAS_REPORTES,
  PORCENTAJE,
  parte,
  textoPeriodo,
} from "../_components/piezas";

export const metadata: Metadata = { title: "Reporte de stock | Inversiones Ferrera" };

const PRODUCTOS_A_MOSTRAR = 50;

/**
 * Valor del inventario, stock bajo, productos sin movimiento y mermas
 * (sección 6.1 de Especificacion_Reportes.md). El inventario es el de hoy; el
 * período elegido solo cambia las mermas.
 */
export default async function ReporteStockPage({ searchParams }: { searchParams: ParametrosBusqueda }) {
  const parametros = await leerParametros(searchParams);
  const sucursales = await prisma.sucursal.findMany({ select: { id: true, nombre: true }, orderBy: { id: "asc" } });
  const { periodo, error } = leerPeriodo(
    parametros,
    sucursales.map((s) => s.id),
  );
  const { sucursalId } = periodo;
  const hoy = diaDelNegocio();

  const [valor, bajos, quietos, mermas, mermasAnteriores] = await Promise.all([
    valorDelInventario(prisma, sucursalId),
    stockBajo(prisma, sucursalId),
    sinMovimiento(prisma, sucursalId, hoy),
    mermasDelPeriodo(prisma, periodo.rango, sucursalId),
    mermasDelPeriodo(prisma, periodo.anterior.rango, sucursalId),
  ]);

  const variasSucursales = sucursalId === undefined && sucursales.length > 1;
  const valorQuieto = quietos.reduce((suma, f) => (f.valor ? suma.plus(f.valor) : suma), aDecimal(0));
  const enlaceInventario = (productoId: number, sucursal: number) => `/inventario/${productoId}?sucursal=${sucursal}`;

  return (
    <section>
      <EncabezadoPagina
        titulo="Reportes"
        descripcion="Cuánto vale la mercadería que hay hoy, qué falta reponer, qué no se mueve y cuánto se perdió en mermas. El período solo cambia las mermas."
      />
      <Pestanas items={PESTANAS_REPORTES} activa="/reportes/stock" />
      <FiltrosPeriodo ruta="/reportes/stock" periodo={periodo} sucursales={sucursales} error={error} />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador
          titulo="Inventario al costo"
          valor={formatoMoneda(valor.total.costo)}
          detalle="Stock de hoy, de los productos con costo"
        />
        <Indicador
          titulo="A precio de venta"
          valor={formatoMoneda(valor.total.venta)}
          detalle={`Margen potencial ${formatoMoneda(valor.total.venta.minus(valor.total.costo))}`}
        />
        <Indicador
          titulo="Stock bajo"
          valor={String(bajos.length)}
          detalle={`${bajos.length === 1 ? "producto" : "productos"} debajo del mínimo${variasSucursales ? ", por sucursal" : ""}`}
        />
        <Indicador
          titulo="Mermas del período"
          valor={formatoMoneda(mermas.valor)}
          detalle={`${mermas.registros} ${mermas.registros === 1 ? "registro" : "registros"} · vs. ${textoPeriodo(periodo.anterior)}`}
          actual={mermas.valor}
          anterior={mermasAnteriores.valor}
          subirEsMalo
        />
      </div>

      {valor.total.productosSinCosto > 0 ? (
        <p className="-mt-2 mb-5 rounded-md bg-alerta-fondo px-3 py-2 text-[12px] text-alerta-tinta">
          {valor.total.productosSinCosto}{" "}
          {valor.total.productosSinCosto === 1 ? "producto con stock no tiene" : "productos con stock no tienen"} costo
          registrado ({formatoMoneda(valor.total.ventaSinCosto)} a precio de venta): no entran en el valor del
          inventario. Se corrige registrando una compra de esos productos.
        </p>
      ) : null}

      {/* ------------------------------------------------------------ Valor */}
      {variasSucursales ? (
        <Bloque titulo="Valor por sucursal">
          <TablaValor
            primera="Sucursal"
            filas={valor.porSucursal.map((s) => ({
              clave: s.sucursalId,
              nombre: (
                <Link href={`/inventario?sucursal=${s.sucursalId}`} className="underline-offset-2 hover:underline">
                  {s.sucursal}
                </Link>
              ),
              valor: s,
            }))}
            total={valor.total}
          />
        </Bloque>
      ) : null}

      <Bloque titulo="Valor por categoría">
        {valor.porCategoria.length === 0 ? (
          <SinFilas>No hay productos con stock{sucursalId !== undefined ? " en esta sucursal" : ""}.</SinFilas>
        ) : (
          <TablaValor
            primera="Categoría"
            filas={valor.porCategoria.map((c) => ({ clave: c.categoriaId, nombre: c.categoria, valor: c }))}
            total={valor.total}
          />
        )}
      </Bloque>

      {/* ------------------------------------------------------- Stock bajo */}
      <Bloque titulo={`Stock bajo · ${bajos.length}`}>
        {bajos.length === 0 ? (
          <SinFilas>Ningún producto está debajo de su stock mínimo.</SinFilas>
        ) : (
          <Tabla
            columnas={[
              { label: "Producto" },
              ...(variasSucursales ? [{ label: "Sucursal" }] : []),
              { label: "Stock", derecha: true },
              { label: "Mínimo", derecha: true, ocultaMovil: true },
              { label: "Faltan", derecha: true },
            ]}
          >
            {bajos.slice(0, PRODUCTOS_A_MOSTRAR).map((f) => (
              <Fila key={`${f.productoId}-${f.sucursalId}`}>
                <Celda>
                  <Link href={enlaceInventario(f.productoId, f.sucursalId)} className="underline-offset-2 hover:underline">
                    {f.nombre}
                  </Link>
                  <span className="ml-1.5 text-[11px] text-tinta-suave">{f.categoria}</span>
                </Celda>
                {variasSucursales ? <Celda className="text-tinta-media">{f.sucursal}</Celda> : null}
                <Celda derecha className={`cifras whitespace-nowrap ${f.stock.lte(0) ? "text-peligro-tinta" : ""}`}>
                  {formatoCantidad(f.stock, f.unidad)}
                </Celda>
                <Celda derecha ocultaMovil className="cifras whitespace-nowrap text-tinta-media">
                  {formatoCantidad(f.stockMinimo, f.unidad)}
                </Celda>
                <Celda derecha className="cifras whitespace-nowrap font-medium">
                  {formatoCantidad(f.faltante, f.unidad)}
                </Celda>
              </Fila>
            ))}
          </Tabla>
        )}
        <MasFilas total={bajos.length} />
      </Bloque>

      {/* --------------------------------------------------- Sin movimiento */}
      <Bloque titulo={`Sin ventas en los últimos ${DIAS_SIN_MOVIMIENTO} días · ${quietos.length}`}>
        {quietos.length === 0 ? (
          <SinFilas>Todos los productos con stock se vendieron en los últimos {DIAS_SIN_MOVIMIENTO} días.</SinFilas>
        ) : (
          <>
            <Tabla
              columnas={[
                { label: "Producto" },
                ...(variasSucursales ? [{ label: "Sucursal" }] : []),
                { label: "Stock", derecha: true },
                { label: "Valor al costo", derecha: true },
                { label: "Última venta", derecha: true, ocultaMovil: true },
              ]}
            >
              {quietos.slice(0, PRODUCTOS_A_MOSTRAR).map((f) => (
                <Fila key={`${f.productoId}-${f.sucursalId}`}>
                  <Celda>
                    <Link href={enlaceInventario(f.productoId, f.sucursalId)} className="underline-offset-2 hover:underline">
                      {f.nombre}
                    </Link>
                    <span className="ml-1.5 text-[11px] text-tinta-suave">{f.categoria}</span>
                  </Celda>
                  {variasSucursales ? <Celda className="text-tinta-media">{f.sucursal}</Celda> : null}
                  <Celda derecha className="cifras whitespace-nowrap">
                    {formatoCantidad(f.stock, f.unidad)}
                  </Celda>
                  <Celda derecha className="cifras whitespace-nowrap">
                    {f.valor ? formatoMoneda(f.valor) : <span className="text-alerta-tinta">sin costo</span>}
                  </Celda>
                  <Celda derecha ocultaMovil className="whitespace-nowrap text-tinta-media">
                    {f.ultimaVenta ? fechaCorta(diaDelNegocio(f.ultimaVenta)) : "Nunca"}
                  </Celda>
                </Fila>
              ))}
            </Tabla>
            <p className="mt-2 text-[12px] text-tinta-suave">
              {formatoMoneda(valorQuieto)} al costo inmovilizados en productos sin ventas.
            </p>
          </>
        )}
        <MasFilas total={quietos.length} />
      </Bloque>

      {/* ------------------------------------------------------------ Mermas */}
      <Bloque titulo={`Mermas · ${textoPeriodo(periodo)}`}>
        {mermas.registros === 0 ? (
          <SinFilas>No se registraron mermas en el período.</SinFilas>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Tabla
              columnas={[
                { label: "Producto" },
                { label: "Cantidad", derecha: true },
                { label: "Valor", derecha: true },
              ]}
            >
              {mermas.porProducto.map((f) => (
                <Fila key={f.productoId}>
                  <Celda>
                    {f.nombre}
                    <span className="ml-1.5 text-[11px] text-tinta-suave">
                      {f.registros} {f.registros === 1 ? "registro" : "registros"}
                    </span>
                  </Celda>
                  <Celda derecha className="cifras whitespace-nowrap text-tinta-media">
                    {formatoCantidad(f.cantidad, f.unidad)}
                  </Celda>
                  <Celda derecha className="cifras whitespace-nowrap font-medium">
                    {f.valor ? formatoMoneda(f.valor) : <span className="font-normal text-alerta-tinta">sin costo</span>}
                  </Celda>
                </Fila>
              ))}
              <FilaTotalSimple columnas={1} valor={formatoMoneda(mermas.valor)} />
            </Tabla>
            <Tabla
              columnas={[
                { label: "Motivo" },
                { label: "Registros", derecha: true, ocultaMovil: true },
                { label: "Valor", derecha: true },
              ]}
            >
              {mermas.porMotivo.map((m) => (
                <Fila key={m.motivo}>
                  <Celda>{m.motivo}</Celda>
                  <Celda derecha ocultaMovil className="cifras text-tinta-media">
                    {m.registros}
                  </Celda>
                  <Celda derecha className="cifras whitespace-nowrap">
                    {formatoMoneda(m.valor)}
                    {!mermas.valor.isZero() ? (
                      <span className="ml-2 inline-block w-11 text-right text-tinta-suave">
                        {PORCENTAJE.format(parte(m.valor, mermas.valor))} %
                      </span>
                    ) : null}
                  </Celda>
                </Fila>
              ))}
            </Tabla>
          </div>
        )}
        {mermas.registros > 0 ? (
          <p className="mt-2 text-[12px] text-tinta-suave">
            Valuadas al costo actual de cada producto, no al de la fecha de la merma.
            {mermas.registrosSinCosto > 0
              ? ` ${mermas.registrosSinCosto} ${mermas.registrosSinCosto === 1 ? "registro de un producto sin costo no se pudo valuar" : "registros de productos sin costo no se pudieron valuar"}.`
              : ""}
          </p>
        ) : null}
      </Bloque>
    </section>
  );
}

function TablaValor({
  primera,
  filas,
  total,
}: {
  primera: string;
  filas: readonly { clave: number; nombre: ReactNode; valor: ValorInventario }[];
  total: ValorInventario;
}) {
  return (
    <Tabla
      columnas={[
        { label: primera },
        { label: "Al costo", derecha: true },
        { label: "A precio de venta", derecha: true, ocultaMovil: true },
        { label: "% del valor", derecha: true, ocultaMovil: true },
        { label: "Sin costo", derecha: true },
      ]}
    >
      {filas.map((f) => (
        <Fila key={f.clave}>
          <Celda>{f.nombre}</Celda>
          <CeldasValor valor={f.valor} total={total.costo} />
        </Fila>
      ))}
      <tr className="border-t border-borde-fuerte bg-superficie-suave font-medium">
        <Celda>Total</Celda>
        <CeldasValor valor={total} total={total.costo} />
      </tr>
    </Tabla>
  );
}

function CeldasValor({ valor, total }: { valor: ValorInventario; total: ValorInventario["costo"] }) {
  return (
    <>
      <Celda derecha className="cifras whitespace-nowrap font-medium">
        {formatoMoneda(valor.costo)}
      </Celda>
      <Celda derecha ocultaMovil className="cifras whitespace-nowrap text-tinta-media">
        {formatoMoneda(valor.venta)}
      </Celda>
      <Celda derecha ocultaMovil className="cifras whitespace-nowrap text-tinta-media">
        {PORCENTAJE.format(parte(valor.costo, total))} %
      </Celda>
      <Celda derecha className="whitespace-nowrap text-[12px]">
        {valor.productosSinCosto > 0 ? (
          <span className="text-alerta-tinta" title={`${formatoMoneda(valor.ventaSinCosto)} a precio de venta`}>
            {valor.productosSinCosto} {valor.productosSinCosto === 1 ? "producto" : "productos"}
          </span>
        ) : (
          <span className="text-tinta-suave">—</span>
        )}
      </Celda>
    </>
  );
}

function FilaTotalSimple({ columnas, valor }: { columnas: number; valor: string }) {
  return (
    <tr className="border-t border-borde-fuerte bg-superficie-suave font-medium">
      <Celda>Total</Celda>
      {Array.from({ length: columnas }, (_, i) => (
        <Celda key={i}>{""}</Celda>
      ))}
      <Celda derecha className="cifras whitespace-nowrap">
        {valor}
      </Celda>
    </tr>
  );
}

function SinFilas({ children }: { children: ReactNode }) {
  return <Tarjeta className="px-4 py-4 text-[13px] text-tinta-media">{children}</Tarjeta>;
}

function MasFilas({ total }: { total: number }) {
  if (total <= PRODUCTOS_A_MOSTRAR) return null;
  return (
    <p className="mt-2 text-[12px] text-tinta-suave">
      Se muestran {PRODUCTOS_A_MOSTRAR} de {total}. El resto está en la pantalla de inventario.
    </p>
  );
}
