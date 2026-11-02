import React, { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle } from 'react-leaflet';
import axios from 'axios';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

// Create a robust inline SVG Leaflet icon to guarantee zero broken image requests
const createSvgIcon = (color, label = '') => {
  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="
        display: flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        background: ${color};
        color: white;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        border: 2px solid white;
        box-shadow: 0 2px 4px rgba(0,0,0,0.3);
      ">
        <span style="
          transform: rotate(45deg);
          font-size: 11px;
          font-weight: bold;
        ">${label || '•'}</span>
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28]
  });
};

const userLocationIcon = createSvgIcon('#2563eb', '👤');
const highRiskIcon = createSvgIcon('#dc2626', '!');
const mediumRiskIcon = createSvgIcon('#d97706', '!');
const lowRiskIcon = createSvgIcon('#16a34a', '✓');

const CITY_PRESETS = [
  { name: 'All India', lat: 22.5937, lng: 78.9629, zoom: 5 },
  { name: 'Delhi NCR', lat: 28.6139, lng: 77.2090, zoom: 11 },
  { name: 'Mumbai', lat: 19.0760, lng: 72.8777, zoom: 11 },
  { name: 'Bangalore', lat: 12.9716, lng: 77.5946, zoom: 11 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707, zoom: 11 },
  { name: 'Kolkata', lat: 22.5726, lng: 88.3639, zoom: 11 },
  { name: 'Hyderabad', lat: 17.3850, lng: 78.4867, zoom: 11 },
  { name: 'Pune', lat: 18.5204, lng: 73.8567, zoom: 11 },
  { name: 'Dehradun', lat: 30.3165, lng: 78.0322, zoom: 12 }
];

