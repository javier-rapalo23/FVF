"use client";

import { useEffect, useRef } from "react";

import { refrescarSesion } from "./actions";

/** Marca del último intento, para no quedar en bucle si el refresco no prende. */
const CLAVE_INTENTO = "ferrera:sesion:refresco";
const VENTANA_MS = 15_000;

const CERRAR = "/api/sesion/cerrar";

/**
 * Se muestra en lugar de la pantalla cuando el JWT quedó atrás respecto de la
 * base: a un administrador le cambió el rol, la sucursal o los permisos del
 * rol. Refresca el JWT sin pedir la contraseña y recarga, así el middleware y
 * la navegación usan los permisos nuevos.
 *
 * Si el refresco falla, o si en la recarga la sesión sigue desactualizada (un
 * segundo intento dentro de la ventana), cierra la sesión como antes: volver a
 * entrar siempre deja los permisos al día.
 */
export function RefrescarSesion() {
  const iniciado = useRef(false);

  useEffect(() => {
    // En desarrollo React monta dos veces: un solo intento por pantalla.
    if (iniciado.current) return;
    iniciado.current = true;

    const ultimo = Number(sessionStorage.getItem(CLAVE_INTENTO) ?? 0);
    if (Date.now() - ultimo < VENTANA_MS) {
      sessionStorage.removeItem(CLAVE_INTENTO);
      window.location.assign(CERRAR);
      return;
    }
    sessionStorage.setItem(CLAVE_INTENTO, String(Date.now()));

    refrescarSesion().then(
      (ok) => (ok ? window.location.reload() : window.location.assign(CERRAR)),
      () => window.location.assign(CERRAR),
    );
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-lienzo px-6">
      <p role="status" className="text-[13px] text-tinta-media">
        Actualizando tus permisos…
      </p>
    </main>
  );
}
