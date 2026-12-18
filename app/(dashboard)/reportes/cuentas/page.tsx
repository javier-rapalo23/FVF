import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";

import { Etiqueta } from "@/components/ui/etiqueta";
import { EncabezadoPagina, Pestanas, Tarjeta } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { diaDelNegocio } from "@/lib/fecha";
import { formatoMoneda } from "@/lib/formato";
import { prisma } from "@/lib/prisma";
import { reporteDeCuentas, type ReporteCuentas, type TipoCuenta } from "@/lib/reportes/cuentas";

import { Bloque, fechaCorta, PESTANAS_REPORTES, PORCENTAJE, parte } from "../_components/piezas";

export const metadata: Metadata = { title: "Cuentas por cobrar y por pagar | Inversiones Ferrera" };

const TEXTOS: Record<TipoCuenta, { titulo: string; persona: string; pago: string; ficha: string; vacio: string }> = {
  clientes: {
    titulo: "Por cobrar",
    persona: "Cliente",
    pago: "Último abono",
    ficha: "/clientes",
    vacio: "Ningún cliente debe fiado.",
  },
  proveedores: {
    titulo: "Por pagar",
    persona: "Proveedor",
    pago: "Último pago",
    ficha: "/proveedores",
    vacio: "No se le debe nada a ningún proveedor.",
  },
};

/**
 * Cuentas por cobrar (fiado) y por pagar (proveedores) con la antigüedad de
 * la deuda (sección 6.2 de Especificacion_Reportes.md). Es el estado de hoy:
 * no depende de un período ni de la sucursal, porque las cuentas son de la
 * empresa.
 */
export default async function ReporteCuentasPage() {
  const hoy = diaDelNegocio();
  const [cobrar, pagar] = await Promise.all([
    reporteDeCuentas(prisma, "clientes", hoy),
    reporteDeCuentas(prisma, "proveedores", hoy),
  ]);

  return (
    <section>
      <EncabezadoPagina
        titulo="Reportes"
        descripcion="Quién debe y a quién se le debe, al día de hoy. La antigüedad supone que cada abono o pago cancela primero la deuda más vieja."
      />
      <Pestanas items={PESTANAS_REPORTES} activa="/reportes/cuentas" />

      <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Resumen tipo="clientes" reporte={cobrar} />
        <Resumen tipo="proveedores" reporte={pagar} />
      </div>

      <TablaCuentas tipo="clientes" reporte={cobrar} />
      <TablaCuentas tipo="proveedores" reporte={pagar} />
    </section>
  );
}

