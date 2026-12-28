import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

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

export function getTileConfig() {
  // Key-free OpenStreetMap tiles; dark theme styling is applied via CSS filter on .leaflet-tile-pane
  return {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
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
