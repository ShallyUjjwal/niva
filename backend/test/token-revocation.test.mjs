// Token revocation — proves that a stateless JWT can be killed server-side.
//
// Covers:
//   • logout-all invalidates the token that called it
//   • a fresh login still works and is independent of another account's logout
//   • a password change invalidates the old token and returns a replacement
//   • the replacement token works and the new password logs in
//
// Run: node backend/test/token-revocation.test.mjs
// Requires API_BASE + DATABASE_URL pointing at the disposable test instance.
import { assertIsolation } from './isolation-guard.mjs';

assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
const stamp = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
const password = `pw-${stamp}-a`;
const nextPassword = `pw-${stamp}-b`;

let passed = 0;
let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, body: data };
}

async function signup(label) {
  const email = `${label}.${stamp}@example.com`;
  const res = await api('/api/auth/signup', {
    method: 'POST',
    body: { email, password },
  });
  return { email, token: res.body?.token, status: res.status };
}

const a = await signup('revoke.a');
const b = await signup('revoke.b');
ok('two throwaway accounts created', a.status === 201 && b.status === 201 && !!a.token && !!b.token);

ok('token works before revocation', (await api('/api/auth/me', { token: a.token })).status === 200);

const logoutAll = await api('/api/auth/logout-all', { method: 'POST', token: a.token, body: {} });
ok('logout-all succeeds', logoutAll.status === 200 && logoutAll.body?.ok === true);

ok('revoked token is rejected', (await api('/api/auth/me', { token: a.token })).status === 401);
ok('other account is unaffected', (await api('/api/auth/me', { token: b.token })).status === 200);

const relogin = await api('/api/auth/login', {
  method: 'POST',
  body: { email: a.email, password },
});
ok('fresh login after revocation works', relogin.status === 200 && !!relogin.body?.token);
ok('fresh login token is valid', (await api('/api/auth/me', { token: relogin.body.token })).status === 200);

const changed = await api('/api/auth/me', {
  method: 'PATCH',
  token: relogin.body.token,
  body: { password: nextPassword },
});
ok('password change succeeds and returns a replacement token', changed.status === 200 && typeof changed.body?.token === 'string');

ok('pre-change token is rejected', (await api('/api/auth/me', { token: relogin.body.token })).status === 401);
ok('replacement token is valid', (await api('/api/auth/me', { token: changed.body.token })).status === 200);

const oldPasswordLogin = await api('/api/auth/login', {
  method: 'POST',
  body: { email: a.email, password },
});
ok('old password no longer works', oldPasswordLogin.status === 401);

const newPasswordLogin = await api('/api/auth/login', {
  method: 'POST',
  body: { email: a.email, password: nextPassword },
});
ok('new password works', newPasswordLogin.status === 200 && !!newPasswordLogin.body?.token);

console.log(`\nTOKEN REVOCATION: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
