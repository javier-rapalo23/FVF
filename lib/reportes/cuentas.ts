import { Prisma } from "@prisma/client";

import { aDecimal } from "@/lib/calculos";
import { saldosDeProveedores } from "@/lib/compras/saldo";
import { saldosDeClientes } from "@/lib/ventas/saldo";

/*
 * Cuentas por cobrar (fiado) y por pagar (proveedores), con antigüedad de la
 * deuda (sección 6.2 de Especificacion_Reportes.md). El saldo sale de
 * `saldosDeClientes` / `saldosDeProveedores`, igual que en las fichas; la
 * antigüedad reparte ese saldo según la fecha de los cargos que siguen
 * pendientes.
 */

type Db = Prisma.TransactionClient;

const CERO = aDecimal(0);

export type TipoCuenta = "clientes" | "proveedores";

export type Antiguedad = {
  /** Cargos de 0 a 30 días. */
  hasta30: Prisma.Decimal;
  /** De 31 a 60 días. */
  hasta60: Prisma.Decimal;
  /** Más de 60 días. */
  mas60: Prisma.Decimal;
};

export type FilaCuenta = Antiguedad & {
  id: number;
  nombre: string;
  activo: boolean;
  saldo: Prisma.Decimal;
  /** Último abono (o pago al proveedor) no anulado; nulo si nunca hubo. */
  ultimoPago: Date | null;
  /** Días del cargo pendiente más viejo. */
  diasMasVieja: number;
};

export type ReporteCuentas = {
  filas: FilaCuenta[];
  total: Antiguedad & { saldo: Prisma.Decimal };
  /** Cuentas con saldo a favor (pagaron de más): no entran en `filas`. */
  aFavor: { cantidad: number; total: Prisma.Decimal };
};

const TABLAS: Record<TipoCuenta, { tabla: Prisma.Sql; cuenta: Prisma.Sql; origen: Prisma.Sql; pago: string }> = {
  clientes: {
    tabla: Prisma.raw(`"MovimientoCuenta"`),
    cuenta: Prisma.raw(`"clienteId"`),
    origen: Prisma.raw(`"ventaId"`),
    pago: "ABONO",
  },
  proveedores: {
    tabla: Prisma.raw(`"MovimientoProveedor"`),
    cuenta: Prisma.raw(`"proveedorId"`),
    origen: Prisma.raw(`"compraId"`),
    pago: "PAGO",
  },
};

/**
 * Antigüedad del saldo de cada cuenta que debe algo.
 *
 * 1. Una `ANULACION` revierte el cargo de su misma venta o compra: esa deuda
 *    nunca existió, así que se resta de ese cargo y no del más viejo.
 * 2. Los abonos o pagos no anulados (y una anulación sin cargo propio)
 *    cancelan los cargos en orden de fecha, del más viejo al más nuevo.
 * 3. Lo que queda de cada cargo se ubica en su tramo según los días desde la
 *    fecha del cargo, en el día del negocio.
 *
 * Con un saldo positivo, la suma de los tramos es el saldo: los créditos se
 * comen el principio de la cola de cargos y el resto queda pendiente.
 */
async function antiguedadPorCuenta(
  db: Db,
  tipo: TipoCuenta,
  hoy: string,
): Promise<Map<number, Antiguedad & { diasMasVieja: number }>> {
  const { tabla, cuenta, origen, pago } = TABLAS[tipo];
  const filas = await db.$queryRaw<
    { cuenta: number; hasta30: Prisma.Decimal; hasta60: Prisma.Decimal; mas60: Prisma.Decimal; diasMasVieja: number }[]
  >`
    WITH m AS (
      SELECT "id", ${cuenta} AS "cuenta", ${origen} AS "origen", "tipo"::text AS "tipo", "monto", "fecha"
      FROM ${tabla}
      WHERE "anulado" = false
    ),
    cargos AS (
      SELECT c."id", c."cuenta", c."fecha",
        c."monto" - COALESCE((
          SELECT SUM(a."monto") FROM m a
          WHERE a."tipo" = 'ANULACION' AND a."cuenta" = c."cuenta" AND a."origen" = c."origen"
        ), 0) AS "monto"
      FROM m c
      WHERE c."tipo" = 'CARGO'
    ),
    creditos AS (
      SELECT x."cuenta", SUM(x."monto") AS "monto"
      FROM m x
      WHERE x."tipo" = ${pago}
        OR (x."tipo" = 'ANULACION' AND NOT EXISTS (
          SELECT 1 FROM m c WHERE c."tipo" = 'CARGO' AND c."cuenta" = x."cuenta" AND c."origen" = x."origen"
        ))
      GROUP BY x."cuenta"
    ),
    acumulado AS (
      SELECT "cuenta", "fecha", "monto",
        SUM("monto") OVER (PARTITION BY "cuenta" ORDER BY "fecha", "id") AS "hasta"
      FROM cargos
    ),
    pendientes AS (
      SELECT a."cuenta",
        ${hoy}::date - ((a."fecha" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Tegucigalpa')::date AS "dias",
        -- Parte del cargo que no alcanzan a cubrir los créditos.
        GREATEST(0, a."hasta" - GREATEST(COALESCE(cr."monto", 0), a."hasta" - a."monto")) AS "pendiente"
      FROM acumulado a
      LEFT JOIN creditos cr ON cr."cuenta" = a."cuenta"
    )
    SELECT "cuenta",
      COALESCE(SUM("pendiente") FILTER (WHERE "dias" <= 30), 0) AS "hasta30",
      COALESCE(SUM("pendiente") FILTER (WHERE "dias" BETWEEN 31 AND 60), 0) AS "hasta60",
      COALESCE(SUM("pendiente") FILTER (WHERE "dias" > 60), 0) AS "mas60",
      COALESCE(MAX("dias") FILTER (WHERE "pendiente" > 0), 0)::int AS "diasMasVieja"
    FROM pendientes
    GROUP BY "cuenta"
    HAVING SUM("pendiente") > 0`;

  return new Map(
    filas.map((f) => [
      f.cuenta,
      { hasta30: aDecimal(f.hasta30), hasta60: aDecimal(f.hasta60), mas60: aDecimal(f.mas60), diasMasVieja: f.diasMasVieja },
    ]),
  );
}

