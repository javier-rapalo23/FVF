# Sistema para Verdulería — Módulo de reportes

Especificación de los reportes del administrador: ventas, márgenes, stock, cuentas y resultado del período. Hoy `/reportes` es un placeholder, y es la pantalla a la que entra el administrador al iniciar sesión. Este módulo solo lee datos que ya existen, salvo un cambio: guardar el costo de cada línea de venta, que hoy no se guarda y sin el cual no se pueden calcular márgenes confiables.

> Etapas 1 y 2 implementadas. Las decisiones de la sección 9 se tomaron por defecto.

---

## 1. Alcance y etapas

**Etapa 1 — Ventas y márgenes.** Se implementa entera y al terminar se detiene el trabajo para revisión.

- Costo guardado en cada línea de venta, para márgenes que no cambian cuando cambia el costo del producto
- Tablero de `/reportes`: ventas, cantidad, ticket promedio y margen bruto del período, comparados con el período anterior
- Ventas por día, por método de pago, por canal y por sucursal
- Ventas y márgenes por producto y por categoría
- Exportación a CSV de ventas por producto

**Etapa 2 — Stock, cuentas y resultado.** No empezar hasta que se confirme que la Etapa 1 está validada.

- Valor del inventario, stock bajo, productos sin movimiento y mermas del período
- Cuentas por cobrar (fiado) y por pagar (proveedores), con antigüedad de la deuda
- Resultado del mes: ventas − costo de ventas − mermas − gastos

**Fuera de alcance (no implementar):**

- Librerías de gráficos: los gráficos se dibujan con SVG o CSS propios
- Reportes en PDF, envío por correo o programados
- ISV, libros fiscales y contabilidad
- Proyecciones, presupuestos o metas de venta
- Reportes para el empleado: todo el módulo es solo de administrador
- Comisiones o desempeño por cajero
- Recalcular el costo de ventas viejas con un costo distinto al que se guardó

---

## 2. Prerrequisitos

1. **Reutilizar lo ya existente:** `exigirAdministrador()` de `lib/acceso.ts`; `diaDelNegocio`, `inicioYFinDelDia`, `sumarDias`, `mesDelNegocio`, `diasDelMes` y `formatoMes` de `lib/fecha.ts`; `textoMonto` y `aDecimal` de `lib/calculos.ts`; `formatoMoneda`; `leerParametros` de `lib/listados.ts`; `resumenDeGastos` y `variacion` de `lib/gastos/resumen.ts`; `saldosDeClientes` y `saldosDeProveedores`; `lib/csv.ts` y la ruta de exportación de gastos como modelo.
2. **Costo en la línea de venta** (sección 4) antes de cualquier pantalla de márgenes.
3. **Ampliar el seed:** ventas de por lo menos tres días distintos, con productos con y sin costo, de dos sucursales y con distintos métodos de pago, para que el tablero y los márgenes tengan datos.

---

## 3. Reglas de negocio (Etapa 1)

### 3.1 Qué es una venta en los reportes

- Cuentan las ventas **no anuladas**. Una venta anulada después desaparece del reporte de su día: los reportes muestran el estado actual, no lo que se cerró en caja (eso lo muestra el historial de cierres).
- Se ubican por `Venta.fecha`, en el día del negocio de `America/Tegucigalpa`. Una venta offline cuenta en el día en que se cobró, no en el que se sincronizó.
- El fiado **cuenta como venta** el día en que se vendió. El cobro posterior (abono) no es venta: aparece en cuentas por cobrar (Etapa 2).
- El monto de una venta es `Venta.total`. El de una línea, `DetalleVenta.subtotal`.

### 3.2 Período y comparación

- Atajos: hoy, ayer, últimos 7 días, mes en curso (por defecto), mes anterior, y un rango libre de hasta 366 días.
- Filtro de sucursal: todas (por defecto) o una.
- El período anterior tiene la misma cantidad de días y termina el día antes del inicio. En "mes en curso" se compara contra los mismos días del mes anterior (del 1 al día de hoy), no contra el mes entero.
- En "mes anterior" se compara contra el mes entero que le precede.
- La variación se muestra en porcentaje con `variacion()` de gastos. Si el período anterior es 0, se muestra "—".

### 3.3 Costo y margen

- Al registrar una venta, cada línea guarda `costoUnitario` = `Producto.costoActual` en ese momento. Si el producto nunca se compró, queda nulo.
- Una venta offline toma el costo del momento en que se sincroniza: es el que el servidor conoce.
- `costo de la línea = cantidad × costoUnitario`. `margen = subtotal − costo`.
- Las líneas **sin costo** no entran en el margen ni en su porcentaje: se informan aparte ("L X en ventas sin costo registrado") para que no inflen el margen como si el costo fuera 0.
- `margen % = margen / ventas con costo`.
- El costo se toma en la misma unidad en que se vende (kilo, unidad o paquete), igual que hoy en compras.

