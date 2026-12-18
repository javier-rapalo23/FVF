import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";

import { Boton, clasesBoton } from "@/components/ui/boton";
import { CLASES_INPUT, CLASES_SELECT_SUELTO } from "@/components/ui/campo";
import { EncabezadoPagina, Pestanas, Tarjeta } from "@/components/ui/pagina";
import { aDecimal } from "@/lib/calculos";
import { diaDelNegocio, diasDelMes, esMesValido, formatoMes, sumarMeses } from "@/lib/fecha";
import { formatoMoneda } from "@/lib/formato";
import { resumenDeGastos } from "@/lib/gastos/resumen";
import { NOMBRE_CATEGORIA } from "@/lib/gastos/tipos";
import { leerParametros, type ParametrosBusqueda } from "@/lib/listados";
import { prisma } from "@/lib/prisma";
import { resultadoDelPeriodo, type Resultado } from "@/lib/reportes/resultado";

import { Filtro, PESTANAS_REPORTES, PORCENTAJE } from "../_components/piezas";

export const metadata: Metadata = { title: "Resultado del mes | Inversiones Ferrera" };

const CERO = aDecimal(0);

type Linea = {
  clave: string;
  concepto: string;
  /** `+` suma, `−` resta, `=` subtotal. `detalle` es una apertura de la línea anterior. */
  tipo: "+" | "−" | "=" | "detalle";
  actual: Prisma.Decimal;
  anterior: Prisma.Decimal;
  /** En costos, mermas y gastos subir es malo. */
  subirEsMalo?: boolean;
  nota?: string;
  href?: string;
  destacada?: boolean;
};

/**
 * Resultado de gestión del mes (sección 6.3 de Especificacion_Reportes.md):
 * ventas − costo de ventas − mermas − gastos, contra el mes anterior entero.
 * Las cifras salen de las mismas funciones que el tablero, el reporte de
 * stock y el resumen de gastos.
 */
