# Inversiones Ferrera

Sistema de punto de venta y gestión para verdulería / minimarket: venta minorista y mayorista, cuentas corrientes (fiado) con clientes, cuentas por pagar con proveedores y un modelo de datos preparado para múltiples sucursales.

> **Estado**: base técnica, datos maestros y caja/ventas completa (Etapa 1 online y Etapa 2 sin conexión). Están armados el stack, el esquema de datos, la autenticación con roles, el routing con permisos, el ABM de categorías, productos, clientes, proveedores y usuarios, y la caja: venta de local y pedido con escaneo, cobro en efectivo, transferencia, tarjeta o fiado, descuento de stock, comprobante imprimible, ventas del día, anulación y venta sin conexión con sincronización automática. Compras (Etapa 1): registro de compras de contado o a crédito que suben el stock, último costo por producto, saldo por pagar a proveedores y anulación. Inventario (Etapa 2): stock valorizado por sucursal con alertas de stock bajo, negativo y vencido, conteo físico (uno a uno o en lote), merma con motivo, stock mínimo por producto e historial de movimientos (kardex). Cierre de caja (Etapa 1): arqueo del efectivo por sucursal con conteo de billetes y monedas, conteo a ciegas para el empleado, fondo para el turno siguiente, bloqueo con ventas sin sincronizar y revisión del administrador. Gastos (Etapa 1): registro por concepto y medio de pago, el empleado registra los pagados con el efectivo de su caja, corrección y anulación del administrador, y los gastos de caja se descuentan del esperado en el cierre. Gastos (Etapa 2): resumen mensual por categoría, concepto y sucursal comparado con el mes anterior, gastos fijos con aviso de los pendientes y atrasados del mes, y exportación del listado a CSV. Cuentas (Etapa 2): abonos de clientes desde la caja o la ficha, pagos a proveedores, estado de cuenta con saldo acumulado, anulación de abonos y pagos, e integración con el cierre de caja. Reportes (Etapas 1 y 2, solo administrador): tablero de ventas comparado con el período anterior (por día, método de pago, canal y sucursal), ventas y márgenes por producto y categoría con exportación a CSV, valor del inventario, stock bajo, productos sin movimiento y mermas, cuentas por cobrar y por pagar con antigüedad de la deuda, y resultado de gestión del mes. Facturación fiscal SAR (Etapa 1, **opcional**, apagada por omisión): el administrador la enciende si el sistema va a emitir las facturas; con CAI, numeración bloqueada sin huecos, ISV por producto, factura en 80 mm desde snapshot, emisión automática o a pedido, anulación dentro del mes, pendientes de emitir y bitácora.

---

## Stack

| Capa | Tecnología |
| --- | --- |
| Framework | Next.js 15 (App Router) + TypeScript estricto |
| Base de datos | PostgreSQL (Railway en producción) |
| ORM | Prisma 6 |
| Autenticación | Auth.js v5 (NextAuth), provider de credenciales, sesión JWT |
| Estilos | Tailwind CSS 4 |
| Deploy | Vercel (app) + Railway (Postgres) |

Dependencias fuera de la lista del stack: **bcryptjs**, para hashear y verificar las contraseñas que guarda `Usuario.passwordHash` (el schema exige un hash y Auth.js no trae uno propio). Se eligió `bcryptjs` (JS puro) en lugar de `bcrypt` porque no requiere compilación nativa en Vercel. **tsx** se usa solo en desarrollo, para ejecutar el seed escrito en TypeScript. **idb** envuelve IndexedDB, donde la caja guarda el catálogo y la cola de ventas sin conexión (la API nativa es muy verbosa). El service worker (`public/sw.js`) está escrito a mano en vez de usar `@serwist/next`: solo hace falta abrir /caja sin red, y Serwist exige un plugin de webpack en `next.config`.

---

## Puesta en marcha local

Requisitos: Node.js 20+ y un PostgreSQL accesible (local o Railway).