### 3.4 Cálculo

- Todo se agrega en la base (`groupBy`, `aggregate` o `$queryRaw` con `GROUP BY`), nunca trayendo ventas una por una a memoria.
- Los días se agrupan con la zona horaria del negocio (`AT TIME ZONE 'America/Tegucigalpa'`), no en UTC.
- `Prisma.Decimal` en el servidor, strings en JSON, `formatoMoneda` en pantalla.

---

## 4. Cambios de schema (Etapa 1)

```prisma
model DetalleVenta {
  // ...
  /// Costo unitario del producto al momento de la venta. Nulo = sin costo registrado.
  costoUnitario Decimal? @db.Decimal(10, 2)
}
```

- `lib/ventas/registrar.ts` lo completa con `costoActual` del producto en la misma transacción que crea la venta.
- **Ventas que ya existen:** la migración las completa con el `costoActual` que tenga el producto al migrar. Es una aproximación (el costo pudo haber cambiado desde entonces) y queda anotada en la sección 9.
- Índice nuevo `@@index([fecha])` en `Venta` si el plan de consulta del tablero lo necesita con todas las sucursales (ya existe `[sucursalId, fecha]`).

---

## 5. Pantallas (Etapa 1)

Todas son server components de solo lectura, sin server actions. Los filtros viajan en la URL (`?desde=&hasta=&sucursal=`), así un reporte se puede guardar o compartir como enlace.

### 5.1 `/reportes` — tablero

- Barra de filtros: atajos de período, rango libre y sucursal.
- Cuatro indicadores con su variación contra el período anterior: **ventas**, **cantidad de ventas**, **ticket promedio** y **margen bruto** (monto y %).
- **Ventas por día:** barras, una por día del período (con más de 62 días, una por semana). Al pasar el cursor, el día, el monto y la cantidad.
- **Por método de pago** (efectivo, transferencia, tarjeta, fiado), **por canal** (local, pedido) y **por sucursal** (solo con "todas"): monto, cantidad y porcentaje del total.
- **Productos más vendidos:** los 10 primeros por monto, con enlace a la pantalla de productos.
- Estado vacío si el período no tiene ventas.

### 5.2 `/reportes/productos` — ventas y márgenes

- Mismos filtros, más categoría.
- Tabla por producto: producto, categoría, cantidad vendida con su unidad, ventas, costo, margen y margen %. Ordenable por cada columna; por defecto, por ventas.
- Los productos con líneas sin costo muestran "sin costo" y una etiqueta de aviso.
- Pestaña "Por categoría": las mismas columnas agrupadas por categoría, con el total.
- Botón "Exportar CSV" con las filas del filtro.

### 5.3 Navegación

- Pestañas en `/reportes`: "Resumen", "Productos" (y en la Etapa 2, "Stock", "Cuentas" y "Resultado").
- Se reemplaza el placeholder de `/reportes`.

### 5.4 Lógica de servidor

- `lib/reportes/periodo.ts`: lee y valida los filtros, resuelve los atajos y calcula el período anterior.
- `lib/reportes/ventas.ts`: totales, por día, por método, por canal y por sucursal.
- `lib/reportes/productos.ts`: ventas y márgenes por producto y por categoría.
- `app/api/reportes/productos/exportar/route.ts`: CSV, con la misma validación de sesión y rol que la exportación de gastos.

---

## 6. Etapa 2 — Stock, cuentas y resultado

No empezar hasta que se confirme la Etapa 1.

### 6.1 `/reportes/stock`

- **Valor del inventario** por sucursal y por categoría: Σ stock × `costoActual`, y Σ stock × precio minorista. Productos sin costo, aparte.
- **Stock bajo:** productos con stock por debajo de `stockMinimo`, por sucursal.
- **Sin movimiento:** productos activos con stock que no se vendieron en los últimos 30 días.
- **Mermas del período:** ajustes de tipo `MERMA`, con cantidad y valor a `costoActual`, por producto y por motivo.

### 6.2 `/reportes/cuentas`

- **Por cobrar:** clientes con saldo, ordenados por monto. Columnas: saldo, fecha del último abono y antigüedad.
- **Por pagar:** proveedores con saldo, con las mismas columnas.
- **Antigüedad:** los abonos y pagos cancelan primero los cargos más viejos; el saldo que queda se reparte en 0–30, 31–60 y más de 60 días según la fecha de su cargo.
- Totales arriba y enlace a la ficha de cada cliente o proveedor.

### 6.3 `/reportes/resultado`

Por mes (por defecto, el mes en curso), con la columna del mes anterior y la variación:

