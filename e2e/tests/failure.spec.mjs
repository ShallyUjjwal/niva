import { test, expect } from '@playwright/test';
import { signupApi, loginViaUi } from '../lib/accounts.mjs';

test.describe('failure handling', () => {
  test('history API down shows a retryable error, not a crash', async ({ page, request }) => {
    const account = await signupApi(request, 'fail-down');
    await loginViaUi(page, account.email, account.password);
    await page.route('**/api/garden/generations?*', (route) => route.abort('failed'));

    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByRole('alert')).toContainText(/could not load|Network|Failed/i);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a slow history request does not hang the page forever', async ({ page, request }) => {
    const account = await signupApi(request, 'fail-slow');
    await loginViaUi(page, account.email, account.password);
    await page.route('**/api/garden/generations?*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], pagination: { total: 0, hasMore: false } }) });
    });
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('Loading your saved designs…')).toBeVisible();
    await expect(page.getByText('No saved designs yet')).toBeVisible({ timeout: 15_000 });
  });

  test('an invalid API payload is contained instead of crashing the UI', async ({ page, request }) => {
    const account = await signupApi(request, 'fail-json');
    await loginViaUi(page, account.email, account.password);
    await page.route('**/api/garden/generations?*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"unexpected":true}' }),
    );
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('No saved designs yet')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('an unavailable image does not break the history list', async ({ page, request }) => {
    const account = await signupApi(request, 'fail-image');
    await loginViaUi(page, account.email, account.password);
    await page.route('**/uploads/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByRole('heading', { name: 'AI Design History' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('an expired session drops to signed out with an explanation', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('niva_token', 'expired.token.value'));
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('Please log in again to see your saved designs.')).toBeVisible();
    await expect(page.locator('.nav-account button[title="Log in / Sign up"]')).toBeVisible();
  });

  test('empty history shows the designed empty state', async ({ page, request }) => {
    const account = await signupApi(request, 'fail-empty');
    await loginViaUi(page, account.email, account.password);
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('No saved designs yet')).toBeVisible();
  });
});
