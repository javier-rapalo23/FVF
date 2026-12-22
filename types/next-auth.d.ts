import type { DefaultSession } from "next-auth";

import type { Permiso } from "@/lib/permisos";

/** Acceso del usuario: ver `DatosSesion` en `lib/sesion.ts`. */
type Acceso = {
  rolId: number;
  rolVersion: number;
  esSistema: boolean;
  permisos: Permiso[];
  sucursalId: number | null;
};

declare module "next-auth" {
  interface Session {
    user: { id: string } & Acceso & DefaultSession["user"];
  }

  /** Lo que devuelve `authorize()` en el provider de credenciales. */
  interface User {
    rolId: number;
    rolVersion: number;
    esSistema: boolean;
    permisos: Permiso[];
    sucursalId: number | null;
  }
}

// `next-auth/jwt` solo reexporta `@auth/core/jwt`, así que la augmentacion del
// token tiene que declararse sobre el módulo original.
declare module "@auth/core/jwt" {
  interface JWT extends Acceso {
    id: string;
  }
}
