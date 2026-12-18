# Estándar fiscal mínimo — Facturación SAR (Honduras)

> **Propósito.** Especificación normativa de la lógica fiscal que un sistema de facturación debe
> cumplir como mínimo. Se extrajo de la implementación de C-Control (diciembre 2026) y está escrita
> para que un agente la use para **implementar**, **auditar** o **revisar cambios** en cualquier
> sistema, no solo en este.
>
> **Alcance.** Describe lo que el sistema hace hoy y por qué. No es asesoría legal: lo marcado como
> **[CONFIRMAR]** depende de lo que la contadora o el SAR exijan y no debe darse por cierto.

---

## 0. Cómo usar este documento (instrucciones para el agente)

1. Las palabras **DEBE**, **NO DEBE**, **DEBERÍA** y **PUEDE** tienen el sentido de RFC 2119:
   - **DEBE / NO DEBE**: requisito obligatorio. Si no se cumple, el sistema no cumple el estándar.
   - **DEBERÍA**: recomendado; apartarse exige una razón documentada.
   - **PUEDE**: opcional.
2. Cada regla tiene un identificador estable (`FIS-<área>-<n>`). Al auditar, reporta por
   identificador: `FIS-NUM-03: CUMPLE / NO CUMPLE / NO APLICA — evidencia: archivo:línea`.
3. Las reglas marcadas **[NEGOCIO]** son propias del caso de C-Control (café exonerado, molido
   gravado). En otro sistema, sustitúyelas por las clasificaciones de ese negocio y conserva el
   mecanismo.
4. Lo parametrizable (códigos, rangos, tasas, fechas) DEBE vivir en configuración, no en código.
   Si encuentras uno de esos valores fijo en el código, repórtalo como incumplimiento de `FIS-CFG-01`.
5. La sección 11 trae casos de prueba con valores exactos: úsalos para verificar una implementación.
6. La sección 12 es la lista de verificación resumida para una auditoría rápida.

---

## 1. Glosario

| Término | Significado |
| --- | --- |
| **SAR** | Servicio de Administración de Rentas de Honduras. Autoriza los rangos de numeración. |
| **CAI** | Código de Autorización de Impresión. Una autorización = un código + un rango + una fecha límite, para **un** tipo de documento. |
| **Correlativo** | El número secuencial dentro del rango autorizado (la parte `CCCCCCCC`). |
| **Número fiscal** | El número completo impreso: `EEE-PPP-TT-CCCCCCCC`. |
| **Documento fiscal** | Lo que se emite con número del rango autorizado: factura, boleta de compra, nota de crédito, nota de débito. |
| **Transacción** | La operación de negocio (compra, venta, servicio) que un documento ampara. |
| **Emitir** | Asignar un número fiscal a una transacción y congelar lo que se imprime. |
| **Anular** | Dejar sin efecto un documento **conservando su número**. |
| **Nota de crédito / débito** | Documento que corrige otro ya emitido: el de crédito resta, el de débito suma. |
| **Snapshot** | Copia inmutable de todo lo impreso, guardada al emitir. |
| **Fecha de negocio** | Fecha calendario en la zona horaria del negocio (`America/Tegucigalpa`, UTC−6, sin horario de verano). |
| **Fecha de emisión** | Fecha de negocio del instante en que se emitió. No se edita. |
| **Fecha de operación** | Fecha de negocio de la transacción amparada. Puede ser anterior a la de emisión. |
| **Libro** | Reporte de los documentos emitidos en un período (libro de compras, libro de ventas). |
| **Modo SISTEMA** | El sistema asigna el correlativo (autoimpresor). |
| **Modo TALONARIO** | El correlativo lo trae un papel preimpreso y se teclea; el sistema lo valida. |

---

## 2. Principios (no negociables)

| ID | Principio |
| --- | --- |
| **FIS-P-01** | La numeración fiscal **no se salta ni se repite** dentro de un CAI. |
| **FIS-P-02** | Lo emitido es **inmutable**: ni el documento ni la transacción que ampara cambian después de emitir. |
| **FIS-P-03** | Un número emitido **nunca se libera ni se reasigna**, ni siquiera al anular. |
| **FIS-P-04** | Toda decisión que depende del calendario (vencimiento, plazo de anulación, libro del mes) se toma en **fecha de negocio**, nunca con la hora UTC del servidor. |
| **FIS-P-05** | Todo lo que el SAR puede cambiar es **configuración**, no código. |
| **FIS-P-06** | Toda acción fiscal deja **rastro auditable** que sobrevive a lo que menciona. |
| **FIS-P-07** | Un papel sin documento fiscal **dice en el papel** que no es documento fiscal. |
| **FIS-P-08** | Las garantías críticas se refuerzan **en la base de datos** (constraints), no solo en la aplicación. |

---

## 3. Catálogos

### 3.1 Tipos de documento

| `key` | Etiqueta | Ampara | Notas |
| --- | --- | --- | --- |
| `boleta_compra` | Boleta de compra | compra | **[CONFIRMAR]** tipo y código `TT` con la contadora. |
| `factura` | Factura | venta, servicio | |
| `nota_credito` | Nota de crédito | otro documento | Corrige, no ampara transacción. |
| `nota_debito` | Nota de débito | otro documento | Corrige, no ampara transacción. |
| `guia_remision` | Guía de remisión | — | Declarada, fuera de alcance. |

- **FIS-CAT-01** — El catálogo de tipos DEBE ser cerrado y validado en la entrada (enum/Zod), y PUEDE
  guardarse como texto. Agregar un tipo NO DEBE exigir migrar la base.
