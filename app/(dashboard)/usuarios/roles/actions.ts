"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { exigirPermiso } from "@/lib/acceso";
import { campoDuplicado, leerFormulario, type EstadoFormulario } from "@/lib/formulario";
import {
  dependenciasFaltantes,
  esPermiso,
  etiquetaPermiso,
  PERMISOS,
  type Permiso,
} from "@/lib/permisos";
import { prisma } from "@/lib/prisma";
import { motivoRolNoEditable, puedeOtorgar } from "@/lib/usuarios/gestion";

const NOMBRE_MAX = 60;
const DESCRIPCION_MAX = 200;

/** Cuántos nombres se listan en un mensaje antes de resumir con "y N más". */
const NOMBRES_EN_MENSAJE = 5;

function listar(nombres: readonly string[]): string {
  const visibles = nombres.slice(0, NOMBRES_EN_MENSAJE).join(", ");
  const resto = nombres.length - NOMBRES_EN_MENSAJE;
  return resto > 0 ? `${visibles} y ${resto} más` : visibles;
}

/**
 * Alta (`id` null) o edición de un rol. Se usa enlazada con `.bind`.
 *
 * Reglas (Especificacion_Usuarios_Roles.md, 3 y 4): solo claves del catálogo,
 * con sus dependencias; el Administrador no se edita; quien no es
 * Administrador no da permisos que no tiene ni edita su propio rol; y no se
 * le quita "Todas las sucursales" a un rol con usuarios sin sucursal.
 *
 * Cada cambio sube `version`: las sesiones abiertas con el rol se refrescan.
 */
export async function guardarRol(
  id: number | null,
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const gestor = await exigirPermiso("usuarios.gestionar");

  const f = leerFormulario(datos);
  const nombre = f.texto("nombre", { max: NOMBRE_MAX });
  const descripcion = f.textoOpcional("descripcion", { max: DESCRIPCION_MAX });

  const claves = datos.getAll("permisos").filter((v): v is string => typeof v === "string");
  const desconocidas = claves.filter((clave) => !esPermiso(clave));
  if (desconocidas.length > 0) {
    return f.estado("El formulario trae permisos que no existen. Recargá la página.");
  }
  const elegidos = new Set(claves as Permiso[]);
  const permisos = PERMISOS.filter((permiso) => elegidos.has(permiso));

  const faltantes = dependenciasFaltantes(permisos);
  if (faltantes.length > 0) {
    const { permiso, falta } = faltantes[0]!;
    return f.estado(`"${etiquetaPermiso(permiso)}" exige "${etiquetaPermiso(falta)}".`);
  }

  if (!f.valido) return f.estado();

  const actual =
    id === null
      ? null
      : await prisma.rol.findUnique({
          where: { id },
          select: { id: true, esSistema: true, permisos: true },
        });
  if (id !== null && !actual) return f.estado("El rol ya no existe. Recargá la página.");

  if (actual) {
    const motivo = motivoRolNoEditable(gestor, actual);
    if (motivo) return f.estado(motivo);
  }
  if (!puedeOtorgar(gestor, permisos)) {
    return f.estado("No podés dar permisos que vos no tenés.");
  }

  const mismoNombre = await prisma.rol.findFirst({
    where: {
      nombre: { equals: nombre, mode: "insensitive" },
      ...(id === null ? {} : { NOT: { id } }),
    },
    select: { id: true },
  });
  if (mismoNombre) {
    f.fallar("nombre", "Ya hay un rol con ese nombre.");
    return f.estado();
  }

  // Sin "Todas las sucursales", cada usuario necesita una (sección 4.4).
  if (actual && !elegidos.has("alcance.todas_sucursales")) {
    const sinSucursal = await prisma.usuario.findMany({
      where: { rolId: actual.id, sucursalId: null },
      select: { nombre: true },
      orderBy: { nombre: "asc" },
    });
    if (sinSucursal.length > 0) {
      return f.estado(
        `Sin "Todas las sucursales", cada usuario del rol necesita una sucursal. Asignásela primero a: ${listar(sinSucursal.map((u) => u.nombre))}.`,
      );
    }
  }

  try {
    if (actual) {
      await prisma.rol.update({
        where: { id: actual.id },
        data: { nombre, descripcion, permisos, version: { increment: 1 } },
      });
    } else {
      await prisma.rol.create({ data: { nombre, descripcion, permisos } });
    }
  } catch (error) {
    if (campoDuplicado(error, ["nombre"])) {
      f.fallar("nombre", "Ya hay un rol con ese nombre.");
      return f.estado();
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return f.estado("El rol ya no existe. Recargá la página.");
    }
    throw error;
  }

  revalidatePath("/usuarios", "layout");
  redirect(`/usuarios/roles?guardado=${encodeURIComponent(nombre)}`);
}

/**
 * Borra un rol sin usuarios. Los desactivados también cuentan: necesitan un
 * rol válido para poder reactivarlos (sección 4.3).
 */
export async function eliminarRol(id: number): Promise<{ error: string | null }> {
  const gestor = await exigirPermiso("usuarios.gestionar");

  const rol = await prisma.rol.findUnique({
    where: { id },
    select: { id: true, esSistema: true, permisos: true, _count: { select: { usuarios: true } } },
  });
  if (!rol) return { error: "El rol ya no existe. Recargá la página." };
  if (rol.esSistema) return { error: "El rol Administrador no se borra." };

  const motivo = motivoRolNoEditable(gestor, rol);
  if (motivo) return { error: motivo };

  const enUso = rol._count.usuarios;
  if (enUso > 0) {
    return {
      error:
        enUso === 1
          ? "Lo tiene 1 usuario (activo o no). Pasalo a otro rol antes de borrarlo."
          : `Lo tienen ${enUso} usuarios (activos o no). Pasalos a otro rol antes de borrarlo.`,
    };
  }

  try {
    await prisma.rol.delete({ where: { id: rol.id } });
  } catch (error) {
    // Alguien le asignó el rol a un usuario entre la cuenta y el borrado.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { error: "Alguien acaba de asignar este rol. Recargá la página." };
    }
    throw error;
  }

  revalidatePath("/usuarios", "layout");
  redirect("/usuarios/roles?borrado=1");
}
