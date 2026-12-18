import { Prisma, type UnidadVenta } from "@prisma/client";

import { aDecimal } from "@/lib/calculos";
import { inicioYFinDelDia, sumarDias } from "@/lib/fecha";

import type { Rango } from "./periodo";

/*
 * Stock para los reportes (sección 6.1 de Especificacion_Reportes.md): valor
 * del inventario, stock bajo, productos sin movimiento y mermas del período.
 * El inventario es el de hoy; solo las mermas dependen del período. Todo se
 * agrega en la base.
 */

type Db = Prisma.TransactionClient;

const CERO = aDecimal(0);

/** Sin ventas en estos días, un producto con stock está "sin movimiento". */
export const DIAS_SIN_MOVIMIENTO = 30;

function filtroSucursal(columna: Prisma.Sql, sucursalId: number | undefined): Prisma.Sql {
  return sucursalId === undefined ? Prisma.empty : Prisma.sql`AND ${columna} = ${sucursalId}`;
}

/* ------------------------------------------------------------------ Valor */

export type ValorInventario = {
  /** Σ stock × `costoActual` de los productos con costo. */
  costo: Prisma.Decimal;
  /** Σ stock × precio minorista de los mismos productos: comparable con `costo`. */
  venta: Prisma.Decimal;
  /** Productos con stock y sin costo registrado: no entran en `costo` ni en `venta`. */
  productosSinCosto: number;
  /** Lo que valen esos productos a precio minorista. */
  ventaSinCosto: Prisma.Decimal;
};

export type ValorPorSucursal = ValorInventario & { sucursalId: number; sucursal: string };
export type ValorPorCategoria = ValorInventario & { categoriaId: number; categoria: string };

export type InventarioValorizado = {
  total: ValorInventario;
  porSucursal: ValorPorSucursal[];
  porCategoria: ValorPorCategoria[];
};

type AcumuladoValor = {
  costo: Prisma.Decimal;
  venta: Prisma.Decimal;
  ventaSinCosto: Prisma.Decimal;
  /** Ids de producto sin costo: un producto en dos sucursales cuenta una vez. */
  sinCosto: Set<number>;
};

function acumuladoVacio(): AcumuladoValor {
  return { costo: CERO, venta: CERO, ventaSinCosto: CERO, sinCosto: new Set() };
}

function cerrarValor(a: AcumuladoValor): ValorInventario {
  return { costo: a.costo, venta: a.venta, productosSinCosto: a.sinCosto.size, ventaSinCosto: a.ventaSinCosto };
}

/**
 * Valor del stock de hoy. Solo cuenta el stock positivo, igual que la
 * pantalla de inventario (un negativo no es mercadería que valga), y cada
 * producto se redondea a centavos antes de sumar. Incluye los productos
 * inactivos que todavía tienen stock.
 */
