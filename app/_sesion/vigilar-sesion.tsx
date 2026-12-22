"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { estadoSesion } from "./actions";

/**
 * En cada navegación interna pregunta si el JWT sigue al día con la base. Las
 * navegaciones internas no vuelven a renderizar el layout, que es donde se
 * hace esa comparación; sin esto, un permiso quitado seguiría abriendo
 * pantallas hasta la próxima recarga completa.
 *
 * Si quedó atrás, recarga: el layout muestra `RefrescarSesion`, que emite el
 * JWT nuevo. Si el usuario fue desactivado, cierra la sesión.
 *
 * La primera pantalla no se consulta: el layout la acaba de comparar. Sin
 * conexión la consulta falla y no pasa nada; las escrituras igual se validan
 * contra la base.
 */
export function VigilarSesion() {
  const ruta = usePathname();
  const primera = useRef(ruta);

  useEffect(() => {
    if (ruta === primera.current) return;
    primera.current = "";

    let vigente = true;
    estadoSesion().then(
      (estado) => {
        if (!vigente || estado === "vigente") return;
        if (estado === "inactiva") window.location.assign("/api/sesion/cerrar");
        else window.location.reload();
      },
      () => {},
    );
    return () => {
      vigente = false;
    };
  }, [ruta]);

  return null;
}
