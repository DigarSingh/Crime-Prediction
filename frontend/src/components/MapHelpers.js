import React, { useEffect, useRef, useState } from 'react';
import { ScaleControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Crosshair, Layers, LocateFixed, Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export const BASEMAPS = [
  {
    id: 'street',
    labelKey: 'basemapStreet',
    fallback: 'Street',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    filterClass: '',
  },
  {
    id: 'light',
    labelKey: 'basemapLight',
    fallback: 'Light',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    filterClass: 'osm-light-filter',
  },
  {
    id: 'dark',
    labelKey: 'basemapDark',
    fallback: 'Dark',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    filterClass: 'osm-dark-filter',
  },
  {
    id: 'satellite',
    labelKey: 'basemapSatellite',
    fallback: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    filterClass: '',
  },
  {
    id: 'terrain',
    labelKey: 'basemapTerrain',
    fallback: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap &copy; OpenTopoMap',
    filterClass: '',
  },
];

export function createMarkerIcon(color, label = '', size = 28) {
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : '#175c76';
  const safeLabel = String(label || '').replace(/[<>&"']/g, '').slice(0, 2);
  return L.divIcon({
    className: 'crimesafe-svg-pin',
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:9999px;
      background:${safeColor};border:2.5px solid #ffffff;
      box-shadow:0 2px 6px rgba(17,34,43,0.35);
      display:flex;align-items:center;justify-content:center;
      color:#ffffff;font-family:'JetBrains Mono',monospace;
      font-size:${Math.max(9, Math.round(size * 0.36))}px;font-weight:700;
    ">${safeLabel}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

export function getTileConfig(theme = 'light', basemapId = 'street') {
  const found = BASEMAPS.find((b) => b.id === basemapId) || BASEMAPS[0];
  if (found.id === 'street' && theme === 'dark') {
    return { ...found, filterClass: 'osm-dark-filter', useDarkFilter: true };
  }
  return {
    ...found,
    filterClass: found.filterClass || '',
    useDarkFilter: found.filterClass === 'osm-dark-filter',
  };
}

export function MapViewSync({ center, zoom }) {
  const map = useMap();
  const lat = center?.[0];
  const lng = center?.[1];
  useEffect(() => {
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      map.flyTo([lat, lng], zoom ?? map.getZoom(), { duration: 0.7 });
    }
  }, [lat, lng, zoom, map]);
  return null;
}

/**
 * Reusable floating map toolbar (Zoom +/-, Locate Me, Reset View, Fullscreen, Layers Switcher, Scale Bar).
 * Must be rendered inside <MapContainer zoomControl={false}>.
 */
export function MapControls({
  basemap = 'street',
  onBasemapChange,
  defaultCenter = [22.5937, 78.9629],
  defaultZoom = 5,
  onLocate,
  overlays = null,
  showFullscreen = true,
  containerRef = null,
}) {
  const map = useMap();
  const { t } = useLanguage();
  const [layersOpen, setLayersOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return undefined;
    L.DomEvent.disableClickPropagation(el);
    L.DomEvent.disableScrollPropagation(el);
    return undefined;
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleLocate = () => {
    if (!navigator.geolocation) {
      setLocError('GPS unavailable');
      setTimeout(() => setLocError(''), 3000);
      return;
    }
    setLocating(true);
    setLocError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        map.flyTo([pt.lat, pt.lng], Math.max(map.getZoom(), 12), { duration: 0.8 });
        if (onLocate) onLocate(pt);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocError('Location denied');
        setTimeout(() => setLocError(''), 3000);
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
    );
  };

  const handleReset = () => {
    map.flyTo(defaultCenter, defaultZoom, { duration: 0.6 });
  };

  const handleFullscreen = () => {
    const target = containerRef?.current || map.getContainer();
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      target.requestFullscreen?.().catch(() => {});
    }
  };

  const btnClass =
    'w-8 h-8 flex items-center justify-center bg-surface text-ink hover:bg-subtle border-b border-line last:border-b-0 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] disabled:opacity-50';

  return (
    <>
      <ScaleControl position="bottomleft" metric={true} imperial={false} />
      <div
        ref={wrapperRef}
        className="leaflet-top leaflet-left pointer-events-auto !m-2.5 flex flex-col gap-2 z-[450]"
      >
        <div className="rounded-md overflow-hidden border border-line-strong shadow-raised flex flex-col">
          <button
            type="button"
            onClick={() => map.zoomIn()}
            aria-label={t.mapZoomIn || 'Zoom in'}
            title={t.mapZoomIn || 'Zoom in'}
            className={btnClass}
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => map.zoomOut()}
            aria-label={t.mapZoomOut || 'Zoom out'}
            title={t.mapZoomOut || 'Zoom out'}
            className={btnClass}
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-md overflow-hidden border border-line-strong shadow-raised flex flex-col">
          <button
            type="button"
            onClick={handleLocate}
            disabled={locating}
            aria-label={t.mapLocateMe || 'Locate me'}
            title={t.mapLocateMe || 'Locate me'}
            className={btnClass}
          >
            <LocateFixed className={`w-4 h-4 ${locating ? 'animate-pulse text-accent' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label={t.mapResetView || 'Reset view'}
            title={t.mapResetView || 'Reset view'}
            className={btnClass}
          >
            <Crosshair className="w-4 h-4" />
          </button>
          {showFullscreen && (
            <button
              type="button"
              onClick={handleFullscreen}
              aria-label={isFullscreen ? t.mapExitFullscreen || 'Exit fullscreen' : t.mapFullscreen || 'Fullscreen'}
              title={isFullscreen ? t.mapExitFullscreen || 'Exit fullscreen' : t.mapFullscreen || 'Fullscreen'}
              className={btnClass}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>

        {locError && (
          <div className="px-2 py-1 rounded bg-surface border border-risk-high/40 shadow-raised text-[11px] font-semibold text-risk-high whitespace-nowrap">
            {locError}
          </div>
        )}
      </div>

      {/* Floating Layers & Basemap Switcher (Top Right) */}
      {(onBasemapChange || overlays) && (
        <LayersPopover
          basemap={basemap}
          onBasemapChange={onBasemapChange}
          overlays={overlays}
          open={layersOpen}
          setOpen={setLayersOpen}
          t={t}
        />
      )}
    </>
  );
}

function LayersPopover({ basemap, onBasemapChange, overlays, open, setOpen, t }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    L.DomEvent.disableClickPropagation(el);
    L.DomEvent.disableScrollPropagation(el);
    return undefined;
  }, []);

  return (
    <div ref={ref} className="leaflet-top leaflet-right pointer-events-auto !m-2.5 flex flex-col items-end gap-1.5 z-[450]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t.mapLayers || 'Map layers'}
        title={t.mapLayers || 'Map layers'}
        className={`h-8 px-2.5 rounded-md border shadow-raised inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
          open
            ? 'bg-[#175c76] text-white border-[#175c76]'
            : 'bg-surface text-ink border-line-strong hover:bg-subtle'
        }`}
      >
        <Layers className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{t.mapLayers || 'Layers'}</span>
      </button>

      {open && (
        <div className="w-52 p-3 rounded-md bg-surface border border-line-strong shadow-raised text-xs space-y-3">
          {onBasemapChange && (
            <div className="space-y-1.5">
              <p className="font-bold text-ink">{t.mapBasemap || 'Basemap'}</p>
              <div className="grid grid-cols-2 gap-1">
                {BASEMAPS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onBasemapChange(b.id)}
                    className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors ${
                      basemap === b.id
                        ? 'bg-[#175c76] text-white border-[#175c76]'
                        : 'bg-canvas text-ink-secondary border-line hover:bg-subtle'
                    }`}
                  >
                    {t[b.labelKey] || b.fallback}
                  </button>
                ))}
              </div>
            </div>
          )}

          {overlays && (
            <div className="space-y-1.5 pt-2 border-t border-line">
              <p className="font-bold text-ink">{t.mapOverlays || 'Overlays'}</p>
              <div className="space-y-1.5">{overlays}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
