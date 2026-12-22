"use client";

import type { ModoCai } from "@prisma/client";
import { useState } from "react";

import { Campo, CampoSelect, GrupoCampo, CLASES_INPUT } from "@/components/ui/campo";
import {
  AlertaFormulario,
  PieFormulario,
  SeccionFormulario,
  useFormulario,
} from "@/components/ui/formulario";
import { Segmentado } from "@/components/ui/segmentado";
import { ETIQUETA_TIPO_DOCUMENTO, TIPOS_HABILITADOS } from "@/lib/fiscal/catalogos";
import { numeroFiscal } from "@/lib/fiscal/calculos";
import { FORMULARIO_INICIAL, type EstadoFormulario } from "@/lib/formulario";

export type CaiFormulario = {
  codigo: string;
  codigoEstablecimiento: string;
  codigoPuntoEmision: string;
  codigoTipoDocumento: string;
  rangoDesde: string;
  rangoHasta: string;
  /** `YYYY-MM-DD`. */
  fechaLimite: string;
  modo: ModoCai;
  alertaPorcentaje: string;
  alertaDiasPrevios: string;
  notas: string;
};

/** Primer y último número tal como saldrán impresos, o `null` si falta algo. */
function vistaNumero(v: CaiFormulario, correlativo: string): string | null {
  if (
    !/^\d{3}$/.test(v.codigoEstablecimiento) ||
    !/^\d{3}$/.test(v.codigoPuntoEmision) ||
    !/^\d{2}$/.test(v.codigoTipoDocumento) ||
    !/^\d{1,8}$/.test(correlativo) ||
    Number(correlativo) < 1
  ) {
    return null;
  }
  return numeroFiscal(
    v.codigoEstablecimiento,
    v.codigoPuntoEmision,
    v.codigoTipoDocumento,
    Number(correlativo),
  );
}

