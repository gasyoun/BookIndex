const { test, expect } = require('@playwright/test');

for (const width of [320, 375]) {
  test(`home controls fit on a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/aaz-index.html#v4/home/home');
    const panel = page.locator('.home-panel');
    await expect(panel.locator('.home-task-btn')).toHaveCount(4);
    const clipped = await panel.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return [...element.querySelectorAll('button, input, select, a[href]')]
        .filter(control => control.getClientRects().length > 0)
        .filter(control => {
          const rect = control.getBoundingClientRect();
          return rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
        })
        .map(control => control.id || control.textContent.trim());
    });
    expect(clipped).toEqual([]);
  });
}
