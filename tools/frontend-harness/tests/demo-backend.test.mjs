// The demo backend keeps the host session model (HttpOnly cookie, CSRF on writes) and answers the profile and AI
// routes in memory.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';

import { DEMO_EMAIL, DEMO_PROFILE } from '../scripts/fake-backend.mjs';
import { allowHostOption, allowHostWarning, createDemoBackend, DEMO_MOBILE_REDIRECT, DEMO_MOBILE_TOKEN } from '../scripts/demo-backend.mjs';

async function start(options = {}) {
  const backend = createDemoBackend({ streamDelay: 0, ...options });
  const server = http.createServer(async (req, res) => {
    if (!(await backend(req, res))) {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('static');
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

/** A tiny browser: keeps the session cookie between requests. */
function visitor(base) {
  let cookie = '';
  return async (path, init = {}) => {
    const response = await fetch(`${base}${path}`, { redirect: 'manual', ...init, headers: { ...(init.headers ?? {}), ...(cookie ? { cookie } : {}) } });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return response;
  };
}

const post = (body, csrf) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
  body: JSON.stringify(body),
});

test('a new visitor is signed in with an HttpOnly cookie; sign-out needs the CSRF token', async () => {
  const { server, base } = await start();
  try {
    const go = visitor(base);
    const first = await go('/auth/session');
    assert.equal(first.status, 200);
    assert.match(first.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Path=\//);
    const { email, csrf_token: csrf } = await first.json();
    assert.equal(email, DEMO_EMAIL);

    assert.equal((await go('/auth/logout', { method: 'POST' })).status, 403);
    assert.equal((await go('/auth/logout', { method: 'POST', headers: { 'x-csrf-token': 'wrong' } })).status, 403);
    assert.equal((await go('/auth/logout', { method: 'POST', headers: { 'x-csrf-token': csrf } })).status, 204);
    assert.equal((await go('/auth/session')).status, 401);
    assert.equal((await go('/api/me')).status, 401);

    const login = await go('/auth/login?next=%2F%2Fevil.example');
    assert.equal(login.status, 302);
    assert.equal(login.headers.get('location'), '/home');
    const again = await go('/auth/login?next=%2Ffeed');
    assert.equal(again.headers.get('location'), '/feed');
    assert.equal((await go('/auth/session')).status, 200);
  } finally {
    server.close();
  }
});

test('Home can read the demo profile', async () => {
  const { server, base } = await start();
  try {
    const go = visitor(base);
    const session = await (await go('/auth/session')).json();
    const result = await go('/api/me');
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), DEMO_PROFILE);
    assert.equal(session.user_id, DEMO_PROFILE.user_id);
    assert.equal((await go('/api/items')).status, 404);
  } finally {
    server.close();
  }
});

test('the AI chat route streams NDJSON events and checks the request', async () => {
  const { server, base } = await start();
  try {
    const go = visitor(base);
    const { csrf_token: csrf } = await (await go('/auth/session')).json();
    const messages = [{ role: 'user', content: 'Hello' }];

    const chat = await go('/api/ai/chat', post({ messages }, csrf));
    assert.equal(chat.status, 200);
    assert.match(chat.headers.get('content-type'), /application\/x-ndjson/);
    const events = (await chat.text()).trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(events.slice(0, -1).every((e) => e.type === 'delta' && typeof e.text === 'string'));
    assert.deepEqual(events.at(-1), { type: 'done' });

    // The Item draft route is gone with the Items example.
    assert.equal((await go('/api/ai/item-draft', post({ messages }, csrf))).status, 404);

    assert.equal((await go('/api/ai/chat', post({ messages }))).status, 403);
    assert.equal((await go('/api/ai/chat', post({ messages: [{ role: 'assistant', content: 'x' }] }, csrf))).status, 422);
    assert.equal((await go('/api/ai/chat', { ...post({ messages }, csrf), headers: { ...post({}, csrf).headers, authorization: 'Bearer x' } })).status, 403);
    assert.equal((await go('/api/ai/chat')).status, 405);
  } finally {
    server.close();
  }
});

test('static paths pass through; unknown backend paths and unknown hosts are refused', async () => {
  const { server, base } = await start({ allowedHosts: ['demo.test:1'] });
  try {
    assert.equal((await fetch(`${base}/auth/session`)).status, 421);
    server.close();
    const open = await start();
    try {
      const page = await fetch(`${open.base}/pricing`);
      assert.equal(await page.text(), 'static');
      assert.equal(page.headers.get('set-cookie'), null);
      assert.equal((await fetch(`${open.base}/api/unknown`)).status, 404);
      const analytics = await fetch(`${open.base}/api/analytics/config`);
      assert.equal(await analytics.json(), null);
      assert.equal(analytics.headers.get('set-cookie'), null);
    } finally {
      open.server.close();
    }
  } finally {
    server.close();
  }
});

test('--allow-host takes a host name with an optional port, and nothing else', () => {
  assert.equal(allowHostOption('My-Mac.Example.ts.net:8443'), 'my-mac.example.ts.net:8443');
  assert.equal(allowHostOption('my-mac.example.ts.net'), 'my-mac.example.ts.net');
  for (const bad of [undefined, '', 'https://my-mac.ts.net', 'my-mac.ts.net/path', 'my-mac.ts.net:', 'my-mac.ts.net:0', 'my-mac.ts.net:70000', 'a b', '-x.ts.net', 'x.ts.net:1:2']) {
    assert.throws(() => allowHostOption(bad), /--allow-host needs a host name/, String(bad));
  }
});

test('an allowed host passes the Host check; other hosts stay refused; the warning names funnel', async () => {
  const { server } = await start({ allowedHosts: ['127.0.0.1:1', 'my-mac.ts.net:8443'] });
  // fetch() does not send a custom Host header, so these requests use http directly.
  const statusFor = (host) =>
    new Promise((done, fail) => {
      http.get({ host: '127.0.0.1', port: server.address().port, path: '/auth/session', headers: { host } }, (res) => {
        res.resume();
        done(res.statusCode);
      }).on('error', fail);
    });
  try {
    assert.equal(await statusFor('my-mac.ts.net:8443'), 200);
    assert.equal(await statusFor('my-mac.ts.net'), 421);
    assert.equal(await statusFor('evil.example'), 421);
  } finally {
    server.close();
  }
  const warning = allowHostWarning(['my-mac.ts.net:8443']).join('\n');
  assert.match(warning, /my-mac\.ts\.net:8443/);
  assert.match(warning, /127\.0\.0\.1 only/);
  assert.match(warning, /funnel puts it on the public internet/);
});

test('native sign-in: PKCE code exchange, then the bearer credential opens the native routes without a cookie', async () => {
  const { server, base } = await start();
  const go = (path, init = {}) => fetch(`${base}${path}`, { redirect: 'manual', ...init });
  const bearer = { authorization: `Bearer ${DEMO_MOBILE_TOKEN}` };
  try {
    assert.match(DEMO_MOBILE_TOKEN, /^mbl1\.[A-Za-z0-9_-]{43}$/); // the format native-flow.ts checks
    const verifier = 'v'.repeat(64);
    const state = 's'.repeat(64);
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const authorize = async () => {
      const response = await go(`/auth/mobile/authorize?${new URLSearchParams({ code_challenge: challenge, state })}`);
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('set-cookie'), null);
      const [target, query] = response.headers.get('location').split('?');
      assert.equal(target, DEMO_MOBILE_REDIRECT);
      const params = new URLSearchParams(query);
      assert.equal(params.get('state'), state);
      assert.match(params.get('code'), /^[A-Za-z0-9_-]{43}$/);
      return params.get('code');
    };
    const code = await authorize();
    const token = await go('/auth/mobile/token', post({ code, code_verifier: verifier }));
    assert.equal(token.status, 200);
    assert.deepEqual(await token.json(), { access_token: DEMO_MOBILE_TOKEN, token_type: 'bearer', expires_in: 2592000 });
    assert.equal((await go('/auth/mobile/token', post({ code, code_verifier: verifier }))).status, 400); // used
    assert.equal((await go('/auth/mobile/token', post({ code: await authorize(), code_verifier: 'wrong' }))).status, 400);
    assert.equal((await go('/auth/mobile/authorize?state=x')).status, 422);

    assert.equal((await go('/auth/mobile/session')).status, 401);
    assert.equal((await go('/auth/mobile/session', { headers: { authorization: 'Bearer x' } })).status, 401);
    const session = await go('/auth/mobile/session', { headers: bearer });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).email, DEMO_EMAIL);

    const me = await go('/api/me', { headers: bearer });
    assert.deepEqual(await me.json(), DEMO_PROFILE);
    assert.equal(me.headers.get('set-cookie'), null);
    const chat = post({ messages: [{ role: 'user', content: 'Hi' }] });
    const reply = await go('/api/ai/chat', { ...chat, headers: { ...chat.headers, ...bearer } });
    assert.equal(reply.status, 200);
    assert.match(await reply.text(), /"type":"done"/);
    assert.equal((await go('/auth/session', { headers: bearer })).status, 403);
    assert.equal((await go('/auth/mobile/logout', { method: 'POST', headers: bearer })).status, 204);
  } finally {
    server.close();
  }
});
