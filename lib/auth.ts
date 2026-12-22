import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";

import { authConfig } from "@/lib/auth.config";
import { prisma } from "@/lib/prisma";
import { datosDeSesion, SELECT_VIGENTE } from "@/lib/sesion";

export const {
  handlers,
  auth,
  signIn,
  signOut,
  unstable_update: actualizarSesion,
} = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    /**
     * Igual que en `auth.config.ts`, más el refresco: cuando el layout detecta
     * que el rol o la sucursal cambiaron, `refrescarSesion` dispara un
     * `update` y acá se vuelven a leer de la base. Este archivo corre en Node,
     * así que puede usar Prisma; el middleware nunca llega a este caso.
     */
    async jwt(parametros) {
      const token = authConfig.callbacks.jwt(parametros);
      if (parametros.trigger !== "update") return token;

      const vigente = await prisma.usuario.findUnique({
        where: { id: Number(token.id) },
        select: SELECT_VIGENTE,
      });
      // Desactivado o borrado: sin token no hay sesión.
      if (!vigente?.activo) return null;

      return { ...token, ...datosDeSesion(vigente) };
    },
  },
  providers: [
    Credentials({
      name: "Credenciales",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email;
        const password = credentials?.password;

        if (typeof email !== "string" || typeof password !== "string") {
          return null;
        }

        const usuario = await prisma.usuario.findUnique({
          where: { email: email.toLowerCase().trim() },
          select: { ...SELECT_VIGENTE, email: true, passwordHash: true },
        });

        if (!usuario || !usuario.activo) return null;

        const passwordValida = await bcrypt.compare(password, usuario.passwordHash);
        if (!passwordValida) return null;

        await prisma.usuario.update({
          where: { id: usuario.id },
          data: { ultimoAccesoEn: new Date() },
        });

        return {
          id: String(usuario.id),
          name: usuario.nombre,
          email: usuario.email,
          ...datosDeSesion(usuario),
        };
      },
    }),
  ],
});
