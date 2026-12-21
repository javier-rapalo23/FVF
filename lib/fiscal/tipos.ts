import type { ClasificacionFiscal, ModoCai, UnidadVenta } from "@prisma/client";

import { CLASIFICACIONES, FORMATO_VERSION, esTipoDocumento, type TipoDocumento } from "./catalogos";
import type { Desglose } from "./calculos";

/*
 * Contrato del documento fiscal. Lo comparten el servidor (que arma y guarda
 * el snapshot) y la pantalla (que lo imprime), así que no importa nada de
 * servidor.
 */

export type EmpresaFactura = {
  razonSocial: string;
  nombreComercial: string | null;
  rtn: string;
  direccion: string;
  telefono: string | null;
  correo: string | null;
};

export type ClienteFactura = {
  /** "Consumidor final" si la venta no tiene cliente ni se indicó uno. */
  nombre: string;
  rtn: string | null;
  direccion: string | null;
  telefono: string | null;
  constanciaExonerado: string | null;
  registroSag: string | null;
};

export type LineaFactura = {
  descripcion: string;
  unidadVenta: UnidadVenta;
  cantidad: string;
  precioUnitario: string;
  subtotal: string;
  clasificacion: ClasificacionFiscal;
};

/**
 * Todo lo que se imprime, congelado al emitir (FIS-SNP-01). La reimpresión
 * lee solo esto; lo único vivo es el estado y la anulación (FIS-SNP-02).
 */
export type SnapshotFactura = {
  formatoVersion: number;
  tipoDocumento: TipoDocumento;
  numero: string;
  /** El CAI vigente al emitir, nunca el de hoy (FIS-IMP-03). */
  cai: {
    codigo: string;
    /** Número fiscal completo del primero y el último del rango. */
    rangoDesde: string;
    rangoHasta: string;
    /** `YYYY-MM-DD`. */
    fechaLimite: string;
    modo: ModoCai;
  };
  /** `YYYY-MM-DD`, fecha de negocio. */
  fechaEmision: string;
  emitidoEn: string;
  fechaOperacion: string;
  empresa: EmpresaFactura;
  cliente: ClienteFactura;
  ordenCompraExenta: string | null;
  lineas: LineaFactura[];
  desglose: Desglose<string>;
  formaPago: string;
  sucursal: string;
  cajero: string;
  emitidoPor: string;
  /** Correlativo interno de la venta, rotulado aparte (FIS-NUM-11). */
  controlInterno: string;
};

/** Lo que la pantalla necesita para imprimir una factura. */
export type DatosFactura = {
  snapshot: SnapshotFactura;
  anulado: boolean;
  anulacionMotivo: string | null;
};

// --------------------------------------------------------- Lectura defensiva

function texto(valor: unknown, defecto = ""): string {
  return typeof valor === "string" ? valor : defecto;
}

function textoONulo(valor: unknown): string | null {
  return typeof valor === "string" && valor !== "" ? valor : null;
}

const UNIDADES: readonly UnidadVenta[] = ["PESO", "UNIDAD", "PAQUETE"];

function deLista<T extends string>(valor: unknown, lista: readonly T[], defecto: T): T {
  return lista.includes(valor as T) ? (valor as T) : defecto;
}

function objeto(valor: unknown): Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};
}

/**
 * Lee un snapshot guardado. Un campo ausente (snapshot de una versión vieja)
 * queda vacío en vez de romper la impresión (FIS-SNP-04).
 */
export function leerSnapshot(crudo: unknown): SnapshotFactura {
  const s = objeto(crudo);
  const cai = objeto(s.cai);
  const empresa = objeto(s.empresa);
  const cliente = objeto(s.cliente);
  const desglose = objeto(s.desglose);
  const monto = (clave: string) => texto(desglose[clave], "0.00");

  return {
    formatoVersion: typeof s.formatoVersion === "number" ? s.formatoVersion : FORMATO_VERSION,
    tipoDocumento: esTipoDocumento(texto(s.tipoDocumento)) ? (s.tipoDocumento as TipoDocumento) : "factura",
    numero: texto(s.numero),
    cai: {
      codigo: texto(cai.codigo),
      rangoDesde: texto(cai.rangoDesde),
      rangoHasta: texto(cai.rangoHasta),
      fechaLimite: texto(cai.fechaLimite),
      modo: cai.modo === "TALONARIO" ? "TALONARIO" : "SISTEMA",
    },
    fechaEmision: texto(s.fechaEmision),
    emitidoEn: texto(s.emitidoEn),
    fechaOperacion: texto(s.fechaOperacion),
    empresa: {
      razonSocial: texto(empresa.razonSocial),
      nombreComercial: textoONulo(empresa.nombreComercial),
      rtn: texto(empresa.rtn),
      direccion: texto(empresa.direccion),
      telefono: textoONulo(empresa.telefono),
      correo: textoONulo(empresa.correo),
    },
    cliente: {
      nombre: texto(cliente.nombre, "Consumidor final"),
      rtn: textoONulo(cliente.rtn),
      direccion: textoONulo(cliente.direccion),
      telefono: textoONulo(cliente.telefono),
      constanciaExonerado: textoONulo(cliente.constanciaExonerado),
      registroSag: textoONulo(cliente.registroSag),
    },
    ordenCompraExenta: textoONulo(s.ordenCompraExenta),
    lineas: Array.isArray(s.lineas)
      ? s.lineas.map((crudaLinea) => {
          const l = objeto(crudaLinea);
          return {
            descripcion: texto(l.descripcion),
            unidadVenta: deLista(l.unidadVenta, UNIDADES, "UNIDAD"),
            cantidad: texto(l.cantidad, "0"),
            precioUnitario: texto(l.precioUnitario, "0.00"),
            subtotal: texto(l.subtotal, "0.00"),
            clasificacion: deLista<ClasificacionFiscal>(l.clasificacion, CLASIFICACIONES, "EXENTO"),
          };
        })
      : [],
    desglose: {
      exento: monto("exento"),
      exonerado: monto("exonerado"),
      gravado15: monto("gravado15"),
      isv15: monto("isv15"),
      gravado18: monto("gravado18"),
      isv18: monto("isv18"),
      total: monto("total"),
    },
    formaPago: texto(s.formaPago),
    sucursal: texto(s.sucursal),
    cajero: texto(s.cajero),
    emitidoPor: texto(s.emitidoPor),
    controlInterno: texto(s.controlInterno),
  };
}

// ------------------------------------------------- Estado fiscal de la venta

/** Situación fiscal de una venta, tal como la recibe la caja. */
export type EstadoFiscalVenta =
  | { estado: "EMITIDA"; documentoId: number; numero: string }
  /** Emisión automática que no se pudo hacer: la venta queda pendiente. */
  | { estado: "PENDIENTE"; motivo: string; puedeEmitir: boolean }
  /** Modo a pedido: se emite solo si el cliente la pide. */
  | { estado: "SIN_EMITIR"; puedeEmitir: boolean };

/** Vista previa de la emisión (FIS-PRV-*): no bloquea ni consume números. */
export type VistaPreviaEmision = {
  /** `null` si se puede emitir. */
  motivo: string | null;
  /** Rotulado como "próximo": si otra caja emite antes, sale el siguiente (FIS-PRV-02). */
  proximoNumero: string | null;
  modo: ModoCai | null;
  rango: { desde: number; hasta: number } | null;
  /** La venta tiene cliente: el adquiriente es ese y no se escribe a mano. */
  cliente: { nombre: string; rtn: string | null } | null;
  desglose: Desglose<string>;
};