export async function valorDelInventario(db: Db, sucursalId: number | undefined): Promise<InventarioValorizado> {
  const filas = await db.$queryRaw<
    {
      sucursalId: number;
      sucursal: string;
      categoriaId: number;
      categoria: string;
      costo: Prisma.Decimal;
      venta: Prisma.Decimal;
      ventaSinCosto: Prisma.Decimal;
      sinCosto: number[];
    }[]
  >`
    SELECT s."id" AS "sucursalId", s."nombre" AS "sucursal", c."id" AS "categoriaId", c."nombre" AS "categoria",
      COALESCE(SUM(ROUND(st."cantidad" * p."costoActual", 2)), 0) AS "costo",
      COALESCE(SUM(ROUND(st."cantidad" * p."precioMinorista", 2)) FILTER (WHERE p."costoActual" IS NOT NULL), 0) AS "venta",
      COALESCE(SUM(ROUND(st."cantidad" * p."precioMinorista", 2)) FILTER (WHERE p."costoActual" IS NULL), 0) AS "ventaSinCosto",
      COALESCE(ARRAY_AGG(p."id") FILTER (WHERE p."costoActual" IS NULL), '{}') AS "sinCosto"
    FROM "Stock" st
    JOIN "Producto" p ON p."id" = st."productoId"
    JOIN "Categoria" c ON c."id" = p."categoriaId"
    JOIN "Sucursal" s ON s."id" = st."sucursalId"
    WHERE st."cantidad" > 0 ${filtroSucursal(Prisma.sql`st."sucursalId"`, sucursalId)}
    GROUP BY s."id", c."id"`;

  // Sucursales y categorías salen de la misma consulta: sus totales siempre coinciden.
  type Grupo = AcumuladoValor & { nombre: string };
  const total = acumuladoVacio();
  const porSucursal = new Map<number, Grupo>();
  const porCategoria = new Map<number, Grupo>();
  const grupo = (mapa: Map<number, Grupo>, id: number, nombre: string): Grupo => {
    const existente = mapa.get(id);
    if (existente) return existente;
    const nuevo = { ...acumuladoVacio(), nombre };
    mapa.set(id, nuevo);
    return nuevo;
  };

  for (const f of filas) {
    const destinos = [total, grupo(porSucursal, f.sucursalId, f.sucursal), grupo(porCategoria, f.categoriaId, f.categoria)];
    for (const d of destinos) {
      d.costo = d.costo.plus(f.costo);
      d.venta = d.venta.plus(f.venta);
      d.ventaSinCosto = d.ventaSinCosto.plus(f.ventaSinCosto);
      for (const id of f.sinCosto) d.sinCosto.add(id);
    }
  }

  const deMayorAMenor = (a: ValorInventario, b: ValorInventario) =>
    b.costo.comparedTo(a.costo) || b.ventaSinCosto.comparedTo(a.ventaSinCosto);
  return {
    total: cerrarValor(total),
    porSucursal: [...porSucursal]
      .map(([sucursalId, a]) => ({ sucursalId, sucursal: a.nombre, ...cerrarValor(a) }))
      .sort((a, b) => a.sucursalId - b.sucursalId),
    porCategoria: [...porCategoria]
      .map(([categoriaId, a]) => ({ categoriaId, categoria: a.nombre, ...cerrarValor(a) }))
      .sort(deMayorAMenor),
  };
}

/* ------------------------------------------------------------- Stock bajo */

export type FilaStockBajo = {
  productoId: number;
  nombre: string;
  categoria: string;
  unidad: UnidadVenta;
  sucursalId: number;
  sucursal: string;
  stock: Prisma.Decimal;
  stockMinimo: Prisma.Decimal;
  /** Lo que falta para llegar al mínimo. */
  faltante: Prisma.Decimal;
};

/**
 * Productos activos con stock por debajo de su mínimo, por sucursal. Sin fila
 * de stock en una sucursal = 0, igual que en inventario y en caja.
 */
export async function stockBajo(db: Db, sucursalId: number | undefined): Promise<FilaStockBajo[]> {
  const filas = await db.$queryRaw<Omit<FilaStockBajo, "faltante">[]>`
    SELECT p."id" AS "productoId", p."nombre", c."nombre" AS "categoria", p."unidadVenta"::text AS "unidad",
      s."id" AS "sucursalId", s."nombre" AS "sucursal",
      COALESCE(st."cantidad", 0) AS "stock", p."stockMinimo"
    FROM "Producto" p
    CROSS JOIN "Sucursal" s
    JOIN "Categoria" c ON c."id" = p."categoriaId"
    LEFT JOIN "Stock" st ON st."productoId" = p."id" AND st."sucursalId" = s."id"
    WHERE p."activo" = true AND p."stockMinimo" IS NOT NULL
      AND COALESCE(st."cantidad", 0) < p."stockMinimo"
      ${filtroSucursal(Prisma.sql`s."id"`, sucursalId)}`;

  return filas
    .map((f) => {
      const stock = aDecimal(f.stock);
      const stockMinimo = aDecimal(f.stockMinimo);
      return { ...f, stock, stockMinimo, faltante: stockMinimo.minus(stock) };
    })
    .sort(
      (a, b) =>
        // Primero los que están más lejos del mínimo, en proporción.
        proporcion(a).comparedTo(proporcion(b)) || a.nombre.localeCompare(b.nombre, "es") || a.sucursalId - b.sucursalId,
    );
}

