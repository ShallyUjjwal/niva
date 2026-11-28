// Test accounts and browser helpers. No production credentials, no secrets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const PASSWORD = 'NivaE2e!2026';

export function uniqueEmail(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@niva.test`;
}

export async function signupApi(request, prefix, fullName = 'E2E Customer') {
  const email = uniqueEmail(prefix);
  const res = await request.post('/api/auth/signup', {
    // Phone is unique per account; the UI treats it as optional.
    data: { email, password: PASSWORD, fullName },
  });
  if (!res.ok()) throw new Error(`signup failed: ${res.status()} ${await res.text()}`);
  const body = await res.json();
  return { email, password: PASSWORD, token: body.token, user: body.user };
}

export async function apiGet(request, path, token) {
  const res = await request.get(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status(), body: await res.json().catch(() => null) };
}

export function adminCredentials() {
  const file = path.join(ROOT, 'e2e', '.tmp', 'credentials.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Log in through the real UI (account menu → modal). */
export async function loginViaUi(page, email, password) {
  await page.goto('/#/');
  await page.locator('.nav-account button').first().click();
  await page.locator('.nav-account').getByRole('button', { name: 'Log In / Sign Up', exact: true }).click();
  const dialog = page.locator('.niva-auth-modal');
  await dialog.getByRole('heading', { name: 'Welcome back' }).waitFor();
  await dialog.getByPlaceholder('you@example.com').fill(email);
  await dialog.getByPlaceholder('••••••••').fill(password);
  await dialog.getByRole('button', { name: 'Log In', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
}

export async function logoutViaUi(page) {
  await page.locator('.nav-account button').first().click();
  await page.locator('.nav-account').getByRole('button', { name: 'Log Out' }).click();
  await page.locator('.nav-account button[title="Log in / Sign up"]').waitFor();
}

export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
