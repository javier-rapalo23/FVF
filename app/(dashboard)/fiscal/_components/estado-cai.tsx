"use client";

import { useTransition } from "react";

import { Boton } from "@/components/ui/boton";

import { cambiarEstadoCai } from "../actions";

/** Activar o desactivar un CAI. Activar desactiva el activo del mismo tipo. */
export function BotonEstadoCai({ id, activo }: { id: number; activo: boolean }) {
  const [pendiente, iniciar] = useTransition();

  return (
    <Boton
      tamano="sm"
      variante={activo ? "fantasma" : "secundario"}
      disabled={pendiente}
      onClick={() => {
        const pregunta = activo
          ? "¿Desactivar este CAI? No se van a poder emitir documentos de este tipo hasta activar otro."
          : "¿Activar este CAI? El que esté activo del mismo tipo se desactiva.";
        if (window.confirm(pregunta)) iniciar(() => cambiarEstadoCai(id, !activo));
      }}
    >
      {pendiente ? "…" : activo ? "Desactivar" : "Activar"}
    </Boton>
  );
}
