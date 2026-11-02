import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import CrimeHeatmap from './CrimeHeatmap';
import CrimeCharts from './CrimeCharts';

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

const Dashboard = () => {
  const [statistics, setStatistics] = useState(null);
  const [modelInfo, setModelInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const [statsRes, modelRes] = await Promise.all([
        axios.get(`${API_URL}/statistics`).catch(() => null),
        axios.get(`${API_URL}/api/model-info`).catch(() => null),
      ]);

      if (statsRes?.data?.statistics) {
        setStatistics(statsRes.data.statistics);
      }
      if (modelRes?.data) {
        setModelInfo(modelRes.data);
      }
      setError(null);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
      setError('Unable to reach backend services. Please ensure the API is running.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="spinner mb-4"></div>
        <p className="text-sm font-medium text-slate-500">Initializing Public Safety Operations Center...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Top Banner / Hero */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 shadow-sm border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-900/60 border border-blue-700/50 text-blue-300 text-xs font-semibold mb-3">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Live Operational Readiness • v2.0
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
              AI-Based Crime Prediction & Emergency Response
            </h1>
            <p className="mt-2 text-slate-300 text-sm sm:text-base max-w-2xl leading-relaxed">
              Empowering law enforcement and citizens with verified spatio-temporal risk modeling, dynamic geofencing, and sub-second emergency response coordination.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/predict"
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold rounded-lg shadow-sm transition-all text-center flex items-center gap-2"
            >
              <span>🔮</span> Run Risk Prediction
            </Link>
            <Link
              to="/emergency"
              className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold rounded-lg shadow-sm transition-all text-center flex items-center gap-2"
            >
              <span>🆘</span> Emergency SOS
            </Link>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm flex items-center gap-2">
          <span>⚠️</span> {error}
        </div>
      )}

      {/* KPI Cards Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-gov p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Historical Crimes</p>
            <span className="text-lg">📁</span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2">
            {statistics?.total_crimes?.toLocaleString() || '40,160'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Multi-city official records</p>
        </div>

        <div className="card-gov p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Geofences</p>
            <span className="text-lg">🗺️</span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-amber-600 mt-2">
            {statistics?.high_risk_zones || '10'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Dynamic high-risk perimeters</p>
        </div>

        <div className="card-gov p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Case Clearance Rate</p>
            <span className="text-lg">🛡️</span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-emerald-600 mt-2">
            49.9%
          </p>
          <p className="text-xs text-slate-500 mt-1">Historical resolution metric</p>
        </div>

        <div className="card-gov p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">ML Model Engine</p>
            <span className="text-lg">⚙️</span>
          </div>
          <p className="text-lg sm:text-xl font-bold text-blue-700 mt-2 truncate">
            {modelInfo?.status || 'Loaded & Calibrated'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {modelInfo?.feature_count || 16} Pre-crime features
          </p>
        </div>
      </div>

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/predict"
          className="card-gov p-4 hover:border-blue-300 transition-all group cursor-pointer block"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-lg group-hover:bg-blue-600 group-hover:text-white transition-colors">
              📍
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                Crime Risk Prediction
              </h3>
              <p className="text-xs text-slate-500">Estimate spatio-temporal risk score</p>
            </div>
          </div>
        </Link>

        <Link
          to="/heatmap"
          className="card-gov p-4 hover:border-amber-300 transition-all group cursor-pointer block"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-lg group-hover:bg-amber-600 group-hover:text-white transition-colors">
              🗺️
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-amber-600 transition-colors">
                Interactive Heatmap
              </h3>
              <p className="text-xs text-slate-500">Explore crime density hotspots</p>
            </div>
          </div>
        </Link>

        <Link
          to="/emergency"
          className="card-gov p-4 hover:border-red-300 transition-all group cursor-pointer block"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 text-red-600 flex items-center justify-center font-bold text-lg group-hover:bg-red-600 group-hover:text-white transition-colors">
              🚨
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-red-600 transition-colors">
                Emergency Dispatch
              </h3>
              <p className="text-xs text-slate-500">Nearest police stations & contacts</p>
            </div>
          </div>
        </Link>

        <Link
          to="/analytics"
          className="card-gov p-4 hover:border-purple-300 transition-all group cursor-pointer block"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center font-bold text-lg group-hover:bg-purple-600 group-hover:text-white transition-colors">
              📊
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 group-hover:text-purple-600 transition-colors">
                Incident Analytics
              </h3>
              <p className="text-xs text-slate-500">Diurnal trends & diagnostics</p>
            </div>
          </div>
        </Link>
      </div>

      {/* Main Content Split: Hotspot Map Preview & Crime Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Heatmap Preview */}
        <div className="lg:col-span-2 card-gov p-6">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">National Crime Hotspots & Surveillance Zones</h2>
              <p className="text-xs text-slate-500">Live spatial monitoring across major Indian metropolitan centers</p>
            </div>
            <Link
              to="/heatmap"
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
            >
              Full Screen Map →
            </Link>
          </div>
          <div className="h-80 w-full overflow-hidden rounded-lg">
            <CrimeHeatmap />
          </div>
        </div>

        {/* Crime Type Distribution */}
        <div className="card-gov p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">Primary Incident Types</h2>
                <p className="text-xs text-slate-500">Major crime classifications</p>
              </div>
              <span className="badge-pill bg-slate-100 text-slate-600 text-xs">NCRB Aligned</span>
            </div>
            <div className="h-64">
              <CrimeCharts data={statistics?.crime_types} type="bar" />
            </div>
          </div>
          <Link
            to="/analytics"
            className="mt-4 block text-center py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg border border-slate-200 transition-colors"
          >
            Explore Complete Analytics & Trends →
          </Link>
        </div>
      </div>

      {/* Ethics and Safety Notice */}
      <div className="bg-slate-100 border border-slate-300 rounded-lg p-4 text-xs text-slate-600 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-base">⚖️</span>
          <span>
            <strong>Responsible AI Notice:</strong> Crime predictions represent statistical probability estimates based on historical patterns to assist with public safety planning. Prediction does not constitute legal proof or accusation.
          </span>
        </div>
        <Link
          to="/about"
          className="text-blue-600 hover:underline font-semibold whitespace-nowrap"
        >
          Read Policy & Ethics
        </Link>
      </div>
    </div>
  );
};

export default Dashboard;
