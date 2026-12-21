import { Prisma, type ClasificacionFiscal, type EstadoCai } from "@prisma/client";

import { aDecimal, redondearMonto, textoMonto, type ValorDecimal } from "@/lib/calculos";
import { diaDelNegocio } from "@/lib/fecha";

import { TASA_CLASIFICACION } from "./catalogos";

/*
 * Algoritmos normativos del estándar fiscal. Funciones puras: no tocan la
 * base ni el reloj (el "hoy" se recibe), así se prueban con los casos de
 * estandar-fiscal.md §14 y corren igual en el servidor y en la pantalla.
 */

// ---------------------------------------------------------- Número fiscal

function relleno(valor: string | number, largo: number): string {
  return String(valor).padStart(largo, "0");
}

/** `EEE-PPP-TT-CCCCCCCC` (FIS-NUM-01). */
export function numeroFiscal(
  establecimiento: string | number,
  puntoEmision: string | number,
  tipoDocumento: string | number,
  correlativo: number,
): string {
  return [
    relleno(establecimiento, 3),
    relleno(puntoEmision, 3),
    relleno(tipoDocumento, 2),
    relleno(correlativo, 8),
  ].join("-");
}

// ------------------------------------------------------------ evaluarCai

export type DatosCai = {
  estado: EstadoCai;
  rangoDesde: number;
  rangoHasta: number;
  ultimoCorrelativo: number;
  /** `YYYY-MM-DD`. */
  fechaLimite: string;
  alertaPorcentaje: number;
  alertaDiasPrevios: number;
};

export type EvaluacionCai = {
  total: number;
  usados: number;
  disponibles: number;
  porcentaje: number;
  diasParaVencer: number;
  vencido: boolean;
  agotado: boolean;
  puedeEmitir: boolean;
  alertaRango: boolean;
  alertaVencimiento: boolean;
  siguienteCorrelativo: number | null;
  /** Por qué no se puede emitir, en el orden de FIS-CAI-11. `null` si se puede. */
  motivo: string | null;
};

export const MOTIVO_CAI = {
  inactivo: "El CAI está inactivo.",
  vencido: "La fecha límite de emisión del CAI ya pasó.",
  agotado: "El rango autorizado del CAI está agotado.",
} as const;

const MS_DIA = 86_400_000;

/** Días calendario de `desde` a `hasta` (`YYYY-MM-DD`); negativo si `hasta` es anterior. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round(
    (Date.parse(`${hasta}T00:00:00.000Z`) - Date.parse(`${desde}T00:00:00.000Z`)) / MS_DIA,
  );
}

/**
 * Estado derivado de un CAI (FIS-CAI-08, algoritmo §4.3). `hoy` es la fecha
 * de negocio. Nada de esto se guarda: se calcula en cada lectura.
 */
export function evaluarCai(cai: DatosCai, hoy: string): EvaluacionCai {
  const total = Math.max(0, cai.rangoHasta - cai.rangoDesde + 1);
  // Un CAI sin usar puede tener el contador en 0 aunque el rango empiece en 101.
  const ultimo = Math.max(cai.ultimoCorrelativo, cai.rangoDesde - 1);
  const usados = Math.max(0, Math.min(ultimo, cai.rangoHasta) - (cai.rangoDesde - 1));
  const disponibles = Math.max(0, total - usados);
  const porcentaje = total === 0 ? 100 : Math.round((usados / total) * 100);
  const diasParaVencer = diasEntre(hoy, cai.fechaLimite);
  // El día límite sí se puede emitir.
  const vencido = diasParaVencer < 0;
  const agotado = disponibles === 0;
  const activo = cai.estado === "ACTIVO";
  const puedeEmitir = activo && !vencido && !agotado;

  // FIS-CAI-11: el orden importa (un CAI inactivo y vencido dice "inactivo").
  const motivo = !activo
    ? MOTIVO_CAI.inactivo
    : vencido
      ? MOTIVO_CAI.vencido
      : agotado
        ? MOTIVO_CAI.agotado
        : null;

  return {
    total,
    usados,
    disponibles,
    porcentaje,
    diasParaVencer,
    vencido,
    agotado,
    puedeEmitir,
    alertaRango: porcentaje >= cai.alertaPorcentaje,
    alertaVencimiento: !vencido && diasParaVencer <= cai.alertaDiasPrevios,
    siguienteCorrelativo: puedeEmitir ? ultimo + 1 : null,
    motivo,
  };
}

// ------------------------------------------------------------ Desglose ISV

export type LineaFiscal = {
  monto: ValorDecimal;
  clasificacion: ClasificacionFiscal;
  /** El monto ya trae el ISV (precio de góndola). */
  isvIncluido: boolean;
};

