-- AlterTable
ALTER TABLE "DetalleVenta" ADD COLUMN     "costoUnitario" DECIMAL(10,2);


-- Ventas anteriores a este cambio: se completan con el costo actual de cada
-- producto. Es una aproximación (el costo pudo cambiar desde la venta); ver la
-- sección 9 de Especificacion_Reportes.md. Los productos sin costo quedan en nulo.
UPDATE "DetalleVenta" AS d
SET "costoUnitario" = p."costoActual"
FROM "Producto" AS p
WHERE d."productoId" = p."id" AND d."costoUnitario" IS NULL;
