import { Icono } from "@/components/ui/icono";

/** Avisos del CAI (vencimiento, rango, falta de CAI) arriba de las pantallas fiscales. */
export function AvisosFiscales({ avisos }: { avisos: readonly string[] }) {
  if (avisos.length === 0) return null;
  return (
    <div role="status" className="mb-4 space-y-1 rounded-lg bg-alerta-fondo px-4 py-3 text-[13px] text-alerta-tinta">
      {avisos.map((aviso) => (
        <p key={aviso} className="flex items-start gap-2">
          <span className="mt-0.5 shrink-0">
            <Icono nombre="alerta" tamano={14} />
          </span>
          {aviso}
        </p>
      ))}
    </div>
  );
}