export default async function ResultadoPage({ searchParams }: { searchParams: ParametrosBusqueda }) {
  const parametros = await leerParametros(searchParams);
  const hoy = diaDelNegocio();
  const mesActual = hoy.slice(0, 7);
  const mes = esMesValido(parametros.mes ?? "") && parametros.mes! <= mesActual ? parametros.mes! : mesActual;
  const mesAnterior = sumarMeses(mes, -1);

  const sucursales = await prisma.sucursal.findMany({ select: { id: true, nombre: true }, orderBy: { id: "asc" } });
  const sucursalPedida = Number(parametros.sucursal);
  const sucursalId = sucursales.some((s) => s.id === sucursalPedida) ? sucursalPedida : undefined;

  const dias = diasDelMes(mes);
  const [actual, anterior, generales] = await Promise.all([
    resultadoDelPeriodo(prisma, dias, sucursalId),
    resultadoDelPeriodo(prisma, diasDelMes(mesAnterior), sucursalId),
    // Con una sucursal, los gastos generales (sin sucursal) no entran: se avisa cuánto son.
    sucursalId === undefined ? Promise.resolve(null) : resumenDeGastos(prisma, { ...dias, sucursalId: null }),
  ]);

  // Enlaces a las pantallas de origen, con el mismo mes y sucursal: sus cifras tienen que coincidir.
  const conSucursal = (consulta: Record<string, string>) =>
    new URLSearchParams({ ...consulta, ...(sucursalId !== undefined ? { sucursal: String(sucursalId) } : {}) }).toString();
  const diasHastaHoy = { desde: dias.desde, hasta: dias.hasta < hoy ? dias.hasta : hoy };
  const enlaceTablero = `/reportes?${conSucursal(diasHastaHoy)}`;
  const enlaceStock = `/reportes/stock?${conSucursal(diasHastaHoy)}`;
  const enlaceGastos = `/gastos/resumen?${conSucursal({ mes })}`;

  const lineas = armarLineas(actual, anterior, { enlaceTablero, enlaceStock, enlaceGastos });
  const enCurso = mes === mesActual;

  return (
    <section>
      <EncabezadoPagina
        titulo="Reportes"
        descripcion="Lo que dejó el mes: ventas menos su costo, las mermas y los gastos, comparado con el mes anterior."
      />
      <Pestanas items={PESTANAS_REPORTES} activa="/reportes/resultado" />

      <form method="get" action="/reportes/resultado" className="mb-4 flex flex-wrap items-end gap-2">
        <Filtro etiqueta="Mes">
          <input
            type="month"
            name="mes"
            defaultValue={mes}
            max={mesActual}
            className={`h-9 w-auto text-[13px] ${CLASES_INPUT}`}
          />
        </Filtro>
        {sucursales.length > 1 ? (
          <Filtro etiqueta="Sucursal">
            <select
              name="sucursal"
              defaultValue={sucursalId ?? ""}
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
        <Boton type="submit">Ver</Boton>
        {mes !== mesActual || sucursalId !== undefined ? (
          <Link href="/reportes/resultado" className={clasesBoton("fantasma")}>
            Mes actual
          </Link>
        ) : null}
      </form>

      <p className="mb-4 rounded-md bg-info-fondo px-3 py-2 text-[12px] leading-relaxed text-info-tinta">
        Resultado de gestión, no contable: no incluye ISV ni depreciaciones. Las compras no son gasto: entran al
        inventario y pasan a costo de ventas cuando se vende la mercadería.
      </p>

      <Tarjeta className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-borde bg-superficie-suave text-[10px] font-semibold uppercase tracking-[0.08em] text-tinta-suave">
              <th scope="col" className="px-4 py-2.5 text-left">
                Concepto
              </th>
              <th scope="col" className="whitespace-nowrap px-4 py-2.5 text-right">
                {formatoMes(mes)}
                {enCurso ? <span className="block font-normal normal-case tracking-normal">hasta hoy</span> : null}
              </th>
              <th scope="col" className="hidden whitespace-nowrap px-4 py-2.5 text-right md:table-cell">
                {formatoMes(mesAnterior)}
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                Variación
              </th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((l) => (
              <FilaLinea key={l.clave} linea={l} />
            ))}
          </tbody>
        </table>
      </Tarjeta>

      <ul className="mt-3 space-y-1 text-[12px] leading-relaxed text-tinta-suave">
        {actual.ventas.ventasSinCosto.gt(0) ? (
          <li>
            {formatoMoneda(actual.ventas.ventasSinCosto)} en ventas de productos sin costo registrado no entran en el
            resultado: sin su costo no se sabe cuánto dejaron.{" "}
            <Link
              href={`/reportes/productos?${conSucursal({ ...diasHastaHoy, orden: "margen-pct" })}`}
              className="underline underline-offset-2"
            >
              Ver cuáles
            </Link>
          </li>
        ) : null}
        {actual.mermas.registros > 0 ? (
          <li>
            Mermas valuadas al costo actual de cada producto.
            {actual.mermas.registrosSinCosto > 0
              ? ` ${actual.mermas.registrosSinCosto} ${actual.mermas.registrosSinCosto === 1 ? "registro de un producto sin costo no se pudo valuar" : "registros de productos sin costo no se pudieron valuar"}.`
              : ""}
          </li>
        ) : null}
        {generales && generales.total.gt(0) ? (
          <li>
            No incluye {formatoMoneda(generales.total)} en gastos generales de la empresa (sin sucursal). Para verlos,
            elegí todas las sucursales.
          </li>
        ) : null}
        {enCurso ? <li>El mes en curso va hasta hoy; el mes anterior se muestra entero.</li> : null}
      </ul>
    </section>
  );
}

function armarLineas(
  actual: Resultado,
  anterior: Resultado,
  enlaces: { enlaceTablero: string; enlaceStock: string; enlaceGastos: string },
): Linea[] {
  const lineas: Linea[] = [
    {
      clave: "ventas",
      concepto: "Ventas",
      tipo: "+",
      actual: actual.ventas.total,
      anterior: anterior.ventas.total,
      href: enlaces.enlaceTablero,
    },
  ];
  if (actual.ventas.ventasSinCosto.gt(0) || anterior.ventas.ventasSinCosto.gt(0)) {
    lineas.push({
      clave: "sin-costo",
      concepto: "Ventas sin costo registrado",
      tipo: "−",
      actual: actual.ventas.ventasSinCosto,
      anterior: anterior.ventas.ventasSinCosto,
      subirEsMalo: true,
      nota: "No entran en el resultado",
    });
  }

  const porcentaje = actual.ventas.margenPorcentaje;
  lineas.push(
    {
      clave: "costo",
      concepto: "Costo de ventas",
      tipo: "−",
      actual: actual.ventas.costo,
      anterior: anterior.ventas.costo,
      subirEsMalo: true,
    },
    {
      clave: "margen",
      concepto: "Margen bruto",
      tipo: "=",
      actual: actual.ventas.margen,
      anterior: anterior.ventas.margen,
      nota: porcentaje ? `${PORCENTAJE.format(porcentaje.toNumber())} % de las ventas con costo` : undefined,
    },
    {
      clave: "mermas",
      concepto: "Mermas",
      tipo: "−",
      actual: actual.mermas.valor,
      anterior: anterior.mermas.valor,
      subirEsMalo: true,
      href: enlaces.enlaceStock,
    },
    {
      clave: "gastos",
      concepto: "Gastos",
      tipo: "−",
      actual: actual.gastos.total,
      anterior: anterior.gastos.total,
      subirEsMalo: true,
      href: enlaces.enlaceGastos,
    },
  );

  const anteriorPorCategoria = new Map(anterior.gastos.porCategoria.map((c) => [c.categoria, c.total]));
  for (const c of actual.gastos.porCategoria) {
    lineas.push({
      clave: `gasto-${c.categoria}`,
      concepto: NOMBRE_CATEGORIA[c.categoria],
      tipo: "detalle",
      actual: c.total,
      anterior: anteriorPorCategoria.get(c.categoria) ?? CERO,
      subirEsMalo: true,
    });
  }

  lineas.push({
    clave: "resultado",
    concepto: "Resultado del mes",
    tipo: "=",
    actual: actual.resultado,
    anterior: anterior.resultado,
    destacada: true,
  });
  return lineas;
}

function FilaLinea({ linea: l }: { linea: Linea }) {
  const detalle = l.tipo === "detalle";
  const subtotal = l.tipo === "=";
  const clases = [
    detalle ? "text-tinta-media" : "text-tinta",
    subtotal ? "border-t border-borde-fuerte font-semibold" : "border-t border-borde",
    l.destacada ? "bg-superficie-suave text-[14px]" : "",
  ].join(" ");
  const negativo = subtotal && l.actual.lt(0);

  return (
    <tr className={clases}>
      <td className={`px-4 py-2.5 ${detalle ? "pl-10 text-[12px]" : ""}`}>
        <span className="flex items-baseline gap-2">
          {!detalle ? (
            <span className="cifras inline-block w-3 text-tinta-suave" aria-hidden>
              {l.tipo}
            </span>
          ) : null}
          <span>
            {l.href ? (
              <Link href={l.href} className="underline-offset-2 hover:underline">
                {l.concepto}
              </Link>
            ) : (
              l.concepto
            )}
            {l.nota ? <span className="ml-2 text-[11px] font-normal text-tinta-suave">{l.nota}</span> : null}
          </span>
        </span>
      </td>
      <td
        className={`cifras whitespace-nowrap px-4 py-2.5 text-right ${detalle ? "text-[12px]" : ""} ${negativo ? "text-peligro-tinta" : ""}`}
      >
        {formatoMoneda(l.actual)}
      </td>
      <td
        className={`cifras hidden whitespace-nowrap px-4 py-2.5 text-right text-tinta-media md:table-cell ${detalle ? "text-[12px]" : ""}`}
      >
        {formatoMoneda(l.anterior)}
      </td>
      <td className={`cifras whitespace-nowrap px-4 py-2.5 text-right font-normal ${detalle ? "text-[12px]" : ""}`}>
        <Cambio actual={l.actual} anterior={l.anterior} subirEsMalo={l.subirEsMalo ?? false} />
      </td>
    </tr>
  );
}

/**
 * Diferencia en lempiras y porcentaje contra el mes anterior. El porcentaje se
 * toma sobre el valor absoluto del mes anterior: si antes hubo pérdida, pasar
 * a ganancia sigue siendo una suba.
 */
function Cambio({
  actual,
  anterior,
  subirEsMalo,
}: {
  actual: Prisma.Decimal;
  anterior: Prisma.Decimal;
  subirEsMalo: boolean;
}) {
  const diferencia = actual.minus(anterior);
  if (diferencia.isZero()) return <span className="text-tinta-suave">Sin cambio</span>;
  const sube = diferencia.gt(0);
  const porcentaje = anterior.isZero() ? null : diferencia.div(anterior.abs()).mul(100).toDecimalPlaces(1);
  return (
    <span className={sube !== subirEsMalo ? "text-exito-tinta" : "text-peligro-tinta"}>
      {sube ? "+" : ""}
      {formatoMoneda(diferencia)}
      <span className="ml-1.5 inline-block w-14 text-tinta-suave">
        {porcentaje ? `${porcentaje.gt(0) ? "+" : ""}${PORCENTAJE.format(porcentaje.toNumber())} %` : "—"}
      </span>
    </span>
  );
}
