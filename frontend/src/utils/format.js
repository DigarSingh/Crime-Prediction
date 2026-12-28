/** Convert JS Date.getDay() (0=Sun..6=Sat) to Python weekday (0=Mon..6=Sun). */
export function jsDayToPythonWeekday(jsDay) {
  return (jsDay + 6) % 7;
}

export function formatCoord(val, digits = 4) {
  const num = Number(val);
  return Number.isFinite(num) ? num.toFixed(digits) : '—';
}

export function formatNumber(val) {
  const num = Number(val);
  return Number.isFinite(num) ? num.toLocaleString() : '—';
}

export function formatPercent(val, digits = 1) {
  const num = Number(val);
  return Number.isFinite(num) ? `${(num * 100).toFixed(digits)}%` : '—';
}

export function formatTimestamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function sanitizeCsvCell(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
