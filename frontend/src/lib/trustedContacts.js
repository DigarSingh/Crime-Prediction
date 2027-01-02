const key = 'crimesafe.trustedContacts.v1';
// GitHub Pages projects share an origin. Keep contacts in memory on that host.
export const temporaryContacts = import.meta.env.MODE === 'pages';
let temporary = [];

export function normalizeContact(name, phone) {
  const label = String(name || '').trim();
  const number = String(phone || '').replace(/[\s().-]/g, '');
  if (!label || label.length > 40) throw new Error('Enter a name of up to 40 characters.');
  if (!/^\+?\d{8,15}$/.test(number)) throw new Error('Use 8 to 15 digits, with an optional leading +.');
  return { name: label, phone: number };
}

export function readContacts() {
  if (temporaryContacts) return temporary;
  const data = JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(data)) throw new Error('Cannot read contacts.');
  return data.map(item => normalizeContact(item.name, item.phone));
}

export function saveContacts(list) {
  if (temporaryContacts) temporary = list;
  else if (list.length) localStorage.setItem(key, JSON.stringify(list));
  else localStorage.removeItem(key);
}

export function journeySms(viewerUrl, phone = '') {
  const recipient = phone ? normalizeContact('Recipient', phone).phone : '';
  return `sms:${recipient}?body=${encodeURIComponent('Follow my CrimeSafe journey. Please keep this link private. ' + viewerUrl)}`;
}
