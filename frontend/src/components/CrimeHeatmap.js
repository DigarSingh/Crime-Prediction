import React, { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle } from 'react-leaflet';
import axios from 'axios';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix for default marker icon issue in react-leaflet
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: require('leaflet/dist/images/marker-icon-2x.png'),
  iconUrl: require('leaflet/dist/images/marker-icon.png'),
  shadowUrl: require('leaflet/dist/images/marker-shadow.png'),
});

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

const CrimeHeatmap = () => {
  const [hotspots, setHotspots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [center, setCenter] = useState([30.3165, 78.0322]); // Dehradun coordinates (default)
  const [userLocation, setUserLocation] = useState(null);

  useEffect(() => {
    getCurrentLocation();
    fetchHotspots();
  }, []);

  const getCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          setUserLocation({ lat: latitude, lng: longitude });
          setCenter([latitude, longitude]);
        },
        (error) => {
          console.warn('Error getting user location:', error);
          // Keep default center (Delhi)
        }
      );
    }
  };

  const fetchHotspots = async () => {
    try {
      const response = await axios.get(`${API_URL}/hotspots`);
      if (response.data.success && response.data.hotspots.length > 0) {
        setHotspots(response.data.hotspots);
        // Set center to first hotspot
        const firstHotspot = response.data.hotspots[0];
        setCenter([firstHotspot.lat, firstHotspot.lng]);
      }
    } catch (err) {
      console.error('Error fetching hotspots:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-96">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="h-96 rounded-lg overflow-hidden border-2 border-gray-300">
      <MapContainer
        center={center}
        zoom={5}
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom={true}
        zoomControl={true}
        doubleClickZoom={true}
        closePopupOnClick={false}
        dragging={true}
        touchZoom={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* User Location Marker */}
        {userLocation && (
          <Marker position={[userLocation.lat, userLocation.lng]}>
            <Popup>
              <div style={{ fontSize: '14px', fontWeight: 'bold' }}>
                📍 Your Location<br />
                Lat: {userLocation.lat.toFixed(4)}<br />
                Lng: {userLocation.lng.toFixed(4)}
              </div>
            </Popup>
          </Marker>
        )}

        {/* Crime Hotspots */}
        {hotspots.map((hotspot, index) => (
          <Circle
            key={index}
            center={[hotspot.lat, hotspot.lng]}
            radius={hotspot.intensity * 50000} // Increased size for visibility (50km)
            pathOptions={{
              fillColor: hotspot.intensity > 0.6 ? '#dc2626' : hotspot.intensity > 0.4 ? '#f59e0b' : '#fbbf24',
              fillOpacity: 0.5,
              color: hotspot.intensity > 0.6 ? '#991b1b' : hotspot.intensity > 0.4 ? '#b45309' : '#ca8a04',
              weight: 3,
            }}
          >
            <Popup>
              <div style={{ fontSize: '14px', fontWeight: 'bold' }}>
                🚨 Crime Hotspot: {hotspot.city}<br />
                Risk Level: {hotspot.intensity > 0.6 ? 'HIGH' : hotspot.intensity > 0.4 ? 'MEDIUM' : 'LOW'}<br />
                Intensity: {(hotspot.intensity * 100).toFixed(0)}%<br />
                Lat: {hotspot.lat.toFixed(4)}<br />
                Lng: {hotspot.lng.toFixed(4)}
              </div>
            </Popup>
          </Circle>
        ))}

        {/* Markers for each city */}
        {hotspots.map((hotspot, index) => (
          <Marker key={`marker-${index}`} position={[hotspot.lat, hotspot.lng]}>
            <Popup>
              <div style={{ fontSize: '14px', fontWeight: 'bold' }}>
                📍 {hotspot.city}<br />
                Crime Intensity: {(hotspot.intensity * 100).toFixed(0)}%<br />
                Risk: {hotspot.intensity > 0.6 ? '🔴 HIGH' : hotspot.intensity > 0.4 ? '🟠 MEDIUM' : '🟡 LOW'}
              </div>
            </Popup>
          </Marker>
        ))}

        {hotspots.length === 0 && (
          <Marker position={center}>
            <Popup>
              <div style={{ fontSize: '14px' }}>
                ⚠️ No crime data available.
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>
    </div>
  );
};

export default CrimeHeatmap;