- **FIS-CAT-02** — El tipo de documento de cada origen DEBE salir de un **mapa explícito**
  (`compra→boleta_compra`, `venta→factura`, `servicio→factura`), no de buscar qué tipo "aplica":
  las notas también aplican a una venta y la búsqueda podría elegir una nota donde va una factura.
- **FIS-CAT-03** — El **código de dos dígitos** (`TT`) de cada tipo NO DEBE estar en código: es un
  campo del CAI, como lo autorizó el SAR.

### 3.2 Clasificaciones de ISV

| `key` | Etiqueta | Tasa | Va a |
| --- | --- | --- | --- |
| `EXENTO` | Exento | 0 | `importeExento` |
| `EXONERADO` | Exonerado | 0 | `importeExonerado` |
| `GRAVADO_15` | Gravado 15 % | 0.15 | `importeGravado15` + `isv15` |
| `GRAVADO_18` | Gravado 18 % | 0.18 | `importeGravado18` + `isv18` |

- **FIS-CAT-04** — Cada producto o concepto facturable DEBE tener una clasificación fiscal. Una
  línea sin clasificación DEBE tratarse con la clasificación por omisión configurada, no fallar.
- **FIS-CAT-05** [NEGOCIO] — En C-Control: el café (uva, pergamino, oro, etc.) es `EXENTO` por omisión;
  el **servicio de molido** es `GRAVADO_15` con ISV **incluido** en el monto capturado.
- **FIS-CAT-06** [NEGOCIO] — **Todo** lo que se compra y se vende se documenta (decisión del
  27/09/2026). No hay productos "no facturables".

---

## 4. CAI (autorización de numeración)

### 4.1 Datos mínimos

| Campo | Tipo | Validación | Para qué |
| --- | --- | --- | --- |
| `tipoDocumento` | texto | del catálogo §3.1 | A qué tipo de documento aplica. |
| `codigo` | texto | 4–50, **único** en la base | El CAI impreso. |
| `codigoEstablecimiento` | texto | exactamente 3 dígitos | Segmento `EEE`. |
| `codigoPuntoEmision` | texto | exactamente 3 dígitos | Segmento `PPP`. |
| `codigoTipoDocumento` | texto | exactamente 2 dígitos | Segmento `TT`. |
| `rangoDesde`, `rangoHasta` | entero | `1 ≤ desde ≤ hasta ≤ 99 999 999` | Rango autorizado (solo el correlativo). |
| `fechaLimite` | fecha (`YYYY-MM-DD`) | fecha real | Último día en que se puede emitir. |
| `modo` | `SISTEMA` \| `TALONARIO` | enum | Quién pone el número. |
| `estado` | `activo` \| `inactivo` | enum | Solo esto se guarda; agotado y vencido se derivan. |
| `ultimoCorrelativo` | entero | `0 ≤ x ≤ rangoHasta` | Contador. Al crear: `rangoDesde − 1`. |
| `alertaPorcentaje` | entero | 1–100, por omisión 80 | Umbral de aviso de rango consumido. |
| `alertaDiasPrevios` | entero | 0–365, por omisión 30 | Días antes de la fecha límite para avisar. |

### 4.2 Reglas

- **FIS-CAI-01** — DEBE haber **como máximo un CAI activo por tipo de documento**, garantizado en la
  base (índice único parcial `UNIQUE (tipoDocumento) WHERE estado = 'activo'`).
- **FIS-CAI-02** — Dar de alta un CAI DEBE desactivar el activo del mismo tipo **en la misma
  transacción**. Activar uno inactivo DEBE desactivar el que esté activo del mismo tipo.
- **FIS-CAI-03** — Si ya existe un CAI de ese tipo **sin documentos emitidos**, el alta DEBE
  rechazarse (409): se corrige el existente, no se duplica.
- **FIS-CAI-04** — Con al menos un documento emitido, el CAI NO DEBE permitir cambiar `codigo`,
  códigos de establecimiento/punto/tipo ni el rango (409). PUEDE cambiar estado, modo, fecha
  límite, umbrales y notas.
- **FIS-CAI-05** — Al corregir la numeración de un CAI sin documentos, el contador DEBE volver a
  `rangoDesde − 1`.
- **FIS-CAI-06** — Un CAI con documentos NO DEBE borrarse (es historial fiscal): solo desactivarse.
  La FK `FiscalDocument.caiId → FiscalCai` DEBE ser `ON DELETE RESTRICT`.
- **FIS-CAI-07** — Constraints de base obligatorios:
  `CHECK (rangoDesde >= 1 AND rangoHasta >= rangoDesde)` y
  `CHECK (ultimoCorrelativo >= 0 AND ultimoCorrelativo <= rangoHasta)`.
- **FIS-CAI-08** — **Agotado**, **vencido**, usados, disponibles y siguiente número NO DEBEN
  guardarse en columnas: DEBEN calcularse en cada lectura (`evaluarCai`, §4.3). Una columna
  "vencido" quedaría desactualizada el día que pasa la fecha sin que nadie escriba nada.
- **FIS-CAI-09** — La interfaz de alta DEBERÍA mostrar **cómo quedará el primer número** antes de
  guardar, para detectar un dígito mal tecleado sin gastar un número.
- **FIS-CAI-10** — Alta y cambio de CAI DEBEN registrarse en bitácora (`cai_alta`, `cai_cambio`).

### 4.3 Algoritmo `evaluarCai(cai, hoy)` (normativo)

`hoy` es la fecha de negocio actual (`YYYY-MM-DD`).

