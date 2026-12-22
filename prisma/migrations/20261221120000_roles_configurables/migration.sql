-- Roles configurables (Especificacion_Usuarios_Roles.md, sección 6).
-- Al terminar, cada usuario puede hacer exactamente lo mismo que antes.

-- 1. El enum sale del medio: en Postgres una tabla crea un tipo con su mismo
--    nombre, así que "Rol" no puede ser enum y tabla a la vez.
ALTER TYPE "Rol" RENAME TO "RolLegado";

-- 2. Tabla de roles.
CREATE TABLE "Rol" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "permisos" TEXT[],
    "esSistema" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rol_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Rol_nombre_key" ON "Rol"("nombre");

-- 3. Los dos roles de siempre. El Administrador no guarda permisos: los tiene
--    todos por ser de sistema. El empleado de caja recibe lo que podía hacer,
--    y emitir facturas solo si la configuración fiscal se lo permitía (sin
--    fila, el valor por omisión era sí).
INSERT INTO "Rol" ("nombre", "descripcion", "permisos", "esSistema", "actualizadoEn")
VALUES (
    'Administrador',
    'Todos los permisos. No se edita ni se borra.',
    ARRAY[]::TEXT[],
    true,
    CURRENT_TIMESTAMP
);

INSERT INTO "Rol" ("nombre", "descripcion", "permisos", "esSistema", "actualizadoEn")
SELECT
    'Empleado de caja',
    'Cobra en caja, registra abonos, gastos de caja y el cierre de su sucursal.',
    ARRAY['caja.vender', 'cuentas.abonar', 'cierres.registrar', 'gastos.registrar_caja']::TEXT[]
        || CASE
            WHEN COALESCE((SELECT "cajeroPuedeEmitir" FROM "ConfiguracionFiscal" WHERE "id" = 1), true)
                THEN ARRAY['fiscal.emitir']::TEXT[]
            ELSE ARRAY[]::TEXT[]
        END,
    false,
    CURRENT_TIMESTAMP;

-- 4. Cada usuario pasa al rol equivalente al del enum.
ALTER TABLE "Usuario" ADD COLUMN "rolId" INTEGER;

UPDATE "Usuario" AS u
SET "rolId" = r."id"
FROM "Rol" AS r
WHERE r."nombre" = CASE u."rol"
    WHEN 'ADMINISTRADOR' THEN 'Administrador'
    ELSE 'Empleado de caja'
END;

ALTER TABLE "Usuario" ALTER COLUMN "rolId" SET NOT NULL;

ALTER TABLE "Usuario" ADD CONSTRAINT "Usuario_rolId_fkey" FOREIGN KEY ("rolId") REFERENCES "Rol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Fuera el enum.
ALTER TABLE "Usuario" DROP COLUMN "rol";

DROP TYPE "RolLegado";

-- 6. Quién emite facturas lo decide el permiso `fiscal.emitir` del rol.
ALTER TABLE "ConfiguracionFiscal" DROP COLUMN "cajeroPuedeEmitir";

-- 7. Último inicio de sesión.
ALTER TABLE "Usuario" ADD COLUMN "ultimoAccesoEn" TIMESTAMP(3);
