import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Journey from './Journey';
import VoicePreview from './VoicePreview';
import RouteInsights from './RouteInsights';
import OfflineRoute from './OfflineRoute';
import { distance, project } from '../lib/navigation';
import { SavedDestinations } from './AccountPlaces';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  Crosshair,
  ExternalLink,
  Link2,
  MapPin,
  Navigation,
  PhoneCall,
  Printer,
  Route as RouteIcon,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, extractErrorMessage } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { fetchNeonReports, isNeonFunctionEnabled } from '../lib/neon';
import { formatCoord, formatNumber, formatTimestamp } from '../utils/format';
import { createMarkerIcon, getTileConfig, MapControls } from './MapHelpers';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCell } from './ui';

const CORRIDOR_PRESETS = [
  {
    label: 'Clock Tower → ISBT (Dehradun)',
    a: { lat: 30.3242, lng: 78.0419, label: 'Clock Tower, Dehradun' },
    b: { lat: 30.2896, lng: 77.9985, label: 'ISBT Dehradun' },
  },
  {
    label: 'Connaught Place → Hauz Khas (Delhi)',
    a: { lat: 28.6315, lng: 77.2167, label: 'Connaught Place, Delhi' },
    b: { lat: 28.5494, lng: 77.2001, label: 'Hauz Khas, Delhi' },
  },
  {
    label: 'Bandra West → CST (Mumbai)',
    a: { lat: 19.0596, lng: 72.8295, label: 'Bandra West, Mumbai' },
    b: { lat: 18.9398, lng: 72.8355, label: 'Chhatrapati Shivaji Terminus, Mumbai' },
  },
  {
    label: 'Koramangala → MG Road (Bangalore)',
    a: { lat: 12.9352, lng: 77.6245, label: 'Koramangala, Bangalore' },
    b: { lat: 12.9756, lng: 77.6066, label: 'MG Road, Bangalore' },
  },
];

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function minDistanceToWaypointsKm(lat, lng, waypoints) {
  if (!Array.isArray(waypoints) || waypoints.length === 0) return Infinity;
  return project([lat, lng], waypoints).offset / 1000;
}

function parseFiniteCoord(raw, min, max) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function getTimeBand(timeStr) {
  const hour = Number.parseInt(String(timeStr || '12:00').split(':')[0], 10);
  if (!Number.isFinite(hour)) return { label: 'Daylight', tone: 'low', caution: false };
  if (hour >= 21 || hour < 5) {
    return {
      label: 'Late-hour caution (21:00–05:00)',
      tone: 'med',
      caution: true,
    };
  }
  if (hour >= 18) {
    return { label: 'Evening transit (18:00–21:00)', tone: 'neutral', caution: false };
  }
  return { label: 'Daylight window (05:00–18:00)', tone: 'low', caution: false };
}

