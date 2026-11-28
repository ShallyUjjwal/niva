// Email verification + password recovery.
//
// The server writes messages through the test-only `file` adapter into
// EMAIL_TEST_OUTBOX. The suite reads the token that a real provider would have
// delivered, proving the actual HTTP flow without logging token values.
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { assertIsolation } from './isolation-guard.mjs';

assertIsolation({ api: true, db: true });
const BASE = process.env.API_BASE;
const OUTBOX = process.env.EMAIL_TEST_OUTBOX;
if (!OUTBOX) {
  console.error('EMAIL_TEST_OUTBOX is required for the email suite.');
  process.exit(1);
}
let passed = 0; let failed = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
};
const req = (path, opts = {}) => fetch(`${BASE}${path}`, {
  headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  ...opts,
});
const j = (r) => r.json();
const stamp = Date.now();
const email = `recovery.${stamp}@example.com`;
const oldPassword = 'password123';
const newPassword = 'NewPassword456!';
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

function outbox() {
  if (!existsSync(OUTBOX)) return [];
  return readFileSync(OUTBOX, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
}
function lastMailTo(address, subjectPart) {
  return outbox().filter(m => m.to === address && String(m.subject).includes(subjectPart)).at(-1) || null;
}
function tokenFrom(mail, route) {
  const match = String(mail?.text || '').match(new RegExp(`#/${route}\\?token=([^\\s<]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

const signup = await j(await req('/api/auth/signup', {
  method: 'POST', body: JSON.stringify({ email, password: oldPassword, fullName: 'Recovery Tester' }),
}));
ok('signup succeeds', !!signup.token && signup.user?.email === email, JSON.stringify(signup).slice(0, 160));
const userRow = (await db.query('select id, email_verified_at from users where email = $1', [email])).rows[0];
ok('new account starts unverified', !!userRow && !userRow.email_verified_at);

const verifyMail = lastMailTo(email, 'Verify your NIVA email');
ok('verification email delivered through test adapter', !!verifyMail, JSON.stringify(outbox().map(m => m.subject)));
const verifyToken = tokenFrom(verifyMail, 'verify-email');
ok('verification email carries a token link', !!verifyToken);
const tokenRow = (await db.query('select token_hash from email_tokens where user_id = $1 and purpose = $2', [userRow.id, 'verify_email'])).rows[0];
ok('database stores a hash, never the raw token', !!tokenRow && tokenRow.token_hash !== verifyToken && tokenRow.token_hash.length === 64);

const verify = await req('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token: verifyToken }) });
const verifyBody = await j(verify);
ok('verification succeeds', verify.status === 200 && verifyBody.ok === true, JSON.stringify(verifyBody));
const verifiedRow = (await db.query('select email_verified_at from users where email = $1', [email])).rows[0];
ok('email_verified_at is populated', !!verifiedRow.email_verified_at);
const me = await j(await req('/api/auth/me', { token: signup.token }));
ok('session reflects verified email', me.emailVerified === true);

const verifyAgain = await req('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token: verifyToken }) });
ok('verification token is single-use', verifyAgain.status === 400, `got ${verifyAgain.status}`);

const outboxBeforeResend = outbox().length;
const resend = await req('/api/auth/resend-verification', { method: 'POST', token: signup.token });
ok('resend returns the same 202 response', resend.status === 202);
ok('already-verified account does not receive another link', outbox().length === outboxBeforeResend);

const unknownForgot = await req('/api/auth/forgot-password', {
  method: 'POST', body: JSON.stringify({ email: `missing.${stamp}@example.com` }),
});
const unknownBody = await j(unknownForgot);
ok('unknown email still returns 202', unknownForgot.status === 202 && unknownBody.ok === true);
ok('unknown email produces no outgoing message', !lastMailTo(`missing.${stamp}@example.com`, 'Reset'));

const forgot = await req('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
ok('forgot-password returns 202', forgot.status === 202);
const resetMail = lastMailTo(email, 'Reset your NIVA password');
ok('reset email delivered', !!resetMail);
const resetToken = tokenFrom(resetMail, 'reset-password');
ok('reset email carries a token link', !!resetToken);

const reset = await req('/api/auth/reset-password', {
  method: 'POST', body: JSON.stringify({ token: resetToken, password: newPassword }),
});
ok('password reset succeeds', reset.status === 200, `got ${reset.status} ${JSON.stringify(await j(reset))}`);
const resetReplay = await req('/api/auth/reset-password', {
  method: 'POST', body: JSON.stringify({ token: resetToken, password: newPassword }),
});
ok('reset token is single-use', resetReplay.status === 400, `got ${resetReplay.status}`);

const oldLogin = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: oldPassword }) });
ok('old password no longer works', oldLogin.status === 401, `got ${oldLogin.status}`);
const newLogin = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: newPassword }) });
const newLoginBody = await j(newLogin);
ok('new password logs in', newLogin.status === 200 && !!newLoginBody.token, JSON.stringify(newLoginBody).slice(0, 120));
const oldSession = await req('/api/auth/me', { token: signup.token });
ok('pre-reset JWT is revoked by token_version', oldSession.status === 401, `got ${oldSession.status}`);

const changeMail = lastMailTo(email, 'password was changed');
ok('password change notification delivered', !!changeMail);
const allTokens = (await db.query(
  `select count(*)::int total, count(*) filter (where used_at is null)::int live from email_tokens where user_id = $1`,
  [userRow.id],
)).rows[0];
ok('reset invalidated every outstanding email token', allTokens.live === 0, JSON.stringify(allTokens));

await db.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
