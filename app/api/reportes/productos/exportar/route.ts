import { redirect } from "next/navigation";

import { requerirUsuarioActivo, tiene } from "@/lib/acceso";
import { textoCantidad, textoMonto } from "@/lib/calculos";
import { armarCsv } from "@/lib/csv";
import { sufijoUnidad } from "@/lib/formato";
import { prisma } from "@/lib/prisma";
import { leerPeriodo } from "@/lib/reportes/periodo";
import { ORDENES_PRODUCTO, ordenarProductos, ventasPorProducto } from "@/lib/reportes/productos";

export const dynamic = "force-dynamic";

const ENCABEZADO = [
  "Producto",
  "Categoría",
  "Unidad",
  "Cantidad",
  "Ventas",
  "Ventas sin costo",
  "Costo",
  "Margen",
  "Margen %",
] as const;

/**
 * Ventas y márgenes por producto en CSV, con los mismos filtros de la pantalla
 * (sección 5.2). El middleware no cubre /api: la sesión y el permiso se validan acá.
 */
export async function GET(request: Request) {
  const usuario = await requerirUsuarioActivo();
  if (!usuario) redirect("/api/sesion/cerrar");
  if (!tiene(usuario, "reportes.ver")) {
    return new Response("Tu usuario no tiene permiso para ver reportes.", { status: 403 });
  }

  const parametros = Object.fromEntries(
    [...new URL(request.url).searchParams.entries()].map(([clave, valor]) => [clave, valor.trim()]),
  );
  const [sucursales, categorias] = await Promise.all([
    prisma.sucursal.findMany({ select: { id: true } }),
    prisma.categoria.findMany({ select: { id: true } }),
  ]);
  const { periodo, error } = leerPeriodo(
    parametros,
    sucursales.map((s) => s.id),
  );
  if (error) return new Response(error, { status: 400 });

  const categoriaPedida = Number(parametros.categoria);
  const categoriaId = categorias.some((c) => c.id === categoriaPedida) ? categoriaPedida : undefined;
  const orden = ORDENES_PRODUCTO.find((o) => o.valor === parametros.orden)?.valor ?? "ventas";

  const filas = ordenarProductos(
    await ventasPorProducto(prisma, periodo.rango, periodo.sucursalId, categoriaId),
    orden,
  );

  const csv = armarCsv(
    ENCABEZADO,
    filas.map((f) => {
      const sinCosto = f.margenPorcentaje === null;
      return [
        f.nombre,
        f.categoria,
        sufijoUnidad(f.unidad),
        f.unidad === "PESO" ? textoCantidad(f.cantidad) : f.cantidad.toFixed(0),
        // Sin separador de miles y con punto decimal, como en la exportación de gastos.
        textoMonto(f.ventas),
        textoMonto(f.ventasSinCosto),
        sinCosto ? "" : textoMonto(f.costo),
        sinCosto ? "" : textoMonto(f.margen),
        f.margenPorcentaje ? f.margenPorcentaje.toFixed(1) : "",
      ];
    }),
  );

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ventas_por_producto_${periodo.desde}_a_${periodo.hasta}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
