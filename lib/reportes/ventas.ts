import { Prisma, type Canal, type MetodoPago } from "@prisma/client";

import { aDecimal } from "@/lib/calculos";
import { sumarDias } from "@/lib/fecha";

import { contarDias, type Dias, type Rango } from "./periodo";

/*
 * Ventas del período para el tablero (secciones 3 y 5.1 de
 * Especificacion_Reportes.md). Cuentan las ventas no anuladas, ubicadas por
 * `Venta.fecha` en el día del negocio. Todo se agrega en la base.
 */

type Db = Prisma.TransactionClient;

/** Zona del negocio para agrupar por día en SQL. `fecha` se guarda en UTC sin zona. */
export const DIA_LOCAL_SQL = Prisma.sql`((v."fecha" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Tegucigalpa')::date`;

export function filtroVentasSql(rango: Rango, sucursalId: number | undefined): Prisma.Sql {
  return Prisma.sql`v."anulada" = false
    AND v."fecha" >= ${rango.inicio} AND v."fecha" < ${rango.fin}
    ${sucursalId === undefined ? Prisma.empty : Prisma.sql`AND v."sucursalId" = ${sucursalId}`}`;
}

function filtroVentas(rango: Rango, sucursalId: number | undefined): Prisma.VentaWhereInput {
  return {
    anulada: false,
    fecha: { gte: rango.inicio, lt: rango.fin },
    ...(sucursalId === undefined ? {} : { sucursalId }),
  };
}

export type Margen = {
  /** Ventas de líneas con costo: la base del margen. */
  ventasConCosto: Prisma.Decimal;
  costo: Prisma.Decimal;
  margen: Prisma.Decimal;
  /** Porcentaje sobre las ventas con costo; nulo si no hay ninguna. */
  margenPorcentaje: Prisma.Decimal | null;
  /** Ventas de líneas sin costo registrado: no entran en el margen. */
  ventasSinCosto: Prisma.Decimal;
};

export function armarMargen(
  ventasConCosto: Prisma.Decimal,
  costo: Prisma.Decimal,
  ventasSinCosto: Prisma.Decimal,
): Margen {
  const margen = ventasConCosto.minus(costo);
  return {
    ventasConCosto,
    costo,
    margen,
    margenPorcentaje: ventasConCosto.isZero()
      ? null
      : margen.div(ventasConCosto).mul(100).toDecimalPlaces(1),
    ventasSinCosto,
  };
}

/**
 * Columnas SQL de margen sobre `DetalleVenta d`. El costo de cada línea se
 * redondea a centavos, igual que su subtotal.
 */
export const COLUMNAS_MARGEN_SQL = Prisma.sql`
  COALESCE(SUM(d."subtotal") FILTER (WHERE d."costoUnitario" IS NOT NULL), 0) AS "ventasConCosto",
  COALESCE(SUM(ROUND(d."cantidad" * d."costoUnitario", 2)), 0) AS "costo",
  COALESCE(SUM(d."subtotal") FILTER (WHERE d."costoUnitario" IS NULL), 0) AS "ventasSinCosto"`;

export type TotalesVentas = Margen & {
  total: Prisma.Decimal;
  cantidad: number;
  /** Nulo si no hubo ventas. */
  ticketPromedio: Prisma.Decimal | null;
};

export async function totalesDeVentas(
  db: Db,
  rango: Rango,
  sucursalId: number | undefined,
): Promise<TotalesVentas> {
  const [ventas, [margen]] = await Promise.all([
    db.venta.aggregate({
      where: filtroVentas(rango, sucursalId),
      _sum: { total: true },
      _count: { _all: true },
    }),
    db.$queryRaw<{ ventasConCosto: Prisma.Decimal; costo: Prisma.Decimal; ventasSinCosto: Prisma.Decimal }[]>`
      SELECT ${COLUMNAS_MARGEN_SQL}
      FROM "DetalleVenta" d JOIN "Venta" v ON v."id" = d."ventaId"
      WHERE ${filtroVentasSql(rango, sucursalId)}`,
  ]);
  const total = ventas._sum.total ?? aDecimal(0);
  const cantidad = ventas._count._all;
  return {
    total,
    cantidad,
    ticketPromedio: cantidad === 0 ? null : total.div(cantidad).toDecimalPlaces(2),
    ...armarMargen(aDecimal(margen!.ventasConCosto), aDecimal(margen!.costo), aDecimal(margen!.ventasSinCosto)),
  };
}

