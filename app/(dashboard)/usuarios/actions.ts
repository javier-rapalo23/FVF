"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { exigirPermiso } from "@/lib/acceso";
import {
  campoDuplicado,
  esRelacionInvalida,
  leerFormulario,
  type EstadoFormulario,
} from "@/lib/formulario";
import { prisma } from "@/lib/prisma";
import { exigeSucursal, motivoNoAsignable, motivoUsuarioNoEditable } from "@/lib/usuarios/gestion";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** bcrypt ignora todo lo que pase de 72 bytes: se corta antes para que no sorprenda. */
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

/** Mismo costo que el seed. */
const COSTO_HASH = 10;

const SELECT_ROL = { id: true, nombre: true, esSistema: true, permisos: true } as const;

/**
 * Alta (`id` null) o edición de un usuario. Se usa enlazada con `.bind`.
 *
 * Además de validar los datos, aplica los límites de la sección 4 de la
 * especificación: quien no es Administrador no asigna roles con permisos que
 * no tiene ni edita a quien los tiene; nadie se cambia el rol ni se desactiva;
 * y siempre queda al menos un Administrador activo.
 */
export async function guardarUsuario(
  id: number | null,
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const gestor = await exigirPermiso("usuarios.gestionar");

  const f = leerFormulario(datos);
  const nombre = f.texto("nombre");
  const email = f.texto("email").toLowerCase();
  const rolId = f.id("rolId", "Elegí un rol.");
  const sucursalId = f.idOpcional("sucursalId");
  const activo = id === null ? true : f.booleano("activo");

  // La contraseña se lee tal cual: espacios incluidos, sin normalizar.
  const crudo = datos.get("password");
  const password = typeof crudo === "string" ? crudo : "";

  if (email && !EMAIL.test(email)) f.fallar("email", "Email inválido.");

  if (id === null && !password) {
    f.fallar("password", "Campo obligatorio.");
  } else if (password && password.length < PASSWORD_MIN) {
    f.fallar("password", `Mínimo ${PASSWORD_MIN} caracteres.`);
  } else if (new TextEncoder().encode(password).length > PASSWORD_MAX) {
    f.fallar("password", "Contraseña demasiado larga.");
  }

  const [rol, actual] = await Promise.all([
    f.valido ? prisma.rol.findUnique({ where: { id: rolId }, select: SELECT_ROL }) : null,
    id === null
      ? null
      : prisma.usuario.findUnique({
          where: { id },
          select: { id: true, rolId: true, activo: true, rol: { select: SELECT_ROL } },
        }),
  ]);

  if (id !== null && !actual) return f.estado("El usuario ya no existe. Recargá la página.");
  if (f.valido && !rol) f.fallar("rolId", "El rol ya no existe. Recargá la página.");
  if (!f.valido || !rol) return f.estado();

  // Quién puede tocar a quién (sección 4.2).
  if (actual) {
    const motivo = motivoUsuarioNoEditable(gestor, actual);
    if (motivo) return f.estado(motivo);
  }
  const noAsignable = actual?.rolId === rol.id ? null : motivoNoAsignable(gestor, rol);
  if (noAsignable) {
    f.fallar("rolId", noAsignable);
    return f.estado();
  }

  // Sin alcance a todas las sucursales, el usuario opera sobre la suya (4.4).
  if (exigeSucursal(rol) && sucursalId === null) {
    f.fallar("sucursalId", "Este rol no ve todas las sucursales: el usuario necesita una.");
    return f.estado();
  }

  // Salvaguardas para no dejar el sistema sin nadie que lo administre (4.1).
  if (actual) {
    const cambiaRol = actual.rolId !== rol.id;

    if (actual.id === gestor.id && (cambiaRol || !activo)) {
      return f.estado("No podés cambiar tu propio rol ni desactivar tu usuario.");
    }

    const dejaDeSerAdministrador = actual.rol.esSistema && (!rol.esSistema || !activo);
    if (dejaDeSerAdministrador && actual.activo) {
      const otros = await prisma.usuario.count({
        where: { activo: true, rol: { esSistema: true }, NOT: { id: actual.id } },
      });
      if (otros === 0) {
        return f.estado("Tiene que quedar al menos un usuario activo con el rol Administrador.");
      }
    }
  }

  const mismoEmail = await prisma.usuario.findFirst({
    where: { email, ...(id === null ? {} : { NOT: { id } }) },
    select: { nombre: true },
  });
  if (mismoEmail) {
    f.fallar("email", `Ya lo usa ${mismoEmail.nombre}.`);
    return f.estado();
  }

  const usuario = {
    nombre,
    email,
    rolId: rol.id,
    sucursalId,
    activo,
    ...(password ? { passwordHash: await bcrypt.hash(password, COSTO_HASH) } : {}),
  };

  try {
    if (id === null) {
      await prisma.usuario.create({
        data: { ...usuario, passwordHash: usuario.passwordHash ?? "" },
      });
    } else {
      await prisma.usuario.update({ where: { id }, data: usuario });
    }
  } catch (error) {
    if (campoDuplicado(error, ["email"])) {
      f.fallar("email", "Otro usuario ya usa este email.");
      return f.estado();
    }
    if (esRelacionInvalida(error)) {
      return f.estado("La sucursal, el rol o el usuario ya no existen. Recargá la página.");
    }
    throw error;
  }

  revalidatePath("/usuarios", "layout");
  redirect(`/usuarios?guardado=${encodeURIComponent(nombre)}`);
}