function proporcion(f: { stock: Prisma.Decimal; stockMinimo: Prisma.Decimal }): Prisma.Decimal {
  return f.stockMinimo.isZero() ? f.stock : f.stock.div(f.stockMinimo);
}

/* ---------------------------------------------------------- Sin movimiento */

export type FilaSinMovimiento = {
  productoId: number;
  nombre: string;
  categoria: string;
  unidad: UnidadVenta;
  sucursalId: number;
  sucursal: string;
  stock: Prisma.Decimal;
  /** Stock × costo actual; nulo si el producto no tiene costo. */
  valor: Prisma.Decimal | null;
  /** Última venta no anulada en esa sucursal; nula si nunca se vendió ahí. */
  ultimaVenta: Date | null;
};

/**
 * Productos activos con stock en una sucursal que no se vendieron ahí en los
 * últimos `DIAS_SIN_MOVIMIENTO` días (hoy incluido). Una venta anulada no
 * cuenta como movimiento.
 */
export async function sinMovimiento(
  db: Db,
  sucursalId: number | undefined,
  hoy: string,
): Promise<FilaSinMovimiento[]> {
  const desde = inicioYFinDelDia(sumarDias(hoy, -(DIAS_SIN_MOVIMIENTO - 1))).inicio;
  const filas = await db.$queryRaw<FilaSinMovimiento[]>`
    SELECT p."id" AS "productoId", p."nombre", c."nombre" AS "categoria", p."unidadVenta"::text AS "unidad",
      s."id" AS "sucursalId", s."nombre" AS "sucursal", st."cantidad" AS "stock",
      ROUND(st."cantidad" * p."costoActual", 2) AS "valor",
      (SELECT MAX(v."fecha") FROM "DetalleVenta" d JOIN "Venta" v ON v."id" = d."ventaId"
        WHERE d."productoId" = p."id" AND v."sucursalId" = s."id" AND v."anulada" = false) AS "ultimaVenta"
    FROM "Stock" st
    JOIN "Producto" p ON p."id" = st."productoId"
    JOIN "Categoria" c ON c."id" = p."categoriaId"
    JOIN "Sucursal" s ON s."id" = st."sucursalId"
    WHERE p."activo" = true AND st."cantidad" > 0
      ${filtroSucursal(Prisma.sql`st."sucursalId"`, sucursalId)}
      AND NOT EXISTS (
        SELECT 1 FROM "DetalleVenta" d JOIN "Venta" v ON v."id" = d."ventaId"
        WHERE d."productoId" = p."id" AND v."sucursalId" = st."sucursalId"
          AND v."anulada" = false AND v."fecha" >= ${desde}
      )
    ORDER BY "valor" DESC NULLS LAST, p."nombre"`;

  return filas.map((f) => ({ ...f, stock: aDecimal(f.stock), valor: f.valor === null ? null : aDecimal(f.valor) }));
}

/* ----------------------------------------------------------------- Mermas */

export type FilaMermaProducto = {
  productoId: number;
  nombre: string;
  categoria: string;
  unidad: UnidadVenta;
  registros: number;
  /** Cantidad perdida, positiva. */
  cantidad: Prisma.Decimal;
  /** Al costo actual; nulo si el producto no tiene costo. */
  valor: Prisma.Decimal | null;
};

export type FilaMermaMotivo = {
  motivo: string;
  registros: number;
  /** Valor de las mermas con costo. */
  valor: Prisma.Decimal;
  /** Registros de productos sin costo: no se pudieron valuar. */
  registrosSinCosto: number;
};

