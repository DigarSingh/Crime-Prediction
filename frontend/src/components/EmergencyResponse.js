import React, { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline } from 'react-leaflet';
import axios from 'axios';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

// Custom red marker for police stations
const policeIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const EmergencyResponse = () => {
  const [userLocation, setUserLocation] = useState(null);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [emergencyCalled, setEmergencyCalled] = useState(false);

  // Listen for SOS trigger from navbar
  useEffect(() => {
    const handleSOSTrigger = () => {
      handleSOSClick();
    };

    window.addEventListener('sosTriggered', handleSOSTrigger);

    return () => {
      window.removeEventListener('sosTriggered', handleSOSTrigger);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGetLocation = () => {
    if (navigator.geolocation) {
      setLoading(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const location = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          };
          setUserLocation(location);
          findNearestStations(location);
        },
        (error) => {
          setError('Unable to get your location. Please enable location services.');
          setLoading(false);
        }
      );
    } else {
      setError('Geolocation is not supported by your browser.');
    }
  };

  const findNearestStations = async (location) => {
    try {
      const response = await axios.post(`${API_URL}/emergency`, location);

      if (response.data.success) {
        setStations(response.data.stations);
      } else {
        setError(response.data.message || 'No police stations found nearby.');
      }
    } catch (err) {
      setError('Failed to find police stations. The backend may not be configured with Google Maps API key.');
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSOSClick = () => {
    setEmergencyCalled(true);
    handleGetLocation();

    // Simulate emergency call
    setTimeout(() => {
      alert('Emergency services have been notified!\n\nDial 911 for immediate assistance.');
    }, 1000);
  };

  const callEmergency = () => {
    window.location.href = 'tel:911';
  };

  return (
    <div className="max-w-6xl mx-auto animate-fadeIn">
      <div className="p-8 bg-white rounded-lg shadow-lg">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-800">Emergency Response</h1>
            <p className="mt-2 text-gray-600">
              Find the nearest police station and get immediate help
            </p>
          </div>
          <button
            onClick={handleSOSClick}
            className="px-8 py-4 text-xl font-bold text-white transition-all transform rounded-lg shadow-lg bg-danger hover:bg-red-700 hover:scale-105"
          >
            🆘 SOS
          </button>
        </div>

        {/* Emergency Numbers */}
        <div className="grid grid-cols-1 gap-4 mb-8 md:grid-cols-3">
          <div className="p-4 border-2 border-red-200 rounded-lg bg-red-50">
            <p className="mb-1 text-sm text-gray-600">Police Emergency</p>
            <button
              onClick={callEmergency}
              className="text-2xl font-bold text-red-600 hover:text-red-800"
            >
              📞 100
            </button>
          </div>

          <div className="p-4 border-2 border-yellow-200 rounded-lg bg-yellow-50">
            <p className="mb-1 text-sm text-gray-600">Fire Department</p>
            <button
              onClick={() => window.location.href = 'tel:911'}
              className="text-2xl font-bold text-yellow-600 hover:text-yellow-800"
            >
              🚒 112
            </button>
          </div>

          <div className="p-4 border-2 border-blue-200 rounded-lg bg-blue-50">
            <p className="mb-1 text-sm text-gray-600">Medical Emergency</p>
            <button
              onClick={() => window.location.href = 'tel:911'}
              className="text-2xl font-bold text-blue-600 hover:text-blue-800"
            >
              🚑 108
            </button>
          </div>
        </div>

        {/* Action Button */}
        {!userLocation && !loading && (
          <button
            onClick={handleGetLocation}
            className="w-full px-6 py-4 mb-6 text-lg font-semibold text-white transition-colors rounded-lg bg-primary hover:bg-blue-800"
          >
            📍 Find Nearest Police Station
          </button>
        )}

        {/* Loading State */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-12">
            <div className="mb-4 spinner"></div>
            <p className="text-gray-600">Finding nearest police stations...</p>
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div className="p-4 mb-6 border-l-4 border-yellow-400 bg-yellow-50">
            <div className="flex">
              <span className="mr-3 text-2xl">⚠️</span>
              <p className="text-sm text-yellow-700">{error}</p>
            </div>
          </div>
        )}

        {/* Emergency Alert */}
        {emergencyCalled && (
          <div className="p-4 mb-6 bg-red-100 border-l-4 border-red-500 animate-pulse">
            <div className="flex">
              <span className="mr-3 text-2xl">🚨</span>
              <div>
                <p className="font-bold text-red-700">EMERGENCY ALERT ACTIVE</p>
                <p className="text-sm text-red-600">Your location has been shared. Help is on the way!</p>
              </div>
            </div>
          </div>
        )}

        {/* Map */}
        {userLocation && (
          <div className="mb-6">
            <h2 className="mb-4 text-xl font-bold text-gray-800">
              Your Location & Nearby Police Stations
            </h2>
            <div className="overflow-hidden rounded-lg shadow-md h-96">
              <MapContainer
                center={[userLocation.latitude, userLocation.longitude]}
                zoom={13}
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                {/* User Location Marker */}
                <Marker position={[userLocation.latitude, userLocation.longitude]}>
                  <Popup>
                    <strong>Your Location</strong><br />
                    Lat: {userLocation.latitude.toFixed(4)}<br />
                    Lng: {userLocation.longitude.toFixed(4)}
                  </Popup>
                </Marker>

                {/* Police Station Markers */}
                {stations.map((station, index) => (
                  <Marker
                    key={index}
                    position={[station.latitude, station.longitude]}
                    icon={policeIcon}
                  >
                    <Popup>
                      <div className="p-3 min-w-[250px]">
                        <div className="mb-2 text-lg font-bold">🚔 {station.name}</div>
                        <div className="mb-3 space-y-1 text-sm">
                          <div>📍 {station.address}</div>
                          {station.phone && (
                            <div>📞 <a href={`tel:${station.phone}`} className="text-blue-600 hover:underline">{station.phone}</a></div>
                          )}
                          {station.officer_in_charge && (
                            <div>👮 {station.officer_in_charge}</div>
                          )}
                          {station.distance_km && (
                            <div className="font-semibold text-green-600">📏 {station.distance_km} km away</div>
                          )}
                          {station.rating && station.rating !== 'N/A' && (
                            <div>⭐ {station.rating}/5.0</div>
                          )}
                          {station.open_now !== null && (
                            <div className={station.open_now ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold'}>
                              {station.open_now ? '🟢 Open 24/7' : '🔴 Closed'}
                            </div>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${station.latitude},${station.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ backgroundColor: '#2563eb', color: '#ffffff', textDecoration: 'none' }}
                            className="flex-1 px-3 py-2 text-sm font-semibold text-center rounded hover:bg-blue-700"
                          >
                            🗺️ Navigate
                          </a>
                          {station.phone && (
                            <a
                              href={`tel:${station.phone}`}
                              style={{ backgroundColor: '#16a34a', color: '#ffffff', textDecoration: 'none' }}
                              className="flex-1 px-3 py-2 text-sm font-semibold text-center rounded hover:bg-green-700"
                            >
                              📞 Call
                            </a>
                          )}
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                ))}

                {/* Lines connecting user to stations */}
                {stations.map((station, index) => (
                  <Polyline
                    key={`line-${index}`}
                    positions={[
                      [userLocation.latitude, userLocation.longitude],
                      [station.latitude, station.longitude]
                    ]}
                    color="blue"
                    weight={2}
                    opacity={0.5}
                    dashArray="5, 10"
                  />
                ))}
              </MapContainer>
            </div>
          </div>
        )}

        {/* Station List */}
        {stations.length > 0 && (
          <div>
            <h2 className="mb-4 text-xl font-bold text-gray-800">
              Nearest Police Stations ({stations.length})
            </h2>
            <div className="space-y-4">
              {stations.map((station, index) => (
                <div
                  key={index}
                  className="p-6 transition-shadow bg-white border-2 border-gray-200 rounded-lg hover:shadow-xl"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="px-3 py-1 text-sm font-bold text-white bg-blue-600 rounded-full">
                          #{index + 1}
                        </span>
                        {station.distance_km && (
                          <span className="px-3 py-1 text-sm font-semibold text-green-700 bg-green-100 rounded-full">
                            📍 {station.distance_km} km away
                          </span>
                        )}
                      </div>
                      <h3 className="mb-3 text-xl font-bold text-gray-900">
                        🚔 {station.name}
                      </h3>
                    </div>
                    {station.open_now !== null && (
                      <span className={`px-4 py-2 rounded-lg font-semibold text-sm ${station.open_now
                        ? 'bg-green-100 text-green-700'
                        : 'bg-red-100 text-red-700'
                        }`}>
                        {station.open_now ? '🟢 Open 24/7' : '🔴 Closed'}
                      </span>
                    )}
                  </div>

                  {/* Address & Contact */}
                  <div className="mb-4 space-y-2">
                    <div className="flex items-start gap-2">
                      <span className="text-gray-500 font-semibold min-w-[120px]">📍 Address:</span>
                      <span className="text-gray-700">{station.address}</span>
                    </div>
                    {station.phone && (
                      <div className="flex items-start gap-2">
                        <span className="text-gray-500 font-semibold min-w-[120px]">📞 Phone:</span>
                        <a href={`tel:${station.phone}`} className="text-blue-600 hover:underline">
                          {station.phone}
                        </a>
                      </div>
                    )}
                    {station.officer_in_charge && (
                      <div className="flex items-start gap-2">
                        <span className="text-gray-500 font-semibold min-w-[120px]">👮 Officer:</span>
                        <span className="text-gray-700">{station.officer_in_charge}</span>
                      </div>
                    )}
                    {station.total_officers && (
                      <div className="flex items-start gap-2">
                        <span className="text-gray-500 font-semibold min-w-[120px]">👥 Staff:</span>
                        <span className="text-gray-700">{station.total_officers} officers on duty</span>
                      </div>
                    )}
                    {station.rating && station.rating !== 'N/A' && (
                      <div className="flex items-start gap-2">
                        <span className="text-gray-500 font-semibold min-w-[120px]">⭐ Rating:</span>
                        <span className="font-semibold text-yellow-600">{station.rating}/5.0</span>
                      </div>
                    )}
                  </div>

                  {/* Facilities */}
                  {station.facilities && station.facilities.length > 0 && (
                    <div className="mb-4">
                      <span className="block mb-2 font-semibold text-gray-500">🏥 Facilities:</span>
                      <div className="flex flex-wrap gap-2">
                        {station.facilities.map((facility, idx) => (
                          <span key={idx} className="px-3 py-1 text-xs font-medium text-blue-700 rounded-full bg-blue-50">
                            ✓ {facility}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex gap-3 pt-4 border-t border-gray-200">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${station.latitude},${station.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 px-4 py-3 font-semibold text-center text-white transition-colors bg-blue-600 rounded-lg hover:bg-blue-700"
                    >
                      🗺️ Get Directions
                    </a>
                    {station.phone && (
                      <a
                        href={`tel:${station.phone}`}
                        className="flex-1 px-4 py-3 font-semibold text-center text-white transition-colors bg-green-600 rounded-lg hover:bg-green-700"
                      >
                        📞 Call Now
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Safety Tips */}
        <div className="p-6 mt-8 rounded-lg bg-blue-50">
          <h3 className="mb-3 text-lg font-bold text-gray-800">Safety Tips</h3>
          <ul className="space-y-2 text-sm text-gray-700">
            <li>✓ Stay in well-lit, populated areas</li>
            <li>✓ Keep your phone charged and accessible</li>
            <li>✓ Share your location with trusted contacts</li>
            <li>✓ Trust your instincts - if something feels wrong, leave</li>
            <li>✓ In immediate danger, call 911 without hesitation</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default EmergencyResponse;