```bash
# 1. Instalar dependencias (genera el Prisma Client automáticamente)
npm install

# 2. Configurar variables de entorno
#    El repo trae un .env con valores de ejemplo (no versionado): editarlo con
#    la cadena de conexión real y un secreto propio. Si no existe:
#    cp .env.example .env

# 3. Crear las tablas en la base de datos
npm run db:migrate

# 4. Cargar datos de prueba
npm run db:seed

# 5. Levantar el servidor de desarrollo
npm run dev
```

La app queda en http://localhost:3000.

### Variables de entorno

| Variable | Para qué sirve |
| --- | --- |
| `DATABASE_URL` | Conexión a PostgreSQL, ej. `postgresql://usuario:password@localhost:5432/inversiones_ferrera?schema=public` |
| `NEXTAUTH_URL` | URL pública de la app (`http://localhost:3000` en desarrollo) |
| `NEXTAUTH_SECRET` | Secreto para firmar las sesiones. Generar con `npx auth secret` u `openssl rand -base64 32` |

`.env` está en `.gitignore`; `.env.example` es la plantilla que sí se versiona. Auth.js v5 también acepta `AUTH_SECRET` / `AUTH_URL`: la configuración lee `AUTH_SECRET` y, si no está, cae a `NEXTAUTH_SECRET`.

### Usuarios de prueba (creados por el seed)

| Email | Contraseña | Rol |
| --- | --- | --- |
| `admin@ferrera.com` | `ferrera123` | Administrador |
| `caja@ferrera.com` | `ferrera123` | Empleado de caja |

Son credenciales de desarrollo: no usarlas en producción.

El seed además crea la sucursal "Local Principal", las categorías Verduras / Frutas / Granos / Snacks, dos proveedores con una compra de contado y otra a crédito (no mueven el stock inicial; dejan último costo y saldo por pagar), cinco productos con stock inicial (por peso, por unidad y por paquete con código de barras; uno con poco stock y debajo de su stock mínimo, y otro vencido, para probar las advertencias de caja e inventario) y cuatro clientes: minorista con fiado, mayorista con fiado y límite, mayorista con fiado sin tope y minorista sin fiado. Es idempotente (usa `upsert` o busca por nombre), así que se puede correr varias veces sin duplicar datos ni pisar lo cargado a mano.