```
  Ventas
− Costo de ventas
= Margen bruto
− Mermas
− Gastos (por categoría, de resumenDeGastos)
= Resultado del mes
```

- Las ventas sin costo se informan aparte, igual que en 3.3.
- Un aviso indica que es un resultado de gestión, no contable: no incluye ISV ni depreciaciones.

---

## 7. Criterios de aceptación

**Etapa 1**

- [x] Una venta nueva guarda el costo actual del producto en cada línea; uno sin compras queda sin costo.
- [x] Cambiar el costo de un producto con una compra nueva no cambia el margen de ventas anteriores.
- [x] El total de ventas del tablero coincide con la suma de `Venta.total` no anuladas del período y la sucursal.
- [x] Una venta anulada no suma en ningún reporte.
- [x] Una venta de las 23:30 hora local cuenta en ese día, no en el siguiente.
- [x] La suma por método de pago, por canal y por sucursal da el total.
- [x] La variación compara contra un período de la misma duración; en "mes en curso", contra los mismos días del mes anterior.
- [x] Las ventas sin costo no inflan el margen y se informan aparte.
- [x] La suma por categoría coincide con la suma por producto.
- [ ] El CSV abre en Excel con tildes correctas y las mismas filas que el filtro.
- [x] El empleado no entra a `/reportes` ni a la exportación, ni llamando a la ruta directamente.
- [x] Un rango de más de 366 días o con fechas inválidas se rechaza con un mensaje.
- [x] Typecheck y lint sin errores.

**Etapa 2**

- [x] El valor del inventario coincide con Σ stock × costo de los productos con costo.
- [x] El total por cobrar coincide con la suma de saldos de clientes; el total por pagar, con la de proveedores.
- [x] La antigüedad suma el saldo de cada cliente y proveedor.
- [x] Los gastos del resultado coinciden con el resumen de gastos del mismo mes.
- [x] Typecheck y lint sin errores.

---

## 8. Convenciones

- TypeScript estricto, nombres en español y Conventional Commits (`feat(reportes): ...`).
- Sin librerías nuevas.
- Las pruebas que escriben datos corren contra la base de desarrollo, nunca contra la de producción en Railway.
- Al terminar cada etapa, no hacer commit sin confirmación, e informar qué se probó de punta a punta, qué no se pudo probar y qué decisiones se tomaron fuera de esta especificación.
- **Migraciones:** avisar antes del merge de cualquier PR con migración. La base de producción tiene que migrarse (`npm run db:deploy`) antes de que Vercel publique el código.

---

## 9. Decisiones tomadas por defecto

| Decisión | Valor por defecto | Si cambia |
| --- | --- | --- |
| Costo de una venta | El `costoActual` del producto al vender | Costo promedio ponderado: calcularlo en compras y guardarlo igual |
| Costo de ventas anteriores a este módulo | El `costoActual` al migrar (aproximado) | Dejarlas sin costo |
| Venta anulada | Desaparece del reporte de su día | Mostrarla como devolución el día de la anulación |
| Fiado | Cuenta como venta el día en que se vendió | Contarlo cuando se cobra |
| Día de una venta offline | El del cobro en el dispositivo | El de la sincronización |
| Período por defecto | Mes en curso | Hoy o últimos 7 días |
| Comparación | Período anterior de igual duración | Mismo período del año anterior |
| Rango máximo | 366 días | Cambiar el tope en `periodo.ts` |
| Mermas en el resultado | Valuadas al costo actual | Guardar el costo en `AjusteStock` al registrar la merma |
| Antigüedad de cuentas | Los pagos cancelan los cargos más viejos | Solo saldo y fecha del último movimiento |
| Gráficos | SVG/CSS propios | Una librería de gráficos |
| Stock que se valoriza | Solo el positivo, con los productos inactivos que aún tienen stock (igual que `/inventario`) | Restar el stock negativo |
| Valor a precio de venta | Solo de los productos con costo, para compararlo con el valor al costo; los sin costo, aparte | Sumarlos todos |
| Stock bajo y sin movimiento | Por producto y sucursal; sin fila de stock = 0 | Sumar todas las sucursales |
| Anulación de un fiado o compra a crédito | Cancela el cargo de su misma venta o compra, no el más viejo | Tratarla como un abono más |
| Cuentas | Estado de hoy, sin filtro de período ni sucursal (las cuentas son de la empresa) | Antigüedad a una fecha |
| Comparación del resultado | Contra el mes anterior entero, igual que el resumen de gastos | Mismos días del mes anterior |
| Resultado de una sucursal | Sin los gastos generales (sin sucursal), con un aviso de cuánto son | Prorratearlos entre sucursales |
| Ventas sin costo en el resultado | Se restan en una línea propia antes del costo de ventas | Mostrarlas solo en una nota |
