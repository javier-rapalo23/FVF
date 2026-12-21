import type { ClasificacionFiscal } from "@prisma/client";

import { leerConfiguracionFiscal } from "@/lib/fiscal/configuracion";
import { prisma } from "@/lib/prisma";

/**
 * ISV por omisión si la facturación fiscal está encendida, o `null`: con la
 * facturación apagada el formulario no muestra el campo de ISV.
 */
async function isvPorOmision(): Promise<ClasificacionFiscal | null> {
  const configuracion = await leerConfiguracionFiscal();
  return configuracion.facturacionActiva ? configuracion.clasificacionPorOmision : null;
}

/**
 * Categorías, proveedores e ISV por omisión para el formulario de producto.
 *
 * Solo se ofrecen proveedores activos, salvo el que el producto ya tiene
 * asignado: si se lo omitiera, guardar el producto le borraría el proveedor.
 */
export function opcionesProducto(proveedorActualId: number | null = null) {
  return Promise.all([
    prisma.categoria.findMany({
      select: { id: true, nombre: true },
      orderBy: { nombre: "asc" },
    }),
    prisma.proveedor.findMany({
      where: {
        OR: [{ activo: true }, ...(proveedorActualId ? [{ id: proveedorActualId }] : [])],
      },
      select: { id: true, nombre: true },
      orderBy: { nombre: "asc" },
    }),
    isvPorOmision(),
  ]);
}
