# Sistema para Verdulería — Módulo de facturación fiscal (SAR)

Especificación de la facturación fiscal según `estandar-fiscal.md`. El módulo es **opcional**: todavía no se sabe si el cliente va a facturar con el sistema o por aparte. Por eso todo depende de un interruptor que maneja el administrador. Apagado, el sistema funciona exactamente igual que sin este módulo.

> Etapa 1 implementada. Las decisiones de la sección 9 se tomaron por defecto; las de la sección 10 hay que confirmarlas con la contadora antes de encender la facturación en producción.

Las reglas se citan por su identificador del estándar (`FIS-…`). Donde este sistema se aparta del estándar, se dice en la sección 8.

---

## 1. Alcance y etapas

**Etapa 1 — Base y facturación de ventas.** Se implementa entera y al terminar se detiene el trabajo para revisión.

- Interruptor de facturación fiscal y su configuración: datos del emisor, cuándo se emite, quién emite y el ISV por omisión
- Clasificación de ISV por producto; datos de adquiriente exonerado en el cliente
- CAI: alta, corrección, activación y desactivación, con su estado derivado y alertas
- Emisión de la factura de una venta (automática al cobrar o a pedido), con vista previa del próximo número
- Factura impresa en 80 mm y reimpresión desde el snapshot; comprobante interno rotulado como no fiscal
- Anulación de una venta facturada dentro del mes de emisión
- Pendientes de emitir
- Bitácora fiscal

**Etapa 2 — Notas y libros.** No empezar hasta que se confirme la Etapa 1.

- Notas de crédito y débito (§9 del estándar) y su CAI
- Libro de ventas con huecos de numeración, anulados que no suman y notas con signo (§10.1)
- Exportación del libro a CSV (Excel requiere una librería: se decide entonces)
- Factura en A4 con original y copia en un solo trabajo de impresión (FIS-IMP-05)

**Fuera de alcance (no implementar):**

- **Compras y boleta de compra**: el proveedor entrega su propia factura y la compra solo anota su número (decisión del 20/12/2026)
- Facturación sin conexión: el número fiscal exige el bloqueo del CAI en el servidor
- Guía de remisión, moneda extranjera, retenciones, varias ventas en una factura
- Declaraciones ante el SAR: los reportes son insumo de la contadora

---

## 2. El interruptor

`ConfiguracionFiscal.facturacionActiva`, falso por omisión. Lo cambia solo el administrador en `/fiscal`.

| | Apagada | Encendida |
| --- | --- | --- |
| Caja | Comprobante interno, como hoy | Factura (automática o a pedido, sección 3) |
| Productos y clientes | Los campos fiscales no se ven, pero se conservan | Campo de ISV en el producto; constancia de exonerado y registro SAG en el cliente |
| Emisión | Rechazada (`FISCAL_DESACTIVADA`) | Según el CAI activo |
| Pendientes de emitir | No hay | Ventas sin factura desde el último encendido |
| Facturas ya emitidas | Se ven, se reimprimen y se anulan con sus reglas | Igual |

- **Encender** exige razón social, RTN y dirección del emisor. Se puede encender sin CAI: las ventas quedan pendientes y se avisa arriba de las pantallas fiscales.
- **Apagar** nunca borra ni oculta lo emitido. Una venta con factura sigue sujeta al plazo de anulación (FIS-ANU-03) aunque la facturación esté apagada.
- `activadaEn` guarda el último encendido. Las ventas cobradas antes no cuentan como pendientes: eran de un período en que el sistema no facturaba.
- Cada cambio de la configuración queda en la bitácora (`configuracion`) con el valor anterior y el nuevo.

---

## 3. Cuándo se emite

`ConfiguracionFiscal.modoEmision`:

- **`AUTOMATICA`** (por omisión): al cobrar una venta con conexión, el servidor registra la venta y después, en otra transacción, emite su factura. Si la emisión falla (sin CAI, vencido, agotado, CAI de talonario, sin permiso), la venta **queda registrada igual** y pendiente, y el diálogo de la caja muestra el motivo (FIS-PRV-03).
- **`A_PEDIDO`**: la venta sale con comprobante interno. El diálogo de la caja y el detalle de la venta ofrecen "Emitir factura".
- **Ventas sin conexión**: nunca se facturan al sincronizar, porque el cliente ya se llevó el comprobante interno. Quedan en pendientes.

**Quién emite** (`fiscal_emitir`, FIS-PER-02): el administrador siempre; el empleado de caja si `cajeroPuedeEmitir` (por omisión, sí), y solo ventas de su sucursal. **Anular** sigue siendo solo del administrador (`fiscal_anular`). Los permisos se comprueban en el servidor (FIS-PER-01).

**A nombre de quién**: si la venta tiene cliente, la factura sale a su nombre, con su RTN y sus datos de exonerado. Si no tiene, al emitir a pedido se puede escribir un nombre y un RTN; si no se escribe nada, sale a "Consumidor final". La emisión automática usa siempre el cliente de la venta: para facturar con RTN de forma automática, hay que elegir al cliente en la caja.

---

## 4. Reglas que aplica (Etapa 1)