export type Barra = { desde: string; hasta: string; total: Prisma.Decimal; cantidad: number };

/** Con más días que este, las barras pasan a ser semanales. */
export const MAXIMO_BARRAS_DIARIAS = 62;

/**
 * Ventas por día del período, incluidos los días sin ventas. Con más de
 * `MAXIMO_BARRAS_DIARIAS` días se agrupan de a 7, empezando por el primero.
 */
export async function ventasPorDia(
  db: Db,
  dias: Dias,
  rango: Rango,
  sucursalId: number | undefined,
): Promise<Barra[]> {
  const filas = await db.$queryRaw<{ dia: Date; total: Prisma.Decimal; cantidad: number }[]>`
    SELECT ${DIA_LOCAL_SQL} AS "dia", SUM(v."total") AS "total", COUNT(*)::int AS "cantidad"
    FROM "Venta" v
    WHERE ${filtroVentasSql(rango, sucursalId)}
    GROUP BY 1`;
  const porDia = new Map(filas.map((f) => [f.dia.toISOString().slice(0, 10), f]));

  const tamano = contarDias(dias) > MAXIMO_BARRAS_DIARIAS ? 7 : 1;
  const barras: Barra[] = [];
  for (let inicio = dias.desde; inicio <= dias.hasta; inicio = sumarDias(inicio, tamano)) {
    const fin = [sumarDias(inicio, tamano - 1), dias.hasta].sort()[0]!;
    const barra: Barra = { desde: inicio, hasta: fin, total: aDecimal(0), cantidad: 0 };
    for (let dia = inicio; dia <= fin; dia = sumarDias(dia, 1)) {
      const fila = porDia.get(dia);
      if (fila) {
        barra.total = barra.total.plus(fila.total);
        barra.cantidad += fila.cantidad;
      }
    }
    barras.push(barra);
  }
  return barras;
}

export type Parte<T> = { clave: T; total: Prisma.Decimal; cantidad: number };

export async function ventasPorMetodo(
  db: Db,
  rango: Rango,
  sucursalId: number | undefined,
): Promise<Parte<MetodoPago>[]> {
  const filas = await db.venta.groupBy({
    by: ["metodoPago"],
    where: filtroVentas(rango, sucursalId),
    _sum: { total: true },
    _count: { _all: true },
  });
  return ordenar(filas.map((f) => ({ clave: f.metodoPago, total: f._sum.total ?? aDecimal(0), cantidad: f._count._all })));
}

export async function ventasPorCanal(
  db: Db,
  rango: Rango,
  sucursalId: number | undefined,
): Promise<Parte<Canal>[]> {
  const filas = await db.venta.groupBy({
    by: ["canal"],
    where: filtroVentas(rango, sucursalId),
    _sum: { total: true },
    _count: { _all: true },
  });
  return ordenar(filas.map((f) => ({ clave: f.canal, total: f._sum.total ?? aDecimal(0), cantidad: f._count._all })));
}

export async function ventasPorSucursal(db: Db, rango: Rango): Promise<Parte<number>[]> {
  const filas = await db.venta.groupBy({
    by: ["sucursalId"],
    where: filtroVentas(rango, undefined),
    _sum: { total: true },
    _count: { _all: true },
  });
  return ordenar(filas.map((f) => ({ clave: f.sucursalId, total: f._sum.total ?? aDecimal(0), cantidad: f._count._all })));
}

function ordenar<T>(partes: Parte<T>[]): Parte<T>[] {
  return partes.sort((a, b) => b.total.comparedTo(a.total));
}
