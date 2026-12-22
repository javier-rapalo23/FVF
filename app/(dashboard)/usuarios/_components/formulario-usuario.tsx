"use client";

import { useState } from "react";

import { Campo, CampoSelect, GrupoCampo } from "@/components/ui/campo";
import {
  AlertaFormulario,
  PieFormulario,
  SeccionFormulario,
  useFormulario,
} from "@/components/ui/formulario";
import { Segmentado } from "@/components/ui/segmentado";
import { FORMULARIO_INICIAL, type EstadoFormulario } from "@/lib/formulario";
import { exigeSucursal, resumenDePermisos } from "@/lib/usuarios/gestion";

export type UsuarioFormulario = {
  nombre: string;
  email: string;
  rolId: number | null;
  sucursalId: number | null;
  activo: boolean;
};

export type RolOpcion = {
  id: number;
  nombre: string;
  descripcion: string | null;
  esSistema: boolean;
  permisos: readonly string[];
  /** Por qué quien edita no puede asignarlo (sección 4.2), o `null`. */
  noAsignable: string | null;
};

export function FormularioUsuario({
  accion,
  inicial,
  sucursales,
  roles,
  esNuevo,
  esPropio,
}: {
  accion: (estado: EstadoFormulario, datos: FormData) => Promise<EstadoFormulario>;
  inicial: UsuarioFormulario;
  sucursales: readonly { id: number; nombre: string }[];
  roles: readonly RolOpcion[];
  esNuevo: boolean;
  /** Editando el propio usuario: no se cambia el rol ni se desactiva. */
  esPropio: boolean;
}) {
  const [estado, alEnviar, pendiente] = useFormulario(accion, FORMULARIO_INICIAL);
  const [rolId, setRolId] = useState(inicial.rolId === null ? "" : String(inicial.rolId));
  const [activo, setActivo] = useState(inicial.activo ? "si" : "no");
  const { errores } = estado;

  const rol = roles.find((r) => String(r.id) === rolId) ?? null;
  const resumen = rol ? resumenDePermisos(rol) : [];

  return (
    <form onSubmit={alEnviar} noValidate className="max-w-4xl">
      <div className="overflow-hidden rounded-xl border border-borde bg-superficie">
        {estado.error ? (
          <div className="px-5 pt-5">
            <AlertaFormulario mensaje={estado.error} />
          </div>
        ) : null}

        <SeccionFormulario titulo="Cuenta" descripcion="Con el email y la contraseña se inicia sesión.">
          <div className="sm:col-span-2">
            <Campo
              id="nombre"
              name="nombre"
              etiqueta="Nombre"
              defaultValue={inicial.nombre}
              maxLength={120}
              required
              autoFocus={esNuevo}
              error={errores.nombre}
            />
          </div>
          <Campo
            id="email"
            name="email"
            etiqueta="Email"
            type="email"
            defaultValue={inicial.email}
            placeholder="nombre@ferrera.com"
            autoComplete="off"
            maxLength={120}
            required
            error={errores.email}
          />
          <Campo
            id="password"
            name="password"
            etiqueta={esNuevo ? "Contraseña" : "Nueva contraseña"}
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={72}
            required={esNuevo}
            placeholder={esNuevo ? undefined : "Sin cambios"}
            error={errores.password}
            ayuda={esNuevo ? "Mínimo 8 caracteres." : "Dejala vacía para mantener la actual."}
          />
        </SeccionFormulario>

        <SeccionFormulario
          titulo="Acceso"
          descripcion={
            esNuevo
              ? "El rol define qué puede hacer. Los roles se crean y editan en la pestaña Roles."
              : "Si le cambiás el rol o la sucursal, los permisos nuevos se le aplican en su próxima navegación. Si lo desactivás, su sesión se cierra."
          }
        >
          <div className="sm:col-span-2">
            {/* Un select deshabilitado no se envía: el propio rol viaja oculto. */}
            {esPropio ? <input type="hidden" name="rolId" value={rolId} /> : null}
            <CampoSelect
              id="rolId"
              name={esPropio ? undefined : "rolId"}
              etiqueta="Rol"
              value={rolId}
              onChange={(evento) => setRolId(evento.target.value)}
              disabled={esPropio}
              error={errores.rolId}
              ayuda={esPropio ? "No podés cambiar tu propio rol." : (rol?.descripcion ?? undefined)}
            >
              <option value="">Elegí un rol</option>
              {roles.map((opcion) => (
                <option
                  key={opcion.id}
                  value={opcion.id}
                  // El rol que ya tiene se puede conservar aunque no se pudiera asignar.
                  disabled={opcion.noAsignable !== null && opcion.id !== inicial.rolId}
                >
                  {opcion.noAsignable && opcion.id !== inicial.rolId
                    ? `${opcion.nombre} — ${opcion.noAsignable}`
                    : opcion.nombre}
                </option>
              ))}
            </CampoSelect>
          </div>

          {rol ? (
            <div className="rounded-lg border border-borde bg-superficie-suave px-4 py-3 sm:col-span-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-tinta-suave">
                Con este rol puede
              </p>
              {rol.esSistema ? (
                <p className="mt-1.5 text-[13px] text-tinta">
                  Todo: tiene todos los permisos, también los que se agreguen más adelante.
                </p>
              ) : resumen.length === 0 ? (
                <p className="mt-1.5 text-[13px] text-alerta-tinta">
                  Nada todavía: el rol no tiene permisos y el usuario no va a poder entrar a ningún
                  módulo.
                </p>
              ) : (
                <dl className="mt-1.5 grid gap-x-6 gap-y-1.5 text-[12px] sm:grid-cols-2">
                  {resumen.map((bloque) => (
                    <div key={bloque.titulo}>
                      <dt className="font-medium text-tinta">{bloque.titulo}</dt>
                      <dd className="text-tinta-media">{bloque.permisos.join(" · ")}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          ) : null}

          <CampoSelect
            id="sucursalId"
            name="sucursalId"
            etiqueta="Sucursal"
            defaultValue={inicial.sucursalId ?? ""}
            error={errores.sucursalId}
            ayuda={
              !rol
                ? undefined
                : exigeSucursal(rol)
                  ? "Obligatoria: el rol no ve todas las sucursales, así que opera sobre esta."
                  : "Opcional: el rol ve todas las sucursales. Si tiene una, la caja vende en esa."
            }
          >
            <option value="">Sin sucursal</option>
            {sucursales.map((sucursal) => (
              <option key={sucursal.id} value={sucursal.id}>
                {sucursal.nombre}
              </option>
            ))}
          </CampoSelect>

          {esNuevo ? null : (
            <GrupoCampo
              etiqueta="Estado"
              ayuda={
                esPropio
                  ? "No podés desactivar tu propio usuario."
                  : activo === "si"
                    ? "Puede iniciar sesión."
                    : "No puede iniciar sesión. Conserva su historial."
              }
            >
              <Segmentado
                contraste="fuerte"
                etiqueta="Estado del usuario"
                name="activo"
                valor={activo}
                onCambio={(valor) => {
                  if (!esPropio) setActivo(valor);
                }}
                opciones={[
                  { valor: "si", label: "Activo" },
                  { valor: "no", label: "Inactivo" },
                ]}
              />
            </GrupoCampo>
          )}
        </SeccionFormulario>

        <PieFormulario
          volverA="/usuarios"
          pendiente={pendiente}
          textoEnviar={esNuevo ? "Crear usuario" : "Guardar cambios"}
        />
      </div>
    </form>
  );
}
