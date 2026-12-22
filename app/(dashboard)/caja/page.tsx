import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Pestanas } from "@/components/ui/pagina";
import { requerirUsuarioActivo, tiene, tieneAlguno } from "@/lib/acceso";
import { prisma } from "@/lib/prisma";

import { AtajoEnLinea } from "./_components/atajo-en-linea";
import { PantallaCaja } from "./_components/pantalla-caja";
import { PESTANAS_CAJA } from "./_components/pestanas";

export const metadata: Metadata = { title: "Caja / Ventas | Inversiones Ferrera" };

export default async function CajaPage() {
  const usuario = await requerirUsuarioActivo();
  if (!usuario) redirect("/api/sesion/cerrar");

  // Solo quien ve todas las sucursales y no tiene una fija elige dónde vende.
  // El catálogo y los productos los trae la propia pantalla desde /api/caja/catalogo.
  const sucursales =
    tiene(usuario, "alcance.todas_sucursales") && usuario.sucursalId === null
      ? await prisma.sucursal.findMany({
          select: { id: true, nombre: true },
          orderBy: { id: "asc" },
        })
      : [];

  return (
    <section>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Pestanas items={PESTANAS_CAJA} activa="/caja" />
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          {tiene(usuario, "cuentas.abonar") ? (
            <AtajoEnLinea href="/caja/abonos/nuevo" icono="clientes" texto="Registrar abono" accion="un abono" />
          ) : null}
          {tieneAlguno(usuario, ["gastos.registrar_caja", "gastos.gestionar"]) ? (
            <AtajoEnLinea href="/gastos/nuevo" icono="gastos" texto="Registrar gasto" accion="un gasto" />
          ) : null}
        </div>
      </div>
      <PantallaCaja
        usuario={{
          id: usuario.id,
          nombre: usuario.nombre,
          autorizaExceso: tiene(usuario, "ventas.exceder_credito"),
        }}
        sucursales={sucursales}
      />
    </section>
  );
}