---

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Genera el Prisma Client y compila para producción |
| `npm start` | Sirve el build de producción |
| `npm run lint` | ESLint (configuración de Next) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:migrate` | Aplica migraciones en desarrollo (`prisma migrate dev`) |
| `npm run db:deploy` | Aplica migraciones en producción (`prisma migrate deploy`) |
| `npm run db:seed` | Carga los datos de prueba |
| `npm run db:studio` | Abre Prisma Studio |
| `npm run db:generate` | Regenera el Prisma Client |

---

## Roles y permisos

Los roles son **configurables** (especificación en [Especificacion_Usuarios_Roles.md](Especificacion_Usuarios_Roles.md)). Cada rol es un conjunto de permisos del catálogo y cada usuario tiene un rol; se gestionan en `/usuarios/roles`.

- **Administrador**: rol de sistema (`Rol.esSistema`). Tiene todos los permisos, también los que se agreguen al catálogo después; no se edita ni se borra, y siempre queda al menos un usuario activo con él.
- **Empleado de caja**: el rol que crean la migración y el seed, con caja, abonos, cierre de su sucursal, gastos de caja y emisión de facturas. Se puede editar como cualquier otro.

El catálogo vive en un solo lugar: [lib/permisos.ts](lib/permisos.ts). Ahí están los permisos (agrupados por módulo, con sus dependencias), las reglas de rutas (`REGLAS_RUTA`: qué permisos abren cada ruta) y la navegación. Lo consumen:

- [middleware.ts](middleware.ts), a través del callback `authorized` de [lib/auth.config.ts](lib/auth.config.ts), que corta el acceso antes de renderizar usando los permisos del JWT.
- El layout del dashboard, que arma la navegación con los módulos que el usuario puede abrir.
- El servidor: [lib/acceso.ts](lib/acceso.ts) lee los permisos **de la base** y expone `tiene(usuario, "ventas.anular")`, `exigirPermiso(...)` y `veSucursal(usuario, id)`.

Dos permisos de alcance atraviesan los módulos: `alcance.todas_sucursales` (sin él, el usuario necesita una sucursal y solo ve la suya) y `alcance.historial` (fechas anteriores y filtros en ventas, cierres y gastos).

Para agregar un permiso: sumarlo a `CATALOGO` (y a `EXIGE` si depende de otro), usarlo con `tiene()` en el servidor y, si abre una ruta, en `REGLAS_RUTA`. Los roles existentes no lo tienen hasta que se marque.

Las rutas de `/api` quedan fuera del matcher del middleware: validan la sesión y el permiso dentro del route handler.

**Server actions.** El middleware protege páginas, no acciones: una server action se puede invocar desde cualquier ruta con sesión. Por eso toda acción que escribe valida el permiso contra la base (`exigirPermiso` o `tiene` sobre `requerirUsuarioActivo()`), y la lógica de `lib/` vuelve a comprobarlo.

### Cómo funciona la autenticación

La sesión es por **JWT** (no hay tabla de sesiones): el token lleva `id`, `rolId`, `rolVersion`, los permisos efectivos y `sucursalId`, para que el middleware pueda resolver el acceso en el Edge Runtime sin consultar la base de datos.

El token congela el acceso del momento del login, así que se compara con la base: el layout del dashboard lo hace en cada carga completa de página, y `VigilarSesion` (en [app/_sesion/](app/_sesion/)) en cada navegación interna, que no vuelve a renderizar el layout:

- Si el usuario fue desactivado, lo manda a `/api/sesion/cerrar`, que cierra la sesión.
- Si le cambiaron el rol o la sucursal, o se editaron los permisos del rol (`Rol.version` sube con cada cambio), refresca el JWT sin pedir la contraseña (`refrescarSesion` en [app/_sesion/](app/_sesion/), que usa `unstable_update` de Auth.js) y recarga. Si el refresco falla, cierra la sesión.

Las escrituras no dependen de esto: el servidor siempre lee los permisos vigentes de la base.

La configuración está partida en dos a propósito:

- [lib/auth.config.ts](lib/auth.config.ts): configuración compartida (callbacks, páginas, permisos). Es **edge-safe**, no importa Prisma. La usa el middleware.
- [lib/auth.ts](lib/auth.ts): agrega el provider de credenciales, que necesita Prisma y bcrypt (solo Node). La usan los server components, las server actions y el route handler de `/api/auth`.

---

## Estructura del proyecto

```
app/
  (auth)/login/            formulario de ingreso (server action + Auth.js)
  (dashboard)/
    _components/           nav lateral y placeholder de módulos
    caja/                  ventas, abonos y cola sin conexión (caja.vender, cuentas.*)
    cierres/               cierres de caja (cierres.registrar / cierres.revisar)
    productos/             productos.ver / productos.editar (incluye categorias/)
      nuevo/, [id]/        alta y edición; igual en clientes, proveedores y usuarios
      actions.ts           server actions del módulo
    clientes/              clientes.ver / clientes.editar
    proveedores/           proveedores.ver / editar / pagar / anular_pago
    compras/               compras.ver / registrar / anular
    inventario/            inventario.ver / ajustar (stock, conteo, merma; [productoId]/ = kardex)
    gastos/                gastos.registrar_caja (de su caja) / gastos.gestionar (resumen/,
                           fijos/, conceptos/, [id]/editar) / gastos.anular
    reportes/              reportes.ver: tablero (resumen), productos/, stock/, cuentas/ y
                           resultado/; filtros en la URL, gráficos con CSS propio
    usuarios/              usuarios.gestionar: usuarios y roles/ (permisos por módulo)
    layout.tsx             valida sesión, refresca el JWT si cambió el rol + navegación
  api/auth/[...nextauth]/  handlers de Auth.js
  api/sesion/cerrar/       cierra la sesión de un usuario desactivado
  api/gastos/exportar/     CSV del listado de gastos con el filtro actual (valida la sesión)
  api/reportes/productos/exportar/  CSV de ventas y márgenes por producto (reportes.ver)
  page.tsx                 redirige al módulo por defecto según los permisos
  sin-acceso/              pantalla para un rol sin permisos
  _sesion/                 refresco del JWT y su vigilancia en cada navegación
