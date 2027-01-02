import { expect, test } from 'vitest';
import { journeySms, normalizeContact } from '../lib/trustedContacts';
import { newReportNotice, summarizeReports } from '../lib/nearbyAlerts';

test('contact formatting preserves leading zeros and country codes', () => {
  expect(normalizeContact(' Family ', '+91 12345-67890')).toEqual({ name: 'Family', phone: '+911234567890' });
  expect(normalizeContact('Home', '0123456789').phone).toBe('0123456789');
});

test('short codes, dial commands and extra SMS recipients are rejected', () => {
  for (const value of ['112', '*123456789#', '123456789,987654321', '123456789?body=spam', '1234+56789']) {
    expect(() => journeySms('https://example.org/', value)).toThrow();
  }
  expect(() => normalizeContact(' ', '123456789')).toThrow();
});

test('notify once per report and again only on reaching the closer band', () => {
  const seen = new Set();
  const outer = summarizeReports({ recent: [1, 1], recent_500m: [2] });
  expect(newReportNotice(outer, seen)).toContain('1 verified report within 1 km');
  expect(newReportNotice(outer, seen)).toBeNull();
  const inner = summarizeReports({ recent: [1], recent_500m: [1] });
  expect(newReportNotice(inner, seen)).toContain('within 500 m');
  expect(newReportNotice(outer, seen)).toBeNull();
  expect(newReportNotice(inner, seen)).toBeNull();
});

test('distinguish empty feeds from missing data and older API versions', () => {
  expect(() => summarizeReports({})).toThrow();
  expect(summarizeReports({ recent: [] }).close).toBeNull();
  expect(newReportNotice(summarizeReports({ recent: [] }), new Set())).toBeNull();
});