```
total        = max(0, rangoHasta − rangoDesde + 1)
ultimo       = max(ultimoCorrelativo, rangoDesde − 1)     # un CAI sin usar puede tener 0
usados       = max(0, min(ultimo, rangoHasta) − (rangoDesde − 1))
disponibles  = max(0, total − usados)
porcentaje   = total == 0 ? 100 : round(usados / total * 100)
diasParaVencer = días_calendario(fechaLimite − hoy)        # negativo si ya pasó
vencido      = diasParaVencer < 0                          # el día límite SÍ se puede emitir
agotado      = disponibles == 0
puedeEmitir  = estado == 'activo' AND NOT vencido AND NOT agotado
alertaRango        = porcentaje >= alertaPorcentaje
alertaVencimiento  = NOT vencido AND diasParaVencer <= alertaDiasPrevios
siguienteCorrelativo = puedeEmitir ? ultimo + 1 : null
```

**FIS-CAI-11** — El motivo de "no puede emitir" DEBE evaluarse en este orden y con un único texto
compartido por la interfaz y el error del servidor:
1. inactivo → "El CAI está inactivo."
2. vencido → "La fecha límite de emisión del CAI ya pasó."
3. agotado → "El rango autorizado del CAI está agotado."

---

## 5. Número fiscal

- **FIS-NUM-01** — Formato: `EEE-PPP-TT-CCCCCCCC`. Cada segmento rellenado con ceros a la
  izquierda: 3, 3, 2 y **8** dígitos.
- **FIS-NUM-02** — El número completo DEBE ser **único** en la base, y además
  `UNIQUE (caiId, correlativo)` como red de seguridad.
- **FIS-NUM-03** — El correlativo DEBE tomarse del contador de la **fila del CAI** bloqueada con
  `SELECT … FOR UPDATE` **dentro de la misma transacción** que crea el documento. Si algo falla, el
  rollback devuelve el contador y el número no se consume.
- **FIS-NUM-04** — NO DEBE usarse una secuencia de base de datos ni `MAX()+1` para el correlativo
  fiscal: la secuencia se consume en el rollback (deja huecos) y `MAX()+1` repite números con
  concurrencia.
- **FIS-NUM-05** — Modo `SISTEMA`: correlativo = `siguienteCorrelativo` de `evaluarCai`.
- **FIS-NUM-06** — Modo `TALONARIO`: el número tecleado es obligatorio y DEBE estar en
  `[rangoDesde, rangoHasta]`; DEBE rechazarse si ya existe en ese CAI (lo garantiza el `UNIQUE`; la
  vista previa DEBERÍA comprobarlo antes para avisar sin guardar).
- **FIS-NUM-07** — El contador DEBE quedar en `max(ultimoCorrelativo, correlativoUsado)`: en
  talonario los números pueden llegar desordenados y no se debe volver a ofrecer uno ya usado.
- **FIS-NUM-08** — Cada tipo de documento tiene **su propia serie y su propio CAI** (las notas no
  comparten serie con las facturas). Emisión de documentos y de notas DEBEN usar la **misma
  función** de toma de correlativo; duplicarla es la forma segura de repetir un número.
- **FIS-NUM-09** — Las transacciones de emisión DEBEN tolerar la cola que forma el bloqueo
  (C-Control: `maxWait` 10 s, `timeout` 20 s). Todo lo que no requiere el bloqueo (armar snapshot,
  leer líneas) DEBERÍA hacerse **antes** de abrir la transacción, para bloquear el menor tiempo posible.

### 5.1 Correlativo interno (no fiscal)

- **FIS-NUM-10** — Toda transacción DEBERÍA tener además un **correlativo interno** (C-Control:
  `C-000123` compras, `V-000123` ventas), con serie propia por tipo. Este SÍ PUEDE salir de una
  secuencia de base de datos (los huecos no importan).
- **FIS-NUM-11** — El correlativo interno NO DEBE presentarse como número fiscal ni sustituirlo.

---

## 6. Emisión

### 6.1 Precondiciones (todas obligatorias)

| ID | Precondición | Error si falla |
| --- | --- | --- |
| **FIS-EMI-01** | El usuario tiene el permiso `fiscal_emitir`. | 403 |
| **FIS-EMI-02** | La transacción existe. | 404 / error |
| **FIS-EMI-03** | La transacción **no tiene** ya un documento (un documento por transacción, una transacción por documento). Se comprueba **dentro** de la transacción y lo garantiza un `UNIQUE` por columna de origen. | 409 |
| **FIS-EMI-04** | Hay un CAI **activo** para el tipo que corresponde al origen. | "No hay un CAI activo para …" |
| **FIS-EMI-05** | `evaluarCai(cai, hoy).puedeEmitir` es verdadero (no vencido, no agotado). Se evalúa **con la fila ya bloqueada**. | motivo de FIS-CAI-11 |
| **FIS-EMI-06** | En modo `TALONARIO`, viene el número y es válido (FIS-NUM-06). | error de validación |

### 6.2 Lo que se guarda

- **FIS-EMI-07** — `fechaEmision` = hoy en fecha de negocio, **no editable**. De eso depende que el
  orden de los números coincida con el de las fechas. La fecha de operación se guarda **aparte**
  (`businessDate`) porque el documento a veces se hace días después.
- **FIS-EMI-08** — El documento DEBE guardar: `caiId`, `tipoDocumento`, `correlativo`,
  `numeroCompleto`, `estado='emitido'`, fecha de operación, instante de emisión, usuario emisor,
  referencia a la transacción, `total`, el desglose (§7) en columnas propias, `moneda` (hoy `HNL`),
  `snapshot` y `formatoVersion`.
- **FIS-EMI-09** — Montos en tipo decimal exacto (`DECIMAL(12,2)`), nunca en coma flotante en la base.
- **FIS-EMI-10** — Un documento ampara **exactamente una** transacción (decisión 27/09/2026). DEBE
  garantizarse con un `CHECK` sobre las columnas de origen (ver §10).
- **FIS-EMI-11** — Emitir NO DEBE depender del formato de impresión ni del estado de la caja.

