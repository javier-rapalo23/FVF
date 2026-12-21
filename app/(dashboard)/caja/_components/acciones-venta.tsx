"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Boton } from "@/components/ui/boton";
import { CLASES_INPUT, GrupoCampo } from "@/components/ui/campo";
import { Dialogo } from "@/components/ui/dialogo";
import { AlertaFormulario } from "@/components/ui/formulario";
import { Icono } from "@/components/ui/icono";
import { Segmentado } from "@/components/ui/segmentado";
import type { RespuestaError } from "@/lib/ventas/tipos";

import { registrarImpresionFactura } from "../ventas/actions";

/**
 * Botón de impresión del comprobante. Con `automatico` (la caja abre el
 * detalle con `?imprimir=1`), dispara el diálogo de impresión al cargar.
 *
 * Con `documentoId` es una factura: cada impresión queda en la bitácora
 * fiscal, sin esperar la respuesta (si falla, se imprime igual).
 */
export function BotonImprimir({
  automatico,
  documentoId = null,
}: {
  automatico: boolean;
  documentoId?: number | null;
}) {
  const disparado = useRef(false);

  useEffect(() => {
    if (!automatico || disparado.current) return;
    disparado.current = true;
    if (documentoId !== null) void registrarImpresionFactura(documentoId).catch(() => {});
    // Un frame de margen para que el navegador termine de pintar el ticket.
    requestAnimationFrame(() => window.print());
  }, [automatico, documentoId]);

  function imprimir() {
    if (documentoId !== null) void registrarImpresionFactura(documentoId).catch(() => {});
    window.print();
  }

  return (
    <Boton variante="primario" onClick={imprimir}>
      <Icono nombre="imprimir" tamano={16} />
      Imprimir
    </Boton>
  );
}

/**
 * Anulación de la venta completa. Solo se renderiza para el administrador.
 * Con `factura`, anula también el documento fiscal (conserva su número) y
 * pide dónde quedó la copia física (FIS-ANU-02).
 */
export function AnularVenta({
  ventaId,
  esFiado,
  factura = null,
}: {
  ventaId: number;
  esFiado: boolean;
  factura?: { numero: string } | null;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [reingresa, setReingresa] = useState<"" | "si" | "no">("");
  const [resguardada, setResguardada] = useState<"" | "si" | "no">("");
  const [ubicacion, setUbicacion] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cerrar() {
    if (enviando) return;
    setAbierto(false);
    setError(null);
  }

  async function confirmar() {
    const minimo = factura ? 4 : 3;
    if (motivo.trim().length < minimo) {
      setError(`Escribí el motivo (al menos ${minimo} caracteres).`);
      return;
    }
    if (!reingresa) {
      setError("Indicá si el producto vuelve al stock.");
      return;
    }
    if (factura && !resguardada) {
      setError("Indicá si la copia física de la factura quedó resguardada.");
      return;
    }

    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch(`/api/ventas/${ventaId}/anular`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          motivo: motivo.trim(),
          reingresaStock: reingresa === "si",
          ...(factura
            ? { copiaFisica: { resguardada: resguardada === "si", ubicacion: ubicacion.trim() || null } }
            : {}),
        }),
      });

      if (!respuesta.ok) {
        const cuerpo = (await respuesta.json().catch(() => null)) as RespuestaError | null;
        setError(cuerpo?.mensaje ?? `No se pudo anular (${respuesta.status}).`);
        return;
      }

      setAbierto(false);
      router.refresh();
    } catch {
      setError("Sin conexión con el servidor. La venta no se anuló.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Boton variante="peligro" onClick={() => setAbierto(true)}>
        Anular venta
      </Boton>

      <Dialogo abierto={abierto} onCerrar={cerrar} titulo={`Anular venta N° ${ventaId}`}>
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-tinta-media">
            La venta queda registrada con la marca de anulada y deja de sumar en los totales.
            {esFiado ? " Como fue fiado, se descuenta el total del saldo del cliente." : ""}
          </p>
          {factura ? (
            <p className="rounded-md bg-alerta-fondo px-3 py-2 text-[12px] text-alerta-tinta">
              También se anula la factura <span className="cifras font-mono">{factura.numero}</span>.
              Conserva su número y se reimprime con el rótulo ANULADO.
            </p>
          ) : null}

          <AlertaFormulario mensaje={error} />

          <GrupoCampo etiqueta="Motivo" htmlFor="motivo-anulacion">
            <textarea
              id="motivo-anulacion"
              value={motivo}
              onChange={(evento) => setMotivo(evento.target.value)}
              rows={3}
              maxLength={factura ? 250 : 500}
              data-autofocus
              placeholder="Ej.: cobro duplicado, el cliente devolvió la mercadería"
              className={`py-2 ${CLASES_INPUT}`}
            />
          </GrupoCampo>

          <GrupoCampo etiqueta="¿El producto vuelve al stock?">
            <Segmentado
              etiqueta="¿El producto vuelve al stock?"
              valor={reingresa}
              onCambio={setReingresa}
              opciones={[
                { valor: "si", label: "Sí, vuelve" },
                { valor: "no", label: "No vuelve" },
              ]}
            />
          </GrupoCampo>

          {factura ? (
            <>
              <GrupoCampo etiqueta="¿La copia física de la factura quedó resguardada?">
                <Segmentado
                  etiqueta="¿La copia física quedó resguardada?"
                  valor={resguardada}
                  onCambio={setResguardada}
                  opciones={[
                    { valor: "si", label: "Sí, resguardada" },
                    { valor: "no", label: "No" },
                  ]}
                />
              </GrupoCampo>
              <GrupoCampo
                etiqueta="Dónde quedó (opcional)"
                htmlFor="ubicacion-copia"
                ayuda="Ej.: archivo de facturas anuladas, carpeta de diciembre."
              >
                <input
                  id="ubicacion-copia"
                  value={ubicacion}
                  onChange={(evento) => setUbicacion(evento.target.value)}
                  maxLength={200}
                  className={`h-10 ${CLASES_INPUT}`}
                />
              </GrupoCampo>
            </>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-borde pt-4">
            <Boton variante="fantasma" onClick={cerrar} disabled={enviando}>
              Cancelar
            </Boton>
            <Boton variante="peligro" onClick={() => void confirmar()} disabled={enviando}>
              {enviando ? "Anulando…" : "Confirmar anulación"}
            </Boton>
          </div>
        </div>
      </Dialogo>
    </>
  );
}
