const key = 'crimesafe.places.v1';
export const temporaryPlaces = import.meta.env.MODE === 'pages';
let temporary = [];

export function destination(label, lat, lng) {
  const name = typeof label === 'string' && label.trim();
  const valid = (n, max) => (typeof n === 'number' || (typeof n === 'string' && n.trim())) &&
    Number.isFinite(Number(n)) && Math.abs(Number(n)) <= max;
  if (!name || !valid(lat, 90) || !valid(lng, 180)) return null;
  return { label: name.slice(0, 140), lat: Number(lat), lng: Number(lng) };
}

export function accountPlaces(items) {
  return items.flatMap(row => {
    const point = destination(row.label, row.latitude, row.longitude);
    return point && row.id ? [{ ...point, id: 'account-' + row.id, accountId: row.id }] : [];
  });
}

export function localPlaces() {
  if (temporaryPlaces) return temporary;
  const rows = JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(rows)) throw new Error('Invalid saved places.');
  return rows.map(row => {
    const point = destination(row.label, row.lat, row.lng);
    if (!point || typeof row.id !== 'string' || !row.id.startsWith('local-')) throw new Error('Invalid saved place.');
    return { ...point, id: row.id };
  });
}

export function changeLocalPlaces(point, removeId) {
  const rows = localPlaces().filter(row => row.id !== removeId);
  if (point) {
    const clean = destination(point.label, point.lat, point.lng);
    if (!clean) throw new Error('Invalid place.');
    rows.unshift({ ...clean, id: 'local-' + crypto.randomUUID() });
  }
  if (temporaryPlaces) temporary = rows;
  else if (rows.length) localStorage.setItem(key, JSON.stringify(rows));
  else localStorage.removeItem(key);
  return rows;
}