### 6.3 Snapshot (inmutabilidad de lo impreso)

- **FIS-SNP-01** — El snapshot DEBE contener todo lo que se imprime: empresa (nombre, RTN,
  dirección, teléfono, correo), cliente (nombre, RTN, dirección, teléfono, datos de exonerado),
  líneas, subtotal, ajustes, total, forma de pago, sucursal, número fiscal, fecha de emisión y el
  **CAI vigente al emitir** (código, rango, fecha límite).
- **FIS-SNP-02** — Reimprimir DEBE leer **solo el snapshot**. Lo único que se lee vivo es el
  `estado` y el motivo de anulación (se escriben después de emitir, por definición).
- **FIS-SNP-03** — Los reportes fiscales DEBEN tomar los datos del cliente (nombre, RTN) del
  snapshot, no de la tabla de clientes: corregir un RTN después no puede cambiar el libro.
- **FIS-SNP-04** — El snapshot DEBE llevar `formatoVersion`, y su lectura DEBE ser defensiva: un
  campo ausente en un snapshot viejo deja la celda vacía, no rompe el reporte.
- **FIS-SNP-05** — La vista previa y la emisión DEBEN armar el documento con **la misma función**,
  para que lo que se ve antes de guardar sea lo que se imprime.

### 6.4 Bloqueo de la transacción amparada

- **FIS-BLQ-01** — Toda ruta que **edita o borra** una transacción (o una de sus líneas) DEBE
  comprobar antes que no tenga documento emitido, y responder 409 (`FISCAL_DOCUMENT_ISSUED`) con un
  mensaje legible que nombre el número fiscal. Borrar una línea también está prohibido: cambia el
  total documentado.
- **FIS-BLQ-02** — Las FK de `FiscalDocument` a cada tabla de transacción DEBEN ser
  `ON DELETE RESTRICT` (nunca `CASCADE`), para que la base lo impida aunque una ruta olvide
  comprobarlo.

### 6.5 Vista previa

- **FIS-PRV-01** — La vista previa NO DEBE bloquear ni consumir números (lee el CAI sin `FOR UPDATE`).
- **FIS-PRV-02** — DEBE rotular el número como **próximo**, no como asignado: si otra caja emite
  antes, el documento sale con el siguiente.
- **FIS-PRV-03** — Si no se va a poder emitir (sin CAI, vencido, agotado, talonario sin número, sin
  permiso), la vista previa DEBE decirlo antes de guardar, y la transacción queda como pendiente.

---

## 7. Cálculo del ISV y desglose

### 7.1 Algoritmo `desgloseIsv(lineas)` (normativo)

Cada línea: `monto`, `clasificacionFiscal`, `isvIncluido` (opcional). `r(x)` = redondeo a 2 decimales.

```
para cada línea:
  tasa = tasa(clasificacion)
  total += monto
  si tasa == 0:
    EXONERADO → importeExonerado += monto
    otro      → importeExento    += monto
  si no:
    si isvIncluido:  base = r(monto / (1 + tasa));  isv = r(monto − base)   # isv por DIFERENCIA
    si no:           base = r(monto);               isv = r(base * tasa);  total += isv
    tasa 0.18 → importeGravado18 += base; isv18 += isv
    tasa 0.15 → importeGravado15 += base; isv15 += isv
(redondear cada acumulado a 2 decimales en cada paso)
```

- **FIS-ISV-01** — Con ISV incluido, el impuesto DEBE calcularse como **diferencia** entre monto y
  base redondeada, no como `base × tasa`: así `base + ISV` da exactamente lo cobrado.
- **FIS-ISV-02** — Invariante: `importeExento + importeExonerado + importeGravado15 + isv15 +
  importeGravado18 + isv18 == total` (al centavo).
- **FIS-ISV-03** — Si el total de la transacción difiere de la suma de líneas por **ajustes al pie**
  (bono, descuento), la diferencia DEBE cargarse al importe exento para que el desglose cuadre con el
  total impreso. [NEGOCIO] Válido solo mientras los ajustes recaigan sobre lo exento; si alguna vez
  hay ajustes sobre lo gravado, hay que decidir el reparto **[CONFIRMAR]**.
- **FIS-ISV-04** — Moneda única `HNL`. Los campos `moneda` y `tipoCambio` PUEDEN existir para el
  futuro, pero no se usan.

### 7.2 Pie fiscal impreso

- **FIS-ISV-05** — El documento DEBE imprimir **siempre** estos renglones, **aunque vayan en cero**
  (requisito de la contadora, 29/09/2026), en este orden:
  1. Importe exento
  2. Importe exonerado
  3. Importe gravado 15 %
  4. ISV 15 %
  5. Importe gravado 18 %
  6. ISV 18 %
  7. Total

  La lista DEBE vivir en un solo lugar junto al cálculo del desglose.

---

## 8. Anulación

- **FIS-ANU-01** — Requiere el permiso **`fiscal_anular`** (por omisión solo administrador).
- **FIS-ANU-02** — Motivo **obligatorio** (4–250 caracteres). DEBE registrarse dónde quedó
  resguardada la copia física (`copiaFisicaResguardada`, `copiaFisicaUbicacion`).
- **FIS-ANU-03** — Plazo: solo **mientras no termine el mes calendario de la emisión**, comparando
  `fechaNegocio(emitidoEn)[0:7] == hoy[0:7]` (decisión del 06/11/2026; antes era solo el mismo día).
  Después, la corrección DEBE hacerse con nota de crédito o débito (§9).
- **FIS-ANU-04** — Anular **conserva el número**: el documento pasa a `estado='anulado'` con
  `anuladoEn`, `anuladoPor`, `anulacionMotivo`. Garantizado por
  `CHECK (estado <> 'anulado' OR (anuladoEn, anuladoPor, anulacionMotivo NOT NULL))`.
