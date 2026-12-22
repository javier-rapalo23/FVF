"use server";

import type { ClasificacionFiscal, UnidadVenta } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { exigirPermiso } from "@/lib/acceso";
import { CLASIFICACIONES } from "@/lib/fiscal/catalogos";
import {
  campoDuplicado,
  esRelacionInvalida,
  leerFormulario,
  type EstadoFormulario,
} from "@/lib/formulario";
import { prisma } from "@/lib/prisma";

const UNIDADES = ["PESO", "UNIDAD", "PAQUETE"] as const satisfies readonly UnidadVenta[];

/** Alta (`id` null) o edición de un producto. Se usa enlazada con `.bind`. */
export async function guardarProducto(
  id: number | null,
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const resultado = await persistirProducto(id, datos);
  if ("estado" in resultado) return resultado.estado;

  redirect(`/productos?guardado=${encodeURIComponent(resultado.nombre)}`);
}

/**
 * Alta desde el diálogo del listado: no redirige, devuelve el nombre en
 * `exito` para que el cliente cierre el diálogo y muestre el aviso.
 */
export async function crearProductoDesdeDialogo(
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const resultado = await persistirProducto(null, datos);
  if ("estado" in resultado) return resultado.estado;

  return { error: null, errores: {}, exito: resultado.nombre };
}

/** Valida y guarda. Devuelve el estado con errores, o el nombre guardado. */
async function persistirProducto(
  id: number | null,
  datos: FormData,
): Promise<{ estado: EstadoFormulario } | { nombre: string }> {
  await exigirPermiso("productos.editar");

  const f = leerFormulario(datos);
  const unidadVenta = f.opcion("unidadVenta", UNIDADES);
  const producto = {
    idInterno: f.entero("idInterno"),
    // Los lectores de código envían solo dígitos (EAN/UPC), pero hay códigos
    // internos de proveedor con letras: alcanza con exigir que no haya espacios.
    codigoBarras: f.textoOpcional("codigoBarras", {
      max: 64,
      patron: /^\S+$/,
      mensaje: "El código no puede tener espacios.",
    }),
    nombre: f.texto("nombre"),
    categoriaId: f.id("categoriaId", "Elegí una categoría."),
    proveedorId: f.idOpcional("proveedorId"),
    unidadVenta,
    precioMinorista: f.monto("precioMinorista"),
    precioMayorista: f.monto("precioMayorista"),
    fechaVencimiento: f.fechaOpcional("fechaVencimiento"),
    // Sigue la regla de cantidades de la unidad elegida (entera salvo por peso).
    stockMinimo: f.cantidadOpcional(
      "stockMinimo",
      UNIDADES.includes(unidadVenta) ? unidadVenta : undefined,
    ),
    observaciones: f.textoLargo("observaciones"),
    // Vacío = el ISV por omisión de la configuración fiscal.
    clasificacionFiscal: datos.get("clasificacionFiscal")
      ? f.opcion<ClasificacionFiscal>("clasificacionFiscal", CLASIFICACIONES)
      : null,
    // Un producto nuevo siempre nace activo; el interruptor solo existe al editar.
    activo: id === null ? true : f.booleano("activo"),
  };

  if (!f.valido) return { estado: f.estado() };

  const otro = id === null ? {} : { NOT: { id } };
  const [mismoIdInterno, mismoCodigo] = await Promise.all([
    prisma.producto.findFirst({
      where: { idInterno: producto.idInterno, ...otro },
      select: { nombre: true },
    }),
    producto.codigoBarras
      ? prisma.producto.findFirst({
          where: { codigoBarras: producto.codigoBarras, ...otro },
          select: { nombre: true },
        })
      : null,
  ]);

  if (mismoIdInterno) f.fallar("idInterno", `Ya lo usa «${mismoIdInterno.nombre}».`);
  if (mismoCodigo) f.fallar("codigoBarras", `Ya lo usa «${mismoCodigo.nombre}».`);
  if (!f.valido) return { estado: f.estado() };

  try {
    if (id === null) {
      await prisma.producto.create({ data: producto });
    } else {
      await prisma.producto.update({ where: { id }, data: producto });
    }
  } catch (error) {
    const duplicado = campoDuplicado(error, ["idInterno", "codigoBarras"]);
    if (duplicado) {
      f.fallar(duplicado, "Otro producto ya usa este valor.");
      return { estado: f.estado() };
    }
    if (esRelacionInvalida(error)) {
      return {
        estado: f.estado(
          "La categoría, el proveedor o el propio producto ya no existen. Recargá la página.",
        ),
      };
    }
    throw error;
  }

  revalidatePath("/productos");
  revalidatePath("/caja");
  revalidatePath("/inventario", "layout");
  return { nombre: producto.nombre };
}
