import type { Metadata } from "next";
import Link from "next/link";

import { Boton, clasesBoton } from "@/components/ui/boton";
import { CLASES_INPUT } from "@/components/ui/campo";
import { Etiqueta } from "@/components/ui/etiqueta";
import { EncabezadoPagina, EstadoVacio, Pestanas, Tarjeta } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { calcularTotal } from "@/lib/calculos";
import { avisosCaiFactura } from "@/lib/fiscal/cai";
import { diasEntre } from "@/lib/fiscal/calculos";
import { leerConfiguracionFiscal } from "@/lib/fiscal/configuracion";
import {
  diaDelNegocio,
  diasDelMes,
  esMesValido,
  formatoFechaHora,
  formatoMes,
  inicioYFinDelDia,
  mesDelNegocio,
} from "@/lib/fecha";
import { formatoMoneda } from "@/lib/formato";
import { leerParametros, type ParametrosBusqueda } from "@/lib/listados";
import { prisma } from "@/lib/prisma";

import { AvisosFiscales } from "../_components/avisos";
import { PESTANAS_FISCAL } from "../_components/pestanas";

export const metadata: Metadata = { title: "Pendientes de emitir | Inversiones Ferrera" };

/**
 * Ventas vigentes sin factura (FIS-PEN-01), del mes elegido. Solo cuentan las
 * cobradas desde que se encendió la facturación: las anteriores eran de un
 * período sin facturación en el sistema.
 */
export default async function PendientesPage({ searchParams }: { searchParams: ParametrosBusqueda }) {
  const parametros = await leerParametros(searchParams);
  const configuracion = await leerConfiguracionFiscal();
  const hoy = diaDelNegocio();
  const mesActual = mesDelNegocio();
  const mes = parametros.mes && esMesValido(parametros.mes) ? parametros.mes : mesActual;

  const encabezado = (
    <>
      <EncabezadoPagina
        titulo="Facturación"
        descripcion="Ventas sin factura. Se emite desde el detalle de cada venta; la fecha de emisión es la de hoy y la de la operación queda aparte."
      />
      <Pestanas items={PESTANAS_FISCAL} activa="/fiscal/pendientes" />
    </>
  );

  if (!configuracion.facturacionActiva || !configuracion.activadaEn) {
    return (
      <section>
        {encabezado}
        <EstadoVacio icono="factura" titulo="La facturación fiscal está apagada">
          Mientras esté apagada no hay ventas pendientes de emitir. Se enciende en Configuración.
        </EstadoVacio>
      </section>
    );
  }

  const { desde, hasta } = diasDelMes(mes);
  const inicioMes = inicioYFinDelDia(desde).inicio;
  const inicio = inicioMes > configuracion.activadaEn ? inicioMes : configuracion.activadaEn;
  const fin = inicioYFinDelDia(hasta).fin;

  const [ventas, avisos] = await Promise.all([
    prisma.venta.findMany({
      where: { anulada: false, documentoFiscal: null, fecha: { gte: inicio, lt: fin } },
      select: {
        id: true,
        fecha: true,
        total: true,
        origenOffline: true,
        cliente: { select: { nombre: true } },
        sucursal: { select: { nombre: true } },
      },
      // Las más viejas primero: son las que más urgen.
      orderBy: { fecha: "asc" },
      take: 500,
    }),
    avisosCaiFactura(),
  ]);

  const total = calcularTotal(ventas.map((venta) => venta.total));

  return (
    <section>
      {encabezado}
      <AvisosFiscales avisos={avisos} />

      <Tarjeta className="mb-4 flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-tinta-suave">
            Sin factura en {formatoMes(mes)}
          </p>
          <p className="cifras text-[24px] font-semibold tracking-[-0.02em] text-tinta">
            {ventas.length} {ventas.length === 1 ? "venta" : "ventas"} · {formatoMoneda(total)}
          </p>
        </div>
        <form method="get" className="flex items-center gap-2">
          <input
            type="month"
            name="mes"
            defaultValue={mes}
            max={mesActual}
            aria-label="Mes"
            className={`h-9 w-auto ${CLASES_INPUT}`}
          />
          <Boton type="submit">Ver</Boton>
          {mes !== mesActual ? (
            <Link href="/fiscal/pendientes" className={clasesBoton("fantasma")}>
              Mes actual
            </Link>
          ) : null}
        </form>
      </Tarjeta>

      {ventas.length === 0 ? (
        <EstadoVacio icono="check" titulo="Nada pendiente">
          Todas las ventas de {formatoMes(mes)} tienen su factura.
        </EstadoVacio>
      ) : (
        <Tabla
          columnas={[
            { label: "Fecha" },
            { label: "Venta" },
            { label: "Cliente" },
            { label: "Sucursal", ocultaMovil: true },
            { label: "Días sin emitir", derecha: true },
            { label: "Total", derecha: true },
            { label: "", derecha: true },
          ]}
        >
          {ventas.map((venta) => {
            const dias = Math.max(0, diasEntre(diaDelNegocio(venta.fecha), hoy));
            return (
              <Fila key={venta.id}>
                <Celda className="cifras whitespace-nowrap text-tinta-media">
                  {formatoFechaHora(venta.fecha)}
                </Celda>
                <Celda className="cifras font-mono">
                  {venta.id}
                  {venta.origenOffline ? (
                    <span className="ml-1.5 text-[11px] text-tinta-suave">offline</span>
                  ) : null}
                </Celda>
                <Celda>
                  {venta.cliente?.nombre ?? <span className="text-tinta-suave">Consumidor final</span>}
                </Celda>
                <Celda ocultaMovil className="text-tinta-media">
                  {venta.sucursal.nombre}
                </Celda>
                <Celda derecha className="cifras">
                  {dias > 0 ? <Etiqueta tono={dias > 2 ? "alerta" : "neutro"}>{dias} d</Etiqueta> : "hoy"}
                </Celda>
                <Celda derecha className="cifras font-medium">
                  {formatoMoneda(venta.total)}
                </Celda>
                <Celda derecha>
                  <Link href={`/caja/ventas/${venta.id}`} className={clasesBoton("secundario", "sm")}>
                    Emitir
                  </Link>
                </Celda>
              </Fila>
            );
          })}
        </Tabla>
      )}
    </section>
  );
}
