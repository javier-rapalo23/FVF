import type { NombreIcono } from "@/components/ui/icono";

/**
 * Fuente única de verdad de los permisos: el catálogo, sus dependencias, qué
 * permiso abre cada ruta y la navegación.
 *
 * Los roles guardan claves de este catálogo (`Rol.permisos`). Lo consumen el
 * middleware (acceso a rutas con el JWT), el servidor (`lib/acceso.ts`, contra
 * la base) y la pantalla de roles.
 *
 * Importante: este módulo corre también en el Edge Runtime del middleware, así
 * que no puede importar Prisma ni nada de Node.
 */

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

export type DefinicionPermiso = {
  clave: string;
  etiqueta: string;
  /** Una línea: qué habilita. Se muestra en la pantalla de roles. */
  descripcion: string;
};

export type BloquePermisos = {
  id: string;
  titulo: string;
  permisos: readonly DefinicionPermiso[];
};

/**
 * Bloques en el orden de la navegación, con Alcance arriba. Agregar un permiso
 * es agregarlo acá y usarlo: los roles existentes no lo tienen hasta que se
 * marque, salvo el Administrador, que los tiene todos siempre.
 */
export const CATALOGO = [
  {
    id: "alcance",
    titulo: "Alcance",
    permisos: [
      {
        clave: "alcance.todas_sucursales",
        etiqueta: "Todas las sucursales",
        descripcion:
          "Ve y filtra ventas, cierres, gastos y abonos de todas las sucursales. Sin este permiso el usuario necesita una sucursal y solo ve la suya.",
      },
      {
        clave: "alcance.historial",
        etiqueta: "Historial y filtros",
        descripcion:
          "Elige fechas anteriores y filtros avanzados en ventas, cierres y gastos. Sin él ve las ventas del día y los últimos cierres.",
      },
    ],
  },
  {
    id: "caja",
    titulo: "Caja / Ventas",
    permisos: [
      {
        clave: "caja.vender",
        etiqueta: "Cobrar en caja",
        descripcion: "Entra a la caja, cobra y ve las ventas del día.",
      },
      {
        clave: "ventas.anular",
        etiqueta: "Anular ventas",
        descripcion: "Anula una venta y, si la tiene, su factura.",
      },
      {
        clave: "ventas.revisar",
        etiqueta: "Revisar ventas",
        descripcion:
          "Ve qué ventas requieren revisión y por qué (observaciones de la sincronización sin conexión).",
      },
      {
        clave: "ventas.exceder_credito",
        etiqueta: "Autorizar exceso de crédito",
        descripcion: "Cobra a fiado por encima del límite de crédito del cliente.",
      },
      {
        clave: "ventas.sincronizar_ajenas",
        etiqueta: "Sincronizar ventas de otros",
        descripcion:
          "Envía las ventas sin conexión que cobró otro vendedor en el mismo dispositivo.",
      },
    ],
  },
  {
    id: "abonos",
    titulo: "Abonos de clientes",
    permisos: [
      {
        clave: "cuentas.abonar",
        etiqueta: "Registrar abonos",
        descripcion: "Registra desde la caja los abonos de clientes a su cuenta.",
      },
      {
        clave: "cuentas.anular_abono",
        etiqueta: "Anular abonos",
        descripcion: "Anula un abono y devuelve el saldo a la cuenta del cliente.",
      },
    ],
  },
  {
    id: "cierres",
    titulo: "Cierres de caja",
    permisos: [
      {
        clave: "cierres.registrar",
        etiqueta: "Registrar cierres",
        descripcion: "Cierra la caja de su sucursal y ve los cierres recientes.",
      },
      {
        clave: "cierres.revisar",
        etiqueta: "Revisar cierres",
        descripcion: "Ve los cierres y los marca como revisados.",
      },
    ],
  },
  {
    id: "productos",
    titulo: "Productos",
    permisos: [
      {
        clave: "productos.ver",
        etiqueta: "Ver productos",
        descripcion: "Ve el catálogo, los precios y las categorías.",
      },
      {
        clave: "productos.editar",
        etiqueta: "Crear y editar",
        descripcion: "Da de alta y edita productos y categorías.",
      },
    ],
  },
  {
    id: "clientes",
    titulo: "Clientes",
    permisos: [
      {
        clave: "clientes.ver",
        etiqueta: "Ver clientes",
        descripcion: "Ve los clientes y su estado de cuenta.",
      },
      {
        clave: "clientes.editar",
        etiqueta: "Crear y editar",
        descripcion: "Da de alta y edita clientes, límite de crédito incluido.",
      },
    ],
  },
  {
    id: "proveedores",
    titulo: "Proveedores",
    permisos: [
      {
        clave: "proveedores.ver",
        etiqueta: "Ver proveedores",
        descripcion: "Ve los proveedores y su estado de cuenta.",
      },
      {
        clave: "proveedores.editar",
        etiqueta: "Crear y editar",
        descripcion: "Da de alta y edita proveedores.",
      },
      {
        clave: "proveedores.pagar",
        etiqueta: "Registrar pagos",
        descripcion: "Registra pagos a proveedores.",
      },
      {
        clave: "proveedores.anular_pago",
        etiqueta: "Anular pagos",
        descripcion: "Anula un pago y devuelve la deuda al proveedor.",
      },
    ],
  },
  {
    id: "compras",
    titulo: "Compras",
    permisos: [
      { clave: "compras.ver", etiqueta: "Ver compras", descripcion: "Ve las compras y su detalle." },
      {
        clave: "compras.registrar",
        etiqueta: "Registrar compras",
        descripcion: "Registra compras; el stock entra a la sucursal.",
      },
      {
        clave: "compras.anular",
        etiqueta: "Anular compras",
        descripcion: "Anula una compra y descuenta el stock que había entrado.",
      },
    ],
  },
  {
    id: "inventario",
    titulo: "Inventario",
    permisos: [
      {
        clave: "inventario.ver",
        etiqueta: "Ver stock",
        descripcion: "Ve el stock por sucursal y los movimientos de cada producto.",
      },
      {
        clave: "inventario.ajustar",
        etiqueta: "Ajustar stock",
        descripcion: "Corrige el stock con un ajuste que queda registrado.",
      },
    ],
  },
  {
    id: "gastos",
    titulo: "Gastos",
    permisos: [
      {
        clave: "gastos.registrar_caja",
        etiqueta: "Gastos de caja",
        descripcion: "Registra y ve los gastos pagados con el efectivo de su caja.",
      },
      {
        clave: "gastos.gestionar",
        etiqueta: "Gestionar gastos",
        descripcion:
          "Gastos con cualquier medio de pago, edición, conceptos, gastos fijos y resumen.",
      },
      {
        clave: "gastos.anular",
        etiqueta: "Anular gastos",
        descripcion: "Anula los gastos que puede ver.",
      },
    ],
  },
  {
    id: "reportes",
    titulo: "Reportes",
    permisos: [
      { clave: "reportes.ver", etiqueta: "Ver reportes", descripcion: "Ve y exporta los reportes." },
    ],
  },
  {
    id: "fiscal",
    titulo: "Facturación",
    permisos: [
      {
        clave: "fiscal.configurar",
        etiqueta: "Configurar facturación",
        descripcion: "Configuración fiscal, datos del emisor y CAI.",
      },
      {
        clave: "fiscal.emitir",
        etiqueta: "Emitir facturas",
        descripcion: "Emite la factura de una venta cuando la facturación está encendida.",
      },
    ],
  },
  {
    id: "usuarios",
    titulo: "Usuarios",
    permisos: [
      {
        clave: "usuarios.gestionar",
        etiqueta: "Gestionar usuarios y roles",
        descripcion:
          "Crea y edita usuarios y roles, sin poder dar permisos que no tiene.",
      },
    ],
  },
] as const satisfies readonly BloquePermisos[];

