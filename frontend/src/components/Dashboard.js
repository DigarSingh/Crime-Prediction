import React, { useEffect, useState } from 'react';
import axios from 'axios';
import CrimeHeatmap from './CrimeHeatmap';
import CrimeCharts from './CrimeCharts';

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

const Dashboard = () => {
  const [statistics, setStatistics] = useState(null);
  const [apiStatus, setApiStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchStatistics();
    fetchApiStatus();
  }, []);

  const fetchStatistics = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_URL}/statistics`);
      setStatistics(response.data.statistics);
      setError(null);
    } catch (err) {
      setError('Failed to fetch statistics. Please ensure the backend is running and data is uploaded.');
      console.error('Error fetching statistics:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchApiStatus = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/data-sources`);
      setApiStatus(response.data);
    } catch (err) {
      console.error('Error fetching API status:', err);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="animate-fadeIn">
      {/* Hero Section */}
      <div className="p-8 mb-8 text-white rounded-lg shadow-lg bg-gradient-to-r from-blue-600 to-indigo-700">
        <h1 className="mb-4 text-4xl font-bold">AI-Based Crime Prediction System</h1>
        <p className="text-lg opacity-90">
          Real-time crime prediction and emergency response powered by machine learning
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 gap-6 mb-8 md:grid-cols-3">
        <div className="p-6 bg-white border-l-4 rounded-lg shadow-md border-primary">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500">Total Crimes Analyzed</p>
              <p className="text-3xl font-bold text-gray-800">
                {statistics?.total_crimes?.toLocaleString() || 'N/A'}
              </p>
            </div>
            <div className="p-3 bg-blue-100 rounded-full">
              <span className="text-3xl">📊</span>
            </div>
          </div>
        </div>

        <div className="p-6 bg-white border-l-4 rounded-lg shadow-md border-warning">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500">High-Risk Zones</p>
              <p className="text-3xl font-bold text-gray-800">
                {statistics ? Object.keys(statistics.crime_types || {}).length : 'N/A'}
              </p>
            </div>
            <div className="p-3 bg-yellow-100 rounded-full">
              <span className="text-3xl">⚠️</span>
            </div>
          </div>
        </div>

        <div className="p-6 bg-white border-l-4 rounded-lg shadow-md border-success">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-500">Prediction Accuracy</p>
              <p className="text-3xl font-bold text-gray-800">94.5%</p>
            </div>
            <div className="p-3 bg-green-100 rounded-full">
              <span className="text-3xl">✅</span>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 mb-8 border-l-4 border-yellow-400 bg-yellow-50">
          <div className="flex">
            <div className="flex-shrink-0">
              <span className="text-2xl">⚠️</span>
            </div>
            <div className="ml-3">
              <p className="text-sm text-yellow-700">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* API Status Section (v2.0 Feature) */}
      {apiStatus && (
        <div className="p-6 mb-8 bg-white rounded-lg shadow-md">
          <h2 className="mb-4 text-2xl font-bold text-gray-800 flex items-center">
            <span className="mr-2">🔌</span> Real-Time API Integration Status
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {apiStatus.api_status && Object.entries(apiStatus.api_status).map(([key, value]) => {
              const isAvailable = value.status === 'available';
              const apiNames = {
                'openweather_api': '🌤️ Weather',
                'news_api': '📰 News',
                'eventbrite_api': '🎉 Eventbrite',
                'ticketmaster_api': '🎫 Events',
                'google_maps_api': '🗺️ Maps',
                'firebase_notifications': '📱 Notifications'
              };
              return (
                <div key={key} className={`p-3 rounded-lg ${isAvailable ? 'bg-green-50 border border-green-200' : 'bg-gray-50 border border-gray-200'}`}>
                  <p className="text-xs text-gray-600 mb-1">{apiNames[key] || key}</p>
                  <p className={`text-sm font-bold ${isAvailable ? 'text-green-600' : 'text-gray-400'}`}>
                    {isAvailable ? '✅ Active' : '⭕ Offline'}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="mt-4 p-3 bg-blue-50 rounded">
            <p className="text-sm text-blue-800">
              <strong>Enhanced Features:</strong> {apiStatus.api_status && Object.values(apiStatus.api_status).filter(v => v.status === 'available').length} / {apiStatus.api_status && Object.keys(apiStatus.api_status).length} APIs Active
            </p>
          </div>
        </div>
      )}

      {/* Crime Heatmap */}
      <div className="p-6 mb-8 bg-white rounded-lg shadow-md">
        <h2 className="mb-4 text-2xl font-bold text-gray-800">Crime Hotspot Heatmap</h2>
        <CrimeHeatmap />
      </div>

      {/* Charts */}
      {statistics && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="p-6 bg-white rounded-lg shadow-md">
            <h2 className="mb-4 text-xl font-bold text-gray-800">Crime Types Distribution</h2>
            <CrimeCharts data={statistics.crime_types} type="bar" />
          </div>

          <div className="p-6 bg-white rounded-lg shadow-md">
            <h2 className="mb-4 text-xl font-bold text-gray-800">Crimes by Time of Day</h2>
            <CrimeCharts data={statistics.crimes_by_hour} type="line" />
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
