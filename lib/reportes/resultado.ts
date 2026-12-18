import type { Prisma } from "@prisma/client";

import { resumenDeGastos, type ResumenGastos } from "@/lib/gastos/resumen";

import { rangoDeDias, type Dias } from "./periodo";
import { mermasDelPeriodo, type MermasDelPeriodo } from "./stock";
import { totalesDeVentas, type TotalesVentas } from "./ventas";

/*
 * Resultado de gestión de un período (sección 6.3 de
 * Especificacion_Reportes.md). No calcula nada propio: suma lo que dan el
 * tablero de ventas, las mermas del reporte de stock y el resumen de gastos,
 * así las cifras coinciden con esas tres pantallas.
 *
 *     Ventas
 *   − Ventas sin costo registrado   (no entran: sin costo no se sabe qué dejaron)
 *   − Costo de ventas
 *   = Margen bruto
 *   − Mermas                         (al costo actual)
 *   − Gastos                         (por categoría)
 *   = Resultado
 */

type Db = Prisma.TransactionClient;

export type Resultado = {
  ventas: TotalesVentas;
  mermas: MermasDelPeriodo;
  gastos: ResumenGastos;
  /** Margen bruto − mermas − gastos. */
  resultado: Prisma.Decimal;
};

export async function resultadoDelPeriodo(db: Db, dias: Dias, sucursalId: number | undefined): Promise<Resultado> {
  const rango = rangoDeDias(dias);
  const [ventas, mermas, gastos] = await Promise.all([
    totalesDeVentas(db, rango, sucursalId),
    mermasDelPeriodo(db, rango, sucursalId),
    resumenDeGastos(db, { ...dias, sucursalId }),
  ]);
  return {
    ventas,
    mermas,
    gastos,
    resultado: ventas.margen.minus(mermas.valor).minus(gastos.total),
  };
}
