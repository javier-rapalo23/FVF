import type { ClasificacionFiscal, MetodoPago } from "@prisma/client";

/*
 * Catálogos fiscales (estandar-fiscal.md §3). Cerrados y validados en la
 * entrada. No importan nada de servidor: los usa también la interfaz.
 */

// ------------------------------------------------------ Tipos de documento

export const TIPOS_DOCUMENTO = ["factura", "nota_credito", "nota_debito"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const ETIQUETA_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  factura: "Factura",
  nota_credito: "Nota de crédito",
  nota_debito: "Nota de débito",
};

/**
 * Tipos que hoy se pueden dar de alta y emitir. Las notas se habilitan en la
 * Etapa 2; mientras tanto no tiene sentido registrarles un CAI.
 */
export const TIPOS_HABILITADOS: readonly TipoDocumento[] = ["factura"];

export function esTipoDocumento(valor: string): valor is TipoDocumento {
  return (TIPOS_DOCUMENTO as readonly string[]).includes(valor);
}

/**
 * Tipo de documento de cada origen, por mapa explícito (FIS-CAT-02). Las
 * compras quedan fuera de alcance: el proveedor da su propia factura.
 */
export const TIPO_POR_ORIGEN = { venta: "factura" } as const satisfies Record<
  string,
  TipoDocumento
>;

// ---------------------------------------------------- Clasificaciones ISV

export const CLASIFICACIONES = [
  "EXENTO",
  "EXONERADO",
  "GRAVADO_15",
  "GRAVADO_18",
] as const satisfies readonly ClasificacionFiscal[];

export const ETIQUETA_CLASIFICACION: Record<ClasificacionFiscal, string> = {
  EXENTO: "Exento",
  EXONERADO: "Exonerado",
  GRAVADO_15: "Gravado 15 %",
  GRAVADO_18: "Gravado 18 %",
};

/** Tasa como texto, para operar con `Prisma.Decimal` sin pasar por `number`. */
export const TASA_CLASIFICACION: Record<ClasificacionFiscal, "0" | "0.15" | "0.18"> = {
  EXENTO: "0",
  EXONERADO: "0",
  GRAVADO_15: "0.15",
  GRAVADO_18: "0.18",
};

// ---------------------------------------------------------------- Varios

/** Forma de pago tal como se imprime en la factura. */
export const FORMA_PAGO: Record<MetodoPago, string> = {
  EFECTIVO: "Contado — efectivo",
  TRANSFERENCIA: "Contado — transferencia",
  TARJETA: "Contado — tarjeta",
  FIADO: "Crédito",
};

/** Moneda única (FIS-ISV-04). */
export const MONEDA = "HNL";

/** Versión del formato del snapshot (FIS-SNP-04). Subirla al cambiar su forma. */
export const FORMATO_VERSION = 1;
