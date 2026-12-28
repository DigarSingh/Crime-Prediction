import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Crosshair, FileWarning, Languages, PhoneCall, Search, Send, Siren } from 'lucide-react';
import { api, extractErrorMessage } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { formatCoord } from '../utils/format';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from './ui';

const CITY_FALLBACKS = [
  { label: 'Delhi NCR', lat: 28.6315, lng: 77.2167 },
  { label: 'Mumbai', lat: 19.0596, lng: 72.8295 },
  { label: 'Bangalore', lat: 12.9784, lng: 77.5922 },
  { label: 'Dehradun', lat: 30.3216, lng: 78.0386 },
];

const INCIDENT_TYPES = [
  'Theft',
  'Burglary',
  'Assault',
  'Robbery',
  'Harassment',
  'Vandalism',
  'Suspicious Activity',
  'Cybercrime / Fraud',
  'Road Hazard',
  'Other',
];

export default function EmergencyResponse() {
  const { notify } = useToast();
  const { lang, languages, setLang, t } = useLanguage();
  const [coords, setCoords] = useState(null);
  const [coordSource, setCoordSource] = useState('requesting');
  const [stations, setStations] = useState([]);
  const [stationQuery, setStationQuery] = useState('');
  const [directoryResults, setDirectoryResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [sosState, setSosState] = useState(null);

  // Anonymous incident report form
  const [repType, setRepType] = useState('Suspicious Activity');
  const [repSeverity, setRepSeverity] = useState('MEDIUM');
  const [repDesc, setRepDesc] = useState('');
  const [repSubmitting, setRepSubmitting] = useState(false);

  const fetchStations = useCallback(async (lat, lon) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/emergency', { latitude: lat, longitude: lon });
      setStations(res.data?.stations || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const requestGps = useCallback(
    (logSos = false) => {
      if (!navigator.geolocation) {
        setCoordSource('unavailable');
        return;
      }
      setCoordSource('requesting');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          };
          setCoords(loc);
          setCoordSource('gps');
          fetchStations(loc.latitude, loc.longitude);
          if (logSos) triggerSosLog(loc);
        },
        () => {
          setCoordSource('denied');
          if (logSos) {
            setSosState({
              notice: 'GPS denied — dial 112 immediately and share your street address.',
              id: null,
            });
          }
        },
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fetchStations]
  );

  const triggerSosLog = async (targetCoords = coords) => {
    if (!targetCoords) {
      requestGps(true);
      return;
    }
    try {
      const res = await api.post('/api/sos', {
        latitude: targetCoords.latitude,
        longitude: targetCoords.longitude,
        accuracy: targetCoords.accuracy,
        user_id: 'web-citizen',
      });
      setSosState({
        id: res.data?.sos_id,
        notice: res.data?.dispatch_notice || 'Dial 112 immediately for physical emergency dispatch.',
        nearest: res.data?.nearest_stations?.[0]?.name,
      });
      notify('SOS event logged locally. Dial 112 directly for physical dispatch.', 'error');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  useEffect(() => {
    const handler = () => triggerSosLog();
    window.addEventListener('sosTriggered', handler);
    requestGps(false);
    return () => window.removeEventListener('sosTriggered', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickCityFallback = (city) => {
    const loc = { latitude: city.lat, longitude: city.lng, accuracy: null };
    setCoords(loc);
    setCoordSource(`manual:${city.label}`);
    fetchStations(loc.latitude, loc.longitude);
  };

  const filteredStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    if (!q) return stations;
    const localHits = stations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.facilities || []).join(' ').toLowerCase().includes(q)
    );
    return localHits.length > 0 ? localHits : directoryResults;
  }, [stations, stationQuery, directoryResults]);

  useEffect(() => {
    const q = stationQuery.trim();
    if (q.length < 3) {
      setDirectoryResults([]);
      return undefined;
    }
    const timer = setTimeout(() => {
      api
        .get(`/api/police-stations?q=${encodeURIComponent(q)}`)
        .then((res) => setDirectoryResults(res.data?.stations || []))
        .catch(() => setDirectoryResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [stationQuery]);

  const submitReport = async (e) => {
    e.preventDefault();
    if (!coords) {
      notify('Acquire GPS or choose a city fallback first so your report has coordinates.', 'error');
      return;
    }
    setRepSubmitting(true);
    try {
      const res = await api.post('/api/report-incident', {
        latitude: coords.latitude,
        longitude: coords.longitude,
        incident_type: repType,
        severity: repSeverity,
        description: repDesc,
      });
      notify(`Anonymous report #${res.data?.report_id} saved for review.`, 'success');
      setRepDesc('');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setRepSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.emTitle}
        description={t.emDesc}
        actions={
          <>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-line-strong bg-surface text-xs font-semibold text-ink">
              <Languages className="w-4 h-4 text-accent" />
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                aria-label={t.languageLabel || 'Language'}
                className="bg-transparent text-ink focus:outline-none"
              >
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="danger" size="lg" onClick={() => triggerSosLog()}>
              <Siren className="w-4 h-4" />
              {t.logSos}
            </Button>
          </>
        }
      />

      {sosState && (
        <div role="alert" className="p-4 rounded-lg bg-risk-high-soft border border-risk-high/40 text-sm space-y-1">
          <p className="font-bold text-risk-high flex items-center gap-2">
            <Siren className="w-4 h-4" />
            {sosState.id ? `${t.sosLoggedPrefix} #${sosState.id} ${t.sosLoggedSuffix}` : t.sosNoGps}
          </p>
          <p className="text-xs text-ink-secondary leading-relaxed">
            {sosState.notice} {sosState.nearest ? `Nearest indexed precinct: ${sosState.nearest}.` : ''}
          </p>
        </div>
      )}

      {/* Helplines */}
      <section aria-label="National emergency helplines" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {t.helplines.map((hl) => (
          <a
            key={hl.number}
            href={`tel:${hl.number}`}
            className={`p-4 rounded-lg border transition-colors flex flex-col justify-between gap-2 ${
              hl.primary
                ? 'bg-risk-high-soft border-risk-high/35 hover:border-risk-high'
                : 'bg-surface border-line hover:border-line-strong'
            }`}
          >
            <div>
              <p className="text-xs font-bold text-ink">{hl.name}</p>
              <p className="text-[11px] text-ink-secondary mt-0.5 leading-snug">{hl.desc}</p>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-line/60">
              <span className="text-lg font-bold font-mono tabular-nums text-risk-high">{hl.number}</span>
              <PhoneCall className="w-4 h-4 text-risk-high" />
            </div>
          </a>
        ))}
      </section>

      <p className="text-[11px] text-ink-muted">{t.offlineNote}</p>

      {/* Location Selector */}
      <Card padding="p-4" className="flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5">
          <span className="font-semibold text-ink-secondary">{t.activeCoords} </span>
          {coords ? (
            <span className="font-mono tabular-nums text-ink font-semibold">
              {formatCoord(coords.latitude, 5)}, {formatCoord(coords.longitude, 5)}
              {' '}
              <Badge tone={coordSource === 'gps' ? 'low' : 'neutral'} className="ml-1">
                {coordSource === 'gps'
                  ? `Live GPS${coords.accuracy ? ` ±${Math.round(coords.accuracy)}m` : ''}`
                  : coordSource.replace('manual:', 'Manual: ')}
              </Badge>
            </span>
          ) : coordSource === 'requesting' ? (
            <span className="text-ink-muted">{t.detectingGps}</span>
          ) : (
            <span className="text-risk-med font-medium">{t.gpsDenied}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {CITY_FALLBACKS.map((city) => (
            <Button key={city.label} variant="secondary" size="sm" onClick={() => pickCityFallback(city)}>
              {city.label}
            </Button>
          ))}
          <Button variant="primary" size="sm" onClick={() => requestGps(false)}>
            <Crosshair className="w-3.5 h-3.5" /> {t.refreshGps}
          </Button>
        </div>
      </Card>

      {error && <ErrorState message={error} onRetry={() => coords && fetchStations(coords.latitude, coords.longitude)} />}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Precinct List */}
        <div className="xl:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">{t.nearbyStations} ({filteredStations.length})</h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={stationQuery}
                onChange={(e) => setStationQuery(e.target.value)}
                placeholder={t.filterPlaceholder}
                aria-label="Filter nearby police stations"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-line-strong bg-surface text-ink"
              />
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-44" />)}
            </div>
          ) : filteredStations.length === 0 ? (
            <EmptyState
              icon={PhoneCall}
              title={t.noStationsTitle}
              description={t.noStationsDesc}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredStations.map((st, idx) => (
                <Card key={st.id || st.name} padding="p-4" className="flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-ink-muted">#{idx + 1} · {st.city}</span>
                        <h3 className="text-sm font-bold text-ink leading-snug">{st.name}</h3>
                      </div>
                      <Badge tone="accent">{st.distance_km} km</Badge>
                    </div>
                    <p className="text-xs text-ink-secondary leading-snug">{st.address}</p>
                    {st.officer_in_charge && (
                      <p className="text-[11px] text-ink-muted pt-1">{st.officer_in_charge}</p>
                    )}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {(st.facilities || []).slice(0, 4).map((fac) => (
                        <span key={fac} className="px-2 py-0.5 text-[10px] font-medium rounded bg-subtle text-ink-secondary">
                          {fac}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-line flex flex-wrap gap-2">
                    <a
                      href={`tel:${st.phone}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#175c76] hover:bg-[#11475c] text-white text-xs font-semibold"
                    >
                      <PhoneCall className="w-3.5 h-3.5" /> {st.phone}
                    </a>
                    {st.cug_mobile && (
                      <a
                        href={`tel:${st.cug_mobile}`}
                        className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md border border-risk-low/40 bg-risk-low-soft text-risk-low text-xs font-semibold"
                      >
                        CUG
                      </a>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Anonymous Incident Report Form */}
        <Card padding="p-5" className="xl:col-span-4 space-y-4 h-fit">
          <div className="flex items-start gap-2.5">
            <FileWarning className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-ink">{t.reportTitle}</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                {t.reportDesc}
              </p>
            </div>
          </div>

          <form onSubmit={submitReport} className="space-y-3">
            <div>
              <label htmlFor="rep-type" className="block text-xs font-semibold text-ink-secondary mb-1">{t.incidentType}</label>
              <select
                id="rep-type"
                value={repType}
                onChange={(e) => setRepType(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md border border-line-strong bg-canvas text-ink"
              >
                {INCIDENT_TYPES.map((tp) => <option key={tp} value={tp}>{tp}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rep-sev" className="block text-xs font-semibold text-ink-secondary mb-1">{t.severity}</label>
              <select
                id="rep-sev"
                value={repSeverity}
                onChange={(e) => setRepSeverity(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md border border-line-strong bg-canvas text-ink"
              >
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rep-desc" className="block text-xs font-semibold text-ink-secondary mb-1">{t.detailsLabel}</label>
              <textarea
                id="rep-desc"
                rows={4}
                maxLength={1000}
                value={repDesc}
                onChange={(e) => setRepDesc(e.target.value)}
                placeholder={t.detailsPlaceholder}
                className="w-full px-3 py-2 text-xs rounded-md border border-line-strong bg-canvas text-ink resize-y"
              />
            </div>
            <Button type="submit" className="w-full" disabled={repSubmitting || !coords}>
              <Send className="w-3.5 h-3.5" />
              {repSubmitting ? t.submitting : t.submitReport}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
