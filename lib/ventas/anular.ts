import { Prisma } from "@prisma/client";

import type { UsuarioActivo } from "@/lib/acceso";
import { tiene } from "@/lib/permisos";
import { diaDelNegocio, formatoMes, mesDelNegocio } from "@/lib/fecha";
import { registrarEnBitacora } from "@/lib/fiscal/bitacora";
import { anulablePorPlazo } from "@/lib/fiscal/calculos";
import { prisma } from "@/lib/prisma";

import { ErrorVenta, type PayloadAnulacion } from "./tipos";

const MINIMO_MOTIVO = 3;
const MAXIMO_MOTIVO = 500;

/** Motivo de anulación de un documento fiscal (FIS-ANU-02). */
const MINIMO_MOTIVO_FISCAL = 4;
const MAXIMO_MOTIVO_FISCAL = 250;
const MAXIMO_UBICACION = 200;

export function validarPayloadAnulacion(crudo: unknown): PayloadAnulacion {
  const p = (typeof crudo === "object" && crudo !== null ? crudo : {}) as Record<
    string,
    unknown
  >;

  const motivo = typeof p.motivo === "string" ? p.motivo.trim().replace(/\s+/g, " ") : "";
  if (motivo.length < MINIMO_MOTIVO || motivo.length > MAXIMO_MOTIVO) {
    throw new ErrorVenta(
      "MOTIVO_INVALIDO",
      400,
      `El motivo debe tener entre ${MINIMO_MOTIVO} y ${MAXIMO_MOTIVO} caracteres.`,
    );
  }

  if (typeof p.reingresaStock !== "boolean") {
    throw new ErrorVenta(
      "PAYLOAD_INVALIDO",
      400,
      "Indicá si el producto vuelve al stock.",
    );
  }

  // Solo se exige si la venta tiene factura: eso se sabe dentro de la transacción.
  let copiaFisica: PayloadAnulacion["copiaFisica"];
  if (p.copiaFisica !== undefined && p.copiaFisica !== null) {
    const c = (typeof p.copiaFisica === "object" ? p.copiaFisica : {}) as Record<string, unknown>;
    if (typeof c.resguardada !== "boolean") {
      throw new ErrorVenta(
        "PAYLOAD_INVALIDO",
        400,
        "Indicá si la copia física de la factura quedó resguardada.",
      );
    }
    const ubicacion =
      typeof c.ubicacion === "string" ? c.ubicacion.trim().replace(/\s+/g, " ") || null : null;
    if (ubicacion && ubicacion.length > MAXIMO_UBICACION) {
      throw new ErrorVenta(
        "PAYLOAD_INVALIDO",
        400,
        `La ubicación admite hasta ${MAXIMO_UBICACION} caracteres.`,
      );
    }
    copiaFisica = { resguardada: c.resguardada, ubicacion };
  }

  return { motivo, reingresaStock: p.reingresaStock, ...(copiaFisica ? { copiaFisica } : {}) };
}

/**
 * Anula la factura de la venta, si tiene, en la misma transacción que la
 * venta: una no se anula sin la otra. El número se conserva (FIS-ANU-04).
 * Solo dentro del mes de la emisión; después se corrige con una nota de
 * crédito (FIS-ANU-03, Etapa 2).
 */
async function anularDocumentoFiscal(
  tx: Prisma.TransactionClient,
  usuario: UsuarioActivo,
  ventaId: number,
  { motivo, copiaFisica }: PayloadAnulacion,
) {
  const documento = await tx.documentoFiscal.findUnique({
    where: { ventaId },
    select: { id: true, caiId: true, numeroCompleto: true, estado: true, emitidoEn: true },
  });
  if (!documento || documento.estado === "ANULADO") return;

  if (!anulablePorPlazo(documento.emitidoEn, diaDelNegocio())) {
    throw new ErrorVenta(
      "FUERA_DE_PLAZO",
      409,
      `La factura ${documento.numeroCompleto} es de ${formatoMes(mesDelNegocio(documento.emitidoEn))}: ` +
        "solo se anula dentro del mes en que se emitió. Se corrige con una nota de crédito.",
    );
  }
  if (motivo.length < MINIMO_MOTIVO_FISCAL || motivo.length > MAXIMO_MOTIVO_FISCAL) {
    throw new ErrorVenta(
      "MOTIVO_INVALIDO",
      400,
      `Para anular una factura el motivo debe tener entre ${MINIMO_MOTIVO_FISCAL} y ${MAXIMO_MOTIVO_FISCAL} caracteres.`,
    );
  }
  if (!copiaFisica) {
    throw new ErrorVenta(
      "PAYLOAD_INVALIDO",
      400,
      `La venta tiene la factura ${documento.numeroCompleto}: indicá dónde quedó la copia física.`,
    );
  }

  const anuladoEn = new Date();
  await tx.documentoFiscal.update({
    where: { id: documento.id },
    data: {
      estado: "ANULADO",
      anuladoEn,
      anuladoPorId: usuario.id,
      anulacionMotivo: motivo,
      copiaFisicaResguardada: copiaFisica.resguardada,
      copiaFisicaUbicacion: copiaFisica.ubicacion,
    },
  });

  await registrarEnBitacora(tx, {
    accion: "anulacion",
    usuarioId: usuario.id,
    documentoId: documento.id,
    caiId: documento.caiId,
    detalle: {
      numero: documento.numeroCompleto,
      ventaId,
      motivo,
      copiaFisicaResguardada: copiaFisica.resguardada,
      copiaFisicaUbicacion: copiaFisica.ubicacion,
    },
  });
}

