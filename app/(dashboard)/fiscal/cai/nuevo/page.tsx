import type { Metadata } from "next";

import { EncabezadoPagina, Volver } from "@/components/ui/pagina";
import { sumarDias, diaDelNegocio } from "@/lib/fecha";

import { guardarCai } from "../../actions";
import { FormularioCai } from "../../_components/formulario-cai";

export const metadata: Metadata = { title: "Nuevo CAI | Inversiones Ferrera" };

export default function NuevoCaiPage() {
  return (
    <section>
      <Volver href="/fiscal/cai">CAI</Volver>
      <EncabezadoPagina
        titulo="Nuevo CAI"
        descripcion="Al darlo de alta queda activo y el CAI anterior del mismo tipo se desactiva. Revisá el número de muestra antes de guardar: un dígito mal tecleado sale impreso en cada factura."
      />
      <FormularioCai
        accion={guardarCai.bind(null, null)}
        esNuevo
        inicial={{
          codigo: "",
          codigoEstablecimiento: "000",
          codigoPuntoEmision: "001",
          codigoTipoDocumento: "01",
          rangoDesde: "1",
          rangoHasta: "",
          fechaLimite: sumarDias(diaDelNegocio(), 365),
          modo: "SISTEMA",
          alertaPorcentaje: "80",
          alertaDiasPrevios: "30",
          notas: "",
        }}
      />
    </section>
  );
}
