// Keep the CI receipt useful without exporting report details or page content.
export function failedAuditIds(lhr, category) {
  const refs = lhr?.categories?.[category]?.auditRefs ?? [];
  const ids = refs.filter(({ id, weight }) => {
    const score = lhr?.audits?.[id]?.score;
    return weight > 0 && Number.isFinite(score) && score < 1;
  }).map(({ id }) => id);
  return [...new Set(ids)].slice(0, 12);
}