function MapClickPicker({ pickMode, onPick }) {
  useMapEvents({
    click(e) {
      if (pickMode) onPick(pickMode, e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function FitRouteBounds({ routeWaypoints, pointA, pointB, fitNonce }) {
  const map = useMap();
  useEffect(() => {
    const pts = [];
    if (Array.isArray(routeWaypoints) && routeWaypoints.length > 0) {
      pts.push(...routeWaypoints);
    }
    if (pointA) pts.push([pointA.lat, pointA.lng]);
    if (pointB) pts.push([pointB.lat, pointB.lng]);
    if (pts.length >= 2) {
      const bounds = L.latLngBounds(pts);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [46, 46], maxZoom: 14, animate: false });
      }
    } else if (pts.length === 1) {
      map.flyTo(pts[0], 13, { duration: 0.6 });
    }
  }, [fitNonce, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function PlaceSearchInput({ id, label, point, pickActive, onTogglePick, onSelect, onUseGps, markerColor, markerLetter }) {
  const [query, setQuery] = useState(point?.label || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const debounced = useDebouncedValue(query, 280);

  useEffect(() => {
    setQuery(point?.label || '');
  }, [point?.label]);

  useEffect(() => {
    if (!open || debounced.trim().length < 2) {
      setResults([]);
      return undefined;
    }
    let cancelled = false;
    api
      .get(`/api/search-location?q=${encodeURIComponent(debounced.trim())}&limit=5`)
      .then((res) => {
        if (!cancelled) setResults(res.data?.results || []);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  return (
    <div className="space-y-1.5 relative">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
          <span
            className="w-4 h-4 rounded-full text-[10px] font-mono font-bold text-white inline-flex items-center justify-center shrink-0"
            style={{ backgroundColor: markerColor }}
            aria-hidden="true"
          >
            {markerLetter}
          </span>
          {label}
        </label>
        <div className="flex items-center gap-1">
          {onUseGps && (
            <button
              type="button"
              onClick={onUseGps}
              className="inline-flex items-center gap-1 min-h-9 lg:min-h-0 px-2 lg:px-1.5 py-0.5 rounded text-[11px] font-semibold border border-line bg-canvas text-ink-muted hover:text-ink transition-colors"
            >
              <Crosshair className="w-3 h-3" /> GPS
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePick}
            className={`inline-flex items-center gap-1 min-h-9 lg:min-h-0 px-2 lg:px-1.5 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
              pickActive
                ? 'bg-[#175c76] text-white border-[#175c76]'
                : 'bg-canvas text-ink-muted border-line hover:text-ink'
            }`}
          >
            <MapPin className="w-3 h-3" /> {pickActive ? 'Click map…' : 'Pick on map'}
          </button>
        </div>
      </div>
      <input
        id={id}
        type="text"
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder="Search locality, landmark, or city..."
        className="w-full px-3 py-2 text-xs rounded-md border border-line-strong bg-canvas text-ink placeholder:text-ink-muted"
      />
      {point && (
        <p className="text-[11px] font-mono tabular-nums text-ink-muted">
          {formatCoord(point.lat, 5)}, {formatCoord(point.lng, 5)}
        </p>
      )}
      {open && results.length > 0 && (
        <div className="absolute left-0 right-0 top-[62px] z-[480] bg-surface border border-line-strong rounded-md shadow-raised max-h-48 overflow-y-auto">
          {results.map((item, idx) => (
            <button
              key={`${item.name}-${idx}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect({
                  lat: Number(item.latitude),
                  lng: Number(item.longitude),
                  label: item.name,
                });
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-xs hover:bg-subtle border-b border-line/50 last:border-b-0"
            >
              <p className="font-semibold text-ink truncate">{item.name}</p>
              <p className="text-[10px] text-ink-muted truncate">{item.display_name || item.city || ''}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SafeCorridorPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme } = useTheme();
  const { t } = useLanguage();
  const { notify } = useToast();
  const [basemap, setBasemap] = useState('street');
  const mapWrapRef = useRef(null);
  const tile = getTileConfig(theme, basemap);

  const initialA = useMemo(() => {
    const la = parseFiniteCoord(searchParams.get('aLat'), -90, 90);
    const ln = parseFiniteCoord(searchParams.get('aLon'), -180, 180);
    if (la != null && ln != null) {
      return { lat: la, lng: ln, label: searchParams.get('aLabel') || `${la.toFixed(4)}, ${ln.toFixed(4)}` };
    }
    return { ...CORRIDOR_PRESETS[0].a };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const destination = useLocation().state?.destination;
  const initialB = useMemo(() => {
    if (destination) return destination;
    const la = parseFiniteCoord(searchParams.get('bLat'), -90, 90);
    const ln = parseFiniteCoord(searchParams.get('bLon'), -180, 180);
    if (la != null && ln != null) {
      return { lat: la, lng: ln, label: searchParams.get('bLabel') || `${la.toFixed(4)}, ${ln.toFixed(4)}` };
    }
    return { ...CORRIDOR_PRESETS[0].b };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [pointA, setPointA] = useState(initialA);
  const [pointB, setPointB] = useState(initialB);
  const [pickMode, setPickMode] = useState(null); // 'A' | 'B' | null
  const [travelTime, setTravelTime] = useState(() => new Date().toTimeString().slice(0, 5));

  const [navigating, setNavigating] = useState(false);
  const requestId = useRef(0);
  const [routeResult, setRouteResult] = useState(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fitNonce, setFitNonce] = useState(0);

  const [endpointSummaries, setEndpointSummaries] = useState({ a: null, mid: null, b: null });
  const [hotspots, setHotspots] = useState([]);
  const [stations, setStations] = useState([]);
  const [reports, setReports] = useState([]);

  const [showHotspots, setShowHotspots] = useState(false);
  const [showStations, setShowStations] = useState(true);
  const [showReports, setShowReports] = useState(true);

  const timeBand = useMemo(() => getTimeBand(travelTime), [travelTime]);

  const icons = useMemo(
    () => ({
      a: createMarkerIcon('#175c76', 'A', 30),
      b: createMarkerIcon('#186954', 'B', 30),
      mid: createMarkerIcon('#4b5d69', 'M', 22),
      station: createMarkerIcon('#11222b', 'P', 24),
      reportHigh: createMarkerIcon('#be3422', 'R', 22),
      reportMed: createMarkerIcon('#b87414', 'R', 22),
      reportLow: createMarkerIcon('#186954', 'R', 22),
    }),
    []
  );

  useEffect(() => {
    Promise.all([
      api.get('/hotspots').catch(() => ({ data: { hotspots: [] } })),
      api.get('/api/police-stations?limit=60').catch(() => ({ data: { stations: [] } })),
      isNeonFunctionEnabled
        ? fetchNeonReports(40, { includeCoords: true }).catch(() => ({ reports: [] }))
        : api.get('/api/user-reports').catch(() => ({ data: { reports: [] } })),
    ]).then(([hsRes, stRes, rpRes]) => {
      setHotspots(hsRes.data?.hotspots || []);
      setStations(stRes.data?.stations || []);
      const rpList = rpRes?.reports || rpRes?.data?.reports || [];
      setReports(rpList.filter((r) => r.status === 'VERIFIED' && Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude))));
    });
  }, []);

  const allCorridors = useMemo(() => {
    if (!routeResult?.safest_route) return [];
    return [routeResult.safest_route, ...(routeResult.alternative_routes || [])];
  }, [routeResult]);

  const selectedRoute = allCorridors[selectedIdx] || allCorridors[0] || null;

  const midpoint = useMemo(() => {
    const pts = selectedRoute?.waypoints;
    if (Array.isArray(pts) && pts.length > 0) {
      const m = pts[Math.floor(pts.length / 2)];
      return { lat: m[0], lng: m[1] };
    }
    if (pointA && pointB) {
      return { lat: (pointA.lat + pointB.lat) / 2, lng: (pointA.lng + pointB.lng) / 2 };
    }
    return null;
  }, [selectedRoute, pointA, pointB]);

  const fetchEndpointProfiles = useCallback(async (a, mid, b) => {
    const id = requestId.current;
    try {
      const [ra, rm, rb] = await Promise.all([
        api.post('/api/local-crime-summary', { latitude: a.lat, longitude: a.lng }).catch(() => null),
        mid
          ? api.post('/api/local-crime-summary', { latitude: mid.lat, longitude: mid.lng }).catch(() => null)
          : Promise.resolve(null),
        api.post('/api/local-crime-summary', { latitude: b.lat, longitude: b.lng }).catch(() => null),
      ]);
      if (id !== requestId.current) return;
      setEndpointSummaries({
        a: ra?.data?.success ? ra.data : null,
        mid: rm?.data?.success ? rm.data : null,
        b: rb?.data?.success ? rb.data : null,
      });
    } catch {
      setEndpointSummaries({ a: null, mid: null, b: null });
    }
  }, []);

  const computeRoutes = useCallback(
    async (a, b, { updateUrl = true } = {}) => {
      if (!a || !b) return;
      const id = ++requestId.current;
      setRouteResult(null);
      setEndpointSummaries({});
      setLoading(true);
      setError(null);
      try {
        const res = await api.post('/api/safe-route', {
          origin_lat: a.lat,
          origin_lon: a.lng,
          dest_lat: b.lat,
          dest_lon: b.lng,
        });
        if (id !== requestId.current) return;
        const rData = res.data?.route || null;
        setRouteResult(rData);
        setSelectedIdx(0);
        setFitNonce((n) => n + 1);
        const wps = rData?.safest_route?.waypoints;
        const mid =
          Array.isArray(wps) && wps.length > 0
            ? { lat: wps[Math.floor(wps.length / 2)][0], lng: wps[Math.floor(wps.length / 2)][1] }
            : { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
        fetchEndpointProfiles(a, mid, b);
        // Only the explicit copy action should put coordinates in a shareable URL.
        if (updateUrl) setSearchParams({}, { replace: true });
      } catch (err) {
        if (id === requestId.current) setError(extractErrorMessage(err, 'Unable to compute routes.'));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [fetchEndpointProfiles, setSearchParams]
  );

  // Auto-compute on initial load
  useEffect(() => {
    if (pointA && pointB) {
      computeRoutes(pointA, pointB, { updateUrl: false });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reverseLabel = useCallback(async (lat, lng, setter) => {
    try {
      const res = await api.post('/api/reverse-geocode', { latitude: lat, longitude: lng });
      const loc = res.data?.location;
      const name = loc?.formatted_address || loc?.locality || loc?.city;
      if (name) {
        setter((prev) => (prev && Math.abs(prev.lat - lat) < 1e-4 && Math.abs(prev.lng - lng) < 1e-4 ? { ...prev, label: name } : prev));
      }
    } catch {
      // keep coordinate label
    }
  }, []);

  const handleMapPick = useCallback(
    (which, lat, lng) => {
      const next = { lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
      if (which === 'A') {
        setPointA(next);
        reverseLabel(lat, lng, setPointA);
        if (pointB) {
          setPickMode('B');
          notify('Point A placed. Click again to update Point B or click Compare.', 'info');
        } else {
          setPickMode('B');
        }
      } else {
        setPointB(next);
        reverseLabel(lat, lng, setPointB);
        setPickMode(null);
        if (pointA) {
          computeRoutes(pointA, next);
        }
      }
    },
    [pointA, pointB, reverseLabel, computeRoutes, notify]
  );

  const handleMarkerDragEnd = useCallback(
    (which, e) => {
      const { lat, lng } = e.target.getLatLng();
      const next = { lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
      if (which === 'A') {
        setPointA(next);
        reverseLabel(lat, lng, setPointA);
        if (pointB) computeRoutes(next, pointB);
      } else {
        setPointB(next);
        reverseLabel(lat, lng, setPointB);
        if (pointA) computeRoutes(pointA, next);
      }
    },
    [pointA, pointB, reverseLabel, computeRoutes]
  );

  const handleUseGpsForA = () => {
    if (!navigator.geolocation) {
      notify('Geolocation is not supported by this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'Current GPS Location',
        };
        setPointA(next);
        reverseLabel(next.lat, next.lng, setPointA);
        if (pointB) computeRoutes(next, pointB);
      },
      () => notify('GPS permission denied or unavailable.', 'error'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSwap = () => {
    if (!pointA || !pointB) return;
    setPointA(pointB);
    setPointB(pointA);
    computeRoutes(pointB, pointA);
  };

  const handleClear = () => {
    requestId.current++;
    setLoading(false);
    setPointA(null);
    setPointB(null);
    setRouteResult(null);
    setEndpointSummaries({ a: null, mid: null, b: null });
    setPickMode('A');
    setSearchParams({}, { replace: true });
  };

  const handleCopyShareLink = async () => {
    if (!pointA || !pointB) return;
    const url = `${import.meta.env.VITE_SHARE_ORIGIN || window.location.origin}/safe-route?aLat=${pointA.lat.toFixed(5)}&aLon=${pointA.lng.toFixed(5)}&bLat=${pointB.lat.toFixed(5)}&bLon=${pointB.lng.toFixed(5)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify('Shareable route link copied.', 'success');
    } catch {
      notify(url, 'info');
    }
  };

  const corridorStations = useMemo(() => {
    const wps = selectedRoute?.waypoints;
    if (!Array.isArray(wps) || wps.length === 0) return [];
    return stations
      .map((s) => ({ ...s, routeDistKm: minDistanceToWaypointsKm(s.latitude, s.longitude, wps) }))
      .filter((s) => s.routeDistKm <= 3.5)
      .sort((x, y) => x.routeDistKm - y.routeDistKm);
  }, [selectedRoute, stations]);

  const corridorReports = useMemo(() => {
    const wps = selectedRoute?.waypoints;
    if (!Array.isArray(wps) || wps.length === 0) return [];
    return reports
      .map((r) => ({ ...r, routeDistKm: minDistanceToWaypointsKm(Number(r.latitude), Number(r.longitude), wps) }))
      .filter((r) => r.routeDistKm <= 2.5)
      .sort((x, y) => x.routeDistKm - y.routeDistKm);
  }, [selectedRoute, reports]);

  const straightLineKm = useMemo(() => {
    if (!pointA || !pointB) return null;
    return haversineKm(pointA.lat, pointA.lng, pointB.lat, pointB.lng);
  }, [pointA, pointB]);

  const gmapsUrl =
    pointA && pointB
      ? `https://www.google.com/maps/dir/?api=1&origin=${pointA.lat},${pointA.lng}&destination=${pointB.lat},${pointB.lng}`
      : null;

  if (navigating && selectedRoute) {
    return <Journey initial={selectedRoute} destination={pointB} onExit={() => setNavigating(false)} />;
  }
  const canNavigate = Boolean(selectedRoute?.steps?.length && selectedRoute?.waypoints?.length > 1 &&
    distance(selectedRoute.waypoints.at(-1), [pointB.lat, pointB.lng]) <= 150);

  return (
    <div className="route-planner space-y-4 lg:space-y-6">
      <PageHeader
        title={t.safeRouteTitle}
        description={t.safeRouteDesc}
        actions={
          <div className="route-tools flex gap-2 flex-wrap">
            <Button variant="secondary" size="sm" onClick={handleSwap} disabled={!pointA || !pointB}>
              <ArrowLeftRight className="w-3.5 h-3.5" /> {t.swapPoints}
            </Button>
            <Button variant="secondary" size="sm" onClick={handleCopyShareLink} disabled={!pointA || !pointB}>
              <Link2 className="w-3.5 h-3.5" /> {t.copyLink}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" /> {t.printPdf}
            </Button>
            <Button variant="secondary" size="sm" onClick={handleClear}>
              <Trash2 className="w-3.5 h-3.5" /> {t.clear}
            </Button>
          </div>
        }
      />

      {/* Route Planner Inputs + Interactive Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 flex flex-col gap-4">
          <Card padding="p-4 lg:p-5" className="space-y-3 lg:space-y-4">
            <PlaceSearchInput
              id="sr-point-a"
              label={t.pointALabel}
              point={pointA}
              pickActive={pickMode === 'A'}
              onTogglePick={() => setPickMode((prev) => (prev === 'A' ? null : 'A'))}
              onSelect={(pt) => {
                setPointA(pt);
                if (pointB) computeRoutes(pt, pointB);
              }}
              onUseGps={handleUseGpsForA}
              markerColor="#175c76"
              markerLetter="A"
            />

            <PlaceSearchInput
              id="sr-point-b"
              label={t.pointBLabel}
              point={pointB}
              pickActive={pickMode === 'B'}
              onTogglePick={() => setPickMode((prev) => (prev === 'B' ? null : 'B'))}
              onSelect={(pt) => {
                setPointB(pt);
                if (pointA) computeRoutes(pointA, pt);
              }}
              markerColor="#186954"
              markerLetter="B"
            />
            <SavedDestinations point={pointB} onSelect={pt => {
              setPickMode(null);
              setPointB(pt);
              if (pointA) computeRoutes(pointA, pt);
            }} />

            <div className="pt-2 border-t border-line space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="sr-time" className="text-xs font-semibold text-ink-secondary inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-accent" /> {t.departureTime}
                </label>
                <Badge tone={timeBand.tone}>{timeBand.caution ? 'Late-hour caution' : timeBand.label.split(' ')[0]}</Badge>
              </div>
              <input
                id="sr-time"
                type="time"
                value={travelTime}
                onChange={(e) => setTravelTime(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono rounded-md border border-line-strong bg-canvas text-ink"
              />
              <p className="text-[11px] text-ink-muted">{timeBand.label}</p>
            </div>

            <Button
              className="w-full"
              onClick={() => computeRoutes(pointA, pointB)}
              disabled={loading || !pointA || !pointB}
            >
              <Navigation className="w-4 h-4" />
              {loading ? t.scoringCorridors : t.compareSafeRoutes}
            </Button>

            <VoicePreview />
            {selectedRoute && (
              <div className="space-y-2 border-t border-line pt-3 text-xs text-ink-secondary">
                <h2 className="font-bold text-ink text-sm">Journey Guardian</h2>
                {canNavigate ? <>
                  <p>CrimeSafe uses GPS for directions while a journey is active, including when the screen is locked on Android. Nearby alerts send your location to CrimeSafe every 30 seconds. Rerouting sends it to the routing provider. Contact sharing is optional. Tap End journey to stop tracking.</p>
                  <Button className="w-full" onClick={() => { setNavigating(true); window.scrollTo({ top: 0, behavior: 'instant' }); }}>Start navigation</Button>
                </> : <p>Driving directions unavailable. Choose a destination near a mapped road. Geometric estimates cannot guide a journey.</p>}
              </div>
            )}
            <div className="pt-2 border-t border-line space-y-2">
              <p className="text-[11px] font-semibold text-ink-secondary">{t.quickCorridors}</p>
              <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                {CORRIDOR_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPointA({ ...preset.a });
                      setPointB({ ...preset.b });
                      setPickMode(null);
                      computeRoutes(preset.a, preset.b);
                    }}
                    className="min-h-10 lg:min-h-0 text-left px-2.5 py-1.5 text-[11px] rounded-md border border-line bg-canvas hover:bg-subtle text-ink-secondary hover:text-ink transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {gmapsUrl && (
              <a
                href={gmapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1.5 w-full py-2 text-xs font-semibold rounded-md border border-line-strong bg-canvas hover:bg-subtle text-ink transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open in Google Maps
              </a>
            )}
          </Card>

          <OfflineRoute route={canNavigate ? selectedRoute : null} stations={corridorStations} />
        </div>
        <Card padding="p-0" className="lg:col-span-8 overflow-hidden relative">
          <div className="px-4 py-2.5 border-b border-line flex flex-wrap items-center justify-between gap-2 text-xs bg-surface">
            <span className="text-ink-secondary font-medium">
              {pickMode
                ? `Click anywhere on the map to place Point ${pickMode}`
                : 'Drag marker A or B to update the route, or click any corridor polyline to inspect it.'}
            </span>
            <div className="flex items-center gap-2">
              {routeResult?.provider && (
                <Badge tone="neutral">{routeResult.provider.replace(/_/g, ' ')}</Badge>
              )}
              {pickMode && (
                <button
                  type="button"
                  onClick={() => setPickMode(null)}
                  className="text-[11px] font-semibold text-accent hover:underline"
                >
                  Cancel pick
                </button>
              )}
            </div>
          </div>

          <div
            ref={mapWrapRef}
            className={`h-[480px] sm:h-[520px] w-full ${tile.filterClass} ${pickMode ? 'cursor-crosshair' : ''}`}
          >
            <MapContainer
              center={pointA ? [pointA.lat, pointA.lng] : [22.5937, 78.9629]}
              zoom={12}
              scrollWheelZoom={true}
              zoomControl={false}
              className="h-full w-full"
            >
              <TileLayer url={tile.url} attribution={tile.attribution} />
              <MapClickPicker pickMode={pickMode} onPick={handleMapPick} />
              <FitRouteBounds
                routeWaypoints={selectedRoute?.waypoints}
                pointA={pointA}
                pointB={pointB}
                fitNonce={fitNonce}
              />
              <MapControls
                basemap={basemap}
                onBasemapChange={setBasemap}
                defaultCenter={[22.5937, 78.9629]}
                defaultZoom={5}
                containerRef={mapWrapRef}
                overlays={
                  <div className="space-y-1.5 text-[11px]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={showHotspots} onChange={(e) => setShowHotspots(e.target.checked)} />
                      <span>City markers ({hotspots.length})</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={showStations} onChange={(e) => setShowStations(e.target.checked)} />
                      <span>Corridor Stations ({corridorStations.length})</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={showReports} onChange={(e) => setShowReports(e.target.checked)} />
                      <span>Corridor Reports ({corridorReports.length})</span>
                    </label>
                  </div>
                }
              />

              {/* Hotspot Zones */}
              {showHotspots &&
                hotspots.map((hs, i) => (
                  <Circle
                    key={`hs-${i}`}
                    center={[hs.lat, hs.lng]}
                    radius={Math.max(1200, (hs.intensity || 0.4) * 4000)}
                    pathOptions={{
                      color: hs.intensity >= 0.7 ? '#be3422' : hs.intensity >= 0.45 ? '#b87414' : '#186954',
                      fillOpacity: 0.12,
                      weight: 1,
                    }}
                  >
                    <Popup>
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold">{hs.city || 'Hotspot'}</p>
                        <p>Intensity: {Math.round((hs.intensity || 0) * 100)}%</p>
                        {hs.count != null && <p>Records: {formatNumber(hs.count)}</p>}
                      </div>
                    </Popup>
                  </Circle>
                ))}

              {/* Route Polylines */}
              {allCorridors.map((r, idx) => {
                if (!Array.isArray(r.waypoints) || r.waypoints.length < 2) return null;
                const isSelected = idx === selectedIdx;
                const isFirst = idx === 0;
                return (
                  <Polyline
                    key={`corridor-${idx}-${r.summary}`}
                    positions={r.waypoints}
                    eventHandlers={{ click: () => setSelectedIdx(idx) }}
                    pathOptions={{
                      color: isSelected ? '#186954' : isFirst ? '#2f8a71' : '#5b6f7a',
                      weight: isSelected ? 6 : 3.5,
                      opacity: isSelected ? 0.95 : 0.65,
                      dashArray: isSelected ? undefined : '7,7',
                    }}
                  >
                    <Popup>
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold">{isFirst ? 'First option: ' : 'Alternative: '}{r.summary}</p>
                        <p>Insufficient data for a safety rating</p>
                        <p>{r.distance} · {r.duration}</p>
                        <p>City centres ≤5 km: {r.hotspots_near_route ?? 0}</p>
                      </div>
                    </Popup>
                  </Polyline>
                );
              })}

              {/* Midpoint */}
              {midpoint && selectedRoute && (
                <Marker position={[midpoint.lat, midpoint.lng]} icon={icons.mid}>
                  <Popup>
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold">Corridor Midpoint</p>
                      <p className="font-mono">{formatCoord(midpoint.lat, 4)}, {formatCoord(midpoint.lng, 4)}</p>
                    </div>
                  </Popup>
                </Marker>
              )}

              {/* Corridor Police Stations */}
              {showStations &&
                corridorStations.map((st) => (
                  <Marker key={`st-${st.id || st.name}`} position={[st.latitude, st.longitude]} icon={icons.station}>
                    <Popup>
                      <div className="text-xs space-y-1">
                        <p className="font-bold">{st.name}</p>
                        <p>{st.routeDistKm.toFixed(2)} km from corridor</p>
                        {st.phone && (
                          <a href={`tel:${st.phone}`} className="text-accent font-mono font-semibold hover:underline">
                            {st.phone}
                          </a>
                        )}
                      </div>
                    </Popup>
                  </Marker>
                ))}

              {/* Corridor Reports */}
              {showReports &&
                corridorReports.map((rp) => {
                  const icon =
                    rp.severity === 'CRITICAL' || rp.severity === 'HIGH'
                      ? icons.reportHigh
                      : rp.severity === 'MEDIUM'
                      ? icons.reportMed
                      : icons.reportLow;
                  return (
                    <Marker key={`rp-${rp.id}`} position={[Number(rp.latitude), Number(rp.longitude)]} icon={icon}>
                      <Popup>
                        <div className="text-xs space-y-0.5">
                          <p className="font-bold">{rp.incident_type} · {rp.severity}</p>
                          <p>{rp.locality || rp.city || 'Reported location'}</p>
                          <p>{rp.routeDistKm.toFixed(2)} km from corridor · {rp.status}</p>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}

              {/* Point A & Point B Draggable Pins */}
              {pointA && (
                <Marker
                  position={[pointA.lat, pointA.lng]}
                  icon={icons.a}
                  draggable={true}
                  eventHandlers={{ dragend: (e) => handleMarkerDragEnd('A', e) }}
                >
                  <Popup>
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold">Point A — Origin</p>
                      <p>{pointA.label}</p>
                      <p className="font-mono">{formatCoord(pointA.lat, 5)}, {formatCoord(pointA.lng, 5)}</p>
                    </div>
                  </Popup>
                </Marker>
              )}
              {pointB && (
                <Marker
                  position={[pointB.lat, pointB.lng]}
                  icon={icons.b}
                  draggable={true}
                  eventHandlers={{ dragend: (e) => handleMarkerDragEnd('B', e) }}
                >
                  <Popup>
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold">Point B — Destination</p>
                      <p>{pointB.label}</p>
                      <p className="font-mono">{formatCoord(pointB.lat, 5)}, {formatCoord(pointB.lng, 5)}</p>
                    </div>
                  </Popup>
                </Marker>
              )}
            </MapContainer>
          </div>
        </Card>
      </div>

      {error && <ErrorState message={error} onRetry={() => computeRoutes(pointA, pointB)} />}

      {loading && !selectedRoute && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      )}

      {selectedRoute && (
        <>
          {routeResult?.note && (
            <div className="p-3 rounded-md bg-accent-soft/60 border border-accent/30 text-xs text-ink-secondary">
              {routeResult.note}
            </div>
          )}

          <p className="text-sm text-ink-secondary">Insufficient Data for street-level safety ratings. City markers and simulated incident coordinates cannot establish which road is safer. Routes follow provider order.</p>
          <RouteInsights key={pointB.lat + ',' + pointB.lng} destination={pointB} travelTime={travelTime} />
          {/* Selected Corridor Full KPI Strip */}
          <section aria-label="Selected corridor metrics" className="border border-line rounded-lg overflow-hidden shadow-plane bg-line grid grid-cols-2 lg:grid-cols-5 gap-px">
            <StatCell
              label="Road safety"
              value="Unrated"
              detail="Insufficient Data"
            />
            <StatCell
              label="Route Distance"
              value={selectedRoute.distance}
              detail={straightLineKm != null ? `${straightLineKm.toFixed(1)} km straight-line` : '—'}
            />
            <StatCell
              label="Est. Duration"
              value={selectedRoute.duration}
              detail={routeResult?.provider?.replace(/_/g, ' ') || 'deterministic'}
            />
            <StatCell
              label="City centres (≤5 km)"
              value={formatNumber(selectedRoute.hotspots_near_route ?? 0)}
              tone={(selectedRoute.hotspots_near_route ?? 0) > 2 ? 'high' : (selectedRoute.hotspots_near_route ?? 0) > 0 ? 'med' : 'low'}
              detail="Within 5 km of path"
            />
            <StatCell
              label="Precincts / Reports"
              value={`${corridorStations.length} / ${corridorReports.length}`}
              tone="accent"
              detail="≤3.5 km stations · ≤2.5 km reports"
            />
          </section>

          {/* Corridor Comparison Table */}
          <Card padding="p-5" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                <RouteIcon className="w-4 h-4 text-accent" /> Corridor Options Compared ({allCorridors.length})
              </h2>
              <span className="text-[11px] text-ink-muted">Click any row to inspect &amp; highlight on map</span>
            </div>
            <div className="overflow-x-auto border border-line rounded-md">
              <table className="w-full text-xs text-left">
                <thead className="bg-subtle text-ink-secondary border-b border-line">
                  <tr>
                    <th className="py-2 px-3">Corridor</th>
                    <th className="py-2 px-3 text-right">Distance</th>
                    <th className="py-2 px-3 text-right">Duration</th>
                    <th className="py-2 px-3 text-right">City centres ≤5 km</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {allCorridors.map((r, idx) => {
                    const active = idx === selectedIdx;
                    return (
                      <tr
                        key={`${r.summary}-${idx}`}
                        onClick={() => setSelectedIdx(idx)}
                        className={`cursor-pointer transition-colors ${active ? 'bg-accent-soft/50' : 'hover:bg-subtle/60'}`}
                      >
                        <td className="py-2.5 px-3 font-semibold text-ink">
                          <button className="underline" aria-pressed={active} onClick={() => setSelectedIdx(idx)}>{r.summary}</button>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.distance}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.duration}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.hotspots_near_route ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Point A vs Midpoint vs Point B Spatial Density */}
          {(endpointSummaries.a || endpointSummaries.mid || endpointSummaries.b) && (
            <Card padding="p-5" className="space-y-3">
              <h2 className="text-sm font-bold text-ink">Origin (A) · Midpoint · Destination (B) · Simulated spatial data</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { title: 'Point A — Origin', sub: pointA?.label, data: endpointSummaries.a, color: '#175c76' },
                  { title: 'Corridor Midpoint', sub: midpoint ? `${formatCoord(midpoint.lat, 4)}, ${formatCoord(midpoint.lng, 4)}` : '', data: endpointSummaries.mid, color: '#4b5d69' },
                  { title: 'Point B — Destination', sub: pointB?.label, data: endpointSummaries.b, color: '#186954' },
                ].map((col) => {
                  const counts = col.data?.counts_by_radius || {};
                  const viol = col.data?.violent_by_radius || {};
                  const dens = col.data?.density_per_km2 || {};
                  const coverage = col.data?.data_coverage || '—';
                  const coverageTone =
                    coverage === 'HIGH' ? 'high' : coverage === 'MODERATE' ? 'med' : coverage === 'LOW' ? 'low' : 'neutral';
                  return (
                    <div key={col.title} className="p-3.5 rounded-md border border-line bg-canvas space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-ink inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: col.color }} aria-hidden="true" />
                            {col.title}
                          </p>
                          <p className="text-[11px] text-ink-muted truncate mt-0.5">{col.sub || '—'}</p>
                        </div>
                        <Badge tone={coverageTone}>{coverage}</Badge>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-line font-mono tabular-nums text-center">
                        {['500m', '1km', '3km', '5km'].map((rk) => (
                          <div key={rk} className="p-1.5 rounded bg-surface border border-line/70">
                            <p className="text-[10px] text-ink-muted font-sans">{rk}</p>
                            <p className="font-semibold text-ink">{formatNumber(counts[rk] ?? 0)}</p>
                            <p className="text-[9px] text-ink-muted">{viol[rk] ?? 0}v</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] font-mono tabular-nums text-ink-muted">
                        1 km density: {dens['1km'] != null ? `${dens['1km']}/km²` : '—'} · nearest: {col.data?.nearest_crime_distance_km != null ? `${col.data.nearest_crime_distance_km} km` : '—'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Hotspots, Police Stations & Community Reports along Corridor */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card padding="p-5" className="space-y-3">
              <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-risk-med" /> City centres near route (≤5 km)
              </h2>
              {(selectedRoute.nearby_hotspots || []).length === 0 ? (
                <EmptyState title="No city markers within 5 km of sampled points" description="This provides no information about street safety." />
              ) : (
                <ul className="divide-y divide-line text-xs">
                  {selectedRoute.nearby_hotspots.map((hs, i) => (
                    <li key={`${hs.city}-${i}`} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">{hs.city}</p>
                        <p className="text-[11px] text-ink-muted font-mono">{hs.distance_km} km from corridor</p>
                      </div>
                      <Badge tone={hs.intensity >= 0.7 ? 'high' : hs.intensity >= 0.45 ? 'med' : 'low'}>
                        Relative city volume {Math.round((hs.intensity || 0) * 100)}%
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding="p-5" className="space-y-3">
              <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-risk-low" /> Police Stations (≤3.5 km)
              </h2>
              {corridorStations.length === 0 ? (
                <EmptyState title="No indexed stations within 3.5 km" description="Call 112 directly for immediate emergency police dispatch anywhere in India." />
              ) : (
                <ul className="divide-y divide-line text-xs max-h-64 overflow-y-auto">
                  {corridorStations.slice(0, 8).map((st) => (
                    <li key={st.id || st.name} className="py-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink truncate">{st.name}</p>
                        <p className="text-[11px] text-ink-muted font-mono">{st.routeDistKm.toFixed(2)} km off route</p>
                      </div>
                      {st.phone && (
                        <a
                          href={`tel:${st.phone}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line bg-canvas hover:bg-subtle font-mono text-[11px] text-accent shrink-0"
                        >
                          <PhoneCall className="w-3 h-3" /> {st.phone}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding="p-5" className="space-y-3">
              <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                <MapPin className="w-4 h-4 text-accent" /> Verified reports (≤2.5 km)
              </h2>
              {corridorReports.length === 0 ? (
                <EmptyState title="No reports near this corridor" description="No matching entries in the loaded report feed. Coverage may be incomplete." />
              ) : (
                <ul className="divide-y divide-line text-xs max-h-64 overflow-y-auto">
                  {corridorReports.slice(0, 8).map((rp) => (
                    <li key={rp.id} className="py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-ink truncate">{rp.incident_type}</p>
                        <Badge tone={rp.severity === 'CRITICAL' || rp.severity === 'HIGH' ? 'high' : rp.severity === 'MEDIUM' ? 'med' : 'low'}>
                          {rp.severity}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-ink-muted">
                        {rp.locality || rp.city || 'Reported location'} · {rp.routeDistKm.toFixed(2)} km · {rp.status} · {formatTimestamp(rp.created_at || rp.timestamp)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
