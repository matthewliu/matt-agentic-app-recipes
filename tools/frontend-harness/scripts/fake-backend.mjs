// A fake backend for the host web session, set up as Playwright routes on one browser context.
// The real host (src/session/provider.web.tsx) asks GET /auth/session who is signed in, sends the visitor to
// /auth/login?next=... to sign in, and POSTs /auth/logout with the X-CSRF-Token header. These routes answer
// those requests the way the backend does, so the harness tests the real provider with no server. It sets no
// cookie, so it cannot prove HttpOnly behavior or the real server's checks.

export const DEMO_EMAIL = 'demo@example.com';
export const DEMO_PROFILE = {
  user_id: 'google:demo',
  timezone: 'UTC',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};
export const DEMO_CSRF = 'harness-csrf-token';

/**
 * Session states: in (200), out (401), denied (403 not_allowed), unconfigured (503), error (500),
 * and loading (the session request never answers).
 */
export const SESSION_STATES = ['in', 'out', 'denied', 'unconfigured', 'error', 'loading'];

/**
 * The checked `next` path of a sign-in, or /home. The rules match the kit check: one leading slash, no backslash,
 * no control characters. The demo server (scripts/demo-backend.mjs) uses the same check.
 */
export function safeNext(next) {
  const safe = !!next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && !/[\u0000-\u001f\u007f]/.test(next);
  return safe ? next : '/home';
}

/**
 * Install the routes. Returns a handle: `state` (change it at any time), `logoutCsrf` (the X-CSRF-Token of the
 * last logout request, or null), and `loginNext` (the next parameter of the last sign-in request, or null).
 */
export async function fakeBackend(context, state = 'in') {
  if (!SESSION_STATES.includes(state)) throw new Error(`Unknown session state ${state}`);
  const handle = { state, logoutCsrf: null, loginNext: null };

  await context.route('**/auth/session', (route) => {
    switch (handle.state) {
      case 'in':
        return route.fulfill({ status: 200, json: { user_id: DEMO_PROFILE.user_id, email: DEMO_EMAIL, csrf_token: DEMO_CSRF } });
      case 'out':
        return route.fulfill({ status: 401, json: { detail: 'not_authenticated' } });
      case 'denied':
        return route.fulfill({ status: 403, json: { detail: 'not_allowed' } });
      case 'unconfigured':
        return route.fulfill({ status: 503, json: { detail: 'not_configured' } });
      case 'error':
        return route.fulfill({ status: 500, json: { detail: 'server_error' } });
      default:
        return undefined; // loading: never answer
    }
  });

  await context.route('**/api/me', (route) => handle.state === 'in'
    ? route.fulfill({ status: 200, json: DEMO_PROFILE })
    : route.fulfill({ status: 401, json: { detail: 'not_authenticated' } }));

  // Google sign-in always succeeds here: the backend sets the session and redirects to the checked next path.
  // The check has the same rules as the kit check (one leading slash, no backslash, no control characters), so a
  // client regression cannot pass here. This fake does not prove the real server check: that needs a generated app.
  await context.route('**/auth/login?**', (route) => {
    const next = new URL(route.request().url()).searchParams.get('next');
    handle.loginNext = next;
    handle.state = 'in';
    return route.fulfill({ status: 302, headers: { location: safeNext(next) } });
  });

  await context.route('**/auth/logout', (route) => {
    handle.logoutCsrf = route.request().headers()['x-csrf-token'] ?? null;
    if (route.request().method() !== 'POST' || handle.logoutCsrf !== DEMO_CSRF) return route.fulfill({ status: 403, json: { detail: 'csrf' } });
    handle.state = 'out';
    return route.fulfill({ status: 204 });
  });

  return handle;
}

/** The fixed reply of the fake AI chat route, as NDJSON delta events. */
export const FAKE_REPLY = ['Here is a short reply ', 'from the fake provider. ', 'It streams in three parts.'];

/**
 * The ai-backend chat route, as a Playwright route. Modes for `handle.chat`: 'reply', 'hang' (headers never
 * come, so Stop has something to stop), and 'limit' (429). Each request is recorded in `handle.requests` with
 * its path, method, headers, and parsed JSON body.
 */
export async function fakeAi(context) {
  const handle = { chat: 'reply', requests: [] };
  const record = (route) => {
    const request = route.request();
    let body = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = null;
    }
    handle.requests.push({ path: new URL(request.url()).pathname, method: request.method(), headers: request.headers(), body });
    return request.headers()['x-csrf-token'] === DEMO_CSRF && request.method() === 'POST';
  };
  const ndjson = (events) => ({
    status: 200,
    headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' },
    body: events.map((e) => `${JSON.stringify(e)}\n`).join(''),
  });

  await context.route('**/api/ai/chat', (route) => {
    if (!record(route)) return route.fulfill({ status: 403, json: { detail: 'csrf_failed' } });
    if (handle.chat === 'hang') return undefined;
    if (handle.chat === 'limit') return route.fulfill({ status: 429, json: { detail: 'usage_limit' } });
    return route.fulfill(ndjson([...FAKE_REPLY.map((text) => ({ type: 'delta', text })), { type: 'done' }]));
  });
  return handle;
}
