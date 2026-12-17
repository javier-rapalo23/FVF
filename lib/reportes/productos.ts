import { Prisma, type UnidadVenta } from "@prisma/client";

import { aDecimal } from "@/lib/calculos";

import type { Rango } from "./periodo";
import { armarMargen, COLUMNAS_MARGEN_SQL, filtroVentasSql, type Margen } from "./ventas";

/*
 * Ventas y márgenes por producto y por categoría (sección 5.2 de
 * Especificacion_Reportes.md). Una sola consulta agrupada por producto; las
 * categorías se suman a partir de ella, así los dos totales siempre coinciden.
 */

type Db = Prisma.TransactionClient;

export type FilaProducto = Margen & {
  productoId: number;
  nombre: string;
  categoriaId: number;
  categoria: string;
  unidad: UnidadVenta;
  cantidad: Prisma.Decimal;
  ventas: Prisma.Decimal;
};

export type FilaCategoria = Margen & {
  categoriaId: number;
  categoria: string;
  productos: number;
  ventas: Prisma.Decimal;
};

export const ORDENES_PRODUCTO = [
  { valor: "ventas", label: "Ventas" },
  { valor: "margen", label: "Margen" },
  { valor: "margen-pct", label: "Margen %" },
  { valor: "costo", label: "Costo" },
  { valor: "cantidad", label: "Cantidad" },
  { valor: "nombre", label: "Nombre" },
] as const;

export type OrdenProducto = (typeof ORDENES_PRODUCTO)[number]["valor"];

export async function ventasPorProducto(
  db: Db,
  rango: Rango,
  sucursalId: number | undefined,
  categoriaId?: number,
): Promise<FilaProducto[]> {
  const filas = await db.$queryRaw<
    {
      productoId: number;
      nombre: string;
      categoriaId: number;
      categoria: string;
      unidad: UnidadVenta;
      cantidad: Prisma.Decimal;
      ventas: Prisma.Decimal;
      ventasConCosto: Prisma.Decimal;
      costo: Prisma.Decimal;
      ventasSinCosto: Prisma.Decimal;
    }[]
  >`
    SELECT p."id" AS "productoId", p."nombre", c."id" AS "categoriaId", c."nombre" AS "categoria",
      p."unidadVenta"::text AS "unidad",
      SUM(d."cantidad") AS "cantidad", SUM(d."subtotal") AS "ventas",
      ${COLUMNAS_MARGEN_SQL}
    FROM "DetalleVenta" d
    JOIN "Venta" v ON v."id" = d."ventaId"
    JOIN "Producto" p ON p."id" = d."productoId"
    JOIN "Categoria" c ON c."id" = p."categoriaId"
    WHERE ${filtroVentasSql(rango, sucursalId)}
      ${categoriaId === undefined ? Prisma.empty : Prisma.sql`AND p."categoriaId" = ${categoriaId}`}
    GROUP BY p."id", c."id"`;

  return filas.map((f) => ({
    productoId: f.productoId,
    nombre: f.nombre,
    categoriaId: f.categoriaId,
    categoria: f.categoria,
    unidad: f.unidad,
    cantidad: aDecimal(f.cantidad),
    ventas: aDecimal(f.ventas),
    ...armarMargen(aDecimal(f.ventasConCosto), aDecimal(f.costo), aDecimal(f.ventasSinCosto)),
  }));
}

export function agruparPorCategoria(filas: readonly FilaProducto[]): FilaCategoria[] {
  const porCategoria = new Map<
    number,
    { categoria: string; productos: number; ventas: Prisma.Decimal; conCosto: Prisma.Decimal; costo: Prisma.Decimal; sinCosto: Prisma.Decimal }
  >();
  for (const f of filas) {
    const actual = porCategoria.get(f.categoriaId) ?? {
      categoria: f.categoria,
      productos: 0,
      ventas: aDecimal(0),
      conCosto: aDecimal(0),
      costo: aDecimal(0),
      sinCosto: aDecimal(0),
    };
    actual.productos += 1;
    actual.ventas = actual.ventas.plus(f.ventas);
    actual.conCosto = actual.conCosto.plus(f.ventasConCosto);
    actual.costo = actual.costo.plus(f.costo);
    actual.sinCosto = actual.sinCosto.plus(f.ventasSinCosto);
    porCategoria.set(f.categoriaId, actual);
  }
  return [...porCategoria]
    .map(([categoriaId, c]) => ({
      categoriaId,
      categoria: c.categoria,
      productos: c.productos,
      ventas: c.ventas,
      ...armarMargen(c.conCosto, c.costo, c.sinCosto),
    }))
    .sort((a, b) => b.ventas.comparedTo(a.ventas));
}

/** Suma de varias filas, para la fila de total. */
export function totalDeFilas(filas: readonly (Margen & { ventas: Prisma.Decimal })[]): Margen & { ventas: Prisma.Decimal } {
  const suma = (campo: "ventas" | "ventasConCosto" | "costo" | "ventasSinCosto") =>
    filas.reduce((total, f) => total.plus(f[campo]), aDecimal(0));
  return { ventas: suma("ventas"), ...armarMargen(suma("ventasConCosto"), suma("costo"), suma("ventasSinCosto")) };
}

export function ordenarProductos(filas: FilaProducto[], orden: OrdenProducto): FilaProducto[] {
  const comparar: Record<OrdenProducto, (a: FilaProducto, b: FilaProducto) => number> = {
    ventas: (a, b) => b.ventas.comparedTo(a.ventas),
    margen: (a, b) => b.margen.comparedTo(a.margen),
    // Los que no tienen margen calculable van al final.
    "margen-pct": (a, b) =>
      (b.margenPorcentaje ?? aDecimal(-Infinity)).comparedTo(a.margenPorcentaje ?? aDecimal(-Infinity)),
    costo: (a, b) => b.costo.comparedTo(a.costo),
    cantidad: (a, b) => b.cantidad.comparedTo(a.cantidad),
    nombre: (a, b) => a.nombre.localeCompare(b.nombre, "es"),
  };
  return filas.sort((a, b) => comparar[orden](a, b) || a.nombre.localeCompare(b.nombre, "es"));
}
