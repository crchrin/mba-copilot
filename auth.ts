import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { authConfig } from './auth.config';
import { roleForPassword } from '@/lib/roles';

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  trustHost: true,
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  providers: [
    Credentials({
      credentials: {
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const expected = process.env.AUTH_PASSWORD;
        if (!expected) {
          // A missing password is a setup problem, not a wrong guess. Throwing makes
          // Auth.js report a server error, which the sign-in page words differently.
          throw new Error('AUTH_PASSWORD is not set');
        }
        // The site password signs in the owner; the optional guest password, a guest who
        // can ask questions but not change documents (see lib/roles.ts).
        const role = roleForPassword(credentials?.password);
        if (!role) {
          return null;
        }

        return role === 'owner'
          ? { id: 'user', email: 'user@mba-copilot', role }
          : { id: 'guest', email: 'guest@mba-copilot', role };
      },
    }),
  ],
});