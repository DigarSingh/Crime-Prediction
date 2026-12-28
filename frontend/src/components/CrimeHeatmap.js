import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Circle, MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import { Crosshair, Layers, Search } from 'lucide-react';
import { api, extractErrorMessage } from '../api/client';
import { useTheme } from '../context/ThemeContext';
import { formatCoord, formatNumber } from '../utils/format';
import { createMarkerIcon, getTileConfig, MapViewSync } from './MapHelpers';
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton } from './ui';

const REGION_PRESETS = [
  { name: 'All India', lat: 22.5937, lng: 78.9629, zoom: 5 },
  { name: 'Delhi NCR', lat: 28.6139, lng: 77.209, zoom: 11 },
  { name: 'Mumbai', lat: 19.076, lng: 72.8777, zoom: 11 },
  { name: 'Bangalore', lat: 12.9716, lng: 77.5946, zoom: 11 },
  { name: 'Hyderabad', lat: 17.385, lng: 78.4867, zoom: 11 },
  { name: 'Kolkata', lat: 22.5726, lng: 88.3639, zoom: 11 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707, zoom: 11 },
  { name: 'Pune', lat: 18.5204, lng: 73.8567, zoom: 11 },
  { name: 'Dehradun', lat: 30.3165, lng: 78.0322, zoom: 12 },
];

