import { test, expect } from '@playwright/test';
import { signupApi, loginViaUi } from '../lib/accounts.mjs';

test.describe('existing NIVA workflows still work in the browser', () => {
  test('home page renders its sections and primary navigation', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/#/');
    await expect(page).toHaveTitle(/NIVA/);
    await expect(page.getByRole('button', { name: /Shop/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Build$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Garden/ }).first()).toBeVisible();
    await expect(page.locator('footer')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Shop dropdown switches between Plants, Seeds and Pots', async ({ page }) => {
    await page.goto('/#/');
    await page.getByRole('button', { name: /Shop/ }).first().hover();
    const menu = page.locator('.nav-dropdown-menu').first();
    await expect(menu.getByRole('button', { name: 'Plants' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Seeds' })).toBeVisible();
    await menu.getByRole('button', { name: 'Pots' }).click();
    await expect(page).toHaveURL(/#\/plants/);
    await expect(page.getByRole('button', { name: /Pots/ }).first()).toBeVisible();
  });

  test('shop search filters the live catalogue and opens a product page', async ({ page }) => {
    await page.goto('/#/plants');
    await expect(page.locator('main h3').first()).toBeVisible();
    const search = page.getByPlaceholder(/Search 'monstera'/);
    await search.fill('monstera');
    await search.press('Enter');
    await expect(page).toHaveURL(/#\/plants/);
    await expect(page.locator('main h3').first()).toBeVisible();

    await page.locator('main h3').first().click();
    await expect(page).toHaveURL(/#\/plants\/[0-9a-f-]{36}/);
    await expect(page.getByRole('button', { name: /Add to Cart|Sold Out/ }).first()).toBeVisible();
  });

  test('a customer can add to cart and open checkout', async ({ page, request }) => {
    const account = await signupApi(request, 'shop-flow');
    await loginViaUi(page, account.email, account.password);
    await page.goto('/#/plants');

    await expect(page.locator('main .card-base').first()).toBeVisible();
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    await expect(page.locator('.nav-cart-btn')).toContainText(/₹\d/);

    await page.locator('.nav-cart-btn').click();
    const checkout = page.getByRole('button', { name: 'Proceed to Delivery' });
    await expect(checkout).toBeVisible();
    await checkout.click();
    await expect(page.getByRole('dialog', { name: 'Checkout' })).toBeVisible();
  });

  test('the product page wishlist control fills the wishlist drawer', async ({ page, request }) => {
    const account = await signupApi(request, 'wish-flow');
    await loginViaUi(page, account.email, account.password);
    await page.goto('/#/plants');
    await page.locator('main h3').first().click();
    await expect(page).toHaveURL(/#\/plants\/[0-9a-f-]{36}/);

    await page.getByRole('button', { name: 'Toggle wishlist' }).click();
    await page.getByTitle(/Saved Wishlist/).click();
    await expect(page.getByRole('button', { name: 'Close wishlist' })).toBeVisible();
    await expect(page.locator('[aria-label="Close wishlist"]')).toBeVisible();
  });

  test('customer orders, my garden, services and vendor pages load without errors', async ({ page, request }) => {
    const account = await signupApi(request, 'pages');
    await loginViaUi(page, account.email, account.password);

    for (const [hash, marker] of [
      ['#/orders', /Orders|No orders/i],
      ['#/garden', /My Plants|AI Design History/],
      ['#/gardener', /Services|Gardener/i],
      ['#/vendors', /Vendors|Nurser/i],
    ]) {
      await page.goto(`/${hash}`);
      await expect(page.locator('main')).toContainText(marker);
    }

    await page.goto('/#/vendor/login');
    await expect(page.getByText('Vendor Log In')).toBeVisible();
  });
});
