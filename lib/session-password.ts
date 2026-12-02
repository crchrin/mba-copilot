import { createHmac } from 'node:crypto';
import type { Role } from './roles.ts';

/**
 * A stamp of the site's password, or null when the password or AUTH_SECRET is
 * missing. It is keyed with AUTH_SECRET, so a session never holds the password,
 * and the stamp can't be checked against guesses without the secret.
 */
export function passwordStamp(password: string | undefined, secret: string | undefined): string | null {
  if (!password || !secret) return null;
  return createHmac('sha256', secret).update(`mba-copilot site password\0${password}`).digest('hex');
}

/**
 * The stamp a session of this role must carry, or null when that role can't sign in.
 * A guest's stamp covers both passwords, so changing either one signs guests out, and
 * removing the guest password does too.
 */
export function roleStamp(role: Role, env: Record<string, string | undefined>): string | null {
  if (role === 'owner') return passwordStamp(env.AUTH_PASSWORD, env.AUTH_SECRET);
  if (!env.AUTH_PASSWORD || !env.AUTH_GUEST_PASSWORD) return null;
  return passwordStamp(`guest\0${env.AUTH_PASSWORD}\0${env.AUTH_GUEST_PASSWORD}`, env.AUTH_SECRET);
}

/**
 * The Auth.js `jwt` callback's rule. Signing in stamps the session with its role
 * (owner unless said otherwise) and that role's current password; afterwards the
 * session lasts only while that stamp still matches. So a new AUTH_PASSWORD signs
 * everyone out on their next request, and a new AUTH_GUEST_PASSWORD signs guests out.
 * Sessions from before roles existed signed in with AUTH_PASSWORD, so they are owners.
 * Returning null tells Auth.js to delete the session cookie.
 */
export function sessionToken<T extends Record<string, unknown>>(
  token: T,
  { signingIn, role }: { signingIn: boolean; role?: Role },
  env: Record<string, string | undefined> = process.env,
): (T & { passwordStamp: string; role: Role }) | null {
  const sessionRole: Role = signingIn ? (role ?? 'owner') : token.role === 'guest' ? 'guest' : 'owner';
  const current = roleStamp(sessionRole, env);
  if (!current) return null;
  if (signingIn) return { ...token, passwordStamp: current, role: sessionRole };
  return token.passwordStamp === current ? { ...token, passwordStamp: current, role: sessionRole } : null;
}
