import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMapEvents } from 'react-leaflet';
import axios from 'axios';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

// Custom SVG Leaflet Pin Icons
const createDivIcon = (color, symbol) => {
  return L.divIcon({
    className: 'custom-prediction-marker',
    html: `
      <div style="
        display: flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        background: ${color};
        color: white;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        border: 2px solid white;
        box-shadow: 0 3px 6px rgba(0,0,0,0.35);
      ">
        <span style="
          transform: rotate(45deg);
          font-size: 13px;
          font-weight: bold;
        ">${symbol}</span>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32]
  });
};

const userTargetIcon = createDivIcon('#2563eb', '📍');
const crimeIncidentIcon = createDivIcon('#dc2626', '•');

const POPULAR_CITIES = [
  { name: 'Delhi (Connaught Place)', lat: 28.6315, lng: 77.2167 },
  { name: 'Mumbai (Bandra West)', lat: 19.0596, lng: 72.8295 },
  { name: 'Bangalore (Koramangala)', lat: 12.9352, lng: 77.6245 },
  { name: 'Dehradun (Clock Tower)', lat: 30.3216, lng: 78.0386 },
  { name: 'Hyderabad (Charminar)', lat: 17.3616, lng: 78.4747 },
  { name: 'Kolkata (Park Street)', lat: 22.5516, lng: 88.3524 },
  { name: 'Chennai (T. Nagar)', lat: 13.0418, lng: 80.2341 },
  { name: 'Pune (Shivajinagar)', lat: 18.5314, lng: 73.8446 },
  { name: 'Ahmedabad (Navrangpura)', lat: 23.0365, lng: 72.5611 },
  { name: 'Jaipur (Pink City)', lat: 26.9239, lng: 75.8267 },
  { name: 'Lucknow (Hazratganj)', lat: 26.8500, lng: 80.9400 }
];

// Interactive map click component
const MapClickHandler = ({ onSelectLocation }) => {
  useMapEvents({
    click(e) {
      onSelectLocation(e.latlng.lat, e.latlng.lng);
    }
  });
  return null;
};

const PredictionForm = () => {
  const [formData, setFormData] = useState({
    city: 'Delhi (Connaught Place)',
    latitude: '28.6315',
    longitude: '77.2167',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().slice(0, 5)
  });

  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [geoStatus, setGeoStatus] = useState(null);
  const [resolvedLocation, setResolvedLocation] = useState(null);
  const [localSummary, setLocalSummary] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const mapRef = useRef(null);

  // Auto-reverse geocode upon initial load or coordinate changes
  useEffect(() => {
    const lat = parseFloat(formData.latitude);
    const lng = parseFloat(formData.longitude);
    if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      performReverseGeocode(lat, lng);
      fetchLocalSummary(lat, lng);
    }
  }, [formData.latitude, formData.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

  const performReverseGeocode = async (lat, lng) => {
    try {
      const res = await axios.post(`${API_URL}/api/reverse-geocode`, { latitude: lat, longitude: lng });
      if (res.data && res.data.success) {
        setResolvedLocation(res.data);
      }
    } catch (err) {
      console.warn('Reverse geocode warning:', err);
    }
  };

  const fetchLocalSummary = async (lat, lng) => {
    try {
      const res = await axios.post(`${API_URL}/api/local-crime-summary`, { latitude: lat, longitude: lng });
      if (res.data && res.data.success) {
        setLocalSummary(res.data);
      }
    } catch (err) {
      console.warn('Local summary warning:', err);
    }
  };

  const handleCitySelect = (e) => {
    const selectedName = e.target.value;
    const found = POPULAR_CITIES.find(c => c.name === selectedName);
    if (found) {
      setFormData(prev => ({
        ...prev,
        city: found.name,
        latitude: found.lat.toFixed(6),
        longitude: found.lng.toFixed(6)
      }));
      setGpsAccuracy(null);
      setGeoStatus({ type: 'info', message: `Preset location loaded: ${found.name}` });
      if (mapRef.current) {
        mapRef.current.flyTo([found.lat, found.lng], 13);
      }
    } else {
      setFormData(prev => ({ ...prev, city: selectedName }));
    }
  };

  const handleLocationSearch = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    // Search against popular presets
    const match = POPULAR_CITIES.find(c =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

    if (match) {
      setFormData(prev => ({
        ...prev,
        city: match.name,
        latitude: match.lat.toFixed(6),
        longitude: match.lng.toFixed(6)
      }));
      setGpsAccuracy(null);
      setGeoStatus({ type: 'success', message: `Found matching location: ${match.name}` });
      if (mapRef.current) {
        mapRef.current.flyTo([match.lat, match.lng], 13);
      }
    } else {
      setGeoStatus({
        type: 'warning',
        message: `No city preset matched "${searchQuery}". You can click directly on the interactive map or enter coordinates manually.`
      });
    }
  };

  const handleMapLocationSelect = (lat, lng) => {
    setFormData(prev => ({
      ...prev,
      latitude: lat.toFixed(6),
      longitude: lng.toFixed(6),
      city: 'Custom Map Pin'
    }));
    setGpsAccuracy(null);
    setGeoStatus({
      type: 'info',
      message: `Selected map coordinates: (${lat.toFixed(4)}, ${lng.toFixed(4)})`
    });
  };

  // High Accuracy Browser Geolocation
  const detectMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus({
        type: 'error',
        message: 'Geolocation is not supported by your browser. Please enter coordinates manually.'
      });
      return;
    }

    setGeoStatus({ type: 'info', message: 'Requesting high-accuracy GPS fix from device...' });

    const options = {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    };

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const acc = position.coords.accuracy;

        setFormData(prev => ({
          ...prev,
          city: 'Current Device GPS Location',
          latitude: lat.toFixed(6),
          longitude: lng.toFixed(6)
        }));
        setGpsAccuracy(acc);

        setGeoStatus({
          type: 'success',
          message: `Acquired GPS location: (${lat.toFixed(4)}, ${lng.toFixed(4)}) with reported accuracy ±${Math.round(acc)}m`
        });

        if (mapRef.current) {
          mapRef.current.flyTo([lat, lng], 14);
        }
      },
      (error) => {
        let msg = 'Failed to retrieve location.';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            msg = 'Geolocation permission was denied by your browser. Please grant location access or input coordinates manually.';
            break;
          case error.POSITION_UNAVAILABLE:
            msg = 'GPS signal is currently unavailable from your device. Please use manual coordinate entry.';
            break;
          case error.TIMEOUT:
            msg = 'GPS request timed out. Please retry or enter coordinates manually.';
            break;
          default:
            msg = error.message || 'Unknown geolocation error.';
        }
        setGeoStatus({ type: 'error', message: msg });
      },
      options
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    const lat = parseFloat(formData.latitude);
    const lng = parseFloat(formData.longitude);

    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setError('Please provide valid geographical coordinates (Latitude between -90 and 90, Longitude between -180 and 180).');
      setLoading(false);
      return;
    }

    try {
      const selectedDate = new Date(`${formData.date}T${formData.time || '12:00'}`);
      const hour = selectedDate.getHours();
      const dayOfWeek = selectedDate.getDay();
      const month = selectedDate.getMonth() + 1;

      const requestPayload = {
        latitude: lat,
        longitude: lng,
        accuracy: gpsAccuracy,
        hour: hour,
        day_of_week: dayOfWeek,
        month: month,
        datetime: `${formData.date}T${formData.time}:00`
      };

      const response = await axios.post(`${API_URL}/predict-crime`, requestPayload);
      if (response.data && response.data.success) {
        setResult(response.data);
      } else {
        setError(response.data?.error || 'Failed to compute crime probability.');
      }
    } catch (err) {
      console.error('Prediction API error:', err);
      setError(err.response?.data?.error || 'Could not connect to prediction server. Check that backend is running on port 5000.');
    } finally {
      setLoading(false);
    }
  };

  const latNum = parseFloat(formData.latitude) || 28.6315;
  const lngNum = parseFloat(formData.longitude) || 77.2167;
  const hourValue = parseInt(formData.time.split(':')[0], 10) || 0;
  const isNightHour = hourValue >= 21 || hourValue <= 5;
  const selectedDay = new Date(`${formData.date}T00:00:00`).getDay();
  const isWeekendDay = selectedDay === 0 || selectedDay === 6;

  const predData = result?.prediction;
  const isSufficient = result ? result.is_sufficient !== false : true;

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fadeIn pb-12">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 shadow-sm border border-slate-800">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-900/60 border border-blue-700/50 text-blue-300 text-xs font-semibold mb-3">
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          Geospatial Radius Intelligence &amp; Multi-Scale Estimation
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Location-Based Crime Prediction &amp; Radius Analysis
        </h1>
        <p className="mt-1 text-slate-300 text-sm max-w-2xl">
          Evaluate localized crime propensity using validated GPS coordinates, multi-radius historical densities (500m, 1km, 3km, 5km), and calibrated pre-crime machine learning.
        </p>
      </div>

      {/* Main Parameters Card */}
      <div className="card-gov p-6 sm:p-8 space-y-6">
        {/* Top Control Bar: Search & Detect My Location */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <form onSubmit={handleLocationSearch} className="flex-1 flex gap-2">
            <input
              type="text"
              placeholder="Search Indian city or neighborhood (e.g. Connaught Place, Bandra, Clock Tower)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              Search
            </button>
          </form>

          {/* Detect My Location Button */}
          <button
            type="button"
            onClick={detectMyLocation}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <span>🎯</span>
            <span>Detect My Location</span>
          </button>
        </div>

        {/* Geolocation Status Message Banner */}
        {geoStatus && (
          <div className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
            geoStatus.type === 'error' ? 'bg-red-50 text-red-800 border border-red-200' :
            geoStatus.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' :
            geoStatus.type === 'warning' ? 'bg-amber-50 text-amber-800 border border-amber-200' :
            'bg-blue-50 text-blue-800 border border-blue-200'
          }`}>
            <span className="text-sm">
              {geoStatus.type === 'error' ? '❌' : geoStatus.type === 'success' ? '✅' : 'ℹ️'}
            </span>
            <span>{geoStatus.message}</span>
          </div>
        )}

        {/* Form Inputs Grid */}
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Preset Municipal Center
              </label>
              <select
                value={formData.city}
                onChange={handleCitySelect}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
              >
                {POPULAR_CITIES.map(c => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
                <option value="Custom Map Pin">Custom Map Coordinates</option>
                <option value="Current Device GPS Location">Current Device GPS Location</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Latitude *
              </label>
              <input
                type="number"
                step="0.000001"
                name="latitude"
                value={formData.latitude}
                onChange={(e) => setFormData(prev => ({ ...prev, latitude: e.target.value }))}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Longitude *
              </label>
              <input
                type="number"
                step="0.000001"
                name="longitude"
                value={formData.longitude}
                onChange={(e) => setFormData(prev => ({ ...prev, longitude: e.target.value }))}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm font-mono focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GPS Accuracy Status
              </label>
              <div className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 flex items-center justify-between text-slate-700">
                <span className="font-semibold">
                  {gpsAccuracy !== null ? `±${Math.round(gpsAccuracy)}m` : 'Manual / Desktop'}
                </span>
                <span className={`badge-pill text-[10px] ${
                  gpsAccuracy !== null && gpsAccuracy <= 25 ? 'bg-emerald-100 text-emerald-800' :
                  gpsAccuracy !== null ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-600'
                }`}>
                  {gpsAccuracy !== null && gpsAccuracy <= 25 ? 'High Precision' : gpsAccuracy !== null ? 'Standard GPS' : 'Manual Coords'}
                </span>
              </div>
            </div>
          </div>

          {/* Temporal Input Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>Assessment Date</span>
                {isWeekendDay && <span className="badge-pill bg-amber-100 text-amber-800 text-[10px]">Weekend Period</span>}
              </label>
              <input
                type="date"
                name="date"
                value={formData.date}
                onChange={(e) => setFormData(prev => ({ ...prev, date: e.target.value }))}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>Assessment Time (24h)</span>
                {isNightHour && <span className="badge-pill bg-red-100 text-red-800 text-[10px]">Night Vulnerability Window</span>}
              </label>
              <input
                type="time"
                name="time"
                value={formData.time}
                onChange={(e) => setFormData(prev => ({ ...prev, time: e.target.value }))}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Resolved Location Information Pill Card */}
          {resolvedLocation && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <span className="font-bold text-slate-500 uppercase text-[10px]">Resolved Administrative Boundary:</span>
                <p className="font-semibold text-slate-900 text-sm">
                  {resolvedLocation.locality && `${resolvedLocation.locality}, `}
                  {resolvedLocation.district && `${resolvedLocation.district}, `}
                  {resolvedLocation.city}
                  <span className="text-slate-500 font-normal"> ({resolvedLocation.state}, {resolvedLocation.country})</span>
                </p>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className={`badge-pill ${resolvedLocation.consistent ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {resolvedLocation.consistent ? 'Boundary Consistent' : 'Regional Match'}
                </span>
                <span className="text-slate-400 text-[11px] font-mono">
                  {resolvedLocation.source === 'nominatim' ? 'OSM Reverse Geocoder' : 'Spatial Index'}
                </span>
              </div>
            </div>
          )}

          {/* Interactive Leaflet Map Selector with Radii & Nearby Incidents */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Interactive Geospatial Positioning (Click anywhere to relocate pin)
              </label>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block"></span> 500m Radius
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></span> 1km Radius
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span> 3km Radius
                </span>
              </div>
            </div>

            <div className="h-72 sm:h-80 w-full rounded-xl overflow-hidden border border-slate-300 shadow-inner relative">
              <MapContainer
                center={[latNum, lngNum]}
                zoom={13}
                style={{ height: '100%', width: '100%' }}
                scrollWheelZoom={true}
                ref={mapRef}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                <MapClickHandler onSelectLocation={handleMapLocationSelect} />

                {/* Target Marker */}
                <Marker position={[latNum, lngNum]} icon={userTargetIcon}>
                  <Popup>
                    <div className="text-xs font-sans">
                      <p className="font-bold text-blue-700">🎯 Target Prediction Point</p>
                      <p className="text-slate-600 font-mono">Lat: {latNum.toFixed(4)}, Lon: {lngNum.toFixed(4)}</p>
                      {gpsAccuracy && <p className="text-emerald-700">GPS Accuracy: ±{Math.round(gpsAccuracy)}m</p>}
                    </div>
                  </Popup>
                </Marker>

                {/* GPS Accuracy Circle */}
                {gpsAccuracy && gpsAccuracy > 0 && (
                  <Circle
                    center={[latNum, lngNum]}
                    radius={gpsAccuracy}
                    pathOptions={{ color: '#10b981', fillColor: '#10b981', fillOpacity: 0.15, weight: 1, dashArray: '4, 4' }}
                  />
                )}

                {/* 500m Radius Ring */}
                <Circle
                  center={[latNum, lngNum]}
                  radius={500}
                  pathOptions={{ color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.12, weight: 1.5 }}
                />

                {/* 1km Radius Ring */}
                <Circle
                  center={[latNum, lngNum]}
                  radius={1000}
                  pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.08, weight: 1.5 }}
                />

                {/* 3km Radius Ring */}
                <Circle
                  center={[latNum, lngNum]}
                  radius={3000}
                  pathOptions={{ color: '#f59e0b', fillColor: '#f59e0b', fillOpacity: 0.04, weight: 1 }}
                />

                {/* Nearby Historical Crime Markers */}
                {localSummary?.nearest_incidents?.map((inc, idx) => (
                  <Marker
                    key={idx}
                    position={[inc.latitude, inc.longitude]}
                    icon={crimeIncidentIcon}
                  >
                    <Popup>
                      <div className="text-xs font-sans p-1">
                        <p className="font-bold text-red-700">{inc.description}</p>
                        <p className="text-slate-600">Distance: <strong>{inc.distance_km} km</strong> away</p>
                        {inc.locality && <p className="text-slate-500">Locality: {inc.locality}</p>}
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>
          </div>

          {/* Local Crime Historical Density Summary Strip */}
          {localSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Within 500m</p>
                <p className="text-lg font-bold text-slate-900 mt-0.5">
                  {localSummary.counts_by_radius?.['500m'] ?? 0} <span className="text-xs font-normal text-slate-500">records</span>
                </p>
                <p className="text-[10px] text-slate-400">{localSummary.density_per_km2?.['500m'] ?? 0} / km²</p>
              </div>

              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Within 1 km</p>
                <p className="text-lg font-bold text-blue-700 mt-0.5">
                  {localSummary.counts_by_radius?.['1km'] ?? 0} <span className="text-xs font-normal text-slate-500">records</span>
                </p>
                <p className="text-[10px] text-slate-400">{localSummary.density_per_km2?.['1km'] ?? 0} / km²</p>
              </div>

              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Within 3 km</p>
                <p className="text-lg font-bold text-slate-900 mt-0.5">
                  {localSummary.counts_by_radius?.['3km'] ?? 0} <span className="text-xs font-normal text-slate-500">records</span>
                </p>
                <p className="text-[10px] text-slate-400">{localSummary.density_per_km2?.['3km'] ?? 0} / km²</p>
              </div>

              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Nearest Incident</p>
                <p className="text-lg font-bold text-slate-900 mt-0.5">
                  {localSummary.nearest_crime_distance_km !== null ? `${localSummary.nearest_crime_distance_km} km` : 'None in 5km'}
                </p>
                <p className="text-[10px] text-slate-400">Closest historical record</p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white font-semibold text-sm rounded-lg transition-colors shadow-sm flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>Executing Localized Geospatial Risk Calculation...</span>
              </>
            ) : (
              <>
                <span>🔮</span> Run Localized Crime Risk Prediction
              </>
            )}
          </button>
        </form>
      </div>

      {/* Prediction Output Results */}
      {result && (
        <div className="space-y-6">
          {/* Insufficient Data Notification Banner */}
          {!isSufficient ? (
            <div className="card-gov p-6 sm:p-8 border-l-4 border-l-amber-500 bg-amber-50/50 space-y-4 animate-fadeIn">
              <div className="flex items-start gap-3">
                <span className="text-3xl">⚠️</span>
                <div className="space-y-2">
                  <h2 className="text-lg font-bold text-amber-900">
                    Insufficient historical crime data for a reliable localized estimate.
                  </h2>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    The selected coordinates <strong>({formData.latitude}, {formData.longitude})</strong> do not have sufficient historical incident reporting records within a 5 km operational radius. In adherence to strict statistical governance standards, CrimeSafe AI refuses to extrapolate or invent proxy predictions from unrelated jurisdictions.
                  </p>
                  <p className="text-xs text-amber-700">
                    If this location corresponds to a developing rural zone or uncharted perimeter, standard personal safety awareness is advised. Regional emergency services remain accessible nationwide via <strong>112</strong>.
                  </p>
                </div>
              </div>
            </div>
          ) : predData ? (
            /* Valid Localized Prediction Output */
            <div className="card-gov p-6 sm:p-8 border-l-4 border-l-blue-600 space-y-6 animate-fadeIn">
              {/* Header Status */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Localized Estimation Result
                  </p>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                    Risk Classification: {predData.risk_level}
                  </h2>
                  {predData.resolved_location && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sector: {predData.resolved_location.locality || predData.resolved_location.city}, {predData.resolved_location.district} ({predData.resolved_location.state})
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className={`badge-pill text-xs px-3 py-1 ${
                    predData.data_coverage === 'HIGH' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                    predData.data_coverage === 'MODERATE' ? 'bg-blue-100 text-blue-800 border border-blue-300' :
                    'bg-amber-100 text-amber-800 border border-amber-300'
                  }`}>
                    {predData.data_coverage} Coverage
                  </span>

                  <span className={`badge-pill text-sm px-3.5 py-1 ${
                    predData.risk_level === 'High Risk' ? 'bg-red-100 text-red-700 border border-red-300' :
                    predData.risk_level === 'Medium Risk' ? 'bg-amber-100 text-amber-700 border border-amber-300' :
                    'bg-emerald-100 text-emerald-700 border border-emerald-300'
                  }`}>
                    {predData.risk_level}
                  </span>
                </div>
              </div>

              {/* Probability Gauge Bar */}
              <div>
                <div className="flex justify-between items-baseline mb-2">
                  <span className="text-sm font-semibold text-slate-700">Estimated Crime Risk Likelihood</span>
                  <span className="text-2xl font-extrabold text-slate-900">
                    {predData.probability.toFixed(1)}%
                  </span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                  <div
                    className={`h-3 rounded-full transition-all duration-500 ${
                      predData.probability >= 65 ? 'bg-red-600' :
                      predData.probability >= 35 ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${Math.min(100, predData.probability)}%` }}
                  ></div>
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 mt-1">
                  <span>0% Low Prior</span>
                  <span>35% Moderate Threshold</span>
                  <span>65% High Risk Alert</span>
                  <span>100% Extreme</span>
                </div>
              </div>

              {/* Local Crime Factor Breakdown */}
              {predData.explanation && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                  <h3 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    Localized Predictive Factor Attribution
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
                    <p>• <strong>Incident Frequency:</strong> {predData.explanation.local_frequency}</p>
                    <p>• <strong>Local Density:</strong> {predData.explanation.local_density}</p>
                    <p>• <strong>Temporal Factor:</strong> {predData.explanation.temporal_context}</p>
                    <p>• <strong>Incident Proximity:</strong> {predData.explanation.nearest_incident_distance}</p>
                  </div>
                </div>
              )}

              {/* Offense Propensity Breakdown */}
              {predData.crime_type_probabilities && (
                <div>
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Predicted Offense Category Distribution
                  </h3>
                  <div className="space-y-2">
                    {Object.entries(predData.crime_type_probabilities).map(([crime, prob]) => {
                      const pct = Math.round(prob * 100);
                      return (
                        <div key={crime} className="flex items-center gap-3 text-xs">
                          <span className="w-36 font-medium text-slate-700 truncate">{crime}</span>
                          <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                            <div
                              className="bg-blue-600 h-2 rounded-full"
                              style={{ width: `${pct}%` }}
                            ></div>
                          </div>
                          <span className="w-12 text-right font-semibold text-slate-700">{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Actionable Recommendations */}
              {predData.recommendations && predData.recommendations.length > 0 && (
                <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-lg">
                  <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <span>🛡️</span> Situational Safety Advisories
                  </h3>
                  <ul className="space-y-1.5 text-xs text-blue-950">
                    {predData.recommendations.map((rec, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-blue-600 font-bold">•</span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* High Risk Action Banner */}
              {predData.risk_level === 'High Risk' && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-red-900">Elevated Incident Risk Sector</p>
                    <p className="text-xs text-red-700 mt-0.5">
                      Review nearby verified police stations and emergency helplines.
                    </p>
                  </div>
                  <Link
                    to="/emergency"
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors text-center whitespace-nowrap"
                  >
                    🚨 Locate Nearest Police Stations
                  </Link>
                </div>
              )}

              {/* Disclaimer */}
              <p className="text-[11px] text-slate-400 italic pt-2 border-t border-slate-100">
                {result.disclaimer || '⚠️ Disclaimer: Crime predictions are statistical estimates based on historical data. Prediction ≠ Accusation.'}
              </p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};

export default PredictionForm;
