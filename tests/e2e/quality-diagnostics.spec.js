const { test, expect } = require('@playwright/test');

test('quality diagnostics isolate failing scored audits and omit page details', async () => {
  const { failedAuditIds } = await import('../../scripts/quality-audit-ids.mjs');
  const refs = ['robots-txt', 'link-text', 'pass', 'manual', 'missing', 'link-text']
    .map(id => ({ id, weight: 1 }));
  refs.push({ id: 'unscored', weight: 0 });
  const report = {
    categories: { seo: { auditRefs: refs } },
    audits: {
      'robots-txt': { score: 0, details: { text: 'never print this' } },
      'link-text': { score: 0.5 }, pass: { score: 1 }, manual: { score: null },
      unscored: { score: 0 }, unrelated: { score: 0 },
    },
  };
  expect(failedAuditIds(report, 'seo')).toEqual(['robots-txt', 'link-text']);
  expect(failedAuditIds(report, 'other')).toEqual([]);
  expect(failedAuditIds(undefined, 'seo')).toEqual([]);
});

test('quality diagnostics bound long failure lists', async () => {
  const { failedAuditIds } = await import('../../scripts/quality-audit-ids.mjs');
  const auditRefs = Array.from({ length: 18 }, (_, i) => ({ id: 'audit-' + i, weight: 1 }));
  const audits = Object.fromEntries(auditRefs.map(({ id }) => [id, { score: 0 }]));
  expect(failedAuditIds({ categories: { seo: { auditRefs } }, audits }, 'seo')).toHaveLength(12);
});
