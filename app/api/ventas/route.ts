import { requerirUsuarioActivo } from "@/lib/acceso";
import { estadoFiscalTrasCobro } from "@/lib/fiscal/emitir";
import { errorSinSesion, leerJson, responder, responderError } from "@/lib/ventas/http";
import { registrarVenta, validarPayloadVenta } from "@/lib/ventas/registrar";

/**
 * Registra una venta. Idempotente por `claveIdempotencia`.
 *
 * Con la facturación fiscal encendida, una venta online sale además con su
 * estado fiscal (emitida en modo automático, o lista para emitir a pedido).
 * La factura se emite en una transacción aparte: si falla, la venta ya quedó
 * registrada y queda pendiente de emitir. Las ventas offline no se facturan
 * al sincronizar: el cliente ya se llevó el comprobante interno.
 */
export async function POST(request: Request) {
  try {
    const usuario = await requerirUsuarioActivo();
    if (!usuario) throw errorSinSesion();

    const payload = validarPayloadVenta(await leerJson(request));
    const { http, cuerpo } = await registrarVenta(usuario, payload);

    if (!payload.origenOffline) {
      const fiscal = await estadoFiscalTrasCobro(usuario, cuerpo.ventaId);
      if (fiscal) cuerpo.fiscal = fiscal;
    }

    return responder(cuerpo, http);
  } catch (error) {
    return responderError(error);
  }
}
