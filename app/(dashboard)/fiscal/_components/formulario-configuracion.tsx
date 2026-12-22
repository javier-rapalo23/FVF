"use client";

import type { ClasificacionFiscal, ModoEmision } from "@prisma/client";
import { useState } from "react";

import { Boton } from "@/components/ui/boton";
import { Campo, CampoSelect, GrupoCampo } from "@/components/ui/campo";
import { AlertaFormulario, SeccionFormulario, useFormulario } from "@/components/ui/formulario";
import { Icono } from "@/components/ui/icono";
import { Segmentado } from "@/components/ui/segmentado";
import { CLASIFICACIONES, ETIQUETA_CLASIFICACION } from "@/lib/fiscal/catalogos";
import { FORMULARIO_INICIAL } from "@/lib/formulario";

import { guardarConfiguracion } from "../actions";

export type ConfiguracionFormulario = {
  facturacionActiva: boolean;
  modoEmision: ModoEmision;
  cajeroPuedeEmitir: boolean;
  clasificacionPorOmision: ClasificacionFiscal;
  razonSocial: string;
  nombreComercial: string;
  rtn: string;
  direccion: string;
  telefono: string;
  correo: string;
};

export function FormularioConfiguracion({
  inicial,
  hayEmitidos,
}: {
  inicial: ConfiguracionFormulario;
  /** Ya hay facturas emitidas: al apagar se avisa que se conservan. */
  hayEmitidos: boolean;
}) {
  const [estado, alEnviar, pendiente] = useFormulario(guardarConfiguracion, FORMULARIO_INICIAL);
  const [activa, setActiva] = useState(inicial.facturacionActiva ? "si" : "no");
  const [modo, setModo] = useState<ModoEmision>(inicial.modoEmision);
  const [cajero, setCajero] = useState(inicial.cajeroPuedeEmitir ? "si" : "no");
  const { errores } = estado;
  const encendida = activa === "si";

  return (
    <form onSubmit={alEnviar} noValidate className="max-w-4xl">
      <div className="overflow-hidden rounded-xl border border-borde bg-superficie">
        {estado.error ? (
          <div className="px-5 pt-5">
            <AlertaFormulario mensaje={estado.error} />
          </div>
        ) : null}

        <SeccionFormulario
          titulo="Facturación fiscal"
          descripcion="Encendela solo si el sistema va a emitir las facturas del SAR. Si el negocio factura por aparte, dejala apagada: la caja sigue entregando el comprobante interno."
        >
          <div className="sm:col-span-2">
            <GrupoCampo
              etiqueta="Estado"
              ayuda={
                encendida
                  ? "El sistema emite facturas con el CAI activo y lleva los pendientes."
                  : hayEmitidos
                    ? "No se emiten facturas nuevas. Las ya emitidas se siguen viendo, reimprimiendo y anulando con sus reglas."
                    : "El sistema funciona sin documentos fiscales."
              }
            >
              <Segmentado
                contraste="fuerte"
                etiqueta="Facturación fiscal"
                name="facturacionActiva"
                valor={activa}
                onCambio={setActiva}
                opciones={[
                  { valor: "no", label: "Apagada" },
                  { valor: "si", label: "Encendida" },
                ]}
              />
            </GrupoCampo>
          </div>

          <GrupoCampo
            etiqueta="Cuándo se emite"
            ayuda={
              modo === "AUTOMATICA"
                ? "Toda venta cobrada con conexión sale con su factura. Las cobradas sin conexión quedan pendientes."
                : "La venta sale con comprobante interno; la factura se emite si el cliente la pide."
            }
          >
            <Segmentado
              contraste="fuerte"
              etiqueta="Cuándo se emite"
              name="modoEmision"
              valor={modo}
              onCambio={setModo}
              opciones={[
                { valor: "AUTOMATICA", label: "Al cobrar" },
                { valor: "A_PEDIDO", label: "A pedido" },
              ]}
            />
          </GrupoCampo>

          <GrupoCampo
            etiqueta="El cajero emite facturas"
            ayuda={
              cajero === "si"
                ? "El empleado de caja emite. Anular sigue siendo solo del administrador."
                : "Solo el administrador emite; las ventas del cajero quedan pendientes."
            }
          >
            <Segmentado
              contraste="fuerte"
              etiqueta="El cajero emite facturas"
              name="cajeroPuedeEmitir"
              valor={cajero}
              onCambio={setCajero}
              opciones={[
                { valor: "si", label: "Sí" },
                { valor: "no", label: "No" },
              ]}
            />
          </GrupoCampo>

          <div className="sm:col-span-2">
            <CampoSelect
              id="clasificacionPorOmision"
              name="clasificacionPorOmision"
              etiqueta="ISV por omisión de los productos"
              defaultValue={inicial.clasificacionPorOmision}
              error={errores.clasificacionPorOmision}
              ayuda="Se aplica a los productos que no tienen una clasificación propia. Los precios de venta se toman con el ISV incluido."
            >
              {CLASIFICACIONES.map((clasificacion) => (
                <option key={clasificacion} value={clasificacion}>
                  {ETIQUETA_CLASIFICACION[clasificacion]}
                </option>
              ))}
            </CampoSelect>
          </div>
        </SeccionFormulario>

        <SeccionFormulario
          titulo="Datos del emisor"
          descripcion="Se imprimen en cada factura y quedan congelados en ella. Razón social, RTN y dirección son obligatorios para encender la facturación."
        >
          <div className="sm:col-span-2">
            <Campo
              id="razonSocial"
              name="razonSocial"
              etiqueta="Razón social"
              defaultValue={inicial.razonSocial}
              maxLength={120}
              error={errores.razonSocial}
            />
          </div>
          <Campo
            id="nombreComercial"
            name="nombreComercial"
            etiqueta="Nombre comercial (opcional)"
            defaultValue={inicial.nombreComercial}
            maxLength={120}
            error={errores.nombreComercial}
          />
          <Campo
            id="rtn"
            name="rtn"
            etiqueta="RTN"
            defaultValue={inicial.rtn}
            placeholder="0801-1990-123456"
            inputMode="numeric"
            maxLength={20}
            error={errores.rtn}
          />
          <div className="sm:col-span-2">
            <Campo
              id="direccion"
              name="direccion"
              etiqueta="Dirección"
              defaultValue={inicial.direccion}
              maxLength={250}
              error={errores.direccion}
            />
          </div>
          <Campo
            id="telefono"
            name="telefono"
            etiqueta="Teléfono (opcional)"
            type="tel"
            defaultValue={inicial.telefono}
            maxLength={30}
            error={errores.telefono}
          />
          <Campo
            id="correo"
            name="correo"
            etiqueta="Correo (opcional)"
            type="email"
            defaultValue={inicial.correo}
            maxLength={120}
            error={errores.correo}
          />
        </SeccionFormulario>

        <div className="flex items-center justify-end gap-3 border-t border-borde bg-superficie-suave px-5 py-3.5">
          {estado.exito && !pendiente ? (
            <p role="status" className="flex items-center gap-1.5 text-[13px] text-exito-tinta">
              <Icono nombre="check" tamano={15} />
              {estado.exito}
            </p>
          ) : null}
          <Boton type="submit" variante="primario" disabled={pendiente}>
            {pendiente ? "Guardando…" : "Guardar configuración"}
          </Boton>
        </div>
      </div>
    </form>
  );
}
