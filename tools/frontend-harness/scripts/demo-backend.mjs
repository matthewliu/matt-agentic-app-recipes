// The demo server's fake backend: a plain Node request handler for the host web session, the demo profile, and the
// fake AI routes. scripts/demo.mjs puts it in front of the web export. It is harness code only. No app installs it.
//
// It keeps the host session model: the session is an HttpOnly cookie, every write must send the X-CSRF-Token
// header, and the browser stores no auth state. It answers like the backend does (see the host
// src/session/provider.web.tsx and the ai-backend recipe), but it holds everything in memory, needs no Google
// setup, and calls no AI provider. Every new visitor starts signed in as the demo person.
import crypto from 'node:crypto';

import { DEMO_EMAIL, DEMO_PROFILE, safeNext } from './fake-backend.mjs';

const COOKIE = 'demo_session';

// Native sign-in (host client/src/session/native-flow.ts). The credential is fixed and public: it opens this fake
// backend only, and it has the format that the app checks (mbl1. and 43 characters). It is not a secret.
export const DEMO_MOBILE_TOKEN = `mbl1.${'harness-demo-credential-not-a-secret'.padEnd(43, '0')}`;
export const DEMO_MOBILE_REDIRECT = 'com.example.recipe-host://oauth/callback';
const MOBILE_SESSION_SECONDS = 30 * 24 * 60 * 60;
const MOBILE_BODY_LIMIT = 4096;
const AI_BODY_LIMIT = 98304; // the ai-backend recipe's limit
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const HOST_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;

/**
 * Check one `--allow-host` value: a host name with an optional port, as the browser sends it in the Host header
 * (for example `my-mac.example.ts.net:8443`). Returns it in lower case. A URL, a path, or a bad port throws.
 */
export function allowHostOption(value) {
  const host = String(value ?? '').toLowerCase();
  const [name, port, ...rest] = host.split(':');
  const portOk = port === undefined || (/^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535);
  if (!rest.length && HOST_NAME.test(name) && portOk) return host;
  throw new Error(`--allow-host needs a host name with an optional port, for example my-mac.example.ts.net:8443. Got "${value ?? ''}".`);
}

/** The warning that the gallery and the demo print when `--allow-host` adds host names. */
export function allowHostWarning(hosts) {
  return [
    `Also accepting the host ${hosts.join(', ')}. The server still listens on 127.0.0.1 only.`,
    'Warning: anyone who reaches this server through that name is signed in as the demo person, with no password.',
    'tailscale serve keeps it inside your tailnet. tailscale funnel puts it on the public internet. Prefer serve.',
    'When you are done, run tailscale serve reset or tailscale funnel reset.',
  ];
}

const CHAT_REPLY = ['Demo reply. ', 'No AI provider is connected, ', 'so this text is the same every time.'];

function json(res, status, body, headers = {}) {
  // A fixed length, not a chunked body: the browser then ends a request whose body the app never reads.
  const text = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': text.length, 'cache-control': 'no-store', ...headers });
  res.end(text);
}

const fail = (res, status, detail) => json(res, status, { detail });

/** Compare a sent token with the session token in constant time. */
function sameToken(sent, token) {
  if (typeof sent !== 'string') return false;
  const [a, b] = [Buffer.from(sent), Buffer.from(token)];
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const hasMobileToken = (req) => sameToken(req.headers.authorization, `Bearer ${DEMO_MOBILE_TOKEN}`);

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

/** The request body as text, or null when it is larger than the limit. */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        resolve(null);
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** A JSON body, or a sent error response and undefined. */
async function jsonBody(req, res, limit) {
  if ((req.headers['content-type'] ?? '').split(';')[0].trim() !== 'application/json') return void fail(res, 415, 'json_required');
  const text = await readBody(req, limit);
  if (text === null) return void fail(res, 413, 'request_too_large');
  try {
    return JSON.parse(text);
  } catch {
    return void fail(res, 422, 'invalid_json');
  }
}

/** The ai-backend recipe's ChatRequest rules: 1 to 24 messages, alternating from user, ending with user. */
function validChat(body) {
  const messages = body?.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 24) return false;
  let total = 0;
  for (const [i, m] of messages.entries()) {
    if (m?.role !== (i % 2 === 0 ? 'user' : 'assistant')) return false;
    if (typeof m.content !== 'string' || m.content.length < 1 || m.content.length > 8000) return false;
    total += m.content.length;
  }
  return total <= 16000 && messages.at(-1).role === 'user';
}

/**
 * Make the backend. Returns `handle(req, res)`, which answers a backend path and returns true, or returns false for
 * any other path (the caller serves the export). Options: `allowedHosts` (Host header values to accept; empty
 * accepts any) and `streamDelay` (ms between AI events).
 */
