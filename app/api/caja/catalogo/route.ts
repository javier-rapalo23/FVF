import { requerirUsuarioActivo, tiene } from "@/lib/acceso";
import { obtenerCatalogo } from "@/lib/ventas/catalogo";
import { errorSinSesion, responder, responderError } from "@/lib/ventas/http";
import { resolverSucursal } from "@/lib/ventas/sucursal";
import { ErrorVenta } from "@/lib/ventas/tipos";

export const dynamic = "force-dynamic";

/** Catálogo completo para la caja: productos, stock de la sucursal y clientes con saldo. */
export async function GET(request: Request) {
  try {
    const usuario = await requerirUsuarioActivo();
    if (!usuario) throw errorSinSesion();
    if (!tiene(usuario, "caja.vender")) {
      throw new ErrorVenta("SIN_PERMISO", 403, "Tu usuario no tiene permiso para cobrar en caja.");
    }

    // `sucursalId` solo lo considera quien ve todas las sucursales y no tiene una asignada.
    const parametro = new URL(request.url).searchParams.get("sucursalId");
    const solicitada = parametro && /^\d+$/.test(parametro) ? Number(parametro) : null;

    const sucursal = await resolverSucursal(
      usuario,
      tiene(usuario, "alcance.todas_sucursales") ? solicitada : null,
    );

    return responder(await obtenerCatalogo(sucursal));
  } catch (error) {
    return responderError(error);
  }
}
