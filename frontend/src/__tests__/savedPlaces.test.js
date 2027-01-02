import { beforeEach, expect, it } from 'vitest';
import { accountPlaces, changeLocalPlaces, destination, localPlaces } from '../lib/savedPlaces';

beforeEach(() => localStorage.clear());

it('ignores watchlist entries without coordinates and accepts decimal strings', () => {
  expect(accountPlaces([
    { id: 1, label: 'City', latitude: null, longitude: null },
    { id: 2, label: 'Campus', latitude: '30.1', longitude: '78.2' },
  ])).toEqual([{ label: 'Campus', lat: 30.1, lng: 78.2, accountId: 2, id: 'account-2' }]);
  expect(destination('Bad', '', 0)).toBeNull();
  expect(destination('Bad', 0, 181)).toBeNull();
});

it('keeps local saves separate and deletes only the selected entry', () => {
  const [first] = changeLocalPlaces({ label: ' Museum ', lat: 31, lng: 78, accountId: 4 });
  expect(first.label).toBe('Museum');
  expect(first.accountId).toBeUndefined();
  changeLocalPlaces({ label: 'Museum', lat: 30, lng: 77 });
  changeLocalPlaces(null, first.id);
  expect(localPlaces()).toHaveLength(1);
  expect(localPlaces()[0].lat).toBe(30);
});