/** Total de un lado y su reparto por antigüedad, con barra apilada. */
function Resumen({ tipo, reporte }: { tipo: TipoCuenta; reporte: ReporteCuentas }) {
  const { total, filas } = reporte;
  const tramos = [
    { clave: "0–30 días", valor: total.hasta30, color: "bg-marca-500" },
    { clave: "31–60 días", valor: total.hasta60, color: "bg-alerta-tinta/70" },
    { clave: "Más de 60", valor: total.mas60, color: "bg-peligro-tinta/80" },
  ];
  const cuantos = filas.length;
  const quien = tipo === "clientes" ? (cuantos === 1 ? "cliente" : "clientes") : cuantos === 1 ? "proveedor" : "proveedores";

  return (
    <Tarjeta className="px-4 py-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-tinta-suave">{TEXTOS[tipo].titulo}</p>
      <p className="cifras mt-1 text-[22px] font-semibold tracking-[-0.02em] text-tinta">{formatoMoneda(total.saldo)}</p>
      <p className="text-[12px] text-tinta-suave">
        {cuantos} {quien} con saldo
      </p>
      {total.saldo.gt(0) ? (
        <>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-superficie-suave" aria-hidden>
            {tramos.map((t) => (
              <span key={t.clave} className={`block h-full ${t.color}`} style={{ width: `${parte(t.valor, total.saldo)}%` }} />
            ))}
          </div>
          <dl className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
            {tramos.map((t) => (
              <div key={t.clave}>
                <dt className="flex items-center gap-1.5 text-tinta-suave">
                  <span className={`inline-block h-2 w-2 rounded-full ${t.color}`} aria-hidden />
                  {t.clave}
                </dt>
                <dd className="cifras mt-0.5 text-tinta">
                  {formatoMoneda(t.valor)}
                  <span className="ml-1 text-tinta-suave">{PORCENTAJE.format(parte(t.valor, total.saldo))} %</span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </Tarjeta>
  );
}

function TablaCuentas({ tipo, reporte }: { tipo: TipoCuenta; reporte: ReporteCuentas }) {
  const textos = TEXTOS[tipo];
  const { filas, total, aFavor } = reporte;

  return (
    <Bloque titulo={`${textos.titulo} · ${filas.length}`}>
      {filas.length === 0 ? (
        <Tarjeta className="px-4 py-4 text-[13px] text-tinta-media">{textos.vacio}</Tarjeta>
      ) : (
        <Tabla
          columnas={[
            { label: textos.persona },
            { label: "Saldo", derecha: true },
            { label: "0–30 días", derecha: true, ocultaMovil: true },
            { label: "31–60 días", derecha: true, ocultaMovil: true },
            { label: "Más de 60", derecha: true, ocultaMovil: true },
            { label: textos.pago, derecha: true, ocultaMovil: true },
            { label: "Antigüedad", derecha: true },
          ]}
        >
          {filas.map((f) => (
            <Fila key={f.id} atenuada={!f.activo}>
              <Celda>
                <Link href={`${textos.ficha}/${f.id}`} className="underline-offset-2 hover:underline">
                  {f.nombre}
                </Link>
                {!f.activo ? <Etiqueta className="ml-1.5">Inactivo</Etiqueta> : null}
              </Celda>
              <Celda derecha className="cifras whitespace-nowrap font-medium">
                {formatoMoneda(f.saldo)}
              </Celda>
              <CeldaTramo valor={f.hasta30} />
              <CeldaTramo valor={f.hasta60} />
              <CeldaTramo valor={f.mas60} tono="text-peligro-tinta" />
              <Celda derecha ocultaMovil className="whitespace-nowrap text-tinta-media">
                {f.ultimoPago ? fechaCorta(diaDelNegocio(f.ultimoPago)) : "Nunca"}
              </Celda>
              <Celda derecha className="whitespace-nowrap">
                <Antiguedad dias={f.diasMasVieja} />
              </Celda>
            </Fila>
          ))}
          <tr className="border-t border-borde-fuerte bg-superficie-suave font-medium">
            <Celda>Total</Celda>
            <Celda derecha className="cifras whitespace-nowrap">
              {formatoMoneda(total.saldo)}
            </Celda>
            <CeldaTramo valor={total.hasta30} />
            <CeldaTramo valor={total.hasta60} />
            <CeldaTramo valor={total.mas60} />
            <Celda ocultaMovil>{""}</Celda>
            <Celda>{""}</Celda>
          </tr>
        </Tabla>
      )}
      {aFavor.cantidad > 0 ? (
        <p className="mt-2 text-[12px] text-tinta-suave">
          {aFavor.cantidad} {aFavor.cantidad === 1 ? "cuenta tiene" : "cuentas tienen"} saldo a favor por{" "}
          {formatoMoneda(aFavor.total)} ({tipo === "clientes" ? "pagaron de más" : "se les pagó de más"}): no restan del
          total.
        </p>
      ) : null}
    </Bloque>
  );
}

function CeldaTramo({ valor, tono = "" }: { valor: Prisma.Decimal; tono?: string }) {
  return (
    <Celda derecha ocultaMovil className={`cifras whitespace-nowrap ${valor.isZero() ? "text-tinta-suave" : tono}`}>
      {valor.isZero() ? "—" : formatoMoneda(valor)}
    </Celda>
  );
}

/** Días de la deuda pendiente más vieja, con alerta pasados los 30 y los 60. */
function Antiguedad({ dias }: { dias: number }) {
  const texto = dias === 0 ? "Hoy" : `${dias} ${dias === 1 ? "día" : "días"}`;
  if (dias > 60) return <Etiqueta tono="peligro">{texto}</Etiqueta>;
  if (dias > 30) return <Etiqueta tono="alerta">{texto}</Etiqueta>;
  return <span className="cifras text-[12px] text-tinta-media">{texto}</span>;
}