- **FIS-ANU-05** — No se anula dos veces.
- **FIS-ANU-06** — Un documento con **notas vigentes** NO DEBE anularse: primero se anulan las notas.
- **FIS-ANU-07** — La transacción amparada **no se borra**, pero desde la anulación DEBE dejar de
  contar en caja, inventario, reportes operativos, pagos pendientes y cuentas por cobrar. La fuente
  de verdad DEBE ser el estado del documento (un filtro reutilizable tipo
  `NOT fiscalDocument.estado = 'anulado'`), no una columna copiada en la transacción.
- **FIS-ANU-08** — Si la transacción movió cajas ya **cerradas**, la anulación PUEDE seguir, pero
  DEBE: no tocar el arqueo firmado, recalcular el saldo y anotar en la caja quién, cuándo, qué
  documento, el motivo y el saldo antes/después.
- **FIS-ANU-09** [NEGOCIO] — Una venta a crédito con abonos registrados NO DEBE anularse hasta
  eliminar los abonos.
- **FIS-ANU-10** — Anular una nota NO mueve caja (la nota no ampara transacción) y devuelve su
  monto al saldo acreditable del documento original.
- **FIS-ANU-11** — El documento anulado se reimprime con un rótulo visible **`ANULADO`** y su motivo,
  y sigue apareciendo en el libro (§10).

---

## 9. Notas de crédito y débito

- **FIS-NOT-01** — Requiere el permiso **`fiscal_nota`** (por omisión solo administrador: una nota de
  crédito rebaja un ingreso ya declarado).
- **FIS-NOT-02** — Una nota **no ampara una transacción**: referencia al documento que corrige
  (`documentoOrigenId`, autorrelación `ON DELETE RESTRICT`). `CHECK` obligatorio: *o* exactamente una
  transacción y ningún documento de origen, *o* ninguna transacción y un documento de origen.
- **FIS-NOT-03** — Motivo obligatorio (4–250), también por `CHECK`; y `documentoOrigenId <> id`.
- **FIS-NOT-04** — Monto en **positivo** (> 0), redondeado a 2 decimales. Se guarda y se imprime en
  positivo; el signo se aplica **solo** al sumar el libro (`crédito = −1`, `débito = +1`).
- **FIS-NOT-05** — NO DEBE emitirse una nota sobre otra nota, ni sobre un documento anulado.
- **FIS-NOT-06** — Techo de la nota de crédito: `saldo = total + Σ débitos vigentes − Σ créditos
  vigentes` (las notas anuladas no cuentan). `monto ≤ saldo`. La nota de débito no tiene techo.
- **FIS-NOT-07** — Las validaciones de saldo DEBEN hacerse **dentro** de la transacción, después de
  tomar el bloqueo del CAI: si no, dos notas simultáneas pasarían ambas y acreditarían de más.
- **FIS-NOT-08** — Serie propia: el correlativo sale del CAI de `nota_credito` / `nota_debito` con la
  misma función de toma de correlativo (FIS-NUM-08).
- **FIS-NOT-09** — Fecha de operación de la nota = fecha de emisión (hoy).
- **FIS-NOT-10** — Snapshot de la nota: hereda empresa y cliente **del snapshot del documento
  original** (no los datos vivos), y lleva una sola línea: concepto = motivo, valor = monto,
  descripción "Sobre <tipo> No. <número>".
- **FIS-NOT-11** — La nota impresa DEBE decir **qué documento modifica**: tipo, número y fecha de
  emisión del original, y el motivo.
- **FIS-NOT-12** — Desglose proporcional `desgloseNota(origen, monto)` (normativo):

  ```
  si origen.total <= 0: todo el monto a exento
  aportes = [exento, exonerado, r(grav15 + isv15), r(grav18 + isv18)]
  mayor   = índice del aporte más grande
  ratio   = monto / origen.total
  partes[i] = r(aportes[i] * ratio)          para i != mayor
  partes[mayor] = r(monto − Σ otras partes)  # el mayor absorbe el centavo
  base15 = r(partes[2] / 1.15); isv15 = r(partes[2] − base15)
  base18 = r(partes[3] / 1.18); isv18 = r(partes[3] − base18)
  ```
  Invariante: la suma del desglose de la nota == monto exacto.
- **FIS-NOT-13** — La nota NO modifica el documento original, la transacción ni el inventario. Un
  movimiento físico asociado (p. ej. devolución) se registra aparte.

---

## 10. Reportes fiscales

### 10.1 Libro de compras / libro de ventas

- **FIS-LIB-01** — Libro de compras = documentos `boleta_compra`; libro de ventas = `factura`.
  Las **notas entran al libro del documento que corrigen**, no por su propio tipo.
- **FIS-LIB-02** — Filtrado y orden por **fecha de emisión** (en fecha de negocio), luego por
  correlativo. La fecha de operación va en columna aparte. Por omisión, el mes en curso.
- **FIS-LIB-03** — El filtrado por fecha de emisión DEBE convertir el instante a fecha de negocio
  (consultar con un día de margen y recortar con la conversión), para que un documento emitido a las
  19:00 de Honduras no caiga en el día siguiente.
- **FIS-LIB-04** — Los **anulados aparecen y no suman**: su monto se informa en un total aparte
  ("Anulado (no suma)") y, al exportar, en una columna aparte (las columnas de importes van en 0).
- **FIS-LIB-05** — Montos de notas de crédito salen **negativos** en el libro.
- **FIS-LIB-06** — Totales: documentos, anulados, exento, exonerado, gravado 15, ISV 15, gravado 18,
  ISV 18, total, total anulado.
