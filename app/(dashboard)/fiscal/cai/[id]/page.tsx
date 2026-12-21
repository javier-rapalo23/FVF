import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Etiqueta } from "@/components/ui/etiqueta";
import { EncabezadoPagina, Volver } from "@/components/ui/pagina";
import { ETIQUETA_TIPO_DOCUMENTO, esTipoDocumento } from "@/lib/fiscal/catalogos";
import { prisma } from "@/lib/prisma";

import { guardarCai } from "../../actions";
import { FormularioCai } from "../../_components/formulario-cai";

export const metadata: Metadata = { title: "CAI | Inversiones Ferrera" };

export default async function EditarCaiPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: texto } = await params;
  const id = /^\d{1,9}$/.test(texto) ? Number(texto) : null;
  if (!id) notFound();

  const cai = await prisma.cai.findUnique({
    where: { id },
    include: { _count: { select: { documentos: true } } },
  });
  if (!cai) notFound();

  const tipo = esTipoDocumento(cai.tipoDocumento)
    ? ETIQUETA_TIPO_DOCUMENTO[cai.tipoDocumento]
    : cai.tipoDocumento;

  return (
    <section>
      <Volver href="/fiscal/cai">CAI</Volver>
      <EncabezadoPagina
        titulo={`CAI de ${tipo.toLowerCase()}`}
        descripcion={
          cai._count.documentos > 0
            ? `${cai._count.documentos} documento(s) emitido(s). Se pueden cambiar el modo, la fecha límite, las alertas y las notas.`
            : "Sin documentos emitidos: se puede corregir todo. Corregir la numeración reinicia el contador."
        }
        meta={
          cai.estado === "ACTIVO" ? <Etiqueta tono="exito">Activo</Etiqueta> : <Etiqueta>Inactivo</Etiqueta>
        }
      />
      <FormularioCai
        accion={guardarCai.bind(null, cai.id)}
        esNuevo={false}
        documentos={cai._count.documentos}
        inicial={{
          codigo: cai.codigo,
          codigoEstablecimiento: cai.codigoEstablecimiento,
          codigoPuntoEmision: cai.codigoPuntoEmision,
          codigoTipoDocumento: cai.codigoTipoDocumento,
          rangoDesde: String(cai.rangoDesde),
          rangoHasta: String(cai.rangoHasta),
          fechaLimite: cai.fechaLimite.toISOString().slice(0, 10),
          modo: cai.modo,
          alertaPorcentaje: String(cai.alertaPorcentaje),
          alertaDiasPrevios: String(cai.alertaDiasPrevios),
          notas: cai.notas ?? "",
        }}
      />
    </section>
  );
}
