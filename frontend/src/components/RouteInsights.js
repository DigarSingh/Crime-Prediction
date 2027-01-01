import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { getNeonAuthClient, requestNeonAiBrief } from '../lib/neon';
import { useLanguage } from '../context/LanguageContext';
import { Button, Card } from './ui';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Patterns({ data, hour }) {
  const peak = Math.max(...data.days, 1);
  const [day, setDay] = useState(0);
  return <div className="space-y-3">
    <div className="flex items-end gap-1">
      {data.days.map((n, i) => (
        <button key={i} aria-pressed={day === i} onClick={() => setDay(i)}
          className="flex-1 flex flex-col items-center gap-1 text-xs min-w-0">
          <span>{n}</span>
          <span className={`w-full rounded-sm ${day === i ? 'bg-accent' : 'bg-line-strong'}`} style={{ height: 3 + n / peak * 54 }} />
          <span>{weekdays[i]}</span>
        </button>
      ))}
    </div>
    <p>{weekdays[day]} · {data.days[day]} across all hours</p>
    <p>{String(hour).padStart(2, '0')}:00–{String(hour).padStart(2, '0')}:59 · {data.hours[hour]} across all days</p>
  </div>;
}

export default function RouteInsights({ destination, travelTime }) {
  const [data, setData] = useState(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const { lang } = useLanguage();
  useEffect(() => {
    const controller = new AbortController();
    api.post('/api/nearby-insights', { latitude: destination.lat, longitude: destination.lng }, { signal: controller.signal })
      .then(r => setData(r.data)).catch(() => { if (!controller.signal.aborted) setData(false); });
    return () => controller.abort();
  }, [destination]);
  if (!data) return <p className="text-sm text-ink-muted">{data === false ? 'Destination report data unavailable.' : 'Loading destination reports…'}</p>;
  const hour = Number((travelTime || '12:00').split(':')[0]);
  const station = data.stations[0];
  const reports = data.total + (data.total === 1 ? ' verified submission' : ' verified submissions') + ' within 1 km in 30 days, including ' + data.within_500m + ' within 500 m.';
  const nearest = station ? station.name + ' · ' + station.distance_km + ' km · ' + station.phone : 'No station indexed within 10 km.';
  function askLocal(e) {
    e.preventDefault();
    if (/station|police|contact/i.test(question)) setAnswer(nearest);
    else if (/time|hour|when|night|day/i.test(question)) setAnswer(data.hours[hour] + ' verified reports submitted during the selected hour across 30 days. Submission times may differ from incident times.');
    else if (/report|incident|crime/i.test(question)) setAnswer(reports);
    else setAnswer('Street safety cannot be determined from this data. I can look up nearby stations, verified reports and submission times.');
  }
  async function askAi() {
    setBusy(true);
    try {
      const auth = getNeonAuthClient();
      const token = (await auth?.token?.())?.data?.token;
      if (!token) throw Error('Sign in under Methodology for AI reminders. Local lookup remains available.');
      const result = await requestNeonAiBrief({ token, lang, city: data.history.city, focus: question });
      if (!result.ok || !result.data?.brief) throw Error('AI reminders unavailable. Try local lookup.');
      setAnswer('AI reminders · ' + result.data.brief);
    } catch (err) { setAnswer(err.message); }
    finally { setBusy(false); }
  }
  return <Card className="grid md:grid-cols-2 xl:grid-cols-3 gap-6 text-xs text-ink-secondary">
    <div className="space-y-3">
      <h2 className="font-bold text-sm text-ink">Near your destination</h2>
      <p>{reports} {data.recent.length} in the last 24 hours within 1 km.</p>
      <Patterns data={data} hour={hour} />
      <p>Submission times in IST. Sparse reporting cannot establish low risk.</p>
    </div>
    <div className="space-y-3">
      <h2 className="font-bold text-sm text-ink">Historical patterns</h2>
      {data.history ? <>
        <p>{data.history.city} · {data.history.years.join('–')} · city benchmark</p>
        <Patterns data={data.history} hour={hour} />
        <p>Simulated location data. Change departure time to compare hours.</p>
      </> : <p>Outside the historical city index.</p>}
    </div>
    <form className="space-y-3" onSubmit={askLocal}>
      <h2 className="font-bold text-sm text-ink">Safety assistant</h2>
      <p>{nearest}</p>
      <input aria-label="Question about destination" maxLength={140} required className="w-full p-2 border border-line-strong rounded bg-canvas text-ink" placeholder="Any reports nearby?" value={question} onChange={e => setQuestion(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">Look up locally</Button>
        {data.history && <Button size="sm" variant="secondary" disabled={!question.trim() || busy} onClick={askAi}>{busy ? 'Generating…' : 'Ask AI for reminders'}</Button>}
      </div>
      {data.history && <p>AI sends your question and city to the configured service. Omit personal details.</p>}
      <p role="status" className="whitespace-pre-line text-ink">{answer}</p>
    </form>
  </Card>;
}
