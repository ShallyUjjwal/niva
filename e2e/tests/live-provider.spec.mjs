import { test, expect } from '@playwright/test';
import { signupApi, loginViaUi } from '../lib/accounts.mjs';
import { generateGarden } from '../lib/garden.mjs';

// Deliberately opt-in: this spends the owner's provider quota.
// Run with: E2E_LIVE_AI=true npx playwright test --config e2e/playwright.config.mjs live-provider
test.describe('live AI provider (opt-in)', () => {
  test.skip(process.env.E2E_LIVE_AI !== 'true', 'Set E2E_LIVE_AI=true to run against the real provider.');

  test('a real provider generation renders and persists', async ({ page, request }) => {
    const account = await signupApi(request, 'live-ai');
    await loginViaUi(page, account.email, account.password);
    await generateGarden(page, { expectSuccess: true });

    // No provider credential may reach the page or the report.
    const html = await page.content();
    expect(html).not.toMatch(/HF_TOKEN|LEONARDO_API_KEY|Bearer [A-Za-z0-9._-]{20,}/);

    const history = await request.get('/api/garden/generations', {
      headers: { Authorization: `Bearer ${account.token}` },
    });
    expect((await history.json()).items.length).toBeGreaterThan(0);
  });
});
