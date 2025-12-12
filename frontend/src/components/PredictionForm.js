import React, { useState } from 'react';
import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const PredictionForm = () => {
  const [formData, setFormData] = useState({
    latitude: '',
    longitude: '',
    hour: new Date().getHours(),
    day_of_week: new Date().getDay(),
    crime_type: 'THEFT',
  });

  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const crimeTypes = [
    'THEFT',
    'BATTERY',
    'CRIMINAL DAMAGE',
    'ASSAULT',
    'ROBBERY',
    'BURGLARY',
    'MOTOR VEHICLE THEFT',
    'DECEPTIVE PRACTICE',
    'NARCOTICS',
    'OTHER OFFENSE',
  ];

  const daysOfWeek = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const getCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setFormData({
            ...formData,
            latitude: position.coords.latitude.toFixed(6),
            longitude: position.coords.longitude.toFixed(6),
          });
        },
        (error) => {
          setError('Unable to get current location. Please enter manually.');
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

    try {
      const response = await axios.post(`${API_URL}/predict`, formData);
      
      if (response.data.success) {
        setPrediction(response.data.prediction);
      } else {
        setError('Prediction failed. Please try again.');
      }
    } catch (err) {
      setError('Failed to get prediction. Please ensure the backend is running and model is trained.');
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
          {/* Location Section */}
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
                placeholder="e.g., 41.8781"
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
                placeholder="e.g., -87.6298"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={getCurrentLocation}
            className="w-full md:w-auto px-6 py-2 bg-secondary text-white rounded-lg hover:bg-purple-700 transition-colors"
          >
            📍 Use My Current Location
          </button>

          {/* Time Section */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Hour of Day *
              </label>
              <select
                name="hour"
                value={formData.hour}
                onChange={handleInputChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              >
                {Array.from({ length: 24 }, (_, i) => (
                  <option key={i} value={i}>
                    {i}:00 ({i < 12 ? 'AM' : 'PM'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Day of Week *
              </label>
              <select
                name="day_of_week"
                value={formData.day_of_week}
                onChange={handleInputChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              >
                {daysOfWeek.map((day, index) => (
                  <option key={index} value={index}>
                    {day}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Crime Type */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Crime Type (Optional)
            </label>
            <select
              name="crime_type"
              value={formData.crime_type}
              onChange={handleInputChange}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
            >
              {crimeTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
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
            <h2 className="text-2xl font-bold mb-4 text-gray-800">Prediction Result</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <p className="text-sm text-gray-600 mb-2">Risk Level</p>
                <div className={`inline-block px-6 py-3 rounded-lg font-bold text-xl ${getRiskColor(prediction.risk_level)}`}>
                  {prediction.risk_level}
                </div>
              </div>

              <div>
                <p className="text-sm text-gray-600 mb-2">Crime Probability</p>
                <div className="text-3xl font-bold text-gray-800">
                  {(prediction.probability * 100).toFixed(2)}%
                </div>
              </div>
            </div>

            <div className="mt-6 p-4 bg-white rounded-lg">
              <h3 className="font-semibold mb-2">Location Details</h3>
              <p className="text-sm text-gray-600">
                Latitude: {prediction.location.latitude}, Longitude: {prediction.location.longitude}
              </p>
              <p className="text-sm text-gray-600">
                Time: {prediction.time.hour}:00, Day: {daysOfWeek[prediction.time.day_of_week]}
              </p>
            </div>

            {prediction.risk_level === 'High' && (
              <div className="mt-4 p-4 bg-red-50 border-l-4 border-red-400 rounded">
                <p className="text-sm text-red-700 font-semibold">
                  ⚠️ This area shows high crime risk. Exercise caution and consider using the Emergency Response feature.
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
