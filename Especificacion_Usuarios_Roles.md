# Sistema para Verdulería — Módulo de usuarios, roles y permisos

Especificación del reemplazo de los dos roles fijos (`ADMINISTRADOR` y `EMPLEADO_CAJA`) por **roles configurables**: el administrador crea roles, marca qué puede hacer cada uno módulo por módulo y asigna un rol a cada usuario.

> **Implementada** en la rama `feat/usuarios-roles` (21/12/2026), con las decisiones de la sección 10. Antes de usarla en producción hay que aplicar la migración (`npm run db:deploy`) junto con el despliegue del código. Las diferencias con el borrador aprobado están marcadas con *Implementación*.

Decisiones ya tomadas con el cliente (21/12/2026):

- **Granularidad: módulo + acciones.** Dentro de cada módulo se distingue ver, crear/editar, anular y revisar, más dos permisos de alcance (todas las sucursales e historial).
- **Permisos solo por rol.** Un usuario hereda exactamente los permisos de su rol; no hay excepciones por usuario. Si alguien necesita algo distinto, se crea otro rol.

---

## 1. Alcance y etapas

**Etapa 1 — Roles configurables.** Se implementa entera y al terminar se detiene el trabajo para revisión.

- Tabla de roles con su lista de permisos; el usuario pasa a tener un rol de esa tabla
- Catálogo de permisos en el código (sección 3)
- Rol de sistema **Administrador**: tiene siempre todos los permisos, no se edita ni se borra
- Migración de los usuarios actuales sin cambiar lo que cada uno puede hacer hoy (sección 6)
- Pantallas `/usuarios/roles` (listado, alta, edición, borrado) y mejoras en `/usuarios` (sección 7)
- Reemplazo de los ~55 chequeos de `rol === "ADMINISTRADOR"` por chequeos de permiso, en el servidor y en la interfaz
- Navegación, middleware y pantalla de inicio según los permisos
- `ultimoAccesoEn` del usuario

**Etapa 2 — Auditoría.** No empezar hasta que se confirme la Etapa 1.

- Bitácora de cambios de acceso: quién creó, editó o borró un rol, y quién cambió el rol o la sucursal de un usuario, con el valor anterior y el nuevo
- Historial de inicios de sesión (éxitos y fallos) por usuario
- Duplicar un rol como punto de partida para otro

**Fuera de alcance (no implementar):**

- Permisos o excepciones por usuario (decisión del 21/12/2026)
- Un usuario asignado a varias sucursales: sigue siendo una o ninguna
- Que el usuario cambie su propia contraseña o la recupere por correo
- Doble factor de autenticación
- Varios roles por usuario

---

## 2. Modelo

```prisma
model Rol {
  id            Int      @id @default(autoincrement())
  nombre        String   @unique
  descripcion   String?
  /// Claves del catálogo de `lib/permisos.ts`. Las que el catálogo ya no conoce se ignoran.
  permisos      String[]
  /// Administrador: todos los permisos siempre, aunque `permisos` esté vacío.
  esSistema     Boolean  @default(false)
  /// Sube con cada cambio de permisos: invalida las sesiones abiertas con el rol (sección 5).
  version       Int      @default(1)
  creadoEn      DateTime @default(now())
  actualizadoEn DateTime @updatedAt

  usuarios Usuario[]
}

model Usuario {
  // ...
  rolId          Int
  rol            Rol       @relation(fields: [rolId], references: [id])
  ultimoAccesoEn DateTime?
  // desaparece: rol Rol (enum)
}
```

- **Permisos como `text[]`** y no como tabla aparte: el catálogo vive en el código (lo necesita el middleware en Edge), la lista es corta y se lee siempre entera. Al guardar un rol, el servidor rechaza cualquier clave que no esté en el catálogo.
- **El Administrador no guarda permisos**: `esSistema = true` vale por todos. Así, un permiso que se agregue en el futuro le llega solo, sin migración de datos.
- El enum `Rol` desaparece. `Rol` pasa a ser el modelo.

---

## 3. Catálogo de permisos

Vive en `lib/permisos.ts`, sin Prisma ni nada de Node, porque lo usan el middleware (Edge) y la interfaz. Cada permiso tiene clave, etiqueta, módulo y, si corresponde, los permisos que exige (por ejemplo, editar exige ver).

La columna **Hoy** dice qué rol actual lo tiene: A = Administrador, E = Empleado de caja.

### Alcance

