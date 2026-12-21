"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Boton } from "@/components/ui/boton";
import { Campo } from "@/components/ui/campo";
import { Dialogo } from "@/components/ui/dialogo";
import { AlertaFormulario } from "@/components/ui/formulario";
import { Icono } from "@/components/ui/icono";
import { PIE_FISCAL } from "@/lib/fiscal/calculos";
import type { VistaPreviaEmision } from "@/lib/fiscal/tipos";
import { formatoMoneda, formatoRtn } from "@/lib/formato";
import type { RespuestaError } from "@/lib/ventas/tipos";

type Vista = VistaPreviaEmision & { numeroUsado: string | null };

export type FacturaEmitida = { documentoId: number; numero: string };

/**
 * Emisión de la factura de una venta. Antes de emitir muestra el próximo
 * número (o por qué no se puede) y el desglose, sin consumir nada; el número
 * definitivo lo asigna el servidor al emitir.
 */
export function FormularioEmision({
  ventaId,
  onEmitida,
  onCancelar,
}: {
  ventaId: number;
  onEmitida: (factura: FacturaEmitida) => void;
  onCancelar: () => void;
}) {
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [numero, setNumero] = useState("");
  const [numeroUsado, setNumeroUsado] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void (async () => {
      try {
        const respuesta = await fetch(`/api/ventas/${ventaId}/factura`, { cache: "no-store" });
        const cuerpo = (await respuesta.json().catch(() => null)) as Vista | RespuestaError | null;
        if (!vigente) return;
        if (!respuesta.ok || !cuerpo || "error" in cuerpo) {
          setError(
            (cuerpo && "mensaje" in cuerpo ? cuerpo.mensaje : null) ??
              `No se pudo preparar la factura (${respuesta.status}).`,
          );
          return;
        }
        setVista(cuerpo);
      } catch {
        if (vigente) setError("Sin conexión con el servidor: la factura no se puede emitir ahora.");
      }
    })();
    return () => {
      vigente = false;
    };
  }, [ventaId]);

  /** Talonario: avisa antes de guardar si el número ya se usó (FIS-NUM-06). */
  async function revisarNumero() {
    setNumeroUsado(null);
    if (!/^\d{1,8}$/.test(numero)) return;
    try {
      const respuesta = await fetch(`/api/ventas/${ventaId}/factura?numero=${numero}`, {
        cache: "no-store",
      });
      const cuerpo = (await respuesta.json().catch(() => null)) as Vista | null;
      setNumeroUsado(cuerpo?.numeroUsado ?? null);
    } catch {
      // Es solo un aviso: el servidor lo vuelve a comprobar al emitir.
    }
  }

  async function emitir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!vista || enviando) return;
    const datos = new FormData(evento.currentTarget);

    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch(`/api/ventas/${ventaId}/factura`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          correlativo: vista.modo === "TALONARIO" ? numero : null,
          ordenCompraExenta: datos.get("ordenCompraExenta") || null,
          adquiriente: vista.cliente
            ? null
            : { nombre: datos.get("adquirienteNombre"), rtn: datos.get("adquirienteRtn") || null },
        }),
      });
      const cuerpo = (await respuesta.json().catch(() => null)) as
        | FacturaEmitida
        | RespuestaError
        | null;
      if (!respuesta.ok || !cuerpo || "error" in cuerpo) {
        setError(
          (cuerpo && "mensaje" in cuerpo ? cuerpo.mensaje : null) ??
            `No se pudo emitir (${respuesta.status}).`,
        );
        return;
      }
      onEmitida(cuerpo);
    } catch {
      setError("Sin conexión con el servidor. La factura no se emitió.");
    } finally {
      setEnviando(false);
    }
  }

  if (!vista) {
    return (
      <div className="space-y-3">
        {error ? (
          <AlertaFormulario mensaje={error} />
        ) : (
          <p className="text-[13px] text-tinta-media">Preparando la factura…</p>
        )}
        <div className="flex justify-end">
          <Boton variante="fantasma" onClick={onCancelar}>
            Volver
          </Boton>
        </div>
      </div>
    );
  }

  const bloqueada = vista.motivo !== null;

  return (
    <form onSubmit={(evento) => void emitir(evento)} noValidate className="space-y-4">
      <AlertaFormulario mensaje={error} />

      {bloqueada ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md bg-alerta-fondo px-3 py-2.5 text-[13px] text-alerta-tinta"
        >
          <span className="mt-px shrink-0">
            <Icono nombre="alerta" tamano={15} />
          </span>
          <span>
            {vista.motivo} La venta queda pendiente de emitir hasta que se resuelva.
          </span>
        </p>
      ) : vista.modo === "TALONARIO" ? (
        <Campo
          id="correlativo"
          etiqueta="Número del talonario"
          inputMode="numeric"
          value={numero}
          onChange={(evento) => setNumero(evento.target.value.replace(/\D/g, "").slice(0, 8))}
          onBlur={() => void revisarNumero()}
          data-autofocus
          required
          placeholder={vista.rango ? `${vista.rango.desde} a ${vista.rango.hasta}` : undefined}
          error={numeroUsado ? `Ya se emitió la factura ${numeroUsado}.` : undefined}
          ayuda="El correlativo impreso en la hoja del talonario, sin los ceros de adelante."
        />
      ) : (
        <div className="rounded-lg border border-borde px-4 py-3">
          <p className="text-[11px] uppercase tracking-[0.08em] text-tinta-suave">
            Próximo número
          </p>
          <p className="cifras font-mono text-[16px] font-semibold text-tinta">
            {vista.proximoNumero}
          </p>
          <p className="mt-0.5 text-[11px] text-tinta-suave">
            Si otra caja emite antes, sale con el siguiente.
          </p>
        </div>
      )}

      {vista.cliente ? (
        <p className="text-[13px] text-tinta-media">
          A nombre de <span className="font-medium text-tinta">{vista.cliente.nombre}</span>
          {vista.cliente.rtn ? ` · RTN ${formatoRtn(vista.cliente.rtn)}` : " · sin RTN"}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo
            id="adquirienteNombre"
            name="adquirienteNombre"
            etiqueta="A nombre de (opcional)"
            placeholder="Consumidor final"
            maxLength={120}
            disabled={bloqueada}
            data-autofocus={vista.modo === "SISTEMA" ? true : undefined}
          />
          <Campo
            id="adquirienteRtn"
            name="adquirienteRtn"
            etiqueta="RTN (opcional)"
            placeholder="0801-1990-123456"
            inputMode="numeric"
            maxLength={20}
            disabled={bloqueada}
          />
        </div>
      )}

      <Campo
        id="ordenCompraExenta"
        name="ordenCompraExenta"
        etiqueta="No. orden de compra exenta (opcional)"
        maxLength={50}
        disabled={bloqueada}
        ayuda="Solo si el cliente es exonerado y trae su orden."
      />

      <dl className="cifras space-y-0.5 rounded-lg bg-superficie-suave px-4 py-3 text-[12px]">
        {PIE_FISCAL.map((renglon) => (
          <div
            key={renglon.clave}
            className={[
              "flex justify-between",
              renglon.clave === "total" ? "pt-1 text-[13px] font-semibold text-tinta" : "text-tinta-media",
            ].join(" ")}
          >
            <dt>{renglon.etiqueta}</dt>
            <dd>{formatoMoneda(vista.desglose[renglon.clave])}</dd>
          </div>
        ))}
      </dl>

      <div className="flex justify-end gap-2 border-t border-borde pt-4">
        <Boton variante="fantasma" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Boton>
        <Boton
          type="submit"
          variante="primario"
          disabled={bloqueada || enviando || (vista.modo === "TALONARIO" && !numero)}
        >
          {enviando ? "Emitiendo…" : "Emitir factura"}
        </Boton>
      </div>
    </form>
  );
}

/** Botón del detalle de la venta: abre la emisión en un diálogo. */
export function BotonEmitirFactura({ ventaId }: { ventaId: number }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);

  return (
    <>
      <Boton variante="primario" onClick={() => setAbierto(true)}>
        Emitir factura
      </Boton>
      <Dialogo abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Emitir factura">
        {abierto ? (
          <FormularioEmision
            ventaId={ventaId}
            onCancelar={() => setAbierto(false)}
            onEmitida={() => {
              setAbierto(false);
              router.refresh();
            }}
          />
        ) : null}
      </Dialogo>
    </>
  );
}
