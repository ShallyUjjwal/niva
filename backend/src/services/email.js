// =====================================================================
// Transactional email + account tokens.
//
// Security properties:
//   • only SHA-256 hashes of tokens are stored; the raw token exists only in
//     the email message and the request that created it
//   • verification/reset tokens are single-use and expire
//   • password reset revokes every prior token and every JWT
//   • provider credentials and token values are never logged
// =====================================================================
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pool } from '../db.js';

const TOKEN_TTL_MINUTES = {
  verify_email: Number(process.env.EMAIL_VERIFICATION_TTL_MINUTES || 24 * 60),
  reset_password: Number(process.env.PASSWORD_RESET_TTL_MINUTES || 60),
};
const MAX_TTL_MINUTES = 7 * 24 * 60;

export function appPublicUrl() {
  const configured = String(process.env.APP_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173';
}

export function tokenHash(raw) {
  return createHash('sha256').update(String(raw), 'utf8').digest('hex');
}

export function newRawToken() {
  return randomBytes(32).toString('base64url');
}

export function emailConfigured() {
  const provider = String(process.env.EMAIL_PROVIDER || 'disabled').toLowerCase();
  if (provider === 'resend') return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  return false;
}

const memoryOutbox = [];

async function sendWithProvider(message) {
  const provider = String(process.env.EMAIL_PROVIDER || 'disabled').trim().toLowerCase();
  if (provider === 'disabled') return { sent: false, reason: 'not_configured' };
  if (provider === 'memory') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('EMAIL_PROVIDER=memory is forbidden in production.');
    }
    memoryOutbox.push({ ...message, createdAt: new Date().toISOString() });
    return { sent: true, provider: 'memory' };
  }
  if (provider === 'file') {
    // Test-only adapter. The API process and the test process are separate
    // Node processes, so a file outbox lets the suite read the token that a
    // real provider would have delivered. It refuses to run in production.
    if (process.env.NODE_ENV === 'production') {
      throw new Error('EMAIL_PROVIDER=file is forbidden in production.');
    }
    const target = process.env.EMAIL_TEST_OUTBOX;
    if (!target) throw new Error('EMAIL_TEST_OUTBOX is required for the file email adapter.');
    mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
    appendFileSync(path.resolve(target), `${JSON.stringify({ ...message, createdAt: new Date().toISOString() })}\n`, { mode: 0o600 });
    return { sent: true, provider: 'file' };
  }
  if (provider !== 'resend') throw new Error(`Unknown EMAIL_PROVIDER "${provider}".`);
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    return { sent: false, reason: 'provider_not_configured' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      // Never include the provider response body: it may contain message ids
      // or recipient details. The status is enough for an operator alert.
      console.error(JSON.stringify({ event: 'email.provider_failed', status: res.status }));
      return { sent: false, reason: `provider_http_${res.status}` };
    }
    return { sent: true, provider: 'resend' };
  } catch (err) {
    console.error(JSON.stringify({ event: 'email.provider_unreachable', name: err?.name || 'Error' }));
    return { sent: false, reason: 'provider_unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendMail(message) {
  if (!message?.to || !message.subject) return { sent: false, reason: 'invalid_message' };
  return sendWithProvider(message);
}

// Test-only inspection. Nothing in the application imports this.
export function readMemoryOutbox() {
  if (process.env.NODE_ENV === 'production') throw new Error('Memory outbox is not available in production.');
  return memoryOutbox.slice();
}

export function clearMemoryOutbox() {
  if (process.env.NODE_ENV === 'production') throw new Error('Memory outbox is not available in production.');
  memoryOutbox.length = 0;
}

/**
 * Persist a token hash. The caller may pass an open transaction client so
 * signup can create the account and its verification token atomically.
 */
export async function issueEmailToken({ userId, purpose, client = pool }) {
  if (!TOKEN_TTL_MINUTES[purpose]) throw new Error('Invalid email token purpose.');
  const raw = newRawToken();
  const ttl = Math.min(Math.max(TOKEN_TTL_MINUTES[purpose], 5), MAX_TTL_MINUTES);
  const { rows } = await client.query(
    `insert into email_tokens (user_id, purpose, token_hash, expires_at)
     values ($1,$2,$3, now() + ($4 || ' minutes')::interval)
     returning id, expires_at`,
    [userId, purpose, tokenHash(raw), String(ttl)],
  );
  return { raw, id: rows[0].id, expiresAt: rows[0].expires_at };
}

/** Consume a token exactly once inside the caller's transaction. */
export async function consumeEmailToken(client, { raw, purpose }) {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 200) return null;
  const { rows } = await client.query(
    `select * from email_tokens
      where token_hash = $1 and purpose = $2
      for update`,
    [tokenHash(raw), purpose],
  );
  const token = rows[0];
  if (!token) return null;
  if (token.used_at) return { ...token, reason: 'used' };
  if (new Date(token.expires_at).getTime() <= Date.now()) return { ...token, reason: 'expired' };
  await client.query('update email_tokens set used_at = now() where id = $1', [token.id]);
  return { ...token, reason: null };
}

