"use client";

import type { MetodoPago, Prisma, UnidadVenta } from "@prisma/client";
import { useState } from "react";

import { Boton } from "@/components/ui/boton";
import { Dialogo } from "@/components/ui/dialogo";
import { Icono } from "@/components/ui/icono";
import type { EstadoFiscalVenta } from "@/lib/fiscal/tipos";
import { cantidad, formatoMoneda } from "@/lib/formato";
import type { VentaPendiente } from "@/lib/offline/tipos";
import type { AdvertenciaVenta } from "@/lib/ventas/tipos";

import { FormularioEmision, type FacturaEmitida } from "./emitir-factura";
import { NOMBRE_METODO } from "./opciones";

export type Resultado = {
  /** `null` si se guardó sin conexión: el número lo asigna el servidor al sincronizar. */
  ventaId: number | null;
  total: string;
  yaRegistrada: boolean;
  advertencias: AdvertenciaVenta[];
  /** La venta en la cola, si se cobró sin conexión. */
  pendiente: VentaPendiente | null;
  metodoPago: MetodoPago;
  clienteNombre: string | null;
  /** Solo en efectivo con monto recibido. No se guarda en la base. */
  vuelto: Prisma.Decimal | null;
  productos: ReadonlyMap<number, { nombre: string; unidadVenta: UnidadVenta }>;
  /** Solo con la facturación fiscal encendida y una venta online. */
  fiscal?: EstadoFiscalVenta;
};

const CLASES_SECUNDARIO =
  "inline-flex h-10 items-center justify-center gap-2 rounded-md border border-borde px-3.5 text-sm font-medium text-tinta transition-colors duration-150 hover:bg-superficie-suave";

/**
 * Confirmación de la venta. "Nueva venta" queda enfocada: Enter (o Esc)
 * cierra y la caja vuelve a la búsqueda.
 */
