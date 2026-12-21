import type { Metadata } from "next";
import Link from "next/link";

import { clasesBoton } from "@/components/ui/boton";
import { Etiqueta } from "@/components/ui/etiqueta";
import { Icono } from "@/components/ui/icono";
import { AvisoGuardado, EncabezadoPagina, EstadoVacio, Pestanas } from "@/components/ui/pagina";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { avisosCaiFactura, listarCais } from "@/lib/fiscal/cai";
import { ETIQUETA_TIPO_DOCUMENTO, esTipoDocumento } from "@/lib/fiscal/catalogos";
import { leerConfiguracionFiscal } from "@/lib/fiscal/configuracion";
import { numeroDeCai } from "@/lib/fiscal/factura";
import { fecha } from "@/lib/formato";
import { leerParametros, type ParametrosBusqueda } from "@/lib/listados";

import { AvisosFiscales } from "../_components/avisos";
import { BotonEstadoCai } from "../_components/estado-cai";
import { PESTANAS_FISCAL } from "../_components/pestanas";

export const metadata: Metadata = { title: "CAI | Inversiones Ferrera" };

export default async function CaisPage({ searchParams }: { searchParams: ParametrosBusqueda }) {
  const [{ guardado }, cais, configuracion] = await Promise.all([
    leerParametros(searchParams),
    listarCais(),
    leerConfiguracionFiscal(),
  ]);
  const avisos = configuracion.facturacionActiva ? await avisosCaiFactura() : [];

  return (
    <section>
      <EncabezadoPagina
        titulo="Facturación"
        descripcion="Autorizaciones de numeración del SAR. Un solo CAI activo por tipo de documento; el que tiene documentos emitidos no se borra ni cambia su numeración."
        acciones={
          <Link href="/fiscal/cai/nuevo" className={clasesBoton("primario")}>
            <Icono nombre="mas" tamano={16} />
            Nuevo CAI
          </Link>
        }
      />
      <Pestanas items={PESTANAS_FISCAL} activa="/fiscal/cai" />
      <AvisoGuardado nombre={guardado} />
      <AvisosFiscales avisos={avisos} />

      {cais.length === 0 ? (
        <EstadoVacio icono="factura" titulo="Sin CAI cargados">
          Para emitir facturas hace falta dar de alta el CAI que autorizó el SAR.
        </EstadoVacio>
      ) : (
        <Tabla
          columnas={[
            { label: "Tipo" },
            { label: "CAI" },
            { label: "Rango", ocultaMovil: true },
            { label: "Usados", derecha: true },
            { label: "Próximo", ocultaMovil: true },
            { label: "Fecha límite" },
            { label: "Estado" },
            { label: "", derecha: true },
          ]}
        >
          {cais.map((cai) => {
            const e = cai.evaluacion;
            const activo = cai.estado === "ACTIVO";
            return (
              <Fila key={cai.id} atenuada={!activo}>
                <Celda className="whitespace-nowrap">
                  {esTipoDocumento(cai.tipoDocumento)
                    ? ETIQUETA_TIPO_DOCUMENTO[cai.tipoDocumento]
                    : cai.tipoDocumento}
                  {cai.modo === "TALONARIO" ? (
                    <span className="ml-1.5 text-[11px] text-tinta-suave">talonario</span>
                  ) : null}
                </Celda>
                <Celda className="max-w-[220px] truncate font-mono text-[12px]" title={cai.codigo}>
                  <Link href={`/fiscal/cai/${cai.id}`} className="underline-offset-2 hover:underline">
                    {cai.codigo}
                  </Link>
                </Celda>
                <Celda ocultaMovil className="cifras whitespace-nowrap font-mono text-[11px] text-tinta-media">
                  {numeroDeCai(cai, cai.rangoDesde)}
                  <br />
                  {numeroDeCai(cai, cai.rangoHasta)}
                </Celda>
                <Celda derecha className="cifras whitespace-nowrap">
                  {e.usados} / {e.total}
                  <span className="ml-1 text-[11px] text-tinta-suave">({e.porcentaje} %)</span>
                </Celda>
                <Celda ocultaMovil className="cifras font-mono text-[12px]">
                  {cai.modo === "SISTEMA" && e.siguienteCorrelativo !== null
                    ? numeroDeCai(cai, e.siguienteCorrelativo)
                    : "—"}
                </Celda>
                <Celda className="cifras whitespace-nowrap">
                  {fecha(cai.fechaLimite)}
                  {!e.vencido ? (
                    <span className="ml-1 text-[11px] text-tinta-suave">
                      ({e.diasParaVencer === 0 ? "hoy" : `${e.diasParaVencer} d`})
                    </span>
                  ) : null}
                </Celda>
                <Celda className="whitespace-nowrap">
                  <span className="flex flex-wrap gap-1">
                    {activo ? <Etiqueta tono="exito">Activo</Etiqueta> : <Etiqueta>Inactivo</Etiqueta>}
                    {e.vencido ? <Etiqueta tono="peligro">Vencido</Etiqueta> : null}
                    {e.agotado ? <Etiqueta tono="peligro">Agotado</Etiqueta> : null}
                    {activo && e.alertaVencimiento ? <Etiqueta tono="alerta">Por vencer</Etiqueta> : null}
                    {activo && !e.agotado && e.alertaRango ? (
                      <Etiqueta tono="alerta">Rango al {e.porcentaje} %</Etiqueta>
                    ) : null}
                  </span>
                </Celda>
                <Celda derecha className="whitespace-nowrap">
                  <BotonEstadoCai id={cai.id} activo={activo} />
                </Celda>
              </Fila>
            );
          })}
        </Tabla>
      )}
    </section>
  );
}
