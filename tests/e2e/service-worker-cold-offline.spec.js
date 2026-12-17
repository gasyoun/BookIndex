const { test, expect } = require('@playwright/test');

test('a first visit caches every requested data module and can reopen the app offline', async ({ page, context }) => {
  const requestedModules = new Map();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.includes('/data/modules/')) {
      requestedModules.set(url.pathname.split('/').at(-1), url.href);
    }
  });

  await page.goto('/aaz-index.html#v4/home/home', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#content .home-panel')).toBeVisible();
  const manifest = await page.locator('#app-data-json').evaluate(el => JSON.parse(el.textContent));
  const urls = manifest.modules.map(({ file }) => requestedModules.get(file));
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.every(Boolean)).toBe(true);
  expect(requestedModules.get('22-crosswalk.json')).toBeTruthy();

  const controllerUrl = () => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL || '');
  await expect.poll(controllerUrl).not.toBe('');
  const workerVersion = new URL(await controllerUrl()).searchParams.get('v') || 'dev';
  const shellName = `bookindex-shell-${workerVersion}`;
  const notPrecached = await page.evaluate(async ({ name, urls }) => {
    const cache = await caches.open(name);
    const hits = await Promise.all(urls.map(url => cache.match(url)));
    return urls.filter((_, i) => !hits[i]);
  }, { name: shellName, urls });
  expect(notPrecached).toEqual([]);

  await context.setOffline(true);
  try {
    const response = await page.reload({ waitUntil: 'domcontentloaded' });
    expect(response?.fromServiceWorker()).toBe(true);
    await expect(page.locator('#content .home-panel')).toBeVisible();
    expect(await page.evaluate(() => Boolean(window.APP_DATA?.crosswalk))).toBe(true);
  } finally {
    await context.setOffline(false);
  }
});
