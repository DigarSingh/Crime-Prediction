import React, { useMemo, useState } from 'react';
import { GeoJSON, MapContainer, TileLayer } from 'react-leaflet';
import indiaStatesGeo from '../data/india_states.json';
import { useTheme } from '../context/ThemeContext';
import { formatNumber } from '../utils/format';
import { getTileConfig } from './MapHelpers';

function normStateKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z]/g, '');
}

const METRICS = [
  { key: 'forecast_2023_total', label: '2023 Forecast' },
  { key: 'high_risk_share', label: 'High-Risk Share' },
  { key: 'yoy_change_pct', label: 'YoY % Change' },
];

export default function IndiaChoroplethMap({ states = [], selectedState = 'ALL', onSelectState }) {
  const { theme } = useTheme();
  const tile = getTileConfig(theme);
  const [metric, setMetric] = useState('forecast_2023_total');

  const stateLookup = useMemo(() => {
    const map = {};
    states.forEach((st) => {
      const share = st.districts > 0 ? (st.high_risk_districts / st.districts) * 100 : 0;
      map[normStateKey(st.state_name)] = { ...st, high_risk_share: share };
    });
    return map;
  }, [states]);

  const maxVal = useMemo(() => {
    if (metric === 'high_risk_share') return 100;
    if (metric === 'yoy_change_pct') return 25;
    return Math.max(1, ...states.map((s) => Number(s.forecast_2023_total || 0)));
  }, [states, metric]);

  const getColor = (row) => {
    if (!row) return theme === 'dark' ? '#1f2e38' : '#dde4e7';
    if (metric === 'yoy_change_pct') {
      const v = Number(row.yoy_change_pct || 0);
      if (v > 6) return '#be3422';
      if (v > 1) return '#d97736';
      if (v > -3) return '#175c76';
      return '#186954';
    }
    const val = Number(row[metric] || 0);
    const ratio = Math.min(1, Math.max(0, val / maxVal));
    if (ratio > 0.65) return '#be3422';
    if (ratio > 0.35) return '#c8731e';
    if (ratio > 0.12) return '#175c76';
    return '#186954';
  };

  const styleFeature = (feature) => {
    const nm = feature?.properties?.st_nm || '';
    const row = stateLookup[normStateKey(nm)];
    const isSelected =
      selectedState &&
      selectedState !== 'ALL' &&
      normStateKey(selectedState) === normStateKey(nm);
    return {
      fillColor: getColor(row),
      fillOpacity: isSelected ? 0.9 : 0.68,
      weight: isSelected ? 2.5 : 1,
      color: isSelected ? (theme === 'dark' ? '#ffffff' : '#11222b') : theme === 'dark' ? '#0c1318' : '#ffffff',
    };
  };

  const onEachFeature = (feature, layer) => {
    const nm = feature?.properties?.st_nm || '';
    const row = stateLookup[normStateKey(nm)];
    const tooltipHtml = row
      ? `<div style="font-family:Public Sans,sans-serif;font-size:12px;line-height:1.4">
           <strong>${row.state_name}</strong><br/>
           2023 Est: <b>${formatNumber(row.forecast_2023_total)}</b> (${row.yoy_change_pct >= 0 ? '+' : ''}${row.yoy_change_pct}%)<br/>
           High-Risk: ${row.high_risk_districts}/${row.districts} dist. (${row.high_risk_share.toFixed(0)}%)
         </div>`
      : `<strong>${nm}</strong>`;
    layer.bindTooltip(tooltipHtml, { sticky: true });
    layer.on({
      click: () => {
        if (row && onSelectState) {
          onSelectState(selectedState === row.state_name ? 'ALL' : row.state_name);
        }
      },
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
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

      <div className="h-[380px] rounded-md overflow-hidden border border-line">
        <MapContainer
          center={[22.6, 82.8]}
          zoom={4}
          minZoom={4}
          maxZoom={7}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%', background: theme === 'dark' ? '#0c1318' : '#e9eeec' }}
        >
          <TileLayer url={tile.url} attribution={tile.attribution} opacity={0.35} />
          <GeoJSON
            key={`${metric}-${selectedState}-${theme}-${states.length}`}
            data={indiaStatesGeo}
            style={styleFeature}
            onEachFeature={onEachFeature}
          />
        </MapContainer>
      </div>
      <p className="text-[11px] text-ink-muted">
        Offline-bundled 36-state/UT boundary layer (80 KB GeoJSON). Click any state to filter the district explorer below{selectedState !== 'ALL' ? ` — active: ${selectedState}` : ''}.
      </p>
    </div>
  );
}
