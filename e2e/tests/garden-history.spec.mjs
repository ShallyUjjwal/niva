import { test, expect } from '@playwright/test';
import { signupApi, loginViaUi, logoutViaUi } from '../lib/accounts.mjs';
import { generateGarden, openHistory } from '../lib/garden.mjs';

test.describe('My Garden AI design history (browser lifecycle)', () => {
  test('generate → display → saved → refresh → viewer → delete → survives re-login', async ({ page, request }) => {
    const account = await signupApi(request, 'garden-life');
    await loginViaUi(page, account.email, account.password);

    await generateGarden(page);

    // The generated image is served by the app and decodes in the browser.
    const image = page.getByRole('img', { name: 'Your space transformed by AI' });
    const src = await image.getAttribute('src');
    // Generated designs are private: the rendered URL is a short-lived signed
    // link, never the bare static path.
    expect(src).toMatch(/^\/uploads\/garden-\d+-[0-9a-f]{12}\.png\?exp=\d+&uid=[^&]+&sig=[A-Za-z0-9_-]{43}$/);
    const rawPath = src.split('?')[0];
    expect((await request.get(rawPath)).status()).toBe(403);
    const file = await request.get(src);
    expect(file.status()).toBe(200);
    expect(file.headers()['content-type']).toContain('image/png');
    expect(file.headers()['cache-control']).toContain('private');

    // Server-side history exists and is private to this account.
    const history = await request.get('/api/garden/generations', {
      headers: { Authorization: `Bearer ${account.token}` },
    });
    expect(history.status()).toBe(200);
    const listed = await history.json();
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0].generatedImageUrl).toBe(rawPath);
    expect(listed.items[0].imageUrl).toMatch(new RegExp(`^${rawPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\?exp=`));
    expect(listed.items[0].preferences.style).toBeTruthy();
    const generationId = listed.items[0].id;

    // History tab shows the same design after navigation and reload.
    await openHistory(page);
    const card = page.getByRole('button', { name: /Open garden design from/ });
    await expect(card).toHaveCount(1);
    await page.reload();
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByRole('button', { name: /Open garden design from/ })).toHaveCount(1);

    // Viewer: image, date and preference chips.
    await page.getByRole('button', { name: /Open garden design from/ }).click();
    const viewer = page.getByRole('dialog', { name: 'Garden design preview' });
    await expect(viewer).toBeVisible();
    await expect(viewer.getByText('Your garden design')).toBeVisible();
    await expect(viewer.getByText(/Space:/)).toBeVisible();
    await expect(viewer.getByText(/Style:/)).toBeVisible();
    await viewer.getByRole('button', { name: 'Close preview' }).click();
    await expect(viewer).toHaveCount(0);

    // Delete after confirmation; the row and its image are gone.
    await page.getByRole('button', { name: 'Delete this design' }).click();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByText('That design was deleted from your history.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Open garden design from/ })).toHaveCount(0);

    const afterDelete = await request.get(`/api/garden/generations/${generationId}`, {
      headers: { Authorization: `Bearer ${account.token}` },
    });
    expect(afterDelete.status()).toBe(404);
    const imageAfterDelete = await request.get(src);
    expect(imageAfterDelete.status()).toBe(404);
    expect((await request.get(rawPath)).status()).toBe(403);

    // Deleted images stay deleted across logout/login.
    await logoutViaUi(page);
    await loginViaUi(page, account.email, account.password);
    await openHistory(page);
    await expect(page.getByText('No saved designs yet')).toBeVisible();
  });

  test('a failed generation shows an honest error and saves nothing', async ({ page, request }) => {
    const account = await signupApi(request, 'garden-fail');
    await loginViaUi(page, account.email, account.password);

    await page.route('**/api/garden/recreate', (route) =>
      route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, status: 'generation_failed', message: 'Garden generation failed. Please try again.' }),
      }),
    );

    await generateGarden(page, { expectSuccess: false });
    await expect(page.getByText("We couldn’t recreate this space.")).toBeVisible();
    await expect(page.getByRole('button', { name: /Retry/ })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Your space transformed by AI' })).toHaveCount(0);

    const history = await request.get('/api/garden/generations', {
      headers: { Authorization: `Bearer ${account.token}` },
    });
    expect((await history.json()).items).toHaveLength(0);
  });
});