| Clave | Qué habilita | Hoy |
| --- | --- | --- |
| `alcance.todas_sucursales` | Ver y filtrar ventas, cierres, gastos y abonos de todas las sucursales; elegir sucursal en la caja si no tiene una asignada. Sin este permiso el usuario **necesita** una sucursal y solo ve la suya | A |
| `alcance.historial` | Elegir fechas anteriores y filtros avanzados en ventas, cierres y gastos. Sin él, ve el día (ventas) o los últimos días (cierres), como hoy el empleado | A |

### Operación

| Clave | Qué habilita | Exige | Hoy |
| --- | --- | --- | --- |
| `caja.vender` | Entrar a `/caja`, cobrar y ver las ventas propias del día | — | A, E |
| `ventas.anular` | Anular una venta (y su factura, con la copia física) y descartar ventas sin conexión pendientes | `caja.vender` | A |
| `ventas.revisar` | Ver qué ventas requieren revisión y por qué (observaciones de la sincronización sin conexión) | `caja.vender` | A |
| `ventas.exceder_credito` | Autorizar una venta a fiado que supera el límite del cliente | `caja.vender` | A |
| `ventas.sincronizar_ajenas` | Sincronizar ventas sin conexión cobradas por otro vendedor en este dispositivo | `caja.vender` | A |
| `cuentas.abonar` | Registrar abonos de clientes desde la caja | — | A, E |
| `cuentas.anular_abono` | Anular abonos | `cuentas.abonar` | A |
| `cierres.registrar` | Registrar el cierre de caja de su sucursal y ver los recientes | — | A, E |
| `cierres.revisar` | Marcar un cierre como revisado y ver el efectivo esperado al cerrar caja | — | A |

### Gestión

| Clave | Qué habilita | Exige | Hoy |
| --- | --- | --- | --- |
| `productos.ver` | Ver productos, precios y categorías | — | A |
| `productos.editar` | Crear y editar productos y categorías | `productos.ver` | A |
| `clientes.ver` | Ver clientes y su estado de cuenta | — | A |
| `clientes.editar` | Crear y editar clientes, límite de crédito incluido | `clientes.ver` | A |
| `proveedores.ver` | Ver proveedores y su estado de cuenta | — | A |
| `proveedores.editar` | Crear y editar proveedores | `proveedores.ver` | A |
| `proveedores.pagar` | Registrar pagos a proveedores | `proveedores.ver` | A |
| `proveedores.anular_pago` | Anular pagos a proveedores | `proveedores.pagar` | A |
| `compras.ver` | Ver compras | — | A |
| `compras.registrar` | Registrar compras | `compras.ver` | A |
| `compras.anular` | Anular compras | `compras.ver` | A |
| `inventario.ver` | Ver stock y movimientos | — | A |
| `inventario.ajustar` | Ajustar stock | `inventario.ver` | A |
| `gastos.registrar_caja` | Registrar gastos pagados con el efectivo de su caja y verlos | — | A, E |
| `gastos.gestionar` | Gastos con cualquier medio de pago, edición, conceptos, gastos fijos y resumen | — | A |
| `gastos.anular` | Anular gastos | — | A |

### Administración

| Clave | Qué habilita | Exige | Hoy |
| --- | --- | --- | --- |
| `reportes.ver` | Ver y exportar reportes | — | A |
| `fiscal.configurar` | Configuración fiscal y CAI | — | A |
| `fiscal.emitir` | Emitir facturas (FIS-PER-02) | `caja.vender` | A, y E si `cajeroPuedeEmitir` |
| `usuarios.gestionar` | Usuarios y roles, con los límites de la sección 4 | — | A |

Notas:

- **"Exige"** se aplica al guardar el rol: marcar un permiso marca también los que exige, y desmarcar uno desmarca los que dependen de él. El servidor rechaza un rol que no cumpla las dependencias.
- **"Ver" sin "editar"** es nuevo: hoy quien entra a Productos también edita. Con solo `productos.ver`, la pantalla no muestra "Nuevo", "Editar" ni los formularios, y las server actions lo rechazan.
  - *Implementación:* una server action no devuelve un código HTTP: responde "No tenés permiso para esta acción" en el formulario. Los route handlers de `/api` sí responden 403.
- *Implementación:* `ventas.revisar` solo muestra las ventas marcadas y sus observaciones. La app no tenía una acción de "confirmar", así que el permiso no agrega ninguna.
- **Agregar un permiso** en el futuro es agregarlo al catálogo y usarlo. Los roles existentes no lo tienen hasta que alguien lo marque; el Administrador sí.

---

## 4. Reglas

### 4.1 Rol de sistema

