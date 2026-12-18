import { diaDelNegocio, diasDelMes, esDiaValido, inicioYFinDelDia, sumarDias, sumarMeses } from "@/lib/fecha";

/*
 * Período y sucursal de los reportes (sección 3.2 de Especificacion_Reportes.md).
 * Viajan en la URL: `?atajo=` o `?desde=&hasta=`, y `?sucursal=`.
 */

export const ATAJOS = [
  { valor: "hoy", label: "Hoy" },
  { valor: "ayer", label: "Ayer" },
  { valor: "7dias", label: "Últimos 7 días" },
  { valor: "mes", label: "Mes en curso" },
  { valor: "mes-anterior", label: "Mes anterior" },
] as const;

export type Atajo = (typeof ATAJOS)[number]["valor"];

export const ATAJO_POR_DEFECTO: Atajo = "mes";
export const MAXIMO_DIAS_REPORTE = 366;

export type Dias = { desde: string; hasta: string };

/** Rango de instantes `[inicio, fin)` en UTC, para filtrar `Venta.fecha`. */
export type Rango = { inicio: Date; fin: Date };

export type Periodo = Dias & {
  /** Nulo si es un rango libre. */
  atajo: Atajo | null;
  dias: number;
  rango: Rango;
  anterior: Dias & { rango: Rango };
  /** `undefined` = todas las sucursales. */
  sucursalId: number | undefined;
};

export function rangoDeDias({ desde, hasta }: Dias): Rango {
  return { inicio: inicioYFinDelDia(desde).inicio, fin: inicioYFinDelDia(hasta).fin };
}

/** Días entre dos fechas `YYYY-MM-DD`, contando las dos. */
export function contarDias({ desde, hasta }: Dias): number {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
}

/** Días de un atajo, y los del período con el que se compara. */
function diasDeAtajo(atajo: Atajo, hoy: string): { actual: Dias; anterior: Dias } {
  switch (atajo) {
    case "hoy":
      return { actual: { desde: hoy, hasta: hoy }, anterior: { desde: sumarDias(hoy, -1), hasta: sumarDias(hoy, -1) } };
    case "ayer": {
      const ayer = sumarDias(hoy, -1);
      return { actual: { desde: ayer, hasta: ayer }, anterior: { desde: sumarDias(hoy, -2), hasta: sumarDias(hoy, -2) } };
    }
    case "7dias":
      return {
        actual: { desde: sumarDias(hoy, -6), hasta: hoy },
        anterior: { desde: sumarDias(hoy, -13), hasta: sumarDias(hoy, -7) },
      };
    case "mes": {
      // Contra los mismos días del mes anterior (del 1 a hoy), no contra el mes entero.
      const mesAnterior = diasDelMes(sumarMeses(hoy.slice(0, 7), -1));
      const mismoDia = `${mesAnterior.desde.slice(0, 8)}${hoy.slice(8, 10)}`;
      return {
        actual: { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy },
        anterior: {
          desde: mesAnterior.desde,
          // Un 31 contra un mes de 30 días se queda en su último día.
          hasta: esDiaValido(mismoDia) && mismoDia <= mesAnterior.hasta ? mismoDia : mesAnterior.hasta,
        },
      };
    }
    case "mes-anterior": {
      const mes = sumarMeses(hoy.slice(0, 7), -1);
      return { actual: diasDelMes(mes), anterior: diasDelMes(sumarMeses(mes, -1)) };
    }
  }
}

/** Período anterior de un rango libre: misma cantidad de días, terminando el día antes del inicio. */
function anteriorDe({ desde, hasta }: Dias): Dias {
  const dias = contarDias({ desde, hasta });
  return { desde: sumarDias(desde, -dias), hasta: sumarDias(desde, -1) };
}

export type LecturaPeriodo = { periodo: Periodo; error: string | null };

/**
 * Lee el período y la sucursal de la URL. Un rango inválido no rompe la
 * pantalla: vuelve al atajo por defecto y explica por qué.
 */
export function leerPeriodo(
  parametros: Readonly<Record<string, string>>,
  sucursalesValidas: readonly number[],
  hoy: string = diaDelNegocio(),
): LecturaPeriodo {
  const sucursalPedida = Number(parametros.sucursal);
  const sucursalId = sucursalesValidas.includes(sucursalPedida) ? sucursalPedida : undefined;

  const armar = (atajo: Atajo | null, actual: Dias, anterior: Dias): Periodo => ({
    ...actual,
    atajo,
    dias: contarDias(actual),
    rango: rangoDeDias(actual),
    anterior: { ...anterior, rango: rangoDeDias(anterior) },
    sucursalId,
  });
  const porDefecto = () => {
    const { actual, anterior } = diasDeAtajo(ATAJO_POR_DEFECTO, hoy);
    return armar(ATAJO_POR_DEFECTO, actual, anterior);
  };

  const { desde = "", hasta = "" } = parametros;
  if (desde || hasta) {
    const error = validarRango(desde, hasta, hoy);
    if (error) return { periodo: porDefecto(), error };
    const actual = { desde, hasta };
    return { periodo: armar(null, actual, anteriorDe(actual)), error: null };
  }

  const atajo = ATAJOS.find((a) => a.valor === parametros.atajo)?.valor;
  if (!atajo) return { periodo: porDefecto(), error: null };
  const { actual, anterior } = diasDeAtajo(atajo, hoy);
  return { periodo: armar(atajo, actual, anterior), error: null };
}

function validarRango(desde: string, hasta: string, hoy: string): string | null {
  if (!esDiaValido(desde) || !esDiaValido(hasta)) return "Elegí las dos fechas del rango.";
  if (desde > hasta) return "La fecha inicial es posterior a la final.";
  if (hasta > hoy) return "El rango no puede terminar después de hoy.";
  if (contarDias({ desde, hasta }) > MAXIMO_DIAS_REPORTE) {
    return `El rango puede tener hasta ${MAXIMO_DIAS_REPORTE} días.`;
  }
  return null;
}

/** Parámetros de URL del período y la sucursal, para enlaces que los conservan. */
export function consultaDePeriodo(periodo: Periodo, extra: Record<string, string> = {}): string {
  const base: Record<string, string> = periodo.atajo
    ? { atajo: periodo.atajo }
    : { desde: periodo.desde, hasta: periodo.hasta };
  if (periodo.sucursalId !== undefined) base.sucursal = String(periodo.sucursalId);
  return new URLSearchParams({ ...base, ...extra }).toString();
}
