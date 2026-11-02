import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

const POPULAR_CITIES = [
  { name: 'Delhi', lat: 28.6139, lng: 77.2090 },
  { name: 'Mumbai', lat: 19.0760, lng: 72.8777 },
  { name: 'Bangalore', lat: 12.9716, lng: 77.5946 },
  { name: 'Chennai', lat: 13.0827, lng: 80.2707 },
  { name: 'Kolkata', lat: 22.5726, lng: 88.3639 },
  { name: 'Pune', lat: 18.5204, lng: 73.8567 },
  { name: 'Hyderabad', lat: 17.3850, lng: 78.4867 },
  { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714 },
  { name: 'Dehradun', lat: 30.3165, lng: 78.0322 },
  { name: 'Jaipur', lat: 26.9124, lng: 75.7873 },
  { name: 'Lucknow', lat: 26.8467, lng: 80.9462 }
];

const PredictionForm = () => {
  const [formData, setFormData] = useState({
    city: 'Delhi',
    latitude: '28.6139',
    longitude: '77.2090',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().slice(0, 5)
  });

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [geoStatus, setGeoStatus] = useState(null);

  const handleCitySelect = (e) => {
    const cityName = e.target.value;
    const found = POPULAR_CITIES.find(c => c.name === cityName);
    if (found) {
      setFormData(prev => ({
        ...prev,
        city: found.name,
        latitude: found.lat.toString(),
        longitude: found.lng.toString()
      }));
    } else {
      setFormData(prev => ({ ...prev, city: cityName }));
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus({ type: 'error', message: 'Geolocation is not supported by your browser.' });
      return;
    }
    setGeoStatus({ type: 'info', message: 'Detecting GPS coordinates...' });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        setFormData(prev => ({
          ...prev,
          city: 'Current Location',
          latitude: lat,
          longitude: lng
        }));
        setGeoStatus({ type: 'success', message: `Acquired GPS location: (${lat}, ${lng})` });
      },
      (err) => {
        setGeoStatus({ type: 'error', message: `Location permission denied or unavailable (${err.message})` });
      },
      { timeout: 10000, enableHighAccuracy: true }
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
      const dayOfWeek = selectedDate.getDay(); // 0 is Sunday
      const month = selectedDate.getMonth() + 1; // 1-12

      const requestPayload = {
        city: formData.city,
        latitude: lat,
        longitude: lng,
        hour: hour,
        day_of_week: dayOfWeek,
        month: month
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

  const hourValue = parseInt(formData.time.split(':')[0], 10) || 0;
  const isNightHour = hourValue >= 22 || hourValue <= 5;
  const selectedDay = new Date(`${formData.date}T00:00:00`).getDay();
  const isWeekendDay = selectedDay === 0 || selectedDay === 6;

  const predData = result?.prediction;

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fadeIn pb-12">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 shadow-sm border border-slate-800">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-900/60 border border-blue-700/50 text-blue-300 text-xs font-semibold mb-3">
          <span className="w-2 h-2 rounded-full bg-blue-400"></span>
          Pre-Crime Spatio-Temporal Prediction Pipeline
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Crime Risk Assessment & Estimation
        </h1>
        <p className="mt-1 text-slate-300 text-sm max-w-2xl">
          Enter location and schedule parameters to evaluate statistical incident likelihood based on calibrated historical patterns and spatial hotspot proximity.
        </p>
      </div>

      {/* Main Form Card */}
      <div className="card-gov p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Location Selection Section */}
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3 pb-1 border-b border-slate-100 flex items-center justify-between">
              <span>1. Location Parameters</span>
              <button
                type="button"
                onClick={getCurrentLocation}
                className="text-xs normal-case text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1"
              >
                <span>📍</span> Use GPS Location
              </button>
            </h2>

            {geoStatus && (
              <div className={`mb-4 p-2.5 rounded text-xs flex items-center gap-2 ${
                geoStatus.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
                geoStatus.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                'bg-blue-50 text-blue-700 border border-blue-200'
              }`}>
                <span>{geoStatus.type === 'error' ? '❌' : geoStatus.type === 'success' ? '✅' : 'ℹ️'}</span>
                <span>{geoStatus.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target City / Region
                </label>
                <select
                  value={formData.city}
                  onChange={handleCitySelect}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                >
                  {POPULAR_CITIES.map(c => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                  <option value="Custom Location">Custom Location</option>
                  <option value="Current Location">Current Location</option>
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
                  onChange={handleInputChange}
                  required
                  placeholder="e.g. 28.6139"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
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
                  onChange={handleInputChange}
                  required
                  placeholder="e.g. 77.2090"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Temporal Selection Section */}
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3 pb-1 border-b border-slate-100 flex items-center justify-between">
              <span>2. Temporal Parameters</span>
              <div className="flex gap-2 text-xs">
                {isNightHour && (
                  <span className="badge-pill bg-red-100 text-red-700">Night Window (High Risk)</span>
                )}
                {isWeekendDay && (
                  <span className="badge-pill bg-amber-100 text-amber-700">Weekend Period</span>
                )}
              </div>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assessment Date
                </label>
                <input
                  type="date"
                  name="date"
                  value={formData.date}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assessment Time (24h)
                </label>
                <input
                  type="time"
                  name="time"
                  value={formData.time}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white font-semibold text-sm rounded-lg transition-colors shadow-sm flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>Evaluating Spatio-Temporal Crime Probability...</span>
              </>
            ) : (
              <>
                <span>🔮</span> Run Calibrated Risk Prediction
              </>
            )}
          </button>
        </form>
      </div>

      {/* Prediction Output Results */}
      {predData && (
        <div className="card-gov p-6 sm:p-8 border-l-4 border-l-blue-600 space-y-6 animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Evaluation Assessment</p>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                Risk Classification: {predData.risk_level}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span className={`badge-pill text-sm px-3.5 py-1 ${
                predData.risk_level === 'High Risk' ? 'bg-red-100 text-red-700 border border-red-300' :
                predData.risk_level === 'Medium Risk' ? 'bg-amber-100 text-amber-700 border border-amber-300' :
                'bg-emerald-100 text-emerald-700 border border-emerald-300'
              }`}>
                {predData.risk_level}
              </span>
              {predData.alert && (
                <span className="badge-pill bg-red-600 text-white animate-pulse">
                  ALERT ACTIVE
                </span>
              )}
            </div>
          </div>

          {/* Probability Score Bar */}
          <div>
            <div className="flex justify-between items-baseline mb-2">
              <span className="text-sm font-semibold text-slate-700">Estimated Crime Likelihood</span>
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

          {/* Model Spatio-Temporal Factors */}
          {predData.features && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Nearest Hotspot</p>
                <p className="text-sm font-bold text-slate-800 mt-0.5">
                  {predData.features.distance_to_hotspot_km !== undefined ? `${predData.features.distance_to_hotspot_km} km` : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Crime Density</p>
                <p className="text-sm font-bold text-slate-800 mt-0.5">
                  {predData.features.crime_density_km2 !== undefined ? `${predData.features.crime_density_km2} / km²` : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Zone Score</p>
                <p className="text-sm font-bold text-slate-800 mt-0.5">
                  {predData.features.zone_risk_score !== undefined ? `${predData.features.zone_risk_score} / 100` : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Temporal Window</p>
                <p className="text-sm font-bold text-slate-800 mt-0.5">
                  {formData.time} ({isNightHour ? 'Night' : 'Daytime'})
                </p>
              </div>
            </div>
          )}

          {/* Crime Category Probabilities Breakdown */}
          {predData.crime_type_probabilities && (
            <div>
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Offense Type Propensity Distribution
              </h3>
              <div className="space-y-2">
                {Object.entries(predData.crime_type_probabilities).map(([crime, prob]) => {
                  const pct = Math.round(prob * 100);
                  return (
                    <div key={crime} className="flex items-center gap-3 text-xs">
                      <span className="w-28 font-medium text-slate-700 truncate">{crime}</span>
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

          {/* Actionable Safety Recommendations */}
          {predData.recommendations && predData.recommendations.length > 0 && (
            <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-lg">
              <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <span>🛡️</span> Public Safety Advisory & Instructions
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
                <p className="text-xs font-bold text-red-900">Elevated Crime Risk Detected</p>
                <p className="text-xs text-red-700 mt-0.5">
                  Prepare emergency protocols and review nearest emergency dispatch locations.
                </p>
              </div>
              <Link
                to="/emergency"
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors text-center whitespace-nowrap"
              >
                🚨 View Nearest Responders
              </Link>
            </div>
          )}

          {/* Disclaimer */}
          <p className="text-[11px] text-slate-400 italic pt-2 border-t border-slate-100">
            {result.disclaimer || '⚠️ Disclaimer: Crime predictions are statistical estimates based on historical data. Prediction ≠ Accusation. Use responsibly.'}
          </p>
        </div>
      )}
    </div>
  );
};

export default PredictionForm;
