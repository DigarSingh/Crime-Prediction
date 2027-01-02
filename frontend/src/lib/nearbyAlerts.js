// Only IDs from the verified, last-24-hour feed enter a journey's alert history.
export function summarizeReports(data) {
  if (!Array.isArray(data?.recent)) throw new Error('Report feed unavailable');
  const ids = new Set(data.recent);
  const close = Array.isArray(data.recent_500m)
    ? [...new Set(data.recent_500m)].filter(id => ids.has(id)) : null;
  return { ids: [...ids], close };
}

export function newReportNotice(reports, seen) {
  const fresh = reports.ids.filter(id => !seen.has(id));
  const closer = (reports.close || []).filter(id => !seen.has('close:' + id));
  reports.ids.forEach(id => seen.add(id));
  closer.forEach(id => seen.add('close:' + id));
  if (!fresh.length && !closer.length) return null;
  const count = closer.length || fresh.length;
  return `${count} verified report${count === 1 ? '' : 's'} within ${closer.length ? '500 m' : '1 km'}, submitted in the last 24 hours.`;
}