export async function invalidateUserTokens(client, userId, purpose = null) {
  if (purpose) {
    await client.query(
      `update email_tokens set used_at = coalesce(used_at, now())
        where user_id = $1 and purpose = $2 and used_at is null`,
      [userId, purpose],
    );
  } else {
    await client.query(
      `update email_tokens set used_at = coalesce(used_at, now())
        where user_id = $1 and used_at is null`,
      [userId],
    );
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export async function sendVerificationEmail({ to, name, rawToken }) {
  const base = appPublicUrl();
  if (!base) return { sent: false, reason: 'app_public_url_missing' };
  const url = `${base}/#/verify-email?token=${encodeURIComponent(rawToken)}`;
  const greeting = name ? `Hi ${name},` : 'Hi,';
  return sendMail({
    to,
    subject: 'Verify your NIVA email',
    text: `${greeting}\n\nConfirm your email address to finish setting up your NIVA account:\n\n${url}\n\nThis link expires in 24 hours. If you did not create a NIVA account, you can ignore this email.`,
    html: `<p>${escapeHtml(greeting)}</p><p>Confirm your email address to finish setting up your NIVA account.</p><p><a href="${escapeHtml(url)}">Verify my email</a></p><p>This link expires in 24 hours. If you did not create a NIVA account, you can ignore this email.</p>`,
  });
}

export async function sendPasswordResetEmail({ to, name, rawToken }) {
  const base = appPublicUrl();
  if (!base) return { sent: false, reason: 'app_public_url_missing' };
  const url = `${base}/#/reset-password?token=${encodeURIComponent(rawToken)}`;
  const greeting = name ? `Hi ${name},` : 'Hi,';
  return sendMail({
    to,
    subject: 'Reset your NIVA password',
    text: `${greeting}\n\nUse this single-use link to choose a new NIVA password:\n\n${url}\n\nThis link expires in one hour. If you did not request a reset, ignore this email — your password has not changed.`,
    html: `<p>${escapeHtml(greeting)}</p><p>Use this single-use link to choose a new NIVA password.</p><p><a href="${escapeHtml(url)}">Reset my password</a></p><p>This link expires in one hour. If you did not request a reset, ignore this email — your password has not changed.</p>`,
  });
}

export async function sendPasswordChangedEmail({ to, name }) {
  const greeting = name ? `Hi ${name},` : 'Hi,';
  return sendMail({
    to,
    subject: 'Your NIVA password was changed',
    text: `${greeting}\n\nYour NIVA password was changed and all existing sessions were signed out. If this was not you, contact support immediately.`,
    html: `<p>${escapeHtml(greeting)}</p><p>Your NIVA password was changed and all existing sessions were signed out.</p><p>If this was not you, contact support immediately.</p>`,
  });
}

export async function sendVerificationResentEmail({ to, name, rawToken }) {
  return sendVerificationEmail({ to, name, rawToken });
}
