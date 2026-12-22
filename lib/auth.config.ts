import type { NextAuthConfig } from "next-auth";
import { NextResponse } from "next/server";

import { esRutaPublica, puedeAccederRuta, rutaPorDefecto } from "@/lib/permisos";

/**
 * Configuracion de Auth.js compartida entre el middleware (Edge Runtime) y el
 * runtime de Node.
 *
 * El provider de credenciales NO vive acá porque necesita Prisma y bcrypt, que
 * no corren en Edge. Se agrega en `lib/auth.ts`, que es el archivo que usan las
 * rutas y los server components.
 */
export const authConfig = {
  trustHost: true,
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [],
  callbacks: {
    /**
     * Chequeo centralizado de sesión y permisos. Lo invoca el middleware para
     * toda ruta que matchee (ver `middleware.ts`). Decide solo con el JWT; si
     * los permisos del rol cambiaron, el layout del dashboard refresca el JWT.
     */
    authorized({ auth, request: { nextUrl } }) {
      const usuario = auth?.user;
      const { pathname } = nextUrl;

      if (esRutaPublica(pathname)) {
        // Alguien con sesión activa no debería quedarse en el login.
        if (usuario) {
          return NextResponse.redirect(
            new URL(rutaPorDefecto(usuario), nextUrl),
          );
        }
        return true;
      }

      // Sin sesión: Auth.js redirige al login con el callbackUrl correspondiente.
      if (!usuario) return false;

      if (!puedeAccederRuta(usuario, pathname)) {
        return NextResponse.redirect(
          new URL(rutaPorDefecto(usuario), nextUrl),
        );
      }

      return true;
    },

    // Rol, permisos y sucursal viajan en el JWT para que el middleware pueda
    // resolver el acceso sin tocar la base de datos. El refresco (`trigger:
    // "update"`) lo resuelve `lib/auth.ts`, que sí puede leer la base.
    jwt({ token, user }) {
      if (user) {
        // `user.id` es opcional en el tipo base de Auth.js; nuestro provider siempre lo devuelve.
        token.id = user.id ?? token.sub ?? "";
        token.rolId = user.rolId;
        token.rolVersion = user.rolVersion;
        token.esSistema = user.esSistema;
        token.permisos = user.permisos;
        token.sucursalId = user.sucursalId;
      }
      return token;
    },

    session({ session, token }) {
      session.user.id = token.id;
      session.user.rolId = token.rolId;
      session.user.rolVersion = token.rolVersion;
      session.user.esSistema = token.esSistema;
      // Un JWT de antes de los roles configurables no trae permisos: queda sin
      // acceso hasta que el layout lo refresque o se vuelva a iniciar sesión.
      session.user.permisos = token.permisos ?? [];
      session.user.sucursalId = token.sucursalId;
      return session;
    },
  },
} satisfies NextAuthConfig;