export default function CrimeHeatmap({ fullPage = false }) {
  const { theme } = useTheme();
  const [hotspots, setHotspots] = useState([]);
  const [geofences, setGeofences] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [view, setView] = useState({ center: [22.5937, 78.9629], zoom: 5 });
  const [region, setRegion] = useState('All India');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [showGeofences, setShowGeofences] = useState(true);
  const [showReports, setShowReports] = useState(true);
  const [selected, setSelected] = useState(null);
  const [userPos, setUserPos] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hsRes, gfRes, repRes] = await Promise.all([
        api.get('/hotspots'),
        api.get('/geofences'),
        api.get('/api/user-reports?limit=50'),
      ]);
      setHotspots(hsRes.data?.hotspots || []);
      setGeofences(gfRes.data?.geofences || []);
      setReports(repRes.data?.reports || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const tile = getTileConfig(theme);

  const filteredHotspots = useMemo(() => {
    const q = query.trim().toLowerCase();
    return hotspots.filter((h) => {
      if (riskFilter !== 'ALL' && h.risk_level !== riskFilter) return false;
      if (q && !h.city.toLowerCase().includes(q) && !(h.state || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [hotspots, riskFilter, query]);

  const handleRegion = (e) => {
    const name = e.target.value;
    setRegion(name);
    const preset = REGION_PRESETS.find((r) => r.name === name);
    if (preset) setView({ center: [preset.lat, preset.lng], zoom: preset.zoom });
  };

  const locateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(pt);
        setView({ center: pt, zoom: 12 });
      },
      () => {}
    );
  };

  const icons = useMemo(
    () => ({
      high: createMarkerIcon('#be3422', 'H', 30),
      med: createMarkerIcon('#a9660e', 'M', 26),
      low: createMarkerIcon('#186954', 'L', 22),
      user: createMarkerIcon('#175c76', 'U', 28),
      report: createMarkerIcon('#5b6f7a', 'R', 20),
    }),
    []
  );

  if (loading) {
    return <Skeleton className={fullPage ? 'h-[600px] w-full' : 'h-full min-h-[300px] w-full'} />;
  }

  const mapBox = (
    <MapContainer
      center={view.center}
      zoom={view.zoom}
      scrollWheelZoom={fullPage}
      style={{ height: '100%', width: '100%' }}
      aria-label="Interactive crime hotspot map"
    >
      <TileLayer url={tile.url} attribution={tile.attribution} />
      <MapViewSync center={view.center} zoom={view.zoom} />

      {userPos && (
        <Marker position={userPos} icon={icons.user}>
          <Popup>
            <div className="text-xs">
              <p className="font-bold">Your Current Location</p>
              <p className="font-mono mt-0.5">{formatCoord(userPos[0])}, {formatCoord(userPos[1])}</p>
            </div>
          </Popup>
        </Marker>
      )}

      {showGeofences &&
        geofences.map((gf) => (
          <Circle
            key={gf.id}
            center={[gf.center.lat, gf.center.lng]}
            radius={(gf.radius_km || 3) * 1000}
            pathOptions={{
              color: gf.risk_level === 'High Risk' ? '#be3422' : '#a9660e',
              fillColor: gf.risk_level === 'High Risk' ? '#be3422' : '#a9660e',
              fillOpacity: 0.14,
              weight: 1.5,
              dashArray: '5, 5',
            }}
          />
        ))}

      {filteredHotspots.map((h) => {
        const isHigh = h.risk_level === 'High Risk';
        const isMed = h.risk_level === 'Medium Risk';
        const color = isHigh ? '#be3422' : isMed ? '#a9660e' : '#186954';
        const markerIcon = isHigh ? icons.high : isMed ? icons.med : icons.low;
        const radiusMeters = Math.max(4000, Math.round((h.intensity || 0.3) * 28000));

        return (
          <React.Fragment key={h.id}>
            <Circle
              center={[h.lat, h.lng]}
              radius={radiusMeters}
              pathOptions={{ color, fillColor: color, fillOpacity: 0.18, weight: 1.5 }}
            />
            <Marker
              position={[h.lat, h.lng]}
              icon={markerIcon}
              eventHandlers={{ click: () => setSelected(h) }}
            >
              <Popup>
                <div className="text-xs space-y-1 min-w-[160px]">
                  <p className="font-bold text-sm">{h.city}</p>
                  <p>{h.state}{h.is_synthetic_extension ? ' (Synthetic Ext.)' : ''}</p>
                  <p className="font-mono tabular-nums">
                    Records: <strong>{formatNumber(h.crime_count)}</strong>
                  </p>
                  <p className="font-mono tabular-nums">
                    Volume Index: <strong>{Math.round(h.intensity * 100)}/100</strong>
                  </p>
                  <p className="font-mono tabular-nums">
                    Violent Share: <strong>{(h.violent_rate * 100).toFixed(1)}%</strong>
                  </p>
                </div>
              </Popup>
            </Marker>
          </React.Fragment>
        );
      })}

      {showReports &&
        reports.map((rep) => (
          <Marker key={`rep-${rep.id}`} position={[rep.latitude, rep.longitude]} icon={icons.report}>
            <Popup>
              <div className="text-xs space-y-1">
                <p className="font-bold">Community Report: {rep.incident_type}</p>
                <p>{rep.description || 'No description provided.'}</p>
                <p className="font-mono">{rep.severity} · {rep.status}</p>
              </div>
            </Popup>
          </Marker>
        ))}
    </MapContainer>
  );

  if (!fullPage) {
    return (
      <div className="w-full h-full relative">
        {error ? <ErrorState message={error} onRetry={loadData} /> : mapBox}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hotspot & Geofence Atlas"
        description="Interactive spatial distribution of all 30 indexed Indian cities scaled by empirical record volume, dynamic geofence perimeters, and community safety reports."
        actions={
          <Button variant="secondary" size="sm" onClick={locateMe}>
            <Crosshair className="w-3.5 h-3.5" />
            Center on Me
          </Button>
        }
      />

      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Toolbar */}
      <Card padding="p-3.5" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="heatmap-region" className="text-xs font-semibold text-ink-secondary">
              Region
            </label>
            <select
              id="heatmap-region"
              value={region}
              onChange={handleRegion}
              className="px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-surface text-ink"
            >
              {REGION_PRESETS.map((p) => (
                <option key={p.name} value={p.name}>{p.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1" role="group" aria-label="Filter by risk level">
            {['ALL', 'High Risk', 'Medium Risk', 'Low Risk'].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setRiskFilter(lvl)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors border ${
                  riskFilter === lvl
                    ? 'bg-[#175c76] text-white border-[#175c76]'
                    : 'bg-canvas text-ink-secondary border-line hover:bg-subtle'
                }`}
              >
                {lvl === 'ALL' ? 'All' : lvl.replace(' Risk', '')}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-ink-secondary font-semibold">
            <Layers className="w-3.5 h-3.5" /> Layers:
          </span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
            <input
              type="checkbox"
              checked={showGeofences}
              onChange={(e) => setShowGeofences(e.target.checked)}
              className="rounded border-line-strong"
            />
            Geofences ({geofences.length})
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
            <input
              type="checkbox"
              checked={showReports}
              onChange={(e) => setShowReports(e.target.checked)}
              className="rounded border-line-strong"
            />
            Reports ({reports.length})
          </label>
        </div>
      </Card>

      {/* Map + Synced Hotspot Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-3">
          <div className="h-[540px] rounded-lg overflow-hidden border border-line shadow-plane">
            {mapBox}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-risk-high" /> High volume (≥60)</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-risk-med" /> Medium (30–59)</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-risk-low" /> Lower (&lt;30)</span>
            </div>
            <span>Showing {filteredHotspots.length} of {hotspots.length} city nodes</span>
          </div>
        </div>

        <Card padding="p-4" className="flex flex-col gap-3 max-h-[580px]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter cities or states..."
              aria-label="Filter hotspot cities"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink placeholder:text-ink-muted"
            />
          </div>

          <div className="flex-1 overflow-y-auto border border-line rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle text-ink-secondary font-semibold sticky top-0 border-b border-line">
                <tr>
                  <th className="py-2 px-2.5">City</th>
                  <th className="py-2 px-2.5 text-right">Records</th>
                  <th className="py-2 px-2.5 text-right">Tier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredHotspots.map((h) => {
                  const isSel = selected?.id === h.id;
                  return (
                    <tr
                      key={h.id}
                      onClick={() => {
                        setSelected(h);
                        setView({ center: [h.lat, h.lng], zoom: 11 });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelected(h);
                          setView({ center: [h.lat, h.lng], zoom: 11 });
                        }
                      }}
                      tabIndex={0}
                      className={`cursor-pointer transition-colors ${isSel ? 'bg-accent-soft' : 'hover:bg-canvas'}`}
                    >
                      <td className="py-2 px-2.5">
                        <span className="font-semibold text-ink block">{h.city}</span>
                        {(h.state && h.state !== h.city) || h.is_synthetic_extension ? (
                          <span className="text-[11px] text-ink-muted">
                            {h.state !== h.city ? h.state : ''}{h.is_synthetic_extension ? ' · Ext.' : ''}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink">
                        {formatNumber(h.crime_count)}
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <Badge tone={h.risk_level === 'High Risk' ? 'high' : h.risk_level === 'Medium Risk' ? 'med' : 'low'}>
                          {h.risk_level.replace(' Risk', '')}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selected && (
            <div className="p-3 rounded-md bg-canvas border border-line text-xs space-y-1">
              <div className="flex items-center justify-between">
                <strong className="text-ink">{selected.city} Cluster</strong>
                <button type="button" onClick={() => setSelected(null)} className="text-accent hover:underline">
                  Clear
                </button>
              </div>
              <p className="font-mono text-[11px] text-ink-secondary">
                {formatCoord(selected.lat)}, {formatCoord(selected.lng)} · Violent {(selected.violent_rate * 100).toFixed(1)}%
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
