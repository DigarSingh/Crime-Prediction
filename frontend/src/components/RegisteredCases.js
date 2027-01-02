import React, { useState } from 'react';
import rows from '../data/registeredCases.json';
import { Card } from './ui';

const years = [2021, 2022, 2023];
const india = { region: 'All India' };
for (const key of ['ipc', 'sll', 'cases']) {
  india[key] = years.map((_, i) => rows.reduce((sum, row) => sum + row[key][i], 0));
}
const regions = [india, ...rows];
const format = value => value.toLocaleString('en-IN');

export default function RegisteredCases() {
  const [region, setRegion] = useState(india.region);
  const { ipc, sll, cases } = regions.find(row => row.region === region);
  const change = (cases[2] / cases[1] - 1) * 100;
  return (
    <Card padding="p-4 sm:p-5" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">Registered cases · 2021–2023</h2>
        <select aria-label="Registered cases by state or union territory" value={region}
          onChange={e => setRegion(e.target.value)}
          className="max-w-full min-h-11 rounded-lg border border-line bg-canvas text-sm px-2">
          {regions.map(row => <option key={row.region}>{row.region}</option>)}
        </select>
      </div>
      <dl className="grid grid-cols-3 gap-1">
        {years.map((year, i) => <div key={year}>
          <dt className="text-xs text-ink-secondary">{year}</dt>
          <dd className={'font-bold tabular-nums text-sm sm:text-xl ' + (i === 2 ? 'text-accent' : '')}>{format(cases[i])}</dd>
        </div>)}
      </dl>
      <p className="text-sm">In 2023, police registered {format(ipc[2])} cases under the Indian Penal Code and {format(sll[2])} under special and local laws. The combined count changed by {change > 0 ? '+' : ''}{change.toFixed(1)}% from 2022.</p>
      <p className="text-xs text-ink-secondary">District forecasts below cover a different set of offences. These totals cannot measure forecast accuracy.{' '}
        <a className="text-accent underline" href="https://sansad.in/getFile/annex/269/AU407_UbEvYl.pdf?source=pqars#page=3" target="_blank" rel="noreferrer">Rajya Sabha answer 407, Annexure I</a>
      </p>
    </Card>
  );
}
