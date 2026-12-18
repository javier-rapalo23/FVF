import type { Prisma } from "@prisma/client";
import Link from "next/link";
import type { ReactNode } from "react";

import { Boton, clasesBoton } from "@/components/ui/boton";
import { CLASES_INPUT, CLASES_SELECT_SUELTO } from "@/components/ui/campo";
import { Tarjeta } from "@/components/ui/pagina";
import { diaDelNegocio, formatoDiaLargo } from "@/lib/fecha";
import { formatoMoneda } from "@/lib/formato";
import { variacion } from "@/lib/gastos/resumen";
import { ATAJOS, type Periodo } from "@/lib/reportes/periodo";
import type { Barra } from "@/lib/reportes/ventas";

/*
 * Piezas compartidas de las pantallas de reportes. Todas son de servidor: los
 * filtros son un formulario GET y los gráficos, CSS sin librerías.
 */

export const PESTANAS_REPORTES = [
  { href: "/reportes", label: "Resumen" },
  { href: "/reportes/productos", label: "Productos" },
  { href: "/reportes/stock", label: "Stock" },
  { href: "/reportes/cuentas", label: "Cuentas" },
  { href: "/reportes/resultado", label: "Resultado" },
] as const;

export const PORCENTAJE = new Intl.NumberFormat("es-HN", { maximumFractionDigits: 1 });

/** Parte de un total, en porcentaje (0 si el total es cero). */
export function parte(valor: Prisma.Decimal, total: Prisma.Decimal): number {
  return total.isZero() ? 0 : valor.div(total).mul(100).toNumber();
}