- **Administrador** existe siempre (`esSistema = true`). No se renombra, no se le cambian permisos y no se borra.
- Tiene que quedar **al menos un usuario activo con el rol Administrador**. Se rechaza desactivarlo, cambiarle el rol o borrar al último. Reemplaza la regla actual de "al menos un administrador activo".
- Nadie puede cambiarse su propio rol ni desactivarse (como hoy).

### 4.2 Sin escalada de privilegios

Quien tiene `usuarios.gestionar` sin ser Administrador:

- **No da lo que no tiene.** No puede crear ni editar un rol con permisos que él mismo no tenga, ni asignar a un usuario un rol con permisos que él no tenga.
- **No toca el rol Administrador**: no lo asigna, ni edita ni desactiva a quien lo tiene.
- **No edita su propio rol.** Si pudiera, se daría permisos a sí mismo con solo editar el rol.

El Administrador no tiene estos límites. Todo se valida en el servidor; la interfaz solo deshabilita lo que el servidor rechazaría.

### 4.3 Roles

- El nombre es obligatorio, único (sin distinguir mayúsculas) y de hasta 60 caracteres. La descripción es opcional, de hasta 200.
- Un rol sin permisos se puede guardar, pero el usuario que lo tenga solo ve una pantalla de "Sin acceso" con el botón de cerrar sesión. Se avisa al guardar.
- **Borrar** un rol solo se permite si ningún usuario lo tiene, activo o no; si no, el mensaje dice cuántos lo usan. Los usuarios desactivados también cuentan, porque necesitan un rol válido para poder reactivarlos.

### 4.4 Sucursal

- Un usuario cuyo rol **no** tiene `alcance.todas_sucursales` necesita una sucursal. Generaliza la regla actual "el empleado de caja necesita una sucursal".
- Si se le quita `alcance.todas_sucursales` a un rol que tiene usuarios sin sucursal, se rechaza el cambio y se los lista: primero hay que asignarles una.
- Con `alcance.todas_sucursales` y sucursal asignada, la caja opera en esa sucursal y los listados muestran todas (como hoy el administrador con sucursal).

---

## 5. Sesión y chequeo de permisos

- **El JWT lleva** `rolId`, `rolVersion` y la lista de permisos efectiva (la del rol, o el catálogo entero si es de sistema). El middleware decide el acceso a una ruta solo con el JWT, sin base, como hoy.
- **Las rutas** se declaran en `lib/permisos.ts`: cada módulo dice qué permisos dan acceso (alcanza con uno). Por ejemplo, `/cierres` se abre con `cierres.registrar` o `cierres.revisar`, y `/gastos/conceptos` solo con `gastos.gestionar`.
- **El servidor no confía en el JWT.** `requerirUsuarioActivo()` devuelve también los permisos vigentes leídos de la base, y cada server action, route handler y lógica de `lib/` pregunta con `tiene(usuario, "ventas.anular")`. `exigirAdministrador()` se reemplaza por `exigirPermiso("…")`.
- **Si cambia el rol** (otro rol, permisos editados, sucursal cambiada), el layout lo detecta comparando `rolId`, `rolVersion` y `sucursalId` del JWT con la base. En vez de cerrar la sesión como hoy, vuelve a emitir el JWT con los permisos nuevos y recarga la página. Si el usuario fue desactivado, la sesión se cierra como hoy.
  - *Implementación:* no hay ruta `/api/sesion/refrescar`. El layout muestra `RefrescarSesion`, que llama la server action `refrescarSesion` (`unstable_update` de Auth.js) y recarga. Si el refresco falla o se repite dentro de 15 segundos, cierra la sesión. Como las navegaciones internas no vuelven a renderizar el layout, `VigilarSesion` consulta `estadoSesion` en cada cambio de ruta y recarga si el JWT quedó atrás (todo en `app/_sesion/`).
  - Motivo: editar un rol afecta a todos sus usuarios a la vez. Cerrarles la sesión en plena jornada de caja obligaría a todos los cajeros a volver a entrar.
- **Pantalla de inicio**: Reportes si tiene `reportes.ver`; si no, Caja si tiene `caja.vender`; si no, el primer módulo visible; y si no tiene ninguno, "Sin acceso".
- **Caja sin conexión**: el motor offline recibe los permisos en vez del rol (`ventas.sincronizar_ajenas` en lugar de `rol === "ADMINISTRADOR"`).

---

## 6. Migración

Migración `20261221120000_roles_configurables`, en una sola transacción:

1. Renombrar el tipo enum `"Rol"` a `"RolLegado"`. En Postgres, una tabla crea un tipo con su mismo nombre, así que el enum tiene que salir del medio antes de crear la tabla `"Rol"`.
2. Crear la tabla `"Rol"`.
3. Insertar **Administrador** (`esSistema = true`, sin permisos guardados) y **Empleado de caja** con: `caja.vender`, `cuentas.abonar`, `cierres.registrar`, `gastos.registrar_caja`, y `fiscal.emitir` si `ConfiguracionFiscal.cajeroPuedeEmitir` es verdadero o no hay fila (el valor por omisión era sí).
4. Agregar `Usuario.rolId`, llenarlo según el enum viejo, hacerlo `NOT NULL` y agregar la llave foránea.
5. Borrar `Usuario.rol` y el tipo `"RolLegado"`.
6. Borrar `ConfiguracionFiscal.cajeroPuedeEmitir`: lo reemplaza `fiscal.emitir`. En `/fiscal`, en su lugar queda una línea "Quién emite facturas se define en los roles" con enlace a `/usuarios/roles`.
7. Agregar `Usuario.ultimoAccesoEn` (nulo).

**Resultado esperado:** al terminar, cada usuario puede hacer exactamente lo mismo que antes. Es el primer criterio de aceptación.

El seed crea los mismos dos roles.

---

## 7. Pantallas

### `/usuarios` (mejorado)

- Columnas: nombre, email, rol, sucursal, último acceso ("hace 3 días", "nunca") y estado.
- Filtros: búsqueda, rol (los de la tabla, no los dos fijos) y estado.
- Pestañas **Usuarios · Roles**, como las de Facturación.

### `/usuarios/nuevo` y `/usuarios/[id]`

- Selector de rol con los roles existentes. Debajo, **resumen de lo que puede hacer** con ese rol: los módulos a los que entra y las acciones sensibles (anular, revisar, ajustar stock). Se actualiza al cambiar de rol, antes de guardar.
- La sucursal es obligatoria si el rol elegido no tiene `alcance.todas_sucursales`, y el formulario lo dice junto al campo.
- Los roles que quien edita no puede asignar (sección 4.2) aparecen deshabilitados con el motivo.

### `/usuarios/roles`

- Tabla: nombre, descripción, cantidad de usuarios, cantidad de permisos ("Todos" para el Administrador). El Administrador va primero, con la etiqueta "Sistema".

### `/usuarios/roles/nuevo` y `/usuarios/roles/[id]`

- Nombre y descripción.
- **Permisos agrupados por módulo**, en el orden de la navegación (Operación, Gestión, Administración, más Alcance arriba). Cada módulo es un bloque con su nombre, un interruptor "todo el módulo" y una casilla por permiso con su etiqueta y una línea de qué habilita.
- Marcar un permiso marca los que exige; desmarcar uno desmarca los que dependen de él (sección 3), y una nota breve dice qué se marcó solo.
- Contador de "N usuarios tienen este rol" y aviso al guardar: "Los cambios se aplican a esos usuarios en su próxima navegación".
- El rol Administrador se ve en modo lectura, con todo marcado.
- Borrar, con la regla de la sección 4.3.

---

## 8. Impacto en el código

| Área | Cambio |
| --- | --- |
| `prisma/schema.prisma`, migración, seed | Sección 2 y 6 |
| `lib/permissions.ts` → `lib/permisos.ts` | Catálogo, dependencias, rutas por permiso, navegación, pantalla de inicio |
| `lib/acceso.ts` | `requerirUsuarioActivo` devuelve permisos; `tiene()`, `exigirPermiso()` |
| `lib/auth.ts`, `lib/auth.config.ts`, `types/` | JWT y sesión con `rolId`, `rolVersion`, permisos; `ultimoAccesoEn` al iniciar sesión |
| `app/_sesion/` | Nuevo: refresco del JWT y vigilancia en cada navegación (sección 5) |
| `app/(dashboard)/layout.tsx` | Comparación con la base, nombre del rol en el encabezado, navegación |
| `lib/ventas`, `lib/cierres`, `lib/cuentas`, `lib/gastos`, `lib/compras`, `lib/inventario`, `lib/fiscal`, `lib/offline` | Cada `rol !== "ADMINISTRADOR"` pasa a su permiso del catálogo |
| Páginas y componentes de caja, cierres, gastos, ventas, abonos, proveedores | `esAdmin` se reemplaza por los permisos concretos (`puedeAnular`, `puedeRevisar`, `veTodasLasSucursales`…) |
| Productos, clientes, proveedores, compras, inventario | Modo solo lectura cuando hay "ver" sin "editar" |
| `/fiscal` | Sale el interruptor del cajero (sección 6, paso 6) |
| `/usuarios` | Sección 7 |