export type MermasDelPeriodo = {
  /** Valor al costo actual de las mermas de productos con costo. */
  valor: Prisma.Decimal;
  registros: number;
  /** Registros de productos sin costo, que no entran en `valor`. */
  registrosSinCosto: number;
  porProducto: FilaMermaProducto[];
  porMotivo: FilaMermaMotivo[];
};

/**
 * Ajustes de tipo `MERMA` del período, valuados al costo actual del producto
 * (sección 9: `AjusteStock` no guarda el costo). Una sola consulta agrupada
 * por producto y motivo: los dos repartos suman lo mismo.
 */
export async function mermasDelPeriodo(
  db: Db,
  rango: Rango,
  sucursalId: number | undefined,
): Promise<MermasDelPeriodo> {
  const filas = await db.$queryRaw<
    {
      productoId: number;
      nombre: string;
      categoria: string;
      unidad: UnidadVenta;
      motivo: string;
      registros: number;
      cantidad: Prisma.Decimal;
      valor: Prisma.Decimal | null;
    }[]
  >`
    SELECT p."id" AS "productoId", p."nombre", c."nombre" AS "categoria", p."unidadVenta"::text AS "unidad",
      TRIM(a."motivo") AS "motivo", COUNT(*)::int AS "registros",
      -SUM(a."cantidad") AS "cantidad",
      ROUND(-SUM(a."cantidad") * p."costoActual", 2) AS "valor"
    FROM "AjusteStock" a
    JOIN "Producto" p ON p."id" = a."productoId"
    JOIN "Categoria" c ON c."id" = p."categoriaId"
    WHERE a."tipo" = 'MERMA' AND a."fecha" >= ${rango.inicio} AND a."fecha" < ${rango.fin}
      ${filtroSucursal(Prisma.sql`a."sucursalId"`, sucursalId)}
    GROUP BY p."id", c."id", TRIM(a."motivo")`;

  const porProducto = new Map<number, FilaMermaProducto>();
  const porMotivo = new Map<string, FilaMermaMotivo>();
  let valor = CERO;
  let registros = 0;
  let registrosSinCosto = 0;

  for (const f of filas) {
    const cantidad = aDecimal(f.cantidad);
    const valorFila = f.valor === null ? null : aDecimal(f.valor);

    const producto = porProducto.get(f.productoId) ?? {
      productoId: f.productoId,
      nombre: f.nombre,
      categoria: f.categoria,
      unidad: f.unidad,
      registros: 0,
      cantidad: CERO,
      valor: valorFila === null ? null : CERO,
    };
    producto.registros += f.registros;
    producto.cantidad = producto.cantidad.plus(cantidad);
    if (producto.valor && valorFila) producto.valor = producto.valor.plus(valorFila);
    porProducto.set(f.productoId, producto);

    // "dañado" y "Dañado" son el mismo motivo.
    const clave = f.motivo.toLocaleLowerCase("es");
    const motivo = porMotivo.get(clave) ?? { motivo: f.motivo, registros: 0, valor: CERO, registrosSinCosto: 0 };
    motivo.registros += f.registros;
    if (valorFila) motivo.valor = motivo.valor.plus(valorFila);
    else motivo.registrosSinCosto += f.registros;
    porMotivo.set(clave, motivo);

    registros += f.registros;
    if (valorFila) valor = valor.plus(valorFila);
    else registrosSinCosto += f.registros;
  }

  return {
    valor,
    registros,
    registrosSinCosto,
    porProducto: [...porProducto.values()].sort(
      (a, b) => (b.valor ?? CERO).comparedTo(a.valor ?? CERO) || a.nombre.localeCompare(b.nombre, "es"),
    ),
    porMotivo: [...porMotivo.values()].sort(
      (a, b) => b.valor.comparedTo(a.valor) || b.registros - a.registros,
    ),
  };
}
