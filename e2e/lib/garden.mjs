// Drives the real Garden Builder wizard through the browser.
//
// Each step renders its options as buttons in a grid; the helper picks the
// first option card for steps 1-5 and 7 (the product's own default choices),
// uploads a real PNG at step 6, and clicks the product's Generate button.
import { expect } from '@playwright/test';
import { PNG_1PX } from './accounts.mjs';

const OPTION_STEP_HEADING = /^(1\.|2\.|3\.|4\.|5\.|7\.)/;

function optionButtons(page) {
  // Option cards are the buttons in the step body, excluding the wizard nav.
  return page.locator('main button').filter({ hasNotText: /^(Back|Continue|Generate My Garden Design)$/ });
}

export async function chooseFirstOption(page, step) {
  const heading = page.getByRole('heading', { name: OPTION_STEP_HEADING });
  await expect(heading).toBeVisible();
  const before = await optionButtons(page).count();
  void before;
  await optionButtons(page).first().click();
}

export async function generateGarden(page, { expectSuccess = true } = {}) {
  await page.goto('/#/builder');
  await expect(page.getByRole('heading', { name: /Design & Visualize Your Urban Garden/ })).toBeVisible();

  for (const step of [1, 2, 3, 4, 5]) {
    await chooseFirstOption(page, step);
    await page.getByRole('button', { name: /^Continue/ }).click();
  }

  // Step 6 — the reference photo (real file input, real multipart upload).
  await expect(page.getByRole('heading', { name: /Add a photo of your current space/ })).toBeVisible();
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
    name: 'balcony.png',
    mimeType: 'image/png',
    buffer: PNG_1PX,
  });
  await expect(page.getByText(/Photo ready/)).toBeVisible();
  await page.getByRole('button', { name: /^Continue/ }).click();

  // Step 7 — budget, then generate.
  await chooseFirstOption(page, 7);
  await page.getByRole('button', { name: /Generate My Garden Design/ }).click();

  if (expectSuccess) {
    await expect(page.getByRole('heading', { name: 'Your Transformed Space' })).toBeVisible({ timeout: 60_000 });
    const img = page.getByRole('img', { name: 'Your space transformed by AI' });
    await expect(img).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => img.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
}

export async function openHistory(page) {
  await page.goto('/#/garden');
  await page.getByRole('button', { name: /AI Design History/ }).click();
  await expect(page.getByRole('heading', { name: 'AI Design History' })).toBeVisible();
}
