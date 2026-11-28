import { test, expect } from '@playwright/test';
import { signupApi, loginViaUi, logoutViaUi, PNG_1PX } from '../lib/accounts.mjs';

async function generateViaApi(request, token) {
  const res = await request.post('/api/garden/recreate', {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      image: { name: 'space.png', mimeType: 'image/png', buffer: PNG_1PX },
      spaceType: 'balcony',
      sunlight: 'bright-indirect',
      size: 'medium',
      maintenance: 'low',
      style: 'minimal',
      budget: '5000-10000',
      density: 'balanced',
    },
  });
  expect(res.status()).toBe(201);
  return res.json();
}

test.describe('cross-user isolation', () => {
  test('User B cannot see, open or delete User A\'s designs', async ({ page, request }) => {
    const userA = await signupApi(request, 'iso-a', 'User A');
    const userB = await signupApi(request, 'iso-b', 'User B');
    const design = await generateViaApi(request, userA.token);

    // A sees it, B does not.
    const listA = await request.get('/api/garden/generations', {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    expect((await listA.json()).items.map((i) => i.id)).toContain(design.id);
    const listB = await request.get('/api/garden/generations', {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect((await listB.json()).items).toHaveLength(0);

    // B cannot open or delete A's generation.
    const read = await request.get(`/api/garden/generations/${design.id}`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(read.status()).toBe(404);
    const del = await request.delete(`/api/garden/generations/${design.id}`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(del.status()).toBe(404);

    // Anonymous visitors get 401 for every private route.
    expect((await request.get('/api/garden/generations')).status()).toBe(401);
    expect((await request.get(`/api/garden/generations/${design.id}`)).status()).toBe(401);
    expect((await request.delete(`/api/garden/generations/${design.id}`)).status()).toBe(401);

    // A's design and file are intact after B's attempts.
    const stillThere = await request.get(`/api/garden/generations/${design.id}`, {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    expect(stillThere.status()).toBe(200);
    // The stored path is private; only the owner's signed link renders it.
    expect((await request.get(design.url)).status()).toBe(403);
    expect((await request.get(design.url, { headers: { Authorization: `Bearer ${userB.token}` } })).status()).toBe(403);
    const signed = (await stillThere.json()).generation.imageUrl;
    expect((await request.get(signed)).status()).toBe(200);

    // In the browser, B's history is empty and A's is not reachable.
    await loginViaUi(page, userB.email, userB.password);
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('No saved designs yet')).toBeVisible();
    await expect(page.getByRole('button', { name: /Open garden design from/ })).toHaveCount(0);
  });

  test('browser back after logout never reveals the signed-in history', async ({ page, request }) => {
    const account = await signupApi(request, 'back-nav');
    await generateViaApi(request, account.token);
    await loginViaUi(page, account.email, account.password);
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByRole('button', { name: /Open garden design from/ })).toHaveCount(1);

    await logoutViaUi(page);
    await page.goBack();
    await expect(page.locator('.nav-account button[title="Log in / Sign up"]')).toBeVisible();
    await expect(page.getByRole('img', { name: /AI garden design/ })).toHaveCount(0);

    // Re-entering the history route still refuses to show account data.
    await page.goto('/#/garden');
    await page.getByRole('button', { name: /AI Design History/ }).click();
    await expect(page.getByText('Please log in again to see your saved designs.')).toBeVisible();
    await expect(page.getByRole('img', { name: /AI garden design/ })).toHaveCount(0);
  });
});
