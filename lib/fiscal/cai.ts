import type { Cai } from "@prisma/client";

import { diaDelNegocio } from "@/lib/fecha";
import { prisma } from "@/lib/prisma";

import { TIPO_POR_ORIGEN } from "./catalogos";
import { evaluarCai, type EvaluacionCai } from "./calculos";
import { datosParaEvaluar } from "./factura";

/** CAI con su estado derivado, calculado en esta lectura (FIS-CAI-08, FIS-EST-01). */
export type CaiEvaluado = Cai & { evaluacion: EvaluacionCai; documentos: number };

export async function listarCais(): Promise<CaiEvaluado[]> {
  const hoy = diaDelNegocio();
  const cais = await prisma.cai.findMany({
    include: { _count: { select: { documentos: true } } },
    orderBy: [{ estado: "asc" }, { creadoEn: "desc" }],
  });
  return cais.map(({ _count, ...cai }) => ({
    ...cai,
    documentos: _count.documentos,
    evaluacion: evaluarCai(datosParaEvaluar(cai), hoy),
  }));
}

/** Avisos del CAI de facturas para mostrar arriba de las pantallas fiscales. */
export async function avisosCaiFactura(): Promise<string[]> {
  const cai = await prisma.cai.findUnique({ where: { tipoActivo: TIPO_POR_ORIGEN.venta } });
  if (!cai) return ["No hay un CAI activo para facturas: las ventas quedan pendientes de emitir."];

  const e = evaluarCai(datosParaEvaluar(cai), diaDelNegocio());
  const avisos: string[] = [];
  if (e.motivo) avisos.push(`CAI ${cai.codigo}: ${e.motivo} Las ventas quedan pendientes de emitir.`);
  else {
    if (e.alertaVencimiento) {
      avisos.push(
        e.diasParaVencer === 0
          ? `El CAI ${cai.codigo} vence hoy.`
          : `El CAI ${cai.codigo} vence en ${e.diasParaVencer} día${e.diasParaVencer === 1 ? "" : "s"}.`,
      );
    }
    if (e.alertaRango) {
      avisos.push(
        `El CAI ${cai.codigo} lleva usado el ${e.porcentaje} % del rango: quedan ${e.disponibles} números.`,
      );
    }
  }
  return avisos;
}