async function ultimosPagos(db: Db, tipo: TipoCuenta, ids: number[]): Promise<Map<number, Date | null>> {
  if (ids.length === 0) return new Map();
  if (tipo === "clientes") {
    const filas = await db.movimientoCuenta.groupBy({
      by: ["clienteId"],
      where: { tipo: "ABONO", anulado: false, clienteId: { in: ids } },
      _max: { fecha: true },
    });
    return new Map(filas.map((f) => [f.clienteId, f._max.fecha]));
  }
  const filas = await db.movimientoProveedor.groupBy({
    by: ["proveedorId"],
    where: { tipo: "PAGO", anulado: false, proveedorId: { in: ids } },
    _max: { fecha: true },
  });
  return new Map(filas.map((f) => [f.proveedorId, f._max.fecha]));
}

async function nombres(
  db: Db,
  tipo: TipoCuenta,
  ids: number[],
): Promise<Map<number, { nombre: string; activo: boolean }>> {
  if (ids.length === 0) return new Map();
  const consulta = { where: { id: { in: ids } }, select: { id: true, nombre: true, activo: true } } as const;
  const filas = tipo === "clientes" ? await db.cliente.findMany(consulta) : await db.proveedor.findMany(consulta);
  return new Map(filas.map((f) => [f.id, { nombre: f.nombre, activo: f.activo }]));
}

/** Cuentas con saldo, de mayor a menor, con su antigüedad y el total. */
export async function reporteDeCuentas(db: Db, tipo: TipoCuenta, hoy: string): Promise<ReporteCuentas> {
  const [saldos, antiguedad] = await Promise.all([
    tipo === "clientes" ? saldosDeClientes(db) : saldosDeProveedores(db),
    antiguedadPorCuenta(db, tipo, hoy),
  ]);

  const conSaldo = [...saldos].filter(([, saldo]) => saldo.gt(0));
  const aFavor = [...saldos].filter(([, saldo]) => saldo.lt(0));
  const ids = conSaldo.map(([id]) => id);
  const [pagos, datos] = await Promise.all([ultimosPagos(db, tipo, ids), nombres(db, tipo, ids)]);

  const filas: FilaCuenta[] = conSaldo
    .map(([id, saldo]) => {
      const tramos = antiguedad.get(id);
      return {
        id,
        nombre: datos.get(id)?.nombre ?? `#${id}`,
        activo: datos.get(id)?.activo ?? true,
        saldo,
        ultimoPago: pagos.get(id) ?? null,
        hasta30: tramos?.hasta30 ?? CERO,
        hasta60: tramos?.hasta60 ?? CERO,
        mas60: tramos?.mas60 ?? CERO,
        diasMasVieja: tramos?.diasMasVieja ?? 0,
      };
    })
    .sort((a, b) => b.saldo.comparedTo(a.saldo) || a.nombre.localeCompare(b.nombre, "es"));

  const sumar = (campo: "saldo" | "hasta30" | "hasta60" | "mas60") =>
    filas.reduce((suma, f) => suma.plus(f[campo]), CERO);
  return {
    filas,
    total: { saldo: sumar("saldo"), hasta30: sumar("hasta30"), hasta60: sumar("hasta60"), mas60: sumar("mas60") },
    aFavor: { cantidad: aFavor.length, total: aFavor.reduce((suma, [, saldo]) => suma.plus(saldo.neg()), CERO) },
  };
}