export type Permiso = (typeof CATALOGO)[number]["permisos"][number]["clave"];

/** Todas las claves, en el orden del catálogo. */
export const PERMISOS: readonly Permiso[] = CATALOGO.flatMap((bloque) =>
  bloque.permisos.map((permiso) => permiso.clave),
);

const CLAVES = new Set<string>(PERMISOS);

export function esPermiso(valor: string): valor is Permiso {
  return CLAVES.has(valor);
}

const DEFINICION = new Map<string, DefinicionPermiso>(
  CATALOGO.flatMap((bloque) => bloque.permisos.map((p) => [p.clave, p] as const)),
);

export function etiquetaPermiso(permiso: Permiso): string {
  return DEFINICION.get(permiso)?.etiqueta ?? permiso;
}

// ---------------------------------------------------------------------------
// Dependencias
// ---------------------------------------------------------------------------

/** Permisos que exige cada permiso. Un rol no se guarda sin ellos. */
export const EXIGE: Partial<Record<Permiso, readonly Permiso[]>> = {
  "ventas.anular": ["caja.vender"],
  "ventas.revisar": ["caja.vender"],
  "ventas.exceder_credito": ["caja.vender"],
  "ventas.sincronizar_ajenas": ["caja.vender"],
  "cuentas.anular_abono": ["cuentas.abonar"],
  "productos.editar": ["productos.ver"],
  "clientes.editar": ["clientes.ver"],
  "proveedores.editar": ["proveedores.ver"],
  "proveedores.pagar": ["proveedores.ver"],
  "proveedores.anular_pago": ["proveedores.pagar"],
  "compras.registrar": ["compras.ver"],
  "compras.anular": ["compras.ver"],
  "inventario.ajustar": ["inventario.ver"],
  "fiscal.emitir": ["caja.vender"],
};

