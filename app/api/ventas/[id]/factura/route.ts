import { requerirUsuarioActivo } from "@/lib/acceso";
import {
  emitirFacturaDeVenta,
  numeroTalonarioUsado,
  validarPayloadEmision,
  vistaPreviaEmision,
} from "@/lib/fiscal/emitir";
import { errorSinSesion, leerJson, responder, responderError } from "@/lib/ventas/http";
import { ErrorVenta } from "@/lib/ventas/tipos";

type Contexto = { params: Promise<{ id: string }> };

async function leerVentaId({ params }: Contexto): Promise<number> {
  const { id } = await params;
  const ventaId = /^\d+$/.test(id) ? Number(id) : NaN;
  // Fuera del rango de un INT de Postgres, Prisma fallaría con un 500.
  if (!Number.isSafeInteger(ventaId) || ventaId <= 0 || ventaId > 2_147_483_647) {
    throw new ErrorVenta("VENTA_NO_ENCONTRADA", 404, "La venta no existe.");
  }
  return ventaId;
}

/**
 * Vista previa de la emisión: próximo número o motivo por el que no se puede.
 * Con `?numero=` (talonario) avisa si ese número ya se usó. No consume nada.
 */
export async function GET(request: Request, contexto: Contexto) {
  try {
    const usuario = await requerirUsuarioActivo();
    if (!usuario) throw errorSinSesion();

    const ventaId = await leerVentaId(contexto);
    const vista = await vistaPreviaEmision(usuario, ventaId);

    const numero = Number(new URL(request.url).searchParams.get("numero"));
    const numeroUsado =
      vista.modo === "TALONARIO" && Number.isInteger(numero) && numero > 0
        ? await numeroTalonarioUsado(numero)
        : null;

    return responder({ ...vista, numeroUsado });
  } catch (error) {
    return responderError(error);
  }
}

/** Emite la factura de la venta. Permiso `fiscal_emitir`. */
export async function POST(request: Request, contexto: Contexto) {
  try {
    const usuario = await requerirUsuarioActivo();
    if (!usuario) throw errorSinSesion();

    const ventaId = await leerVentaId(contexto);
    const opciones = validarPayloadEmision(await leerJson(request));
    return responder(await emitirFacturaDeVenta(usuario, ventaId, opciones), 201);
  } catch (error) {
    return responderError(error);
  }
}
