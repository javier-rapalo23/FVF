import type { Metadata } from "next";

import { EncabezadoPagina, Pestanas } from "@/components/ui/pagina";
import { Etiqueta } from "@/components/ui/etiqueta";
import { avisosCaiFactura } from "@/lib/fiscal/cai";
import { leerConfiguracionFiscal } from "@/lib/fiscal/configuracion";
import { formatoRtn } from "@/lib/formato";
import { prisma } from "@/lib/prisma";

import { AvisosFiscales } from "./_components/avisos";
import { FormularioConfiguracion } from "./_components/formulario-configuracion";
import { PESTANAS_FISCAL } from "./_components/pestanas";

export const metadata: Metadata = { title: "Facturación | Inversiones Ferrera" };

export default async function FiscalPage() {
  const [configuracion, emitidos] = await Promise.all([
    leerConfiguracionFiscal(),
    prisma.documentoFiscal.count(),
  ]);
  const avisos = configuracion.facturacionActiva ? await avisosCaiFactura() : [];

  return (
    <section>
      <EncabezadoPagina
        titulo="Facturación"
        descripcion="Facturación fiscal del SAR: datos del emisor, cuándo se emite y quién emite. Es opcional: si el negocio factura por aparte, queda apagada."
        meta={
          configuracion.facturacionActiva ? (
            <Etiqueta tono="exito">Encendida</Etiqueta>
          ) : (
            <Etiqueta>Apagada</Etiqueta>
          )
        }
      />
      <Pestanas items={PESTANAS_FISCAL} activa="/fiscal" />
      <AvisosFiscales avisos={avisos} />

      <FormularioConfiguracion
        hayEmitidos={emitidos > 0}
        inicial={{
          facturacionActiva: configuracion.facturacionActiva,
          modoEmision: configuracion.modoEmision,
          cajeroPuedeEmitir: configuracion.cajeroPuedeEmitir,
          clasificacionPorOmision: configuracion.clasificacionPorOmision,
          razonSocial: configuracion.razonSocial ?? "",
          nombreComercial: configuracion.nombreComercial ?? "",
          rtn: configuracion.rtn ? formatoRtn(configuracion.rtn) : "",
          direccion: configuracion.direccion ?? "",
          telefono: configuracion.telefono ?? "",
          correo: configuracion.correo ?? "",
        }}
      />
    </section>
  );
}
