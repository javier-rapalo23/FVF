"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { Boton, clasesBoton } from "@/components/ui/boton";
import { Campo } from "@/components/ui/campo";
import { AlertaFormulario, SeccionFormulario, useFormulario } from "@/components/ui/formulario";
import { Icono } from "@/components/ui/icono";
import { FORMULARIO_INICIAL, type EstadoFormulario } from "@/lib/formulario";
import {
  CATALOGO,
  conDependencias,
  etiquetaPermiso,
  EXIGE,
  sinDependientes,
  type Permiso,
} from "@/lib/permisos";

import { eliminarRol } from "../actions";

export type RolFormulario = {
  nombre: string;
  descripcion: string;
  permisos: readonly Permiso[];
};

function listar(permisos: readonly Permiso[]): string {
  return permisos.map((p) => `«${etiquetaPermiso(p)}»`).join(", ");
}

export function FormularioRol({
  accion,
  inicial,
  rolId,
  otorgables,
  usuarios,
  soloLectura,
}: {
  accion: (estado: EstadoFormulario, datos: FormData) => Promise<EstadoFormulario>;
  inicial: RolFormulario;
  /** `null` en el alta. Con id se ofrece borrar. */
  rolId: number | null;
  /** Permisos que quien edita puede dar (sección 4.2): los demás se ven deshabilitados. */
  otorgables: readonly Permiso[];
  /** Usuarios activos con este rol. */
  usuarios: number;
  /** Motivo por el que no se puede editar; el rol se muestra en modo lectura. */
  soloLectura: string | null;
}) {
  const [estado, alEnviar, pendiente] = useFormulario(accion, FORMULARIO_INICIAL);
  const [marcados, setMarcados] = useState<ReadonlySet<Permiso>>(() => new Set(inicial.permisos));
  const [aviso, setAviso] = useState<string | null>(null);
  const [eliminando, startEliminar] = useTransition();
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null);
  const { errores } = estado;

  const puedeDar = new Set(otorgables);
  const editable = soloLectura === null;

  function aplicar(siguiente: readonly Permiso[], cambiado: Permiso, marcar: boolean) {
    const nuevos = new Set(siguiente);
    const arrastrados = marcar
      ? siguiente.filter((p) => p !== cambiado && !marcados.has(p))
      : [...marcados].filter((p) => p !== cambiado && !nuevos.has(p));
    setMarcados(nuevos);
    setAviso(
      arrastrados.length === 0
        ? null
        : marcar
          ? `También se marcó ${listar(arrastrados)}: lo exige «${etiquetaPermiso(cambiado)}».`
          : `También se desmarcó ${listar(arrastrados)}: depende de «${etiquetaPermiso(cambiado)}».`,
    );
  }

  function alternar(permiso: Permiso, marcar: boolean) {
    aplicar(
      marcar ? conDependencias([...marcados, permiso]) : sinDependientes(marcados, permiso),
      permiso,
      marcar,
    );
  }

  function alternarBloque(claves: readonly Permiso[], marcar: boolean) {
    const disponibles = claves.filter((p) => puedeDar.has(p));
    let siguiente: Permiso[] = [...marcados];
    if (marcar) {
      siguiente = conDependencias([...siguiente, ...disponibles]);
    } else {
      for (const permiso of disponibles) siguiente = sinDependientes(siguiente, permiso);
    }
    setMarcados(new Set(siguiente));
    setAviso(null);
  }

  function eliminar() {
    if (rolId === null) return;
    if (!window.confirm(`¿Borrar el rol «${inicial.nombre}»? No se puede deshacer.`)) return;
    startEliminar(async () => {
      const resultado = await eliminarRol(rolId);
      setErrorEliminar(resultado.error);
    });
  }

  return (
    <form onSubmit={alEnviar} noValidate className="max-w-5xl">
      <div className="overflow-hidden rounded-xl border border-borde bg-superficie">
        {soloLectura || estado.error || errorEliminar ? (
          <div className="space-y-2 px-5 pt-5">
            {soloLectura ? (
              <p className="flex items-start gap-2 rounded-md bg-info-fondo px-3 py-2.5 text-[13px] leading-snug text-info-tinta">
                <Icono nombre="alerta" tamano={15} />
                {soloLectura}
              </p>
            ) : null}
            {estado.error ? <AlertaFormulario mensaje={estado.error} /> : null}
            {errorEliminar ? <AlertaFormulario mensaje={errorEliminar} /> : null}
          </div>
        ) : null}

        <SeccionFormulario titulo="Rol" descripcion="Un nombre que diga qué hace quien lo tiene.">
          <Campo
            id="nombre"
            name="nombre"
            etiqueta="Nombre"
            defaultValue={inicial.nombre}
            placeholder="Encargado de sucursal"
            maxLength={60}
            required
            disabled={!editable}
            autoFocus={editable && rolId === null}
            error={errores.nombre}
          />
          <Campo
            id="descripcion"
            name="descripcion"
            etiqueta="Descripción (opcional)"
            defaultValue={inicial.descripcion}
            maxLength={200}
            disabled={!editable}
            error={errores.descripcion}
          />
        </SeccionFormulario>

        <SeccionFormulario
          titulo="Permisos"
          descripcion={
            usuarios > 0
              ? `${usuarios === 1 ? "1 usuario activo tiene" : `${usuarios} usuarios activos tienen`} este rol: los cambios se les aplican en su próxima navegación.`
              : "Marcá lo que puede hacer quien tenga este rol. Lo que no esté marcado no lo ve."
          }
        >
          <div className="space-y-3 sm:col-span-2">
            <p className="text-[12px] text-tinta-media" aria-live="polite">
              <span className="cifras font-medium text-tinta">{marcados.size}</span>{" "}
              {marcados.size === 1 ? "permiso marcado" : "permisos marcados"}
              {aviso ? <span className="text-tinta-suave"> · {aviso}</span> : null}
            </p>
            {editable && marcados.size === 0 ? (
              <p className="rounded-md bg-alerta-fondo px-3 py-2.5 text-[13px] text-alerta-tinta">
                Sin permisos, quien tenga este rol solo va a ver la pantalla “Sin acceso”.
              </p>
            ) : null}

            <div className="grid gap-3 lg:grid-cols-2">
              {CATALOGO.map((bloque) => {
                const claves = bloque.permisos.map((p) => p.clave as Permiso);
                const disponibles = claves.filter((p) => puedeDar.has(p));
                const enBloque = claves.filter((p) => marcados.has(p)).length;
                const todos =
                  disponibles.length > 0 && disponibles.every((p) => marcados.has(p));

                return (
                  <fieldset
                    key={bloque.id}
                    className="overflow-hidden rounded-lg border border-borde"
                  >
                    <legend className="sr-only">{bloque.titulo}</legend>
                    <div className="flex items-center justify-between gap-3 bg-superficie-suave px-4 py-2.5">
                      <p className="text-[13px] font-medium text-tinta">
                        {bloque.titulo}
                        <span className="cifras ml-2 text-[12px] font-normal text-tinta-suave">
                          {enBloque}/{claves.length}
                        </span>
                      </p>
                      {editable && disponibles.length > 1 ? (
                        <label className="flex items-center gap-1.5 text-[12px] text-tinta-media">
                          <input
                            type="checkbox"
                            checked={todos}
                            onChange={(evento) => alternarBloque(claves, evento.target.checked)}
                            className="h-3.5 w-3.5 accent-marca-600"
                          />
                          Todo
                        </label>
                      ) : null}
                    </div>

                    <ul>
                      {bloque.permisos.map((definicion) => {
                        const clave = definicion.clave as Permiso;
                        const deshabilitado = !editable || !puedeDar.has(clave);
                        const exige = EXIGE[clave];

                        return (
                          <li key={clave} className="border-t border-borde">
                            <label
                              className={[
                                "flex items-start gap-3 px-4 py-2.5",
                                deshabilitado ? "cursor-default" : "cursor-pointer hover:bg-superficie-suave",
                              ].join(" ")}
                              title={
                                editable && !puedeDar.has(clave)
                                  ? "No lo podés dar: tu rol no lo tiene."
                                  : undefined
                              }
                            >
                              <input
                                type="checkbox"
                                name="permisos"
                                value={clave}
                                checked={marcados.has(clave)}
                                disabled={deshabilitado}
                                onChange={(evento) => alternar(clave, evento.target.checked)}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-marca-600"
                              />
                              <span className={deshabilitado && editable ? "opacity-50" : ""}>
                                <span className="block text-[13px] text-tinta">
                                  {definicion.etiqueta}
                                </span>
                                <span className="block text-[12px] leading-relaxed text-tinta-media">
                                  {definicion.descripcion}
                                  {exige ? (
                                    <span className="text-tinta-suave">
                                      {" "}
                                      Exige {listar(exige)}.
                                    </span>
                                  ) : null}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </fieldset>
                );
              })}
            </div>
          </div>
        </SeccionFormulario>

        <div className="flex items-center justify-between gap-2 border-t border-borde bg-superficie-suave px-5 py-3.5">
          <div>
            {editable && rolId !== null ? (
              <Boton
                variante="peligro"
                onClick={eliminar}
                disabled={eliminando || pendiente}
                title={usuarios > 0 ? "Solo se borran roles sin usuarios" : undefined}
              >
                <Icono nombre="basura" tamano={15} />
                {eliminando ? "Borrando…" : "Borrar rol"}
              </Boton>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Link href="/usuarios/roles" className={clasesBoton("fantasma")}>
              {editable ? "Cancelar" : "Volver"}
            </Link>
            {editable ? (
              <Boton type="submit" variante="primario" disabled={pendiente || eliminando}>
                {pendiente ? "Guardando…" : rolId === null ? "Crear rol" : "Guardar cambios"}
              </Boton>
            ) : null}
          </div>
        </div>
      </div>
    </form>
  );
}