- **FIS-LIB-07** — **Detección de huecos** por CAI: entre el menor y el mayor correlativo del
  período, reportar cada rango faltante (`desde`, `hasta`, `cantidad`). Es un aviso, no
  necesariamente un error (p. ej. hoja de talonario dañada).
- **FIS-LIB-08** — Columnas mínimas de exportación, en este orden: Fecha emisión, Número, Tipo, CAI,
  Estado, Modifica, Motivo de la nota, Fecha operación, Control interno, Cliente, RTN, Sucursal,
  Exento, Exonerado, Gravado 15%, ISV 15%, Gravado 18%, ISV 18%, Total, Anulado, Motivo anulación,
  Emitido por.
- **FIS-LIB-09** — Exportación a CSV y Excel: montos como **número** (sin `L` ni separador de miles),
  CSV con BOM y protección contra inyección de fórmulas; Excel con una hoja por tabla (Totales
  primero) y encabezado fijo.

### 10.2 Pendientes de emitir

- **FIS-PEN-01** — Lista transacciones del período **sin documento fiscal** (compras, ventas,
  servicios), con fecha, origen, control interno, cliente, sucursal, total y **días sin emitir**
  (`hoy − fecha de operación`, mínimo 0). Ordenado por antigüedad.
- **FIS-PEN-02** — PUEDE filtrarse por sucursal (el libro no: el CAI es de la empresa).

### 10.3 Estado del CAI

- **FIS-EST-01** — Por CAI: total, usados, disponibles, % usado, próximo número, días para vencer,
  alertas y motivo de no emisión, todo derivado con `evaluarCai`.

- **FIS-REP-01** — Los reportes fiscales son insumo de la contadora, **no** una declaración ante el
  SAR. Requieren permiso de reportes.

---

## 11. Impresión

- **FIS-IMP-01** — Sin documento emitido, el papel DEBE decir **"Comprobante interno — no es
  documento fiscal"** y NO DEBE llevar ningún CAI.
- **FIS-IMP-02** — Con documento emitido, el papel DEBE llevar: número fiscal (encabezando),
  tipo de documento, CAI, **rango autorizado** (desde–hasta, 8 dígitos), **fecha límite de
  emisión**, fecha de emisión y fecha de operación, datos de la empresa con RTN, datos del cliente
  con RTN, líneas, el pie fiscal de FIS-ISV-05, y el correlativo interno rotulado aparte.
- **FIS-IMP-03** — El CAI impreso DEBE ser el del snapshot (el vigente al emitir), nunca el activo
  hoy ni datos fiscales globales de la empresa.
- **FIS-IMP-04** — **Bloque del adquiriente exonerado**: en factura y boleta de compra sale
  **siempre**, con raya donde falte un dato: No. orden de compra exenta, No. constancia de registro
  de exonerado, No. registro de la SAG. En comprobantes internos y notas, solo si hay algún dato.
  - La **constancia** y el **registro SAG** son del **cliente** (se registran una vez).
  - La **orden de compra exenta** es de la **operación** (se captura al emitir, se guarda en el
    documento).
