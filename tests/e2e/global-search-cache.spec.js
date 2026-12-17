const { expect, test } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

async function openSearch(page, route = 'home/home') {
  await page.goto(`/aaz-index.html#v4/${route}`);
  await page.locator('#content .panel.active').first().waitFor();
  return page.locator('#global-search');
}

test('переключение области поиска повторно использует индекс Fuse', async ({ page }) => {
  const input = await openSearch(page);
  await page.evaluate(() => {
    window.testFuseBuildCount = 0;
    window.Fuse = new Proxy(window.Fuse, {
      construct(target, args, newTarget) {
        window.testFuseBuildCount += 1;
        return Reflect.construct(target, args, newTarget);
      },
    });
  });

  await input.fill('иткин');
  const results = page.locator('#global-search-results.open');
  const first = results.locator('.header-search-item').first();
  await expect(first).toBeVisible();
  const scope = results.locator('#global-search-scope');
  await expect(scope).toHaveValue('corpus');
  await scope.selectOption('current');
  await expect(scope).toHaveValue('current');
  await expect(first).toBeVisible();
  await scope.selectOption('corpus');
  await expect(scope).toHaveValue('corpus');
  await expect(first.locator('.search-meta')).toContainText('Из жизни слов и языков');
  expect(await page.evaluate(() => window.testFuseBuildCount)).toBe(1);
});

test('поиск обновляет результаты при смене книги и данных глоссария', async ({ page }) => {
  await openSearch(page, 'all/list');
  const bookForResult = () => page.evaluate(() => window.getGlobalSearchMatches('иткин')[0]?.bookId);
  expect(await bookForResult()).toBe('mumintroll');

  // Updating a hash is in-app navigation: the same in-memory index and cache survive.
  await page.evaluate(() => {
    location.hash = '#v4/scholar/page_trends?books=zametki';
  });
  await expect.poll(() => page.evaluate(() => window.APP_DATA.corpus.active_book_id)).toBe('zametki');
  expect(await bookForResult()).toBe('zametki');

  const glossaryResults = await page.evaluate(() => {
    const term = 'жцщфыабвгд';
    const before = window.getGlobalSearchMatches(term).length;
    window.APP_DATA.glossary.push({ term, definition: 'Первое определение.' });
    const findSnippet = () => window.getGlobalSearchMatches(term).find(item => item.head === term)?.snippet;
    const afterAdding = findSnippet();
    window.APP_DATA.glossary.at(-1).definition = 'Новое определение.';
    window.clearGlobalSearchCaches();
    return [before, afterAdding, findSnippet()];
  });
  expect(glossaryResults).toEqual([0, 'Первое определение.', 'Новое определение.']);
});

test('поиск без Fuse различает е и ё и сохраняет результат при смене области', async ({ page }) => {
  await page.route('**/vendor/fuse.basic.min.js', route => route.abort());
  const input = await openSearch(page, 'all/list');
  await page.evaluate(() => {
    window.APP_DATA.glossary.push({ term: 'жёфтест', definition: 'Глоссарная статья.' });
  });

  const results = page.locator('#global-search-results.open');
  await input.fill('жефтест');
  await expect(results.locator('.header-search-empty')).toBeVisible();
  await input.fill('жёфтест');
  const first = results.locator('.header-search-item').first();
  await expect(first).toContainText('жёфтест');
  await results.locator('#global-search-scope').selectOption('current');
  await expect(first).toContainText('жёфтест');
});
