import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GeoJSON, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { ArrowLeft } from 'lucide-react';
import indiaStatesGeo from '../data/india_states.json';
import { useTheme } from '../context/ThemeContext';
import { formatNumber } from '../utils/format';
import { createMarkerIcon, getTileConfig, MapControls } from './MapHelpers';

function normKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/\b(district|city|urban|rural)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function stateSlug(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const DISTRICT_ALIASES = {
  bangalore: 'bengaluruurban',
  bangaloreurban: 'bengaluruurban',
  bangalorerural: 'bengalururural',
  mysore: 'mysuru',
  mangalore: 'dakshinakannada',
  shimoga: 'shivamogga',
  belgaum: 'belagavi',
  bellary: 'ballari',
  gulbarga: 'kalaburagi',
  bijapur: 'vijayapura',
  tumkur: 'tumakuru',
  gurgaon: 'gurugram',
  allahabad: 'prayagraj',
  faizabad: 'ayodhya',
  baroda: 'vadodara',
  trivandrum: 'thiruvananthapuram',
  cochin: 'ernakulam',
  calcutta: 'kolkata',
  madras: 'chennai',
  bombay: 'mumbai',
  poona: 'pune',
  benares: 'varanasi',
  sahibzadaajitsinghnagar: 'sasnagar',
  mohali: 'sasnagar',
};

function FitBoundsHelper({ geoData, isDrilled }) {
  const map = useMap();
  useEffect(() => {
    if (!isDrilled) {
      map.setView([22.6, 82.8], 4, { animate: true });
      return;
    }
    if (!geoData?.features?.length) return;
    try {
      const layer = L.geoJSON(geoData);
      const bounds = layer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [24, 24], maxZoom: 8, animate: true });
      }
    } catch {
      // ignore invalid bounds
    }
  }, [geoData, isDrilled, map]);
  return null;
}

const METRICS = [
  { key: 'forecast_2023_total', label: '2023 Forecast' },
  { key: 'risk_share_or_tier', label: 'Risk Tier / Share' },
  { key: 'yoy_change_pct', label: 'YoY % Change' },
];

