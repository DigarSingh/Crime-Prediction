import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet';
import { Crosshair, Layers, Navigation, Route, Search } from 'lucide-react';
import { api, extractErrorMessage } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { fetchNeonReports, isNeonFunctionEnabled } from '../lib/neon';
import { formatCoord, formatNumber, formatTimestamp } from '../utils/format';
import { createMarkerIcon, getTileConfig, MapControls, MapViewSync } from './MapHelpers';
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

const ROUTE_PRESETS = [
  { label: 'Connaught Place, Delhi', lat: 28.6315, lng: 77.2167 },
  { label: 'India Gate, Delhi', lat: 28.6129, lng: 77.2295 },
  { label: 'Clock Tower, Dehradun', lat: 30.3216, lng: 78.0386 },
  { label: 'ISBT Dehradun', lat: 30.2896, lng: 77.9979 },
  { label: 'Clement Town, Dehradun', lat: 30.2606, lng: 78.0127 },
  { label: 'Bandra West, Mumbai', lat: 19.0596, lng: 72.8295 },
  { label: 'Colaba, Mumbai', lat: 18.9067, lng: 72.8147 },
  { label: 'Cubbon Park, Bangalore', lat: 12.9784, lng: 77.5922 },
];

export default function CrimeHeatmap({ fullPage = false }) {
  const { theme } = useTheme();
  const { t } = useLanguage();
  const mapWrapRef = useRef(null);
  const [hotspots, setHotspots] = useState([]);
  const [geofences, setGeofences] = useState([]);
  const [reports, setReports] = useState([]);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [view, setView] = useState({ center: [22.5937, 78.9629], zoom: 5 });
  const [basemap, setBasemap] = useState('street');
  const [region, setRegion] = useState('All India');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [showGeofences, setShowGeofences] = useState(true);
  const [showReports, setShowReports] = useState(true);
  const [showStations, setShowStations] = useState(false);
  const [includePending, setIncludePending] = useState(false);
  const [selected, setSelected] = useState(null);
  const [userPos, setUserPos] = useState(null);
  const [userAcc, setUserAcc] = useState(null);

  // Safe Route Planner state (uses existing backend /api/safe-route)
  const [originLabel, setOriginLabel] = useState(ROUTE_PRESETS[2].label);
  const [destLabel, setDestLabel] = useState(ROUTE_PRESETS[3].label);
  const [routeResult, setRouteResult] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hsRes, gfRes, repRes, stRes] = await Promise.all([
        api.get('/hotspots'),
        api.get('/geofences'),
        api.get('/api/user-reports?limit=100'),
        api.get('/api/police-stations').catch(() => ({ data: { stations: [] } })),
      ]);
      setHotspots(hsRes.data?.hotspots || []);
      setGeofences(gfRes.data?.geofences || []);
      setReports(repRes.data?.reports || []);
      setStations(stRes.data?.stations || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Refresh community report pins every 15s via same-origin Neon Function proxy while visible
  useEffect(() => {
    if (!fullPage || !isNeonFunctionEnabled) return undefined;
    let active = true;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchNeonReports(50, { includeCoords: true })
        .then((res) => {
          if (active && res?.success && Array.isArray(res.reports)) {
            setReports(res.reports);
          }
        })
        .catch(() => {});
    }, 15000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [fullPage]);

  const tile = getTileConfig(theme, basemap);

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

  const visibleReports = useMemo(() => {
    return reports.filter((rep) => {
      if (rep.latitude == null || rep.longitude == null) return false;
      if (includePending) return rep.status === 'VERIFIED' || rep.status === 'PENDING';
      return rep.status === 'VERIFIED';
    });
  }, [reports, includePending]);

  const verifiedCount = useMemo(
    () => reports.filter((r) => r.status === 'VERIFIED').length,
    [reports]
  );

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

  const computeSafeRoute = async (e) => {
    e.preventDefault();
    const o = ROUTE_PRESETS.find((p) => p.label === originLabel);
    const d = ROUTE_PRESETS.find((p) => p.label === destLabel);
    if (!o || !d) {
      setRouteError('Select both origin and destination points.');
      return;
    }
    if (o.label === d.label) {
      setRouteError('Choose two different locations to compare corridors.');
      return;
    }
    setRouteLoading(true);
    setRouteError(null);
    try {
      const res = await api.post('/api/safe-route', {
        origin_lat: o.lat,
        origin_lon: o.lng,
        dest_lat: d.lat,
        dest_lon: d.lng,
      });
      const routeData = res.data?.route;
      if (!routeData?.safest_route) throw new Error('No corridor returned.');
      setRouteResult(routeData);
      const midLat = (o.lat + d.lat) / 2;
      const midLng = (o.lng + d.lng) / 2;
      setView({ center: [midLat, midLng], zoom: Math.abs(o.lat - d.lat) > 1 ? 6 : 12 });
    } catch (err) {
      setRouteError(extractErrorMessage(err));
    } finally {
      setRouteLoading(false);
    }
  };

  const icons = useMemo(
    () => ({
      high: createMarkerIcon('#be3422', 'H', 30),
      med: createMarkerIcon('#a9660e', 'M', 26),
      low: createMarkerIcon('#186954', 'L', 22),
      user: createMarkerIcon('#175c76', 'U', 28),
      repHigh: createMarkerIcon('#be3422', '!', 22),
      repMed: createMarkerIcon('#a9660e', 'R', 20),
      repLow: createMarkerIcon('#186954', 'R', 20),
      station: createMarkerIcon('#175c76', 'PS', 22),
    }),
    []
  );

  if (loading) {
    return <Skeleton className={fullPage ? 'h-[600px] w-full' : 'h-full min-h-[300px] w-full'} />;
  }

  const mapOverlays = (
    <div className="flex flex-col gap-1.5 text-[11px] text-ink-secondary">
      <label className="inline-flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={showGeofences} onChange={(e) => setShowGeofences(e.target.checked)} className="rounded border-line-strong" />
        {t.layerGeofences} ({geofences.length})
      </label>
      <label className="inline-flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={showReports} onChange={(e) => setShowReports(e.target.checked)} className="rounded border-line-strong" />
        {t.layerVerifiedReports} ({verifiedCount})
      </label>
      {showReports && (
        <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-muted pl-4">
          <input type="checkbox" checked={includePending} onChange={(e) => setIncludePending(e.target.checked)} className="rounded border-line-strong" />
          {t.layerIncludePending}
        </label>
      )}
      <label className="inline-flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={showStations} onChange={(e) => setShowStations(e.target.checked)} className="rounded border-line-strong" />
        {t.layerPoliceStations} ({stations.length})
      </label>
    </div>
  );

  const mapBox = (
    <div
      ref={mapWrapRef}
      className={`w-full h-full relative ${tile.useDarkFilter ? 'osm-dark-filter' : ''}`}
    >
      <MapContainer
        center={view.center}
        zoom={view.zoom}
        zoomControl={false}
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%' }}
        aria-label="Interactive crime hotspot map"
      >
        <TileLayer key={basemap} url={tile.url} attribution={tile.attribution} />
        <MapViewSync center={view.center} zoom={view.zoom} />
        <MapControls
          basemap={basemap}
          onBasemapChange={setBasemap}
          defaultCenter={[22.5937, 78.9629]}
          defaultZoom={5}
          onLocate={(pt) => {
            setUserPos([pt.lat, pt.lng]);
            setUserAcc(pt.accuracy || null);
          }}
          overlays={mapOverlays}
          showFullscreen={true}
          containerRef={mapWrapRef}
        />

        {userPos && (
          <>
            {userAcc > 0 && (
              <Circle
                center={userPos}
                radius={Math.min(userAcc, 5000)}
                pathOptions={{ color: '#175c76', fillColor: '#175c76', fillOpacity: 0.12, weight: 1 }}
              />
            )}
            <Marker position={userPos} icon={icons.user}>
              <Popup>
                <div className="text-xs">
                  <p className="font-bold">Your Current Location</p>
                  <p className="font-mono mt-0.5">{formatCoord(userPos[0])}, {formatCoord(userPos[1])}</p>
                </div>
              </Popup>
            </Marker>
          </>
        )}

        {showStations &&
          stations.map((st) => (
            <Marker key={`st-${st.id || st.name}`} position={[st.latitude, st.longitude]} icon={icons.station}>
              <Popup>
                <div className="text-xs space-y-0.5 min-w-[170px]">
                  <p className="font-bold">{st.name}</p>
                  <p>{st.city}</p>
                  <p className="font-mono">{st.phone}</p>
                </div>
              </Popup>
            </Marker>
          ))}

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

      {routeResult?.alternative_routes?.map((alt, i) =>
        alt.waypoints?.length > 1 ? (
          <Polyline
            key={`alt-route-${i}`}
            positions={alt.waypoints}
            pathOptions={{ color: '#5b6f7a', weight: 3, dashArray: '6, 8', opacity: 0.75 }}
          />
        ) : null
      )}

      {routeResult?.safest_route?.waypoints?.length > 1 && (
        <Polyline
          positions={routeResult.safest_route.waypoints}
          pathOptions={{ color: '#186954', weight: 5, opacity: 0.92 }}
        >
          <Popup>
            <div className="text-xs space-y-0.5">
              <p className="font-bold">Safest Corridor: {routeResult.safest_route.summary}</p>
              <p className="font-mono">Score {routeResult.safest_route.safety_score}/100 · {routeResult.safest_route.distance} · {routeResult.safest_route.duration}</p>
            </div>
          </Popup>
        </Polyline>
      )}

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
        visibleReports.map((rep) => {
          const icon =
            rep.severity === 'HIGH' || rep.severity === 'CRITICAL'
              ? icons.repHigh
              : rep.severity === 'LOW'
              ? icons.repLow
              : icons.repMed;
          return (
            <Marker key={`rep-${rep.id}`} position={[rep.latitude, rep.longitude]} icon={icon}>
              <Popup>
                <div className="text-xs space-y-1 min-w-[170px]">
                  <p className="font-bold">{rep.incident_type}</p>
                  <p className="text-[11px]">{rep.locality || rep.city || 'Reported location'}</p>
                  {rep.description && <p>{rep.description}</p>}
                  <p className="font-mono text-[11px]">
                    {rep.severity} · {rep.status} · {formatTimestamp(rep.created_at || rep.timestamp)}
                  </p>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );

  if (!fullPage) {
    return (
      <div className="w-full h-full relative">
        {error ? <ErrorState message={error} onRetry={loadData} /> : mapBox}
      </div>
    );
  }

  const currentHour = new Date().getHours();
  const isLateHour = currentHour >= 21 || currentHour < 6;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.hmTitle}
        description={t.hmDesc}
        actions={
          <Button variant="secondary" size="sm" onClick={locateMe}>
            <Crosshair className="w-3.5 h-3.5" />
            {t.centerOnMe}
          </Button>
        }
      />

      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Toolbar */}
      <Card padding="p-3.5" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="heatmap-region" className="text-xs font-semibold text-ink-secondary">
              {t.regionLabel}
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
                {lvl === 'ALL' ? t.allLabel : lvl.replace(' Risk', '')}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-ink-secondary font-semibold">
            <Layers className="w-3.5 h-3.5" /> {t.mapLayers}:
          </span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
            <input
              type="checkbox"
              checked={showGeofences}
              onChange={(e) => setShowGeofences(e.target.checked)}
              className="rounded border-line-strong"
            />
            {t.layerGeofences} ({geofences.length})
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
            <input
              type="checkbox"
              checked={showReports}
              onChange={(e) => setShowReports(e.target.checked)}
              className="rounded border-line-strong"
            />
            {t.layerVerifiedReports} ({verifiedCount})
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
            <input
              type="checkbox"
              checked={showStations}
              onChange={(e) => setShowStations(e.target.checked)}
              className="rounded border-line-strong"
            />
            {t.layerPoliceStations} ({stations.length})
          </label>
          {showReports && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-muted">
              <input
                type="checkbox"
                checked={includePending}
                onChange={(e) => setIncludePending(e.target.checked)}
                className="rounded border-line-strong"
              />
              {t.layerIncludePending}
            </label>
          )}
        </div>
      </Card>

      {/* Safe Route Planner (OSRM / Local Geodesic fallback) */}
      <Card padding="p-4" className="space-y-3">
        <form onSubmit={computeSafeRoute} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label htmlFor="route-origin" className="block text-[11px] font-semibold text-ink-secondary mb-1">
              {t.routeOrigin}
            </label>
            <select
              id="route-origin"
              value={originLabel}
              onChange={(e) => setOriginLabel(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
            >
              {ROUTE_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>{p.label}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label htmlFor="route-dest" className="block text-[11px] font-semibold text-ink-secondary mb-1">
              {t.routeDestination}
            </label>
            <select
              id="route-dest"
              value={destLabel}
              onChange={(e) => setDestLabel(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink"
            >
              {ROUTE_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>{p.label}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4 flex items-center gap-2">
            <Button type="submit" size="sm" className="flex-1" disabled={routeLoading}>
              <Navigation className="w-3.5 h-3.5" />
              {routeLoading ? t.scoringCorridors : t.compareSafeRoutes}
            </Button>
            {routeResult && (
              <Button variant="secondary" size="sm" onClick={() => setRouteResult(null)}>
                {t.clear}
              </Button>
            )}
          </div>
        </form>

        {routeError && <p role="alert" className="text-xs text-risk-high">{routeError}</p>}

        {routeResult?.safest_route && (
          <div className="pt-3 border-t border-line flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="low">
                <Route className="w-3 h-3" /> {routeResult.safest_route.summary}
              </Badge>
              <span className="font-mono tabular-nums text-ink font-semibold">
                Safety Score {routeResult.safest_route.safety_score}/100
              </span>
              <span className="text-ink-secondary font-mono">
                {routeResult.safest_route.distance} · {routeResult.safest_route.duration}
              </span>
              <Badge tone="neutral">{routeResult.provider}</Badge>
              {isLateHour && <Badge tone="med">Late-hour caution</Badge>}
            </div>
            <p className="text-[11px] text-ink-muted">
              {routeResult.alternative_routes?.length || 0} alternative corridor(s) plotted dashed ·{' '}
              {routeResult.safest_route.hotspots_near_route} hotspot cluster(s) within 5 km.
            </p>
          </div>
        )}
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
            <span>Showing {filteredHotspots.length} city nodes · {visibleReports.length} report pins</span>
          </div>
        </div>

        <Card padding="p-4" className="flex flex-col gap-3 max-h-[580px]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.filterCitiesPlaceholder}
              aria-label="Filter hotspot cities"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink placeholder:text-ink-muted"
            />
          </div>

          <div className="flex-1 overflow-y-auto border border-line rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle text-ink-secondary font-semibold sticky top-0 border-b border-line">
                <tr>
                  <th className="py-2 px-2.5">{t.tblCity}</th>
                  <th className="py-2 px-2.5 text-right">{t.tblRecords}</th>
                  <th className="py-2 px-2.5 text-right">{t.tblTier}</th>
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
