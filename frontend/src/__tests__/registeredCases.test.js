import { expect, it } from 'vitest';
import rows from '../data/registeredCases.json';

it('reconciles all state and UT rows to the Annexure I national totals', () => {
  expect(rows).toHaveLength(36);
  expect(new Set(rows.map(row => row.region)).size).toBe(36);
  for (const row of rows) expect(row.ipc.map((n, i) => n + row.sll[i])).toEqual(row.cases);
  const totals = key => [0, 1, 2].map(i => rows.reduce((sum, row) => sum + row[key][i], 0));
  expect(totals('ipc')).toEqual([3663360, 3561379, 3763102]);
  expect(totals('sll')).toEqual([2432950, 2263567, 2478467]);
  expect(totals('cases')).toEqual([6096310, 5824946, 6241569]);
});
