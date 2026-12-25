const { test, expect } = require('@playwright/test');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

test('root and Vite public service workers are byte-identical', () => {
  const root = resolve(__dirname, '../..');
  expect(readFileSync(resolve(root, 'sw.js')).equals(readFileSync(resolve(root, 'public/sw.js')))).toBe(true);
});

test('active worker refuses old research-map scripts, including offline and query variants', async ({ page }) => {
  await page.goto('/aaz-index.html#home/home');
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
    timeout: 20000,
  }).toBe(true);

  // Simulate a returning browser, including an old worker that refilled
  // the legacy runtime cache after the new worker's activation cleanup.
  await page.evaluate(async () => {
    const cache = await caches.open('bookindex-runtime-v1');
    const urls = [
      './scripts/viz/research-map.js',
      './scripts/viz/research-map.js?v=legacy',
      './scripts/viz/map-cache-control-probe.js',
    ];
    for (const [i, path] of urls.entries()) {
      await cache.put(new URL(path, location.href), new Response(i === 2 ? 'unrelated-cache-probe' : 'unsafe-old-map-probe', {
        headers: { 'Content-Type': 'text/javascript' },
      }));
    }
  });

  const paths = ['./scripts/viz/research-map.js', './scripts/viz/research-map.js?v=legacy'];
  for (const path of paths) {
    const online = await page.evaluate(async (target) => {
      const response = await fetch(target);
      return { ok: response.ok, body: await response.text() };
    }, path);
    expect(online.ok).toBe(true);
    expect(online.body).toContain('rmap-semantic-warning');
    expect(online.body).not.toContain('unsafe-old-map-probe');
  }

  await page.context().setOffline(true);
  try {
    // No fallback to an unverified map; unrelated cached assets still work.
    for (const path of paths) {
      const resolved = await page.evaluate(async (target) => {
        try {
          await fetch(target);
          return true;
        } catch {
          return false;
        }
      }, path);
      expect(resolved).toBe(false);
    }
    const control = await page.evaluate(async () => (await fetch('./scripts/viz/map-cache-control-probe.js')).text());
    expect(control).toBe('unrelated-cache-probe');
    // Direct navigation must not bypass the same exact-path policy.
    for (const path of paths) {
      const target = new URL(path, page.url()).toString();
      const probe = await page.context().newPage();
      try {
        await expect(probe.goto(target)).rejects.toThrow();
      } finally {
        await probe.close();
      }
    }
  } finally {
    await page.context().setOffline(false);
  }
});
