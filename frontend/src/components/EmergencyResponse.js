import React, { useState, useEffect } from 'react';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

const EMERGENCY_HELPLINES = [
  { name: 'National Emergency Number', number: '112', description: 'Single emergency response for Police, Fire & Medical', icon: '🚨', primary: true },
  { name: 'Police Control Room', number: '100', description: 'Immediate law enforcement response', icon: '👮', primary: true },
  { name: 'Women Safety Helpline', number: '1091', description: 'Dedicated round-the-clock women safety support', icon: '🛡️', primary: false },
  { name: 'Cyber Crime Reporting', number: '1930', description: 'National cyber fraud & crime reporting hotline', icon: '💻', primary: false },
  { name: 'Ambulance & Medical', number: '108', description: 'Emergency medical transport & paramedic assistance', icon: '🚑', primary: false }
];

const EmergencyResponse = () => {
  const [userLocation, setUserLocation] = useState(null);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [gpsError, setGpsError] = useState(null);
  const [error, setError] = useState(null);
  const [sosActivated, setSosActivated] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('requesting'); // 'requesting' | 'granted' | 'denied' | 'unavailable' | 'timeout' | 'unsupported'

  useEffect(() => {
    const handleSOSEvent = () => { triggerSOS(); };
    window.addEventListener('sosTriggered', handleSOSEvent);

    // Auto-detect user GPS location immediately on mount
    requestLocation(false);

    return () => { window.removeEventListener('sosTriggered', handleSOSEvent); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const requestLocation = (isSOS = false) => {
    setLoading(true);
    setGpsError(null);
    setError(null);
    setGpsStatus('requesting');

    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      setGpsError('UNSUPPORTED');
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        };
        setGpsStatus('granted');
        setGpsError(null);
        setUserLocation(loc);
        fetchStations(loc.latitude, loc.longitude);
        if (isSOS) setSosActivated(true);
      },
      (err) => {
        console.warn('Geolocation error code:', err.code, err.message);
        if (err.code === 1) {
          setGpsStatus('denied');
          setGpsError('PERMISSION_DENIED');
        } else if (err.code === 2) {
          setGpsStatus('unavailable');
          setGpsError('POSITION_UNAVAILABLE');
        } else if (err.code === 3) {
          setGpsStatus('timeout');
          setGpsError('TIMEOUT');
        } else {
          setGpsStatus('denied');
          setGpsError('UNKNOWN');
        }
        setLoading(false);
        if (isSOS) setSosActivated(true);
      },
      { timeout: 10000, enableHighAccuracy: true, maximumAge: 0 }
    );
  };

  const fetchStations = async (lat, lng) => {
    try {
      setLoading(true);
      const res = await axios.post(`${API_URL}/emergency`, {
        latitude: lat,
        longitude: lng
      });

      if (res.data && res.data.stations) {
        setStations(res.data.stations);
      }
    } catch (err) {
      console.error('Error fetching stations:', err);
      setError('Could not reach emergency database. Ensure backend server is active.');
    } finally {
      setLoading(false);
    }
  };

  const triggerSOS = () => {
    requestLocation(true);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fadeIn pb-12">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 shadow-sm border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-red-900/60 border border-red-700/50 text-red-300 text-xs font-semibold mb-3">
              <span className="w-2 h-2 rounded-full bg-red-400 animate-ping"></span>
              Emergency Services & Incident Dispatch Coordination
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Emergency Response & Police Proximity
            </h1>
            <p className="mt-1 text-slate-300 text-sm max-w-2xl">
              Locate verified law enforcement precincts, initiate direct emergency hotline calls, and share your geolocated coordinates.
            </p>
          </div>

          {/* Large SOS Button */}
          <button
            onClick={triggerSOS}
            className="px-6 py-4 bg-red-600 hover:bg-red-700 text-white font-extrabold text-lg sm:text-xl rounded-xl shadow-lg hover:shadow-red-500/25 transition-all transform hover:scale-[1.02] flex items-center justify-center gap-3 border-2 border-red-500"
          >
            <span className="animate-pulse">🆘</span>
            <span>ACTIVATION BEACON</span>
          </button>
        </div>
      </div>

      {/* SOS Activated Banner */}
      {sosActivated && (
        <div className="p-4 bg-red-50 border-2 border-red-500 rounded-xl text-red-900 animate-fadeIn">
          <div className="flex items-start gap-3">
            <span className="text-2xl">🚨</span>
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-bold text-red-900">
                EMERGENCY BEACON ACTIVE: Dial 112 Immediately
              </p>
              <p className="text-red-700">
                Your current coordinates have been computed below. Tap the calling buttons below to connect with local dispatch officers.
                <em> Note: This platform displays verified police contact information; calling 112 or local police directly is required to dispatch active physical units.</em>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* GPS Permission Banner */}
      {gpsError === 'PERMISSION_DENIED' && (
        <div className="p-4 bg-red-50 border border-red-300 rounded-xl animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="text-xl mt-0.5">🔒</span>
              <div>
                <p className="text-sm font-bold text-red-900">Location Access Blocked</p>
                <p className="text-xs text-red-700 mt-0.5">
                  Your browser has blocked GPS access for this site. To use your real coordinates instead of a city estimate:
                </p>
                <ol className="text-xs text-red-700 mt-1.5 space-y-0.5 list-decimal list-inside">
                  <li>Click the <strong>🔒 lock icon</strong> in your browser's address bar</li>
                  <li>Set <strong>Location</strong> to <strong>Allow</strong></li>
                  <li>Refresh the page or click <strong>"Grant Location Access"</strong> below</li>
                </ol>
              </div>
            </div>
            <button
              onClick={() => requestLocation(false)}
              className="shrink-0 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors"
            >
              🔓 Grant Location Access
            </button>
          </div>
        </div>
      )}

      {gpsError === 'POSITION_UNAVAILABLE' && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs flex items-start gap-2">
          <span className="text-base mt-0.5">📡</span>
          <div>
            <p className="font-bold">GPS Signal Unavailable</p>
            <p>Your device could not obtain a GPS fix (no satellite signal or network-assisted location). Move to an open area or enable Wi-Fi for better accuracy, then click "Refresh Live GPS".</p>
          </div>
        </div>
      )}

      {gpsError === 'TIMEOUT' && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs flex items-start gap-2 justify-between">
          <div className="flex items-start gap-2">
            <span className="text-base mt-0.5">⏱️</span>
            <div>
              <p className="font-bold">Location Request Timed Out</p>
              <p>GPS lock took longer than 10 seconds. Click "Refresh Live GPS" to try again.</p>
            </div>
          </div>
          <button
            onClick={() => requestLocation(false)}
            className="shrink-0 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg transition-colors"
          >
            🔄 Retry GPS
          </button>
        </div>
      )}

      {gpsError === 'UNSUPPORTED' && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 text-xs flex items-center gap-2">
          <span>🌐</span>
          <span>Your browser does not support geolocation. Please use a modern browser with GPS enabled.</span>
        </div>
      )}

      {error && !gpsError && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs flex items-center gap-2">
          <span>⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {/* Location Bar */}
      <div className="card-gov p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-start sm:items-center gap-2">
          <span className="text-base mt-0.5">📍</span>
          <div>
            <span className="font-semibold text-slate-700">Active Coordinates: </span>
            {gpsStatus === 'requesting' ? (
              <span className="text-slate-400 italic">Detecting live GPS coordinates...</span>
            ) : userLocation ? (
              <span className="font-mono text-slate-900">
                {userLocation.latitude.toFixed(5)}, {userLocation.longitude.toFixed(5)}
                <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-semibold">
                  ✅ Live GPS{userLocation.accuracy ? ` (±${Math.round(userLocation.accuracy)}m)` : ''}
                </span>
              </span>
            ) : (
              <span className="text-slate-400">GPS location not yet acquired.</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => requestLocation(false)}
            disabled={loading || gpsStatus === 'requesting'}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-sm transition-colors disabled:opacity-50 flex items-center gap-1.5"
          >
            <span>{loading || gpsStatus === 'requesting' ? '⏳' : '📡'}</span>
            <span>{loading || gpsStatus === 'requesting' ? 'Locating...' : 'Refresh Live GPS'}</span>
          </button>
        </div>
      </div>

      {/* National Emergency Hotline Grid */}
      <div>
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">
          Official Emergency Helplines (India)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {EMERGENCY_HELPLINES.map((hl) => (
            <div
              key={hl.number}
              className={`p-4 rounded-xl border flex items-center justify-between transition-all ${
                hl.primary
                  ? 'bg-red-50/60 border-red-200 hover:border-red-400'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-lg">{hl.icon}</span>
                  <p className="text-xs font-bold text-slate-900">{hl.name}</p>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{hl.description}</p>
                <p className="text-base font-extrabold text-red-600 font-mono">{hl.number}</p>
              </div>

              <a
                href={`tel:${hl.number}`}
                className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <span>📞</span> Call
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* Nearest Police Stations List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              Nearest Police Stations ({stations.length})
            </h2>
            <p className="text-xs text-slate-500">Sorted by computed Haversine distance from your location</p>
          </div>
          {stations.length > 0 && (
            <span className="badge-pill bg-emerald-100 text-emerald-800">
              Closest: {stations[0].distance_km} km away
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-12">
            <div className="spinner"></div>
          </div>
        ) : stations.length === 0 ? (
          <div className="card-gov p-8 text-center text-slate-500 text-xs">
            No police stations found for current coordinates. Try selecting another city above.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {stations.map((st, idx) => (
              <div key={idx} className="card-gov p-5 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                        Rank #{idx + 1}
                      </span>
                      <h3 className="text-base font-bold text-slate-900">{st.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{st.address}</p>
                    </div>
                    <span className="badge-pill bg-blue-100 text-blue-800 whitespace-nowrap text-xs font-bold">
                      {st.distance_km} km
                    </span>
                  </div>

                  {st.officer_in_charge && (
                    <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                      <p>
                        <strong>Officer in Charge:</strong> {st.officer_in_charge}
                      </p>
                      <p>
                        <strong>Personnel on Duty:</strong> {st.total_officers || '35+'} Officers
                      </p>
                    </div>
                  )}

                  {st.facilities && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {st.facilities.map((fac, fIdx) => (
                        <span key={fIdx} className="badge-pill bg-slate-100 text-slate-600 text-[10px]">
                          {fac}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 font-medium">Direct Office Line:</span>{' '}
                      <span className="font-mono font-bold text-slate-900">{st.phone}</span>
                    </div>
                    <a
                      href={`tel:${st.phone}`}
                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded shadow-sm transition-colors flex items-center gap-1"
                    >
                      <span>📞</span> Dial Office
                    </a>
                  </div>

                  {st.cug_mobile && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-slate-50">
                      <div>
                        <span className="text-slate-500 font-medium">Duty Officer (CUG):</span>{' '}
                        <span className="font-mono font-bold text-emerald-700">{st.cug_mobile}</span>
                      </div>
                      <a
                        href={`tel:${st.cug_mobile}`}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded shadow-sm transition-colors flex items-center gap-1"
                      >
                        <span>📱</span> Call Officer
                      </a>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default EmergencyResponse;
