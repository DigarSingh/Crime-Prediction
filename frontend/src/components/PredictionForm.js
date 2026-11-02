import React, { useState } from 'react';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const PredictionForm = () => {
  const [formData, setFormData] = useState({
    location: '',
    latitude: '',
    longitude: '',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().slice(0, 5),
  });

  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const getCurrentLocation = () => {
    if (navigator.geolocation) {
      setLoading(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setFormData({
            ...formData,
            location: 'Current Location',
            latitude: position.coords.latitude.toFixed(6),
            longitude: position.coords.longitude.toFixed(6),
          });
          setLoading(false);
        },
        (error) => {
          setError('Unable to get current location. Please enter manually.');
          setLoading(false);
        }
      );
    } else {
      setError('Geolocation is not supported by your browser.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setPrediction(null);

    try {
      // Use v2.0 endpoint with enhanced data
      const requestData = {
        location: formData.location || `${formData.latitude}, ${formData.longitude}`,
        latitude: parseFloat(formData.latitude),
        longitude: parseFloat(formData.longitude),
        date: formData.date,
        time: formData.time
      };

      console.log('Sending request:', requestData);

      const response = await axios.post(`${API_URL}/predict-crime`, requestData);

      console.log('Received response:', response.data);

      // Handle v2.0 response format
      setPrediction(response.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to get prediction. Please ensure the backend is running.');
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  };

  const getRiskColor = (level) => {
    switch (level) {
      case 'Low':
        return 'text-green-600 bg-green-100';
      case 'Medium':
        return 'text-yellow-600 bg-yellow-100';
      case 'High':
        return 'text-red-600 bg-red-100';
      default:
        return 'text-gray-600 bg-gray-100';
    }
  };

  return (
    <div className="max-w-4xl mx-auto animate-fadeIn">
      <div className="bg-white rounded-lg shadow-lg p-8">
        <h1 className="text-3xl font-bold mb-6 text-gray-800">Crime Risk Prediction</h1>
        <p className="text-gray-600 mb-8">
          Enter location details to predict crime probability using our AI model.
        </p>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Location Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Location Name
            </label>
            <input
              type="text"
              name="location"
              value={formData.location}
              onChange={handleInputChange}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              placeholder="e.g., Mumbai, India or Current Location"
            />
          </div>

          {/* Location Coordinates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Latitude *
              </label>
              <input
                type="number"
                name="latitude"
                value={formData.latitude}
                onChange={handleInputChange}
                step="0.000001"
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
                placeholder="e.g., 19.0760"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Longitude *
              </label>
              <input
                type="number"
                name="longitude"
                value={formData.longitude}
                onChange={handleInputChange}
                step="0.000001"
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
                placeholder="e.g., 72.8777"
              />
            </div>
          </div>

          {/* Get Current Location Button */}
          <button
            type="button"
            onClick={getCurrentLocation}
            className="w-full px-4 py-2 text-sm font-medium text-primary bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
          >
            📍 Use Current Location
          </button>

          {/* Date and Time */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Date *
              </label>
              <input
                type="date"
                name="date"
                value={formData.date}
                onChange={handleInputChange}
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Time *
              </label>
              <input
                type="time"
                name="time"
                value={formData.time}
                onChange={handleInputChange}
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              />
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border-l-4 border-red-400 p-4">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-primary text-white py-3 px-6 rounded-lg font-semibold hover:bg-blue-800 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {loading ? (
              <span className="flex items-center justify-center">
                <div className="spinner mr-2"></div>
                Predicting...
              </span>
            ) : (
              '🔮 Predict Crime Risk'
            )}
          </button>
        </form>

        {/* Prediction Result */}
        {prediction && (
          <div className="mt-8 p-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg border-2 border-primary animate-fadeIn">
            <h2 className="text-2xl font-bold mb-4 text-gray-800">🎯 Prediction Result</h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <p className="text-sm text-gray-600 mb-2">Risk Level</p>
                <div className={`inline-block px-6 py-3 rounded-lg font-bold text-xl ${getRiskColor(prediction.risk_level)}`}>
                  {prediction.risk_level || 'Unknown'}
                </div>
              </div>

              <div>
                <p className="text-sm text-gray-600 mb-2">Crime Probability</p>
                <div className="text-3xl font-bold text-gray-800">
                  {((prediction.crime_probability || 0) * 100).toFixed(2)}%
                </div>
              </div>

              <div>
                <p className="text-sm text-gray-600 mb-2">Confidence</p>
                <div className="text-2xl font-bold text-indigo-600">
                  {((prediction.confidence || 0) * 100).toFixed(1)}%
                </div>
              </div>
            </div>

            {/* Real-time Impact Scores (v2.0 Feature) */}
            {prediction.realtime_impact && (
              <div className="mt-6 p-4 bg-white rounded-lg shadow">
                <h3 className="font-semibold mb-3 flex items-center">
                  <span className="mr-2">📊</span> Real-time Risk Factors
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="text-center p-3 bg-blue-50 rounded">
                    <p className="text-xs text-gray-600">ML Base</p>
                    <p className="text-lg font-bold text-blue-600">{((prediction.realtime_impact.ml_base_score || 0) * 100).toFixed(0)}%</p>
                  </div>
                  {prediction.realtime_impact.weather_factor !== undefined && (
                    <div className="text-center p-3 bg-green-50 rounded">
                      <p className="text-xs text-gray-600">Weather</p>
                      <p className="text-lg font-bold text-green-600">{prediction.realtime_impact.weather_factor > 0 ? '+' : ''}{(prediction.realtime_impact.weather_factor * 100).toFixed(0)}%</p>
                    </div>
                  )}
                  {prediction.realtime_impact.event_factor !== undefined && (
                    <div className="text-center p-3 bg-yellow-50 rounded">
                      <p className="text-xs text-gray-600">Events</p>
                      <p className="text-lg font-bold text-yellow-600">+{(prediction.realtime_impact.event_factor * 100).toFixed(0)}%</p>
                    </div>
                  )}
                  {prediction.realtime_impact.news_factor !== undefined && (
                    <div className="text-center p-3 bg-purple-50 rounded">
                      <p className="text-xs text-gray-600">News</p>
                      <p className="text-lg font-bold text-purple-600">+{(prediction.realtime_impact.news_factor * 100).toFixed(0)}%</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Contextual Data (Weather, Events, News) */}
            {prediction.contextual_data && (
              <div className="mt-6 space-y-4">
                {/* Weather Data */}
                {prediction.contextual_data.weather && (
                  <div className="p-4 bg-blue-50 rounded-lg">
                    <h3 className="font-semibold mb-2 flex items-center">
                      <span className="mr-2">🌤️</span> Current Weather
                    </h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                      <div>
                        <p className="text-gray-600">Temperature</p>
                        <p className="font-semibold">{prediction.contextual_data.weather.temperature}°C</p>
                      </div>
                      <div>
                        <p className="text-gray-600">Condition</p>
                        <p className="font-semibold capitalize">{prediction.contextual_data.weather.description || prediction.contextual_data.weather.conditions}</p>
                      </div>
                      <div>
                        <p className="text-gray-600">Humidity</p>
                        <p className="font-semibold">{prediction.contextual_data.weather.humidity}%</p>
                      </div>
                      <div>
                        <p className="text-gray-600">Impact</p>
                        <p className="font-semibold text-blue-600">{prediction.contextual_data.weather.impact_score || prediction.contextual_data.weather.impact}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Events Data */}
                {prediction.contextual_data.events && prediction.contextual_data.events.length > 0 && (
                  <div className="p-4 bg-yellow-50 rounded-lg">
                    <h3 className="font-semibold mb-2 flex items-center">
                      <span className="mr-2">🎉</span> Nearby Events ({prediction.contextual_data.events.length})
                    </h3>
                    <div className="space-y-2 max-h-32 overflow-y-auto">
                      {prediction.contextual_data.events.slice(0, 3).map((event, idx) => (
                        <div key={idx} className="text-sm p-2 bg-white rounded">
                          <p className="font-semibold">{event.name}</p>
                          <p className="text-gray-600 text-xs">
                            {event.date && `Date: ${event.date}`}
                            {event.distance_km && ` | Distance: ${event.distance_km}km`}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* News Data */}
                {prediction.contextual_data.news && prediction.contextual_data.news.length > 0 && (
                  <div className="p-4 bg-purple-50 rounded-lg">
                    <h3 className="font-semibold mb-2 flex items-center">
                      <span className="mr-2">📰</span> Recent Crime News ({prediction.contextual_data.news.length})
                    </h3>
                    <div className="space-y-2 max-h-32 overflow-y-auto">
                      {prediction.contextual_data.news.slice(0, 3).map((article, idx) => (
                        <div key={idx} className="text-sm p-2 bg-white rounded">
                          <p className="font-semibold line-clamp-1">{article.title}</p>
                          <p className="text-gray-600 text-xs">
                            {article.source && `${article.source}`}
                            {article.published_at && ` | ${new Date(article.published_at).toLocaleDateString()}`}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Crime Type Breakdown */}
            {prediction.crime_types && (
              <div className="mt-6 p-4 bg-white rounded-lg shadow">
                <h3 className="font-semibold mb-3">🔍 Crime Type Probabilities</h3>
                <div className="space-y-2">
                  {Object.entries(prediction.crime_types)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 5)
                    .map(([type, prob]) => (
                      <div key={type} className="flex items-center">
                        <span className="text-sm w-32">{type}</span>
                        <div className="flex-1 bg-gray-200 rounded-full h-2 ml-2">
                          <div
                            className="bg-primary h-2 rounded-full"
                            style={{ width: `${prob * 100}%` }}
                          ></div>
                        </div>
                        <span className="ml-2 text-sm font-semibold">{(prob * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Location Details */}
            <div className="mt-6 p-4 bg-white rounded-lg shadow">
              <h3 className="font-semibold mb-2">📍 Prediction Details</h3>
              <div className="text-sm text-gray-600 space-y-1">
                <p><strong>Location:</strong> {formData.location || `${formData.latitude}, ${formData.longitude}`}</p>
                <p><strong>Coordinates:</strong> {formData.latitude}, {formData.longitude}</p>
                <p><strong>Date & Time:</strong> {formData.date} at {formData.time}</p>
              </div>
            </div>

            {/* High Risk Warning */}
            {(prediction.risk_level === 'High' || prediction.risk_level === 'Extreme') && (
              <div className="mt-4 p-4 bg-red-50 border-l-4 border-red-400 rounded">
                <p className="text-sm text-red-700 font-semibold">
                  ⚠️ This area shows high crime risk. Exercise caution and consider using the Emergency Response feature.
                </p>
              </div>
            )}

            {/* Geofence Alert */}
            {prediction.geofence_alert && prediction.geofence_alert.in_zone && (
              <div className="mt-4 p-4 bg-orange-50 border-l-4 border-orange-400 rounded">
                <p className="text-sm text-orange-700 font-semibold">
                  🚨 GEOFENCE ALERT: This location is in a monitored high-risk zone!
                </p>
                <p className="text-xs text-orange-600 mt-1">
                  Zone: {prediction.geofence_alert.zone_name} | Risk Level: {prediction.geofence_alert.risk_level}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PredictionForm;