export type Desglose<T = Prisma.Decimal> = {
  exento: T;
  exonerado: T;
  gravado15: T;
  isv15: T;
  gravado18: T;
  isv18: T;
  total: T;
};

const CERO = new Prisma.Decimal(0);

function desgloseVacio(): Desglose {
  return {
    exento: CERO,
    exonerado: CERO,
    gravado15: CERO,
    isv15: CERO,
    gravado18: CERO,
    isv18: CERO,
    total: CERO,
  };
}

/**
 * Desglose del ISV (algoritmo §7.1). Con ISV incluido, el impuesto es la
 * diferencia entre el monto y la base redondeada (FIS-ISV-01), así base + ISV
 * da exactamente lo cobrado.
 *
 * `totalTransaccion`: si el total de la venta difiere de la suma de líneas
 * (ajustes al pie), la diferencia va al exento (FIS-ISV-03).
 */
export function desgloseIsv(
  lineas: readonly LineaFiscal[],
  totalTransaccion?: ValorDecimal,
): Desglose {
  const d = desgloseVacio();
  const sumar = (a: Prisma.Decimal, b: ValorDecimal) => redondearMonto(a.plus(b));

  for (const linea of lineas) {
    const monto = redondearMonto(linea.monto);
    const tasa = aDecimal(TASA_CLASIFICACION[linea.clasificacion]);
    d.total = sumar(d.total, monto);

    if (tasa.isZero()) {
      if (linea.clasificacion === "EXONERADO") d.exonerado = sumar(d.exonerado, monto);
      else d.exento = sumar(d.exento, monto);
      continue;
    }

    let base: Prisma.Decimal;
    let isv: Prisma.Decimal;
    if (linea.isvIncluido) {
      base = redondearMonto(monto.div(tasa.plus(1)));
      isv = redondearMonto(monto.minus(base));
    } else {
      base = monto;
      isv = redondearMonto(base.mul(tasa));
      d.total = sumar(d.total, isv);
    }

    if (linea.clasificacion === "GRAVADO_18") {
      d.gravado18 = sumar(d.gravado18, base);
      d.isv18 = sumar(d.isv18, isv);
    } else {
      d.gravado15 = sumar(d.gravado15, base);
      d.isv15 = sumar(d.isv15, isv);
    }
  }

  if (totalTransaccion !== undefined) {
    const ajuste = redondearMonto(aDecimal(totalTransaccion).minus(d.total));
    if (!ajuste.isZero()) {
      d.exento = sumar(d.exento, ajuste);
      d.total = sumar(d.total, ajuste);
    }
  }

  return d;
}

/** Invariante FIS-ISV-02: el desglose suma el total al centavo. */
export function desgloseCuadra(d: Desglose): boolean {
  return d.exento
    .plus(d.exonerado)
    .plus(d.gravado15)
    .plus(d.isv15)
    .plus(d.gravado18)
    .plus(d.isv18)
    .eq(d.total);
}

export function desgloseATexto(d: Desglose): Desglose<string> {
  return {
    exento: textoMonto(d.exento),
    exonerado: textoMonto(d.exonerado),
    gravado15: textoMonto(d.gravado15),
    isv15: textoMonto(d.isv15),
    gravado18: textoMonto(d.gravado18),
    isv18: textoMonto(d.isv18),
    total: textoMonto(d.total),
  };
}

/**
 * Pie fiscal impreso (FIS-ISV-05): siempre estos siete renglones, en este
 * orden, aunque vayan en cero. Vive junto al cálculo para no divergir.
 */
export const PIE_FISCAL: readonly { clave: keyof Desglose; etiqueta: string }[] = [
  { clave: "exento", etiqueta: "Importe exento" },
  { clave: "exonerado", etiqueta: "Importe exonerado" },
  { clave: "gravado15", etiqueta: "Importe gravado 15 %" },
  { clave: "isv15", etiqueta: "ISV 15 %" },
  { clave: "gravado18", etiqueta: "Importe gravado 18 %" },
  { clave: "isv18", etiqueta: "ISV 18 %" },
  { clave: "total", etiqueta: "Total" },
];

// ---------------------------------------------------- Plazo de anulación

/**
 * Un documento se anula solo dentro del mes calendario de su emisión, en
 * fecha de negocio (FIS-ANU-03). Después se corrige con una nota.
 */
export function anulablePorPlazo(emitidoEn: Date, hoy: string): boolean {
  return diaDelNegocio(emitidoEn).slice(0, 7) === hoy.slice(0, 7);
}
