import { test, expect } from '@playwright/test';
import { loginViaUi, signupApi } from '../lib/accounts.mjs';
import { generateGarden, openHistory } from '../lib/garden.mjs';

const WIDTHS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
];

async function expectNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  // Allow a 2px rounding tolerance; anything larger is a real layout break.
  expect(overflow.scroll).toBeLessThanOrEqual(overflow.viewport + 2);
}

test.describe('responsive layouts', () => {
  for (const size of WIDTHS) {
    test(`${size.name} (${size.width}px): key pages and the design viewer fit`, async ({ page, request }) => {
      // Log in at desktop width (the account entry lives in the top bar),
      // then exercise the real responsive layout at the target width.
      const account = await signupApi(request, `resp-${size.name}`);
      await loginViaUi(page, account.email, account.password);
      await page.setViewportSize({ width: size.width, height: size.height });

      await page.goto('/#/');
      await expect(page.locator('header')).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await page.goto('/#/plants');
      await expect(page.locator('main .card-base').first()).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await page.goto('/#/garden');
      await page.getByRole('button', { name: /AI Design History/ }).click();
      await expect(page.getByRole('heading', { name: 'AI Design History' })).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
  }

  test('mobile generation result and history viewer fit the viewport', async ({ page, request }) => {
    const account = await signupApi(request, 'resp-garden');
    await loginViaUi(page, account.email, account.password);
    await page.setViewportSize({ width: 390, height: 844 });
    await generateGarden(page);
    await expectNoHorizontalOverflow(page);

    await openHistory(page);
    await page.getByRole('button', { name: /Open garden design from/ }).click();
    await expect(page.getByRole('dialog', { name: 'Garden design preview' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