export function createDemoBackend({ allowedHosts = [], streamDelay = 120 } = {}) {
  /** Session id -> { signedIn, csrf }. */
  const sessions = new Map();
  /** Native sign-in code -> its PKCE challenge. A code works once. */
  const mobileCodes = new Map();

  /** The visitor's session. A new visitor gets a new HttpOnly cookie and starts signed in. */
  function session(req, res) {
    const id = readCookie(req, COOKIE);
    if (id && sessions.has(id)) return sessions.get(id);
    const fresh = crypto.randomBytes(24).toString('base64url');
    const s = { signedIn: true, csrf: crypto.randomBytes(24).toString('base64url') };
    sessions.set(fresh, s);
    res.setHeader('set-cookie', `${COOKIE}=${fresh}; HttpOnly; SameSite=Lax; Path=/`);
    return s;
  }

  /** True when the request may go on: signed in, and a write sends the session's CSRF token. */
  function allowed(req, res, s) {
    if (!s.signedIn) return void fail(res, 401, 'not_authenticated'), false;
    if (!hasMobileToken(req) && !SAFE_METHODS.has(req.method) && !sameToken(req.headers['x-csrf-token'], s.csrf)) return void fail(res, 403, 'csrf'), false;
    return true;
  }

  /**
   * The host's native sign-in routes. They set no cookie. The authorize route skips Google and the confirmation page.
   * The credential is fixed, so a sign-out answers 204 but does not end it: each device signs out by itself.
   */
  async function mobile(req, res, url) {
    const action = url.pathname.slice('/auth/mobile/'.length);
    const method = { authorize: 'GET', session: 'GET', token: 'POST', logout: 'POST' }[action];
    if (!method) return fail(res, 404, 'not_found');
    if (req.method !== method) return fail(res, 405, 'method_not_allowed');
    if (action === 'authorize') {
      const [challenge, state] = [url.searchParams.get('code_challenge') ?? '', url.searchParams.get('state') ?? ''];
      if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) return fail(res, 422, 'invalid_request');
      const code = crypto.randomBytes(32).toString('base64url');
      mobileCodes.set(code, challenge);
      res.writeHead(302, { location: `${DEMO_MOBILE_REDIRECT}?${new URLSearchParams({ code, state })}`, 'cache-control': 'no-store' });
      return res.end();
    }
    if (action === 'token') {
      const body = await jsonBody(req, res, MOBILE_BODY_LIMIT);
      if (body === undefined) return undefined;
      const challenge = mobileCodes.get(body?.code);
      mobileCodes.delete(body?.code);
      const sent = crypto.createHash('sha256').update(String(body?.code_verifier ?? '')).digest('base64url');
      if (!challenge || !sameToken(sent, challenge)) return fail(res, 400, 'invalid_grant');
      return json(res, 200, { access_token: DEMO_MOBILE_TOKEN, token_type: 'bearer', expires_in: MOBILE_SESSION_SECONDS });
    }
    if (!hasMobileToken(req)) return fail(res, 401, 'not_authenticated');
    if (action === 'session') return json(res, 200, { user_id: DEMO_PROFILE.user_id, email: DEMO_EMAIL, subject_kind: 'google' });
    res.writeHead(204, { 'cache-control': 'no-store' });
    return res.end();
  }

  async function stream(res, events) {
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    for (const event of events) {
      if (res.destroyed) return;
      res.write(`${JSON.stringify(event)}\n`);
      await new Promise((done) => setTimeout(done, streamDelay));
    }
    res.end();
  }

  return async function handle(req, res) {
    // A DNS-rebinding page would send its own host name. Refuse every Host but this server's.
    if (allowedHosts.length && !allowedHosts.includes(req.headers.host ?? '')) {
      res.writeHead(421, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Unknown host');
      return true;
    }
    const url = new URL(req.url, 'http://demo');
    const route = url.pathname;
    if (!route.startsWith('/api/') && !route.startsWith('/auth/')) return false;
    // Analytics is off in the demo: no config, so the app sends no page views. The request carries no cookie.
    if (route === '/api/analytics/config') return json(res, 200, null), true;
    if (route.startsWith('/auth/mobile/')) return await mobile(req, res, url), true;
    // The native app sends the demo credential and no cookie, so its writes need no CSRF token.
    const native = hasMobileToken(req);
    // The first backend request (the app asks /auth/session) sets the cookie. Static files need no session.
    const s = native ? { signedIn: true } : session(req, res);

    if (native && route.startsWith('/auth/')) return fail(res, 403, 'browser_session_required'), true;
    if (route === '/auth/session') {
      if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed'), true;
      if (!s.signedIn) return fail(res, 401, 'not_authenticated'), true;
      return json(res, 200, { user_id: DEMO_PROFILE.user_id, email: DEMO_EMAIL, csrf_token: s.csrf }), true;
    }
    if (route === '/auth/login') {
      // The demo sign-in needs no Google account: it signs in the demo person and goes to the checked next path.
      s.signedIn = true;
      res.writeHead(302, { location: safeNext(url.searchParams.get('next')), 'cache-control': 'no-store' });
      res.end();
      return true;
    }
    if (route === '/auth/logout') {
      if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed'), true;
      if (!sameToken(req.headers['x-csrf-token'], s.csrf)) return fail(res, 403, 'csrf'), true;
      s.signedIn = false;
      s.csrf = crypto.randomBytes(24).toString('base64url');
      res.writeHead(204, { 'cache-control': 'no-store' });
      res.end();
      return true;
    }

    if (route === '/api/me') {
      if (!allowed(req, res, s)) return true;
      if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed'), true;
      return json(res, 200, DEMO_PROFILE), true;
    }

    if (route === '/api/ai/chat') {
      if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed'), true;
      // As in the ai-backend recipe: only the phone app's credential passes. Every other bearer is refused.
      if (req.headers.authorization && !native) return fail(res, 403, 'browser_session_required'), true;
      if (!allowed(req, res, s)) return true;
      const body = await jsonBody(req, res, AI_BODY_LIMIT);
      if (body === undefined) return true;
      if (!validChat(body)) return fail(res, 422, 'invalid_chat_request'), true;
      await stream(res, [...CHAT_REPLY.map((text) => ({ type: 'delta', text })), { type: 'done' }]);
      return true;
    }

    return fail(res, 404, 'not_found'), true;
  };
}
