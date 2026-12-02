/**
 * Who a signed-in session is. The owner signed in with AUTH_PASSWORD and can do
 * everything. A guest signed in with AUTH_GUEST_PASSWORD (optional): they can ask
 * questions about the owner's documents, but not upload, move or delete them.
 */
export type Role = 'owner' | 'guest';

/**
 * The backend calls a guest may make, by method and path (as forwarded to /backend/...).
 * Everything else, including every upload, move and delete, is the owner's alone. It's an
 * allowlist, so a backend route added later stays owner-only until it's listed here.
 */
const GUEST_CALLS: ReadonlySet<string> = new Set([
  'GET documents', // the sidebar's list, so a guest can choose what to search
  'GET diagnostics', // the "Setup needs attention" banner
  'GET health',
  'POST chat', // asking a question
]);

/** What a guest is told when they try something only the owner may do. */
export const GUEST_FORBIDDEN =
  "You're signed in as a guest: you can ask questions, but only the owner can change documents.";

/** Whether a session of this role may make this backend call. Unknown roles may not. */
export function mayCallBackend(role: unknown, method: string, path: string): boolean {
  if (role === 'owner') return true;
  if (role !== 'guest') return false;
  return GUEST_CALLS.has(`${method.toUpperCase()} ${path}`);
}

/** Which password, if any, these credentials match. The owner's password wins a tie. */
export function roleForPassword(
  password: unknown,
  env: Record<string, string | undefined> = process.env,
): Role | null {
  if (typeof password !== 'string' || !password) return null;
  if (env.AUTH_PASSWORD && password === env.AUTH_PASSWORD) return 'owner';
  if (env.AUTH_GUEST_PASSWORD && password === env.AUTH_GUEST_PASSWORD) return 'guest';
  return null;
}