/**
 * Anula una venta completa. Todo en una transacción:
 * 1. registro `AnulacionVenta`;
 * 2. `Venta.anulada = true`;
 * 3. si el producto vuelve físicamente, se reingresa el stock de cada línea
 *    en la sucursal de la venta;
 * 4. si era fiado, un movimiento `ANULACION` por el total (no `ABONO`: no es
 *    dinero cobrado, y el cierre de caja tiene que poder distinguirlo);
 * 5. si tiene factura, la factura también (con sus propias reglas).
 *
 * La venta nunca se borra.
 */
export async function anularVenta(
  usuario: UsuarioActivo,
  ventaId: number,
  payload: PayloadAnulacion,
): Promise<{ ventaId: number; anulada: true }> {
  if (!tiene(usuario, "ventas.anular")) {
    throw new ErrorVenta("SIN_PERMISO", 403, "Tu usuario no tiene permiso para anular ventas.");
  }
  const { motivo, reingresaStock } = payload;

  try {
    await prisma.$transaction(async (tx) => {
      const venta = await tx.venta.findUnique({
        where: { id: ventaId },
        select: {
          id: true,
          sucursalId: true,
          clienteId: true,
          metodoPago: true,
          total: true,
          detalles: { select: { productoId: true, cantidad: true } },
        },
      });

      if (!venta) {
        throw new ErrorVenta("VENTA_NO_ENCONTRADA", 404, "La venta no existe.");
      }

      // El `where` con `anulada: false` toma el bloqueo de la fila: si dos
      // administradores anulan a la vez, el segundo ve 0 filas y no duplica
      // el reingreso de stock ni la reversa del fiado.
      const marcadas = await tx.venta.updateMany({
        where: { id: venta.id, anulada: false },
        data: { anulada: true },
      });
      if (marcadas.count === 0) {
        throw new ErrorVenta("VENTA_YA_ANULADA", 409, "La venta ya estaba anulada.");
      }

      await tx.anulacionVenta.create({
        data: { ventaId: venta.id, usuarioId: usuario.id, motivo, reingresaStock },
      });

      // Después de marcar la venta: con su fila ya bloqueada, una emisión
      // simultánea o terminó antes (y la factura se ve acá) o espera y la
      // encuentra anulada.
      await anularDocumentoFiscal(tx, usuario, venta.id, payload);

      if (reingresaStock) {
        const entradas = new Map<number, Prisma.Decimal>();
        for (const detalle of venta.detalles) {
          entradas.set(
            detalle.productoId,
            (entradas.get(detalle.productoId) ?? new Prisma.Decimal(0)).plus(
              detalle.cantidad,
            ),
          );
        }

        // Mismo orden que el registro de ventas, para no cruzar bloqueos.
        for (const [productoId, cantidad] of [...entradas].sort(([a], [b]) => a - b)) {
          await tx.stock.upsert({
            where: { productoId_sucursalId: { productoId, sucursalId: venta.sucursalId } },
            update: { cantidad: { increment: cantidad } },
            create: { productoId, sucursalId: venta.sucursalId, cantidad },
          });
        }
      }

      if (venta.metodoPago === "FIADO" && venta.clienteId !== null) {
        await tx.movimientoCuenta.create({
          data: {
            clienteId: venta.clienteId,
            ventaId: venta.id,
            tipo: "ANULACION",
            monto: venta.total,
          },
        });
      }
    });
  } catch (error) {
    // Respaldo de la clave única de `AnulacionVenta.ventaId`.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ErrorVenta("VENTA_YA_ANULADA", 409, "La venta ya estaba anulada.");
    }
    throw error;
  }

  return { ventaId, anulada: true };
}