components/ui/             primitivas de interfaz (botón, campo, tabla, filtros, formulario…)
lib/
  acceso.ts                guardias de permiso contra la base (server actions, API, páginas)
  permisos.ts              catálogo de permisos, reglas de rutas y navegación (edge-safe)
  sesion.ts                lo que viaja en el JWT y cuándo quedó desactualizado
  calculos.ts              aritmética de montos y cantidades (ventas y compras)
  compras/                 registro, anulación y saldo de proveedores
  inventario/              ajustes de stock, listado valorizado, kardex y avisos de ventas offline
  cierres/                 cálculo, registro y revisión de cierres de caja
  csv.ts                   CSV para Excel en español (separador `;` y BOM UTF-8)
  cuentas/                 abonos de clientes, pagos a proveedores, anulación y estado de cuenta
  gastos/                  registro, anulación, conceptos, gastos fijos y resumen
                           (`resumen.ts` es la misma cuenta que usa el resultado de Reportes)
  reportes/                período y comparación, ventas, productos, stock, cuentas (antigüedad)
                           y resultado del mes; todo se agrega en la base
  sucursal.ts              sucursal que muestra una pantalla de gestión
  ventas/                  registro, anulación, catálogo y saldo de clientes
  auth.ts                  Auth.js con el provider de credenciales (Node)
  auth.config.ts           configuración compartida, edge-safe (middleware)
  formato.ts               formato de precios, cantidades y fechas
  formulario.ts            lectura y validación de formularios en server actions
  listados.ts              parámetros de búsqueda y filtros de los listados
  prisma.ts                cliente de Prisma (singleton)
prisma/
  schema.prisma            modelo de datos completo
  seed.ts                  datos de prueba
  migrations/              migraciones (`npm run db:deploy` las aplica)
types/
  next-auth.d.ts           tipos de sesión/JWT extendidos con rol y sucursalId