export function ResultadoVenta({
  resultado,
  onNuevaVenta,
  onImprimirPendiente,
}: {
  resultado: Resultado | null;
  onNuevaVenta: () => void;
  onImprimirPendiente: (pendiente: VentaPendiente) => void;
}) {
  const pendiente = resultado?.pendiente ?? null;

  // Factura emitida desde este diálogo (modo a pedido o reintento). Se
  // descarta sola al cambiar de venta.
  const [emision, setEmision] = useState<{
    ventaId: number | null;
    abierta: boolean;
    emitida: FacturaEmitida | null;
  }>({ ventaId: null, abierta: false, emitida: null });
  const propia = emision.ventaId === resultado?.ventaId ? emision : null;

  const fiscal: EstadoFiscalVenta | undefined = propia?.emitida
    ? { estado: "EMITIDA", ...propia.emitida }
    : resultado?.fiscal;
  const conFactura = fiscal?.estado === "EMITIDA";

  return (
    <Dialogo
      abierto={resultado !== null}
      onCerrar={onNuevaVenta}
      titulo={pendiente ? "Venta guardada sin conexión" : "Venta registrada"}
    >
      {resultado ? (
        <div className="space-y-4">
          <div
            className={[
              "flex items-center gap-3 rounded-lg px-4 py-3.5",
              pendiente ? "bg-alerta-fondo text-alerta-tinta" : "bg-exito-fondo text-exito-tinta",
            ].join(" ")}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-superficie">
              <Icono nombre={pendiente ? "reloj" : "check"} tamano={18} />
            </span>
            <div className="min-w-0">
              <p className="cifras text-[13px] font-medium">
                {resultado.ventaId === null
                  ? "Pendiente de sincronizar"
                  : `Venta N° ${resultado.ventaId}`}{" "}
                · {NOMBRE_METODO[resultado.metodoPago]}
                {resultado.clienteNombre ? ` · ${resultado.clienteNombre}` : ""}
              </p>
              <p className="cifras text-[26px] font-semibold leading-tight tracking-[-0.02em]">
                {formatoMoneda(resultado.total)}
              </p>
            </div>
          </div>

          {pendiente ? (
            <p className="text-[12px] leading-relaxed text-tinta-media">
              No hubo conexión con el servidor. La venta quedó guardada en este dispositivo y se
              sincroniza sola cuando vuelva la red; el número de venta se asigna en ese momento.
            </p>
          ) : null}

          {fiscal ? (
            <EstadoFiscal
              fiscal={fiscal}
              ventaId={resultado.ventaId}
              abierta={propia?.abierta ?? false}
              onAbrir={(abierta) =>
                setEmision({ ventaId: resultado.ventaId, abierta, emitida: null })
              }
              onEmitida={(emitida) =>
                setEmision({ ventaId: resultado.ventaId, abierta: false, emitida })
              }
            />
          ) : null}

          {resultado.yaRegistrada ? (
            <p className="rounded-md bg-info-fondo px-3 py-2 text-[12px] text-info-tinta">
              Esta venta ya se había registrado en un intento anterior. No se duplicó.
            </p>
          ) : null}

          {resultado.vuelto ? (
            <div className="flex items-baseline justify-between rounded-lg border border-borde px-4 py-3">
              <span className="text-[13px] text-tinta-media">Vuelto</span>
              <span className="cifras text-[22px] font-semibold text-tinta">
                {formatoMoneda(resultado.vuelto)}
              </span>
            </div>
          ) : null}

          {resultado.advertencias.length > 0 ? (
            <div className="rounded-lg bg-alerta-fondo px-3.5 py-3 text-[12px] text-alerta-tinta">
              <p className="flex items-center gap-1.5 font-medium">
                <Icono nombre="alerta" tamano={14} />
                Stock negativo
              </p>
              <ul className="cifras mt-1 space-y-0.5">
                {resultado.advertencias.map((advertencia) => {
                  const producto = resultado.productos.get(advertencia.productoId);
                  return (
                    <li key={advertencia.productoId}>
                      {producto?.nombre ?? `Producto ${advertencia.productoId}`}: quedó en{" "}
                      {producto
                        ? cantidad(advertencia.stockResultante, producto.unidadVenta)
                        : advertencia.stockResultante}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1.5 text-alerta-tinta/80">
                Se vendió igual. Avisá para que se revise el inventario.
              </p>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {pendiente ? (
              <button
                type="button"
                onClick={() => onImprimirPendiente(pendiente)}
                className={CLASES_SECUNDARIO}
              >
                <Icono nombre="imprimir" tamano={16} />
                Imprimir comprobante
              </button>
            ) : (
              <a
                href={`/caja/ventas/${resultado.ventaId}?imprimir=1`}
                target="_blank"
                rel="noopener"
                className={CLASES_SECUNDARIO}
              >
                <Icono nombre="imprimir" tamano={16} />
                {conFactura ? "Imprimir factura" : "Imprimir comprobante"}
              </a>
            )}
            <Boton variante="primario" className="h-10" onClick={onNuevaVenta} data-autofocus>
              Nueva venta
              <span className="font-mono text-[11px] opacity-70">Enter</span>
            </Boton>
          </div>
        </div>
      ) : null}
    </Dialogo>
  );
}

/** Factura de la venta: emitida, pendiente (con el motivo) o a pedido. */
function EstadoFiscal({
  fiscal,
  ventaId,
  abierta,
  onAbrir,
  onEmitida,
}: {
  fiscal: EstadoFiscalVenta;
  ventaId: number | null;
  abierta: boolean;
  onAbrir: (abierta: boolean) => void;
  onEmitida: (factura: FacturaEmitida) => void;
}) {
  if (fiscal.estado === "EMITIDA") {
    return (
      <p className="flex items-center gap-2 rounded-md bg-exito-fondo px-3 py-2 text-[12px] text-exito-tinta">
        <Icono nombre="check" tamano={14} />
        Factura <span className="cifras font-mono font-medium">{fiscal.numero}</span>
      </p>
    );
  }

  if (ventaId !== null && abierta) {
    return (
      <div className="rounded-lg border border-borde px-4 py-4">
        <FormularioEmision
          ventaId={ventaId}
          onEmitida={onEmitida}
          onCancelar={() => onAbrir(false)}
        />
      </div>
    );
  }

  return (
    <div
      className={[
        "flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-[12px]",
        fiscal.estado === "PENDIENTE"
          ? "bg-alerta-fondo text-alerta-tinta"
          : "bg-superficie-suave text-tinta-media",
      ].join(" ")}
    >
      <span>
        {fiscal.estado === "PENDIENTE"
          ? `Sin factura: ${fiscal.motivo}`
          : "Salió con comprobante interno. Si el cliente pide factura, emitila ahora."}
      </span>
      {fiscal.puedeEmitir && ventaId !== null ? (
        <Boton tamano="sm" onClick={() => onAbrir(true)}>
          Emitir factura
        </Boton>
      ) : null}
    </div>
  );
}
