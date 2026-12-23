// Client-side check of the `next` path that the sign-in screen passes to the host signIn().
// It adds a layer in front of the host check (signIn and the server's /auth/login); it does not replace it.

const FALLBACK = '/home';

function isSafe(path: string): boolean {
  if (!path.startsWith('/')) return false; // relative paths and schemes such as javascript: or https:
  if (path.startsWith('//')) return false; // protocol-relative URL to another host
  if (path.includes('\\')) return false; // browsers read "/\" as "//"
  if (/[\u0000-\u001f\u007f]/.test(path)) return false; // control characters, tabs, and newlines
  return true;
}

// The host safeNextPath has the same cap.
const MAX_LENGTH = 512;
// Percent-decode rounds. A value that still changes after this many rounds is rejected.
const DECODE_ROUNDS = 3;

/**
 * Returns `value` when it is a same-app path, or "/home".
 * It checks the raw value and each percent-decode of it until the value stops changing, so "%2F%2Fevil.example"
 * and "%252F%252Fevil.example" fail too. The sign-in page itself is never a destination: a signed-in visitor
 * sent to /login would stay on the sign-in screen.
 */
export function safeNextPath(value: string | string[] | null | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || raw.length > MAX_LENGTH || !isSafe(raw)) return FALLBACK;
  let current = raw;
  for (let round = 0; ; round += 1) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      // A malformed escape in the raw value fails. After a decode, a bare "%" (from "%25") is plain text: stop.
      if (round === 0) return FALLBACK;
      break;
    }
    if (!isSafe(decoded)) return FALLBACK;
    if (decoded === current) break;
    if (round + 1 >= DECODE_ROUNDS) return FALLBACK;
    current = decoded;
  }
  const path = (current.split(/[?#]/)[0] ?? '').replace(/\/+$/, '');
  return path === '/login' ? FALLBACK : raw;
}
