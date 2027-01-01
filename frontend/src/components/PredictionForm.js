import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMapEvents } from 'react-leaflet';
import {
  AlertTriangle,
  Bookmark,
  BookmarkPlus,
  Crosshair,
  Download,
  History,
  Navigation,
  PhoneCall,
  Route as RouteIcon,
  Search,
  Trash2,
} from 'lucide-react';
import { api, API_URL, extractErrorMessage } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { downloadJson } from '../utils/export';
import { formatCoord, formatNumber, formatTimestamp, jsDayToPythonWeekday } from '../utils/format';
import { createMarkerIcon, getTileConfig, MapControls, MapViewSync } from './MapHelpers';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, RiskMeter } from './ui';

const PRESET_CITIES = [
  { name: 'Delhi (Connaught Place)', lat: 28.6315, lng: 77.2167 },
  { name: 'Mumbai (Bandra West)', lat: 19.0596, lng: 72.8295 },
  { name: 'Bangalore (Koramangala)', lat: 12.9352, lng: 77.6245 },
  { name: 'Dehradun (Clock Tower)', lat: 30.3216, lng: 78.0386 },
  { name: 'Hyderabad (Charminar)', lat: 17.3616, lng: 78.4747 },
  { name: 'Kolkata (Park Street)', lat: 22.5516, lng: 88.3524 },
  { name: 'Chennai (T. Nagar)', lat: 13.0418, lng: 80.2341 },
  { name: 'Pune (Shivajinagar)', lat: 18.5314, lng: 73.8446 },
  { name: 'Jaipur (Pink City)', lat: 26.9239, lng: 75.8267 },
  { name: 'Lucknow (Hazratganj)', lat: 26.85, lng: 80.94 },
];

function MapClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function PredictionForm() {
  const { theme } = useTheme();
  const { t } = useLanguage();
  const { notify } = useToast();
  const [basemap, setBasemap] = useState('street');
  const mapWrapRef = useRef(null);
  const tile = getTileConfig(theme, basemap);

  const [latStr, setLatStr] = useState('28.6315');
  const [lonStr, setLonStr] = useState('77.2167');
  const [selectedPreset, setSelectedPreset] = useState('Delhi (Connaught Place)');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [mapView, setMapView] = useState({ center: [28.6315, 77.2167], zoom: 13 });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const [resolved, setResolved] = useState(null);
  const [localSummary, setLocalSummary] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [savedLocations, setSavedLocations] = useState([]);
  const [customSaveLabel, setCustomSaveLabel] = useState('');
  const [history, setHistory] = useState([]);

  // Safe route state
  const [destLat, setDestLat] = useState('28.5494');
  const [destLon, setDestLon] = useState('77.2001');
  const [routeResult, setRouteResult] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const debouncedLat = useDebouncedValue(latStr, 400);
  const debouncedLon = useDebouncedValue(lonStr, 400);
  const debouncedSearch = useDebouncedValue(searchQuery, 320);

  const pins = useMemo(
    () => ({
      target: createMarkerIcon('#175c76', 'P', 30),
      incident: createMarkerIcon('#be3422', '•', 14),
      dest: createMarkerIcon('#186954', 'D', 28),
    }),
    []
  );

  const loadPersistence = useCallback(async () => {
    try {
      const [sRes, hRes] = await Promise.all([
        api.get('/api/saved-locations'),
        api.get('/api/predictions?limit=8'),
      ]);
      setSavedLocations(sRes.data?.locations || []);
      setHistory(hRes.data?.predictions || []);
    } catch {
      // ignore non-critical background history failure
    }
  }, []);

  useEffect(() => {
    loadPersistence();
  }, [loadPersistence]);

  // Debounced reverse geocode & multi-scale radius preview
  useEffect(() => {
    const lat = parseFloat(debouncedLat);
    const lon = parseFloat(debouncedLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return;
    }
    let cancelled = false;
    Promise.all([
      api.post('/api/reverse-geocode', { latitude: lat, longitude: lon }).catch(() => null),
      api.post('/api/local-crime-summary', { latitude: lat, longitude: lon }).catch(() => null),
    ]).then(([rg, sum]) => {
      if (cancelled) return;
      if (rg?.data?.success) setResolved(rg.data);
      if (sum?.data?.success) setLocalSummary(sum.data);
    });
    return () => {
      cancelled = true;
    };
  }, [debouncedLat, debouncedLon]);

  // Debounced locality / Nominatim place search
  useEffect(() => {
    if (debouncedSearch.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    api
      .get(`/api/search-location?q=${encodeURIComponent(debouncedSearch.trim())}`)
      .then((res) => {
        if (!cancelled) setSearchResults(res.data?.results || []);
      })
      .catch(() => {
        if (!cancelled) setSearchResults([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch]);

  const moveTarget = (lat, lon, label = 'Custom Map Pin', acc = null) => {
    setLatStr(Number(lat).toFixed(6));
    setLonStr(Number(lon).toFixed(6));
    setSelectedPreset(label);
    setGpsAccuracy(acc);
    setMapView({ center: [Number(lat), Number(lon)], zoom: 13 });
    setRouteResult(null);
  };

  const handlePresetChange = (e) => {
    const name = e.target.value;
    const found = PRESET_CITIES.find((c) => c.name === name);
    if (found) {
      moveTarget(found.lat, found.lng, found.name);
      notify(`Loaded ${found.name}`, 'info');
    } else {
      setSelectedPreset(name);
    }
  };

  const detectGps = () => {
    if (!navigator.geolocation) {
      notify('Geolocation is not supported in this browser.', 'error');
      return;
    }
    notify('Requesting GPS fix...', 'info');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        moveTarget(pos.coords.latitude, pos.coords.longitude, 'Device GPS', pos.coords.accuracy);
        notify(`GPS lock acquired (±${Math.round(pos.coords.accuracy)} m).`, 'success');
      },
      (err) => {
        notify(
          err.code === 1
            ? 'Location permission denied. Pick a preset or click on the map.'
            : 'Unable to retrieve GPS fix. Try entering coordinates or clicking the map.',
          'error'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handlePredict = async (e) => {
    e.preventDefault();
    const lat = parseFloat(latStr);
    const lon = parseFloat(lonStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setError('Enter valid coordinates: latitude [-90, 90], longitude [-180, 180].');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const dt = new Date(`${date}T${time || '12:00'}:00`);
      const res = await api.post('/predict-crime', {
        latitude: lat,
        longitude: lon,
        accuracy: gpsAccuracy,
        hour: dt.getHours(),
        day_of_week: jsDayToPythonWeekday(dt.getDay()),
        month: dt.getMonth() + 1,
        datetime: `${date}T${time || '12:00'}:00`,
      });
      setResult(res.data);
      loadPersistence();
      notify(
        res.data?.is_sufficient === false
          ? 'Location outside indexed coverage — returned Insufficient Data.'
          : `Risk estimate ready: ${res.data?.prediction?.risk_level}`,
        res.data?.is_sufficient === false ? 'info' : 'success'
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const saveFavorite = async () => {
    const lat = parseFloat(latStr);
    const lon = parseFloat(lonStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const autoLabel = resolved?.locality && resolved.locality !== 'Unknown'
      ? `${resolved.locality}, ${resolved.city}`
      : `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
    const label = customSaveLabel.trim().slice(0, 120) || autoLabel;
    try {
      await api.post('/api/saved-locations', { label, latitude: lat, longitude: lon, city: resolved?.city });
      setCustomSaveLabel('');
      notify(`Saved "${label}"`, 'success');
      loadPersistence();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const removeFavorite = async (id) => {
    try {
      await api.delete(`/api/saved-locations/${id}`);
      setSavedLocations((prev) => prev.filter((item) => item.id !== id));
      notify('Removed saved location.', 'info');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const compareSafeRoutes = async () => {
    const oLat = parseFloat(latStr);
    const oLon = parseFloat(lonStr);
    const dLat = parseFloat(destLat);
    const dLon = parseFloat(destLon);
    if (![oLat, oLon, dLat, dLon].every(Number.isFinite)) {
      notify('Enter valid origin and destination coordinates.', 'error');
      return;
    }
    setRouteLoading(true);
    try {
      const res = await api.post('/api/safe-route', {
        origin_lat: oLat,
        origin_lon: oLon,
        dest_lat: dLat,
        dest_lon: dLon,
      });
      setRouteResult(res.data?.route || null);
      notify('Safe corridor comparison complete.', 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setRouteLoading(false);
    }
  };

  const latNum = Number.isFinite(parseFloat(latStr)) ? parseFloat(latStr) : 28.6315;
  const lonNum = Number.isFinite(parseFloat(lonStr)) ? parseFloat(lonStr) : 77.2167;
  const pred = result?.prediction;
  const isSufficient = result ? result.is_sufficient !== false : true;
  const hourVal = parseInt((time || '12:00').split(':')[0], 10);
  const isNight = hourVal >= 21 || hourVal <= 5;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.predTitle}
        description={t.predDesc}
      />

      {/* Search + Preset + Saved Favorites */}
      <Card padding="p-5" className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="relative">
            <label htmlFor="place-search" className="block text-xs font-semibold text-ink-secondary mb-1">
              Search locality or city (144 indexed zones + OpenStreetMap)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="place-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type Connaught Place, Bandra, Clock Tower..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-line-strong bg-canvas text-ink placeholder:text-ink-muted"
              />
            </div>
            {(searching || searchResults.length > 0) && (
              <div className="absolute left-0 right-0 mt-1 z-30 bg-surface border border-line-strong rounded-md shadow-raised max-h-56 overflow-y-auto">
                {searching && <p className="p-2.5 text-xs text-ink-muted">Searching...</p>}
                {searchResults.map((item, idx) => (
                  <button
                    key={`${item.latitude}-${item.longitude}-${idx}`}
                    type="button"
                    onClick={() => {
                      moveTarget(item.latitude, item.longitude, item.name);
                      setSearchQuery('');
                      setSearchResults([]);
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-accent-soft border-b border-line last:border-b-0 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-ink truncate">{item.name}</span>
                    <span className="text-[11px] font-mono text-ink-muted shrink-0">
                      {item.source === 'indexed_locality' ? `${item.record_count} rec.` : 'OSM'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="preset-select" className="block text-xs font-semibold text-ink-secondary mb-1">
              Quick city preset
            </label>
            <select
              id="preset-select"
              value={PRESET_CITIES.some((c) => c.name === selectedPreset) ? selectedPreset : 'custom'}
              onChange={handlePresetChange}
              className="w-full px-3 py-2 text-sm rounded-md border border-line-strong bg-surface text-ink"
            >
              {PRESET_CITIES.map((c) => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
              <option value="custom">Custom / Map Pin ({selectedPreset.slice(0, 26)})</option>
            </select>
          </div>
        </div>

        {savedLocations.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line text-xs">
            <span className="inline-flex items-center gap-1 text-ink-muted font-semibold">
              <Bookmark className="w-3.5 h-3.5" /> Saved:
            </span>
            {savedLocations.map((loc) => (
              <span key={loc.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-canvas border border-line">
                <button
                  type="button"
                  onClick={() => moveTarget(loc.latitude, loc.longitude, loc.label)}
                  className="font-medium text-ink hover:text-accent"
                >
                  {loc.label}
                </button>
                <button
                  type="button"
                  onClick={() => removeFavorite(loc.id)}
                  aria-label={`Remove ${loc.label}`}
                  className="text-ink-muted hover:text-risk-high ml-0.5"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </Card>

      {/* Form + Geodesic Radius Matrix + Map */}
      <form onSubmit={handlePredict} className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 space-y-5">
          <Card padding="p-5" className="space-y-4">
            <h2 className="text-sm font-bold text-ink">{t.predParamsTitle}</h2>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-secondary">{t.predLocationLabel}</span>
                <Button variant="secondary" size="sm" onClick={detectGps}>
                  <Crosshair className="w-3.5 h-3.5" />
                  {t.useGps}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pred-lat" className="block text-xs font-semibold text-ink-secondary mb-1">{t.predLatLabel}</label>
                  <input
                    id="pred-lat"
                    type="number"
                    step="0.000001"
                    value={latStr}
                    onChange={(e) => setLatStr(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line-strong bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="pred-lon" className="block text-xs font-semibold text-ink-secondary mb-1">{t.predLonLabel}</label>
                  <input
                    id="pred-lon"
                    type="number"
                    step="0.000001"
                    value={lonStr}
                    onChange={(e) => setLonStr(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line-strong bg-canvas text-ink"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="save-loc-label"
                  type="text"
                  maxLength={120}
                  value={customSaveLabel}
                  onChange={(e) => setCustomSaveLabel(e.target.value)}
                  placeholder={
                    resolved?.locality && resolved.locality !== 'Unknown'
                      ? `Label (default: ${resolved.locality})`
                      : 'Custom label (e.g., Home, Work)'
                  }
                  aria-label="Custom label for saved location"
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-line-strong bg-canvas text-ink placeholder:text-ink-muted"
                />
                <Button variant="secondary" size="sm" onClick={saveFavorite}>
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {t.saveLocation}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pred-date" className="block text-xs font-semibold text-ink-secondary mb-1">{t.predDateLabel}</label>
                <input
                  id="pred-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-md border border-line-strong bg-canvas text-ink"
                />
              </div>
              <div>
                <label htmlFor="pred-time" className="flex items-center justify-between text-xs font-semibold text-ink-secondary mb-1">
                  <span>{t.predTimeLabel}</span>
                  {isNight && <Badge tone="high">Night</Badge>}
                </label>
                <input
                  id="pred-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-md border border-line-strong bg-canvas text-ink"
                />
              </div>
            </div>

            {resolved && (
              <div className="p-3 rounded-md bg-canvas border border-line text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    {resolved.locality && `${resolved.locality}, `}{resolved.city}
                  </span>
                  <Badge tone={resolved.consistent ? 'low' : 'med'}>
                    {resolved.consistent ? 'Consistent' : 'Regional'}
                  </Badge>
                </div>
                <p className="text-ink-muted">
                  {resolved.district}, {resolved.state}, {resolved.country} · via {resolved.source}
                </p>
              </div>
            )}

            {error && <ErrorState message={error} />}

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              <Navigation className="w-4 h-4" />
              {loading ? t.computingRisk : t.computeRisk}
            </Button>
          </Card>

          {/* Signature Geodesic Radius Matrix */}
          <Card padding="p-0" className="overflow-hidden">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between">
              <h2 className="text-xs font-bold text-ink">{t.predRadiusMatrixTitle}</h2>
              {localSummary && (
                <Badge
                  tone={
                    localSummary.data_coverage === 'HIGH'
                      ? 'low'
                      : localSummary.data_coverage === 'MODERATE'
                      ? 'accent'
                      : localSummary.data_coverage === 'LOW'
                      ? 'med'
                      : 'high'
                  }
                >
                  {localSummary.data_coverage}
                </Badge>
              )}
            </div>
            <table className="w-full text-xs text-left">
              <thead className="bg-subtle text-ink-secondary font-semibold border-b border-line">
                <tr>
                  <th className="py-2 px-3">Radius</th>
                  <th className="py-2 px-3 text-right">Records</th>
                  <th className="py-2 px-3 text-right">Violent</th>
                  <th className="py-2 px-3 text-right">Density / km²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {['500m', '1km', '3km', '5km'].map((rKey) => (
                  <tr key={rKey} className="hover:bg-canvas">
                    <td className="py-2 px-3 font-semibold text-ink">{rKey}</td>
                    <td className="py-2 px-3 text-right text-ink">{formatNumber(localSummary?.counts_by_radius?.[rKey] ?? 0)}</td>
                    <td className="py-2 px-3 text-right text-ink-secondary">{formatNumber(localSummary?.violent_by_radius?.[rKey] ?? 0)}</td>
                    <td className="py-2 px-3 text-right text-ink-secondary">{localSummary?.density_per_km2?.[rKey]?.toFixed(1) ?? '0.0'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 py-2 bg-canvas border-t border-line text-[11px] text-ink-muted flex justify-between font-mono tabular-nums">
              <span>Nearest record</span>
              <span>
                {localSummary?.nearest_crime_distance_km != null
                  ? `${localSummary.nearest_crime_distance_km} km`
                  : '—'}
              </span>
            </div>
          </Card>
        </div>

        {/* Map & Safe Route Panel */}
        <div className="xl:col-span-7 space-y-5">
          <Card padding="p-3" className="space-y-2.5">
            <div className="flex items-center justify-between px-1 text-xs text-ink-secondary">
              <span>{t.predMapClickHint}</span>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#be3422]" />500m</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#175c76]" />1km</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#a9660e]" />3km</span>
              </div>
            </div>
            <div
              ref={mapWrapRef}
              className={`h-[420px] rounded-md overflow-hidden border border-line relative ${tile.filterClass || ''}`}
            >
              <MapContainer center={mapView.center} zoom={mapView.zoom} zoomControl={false} style={{ height: '100%', width: '100%' }}>
                <TileLayer key={basemap} url={tile.url} attribution={tile.attribution} />
                <MapViewSync center={mapView.center} zoom={mapView.zoom} />
                <MapControls
                  basemap={basemap}
                  onBasemapChange={setBasemap}
                  defaultCenter={[22.5937, 78.9629]}
                  defaultZoom={5}
                  onLocate={(pt) => moveTarget(pt.lat, pt.lng, 'Device GPS', pt.accuracy)}
                  showFullscreen={true}
                  containerRef={mapWrapRef}
                />
                <MapClickHandler onPick={(la, lo) => moveTarget(la, lo, 'Map Pin')} />

                <Marker position={[latNum, lonNum]} icon={pins.target}>
                  <Popup>
                    <div className="text-xs">
                      <p className="font-bold">Target Point</p>
                      <p className="font-mono">{formatCoord(latNum)}, {formatCoord(lonNum)}</p>
                    </div>
                  </Popup>
                </Marker>

                {gpsAccuracy > 0 && (
                  <Circle
                    center={[latNum, lonNum]}
                    radius={gpsAccuracy}
                    pathOptions={{ color: '#186954', fillColor: '#186954', fillOpacity: 0.12, weight: 1, dashArray: '4,4' }}
                  />
                )}
                <Circle center={[latNum, lonNum]} radius={500} pathOptions={{ color: '#be3422', fillColor: '#be3422', fillOpacity: 0.12, weight: 1.5 }} />
                <Circle center={[latNum, lonNum]} radius={1000} pathOptions={{ color: '#175c76', fillColor: '#175c76', fillOpacity: 0.08, weight: 1.5 }} />
                <Circle center={[latNum, lonNum]} radius={3000} pathOptions={{ color: '#a9660e', fillColor: '#a9660e', fillOpacity: 0.04, weight: 1 }} />

                {localSummary?.nearest_incidents?.map((inc, idx) => (
                  <Marker key={idx} position={[inc.latitude, inc.longitude]} icon={pins.incident}>
                    <Popup>
                      <div className="text-xs">
                        <p className="font-bold">{inc.description}</p>
                        <p>{inc.locality}{inc.is_synthetic ? ' (Synthetic Ext.)' : ''}</p>
                        <p className="font-mono">{inc.distance_km} km away</p>
                      </div>
                    </Popup>
                  </Marker>
                ))}

                {routeResult?.safest_route?.waypoints && (
                  <>
                    <Polyline
                      positions={routeResult.safest_route.waypoints}
                      pathOptions={{ color: '#186954', weight: 4, opacity: 0.9 }}
                    />
                    <Marker position={[parseFloat(destLat), parseFloat(destLon)]} icon={pins.dest}>
                      <Popup>Destination</Popup>
                    </Marker>
                  </>
                )}
                {routeResult?.alternative_routes?.map((alt, i) => (
                  <Polyline
                    key={i}
                    positions={alt.waypoints}
                    pathOptions={{ color: '#5b6f7a', weight: 2.5, opacity: 0.6, dashArray: '6,6' }}
                  />
                ))}
              </MapContainer>
            </div>
          </Card>

          {/* Safe Route Comparator */}
          <Card padding="p-4" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
                <RouteIcon className="w-3.5 h-3.5 text-accent" /> {t.predSafeRouteTitle}
              </h2>
              <div className="flex items-center gap-2">
                {routeResult && <Badge tone="neutral">{routeResult.provider.replace(/_/g, ' ')}</Badge>}
                <Link
                  to={`/safe-route?aLat=${encodeURIComponent(latStr)}&aLon=${encodeURIComponent(lonStr)}&bLat=${encodeURIComponent(destLat)}&bLon=${encodeURIComponent(destLon)}`}
                  className="text-[11px] font-semibold text-accent hover:underline whitespace-nowrap"
                >
                  Open full A/B map planner →
                </Link>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="number"
                step="0.0001"
                value={destLat}
                onChange={(e) => setDestLat(e.target.value)}
                aria-label="Destination latitude"
                placeholder="Dest. lat"
                className="px-2.5 py-1.5 text-xs font-mono rounded-md border border-line-strong bg-canvas text-ink"
              />
              <input
                type="number"
                step="0.0001"
                value={destLon}
                onChange={(e) => setDestLon(e.target.value)}
                aria-label="Destination longitude"
                placeholder="Dest. lon"
                className="px-2.5 py-1.5 text-xs font-mono rounded-md border border-line-strong bg-canvas text-ink"
              />
              <Button variant="secondary" size="sm" onClick={compareSafeRoutes} disabled={routeLoading}>
                {routeLoading ? 'Scoring...' : 'Compare Routes'}
              </Button>
            </div>
            {routeResult?.safest_route && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {[routeResult.safest_route, ...(routeResult.alternative_routes || [])].map((r, idx) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-md border ${
                      idx === 0 ? 'border-risk-low/40 bg-risk-low-soft/50' : 'border-line bg-canvas'
                    }`}
                  >
                    <p className="font-semibold text-ink truncate">{idx === 0 ? 'First option' : 'Alternative'}: {r.summary}</p>
                    <p className="font-mono tabular-nums text-ink-secondary mt-0.5">
                      Insufficient data for safety rating · {r.distance} {routeResult.note}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </form>

      {/* Prediction Result Output */}
      {result && (
        <Card padding="p-6" className="space-y-6">
          {result.ncrb_district_intelligence && (
            <div className="p-4 rounded-lg bg-accent-soft/60 border border-accent/30 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink">
                    Official NCRB District Forecast: {result.ncrb_district_intelligence.district}, {result.ncrb_district_intelligence.state}
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Real 2017–2022 NCRB records + {result.ncrb_district_intelligence.architecture_name || 'Hybrid Ensemble'} 2023 projection (Tier Acc{' '}
                    {((result.ncrb_district_intelligence.model_accuracy?.tier_accuracy ?? 0) * 100).toFixed(1)}% · R²{' '}
                    {result.ncrb_district_intelligence.model_accuracy?.volume_r2_log?.toFixed(3) ?? '—'}
                    {result.ncrb_district_intelligence.confidence_label
                      ? ` · Confidence: ${result.ncrb_district_intelligence.confidence_label}${result.ncrb_district_intelligence.prediction_entropy != null ? ` (H=${Number(result.ncrb_district_intelligence.prediction_entropy).toFixed(2)})` : ''}`
                      : ''}
                    )
                  </p>
                </div>
                <Badge tone={result.ncrb_district_intelligence.predicted_risk_tier === 'High' ? 'high' : result.ncrb_district_intelligence.predicted_risk_tier === 'Medium' ? 'med' : 'low'}>
                  NCRB {result.ncrb_district_intelligence.predicted_risk_tier} Risk
                </Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                <div className="p-2.5 rounded bg-surface border border-line">
                  <span className="text-[10px] font-sans text-ink-muted block">2022 Actual</span>
                  <strong className="text-sm text-ink">{formatNumber(result.ncrb_district_intelligence.actual_2022_total)}</strong>
                </div>
                <div className="p-2.5 rounded bg-surface border border-line">
                  <span className="text-[10px] font-sans text-ink-muted block">2023 ML Forecast</span>
                  <strong className="text-sm text-accent">{formatNumber(result.ncrb_district_intelligence.forecast_2023_total)}</strong>
                </div>
                <div className="p-2.5 rounded bg-surface border border-line">
                  <span className="text-[10px] font-sans text-ink-muted block">90% Interval</span>
                  <strong className="text-xs text-ink">{formatNumber(result.ncrb_district_intelligence.forecast_2023_low_90)}–{formatNumber(result.ncrb_district_intelligence.forecast_2023_high_90)}</strong>
                </div>
                <div className="p-2.5 rounded bg-surface border border-line">
                  <span className="text-[10px] font-sans text-ink-muted block">Top-25% Risk P</span>
                  <strong className="text-sm text-ink">{(result.ncrb_district_intelligence.high_risk_top25_prob * 100).toFixed(1)}%</strong>
                </div>
              </div>
            </div>
          )}

          {!isSufficient ? (
            <div className="flex items-start gap-3 p-4 rounded-md bg-risk-med-soft border border-risk-med/35">
              <AlertTriangle className="w-5 h-5 text-risk-med shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <h2 className="font-bold text-ink">Insufficient historical crime data for a reliable localized estimate.</h2>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Coordinates <span className="font-mono">({latStr}, {lonStr})</span> fall outside indexed municipal coverage (no historical records within 5 km). CrimeSafe AI refuses to extrapolate from unrelated jurisdictions. For emergencies anywhere in India, call <strong>112</strong>.
                </p>
              </div>
            </div>
          ) : pred ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
                <div>
                  <h2 className="text-xl font-bold text-ink">Assessment: {pred.risk_level}</h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    {pred.resolved_location?.locality}, {pred.resolved_location?.city} ({pred.resolved_location?.state}) · Confidence: <strong>{pred.confidence_label}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={pred.data_coverage === 'HIGH' ? 'low' : pred.data_coverage === 'LOW' ? 'med' : 'accent'}>
                    {pred.data_coverage} Coverage
                  </Badge>
                  <Badge tone={pred.risk_level === 'High Risk' ? 'high' : pred.risk_level === 'Medium Risk' ? 'med' : 'low'}>
                    {pred.risk_level}
                  </Badge>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => downloadJson(result, `crimesafe_prediction_${Date.now()}.json`)}
                  >
                    <Download className="w-3.5 h-3.5" /> JSON
                  </Button>
                </div>
              </div>

              <RiskMeter score={pred.probability} uncertainty={pred.uncertainty_interval} />

              {!pred.model_signal_above_chance && (
                <div className="p-3 rounded-md bg-accent-soft border border-accent/25 text-xs text-ink-secondary">
                  <strong className="text-ink">Uncertainty note:</strong> Source categories and timestamps are statistically uniform, so the calibrated ML violent-share term is weighted conservatively (15%) while BallTree local density drives 65% of the index. Interval shown above reflects ±{pred.uncertainty_interval?.half_width} pts uncertainty.
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Factor Attribution */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold text-ink">Explainable Factor Attribution</h3>
                  <div className="border border-line rounded-md overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-subtle text-ink-secondary border-b border-line">
                        <tr>
                          <th className="py-2 px-3 text-left">Factor</th>
                          <th className="py-2 px-3 text-left">Observed</th>
                          <th className="py-2 px-3 text-right">Wt.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {(pred.factors || []).map((f) => (
                          <tr key={f.name}>
                            <td className="py-2 px-3 font-medium text-ink">{f.name}</td>
                            <td className="py-2 px-3 font-mono tabular-nums text-ink-secondary">{f.value}</td>
                            <td className="py-2 px-3 text-right font-mono text-ink-muted">{f.weight}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Authentic Local Offense Mix */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold text-ink">Observed Local Offense Mix (5 km BallTree)</h3>
                  <div className="space-y-2">
                    {Object.entries(pred.crime_type_probabilities || {}).map(([label, share]) => {
                      const pct = Math.round(share * 100);
                      return (
                        <div key={label} className="flex items-center gap-3 text-xs">
                          <span className="w-40 truncate text-ink-secondary font-medium">{label}</span>
                          <div className="flex-1 h-2 rounded-full bg-subtle overflow-hidden">
                            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="w-10 text-right font-mono tabular-nums text-ink">{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-line">
                <ul className="text-xs text-ink-secondary space-y-1 list-disc list-inside">
                  {(pred.recommendations || []).map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
                {pred.risk_level === 'High Risk' && (
                  <Link
                    to="/emergency"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#be3422] hover:bg-[#9f291a] text-white text-xs font-bold whitespace-nowrap"
                  >
                    <PhoneCall className="w-3.5 h-3.5" /> Nearest Police Stations
                  </Link>
                )}
              </div>
            </>
          ) : null}
        </Card>
      )}

      {/* Persistent Lookup History */}
      <Card padding="p-5" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
            <History className="w-4 h-4 text-accent" /> Recent Risk Lookup History
          </h2>
          <a
            href={`${API_URL}/api/predictions/export`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </a>
        </div>
        {history.length === 0 ? (
          <EmptyState
            icon={History}
            title="No predictions logged yet"
            description="Every risk check you run is persisted anonymously under your browser client ID for comparison and CSV export."
          />
        ) : (
          <div className="overflow-x-auto border border-line rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-subtle text-ink-secondary border-b border-line">
                <tr>
                  <th className="py-2 px-3">Location</th>
                  <th className="py-2 px-3">Coordinates</th>
                  <th className="py-2 px-3 text-right">Score</th>
                  <th className="py-2 px-3">Classification</th>
                  <th className="py-2 px-3 text-right">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-canvas">
                    <td className="py-2 px-3 font-medium text-ink">
                      <button
                        type="button"
                        onClick={() => moveTarget(item.latitude, item.longitude, item.locality || item.city || 'History')}
                        className="hover:text-accent text-left"
                      >
                        {item.locality || item.city || 'Unindexed Zone'}
                      </button>
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums text-ink-muted">
                      {formatCoord(item.latitude)}, {formatCoord(item.longitude)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-ink">
                      {item.is_sufficient ? `${item.probability.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2 px-3">
                      <Badge tone={item.risk_level === 'High Risk' ? 'high' : item.risk_level === 'Medium Risk' ? 'med' : item.risk_level === 'Low Risk' ? 'low' : 'neutral'}>
                        {item.risk_level}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-ink-muted whitespace-nowrap">
                      {formatTimestamp(item.timestamp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