export default function IndiaChoroplethMap({
  states = [],
  districts = [],
  selectedState = 'ALL',
  onSelectState,
  onSelectDistrict,
}) {
  const { theme } = useTheme();
  const [basemap, setBasemap] = useState('street');
  const [userPos, setUserPos] = useState(null);
  const mapWrapRef = useRef(null);
  const tile = getTileConfig(theme, basemap);
  const userIcon = useMemo(() => createMarkerIcon('#175c76', 'U', 24), []);
  const [metric, setMetric] = useState('forecast_2023_total');
  const [districtGeo, setDistrictGeo] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const cacheRef = useRef({});

  const isDrilled = Boolean(selectedState && selectedState !== 'ALL');

  // Lazy-fetch state district polygons ONLY when drilling into a state
  useEffect(() => {
    if (!isDrilled) {
      setDistrictGeo(null);
      return;
    }
    const slug = stateSlug(selectedState);
    if (cacheRef.current[slug]) {
      setDistrictGeo(cacheRef.current[slug]);
      return;
    }
    let cancelled = false;
    setGeoLoading(true);
    fetch(`${import.meta.env.BASE_URL}geo/${slug}.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) {
          if (data) cacheRef.current[slug] = data;
          setDistrictGeo(data);
        }
      })
      .catch(() => {
        if (!cancelled) setDistrictGeo(null);
      })
      .finally(() => {
        if (!cancelled) setGeoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDrilled, selectedState]);

  const stateLookup = useMemo(() => {
    const map = {};
    states.forEach((st) => {
      const share = st.districts > 0 ? (st.high_risk_districts / st.districts) * 100 : 0;
      map[normKey(st.state_name)] = { ...st, high_risk_share: share };
    });
    return map;
  }, [states]);

  const districtLookup = useMemo(() => {
    const map = {};
    districts.forEach((d) => {
      if (isDrilled && normKey(d.state_name) !== normKey(selectedState)) return;
      map[normKey(d.district_name)] = d;
    });
    return map;
  }, [districts, isDrilled, selectedState]);

  const findDistrictRow = (geoName) => {
    const k = normKey(geoName);
    if (districtLookup[k]) return districtLookup[k];
    const aliased = DISTRICT_ALIASES[k];
    if (aliased && districtLookup[aliased]) return districtLookup[aliased];
    const keys = Object.keys(districtLookup);
    const partial = keys.find((dk) => dk.length >= 4 && k.length >= 4 && (dk.includes(k) || k.includes(dk)));
    return partial ? districtLookup[partial] : null;
  };

  const maxStateVal = useMemo(() => {
    if (metric === 'risk_share_or_tier') return 100;
    return Math.max(1, ...states.map((s) => Number(s.forecast_2023_total || 0)));
  }, [states, metric]);

  const maxDistVal = useMemo(() => {
    const rows = Object.values(districtLookup);
    return Math.max(1, ...rows.map((d) => Number(d.forecast_2023_total || 0)));
  }, [districtLookup]);

  const colorForValue = (val, maxV) => {
    const ratio = Math.min(1, Math.max(0, val / Math.max(1, maxV)));
    if (ratio > 0.65) return '#be3422';
    if (ratio > 0.35) return '#c8731e';
    if (ratio > 0.12) return '#175c76';
    return '#186954';
  };

  const colorForYoY = (v) => {
    if (v > 6) return '#be3422';
    if (v > 1) return '#d97736';
    if (v > -3) return '#175c76';
    return '#186954';
  };

  const styleStateFeature = (feature) => {
    const row = stateLookup[normKey(feature?.properties?.st_nm)];
    let fill = theme === 'dark' ? '#1f2e38' : '#dde4e7';
    if (row) {
      if (metric === 'yoy_change_pct') fill = colorForYoY(Number(row.yoy_change_pct || 0));
      else if (metric === 'risk_share_or_tier') fill = colorForValue(Number(row.high_risk_share || 0), 100);
      else fill = colorForValue(Number(row.forecast_2023_total || 0), maxStateVal);
    }
    return {
      fillColor: fill,
      fillOpacity: 0.72,
      weight: 1,
      color: theme === 'dark' ? '#0c1318' : '#ffffff',
    };
  };

  const styleDistrictFeature = (feature) => {
    const row = findDistrictRow(feature?.properties?.district);
    let fill = theme === 'dark' ? '#1f2e38' : '#dde4e7';
    if (row) {
      if (metric === 'risk_share_or_tier') {
        fill =
          row.predicted_risk_tier === 'High'
            ? '#be3422'
            : row.predicted_risk_tier === 'Medium'
            ? '#c8731e'
            : '#186954';
      } else if (metric === 'yoy_change_pct') {
        fill = colorForYoY(Number(row.yoy_change_pct || 0));
      } else {
        fill = colorForValue(Number(row.forecast_2023_total || 0), maxDistVal);
      }
    }
    return {
      fillColor: fill,
      fillOpacity: row ? 0.78 : 0.35,
      weight: 1.2,
      color: theme === 'dark' ? '#0c1318' : '#ffffff',
    };
  };

  const onEachState = (feature, layer) => {
    const nm = feature?.properties?.st_nm || '';
    const row = stateLookup[normKey(nm)];
    const html = row
      ? `<div style="font-family:Public Sans,sans-serif;font-size:12px;line-height:1.4">
           <strong>${row.state_name}</strong> <span style="opacity:.7">(click to drill down)</span><br/>
           2023 Est: <b>${formatNumber(row.forecast_2023_total)}</b> (${row.yoy_change_pct >= 0 ? '+' : ''}${row.yoy_change_pct}%)<br/>
           High-Risk: ${row.high_risk_districts}/${row.districts} dist. (${row.high_risk_share.toFixed(0)}%)
         </div>`
      : `<strong>${nm}</strong>`;
    layer.bindTooltip(html, { sticky: true });
    layer.on({
      click: () => {
        if (row && onSelectState) onSelectState(row.state_name);
      },
    });
  };

  const onEachDistrict = (feature, layer) => {
    const nm = feature?.properties?.district || '';
    const row = findDistrictRow(nm);
    const html = row
      ? `<div style="font-family:Public Sans,sans-serif;font-size:12px;line-height:1.4">
           <strong>${row.district_name}</strong> <span style="opacity:.7">(${row.predicted_risk_tier} Risk)</span><br/>
           2022 Actual: ${formatNumber(row.actual_2022_total)} → 2023 Est: <b>${formatNumber(row.forecast_2023_total)}</b><br/>
           90% PI: ${formatNumber(row.forecast_2023_low_90)}–${formatNumber(row.forecast_2023_high_90)} · Conf: ${row.confidence_label || '—'}
         </div>`
      : `<strong>${nm}</strong><br/><span style="font-size:11px;opacity:.7">No matching 2023 NCRB unit</span>`;
    layer.bindTooltip(html, { sticky: true });
    layer.on({
      click: () => {
        if (row && onSelectDistrict) onSelectDistrict(row);
      },
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isDrilled && (
            <button
              type="button"
              onClick={() => onSelectState && onSelectState('ALL')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-subtle mr-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All India
            </button>
          )}
          {METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMetric(m.key)}
              className={`px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors ${
                metric === m.key
                  ? 'bg-[#175c76] text-white border-[#175c76]'
                  : 'bg-canvas text-ink-secondary border-line-strong hover:bg-subtle'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#186954]" />Low</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#175c76]" />Moderate</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#c8731e]" />Elevated</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#be3422]" />High</span>
        </div>
      </div>

      <div
        ref={mapWrapRef}
        className={`h-[420px] rounded-md overflow-hidden border border-line relative ${tile.filterClass || ''}`}
      >
        {geoLoading && (
          <div className="absolute inset-0 z-[500] bg-surface/60 backdrop-blur-[1px] flex items-center justify-center text-xs font-semibold text-ink">
            Loading {selectedState} district polygons…
          </div>
        )}
        <MapContainer
          center={[22.6, 82.8]}
          zoom={4}
          minZoom={4}
          maxZoom={11}
          zoomControl={false}
          scrollWheelZoom={true}
          style={{ height: '100%', width: '100%', background: theme === 'dark' ? '#0c1318' : '#e9eeec' }}
        >
          <TileLayer key={basemap} url={tile.url} attribution={tile.attribution} opacity={basemap === 'street' ? 0.35 : 0.7} />
          <MapControls
            basemap={basemap}
            onBasemapChange={setBasemap}
            defaultCenter={[22.6, 82.8]}
            defaultZoom={4}
            onLocate={(pt) => setUserPos([pt.lat, pt.lng])}
            showFullscreen={true}
            containerRef={mapWrapRef}
          />
          {userPos && (
            <Marker position={userPos} icon={userIcon}>
              <Popup>Your location</Popup>
            </Marker>
          )}
          <FitBoundsHelper geoData={districtGeo} isDrilled={isDrilled} />
          {!isDrilled ? (
            <GeoJSON
              key={`states-${metric}-${theme}-${states.length}`}
              data={indiaStatesGeo}
              style={styleStateFeature}
              onEachFeature={onEachState}
            />
          ) : districtGeo ? (
            <GeoJSON
              key={`dists-${selectedState}-${metric}-${theme}-${Object.keys(districtLookup).length}`}
              data={districtGeo}
              style={styleDistrictFeature}
              onEachFeature={onEachDistrict}
            />
          ) : null}
        </MapContainer>
      </div>
      <p className="text-[11px] text-ink-muted">
        {isDrilled
          ? `Drilled into ${selectedState} (${districtGeo?.features?.length || 0} district polygons, lazy-loaded offline). Click any district polygon to open its Dossier & What-If simulator.`
          : 'Offline-bundled 36-state/UT boundary layer (80 KB). Click any state to drill down into its individual district polygons.'}
      </p>
    </div>
  );
}