/** Agrega, en cadena, todo lo que exigen los permisos dados. */
export function conDependencias(permisos: Iterable<Permiso>): Permiso[] {
  const resultado = new Set<Permiso>();
  const pendientes = [...permisos];

  while (pendientes.length > 0) {
    const permiso = pendientes.pop()!;
    if (resultado.has(permiso)) continue;
    resultado.add(permiso);
    pendientes.push(...(EXIGE[permiso] ?? []));
  }

  return PERMISOS.filter((permiso) => resultado.has(permiso));
}

/** Quita un permiso y, en cadena, los que dependen de él. */
export function sinDependientes(permisos: Iterable<Permiso>, quitado: Permiso): Permiso[] {
  const quitar = new Set<Permiso>([quitado]);
  let cambio = true;

  while (cambio) {
    cambio = false;
    for (const permiso of PERMISOS) {
      if (quitar.has(permiso)) continue;
      if ((EXIGE[permiso] ?? []).some((exigido) => quitar.has(exigido))) {
        quitar.add(permiso);
        cambio = true;
      }
    }
  }

  const actuales = new Set(permisos);
  return PERMISOS.filter((permiso) => actuales.has(permiso) && !quitar.has(permiso));
}

/** Pares (permiso, exigido) que la lista no cumple. */
export function dependenciasFaltantes(
  permisos: readonly Permiso[],
): { permiso: Permiso; falta: Permiso }[] {
  const presentes = new Set(permisos);
  return permisos.flatMap((permiso) =>
    (EXIGE[permiso] ?? [])
      .filter((exigido) => !presentes.has(exigido))
      .map((falta) => ({ permiso, falta })),
  );
}

// ---------------------------------------------------------------------------
// Chequeo
// ---------------------------------------------------------------------------

/**
 * Lo que alcanza para responder "¿puede?": viaja en el JWT (middleware) y en
 * `UsuarioActivo` (servidor, leído de la base).
 */
export type Accesos = {
  /** Rol de sistema (Administrador): todos los permisos, también los futuros. */
  esSistema: boolean;
  permisos: readonly string[];
};

export function tiene(accesos: Accesos, permiso: Permiso): boolean {
  return accesos.esSistema || accesos.permisos.includes(permiso);
}

export function tieneAlguno(accesos: Accesos, permisos: readonly Permiso[]): boolean {
  return permisos.some((permiso) => tiene(accesos, permiso));
}

/**
 * ¿Puede ver lo de esta sucursal? Todas con `alcance.todas_sucursales`; sin
 * ese permiso, solo la suya.
 */
