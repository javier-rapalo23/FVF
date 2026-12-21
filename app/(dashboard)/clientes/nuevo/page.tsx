import type { Metadata } from "next";

import { EncabezadoPagina, Volver } from "@/components/ui/pagina";
import { facturacionActiva } from "@/lib/fiscal/configuracion";

import { guardarCliente } from "../actions";
import { FormularioCliente } from "../_components/formulario-cliente";

export const metadata: Metadata = {
  title: "Nuevo cliente | Inversiones Ferrera",
};

export default async function NuevoClientePage() {
  const fiscal = await facturacionActiva();

  return (
    <section>
      <Volver href="/clientes">Clientes</Volver>
      <EncabezadoPagina titulo="Nuevo cliente" />

      <FormularioCliente
        accion={guardarCliente.bind(null, null)}
        esNuevo
        fiscal={fiscal}
        inicial={{
          nombre: "",
          telefono: "",
          rtn: "",
          correo: "",
          direccion: "",
          observaciones: "",
          tipo: "MINORISTA",
          fiadoHabilitado: false,
          limiteCredito: "",
          activo: true,
          constanciaExonerado: "",
          registroSag: "",
        }}
      />
    </section>
  );
}
