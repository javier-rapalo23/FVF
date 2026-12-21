import type { Canal, MetodoPago, TipoCliente, UnidadVenta } from "@prisma/client";

import type { EstadoFiscalVenta } from "@/lib/fiscal/tipos";

/*
 * Contrato de la API de caja. Lo comparten los Route Handlers y la pantalla de
 * caja, así que este módulo no puede importar nada de servidor. Los decimales
 * (montos, cantidades, stock) viajan siempre como strings.
 */

// --------------------------------------------------------------- Catálogo

export type ProductoCatalogo = {
  id: number;
  idInterno: number;
  codigoBarras: string | null;
  nombre: string;
  categoria: { id: number; nombre: string };
  unidadVenta: UnidadVenta;
  precioMinorista: string;
  precioMayorista: string;
  /** ISO, guardada a medianoche UTC. */
  fechaVencimiento: string | null;
  stock: string;
};

export type ClienteCatalogo = {
  id: number;
  nombre: string;
  tipo: TipoCliente;
  fiadoHabilitado: boolean;
  /** `null` = sin tope. */
  limiteCredito: string | null;
  saldo: string;
};

export type Catalogo = {
  sucursal: { id: number; nombre: string };
  generadoEn: string;
  productos: ProductoCatalogo[];
  clientes: ClienteCatalogo[];
};

// ----------------------------------------------------------------- Ventas

export type ItemVenta = {
  productoId: number;
  cantidad: string;
  /** Solo en ventas offline: el precio que el cliente pagó. */
  precioUnitario?: string;
};

export type PayloadVenta = {
  claveIdempotencia: string;
  canal: Canal;
  clienteId: number | null;
  metodoPago: MetodoPago;
  sucursalId: number | null;
  notas: string | null;
  confirmarExcesoCredito: boolean;
  items: ItemVenta[];
  /*
   * Venta cobrada sin conexión que llega al sincronizar. Siempre se registra
   * (el producto ya salió del local); lo que no cumpla las reglas vigentes se
   * marca para revisión en lugar de rechazarse.
   */
  origenOffline?: boolean;
  /** ISO, hora del dispositivo al cobrar. */
  fechaCliente?: string;
  /** Quién vendió, aunque sincronice otro usuario. */
  usuarioIdOrigen?: number;
};

export type AdvertenciaVenta = {
  tipo: "STOCK_NEGATIVO";
  productoId: number;
  stockResultante: string;
};

export type RespuestaVenta = {
  ventaId: number;
  total: string;
  yaRegistrada: boolean;
  advertencias: AdvertenciaVenta[];
  /** Venta offline registrada con observaciones (ver `Venta.observacionSync`). */
  requiereRevision: boolean;
  /** Solo con la facturación fiscal encendida y en ventas online. */
  fiscal?: EstadoFiscalVenta;
};

export type PayloadAnulacion = {
  motivo: string;
  reingresaStock: boolean;
  /**
   * Dónde quedó la copia física de la factura (FIS-ANU-02). Obligatorio solo
   * si la venta tiene factura emitida.
   */
  copiaFisica?: { resguardada: boolean; ubicacion: string | null };
};

// ---------------------------------------------------------------- Errores

export type CodigoError =
  | "SIN_SESION"
  | "SIN_PERMISO"
  | "PAYLOAD_INVALIDO"
  | "CANTIDAD_INVALIDA"
  | "SUCURSAL_REQUERIDA"
  | "PRODUCTO_NO_DISPONIBLE"
  | "CLIENTE_REQUERIDO"
  | "CLIENTE_INACTIVO"
  | "FIADO_NO_HABILITADO"
  | "LIMITE_CREDITO_EXCEDIDO"
  | "VENTA_NO_ENCONTRADA"
  | "VENTA_YA_ANULADA"
  | "MOTIVO_INVALIDO"
  // Fiscales
  | "FISCAL_DESACTIVADA"
  | "SIN_CAI"
  | "CAI_NO_EMITE"
  | "FACTURA_YA_EMITIDA"
  | "NUMERO_INVALIDO"
  | "NUMERO_USADO"
  | "VENTA_ANULADA"
  | "FUERA_DE_PLAZO"
  | "ERROR_INTERNO";

/** Forma de toda respuesta de error: `{ error, mensaje, ...datos }`. */
export type RespuestaError = {
  error: CodigoError;
  mensaje: string;
  [dato: string]: unknown;
};

/** Datos extra de `LIMITE_CREDITO_EXCEDIDO`. */
export type DatosExcesoCredito = {
  saldo: string;
  limite: string;
  total: string;
  exceso: string;
  /** Solo un administrador puede reenviar con `confirmarExcesoCredito`. */
  puedeConfirmar: boolean;
};

/** Error de negocio: los servicios lo lanzan y el Route Handler lo traduce a JSON. */
export class ErrorVenta extends Error {
  constructor(
    readonly codigo: CodigoError,
    readonly http: number,
    mensaje: string,
    readonly datos: Record<string, unknown> = {},
  ) {
    super(mensaje);
    this.name = "ErrorVenta";
  }
}