| Área | Reglas | Dónde |
| --- | --- | --- |
| Catálogos | FIS-CAT-01..04: tipos `factura`, `nota_credito`, `nota_debito` como texto; mapa explícito `venta → factura`; clasificaciones `EXENTO`, `EXONERADO`, `GRAVADO_15`, `GRAVADO_18` | `lib/fiscal/catalogos.ts` |
| CAI | FIS-CAI-01..11: uno activo por tipo, alta que desactiva el anterior, numeración fija con documentos, contador reiniciado al corregir, sin borrado, estado derivado en cada lectura, número de muestra antes de guardar | `app/(dashboard)/fiscal/actions.ts`, `lib/fiscal/calculos.ts` |
| Número | FIS-NUM-01..09: `EEE-PPP-TT-CCCCCCCC`; correlativo tomado con `SELECT … FOR UPDATE` en la misma transacción; talonario validado contra el rango y los usados; contador al máximo | `lib/fiscal/emitir.ts` |
| Emisión | FIS-EMI-01..11, FIS-SNP-01..05, FIS-PRV-01..03 | `lib/fiscal/emitir.ts`, `lib/fiscal/factura.ts` |
| ISV | FIS-ISV-01..05: ISV incluido calculado por diferencia, desglose al centavo (también por `CHECK`), siete renglones del pie siempre | `lib/fiscal/calculos.ts` |
| Bloqueo | FIS-BLQ-01..02: la venta no se edita (el sistema nunca editó ventas) y no se puede borrar con factura (`ON DELETE RESTRICT`) | migración |
| Anulación | FIS-ANU-01..05, 07, 08, 11 | `lib/ventas/anular.ts` |
| Impresión | FIS-IMP-01..04, 06..08 | `caja/_components/factura.tsx`, `comprobante.tsx` |
| Bitácora | FIS-AUD-01..03, más la acción `configuracion` | `lib/fiscal/bitacora.ts` |
| Estado del CAI | FIS-EST-01 | `/fiscal/cai` |
| Pendientes | FIS-PEN-01 | `/fiscal/pendientes` |

### 4.1 ISV de este negocio [NEGOCIO]

Reemplaza a FIS-CAT-05 y FIS-CAT-06 de C-Control:

- Las frutas y verduras frescas son **exentas** (`EXENTO`, la clasificación por omisión). Lo procesado o envasado que pague ISV (snacks, bebidas) se marca `GRAVADO_15` en el producto. **[CONFIRMAR]** la lista con la contadora.
- Los precios de góndola **incluyen** el ISV: todas las líneas se facturan con ISV incluido y la factura separa la base del impuesto.
- La clasificación que vale es la del producto **al emitir**, y queda congelada en el snapshot.
- No hay ajustes al pie: el total de la venta es la suma de las líneas. FIS-ISV-03 queda implementada por si eso cambia.

---

## 5. Cambios de schema

Migración `20261220120000_fiscal_etapa1`:

- `ConfiguracionFiscal`: una sola fila (`CHECK id = 1`).
- `Cai`, `DocumentoFiscal` y `BitacoraFiscal`, como en el estándar §4.1, §6.2 y §12.1. La bitácora no tiene llaves foráneas.
- `Producto.clasificacionFiscal` (nulo = el por omisión); `Cliente.constanciaExonerado` y `Cliente.registroSag`.
- `CHECK` del estándar §13: rango, contador, códigos de 3/3/2 dígitos, anulado con quién, cuándo y por qué, y desglose igual al total.
- **Un CAI activo por tipo**: Prisma no modela índices parciales, así que se usa `Cai.tipoActivo`, único y lleno solo mientras el CAI está activo (`CHECK`). Equivale al `UNIQUE (tipoDocumento) WHERE estado = 'activo'` del estándar.
- **Etapa 1**: `CHECK ("ventaId" IS NOT NULL)`. La Etapa 2 lo reemplaza por "venta *o* documento de origen" para las notas.

---

## 6. Pantallas

- **`/fiscal`** (solo administrador, grupo Administración): estado del interruptor, cuándo se emite, si el cajero emite, ISV por omisión y datos del emisor.
- **`/fiscal/cai`**: CAI con tipo, código, rango, usados/total, próximo número, fecha límite y alertas (vencido, agotado, por vencer, rango al X %). Activar y desactivar. Alta en `/fiscal/cai/nuevo` y corrección en `/fiscal/cai/[id]`, con el primer y el último número tal como saldrán impresos.
- **`/fiscal/pendientes`**: ventas vigentes sin factura del mes elegido, con los días sin emitir, ordenadas de la más vieja a la más nueva. Cada fila lleva al detalle de la venta.
- **Caja**: el diálogo de "Venta registrada" muestra el número de factura, el motivo si quedó pendiente, o "Emitir factura" (a pedido), con la vista previa, el número de talonario, el adquiriente y la orden de compra exenta.
- **Detalle de la venta**: la factura en lugar del comprobante, "Emitir factura" si no tiene, anulación con la copia física y aviso si ya pasó el mes. Cada impresión de una factura queda en la bitácora (`reimpresion`), sin frenar la impresión si eso falla.
- **Ventas del día**: el número de factura junto al estado.