export function FormularioCai({
  accion,
  inicial,
  esNuevo,
  documentos = 0,
}: {
  accion: (estado: EstadoFormulario, datos: FormData) => Promise<EstadoFormulario>;
  inicial: CaiFormulario;
  esNuevo: boolean;
  /** Documentos emitidos con este CAI: con alguno, la numeración queda fija. */
  documentos?: number;
}) {
  const [estado, alEnviar, pendiente] = useFormulario(accion, FORMULARIO_INICIAL);
  const [valores, setValores] = useState(inicial);
  const { errores } = estado;
  const fija = documentos > 0;

  const cambiar = (campo: keyof CaiFormulario) => (evento: { target: { value: string } }) =>
    setValores((actuales) => ({ ...actuales, [campo]: evento.target.value }));

  const primero = vistaNumero(valores, valores.rangoDesde);
  const ultimo = vistaNumero(valores, valores.rangoHasta);

  const numeracion = {
    readOnly: fija,
    className: fija ? "bg-superficie-suave text-tinta-media" : "",
  };

  return (
    <form onSubmit={alEnviar} noValidate className="max-w-4xl">
      <div className="overflow-hidden rounded-xl border border-borde bg-superficie">
        {estado.error ? (
          <div className="px-5 pt-5">
            <AlertaFormulario mensaje={estado.error} />
          </div>
        ) : null}

        <SeccionFormulario
          titulo="Autorización"
          descripcion={
            fija
              ? `Ya se emitieron ${documentos} documento(s) con este CAI: el código, los códigos y el rango no se cambian.`
              : "Copiá los datos tal como figuran en la resolución del SAR."
          }
        >
          {esNuevo ? (
            <CampoSelect
              id="tipoDocumento"
              name="tipoDocumento"
              etiqueta="Tipo de documento"
              defaultValue={TIPOS_HABILITADOS[0]}
              error={errores.tipoDocumento}
            >
              {TIPOS_HABILITADOS.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {ETIQUETA_TIPO_DOCUMENTO[tipo]}
                </option>
              ))}
            </CampoSelect>
          ) : null}
          <div className={esNuevo ? "" : "sm:col-span-2"}>
            <Campo
              id="codigo"
              name="codigo"
              etiqueta="CAI"
              value={valores.codigo}
              onChange={cambiar("codigo")}
              placeholder="35C8E1-7A2B90-4C11D3-8F6E25-0A9B47-1D"
              maxLength={50}
              autoComplete="off"
              autoFocus={esNuevo}
              error={errores.codigo}
              {...numeracion}
            />
          </div>
          <div className="grid grid-cols-3 gap-3 sm:col-span-2">
            <Campo
              id="codigoEstablecimiento"
              name="codigoEstablecimiento"
              etiqueta="Establecimiento"
              value={valores.codigoEstablecimiento}
              onChange={cambiar("codigoEstablecimiento")}
              inputMode="numeric"
              maxLength={3}
              placeholder="000"
              error={errores.codigoEstablecimiento}
              {...numeracion}
            />
            <Campo
              id="codigoPuntoEmision"
              name="codigoPuntoEmision"
              etiqueta="Punto de emisión"
              value={valores.codigoPuntoEmision}
              onChange={cambiar("codigoPuntoEmision")}
              inputMode="numeric"
              maxLength={3}
              placeholder="001"
              error={errores.codigoPuntoEmision}
              {...numeracion}
            />
            <Campo
              id="codigoTipoDocumento"
              name="codigoTipoDocumento"
              etiqueta="Tipo (2 dígitos)"
              value={valores.codigoTipoDocumento}
              onChange={cambiar("codigoTipoDocumento")}
              inputMode="numeric"
              maxLength={2}
              placeholder="01"
              error={errores.codigoTipoDocumento}
              {...numeracion}
            />
          </div>
          <Campo
            id="rangoDesde"
            name="rangoDesde"
            etiqueta="Rango desde"
            value={valores.rangoDesde}
            onChange={cambiar("rangoDesde")}
            inputMode="numeric"
            maxLength={8}
            error={errores.rangoDesde}
            {...numeracion}
          />
          <Campo
            id="rangoHasta"
            name="rangoHasta"
            etiqueta="Rango hasta"
            value={valores.rangoHasta}
            onChange={cambiar("rangoHasta")}
            inputMode="numeric"
            maxLength={8}
            error={errores.rangoHasta}
            {...numeracion}
          />

          {/* FIS-CAI-09: cómo queda el número antes de gastar uno. */}
          <div className="rounded-lg border border-dashed border-borde px-4 py-3 sm:col-span-2">
            <p className="text-[11px] uppercase tracking-[0.08em] text-tinta-suave">
              Así se imprime
            </p>
            {primero && ultimo ? (
              <p className="cifras mt-1 font-mono text-[14px] text-tinta">
                {primero} <span className="text-tinta-suave">al</span> {ultimo}
              </p>
            ) : (
              <p className="mt-1 text-[13px] text-tinta-suave">
                Completá los códigos y el rango para ver el primer y el último número.
              </p>
            )}
          </div>
        </SeccionFormulario>

        <SeccionFormulario titulo="Vigencia y uso">
          <Campo
            id="fechaLimite"
            name="fechaLimite"
            etiqueta="Fecha límite de emisión"
            type="date"
            value={valores.fechaLimite}
            onChange={cambiar("fechaLimite")}
            ayuda="El último día en que se puede emitir."
            error={errores.fechaLimite}
          />
          <GrupoCampo
            etiqueta="Quién pone el número"
            error={errores.modo}
            ayuda={
              valores.modo === "SISTEMA"
                ? "El sistema asigna el siguiente número (autoimpresor)."
                : "Talonario preimpreso: se teclea el número de la hoja y el sistema lo valida."
            }
          >
            <Segmentado
              contraste="fuerte"
              etiqueta="Quién pone el número"
              name="modo"
              valor={valores.modo}
              onCambio={(modo) => setValores((actuales) => ({ ...actuales, modo }))}
              opciones={[
                { valor: "SISTEMA", label: "El sistema" },
                { valor: "TALONARIO", label: "Talonario" },
              ]}
            />
          </GrupoCampo>
          <Campo
            id="alertaPorcentaje"
            name="alertaPorcentaje"
            etiqueta="Avisar con el rango usado al (%)"
            inputMode="numeric"
            value={valores.alertaPorcentaje}
            onChange={cambiar("alertaPorcentaje")}
            error={errores.alertaPorcentaje}
          />
          <Campo
            id="alertaDiasPrevios"
            name="alertaDiasPrevios"
            etiqueta="Avisar días antes del vencimiento"
            inputMode="numeric"
            value={valores.alertaDiasPrevios}
            onChange={cambiar("alertaDiasPrevios")}
            error={errores.alertaDiasPrevios}
          />
          <div className="sm:col-span-2">
            <GrupoCampo etiqueta="Notas (opcional)" htmlFor="notas" error={errores.notas}>
              <textarea
                id="notas"
                name="notas"
                value={valores.notas}
                onChange={cambiar("notas")}
                rows={2}
                maxLength={500}
                className={`py-2 ${CLASES_INPUT}`}
              />
            </GrupoCampo>
          </div>
        </SeccionFormulario>

        <PieFormulario
          volverA="/fiscal/cai"
          pendiente={pendiente}
          textoEnviar={esNuevo ? "Dar de alta" : "Guardar cambios"}
        />
      </div>
    </form>
  );
}
