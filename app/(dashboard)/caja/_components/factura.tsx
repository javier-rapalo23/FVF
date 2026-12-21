import { ETIQUETA_TIPO_DOCUMENTO } from "@/lib/fiscal/catalogos";
import { PIE_FISCAL } from "@/lib/fiscal/calculos";
import type { DatosFactura } from "@/lib/fiscal/tipos";
import { formatoFechaHora } from "@/lib/fecha";
import { cantidad, formatoMoneda, formatoRtn } from "@/lib/formato";

/** `YYYY-MM-DD` → `dd/mm/aaaa`. Un dato que falta se imprime con raya (FIS-IMP-08). */
function dia(valor: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : "—";
}

function rtn(valor: string | null): string {
  return valor ? formatoRtn(valor) : "—";
}

/**
 * Factura impresa, en papel de 80 mm (estandar-fiscal.md §11, FIS-IMP-02).
 * Se arma solo con el snapshot: el CAI, el emisor y el cliente son los del
 * momento de la emisión. Lo único vivo es la anulación.
 */
export function Factura({ factura }: { factura: DatosFactura }) {
  const s = factura.snapshot;
  const empresa = s.empresa;

  return (
    <article className="relative w-full max-w-[80mm] overflow-hidden rounded-lg border border-borde bg-white px-5 py-5 font-mono text-[11.5px] leading-snug text-black print:max-w-none print:rounded-none print:border-0 print:p-0">
      {factura.anulado ? (
        <div className="mb-3 border-2 border-black py-1 text-center">
          <p className="text-[14px] font-bold tracking-[0.2em]">ANULADO</p>
          {factura.anulacionMotivo ? (
            <p className="px-2 text-[11px]">Motivo: {factura.anulacionMotivo}</p>
          ) : null}
        </div>
      ) : null}

      <header className="text-center">
        <p className="text-[13px] font-bold uppercase">{empresa.razonSocial || "—"}</p>
        {empresa.nombreComercial ? <p>{empresa.nombreComercial}</p> : null}
        <p>RTN: {rtn(empresa.rtn)}</p>
        <p>{empresa.direccion || "—"}</p>
        {empresa.telefono ? <p>Tel.: {empresa.telefono}</p> : null}
        {empresa.correo ? <p>{empresa.correo}</p> : null}
      </header>

      <Separador />

      <div className="text-center">
        <p className="text-[13px] font-bold uppercase">
          {ETIQUETA_TIPO_DOCUMENTO[s.tipoDocumento]}
        </p>
        <p className="text-[13px] font-bold">No. {s.numero || "—"}</p>
      </div>

      <dl className="mt-2 space-y-0.5">
        <Fila etiqueta="CAI" valor={s.cai.codigo || "—"} enBloque />
        <Fila etiqueta="Rango autorizado" valor={`${s.cai.rangoDesde || "—"} al ${s.cai.rangoHasta || "—"}`} enBloque />
        <Fila etiqueta="Fecha límite de emisión" valor={dia(s.cai.fechaLimite)} />
        <Fila
          etiqueta="Fecha de emisión"
          valor={s.emitidoEn ? formatoFechaHora(new Date(s.emitidoEn)) : dia(s.fechaEmision)}
        />
        {s.fechaOperacion && s.fechaOperacion !== s.fechaEmision ? (
          <Fila etiqueta="Fecha de la operación" valor={dia(s.fechaOperacion)} />
        ) : null}
      </dl>

      <Separador />

      <dl className="space-y-0.5">
        <Fila etiqueta="Cliente" valor={s.cliente.nombre} enBloque />
        <Fila etiqueta="RTN" valor={rtn(s.cliente.rtn)} />
        {s.cliente.direccion ? <Fila etiqueta="Dirección" valor={s.cliente.direccion} enBloque /> : null}
      </dl>

      {/* Bloque del adquiriente exonerado: en la factura sale siempre (FIS-IMP-04). */}
      <dl className="mt-2 space-y-0.5 text-[10.5px]">
        <Fila etiqueta="No. orden de compra exenta" valor={s.ordenCompraExenta ?? "—"} />
        <Fila
          etiqueta="No. constancia de registro de exonerado"
          valor={s.cliente.constanciaExonerado ?? "—"}
        />
        <Fila etiqueta="No. registro de la SAG" valor={s.cliente.registroSag ?? "—"} />
      </dl>

      <Separador />

      <ul className="space-y-1.5">
        {s.lineas.map((linea, i) => (
          <li key={i}>
            <p className="break-words">
              {linea.descripcion}
              {linea.clasificacion === "GRAVADO_15" || linea.clasificacion === "GRAVADO_18"
                ? " (G)"
                : linea.clasificacion === "EXONERADO"
                  ? " (EXO)"
                  : " (E)"}
            </p>
            <p className="flex justify-between gap-2">
              <span>
                {cantidad(linea.cantidad, linea.unidadVenta)} x {formatoMoneda(linea.precioUnitario)}
              </span>
              <span>{formatoMoneda(linea.subtotal)}</span>
            </p>
          </li>
        ))}
      </ul>

      <Separador />

      {/* Los siete renglones, siempre y en este orden (FIS-ISV-05). */}
      <dl className="space-y-0.5">
        {PIE_FISCAL.map((renglon) => (
          <div
            key={renglon.clave}
            className={[
              "flex justify-between gap-3",
              renglon.clave === "total" ? "mt-1 text-[14px] font-bold" : "",
            ].join(" ")}
          >
            <dt>{renglon.clave === "total" ? "TOTAL" : renglon.etiqueta}</dt>
            <dd>{formatoMoneda(s.desglose[renglon.clave])}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-1 flex justify-between">
        <span>Forma de pago</span>
        <span>{s.formaPago || "—"}</span>
      </p>

      <Separador />

      <dl className="space-y-0.5 text-[10.5px]">
        <Fila etiqueta="Control interno" valor={s.controlInterno || "—"} />
        <Fila etiqueta="Sucursal" valor={s.sucursal || "—"} />
        <Fila etiqueta="Cajero" valor={s.cajero || "—"} />
      </dl>
      <p className="mt-2 text-center text-[10px]">
        (E) exento · (EXO) exonerado · (G) gravado
      </p>
      <p className="mt-1 text-center text-[10.5px] font-bold">
        Original: Cliente · Copia: Control interno
      </p>
    </article>
  );
}

function Separador() {
  return <div className="my-2.5 border-t border-dashed border-black" />;
}

function Fila({
  etiqueta,
  valor,
  enBloque = false,
}: {
  etiqueta: string;
  valor: string;
  /** Valores largos (CAI, rango, nombre): rótulo arriba y valor abajo. */
  enBloque?: boolean;
}) {
  if (enBloque) {
    return (
      <div>
        <dt>{etiqueta}:</dt>
        <dd className="break-all">{valor}</dd>
      </div>
    );
  }
  return (
    <div className="flex justify-between gap-3">
      <dt>{etiqueta}</dt>
      <dd className="text-right">{valor}</dd>
    </div>
  );
}
