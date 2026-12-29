// Exercises the production HTTP boundaries with temporary test credentials.
// MongoDB points to a closed local port: this check never accesses live poems.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { encode } = require('next-auth/jwt');
const listener = createServer();
await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const secret = randomBytes(32).toString('base64');
const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(port)], {
  windowsHide: true,
  env: { ...process.env, ENABLE_LEGACY_AUTHOR_WORKSPACE: 'true', NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret,
    GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', ADMIN_EMAILS: 'owner@example.com',
    MONGODB_URI: 'mongodb://127.0.0.1:1/poetry_db?serverSelectionTimeoutMS=500',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
child.stdout.on('data', (data) => { logs += data; });
child.stderr.on('data', (data) => { logs += data; });
const request = (path, init = {}) => fetch(`${origin}${path}`, { redirect: 'manual', ...init });
const token = async (email, options = {}) => encode({ token: { email }, secret, maxAge: 3600, ...options });
const cookie = (value) => `next-auth.session-token=${value}`;

try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { await request('/admin/login'); ready = true; break; } catch { await delay(200); }
    if (child.exitCode !== null) break;
  }
  assert.ok(ready, `Server failed to start: ${logs}`);
  const login = await request('/admin/login');
  assert.equal(login.status, 200);
  assert.match(await login.text(), /Sign in with Google/);
  for (const path of ['/admin', '/admin/poems/0123456789abcdef01234567']) {
    const result = await request(path);
    assert.equal(result.status, 307);
    assert.match(result.headers.get('location'), /\/admin\/login$/);
  }
  for (const [path, method] of [['/api/poems/add', 'POST'], ['/api/poems/0123456789abcdef01234567', 'PUT']]) {
    assert.equal((await request(path, { method, headers: { origin } })).status, 401);
  }
  const providers = await (await request('/api/auth/providers')).json();
  assert.equal(providers.google.id, 'google');
  const csrf = await request('/api/auth/csrf');
  assert.equal(csrf.status, 200);
  assert.ok((await csrf.json()).csrfToken);

  const allowedCookie = cookie(await token('owner@example.com'));
  for (const path of ['/api/poems/add', '/api/poems/0123456789abcdef01234567']) {
    const method = path.endsWith('add') ? 'POST' : 'PUT';
    for (const forbiddenOrigin of [undefined, 'https://attacker.example']) {
      const headers = { cookie: allowedCookie, ...(forbiddenOrigin ? { origin: forbiddenOrigin } : {}) };
      assert.equal((await request(path, { method, headers })).status, 403);
    }
  }
  // A valid session reaches ID validation, without ever touching MongoDB.
  assert.equal((await request('/api/poems/invalid', {
    method: 'PUT', headers: { origin, cookie: allowedCookie },
  })).status, 400);
  for (const invalidToken of [await token('removed@example.com'),
    await token('owner@example.com', { maxAge: -3600 }),
    await token('owner@example.com', { secret: 'different-test-secret' })]) {
    assert.equal((await request('/api/poems/invalid', {
      method: 'PUT', headers: { origin, cookie: cookie(invalidToken) },
    })).status, 401);
  }
  console.log('PASS: protected pages, write authorization, CSRF origin checks, revoked/expired/tampered sessions, and auth endpoints. No live database accessed.');
} finally {
  child.kill();
}