middleware.ts              protección de rutas y chequeo de rol
```

---

## Modelo de datos

El schema completo está en [prisma/schema.prisma](prisma/schema.prisma). Entidades principales:

- **Catálogo**: `Sucursal`, `Categoria`, `Proveedor`, `Producto`, `Stock` (stock por producto y sucursal).
- **Personas**: `Usuario` (con rol y sucursal), `Cliente` (minorista/mayorista; `fiadoHabilitado` define si puede comprar fiado y `limiteCredito` el tope, vacío = sin tope).
- **Operaciones**: `Venta` / `DetalleVenta`, `Compra` / `DetalleCompra`, `CierreCaja`, `Gasto` / `GastoFijo`.
- **Cuentas**: `MovimientoCuenta` (fiado de clientes) y `MovimientoProveedor` (cuentas por pagar: `CARGO` por compra a crédito, `PAGO`, y `ANULACION` al anular una compra a crédito).
- **Costo**: `Producto.costoActual` es el costo unitario de la última compra (ISV incluido); `DetalleCompra` guarda la foto de cada compra. `DetalleVenta.costoUnitario` guarda el costo del producto al vender (nulo si nunca se compró), así el margen de una venta no cambia cuando cambia el costo.
- **Inventario**: `AjusteStock` registra cada conteo (`CONTEO`, fija la cantidad real) y cada merma (`MERMA`, resta lo perdido) con el stock anterior y el resultante. `Producto.stockMinimo` dispara la alerta de stock bajo. No hay tabla de movimientos: el kardex se arma uniendo ventas, anulaciones, compras y ajustes, y su saldo se calcula hacia atrás desde la fila de `Stock`.
- **Cierre de caja**: `CierreCaja` guarda el arqueo (fondo inicial, ventas por medio de pago, devoluciones, esperado, contado, diferencia, fondo siguiente y el detalle de billetes y monedas). Cada cierre se queda con las ventas y anulaciones de la sucursal que todavía no tenían cierre (`Venta.cierreCajaId`, `AnulacionVenta.cierreCajaId`), así ninguna se pierde ni se cuenta dos veces aunque se registre en el mismo instante. Los cierres de una sucursal forman una cadena (`cierreAnteriorId`, único).

- **Fiscal**: `ConfiguracionFiscal` (una fila: el interruptor, el modo de emisión y los datos del emisor), `Cai` (autorización del SAR; `tipoActivo`, único, garantiza un solo CAI activo por tipo), `DocumentoFiscal` (factura emitida con su desglose de ISV y el snapshot de lo impreso; nunca se borra) y `BitacoraFiscal` (sin llaves foráneas). Los `CHECK` del estándar viven en la migración `20261220120000_fiscal_etapa1`. Ver [Especificacion_Facturacion_Fiscal.md](Especificacion_Facturacion_Fiscal.md) y [estandar-fiscal.md](estandar-fiscal.md).

Los importes usan `Decimal(10,2)` y las cantidades `Decimal(10,3)`, para poder vender por peso. Los modelos y campos están en español, igual que el resto de la documentación del proyecto (diagrama ER, DBML).

---

## Deploy

**Base de datos (Railway)**: crear un Postgres, copiar la connection string a `DATABASE_URL` y aplicar el esquema con `npm run db:deploy`.

**App (Vercel)**: importar el repo y cargar `DATABASE_URL`, `NEXTAUTH_URL` (el dominio de Vercel) y `NEXTAUTH_SECRET` en las variables del proyecto. El script `build` ya corre `prisma generate` antes de compilar, que es lo que Vercel necesita por el cacheo de dependencias.

**Migraciones**: Vercel no migra la base. Antes de mergear un PR que trae una migración, hay que aplicarla en producción con `npm run db:deploy`; si no, el código nuevo corre contra columnas que todavía no existen.

---

## Convenciones

- TypeScript estricto: `npm run typecheck` tiene que pasar limpio.
- Nombres de modelos y campos de Prisma en español, consistentes con la documentación del proyecto.
- Commits con [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, …).
- No agregar librerías fuera del stack sin justificarlo en este README.

---

## Caja sin conexión

Si se cae internet, la caja sigue cobrando: el service worker sirve `/caja` y `/caja/pendientes` desde la caché, el catálogo sale de IndexedDB y cada venta queda en una cola local que se sincroniza sola al volver la red (o con "Sincronizar ahora" en `/caja/pendientes`). El servidor nunca rechaza una venta offline por reglas que dependen del estado actual (límite de crédito, cliente o producto desactivado, precio o fecha): la registra con `requiereRevision` y el administrador la ve marcada en las ventas del día.

El service worker solo se registra en producción. Para probarlo en local: `npm run build && npm start`, abrir `/caja` una vez con conexión y después cortar la red (en las herramientas del navegador o apagando el servidor).

## Próximos pasos

El módulo de [Especificacion_Compras_Stock.md](Especificacion_Compras_Stock.md) está completo (compras e inventario). [Especificacion_Gastos.md](Especificacion_Gastos.md) también: registro de gastos por concepto, anulación, gastos de caja descontados en el cierre, resumen mensual, gastos fijos y exportación a CSV. Lo mismo [Especificacion_Cierre_Cuentas.md](Especificacion_Cierre_Cuentas.md) (cierre de caja, abonos y pagos a proveedores) y [Especificacion_Reportes.md](Especificacion_Reportes.md) (ventas, márgenes, stock, cuentas y resultado). Queda pendiente abrir en Excel el CSV de ventas por producto, para confirmar que las tildes se ven bien (único criterio de Reportes sin marcar).

[Especificacion_Facturacion_Fiscal.md](Especificacion_Facturacion_Fiscal.md) tiene la Etapa 1 implementada y probada contra la base de desarrollo. Falta probarla en el navegador e imprimirla en la impresora de 80 mm, y confirmar con la contadora los puntos de su sección 10 antes de encenderla en producción. La Etapa 2 (notas de crédito y débito, libro de ventas) espera la revisión de la primera.