const FECHA_CORTA = new Intl.DateTimeFormat("es-HN", { timeZone: "UTC", day: "numeric", month: "short" });
const FECHA_CORTA_CON_ANIO = new Intl.DateTimeFormat("es-HN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const mediodia = (dia: string) => new Date(`${dia}T12:00:00.000Z`);

/** "3 dic", a partir de un día `YYYY-MM-DD`. Sin año: para ejes y rangos que ya lo dicen. */
export function diaCorto(dia: string): string {
  return FECHA_CORTA.format(mediodia(dia));
}

/** "3 dic" si es del año en curso; "3 dic 2025" si no, para que una fecha vieja no se confunda. */
export function fechaCorta(dia: string, hoy: string = diaDelNegocio()): string {
  return dia.slice(0, 4) === hoy.slice(0, 4) ? diaCorto(dia) : FECHA_CORTA_CON_ANIO.format(mediodia(dia));
}

/**
 * "1 dic – 18 dic". Fuera del año en curso lleva el año: una vez al final si
 * las dos fechas son del mismo año, y en cada una si no.
 */
export function textoPeriodo({ desde, hasta }: { desde: string; hasta: string }, hoy: string = diaDelNegocio()): string {
  if (desde === hasta) return fechaCorta(desde, hoy);
  if (desde.slice(0, 4) !== hasta.slice(0, 4)) {
    return `${FECHA_CORTA_CON_ANIO.format(mediodia(desde))} – ${FECHA_CORTA_CON_ANIO.format(mediodia(hasta))}`;
  }
  return `${diaCorto(desde)} – ${fechaCorta(hasta, hoy)}`;
}

/**
 * Atajos de período como enlaces y un rango libre con sucursal en un
 * formulario GET. Los atajos conservan la sucursal y los `extra` de la pantalla.
 */
export function FiltrosPeriodo({
  ruta,
  periodo,
  sucursales,
  error,
  extra = {},
  children,
}: {
  ruta: string;
  periodo: Periodo;
  sucursales: readonly { id: number; nombre: string }[];
  error: string | null;
  /** Otros parámetros de la pantalla que se conservan (ej. la vista). */
  extra?: Record<string, string>;
  /** Campos extra del formulario (ej. categoría y orden). */
  children?: ReactNode;
}) {
  const hoy = diaDelNegocio();
  const enlaceAtajo = (atajo: string) => {
    const consulta = new URLSearchParams({ ...extra, atajo });
    if (periodo.sucursalId !== undefined) consulta.set("sucursal", String(periodo.sucursalId));
    return `${ruta}?${consulta}`;
  };

  return (
    <div className="mb-5 space-y-3">
      <nav className="flex flex-wrap gap-1.5" aria-label="Período">
        {ATAJOS.map((a) => (
          <Link
            key={a.valor}
            href={enlaceAtajo(a.valor)}
            aria-current={periodo.atajo === a.valor ? "true" : undefined}
            className={
              periodo.atajo === a.valor
                ? "rounded-full border border-tinta bg-tinta px-3 py-1 text-[12px] font-medium text-superficie"
                : "rounded-full border border-borde px-3 py-1 text-[12px] text-tinta-media transition-colors hover:border-borde-fuerte hover:text-tinta"
            }
          >
            {a.label}
          </Link>
        ))}
      </nav>

      <form method="get" action={ruta} className="flex flex-wrap items-end gap-2">
        {Object.entries(extra).map(([clave, valor]) => (
          <input key={clave} type="hidden" name={clave} value={valor} />
        ))}
        <Filtro etiqueta="Desde">
          <input
            type="date"
            name="desde"
            defaultValue={periodo.desde}
            max={hoy}
            className={`h-9 w-auto text-[13px] ${CLASES_INPUT}`}
          />
        </Filtro>
        <Filtro etiqueta="Hasta">
          <input
            type="date"
            name="hasta"
            defaultValue={periodo.hasta}
            max={hoy}
            className={`h-9 w-auto text-[13px] ${CLASES_INPUT}`}
          />
        </Filtro>
        {sucursales.length > 1 ? (
          <Filtro etiqueta="Sucursal">
            <select
              name="sucursal"
              defaultValue={periodo.sucursalId ?? ""}
              className={`h-9 w-auto text-[13px] ${CLASES_SELECT_SUELTO}`}
            >
              <option value="">Todas</option>
              {sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </Filtro>
        ) : null}
        {children}
        <Boton type="submit">Ver</Boton>
      </form>

      {error ? (
        <p className="rounded-md bg-alerta-fondo px-3 py-2 text-[13px] text-alerta-tinta">
          {error} Se muestra el mes en curso.
        </p>
      ) : null}
    </div>
  );
}

export function Filtro({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <label className="space-y-1">
      <span className="block text-[11px] text-tinta-suave">{etiqueta}</span>
      {children}
    </label>
  );
}

export function Bloque({
  titulo,
  acciones,
  children,
}: {
  titulo: string;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mb-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-tinta-suave">{titulo}</h2>
        {acciones}
      </div>
      {children}
    </div>
  );
}

/**
 * Variación porcentual contra el período anterior. Subir es bueno en ventas y
 * margen; en costos, mermas y gastos (`subirEsMalo`) es al revés.
 */
export function Variacion({
  actual,
  anterior,
  subirEsMalo = false,
}: {
  actual: Prisma.Decimal;
  anterior: Prisma.Decimal;
  subirEsMalo?: boolean;
}) {
  const { porcentaje } = variacion(actual, anterior);
  if (porcentaje === null) return <span className="text-tinta-suave">—</span>;
  if (porcentaje.isZero()) return <span className="text-tinta-suave">Sin cambio</span>;
  const sube = porcentaje.gt(0);
  return (
    <span className={sube !== subirEsMalo ? "text-exito-tinta" : "text-peligro-tinta"}>
      {sube ? "▲ +" : "▼ "}
      {PORCENTAJE.format(porcentaje.toNumber())} %
    </span>
  );
}

/** Indicador del tablero: valor grande, detalle y variación contra el período anterior. */
export function Indicador({
  titulo,
  valor,
  detalle,
  actual,
  anterior,
  subirEsMalo,
}: {
  titulo: string;
  valor: string;
  detalle?: ReactNode;
  /** Para la variación; sin ellos no se muestra. */
  actual?: Prisma.Decimal;
  anterior?: Prisma.Decimal;
  subirEsMalo?: boolean;
}) {
  return (
    <Tarjeta className="px-4 py-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-tinta-suave">{titulo}</p>
      <p className="cifras mt-1 text-[22px] font-semibold tracking-[-0.02em] text-tinta">{valor}</p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[12px]">
        <span className="text-tinta-suave">{detalle}</span>
        {actual && anterior ? (
          <span className="cifras whitespace-nowrap">
            <Variacion actual={actual} anterior={anterior} subirEsMalo={subirEsMalo} />
          </span>
        ) : null}
      </div>
    </Tarjeta>
  );
}

/**
 * Barras de ventas por día (o por semana). Cada barra tiene su altura relativa
 * a la mayor; el detalle aparece al pasar el cursor y también como texto
 * accesible.
 */
export function BarrasVentas({ barras }: { barras: readonly Barra[] }) {
  const maximo = barras.reduce((max, b) => (b.total.gt(max) ? b.total : max), barras[0]!.total);
  const semanal = barras.some((b) => b.desde !== b.hasta);
  const cadaCuanto = Math.ceil(barras.length / 8);

  return (
    <Tarjeta className="px-4 pb-3 pt-4">
      <div className="flex h-40 items-end gap-[3px]" role="list">
        {barras.map((b) => {
          const alto = maximo.isZero() ? 0 : b.total.div(maximo).mul(100).toNumber();
          const etiqueta = `${semanal ? `Semana del ${diaCorto(b.desde)} al ${diaCorto(b.hasta)}` : formatoDiaLargo(b.desde)}: ${formatoMoneda(b.total)} en ${b.cantidad} ${b.cantidad === 1 ? "venta" : "ventas"}`;
          return (
            <div
              key={b.desde}
              role="listitem"
              title={etiqueta}
              aria-label={etiqueta}
              className="group flex h-full min-w-0 flex-1 items-end"
            >
              <div
                className={`w-full rounded-t-[3px] transition-colors ${
                  b.cantidad === 0 ? "bg-borde" : "bg-marca-500 group-hover:bg-marca-700"
                }`}
                style={{ height: b.cantidad === 0 ? "2px" : `${Math.max(alto, 2)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px] text-[10px] text-tinta-suave" aria-hidden>
        {barras.map((b, i) => (
          <span key={b.desde} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
            {i % cadaCuanto === 0 ? diaCorto(b.desde) : ""}
          </span>
        ))}
      </div>
    </Tarjeta>
  );
}

/** Reparto de un total (método, canal, sucursal) con barra proporcional. */
export function Reparto({
  filas,
  total,
}: {
  filas: readonly { clave: string; nombre: string; total: Prisma.Decimal; cantidad: number }[];
  total: Prisma.Decimal;
}) {
  return (
    <Tarjeta className="space-y-3 px-4 py-4">
      {filas.map((f) => {
        const porcentaje = parte(f.total, total);
        return (
          <div key={f.clave} className="text-[13px]">
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="text-tinta">
                {f.nombre}
                <span className="ml-1.5 text-[11px] text-tinta-suave">
                  {f.cantidad} {f.cantidad === 1 ? "venta" : "ventas"}
                </span>
              </span>
              <span className="cifras whitespace-nowrap">
                {formatoMoneda(f.total)}
                <span className="ml-2 inline-block w-11 text-right text-tinta-suave">
                  {PORCENTAJE.format(porcentaje)} %
                </span>
              </span>
            </div>
            <span className="block h-1.5 overflow-hidden rounded-full bg-superficie-suave" aria-hidden>
              <span className="block h-full rounded-full bg-marca-500" style={{ width: `${porcentaje}%` }} />
            </span>
          </div>
        );
      })}
    </Tarjeta>
  );
}

export function EnlaceSecundario({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={clasesBoton("fantasma", "sm")}>
      {children}
    </Link>
  );
}