export function veSucursal(
  usuario: Accesos & { sucursalId: number | null },
  sucursalId: number | null,
): boolean {
  return (
    tiene(usuario, "alcance.todas_sucursales") ||
    (sucursalId !== null && sucursalId === usuario.sucursalId)
  );
}

/**
 * Permisos efectivos de un rol: todo el catálogo si es de sistema; si no, sus
 * claves conocidas. Las que el catálogo ya no tiene se ignoran.
 */
export function permisosEfectivos(rol: Accesos): Permiso[] {
  if (rol.esSistema) return [...PERMISOS];
  const propios = new Set(rol.permisos);
  return PERMISOS.filter((permiso) => propios.has(permiso));
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

/**
 * Qué permisos abren cada ruta (alcanza con uno). El patrón se compara por
 * segmentos y `*` vale por un segmento cualquiera (un id). Gana la regla más
 * específica: más segmentos y, a igual cantidad, más segmentos literales. Así
 * `/productos/categorias` le gana a `/productos/*`.
 *
 * Una ruta sin regla solo exige sesión (ej. `/` o `/sin-acceso`).
 */
export const REGLAS_RUTA: readonly { patron: string; permisos: readonly Permiso[] }[] = [
  { patron: "/caja", permisos: ["caja.vender"] },
  { patron: "/caja/abonos", permisos: ["cuentas.abonar"] },
  // El detalle de un abono también se abre desde el estado de cuenta del cliente.
  { patron: "/caja/abonos/*", permisos: ["cuentas.abonar", "clientes.ver"] },
  { patron: "/caja/abonos/nuevo", permisos: ["cuentas.abonar"] },
  { patron: "/cierres", permisos: ["cierres.registrar", "cierres.revisar"] },
  { patron: "/cierres/nuevo", permisos: ["cierres.registrar"] },

  { patron: "/productos", permisos: ["productos.ver"] },
  { patron: "/productos/nuevo", permisos: ["productos.editar"] },
  { patron: "/productos/*", permisos: ["productos.editar"] },
  { patron: "/productos/categorias", permisos: ["productos.ver"] },

  { patron: "/clientes", permisos: ["clientes.ver"] },
  { patron: "/clientes/nuevo", permisos: ["clientes.editar"] },
  { patron: "/clientes/*/editar", permisos: ["clientes.editar"] },

  { patron: "/proveedores", permisos: ["proveedores.ver"] },
  { patron: "/proveedores/nuevo", permisos: ["proveedores.editar"] },
  { patron: "/proveedores/*/editar", permisos: ["proveedores.editar"] },
  { patron: "/proveedores/*/pago", permisos: ["proveedores.pagar"] },

  { patron: "/compras", permisos: ["compras.ver"] },
  { patron: "/compras/nueva", permisos: ["compras.registrar"] },

  { patron: "/inventario", permisos: ["inventario.ver"] },

  // El empleado registra los gastos pagados con el efectivo de su caja.
  { patron: "/gastos", permisos: ["gastos.registrar_caja", "gastos.gestionar"] },
  { patron: "/gastos/*/editar", permisos: ["gastos.gestionar"] },
  { patron: "/gastos/conceptos", permisos: ["gastos.gestionar"] },
  { patron: "/gastos/resumen", permisos: ["gastos.gestionar"] },
  { patron: "/gastos/fijos", permisos: ["gastos.gestionar"] },

  { patron: "/reportes", permisos: ["reportes.ver"] },
  { patron: "/fiscal", permisos: ["fiscal.configurar"] },
  { patron: "/usuarios", permisos: ["usuarios.gestionar"] },
];

function segmentos(ruta: string): string[] {
  return ruta.split("/").filter(Boolean);
}

const REGLAS = REGLAS_RUTA.map((regla) => {
  const partes = segmentos(regla.patron);
  return { ...regla, partes, literales: partes.filter((parte) => parte !== "*").length };
});

/** La regla que gobierna una ruta, o null si solo exige sesión. */
export function reglaDeRuta(pathname: string) {
  const ruta = segmentos(pathname);
  let elegida: (typeof REGLAS)[number] | null = null;

  for (const regla of REGLAS) {
    if (regla.partes.length > ruta.length) continue;
    const coincide = regla.partes.every((parte, i) => parte === "*" || parte === ruta[i]);
    if (!coincide) continue;

    const masEspecifica =
      !elegida ||
      regla.partes.length > elegida.partes.length ||
      (regla.partes.length === elegida.partes.length && regla.literales > elegida.literales);
    if (masEspecifica) elegida = regla;
  }

  return elegida;
}

export function puedeAccederRuta(accesos: Accesos, pathname: string): boolean {
  const regla = reglaDeRuta(pathname);
  return !regla || tieneAlguno(accesos, regla.permisos);
}

/** Rutas accesibles sin sesión iniciada. */
export const RUTAS_PUBLICAS = ["/login"] as const;

export function esRutaPublica(pathname: string): boolean {
  return RUTAS_PUBLICAS.some((ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`));
}

/** Adonde va quien tiene sesión pero ningún módulo. */
export const RUTA_SIN_ACCESO = "/sin-acceso";

// ---------------------------------------------------------------------------
// Navegación
// ---------------------------------------------------------------------------

/** Orden en que se muestran los grupos en la navegación. */
export const GRUPOS = ["Operación", "Gestión", "Administración"] as const;
export type GrupoModulo = (typeof GRUPOS)[number];

export type Modulo = {
  href: string;
  label: string;
  /** Agrupación en la navegación lateral. */
  grupo: GrupoModulo;
  /**
   * Icono del módulo. Es solo un `import type`, así que no arrastra React ni
   * nada del bundle de componentes al Edge Runtime del middleware.
   */
  icono: NombreIcono;
};

/** Se ve el módulo que el usuario puede abrir: lo decide `REGLAS_RUTA`. */
export const MODULOS: readonly Modulo[] = [
  { href: "/caja", label: "Caja / Ventas", grupo: "Operación", icono: "caja" },
  { href: "/cierres", label: "Cierres de caja", grupo: "Operación", icono: "cierres" },
  { href: "/productos", label: "Productos", grupo: "Gestión", icono: "productos" },
  { href: "/clientes", label: "Clientes", grupo: "Gestión", icono: "clientes" },
  { href: "/proveedores", label: "Proveedores", grupo: "Gestión", icono: "proveedores" },
  { href: "/compras", label: "Compras", grupo: "Gestión", icono: "compras" },
  { href: "/inventario", label: "Inventario", grupo: "Gestión", icono: "inventario" },
  { href: "/gastos", label: "Gastos", grupo: "Gestión", icono: "gastos" },
  { href: "/reportes", label: "Reportes", grupo: "Administración", icono: "reportes" },
  // Facturación fiscal (SAR): se enciende y se configura acá. Apagada, el resto
  // del sistema funciona igual que sin este módulo.
  { href: "/fiscal", label: "Facturación", grupo: "Administración", icono: "factura" },
  { href: "/usuarios", label: "Usuarios", grupo: "Administración", icono: "usuarios" },
];

/** Módulos que el usuario puede abrir, en el orden de la navegación. */
export function modulosVisibles(accesos: Accesos): readonly Modulo[] {
  return MODULOS.filter((modulo) => puedeAccederRuta(accesos, modulo.href));
}

/** Módulos visibles, ya agrupados y en el orden de `GRUPOS`. */
export function navegacionPorGrupo(
  accesos: Accesos,
): readonly { grupo: GrupoModulo; modulos: readonly Modulo[] }[] {
  const visibles = modulosVisibles(accesos);

  return GRUPOS.map((grupo) => ({
    grupo,
    modulos: visibles.filter((modulo) => modulo.grupo === grupo),
  })).filter((seccion) => seccion.modulos.length > 0);
}

/**
 * A dónde mandar después del login o ante un acceso denegado: Reportes, si no
 * Caja, si no el primer módulo visible. Siempre es una ruta que el usuario
 * puede abrir, así que no hay redirecciones en bucle.
 */
export function rutaPorDefecto(accesos: Accesos): string {
  if (tiene(accesos, "reportes.ver")) return "/reportes";
  if (tiene(accesos, "caja.vender")) return "/caja";
  return modulosVisibles(accesos)[0]?.href ?? RUTA_SIN_ACCESO;
}