const CrimeHeatmap = ({ fullPage = false }) => {
  const [hotspots, setHotspots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [center, setCenter] = useState([22.5937, 78.9629]);
  const [zoom, setZoom] = useState(5);
  const [userLocation, setUserLocation] = useState(null);
  const [selectedCity, setSelectedCity] = useState('All India');
  const [selectedHotspot, setSelectedHotspot] = useState(null);
  const [mapInstance, setMapInstance] = useState(null);

  useEffect(() => {
    fetchHotspots();
    getUserPosition();
  }, []);

  const getUserPosition = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          });
        },
        () => {
          // Fallback silently if denied
        }
      );
    }
  };

  const fetchHotspots = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API_URL}/hotspots`);
      if (res.data && res.data.hotspots) {
        setHotspots(res.data.hotspots);
      }
    } catch (err) {
      console.error('Error fetching hotspots:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCityChange = (e) => {
    const cityName = e.target.value;
    setSelectedCity(cityName);
    const target = CITY_PRESETS.find(c => c.name === cityName);
    if (target && mapInstance) {
      mapInstance.flyTo([target.lat, target.lng], target.zoom, { duration: 1.5 });
      setCenter([target.lat, target.lng]);
      setZoom(target.zoom);
    }
  };

  const handleCenterUser = () => {
    if (userLocation && mapInstance) {
      mapInstance.flyTo([userLocation.lat, userLocation.lng], 12, { duration: 1.5 });
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-80 bg-slate-50 rounded-lg border border-slate-200">
        <div className="spinner mb-3"></div>
        <p className="text-xs font-semibold text-slate-500">Loading spatial hotspot clusters...</p>
      </div>
    );
  }

  const containerHeightClass = fullPage ? 'h-[640px]' : 'h-80 sm:h-96';

  return (
    <div className={`space-y-4 ${fullPage ? 'animate-fadeIn pb-12' : ''}`}>
      {fullPage && (
        <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 shadow-sm border border-slate-800">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-900/60 border border-blue-700/50 text-blue-300 text-xs font-semibold mb-3">
            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse"></span>
            Surveillance & Hotspot Clustering
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            National Crime Density & Risk Hotspots Map
          </h1>
          <p className="mt-1 text-slate-300 text-sm max-w-2xl">
            Interactive visualization of verified crime concentrations, active geofenced perimeters, and incident clusters across major metropolitan jurisdictions.
          </p>
        </div>
      )}

      {/* Map Control Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-lg border border-slate-200 shadow-sm text-xs">
        <div className="flex items-center gap-2">
          <label className="font-semibold text-slate-700 whitespace-nowrap">Focus Region:</label>
          <select
            value={selectedCity}
            onChange={handleCityChange}
            className="px-3 py-1.5 border border-slate-300 rounded-md bg-white text-xs font-medium focus:ring-1 focus:ring-blue-600 focus:outline-none"
          >
            {CITY_PRESETS.map(c => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-red-600 inline-block"></span>
            <span className="text-slate-600">High Risk (&gt;60%)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-amber-500 inline-block"></span>
            <span className="text-slate-600">Medium Risk (40-60%)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block"></span>
            <span className="text-slate-600">Low Risk (&lt;40%)</span>
          </div>
          {userLocation && (
            <button
              onClick={handleCenterUser}
              className="px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold rounded border border-blue-200 ml-auto transition-colors"
            >
              🎯 My Location
            </button>
          )}
        </div>
      </div>

      {/* Map Box */}
      <div className={`${containerHeightClass} w-full rounded-xl overflow-hidden border border-slate-300 shadow-inner relative`}>
        <MapContainer
          center={center}
          zoom={zoom}
          style={{ height: '100%', width: '100%' }}
          scrollWheelZoom={true}
          ref={setMapInstance}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* User Location Marker */}
          {userLocation && (
            <Marker position={[userLocation.lat, userLocation.lng]} icon={userLocationIcon}>
              <Popup>
                <div className="text-xs p-1">
                  <p className="font-bold text-blue-700">📍 Your Current Position</p>
                  <p className="text-slate-600">Lat: {userLocation.lat.toFixed(4)}, Lng: {userLocation.lng.toFixed(4)}</p>
                </div>
              </Popup>
            </Marker>
          )}

          {/* Hotspots Circles & Markers */}
          {hotspots.map((h, idx) => {
            const intensity = h.intensity || 0.5;
            const isHigh = intensity >= 0.65;
            const isMedium = intensity >= 0.45 && intensity < 0.65;
            const color = isHigh ? '#dc2626' : isMedium ? '#f59e0b' : '#10b981';
            const markerIcon = isHigh ? highRiskIcon : isMedium ? mediumRiskIcon : lowRiskIcon;

            return (
              <React.Fragment key={`hotspot-${idx}`}>
                <Circle
                  center={[h.lat, h.lng]}
                  radius={intensity * 12000} // 5 to 12 km radius
                  pathOptions={{
                    fillColor: color,
                    fillOpacity: 0.25,
                    color: color,
                    weight: 2
                  }}
                />
                <Marker
                  position={[h.lat, h.lng]}
                  icon={markerIcon}
                  eventHandlers={{
                    click: () => setSelectedHotspot(h)
                  }}
                >
                  <Popup>
                    <div className="text-xs p-1.5 space-y-1">
                      <p className="font-bold text-slate-900">{h.city} Hotspot Cluster</p>
                      <p className="text-slate-600">
                        Risk Intensity: <strong>{Math.round(intensity * 100)}%</strong>
                      </p>
                      <p className="text-slate-500">
                        Historical Crimes: {h.crime_count || '1,000+'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Coordinates: {h.lat.toFixed(4)}, {h.lng.toFixed(4)}
                      </p>
                    </div>
                  </Popup>
                </Marker>
              </React.Fragment>
            );
          })}
        </MapContainer>
      </div>

      {/* Selected Hotspot Detail Card */}
      {selectedHotspot && (
        <div className="card-gov p-4 bg-slate-50 border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-fadeIn">
          <div>
            <span className="font-semibold text-slate-500 uppercase">Selected Cluster:</span>{' '}
            <strong className="text-slate-900 text-sm">{selectedHotspot.city} Hotspot Zone</strong>
            <p className="text-slate-600 mt-0.5">
              Coordinates: ({selectedHotspot.lat.toFixed(4)}, {selectedHotspot.lng.toFixed(4)}) • Risk Score: {Math.round((selectedHotspot.intensity || 0.5) * 100)}/100
            </p>
          </div>
          <button
            onClick={() => setSelectedHotspot(null)}
            className="text-xs text-slate-500 hover:text-slate-700 underline self-start sm:self-auto"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};

export default CrimeHeatmap;