- **FIS-IMP-05** — Copias: en A4, dos hojas en **un solo trabajo** de impresión ("Original — Cliente"
  y "Copia — Control interno"); en papel continuo, una hoja ("Original: Cliente · Copia: Control
  interno"). Los formatos son el **mismo documento**: cambiar de formato no emite nada.
- **FIS-IMP-06** — Cada impresión de un documento emitido DEBE registrarse en bitácora
  (`reimpresion`, con el formato). Si la bitácora falla, la impresión NO DEBE fallar.
- **FIS-IMP-07** — Las páginas de impresión DEBEN exigir el permiso del módulo de la transacción.
- **FIS-IMP-08** — Un dato desconocido se imprime con guion, no con cero (un cero afirma algo
  falso). La excepción es el pie fiscal (FIS-ISV-05), que va siempre en cero.

---

## 12. Bitácora y permisos

### 12.1 Bitácora (`FiscalAuditLog`)

- **FIS-AUD-01** — Acciones mínimas: `emision`, `anulacion`, `nota`, `reimpresion`, `cai_alta`,
  `cai_cambio`. Cada entrada: acción, documento (si aplica), CAI (si aplica), usuario, detalle JSON,
  fecha.
- **FIS-AUD-02** — La bitácora NO DEBE tener llaves foráneas ni borrarse en cascada: tiene que
  sobrevivir a lo que menciona.
- **FIS-AUD-03** — La entrada de emisión/anulación/nota DEBE escribirse **en la misma transacción**
  que la operación. La de reimpresión es best-effort (FIS-IMP-06).

### 12.2 Permisos

| Permiso | Por omisión | Para qué |
| --- | --- | --- |
| `fiscal_emitir` | editor (+admin) | Emitir documentos. |
| `fiscal_anular` | solo admin | Anular documentos. |
| `fiscal_nota` | solo admin | Emitir notas de crédito/débito. |

- **FIS-PER-01** — Los permisos DEBEN comprobarse **en el servidor** (403). La interfaz NO DEBERÍA
  esconder el botón: el control es el servidor.
- **FIS-PER-02** — Los permisos DEBEN ser configurables por rol.

---

## 13. Constraints de base de datos (mínimo obligatorio)

```sql
-- CAI
CHECK ("rangoDesde" >= 1 AND "rangoHasta" >= "rangoDesde")
CHECK ("ultimoCorrelativo" >= 0 AND "ultimoCorrelativo" <= "rangoHasta")
UNIQUE ("codigo")
UNIQUE ("tipoDocumento") WHERE "estado" = 'activo'          -- índice parcial

-- Documento
UNIQUE ("numeroCompleto")
UNIQUE ("caiId", "correlativo")
UNIQUE ("purchaseTransactionId"); UNIQUE ("saleTransactionId"); UNIQUE ("grindingServiceId")
CHECK (  (exactamente una transacción AND "documentoOrigenId" IS NULL)
      OR (ninguna transacción AND "documentoOrigenId" IS NOT NULL) )
CHECK ("documentoOrigenId" IS NULL OR ("notaMotivo" IS NOT NULL AND "documentoOrigenId" <> "id"))
CHECK ("estado" <> 'anulado' OR ("anuladoEn" IS NOT NULL AND "anuladoPor" IS NOT NULL
                                 AND "anulacionMotivo" IS NOT NULL))
FK caiId, *TransactionId, documentoOrigenId  → ON DELETE RESTRICT

-- Bitácora: sin FKs
```

Los `CHECK` comprueban la **forma** (qué columnas están llenas), no el tipo de documento: así el
catálogo de tipos sigue en código y agregar un tipo no exige migración.

---

## 14. Casos de prueba de referencia

Valores exactos que una implementación correcta DEBE reproducir.

### 14.1 Número fiscal
| Entrada (EEE, PPP, TT, correlativo) | Salida |
| --- | --- |
| `1`, `1`, `1`, `123` | `001-001-01-00000123` |
| `001`, `002`, `04`, `1` | `001-002-04-00000001` |

### 14.2 `evaluarCai`
| CAI | hoy | Resultado esperado |
| --- | --- | --- |
| rango 1–500, último 0, activo, límite 2027-12-31 | 2026-12-06 | usados 0, disponibles 500, siguiente 1, puedeEmitir |
| rango 101–200, último **0** | — | usados 0, siguiente **101** |
| rango 1–500, último 400, alerta 80 % | — | porcentaje 80, `alertaRango = true` |
| rango 1–500, último 500 | — | agotado, siguiente `null`, motivo "rango … agotado" |
| límite 2026-12-06 | 2026-12-06 | diasParaVencer 0, **no** vencido, puede emitir |
| límite 2026-12-05 | 2026-12-06 | vencido, motivo "fecha límite … ya pasó" |
| estado inactivo y además vencido | — | motivo "El CAI está inactivo." (el orden importa) |

### 14.3 ISV
| Líneas | Desglose esperado |
| --- | --- |
| `115.00` GRAVADO_15, ISV incluido | gravado15 100.00, isv15 15.00, total 115.00 |
| `100.00` GRAVADO_15, ISV incluido | gravado15 86.96, isv15 13.04, total 100.00 |
| `100.00` GRAVADO_15, sin incluir | gravado15 100.00, isv15 15.00, total 115.00 |
| `500.00` EXENTO + `200.00` EXONERADO | exento 500, exonerado 200, total 700 |
| líneas exentas que suman 1000, total transacción 1050 (bono 50) | exento 1050, total 1050 |

### 14.4 Notas
| Original | Nota | Esperado |
| --- | --- | --- |
| gravado15 100, isv15 15, total 115 | crédito 57.50 | gravado15 50.00, isv15 7.50, total 57.50 |
| exento 100, gravado15 100, isv15 15, total 215 | crédito 50.00 | exento 23.26, gravado15 23.25, isv15 3.49 (suma 50.00) |
| total 1000, crédito vigente 400, débito vigente 100 | crédito 701 | **rechazo**: techo 700.00 |
| total 1000, crédito 400 **anulado** | crédito 1000 | aceptado (la anulada no cuenta) |
| cualquier nota como origen | cualquiera | rechazo "nota sobre otra nota" |

### 14.5 Plazo de anulación (zona `America/Tegucigalpa`)
| Emitido (instante) | hoy | ¿Anulable? |
| --- | --- | --- |
| 2026-11-05 10:00 local | 2026-11-30 | sí |
| 2026-11-05 10:00 local | 2026-12-01 | no → nota |
| 2026-11-30 19:00 local (= 2026-12-01 01:00 UTC) | 2026-11-30 | sí (es del mes 11) |

### 14.6 Huecos del libro
| Correlativos del período (mismo CAI) | Huecos |
| --- | --- |
| 1, 2, 5, 6 | `3–4`, cantidad 2 |
| 10, 11, 12 | ninguno |

### 14.7 Concurrencia
- Dos emisiones simultáneas sobre el mismo CAI en modo SISTEMA → números consecutivos distintos,
  ningún hueco.
- Una emisión que falla después de tomar el número → el contador no avanza; la siguiente recibe ese
  mismo número.
- Dos notas de crédito simultáneas por el saldo completo → una pasa, la otra se rechaza por techo.

---

## 15. Lista de verificación (auditoría rápida)

- [ ] Catálogo cerrado de tipos y clasificaciones; mapa explícito origen → tipo. (CAT-01..03)
- [ ] Códigos, rangos, fecha límite y `TT` en configuración del CAI, no en código. (P-05, CAT-03)
- [ ] Un CAI activo por tipo, garantizado por índice parcial. (CAI-01)
- [ ] Agotado/vencido derivados en cada lectura, en fecha de negocio. (CAI-08, P-04)
- [ ] CAI con documentos: numeración inmutable, no borrable. (CAI-04, CAI-06)
- [ ] Correlativo con `SELECT … FOR UPDATE` en la misma transacción; sin secuencias ni `MAX+1`. (NUM-03, NUM-04)
- [ ] `UNIQUE(numeroCompleto)` y `UNIQUE(caiId, correlativo)`. (NUM-02)
- [ ] Talonario: número validado contra el rango y contra usados; contador al máximo. (NUM-06, NUM-07)
- [ ] Fecha de emisión = hoy, no editable; fecha de operación aparte. (EMI-07)
- [ ] Snapshot completo con el CAI del momento; reimpresión solo desde snapshot. (SNP-01, SNP-02)
- [ ] Transacción documentada no editable ni borrable (app + `RESTRICT`). (BLQ-01, BLQ-02)
- [ ] ISV incluido calculado por diferencia; desglose cuadra al centavo. (ISV-01, ISV-02)
- [ ] Pie fiscal con los siete renglones aunque vayan en cero. (ISV-05)
- [ ] Anulación: permiso propio, motivo, dentro del mes, conserva número, no con notas vigentes. (ANU-*)
- [ ] Transacciones anuladas excluidas de caja, inventario, reportes y cobros. (ANU-07)
- [ ] Notas: serie propia, motivo, positivo, techo validado dentro del bloqueo, prorrateo exacto. (NOT-*)
- [ ] Libro por fecha de emisión; anulados visibles sin sumar; notas con signo en el libro del original; huecos detectados. (LIB-*)
- [ ] Papel sin documento rotulado "no es documento fiscal" y sin CAI. (IMP-01)
- [ ] Bitácora sin FKs, en la misma transacción; reimpresiones registradas. (AUD-*)
- [ ] Permisos `fiscal_emitir`, `fiscal_anular`, `fiscal_nota` comprobados en el servidor. (PER-*)

---

## 16. Fuera de alcance y pendientes de confirmar

| Tema | Estado |
| --- | --- |
| Retenciones IHCAFE | Fuera de alcance (27/09/2026). Si se incluyen, cambian el total impreso. |
| Guía de remisión | Fuera de alcance: requiere modelar traslados entre bodegas. |
| Factura en otra moneda | No soportado; todo en `HNL`. |
| Un documento para varias transacciones | No soportado (decisión 27/09/2026). |
| Declaraciones ante el SAR | No; los reportes son insumo para la contadora. |
| **[CONFIRMAR]** Tipo y código `TT` de la boleta de compra y de las notas | Pendiente con la contadora. |
| **[CONFIRMAR]** Si una boleta de compra se corrige con nota de crédito u otro mecanismo | El sistema lo permite; falta confirmar que sea lo correcto ante el SAR. |
| **[CONFIRMAR]** Leyendas y formato exactos que exige el SAR en el impreso | Pendiente. |
| **[CONFIRMAR]** Reparto de ajustes al pie sobre importes gravados | Hoy no existe el caso (FIS-ISV-03). |

---

## 17. Desviaciones conocidas de C-Control respecto a este estándar

Detectadas el 06/12/2026 al extraer este estándar. **Siguen sin corregir.** Este documento describe
el comportamiento correcto; donde el código o la documentación vieja dicen otra cosa, manda este
documento.

| # | Dónde | Qué pasa | Regla que incumple | Corrección |
| --- | --- | --- | --- | --- |
| D-01 | `lib/validations.ts`, `updateFiscalCaiSchema` | Las expresiones regulares de `codigoEstablecimiento`, `codigoPuntoEmision` y `codigoTipoDocumento` son `/^d{3}$/` y `/^d{2}$/`, sin la barra invertida. Al **editar** un CAI rechazan códigos válidos como `"001"` y aceptan el texto `"ddd"`. El alta (`createFiscalCaiSchema`) está bien. | §4.1 (validación de los códigos: exactamente 3 o 2 dígitos) | Usar `/^\d{3}$/` y `/^\d{2}$/`, como en el alta. |
| D-02 | `docs/facturacion-fiscal.md` §7 y §9 | Dice que solo se puede anular **el mismo día** de la emisión. El código permite anular durante **todo el mes** de la emisión (decisión del 06/11/2026). | FIS-ANU-03 | Actualizar el documento: "dentro del mes de la emisión". |
| D-03 | `DOCUMENTACION.md` §10.3, "Anulación y bloqueo" | Un punto dice que anular **exige abiertas** las cajas que movía la transacción; otro, que se puede anular con la caja ya cerrada y queda anotado. El código hace lo segundo. | FIS-ANU-08 | Quitar la frase "Anular exige abiertas las cajas…". |
| D-04 | `prisma/schema.prisma`, comentario de `FiscalAuditLog.accion` | El comentario enumera `emision \| anulacion \| reimpresion \| cai_alta \| cai_cambio`, pero el código también escribe `nota`. | FIS-AUD-01 | Agregar `nota` al comentario. |

Al auditar C-Control con este estándar, reporta estas desviaciones como **conocidas** (por su
identificador `D-xx`) y no como hallazgos nuevos.

---

## Anexo A. Referencia a la implementación de C-Control

| Área | Archivo |
| --- | --- |
| Catálogos, ISV, número, `evaluarCai`, plazo, notas | `lib/fiscal.ts` |
| DTO del CAI con estado derivado | `lib/fiscal-cai.ts` |
| Emisión, notas, anulación, bloqueo, bitácora | `lib/fiscal-document.ts` |
| Exclusión de anuladas en consultas | `lib/anuladas.ts` |
| Libros, pendientes, huecos, columnas CSV | `lib/fiscal-reports.ts` |
| Armado del documento y snapshot | `lib/build-invoice.ts` |
| Impreso | `components/invoice-a4.tsx` |
| Validaciones de entrada | `lib/validations.ts` |
| Fecha de negocio | `lib/business-date.ts` |
| Permisos | `lib/modules.ts` |
| API | `app/api/fiscal-cais/*`, `app/api/fiscal-documents/*`, `app/api/reports/fiscal/*` |
| Esquema y constraints | `prisma/schema.prisma`, `prisma/migrations/20260927000000_add_fiscal_base`, `20260929000000_add_fiscal_notas`, `20260930000000_add_adquiriente_exonerado` |
| Pruebas | `tests/lib/fiscal*.test.ts`, `tests/integration/fiscal-*.test.ts` |
