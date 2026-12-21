-- CreateEnum
CREATE TYPE "ClasificacionFiscal" AS ENUM ('EXENTO', 'EXONERADO', 'GRAVADO_15', 'GRAVADO_18');

-- CreateEnum
CREATE TYPE "ModoEmision" AS ENUM ('AUTOMATICA', 'A_PEDIDO');

-- CreateEnum
CREATE TYPE "ModoCai" AS ENUM ('SISTEMA', 'TALONARIO');

-- CreateEnum
CREATE TYPE "EstadoCai" AS ENUM ('ACTIVO', 'INACTIVO');

-- CreateEnum
CREATE TYPE "EstadoDocumentoFiscal" AS ENUM ('EMITIDO', 'ANULADO');

-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "clasificacionFiscal" "ClasificacionFiscal";

-- AlterTable
ALTER TABLE "Cliente" ADD COLUMN     "constanciaExonerado" TEXT,
ADD COLUMN     "registroSag" TEXT;

-- CreateTable
CREATE TABLE "ConfiguracionFiscal" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "facturacionActiva" BOOLEAN NOT NULL DEFAULT false,
    "activadaEn" TIMESTAMP(3),
    "modoEmision" "ModoEmision" NOT NULL DEFAULT 'AUTOMATICA',
    "cajeroPuedeEmitir" BOOLEAN NOT NULL DEFAULT true,
    "clasificacionPorOmision" "ClasificacionFiscal" NOT NULL DEFAULT 'EXENTO',
    "razonSocial" TEXT,
    "nombreComercial" TEXT,
    "rtn" TEXT,
    "direccion" TEXT,
    "telefono" TEXT,
    "correo" TEXT,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfiguracionFiscal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cai" (
    "id" SERIAL NOT NULL,
    "tipoDocumento" TEXT NOT NULL,
    "tipoActivo" TEXT,
    "codigo" TEXT NOT NULL,
    "codigoEstablecimiento" TEXT NOT NULL,
    "codigoPuntoEmision" TEXT NOT NULL,
    "codigoTipoDocumento" TEXT NOT NULL,
    "rangoDesde" INTEGER NOT NULL,
    "rangoHasta" INTEGER NOT NULL,
    "fechaLimite" DATE NOT NULL,
    "modo" "ModoCai" NOT NULL DEFAULT 'SISTEMA',
    "estado" "EstadoCai" NOT NULL DEFAULT 'ACTIVO',
    "ultimoCorrelativo" INTEGER NOT NULL,
    "alertaPorcentaje" INTEGER NOT NULL DEFAULT 80,
    "alertaDiasPrevios" INTEGER NOT NULL DEFAULT 30,
    "notas" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cai_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentoFiscal" (
    "id" SERIAL NOT NULL,
    "caiId" INTEGER NOT NULL,
    "tipoDocumento" TEXT NOT NULL,
    "correlativo" INTEGER NOT NULL,
    "numeroCompleto" TEXT NOT NULL,
    "estado" "EstadoDocumentoFiscal" NOT NULL DEFAULT 'EMITIDO',
    "fechaOperacion" DATE NOT NULL,
    "emitidoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emitidoPorId" INTEGER NOT NULL,
    "ventaId" INTEGER,
    "total" DECIMAL(12,2) NOT NULL,
    "importeExento" DECIMAL(12,2) NOT NULL,
    "importeExonerado" DECIMAL(12,2) NOT NULL,
    "importeGravado15" DECIMAL(12,2) NOT NULL,
    "isv15" DECIMAL(12,2) NOT NULL,
    "importeGravado18" DECIMAL(12,2) NOT NULL,
    "isv18" DECIMAL(12,2) NOT NULL,
    "moneda" TEXT NOT NULL DEFAULT 'HNL',
    "ordenCompraExenta" TEXT,
    "snapshot" JSONB NOT NULL,
    "formatoVersion" INTEGER NOT NULL,
    "anuladoEn" TIMESTAMP(3),
    "anuladoPorId" INTEGER,
    "anulacionMotivo" TEXT,
    "copiaFisicaResguardada" BOOLEAN,
    "copiaFisicaUbicacion" TEXT,

    CONSTRAINT "DocumentoFiscal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BitacoraFiscal" (
    "id" SERIAL NOT NULL,
    "accion" TEXT NOT NULL,
    "documentoId" INTEGER,
    "caiId" INTEGER,
    "usuarioId" INTEGER,
    "detalle" JSONB,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BitacoraFiscal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cai_tipoActivo_key" ON "Cai"("tipoActivo");

-- CreateIndex
CREATE UNIQUE INDEX "Cai_codigo_key" ON "Cai"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoFiscal_numeroCompleto_key" ON "DocumentoFiscal"("numeroCompleto");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoFiscal_ventaId_key" ON "DocumentoFiscal"("ventaId");

-- CreateIndex
CREATE INDEX "DocumentoFiscal_emitidoEn_idx" ON "DocumentoFiscal"("emitidoEn");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoFiscal_caiId_correlativo_key" ON "DocumentoFiscal"("caiId", "correlativo");

-- CreateIndex
CREATE INDEX "BitacoraFiscal_documentoId_idx" ON "BitacoraFiscal"("documentoId");

-- CreateIndex
CREATE INDEX "BitacoraFiscal_fecha_idx" ON "BitacoraFiscal"("fecha");

-- AddForeignKey
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_caiId_fkey" FOREIGN KEY ("caiId") REFERENCES "Cai"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_emitidoPorId_fkey" FOREIGN KEY ("emitidoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_anuladoPorId_fkey" FOREIGN KEY ("anuladoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ------------------------------------------------------------------
-- Garantías del estándar fiscal (estandar-fiscal.md §13). Prisma no las
-- modela: viven solo acá. Comprueban la forma, no el tipo de documento.

-- Una sola fila de configuración.
ALTER TABLE "ConfiguracionFiscal" ADD CONSTRAINT "ConfiguracionFiscal_fila_unica_check" CHECK ("id" = 1);

-- CAI (FIS-CAI-07).
ALTER TABLE "Cai" ADD CONSTRAINT "Cai_rango_check"
  CHECK ("rangoDesde" >= 1 AND "rangoHasta" >= "rangoDesde" AND "rangoHasta" <= 99999999);
ALTER TABLE "Cai" ADD CONSTRAINT "Cai_contador_check"
  CHECK ("ultimoCorrelativo" >= 0 AND "ultimoCorrelativo" <= "rangoHasta");
ALTER TABLE "Cai" ADD CONSTRAINT "Cai_codigos_check"
  CHECK ("codigoEstablecimiento" ~ '^[0-9]{3}$' AND "codigoPuntoEmision" ~ '^[0-9]{3}$'
         AND "codigoTipoDocumento" ~ '^[0-9]{2}$');
-- Un CAI activo por tipo (FIS-CAI-01): `tipoActivo` es único y se llena solo
-- mientras el CAI está activo. Equivale al índice único parcial del estándar.
ALTER TABLE "Cai" ADD CONSTRAINT "Cai_tipo_activo_check"
  CHECK ((("estado" = 'ACTIVO') = ("tipoActivo" IS NOT NULL))
         AND ("tipoActivo" IS NULL OR "tipoActivo" = "tipoDocumento"));

-- Documento.
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_correlativo_check" CHECK ("correlativo" >= 1);
-- Etapa 1: todo documento ampara exactamente una venta (FIS-EMI-10). La
-- Etapa 2 reemplaza este CHECK por el de "venta XOR documento de origen".
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_origen_check" CHECK ("ventaId" IS NOT NULL);
-- Anulado conserva el número y dice quién, cuándo y por qué (FIS-ANU-04).
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_anulacion_check"
  CHECK ("estado" <> 'ANULADO' OR ("anuladoEn" IS NOT NULL AND "anuladoPorId" IS NOT NULL
                                   AND "anulacionMotivo" IS NOT NULL));
-- El desglose cuadra con el total al centavo (FIS-ISV-02).
ALTER TABLE "DocumentoFiscal" ADD CONSTRAINT "DocumentoFiscal_desglose_check"
  CHECK ("importeExento" + "importeExonerado" + "importeGravado15" + "isv15"
         + "importeGravado18" + "isv18" = "total");
