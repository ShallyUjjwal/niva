import { test, expect } from '@playwright/test';
import { signupApi, adminCredentials, loginViaUi, logoutViaUi } from '../lib/accounts.mjs';

test.describe('customer authentication in the browser', () => {
  test('registration creates a real session and a private empty history', async ({ page, request }) => {
    const email = `signup-${Date.now()}@niva.test`;
    // Deep links to #/signup are normalised away by the modal's own cleanup,
    // so open the real UI path: account menu → auth modal → Create account.
    await page.goto('/#/');
    await page.locator('.nav-account button').first().click();
    await page.locator('.nav-account').getByRole('button', { name: 'Log In / Sign Up', exact: true }).click();
    const dialog = page.locator('.niva-auth-modal');
    await dialog.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await dialog.getByRole('button', { name: 'Create an account' }).click();
    await dialog.getByRole('heading', { name: 'Join NIVA' }).waitFor();
    await dialog.getByPlaceholder('Aarav Sharma').fill('Browser Signup');
    await dialog.getByPlaceholder('you@example.com').fill(email);
    await dialog.getByPlaceholder('••••••••').fill('NivaE2e!2026');
    await dialog.getByRole('button', { name: 'Create Account' }).click();
    await dialog.waitFor({ state: 'detached' });

    await expect(page.locator(`.nav-account button[title="${email}"]`)).toBeVisible();
    const token = await page.evaluate(() => localStorage.getItem('niva_token'));
    expect(token).toBeTruthy();

    const me = await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    expect(me.status()).toBe(200);
    expect((await me.json()).email).toBe(email);

    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('No saved designs yet')).toBeVisible();
  });

  test('login, refresh, logout and protected history', async ({ page, request }) => {
    const account = await signupApi(request, 'login');
    await loginViaUi(page, account.email, account.password);
    await expect(page.locator(`.nav-account button[title="${account.email}"]`)).toBeVisible();

    // Session survives a full page reload (JWT restored via /api/auth/me).
    await page.reload();
    await expect(page.locator(`.nav-account button[title="${account.email}"]`)).toBeVisible();

    await logoutViaUi(page);
    await expect(page.locator('.nav-account button[title="Log in / Sign up"]')).toBeVisible();

    // Protected history no longer loads after logout.
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('Please log in again to see your saved designs.')).toBeVisible();
  });

  test('invalid login shows an inline error and keeps the visitor signed out', async ({ page }) => {
    await page.goto('/#/');
    await page.locator('.nav-account button').first().click();
    await page.locator('.nav-account').getByRole('button', { name: 'Log In / Sign Up', exact: true }).click();
    const dialog = page.locator('.niva-auth-modal');
    await dialog.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await dialog.getByPlaceholder('you@example.com').fill('nobody@niva.test');
    await dialog.getByPlaceholder('••••••••').fill('wrong-password');
    await dialog.getByRole('button', { name: 'Log In', exact: true }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(page.locator('.nav-account button[title="Log in / Sign up"]')).toBeVisible();
  });

  test('an invalid stored token is rejected and the UI drops to signed out', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('niva_token', 'not-a-real-jwt'));
    await page.goto('/#/garden');
    await expect(page.locator('.nav-account button[title="Log in / Sign up"]')).toBeVisible();
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('Please log in again to see your saved designs.')).toBeVisible();
  });

  test('vendor portal rejects a customer account and hides vendor navigation', async ({ page, request }) => {
    const account = await signupApi(request, 'vendor-guard');
    await loginViaUi(page, account.email, account.password);
    await expect(page.getByRole('button', { name: 'Sell', exact: true })).toHaveCount(0);

    await page.goto('/#/vendor/login');
    await page.getByPlaceholder('you@yourstore.com').fill(account.email);
    await page.getByPlaceholder('Your password').fill(account.password);
    await page.locator('form').getByRole('button', { name: 'Sign in to portal' }).click();
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
  });

  test('admin console rejects customers and admits a real admin', async ({ page, request }) => {
    const account = await signupApi(request, 'admin-guard');
    const admin = adminCredentials();

    await page.goto('/#/admin/login');
    await page.locator('#admin-email').fill(account.email);
    await page.locator('#admin-password').fill(account.password);
    await page.getByRole('button', { name: 'Sign in to Admin Console' }).click();
    await expect(page.getByText('Not an admin account')).toBeVisible();

    const denied = await request.get('/api/admin/stats', {
      headers: { Authorization: `Bearer ${account.token}` },
    });
    expect(denied.status()).toBe(403);

    await page.goto('/#/admin/login');
    await page.locator('#admin-email').fill(admin.adminEmail);
    await page.locator('#admin-password').fill(admin.adminPassword);
    await page.getByRole('button', { name: 'Sign in to Admin Console' }).click();
    const adminAlert = page.getByRole('alert');
    if (await adminAlert.count()) console.log('ADMIN_ALERT', await adminAlert.innerText());
    await expect(page).toHaveURL(/#\/admin$/, { timeout: 15_000 });

    const adminToken = await page.evaluate(() => localStorage.getItem('niva_token'));
    const me = await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${adminToken}` } });
    expect((await me.json()).role).toBe('admin');
    const allowed = await request.get('/api/admin/stats', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(allowed.status()).toBe(200);
  });
});
