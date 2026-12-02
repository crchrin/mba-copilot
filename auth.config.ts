import type { DefaultSession, NextAuthConfig } from 'next-auth';
import type { Role } from '@/lib/roles';
import { sessionToken } from '@/lib/session-password';

// The role travels on the signed-in user, the session token and the session.
declare module 'next-auth' {
  interface User {
    role?: Role;
  }
  interface Session {
    user: DefaultSession['user'] & { role: Role };
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    role?: Role;
  }
}

export const authConfig = {
  pages: {
    signIn: '/auth/signin',
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const isAuthPage = nextUrl.pathname.startsWith('/auth');

      if (isAuthPage) {
        if (isLoggedIn) return Response.redirect(new URL('/', nextUrl));
        return true;
      }

      return isLoggedIn;
    },
    // Each session remembers which password it signed in with, so changing
    // AUTH_PASSWORD signs everyone out (see lib/session-password.ts).
    // It also remembers the session's role: owner or guest (see lib/roles.ts).
    jwt({ token, user }) {
      return sessionToken(token, { signingIn: Boolean(user), role: user?.role });
    },
    // Tells the browser and the API routes the role; anything unexpected counts as a guest.
    session({ session, token }) {
      session.user.role = token.role === 'owner' ? 'owner' : 'guest';
      return session;
    },
  },
  providers: [], // Will be added in auth.ts
} satisfies NextAuthConfig;