Son unos 55 archivos. Ninguna regla de negocio cambia: solo cambia de dónde sale la respuesta a "¿puede hacerlo?".

---

## 9. Criterios de aceptación (Etapa 1)

Verificado el 21/12/2026 sobre una base local de prueba (PGlite) con las migraciones y el seed, con `next dev` y `next build`. Las pruebas se hicieron con peticiones HTTP que reproducen las del navegador (inicio de sesión, páginas y server actions), no con clics.

- [x] Después de migrar, el administrador y el empleado de caja actuales ven las mismas pantallas y pueden hacer exactamente lo mismo que antes, emisión fiscal incluida. *La migración se probó con `cajeroPuedeEmitir` en sí, en no y sin fila de configuración. El rol migrado del cajero abre exactamente las rutas de antes.*
- [x] Un rol nuevo con solo `productos.ver` entra a Productos sin botones de alta ni edición, y la server action de guardar producto lo rechaza. *El rechazo se probó en las acciones de gastos. Las de productos usan el mismo `exigirPermiso`.*
- [x] Una ruta sin permiso redirige a la pantalla de inicio del usuario, y un route handler de `/api` sin permiso responde 403.
- [x] Quitarle un permiso a un rol se nota en la siguiente navegación de sus usuarios, sin que tengan que volver a iniciar sesión. *Se probaron la detección, el refresco y la consulta de `VigilarSesion`. Falta ver en un navegador que el cambio de ruta la dispare.*
- [x] Desactivar a un usuario le cierra la sesión en su siguiente navegación, y ya no puede iniciarla.
- [x] El rol Administrador no se puede editar ni borrar, y no se puede dejar el sistema sin un Administrador activo.
- [x] Un usuario con `usuarios.gestionar` que no es Administrador no puede dar permisos que no tiene, asignar el rol Administrador ni editar su propio rol: el servidor lo rechaza aunque la petición se arme a mano. *Probado con un rol "Encargado": 12 intentos rechazados con su motivo.*
- [x] Un rol con usuarios no se borra, y el mensaje dice cuántos lo usan.
- [x] Se rechaza un rol con dependencias incumplidas o con claves que no están en el catálogo.
- [x] Un usuario sin `alcance.todas_sucursales` y sin sucursal no se puede guardar.
- [x] Con un rol sin permisos se ve "Sin acceso" y se puede cerrar sesión.
- [ ] La caja sin conexión sincroniza ventas ajenas solo con `ventas.sincronizar_ajenas`. *Implementado en el motor offline y en el registro de ventas, sin prueba de punta a punta.*
- [ ] Probado en el navegador de punta a punta con un rol "Encargado" de ejemplo. *Pendiente: las mismas pruebas se hicieron por HTTP.*
- [x] Typecheck, lint y `next build` sin errores.

---

## 10. Decisiones tomadas por defecto

| Decisión | Valor por defecto | Si cambia |
| --- | --- | --- |
| Nombre del rol migrado del cajero | "Empleado de caja" (el actual) | Renombrarlo desde la pantalla |
| Cambio de permisos con sesión abierta | Se refresca el JWT sin pedir contraseña | Cerrar la sesión, como hoy |
| `cajeroPuedeEmitir` | Se borra y lo reemplaza `fiscal.emitir` | Conservar los dos (no recomendado: dos fuentes de verdad) |
| Quién gestiona usuarios | Cualquier rol con `usuarios.gestionar`, con los límites de 4.2 | Reservarlo al Administrador |
| Un permiso nuevo del catálogo | Solo lo tiene el Administrador hasta que se marque en los demás roles | Agregarlo a roles existentes en la migración que lo introduce |
| Anular la factura | Va con `ventas.anular` | Permiso aparte `fiscal.anular` |
| Roles de ejemplo | Ninguno además de los dos migrados | Sembrar "Encargado de sucursal" |

---

## 11. Convenciones

Las mismas de los demás módulos: TypeScript estricto, nombres en español, Conventional Commits (`feat(usuarios): ...`), sin librerías nuevas, pruebas que escriben datos solo contra la base de desarrollo, y **avisar antes del merge**: la migración cambia el modelo de usuarios y se aplica en producción (`npm run db:deploy`) antes de que Vercel publique el código. Código y migración tienen que publicarse juntos: el código viejo no funciona con la base nueva ni el nuevo con la vieja.
