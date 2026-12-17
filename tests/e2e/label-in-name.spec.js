const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

const routes = [
  ['home/home', '#global-search'],
  ['all/list', '#name-list .name-item-reverse'],
  ['materials/kwic', '#content'],
];

for (const [route, ready] of routes) {
  test(`labels match accessible names on ${route}`, async ({ page }) => {
    await page.goto(`/aaz-index.html#v4/${route}`);
    await expect(page.locator(ready).first()).toBeVisible();

    const { violations } = await new AxeBuilder({ page })
      .withRules(['label-content-name-mismatch'])
      .analyze();

    expect(violations.map(({ id, nodes }) => ({
      id,
      count: nodes.length,
      sampleTargets: nodes.slice(0, 4).map(({ target }) => target),
    }))).toEqual([]);
  });
}

test('reverse index items have a name from the visible counter and headword', async ({ page }) => {
  await page.goto('/aaz-index.html#v4/all/list');
  const item = page.locator('#name-list .name-item-reverse').first();
  await expect(item).toBeVisible();
  const counter = await item.locator('.pages-count').innerText();
  const headword = await item.locator('.head').innerText();
  await expect(item).toHaveAccessibleName(`${counter} ${headword}`);
});