---

## 7. Criterios de aceptación (Etapa 1)

- [x] Con la facturación apagada, cobrar, imprimir y anular funcionan igual que antes, y el comprobante dice "Comprobante interno — no es documento fiscal".
- [x] Encender sin razón social, RTN o dirección se rechaza con el campo marcado.
- [x] Apagar no oculta las facturas emitidas: se ven y se reimprimen igual.
- [x] Los casos de `estandar-fiscal.md` §14.1, §14.2, §14.3 y §14.5 dan los valores exactos.
- [x] Seis emisiones simultáneas sobre el mismo CAI salen con números consecutivos, sin huecos ni repetidos (§14.7).
- [x] Una emisión que falla después de tomar el número no mueve el contador.
- [x] Talonario: sin número, fuera de rango o ya usado se rechaza; un número salteado deja el contador en el mayor.
- [x] Con el rango agotado o el CAI vencido no se emite, y el motivo es el de FIS-CAI-11.
- [x] La base rechaza un segundo CAI activo del mismo tipo y un contador fuera del rango.
- [x] El desglose guardado suma el total al centavo.
- [x] La vista previa no consume números.
- [x] Modo a pedido: la venta sale sin factura y ofrece emitirla. Cajero sin permiso: 403.
- [x] Anular una venta facturada exige la copia física; si falta, no se anula nada. Anulada, la factura conserva su número.
- [x] Una factura del mes anterior no se anula (`FUERA_DE_PLAZO`).
- [x] La base impide borrar una venta con factura.
- [x] Emisión y anulación quedan en la bitácora en la misma transacción.
- [ ] Probado en el navegador de punta a punta: caja en los dos modos, impresión en la impresora de 80 mm, alta de CAI.
- [x] Typecheck y lint sin errores.

---

## 8. Diferencias con el estándar

| Regla | Qué hace este sistema | Por qué |
| --- | --- | --- |
| FIS-CAI-01 | Columna única `tipoActivo` en vez de índice único parcial | Prisma no modela índices parciales y los borraría en la próxima migración |
| FIS-ANU-07 | La fuente de verdad para excluir una venta sigue siendo `Venta.anulada` | Caja, cierres, inventario y reportes ya filtran por ella. La venta y su factura se anulan siempre en la misma transacción, y no hay forma de anular una sin la otra |
| FIS-ANU-06, 09, 10 | No aplican todavía | No hay notas (Etapa 2). El fiado ya se revierte al anular |
| FIS-IMP-05 | Una sola hoja de 80 mm con "Original: Cliente · Copia: Control interno" | Es la impresora de la caja; el A4 queda para la Etapa 2 |
| FIS-NUM-10 | El correlativo interno es el número de venta (`V-000123`) | Ya existe y es una secuencia de la base |
| FIS-CAT-05/06 | Ver 4.1 | Son reglas de C-Control |

---

## 9. Decisiones tomadas por defecto

| Decisión | Valor por defecto | Si cambia |
| --- | --- | --- |
| Estado inicial | Apagada | — |
| Cuándo se emite | Automática al cobrar | `A_PEDIDO` en la configuración |
| El cajero emite | Sí | Apagarlo en la configuración |
| ISV por omisión | Exento | Cambiarlo en la configuración |
| Precios | Con ISV incluido | Agregar `isvIncluido` al producto |
| Ventas offline | No se facturan solas: quedan pendientes | Emitirlas al sincronizar |
| Adquiriente en modo automático | El cliente de la venta | Pedir nombre y RTN en la caja antes de cobrar |
| Venta cobrada antes de encender | No es pendiente, pero se puede facturar desde su detalle | Contarla como pendiente |
| Compras | Fuera de alcance | Boleta de compra con su propio CAI |
| Formato impreso | Ticket de 80 mm | A4 (Etapa 2) |
| Sello de la línea en la factura | (E) exento, (EXO) exonerado, (G) gravado | Columna de ISV por línea |
| Fecha de emisión en el papel | Fecha y hora | Solo la fecha |

---

## 10. Pendientes de confirmar con la contadora

- **[CONFIRMAR]** Código de tipo de documento `TT` de la factura (el formulario propone `01`) y el de las notas.
- **[CONFIRMAR]** Qué productos de la verdulería son gravados y cuáles exentos.
- **[CONFIRMAR]** Leyendas obligatorias del SAR en el impreso (por ejemplo, el total en letras o "La factura es beneficio de todos, exíjala").
- **[CONFIRMAR]** Si la factura a "Consumidor final" sin RTN es aceptable por encima de cierto monto.
- **[CONFIRMAR]** Si el plazo de anulación del mes calendario vale para este negocio, como en C-Control.

---

## 11. Convenciones

Las mismas de los demás módulos: TypeScript estricto, nombres en español, Conventional Commits (`feat(fiscal): ...`), sin librerías nuevas, pruebas que escriben datos solo contra la base de desarrollo, y **avisar antes del merge**: la migración se aplica en producción (`npm run db:deploy`) antes de que Vercel publique el código.
