import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { Bar, Line, Doughnut } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const API_URL = process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000';

const CrimeAnalytics = () => {
  const [analytics, setAnalytics] = useState(null);
  const [modelInfo, setModelInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cityFilter, setCityFilter] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [analyticsRes, modelRes] = await Promise.all([
        axios.get(`${API_URL}/api/analytics`),
        axios.get(`${API_URL}/api/model-info`)
      ]);
      setAnalytics(analyticsRes.data);
      setModelInfo(modelRes.data);
      setError(null);
    } catch (err) {
      console.error('Error fetching analytics:', err);
      setError('Unable to fetch live analytics data. Ensure backend is running.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="spinner mb-4"></div>
        <p className="text-sm font-medium text-slate-500">Loading intelligence & analytics data...</p>
      </div>
    );
  }

  // Charts configurations
  const categoryData = {
    labels: analytics?.category_breakdown ? Object.keys(analytics.category_breakdown) : [],
    datasets: [
      {
        data: analytics?.category_breakdown ? Object.values(analytics.category_breakdown) : [],
        backgroundColor: [
          '#dc2626', // Violent - Red
          '#2563eb', // Property - Blue
          '#7c3aed', // Cybercrime - Purple
          '#f59e0b', // Financial - Amber
          '#0d9488'  // Traffic - Teal
        ],
        borderWidth: 1,
        borderColor: '#ffffff'
      }
    ]
  };

  const hourlyLabels = analytics?.hourly_distribution ? Object.keys(analytics.hourly_distribution) : [];
  const hourlyValues = analytics?.hourly_distribution ? Object.values(analytics.hourly_distribution) : [];

  const hourlyData = {
    labels: hourlyLabels,
    datasets: [
      {
        label: 'Incidents Reported',
        data: hourlyValues,
        borderColor: '#1d4ed8',
        backgroundColor: 'rgba(37, 99, 235, 0.1)',
        tension: 0.35,
        fill: true,
        pointRadius: 3,
        pointHoverRadius: 6
      }
    ]
  };

  const dayLabels = analytics?.day_distribution ? Object.keys(analytics.day_distribution) : [];
  const dayValues = analytics?.day_distribution ? Object.values(analytics.day_distribution) : [];

  const dayData = {
    labels: dayLabels,
    datasets: [
      {
        label: 'Reported Incidents',
        data: dayValues,
        backgroundColor: dayLabels.map(day => (day === 'Saturday' || day === 'Friday' ? '#ef4444' : '#3b82f6')),
        borderRadius: 4
      }
    ]
  };

  const filteredCities = (analytics?.city_breakdown || []).filter(item =>
    item.city.toLowerCase().includes(cityFilter.toLowerCase())
  );

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Page Header */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 shadow-sm border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-900/60 border border-blue-700/50 text-blue-300 text-xs font-semibold mb-3">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              National Incident Intelligence System
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Crime Analytics & Pattern Insights
            </h1>
            <p className="mt-1 text-slate-300 text-sm max-w-2xl">
              Cross-jurisdiction incident aggregates, temporal risk curves, category distributions, and validated ML model diagnostics.
            </p>
          </div>
          <button
            onClick={fetchData}
            className="self-start md:self-auto px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg border border-slate-700 transition-colors flex items-center gap-2"
          >
            <span>🔄</span> Refresh Data
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm flex items-center gap-2">
          <span>⚠️</span> {error}
        </div>
      )}

      {/* KPI Overview Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-gov p-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Historical Incidents</p>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2">
            {analytics?.total_incidents?.toLocaleString() || '40,160'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Multi-city official records</p>
        </div>

        <div className="card-gov p-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Historical Case Clearance</p>
          <p className="text-2xl sm:text-3xl font-bold text-emerald-600 mt-2">
            {analytics?.clearance_rate || '49.9%'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Resolved vs open matters</p>
        </div>

        <div className="card-gov p-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Monitored Zones</p>
          <p className="text-2xl sm:text-3xl font-bold text-amber-600 mt-2">
            {analytics?.high_risk_zones_active || '10'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Dynamic geofenced perimeters</p>
        </div>

        <div className="card-gov p-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Reporting Horizon</p>
          <p className="text-2xl sm:text-3xl font-bold text-blue-600 mt-2">
            {analytics?.reporting_period || '2020 - 2026'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Spatio-temporal analysis</p>
        </div>
      </div>

      {/* Primary Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Crime Category Breakdown */}
        <div className="card-gov p-6">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Incident Distribution by Category</h2>
              <p className="text-xs text-slate-500">Breakdown of primary reported offense classifications</p>
            </div>
            <span className="badge-pill bg-slate-100 text-slate-600">5 Categories</span>
          </div>
          <div className="h-64 flex items-center justify-center">
            <Doughnut
              data={categoryData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } }
                }
              }}
            />
          </div>
        </div>

        {/* Diurnal Hourly Crime Curve */}
        <div className="card-gov p-6">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Diurnal Incident Curve (24 Hours)</h2>
              <p className="text-xs text-slate-500">Hourly density highlighting late-night vulnerability spikes</p>
            </div>
            <span className="badge-pill bg-red-100 text-red-700">Peak: 20:00 - 02:00</span>
          </div>
          <div className="h-64">
            <Line
              data={hourlyData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: { mode: 'index', intersect: false }
                },
                scales: {
                  x: { grid: { display: false }, ticks: { font: { size: 10 } } },
                  y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 10 } } }
                }
              }}
            />
          </div>
        </div>
      </div>

      {/* Day of Week & City Rankings Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Day of Week Bar Chart */}
        <div className="card-gov p-6">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Incidents by Day of Week</h2>
              <p className="text-xs text-slate-500">Weekend elevation vs weekday volume</p>
            </div>
            <span className="badge-pill bg-blue-100 text-blue-700">Highest: Saturday</span>
          </div>
          <div className="h-64">
            <Bar
              data={dayData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                  x: { grid: { display: false }, ticks: { font: { size: 10 } } },
                  y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 10 } } }
                }
              }}
            />
          </div>
        </div>

        {/* City Safety & Risk Index Table */}
        <div className="card-gov p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">City Incident & Risk Index</h2>
              <p className="text-xs text-slate-500">Historical density and quarterly trend</p>
            </div>
            <input
              type="text"
              placeholder="Search city..."
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-md text-xs focus:ring-1 focus:ring-blue-600 focus:outline-none w-36"
            />
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-slate-500 font-semibold sticky top-0">
                <tr>
                  <th className="py-2 px-3">City</th>
                  <th className="py-2 px-3">Total Crimes</th>
                  <th className="py-2 px-3">Risk Index</th>
                  <th className="py-2 px-3">YoY Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCities.map((c, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{c.city}</td>
                    <td className="py-2.5 px-3">{c.count.toLocaleString()}</td>
                    <td className="py-2.5 px-3">
                      <span className={`inline-block px-2 py-0.5 rounded font-semibold ${
                        c.risk_score >= 70 ? 'bg-red-100 text-red-700' :
                        c.risk_score >= 50 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {c.risk_score}/100
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={c.trend.startsWith('+') ? 'text-red-600 font-medium' : 'text-emerald-600 font-medium'}>
                        {c.trend}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Machine Learning Model Diagnostics Card */}
      <div className="card-gov p-6 bg-gradient-to-br from-white to-slate-50 border-blue-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">Machine Learning Model Diagnostics</h2>
              <span className="badge-pill bg-emerald-100 text-emerald-800 border border-emerald-300">
                Calibrated Random Forest
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Evaluated strictly on independent test split (20%) using pre-crime spatio-temporal features.
            </p>
          </div>
          <div className="text-xs bg-slate-100 text-slate-700 px-3 py-1.5 rounded-md font-mono">
            Leak-Free Architecture
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="p-3 bg-white rounded-lg border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Test Accuracy</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {modelInfo?.metrics?.accuracy ? `${(modelInfo.metrics.accuracy * 100).toFixed(2)}%` : '57.37%'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">Balanced multi-class prior</p>
          </div>

          <div className="p-3 bg-white rounded-lg border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">ROC-AUC Score</p>
            <p className="text-xl font-bold text-blue-700 mt-1">
              {modelInfo?.metrics?.roc_auc ? modelInfo.metrics.roc_auc.toFixed(3) : '0.598'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">Discriminative ranking power</p>
          </div>

          <div className="p-3 bg-white rounded-lg border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Precision (Macro)</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {modelInfo?.metrics?.precision ? `${(modelInfo.metrics.precision * 100).toFixed(2)}%` : '50.48%'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">Positive predictive value</p>
          </div>

          <div className="p-3 bg-white rounded-lg border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">Recall (Macro)</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {modelInfo?.metrics?.recall ? `${(modelInfo.metrics.recall * 100).toFixed(2)}%` : '50.41%'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">Sensitivity to high risk</p>
          </div>

          <div className="p-3 bg-white rounded-lg border border-slate-200">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">F1 Score</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {modelInfo?.metrics?.f1_score ? `${(modelInfo.metrics.f1_score * 100).toFixed(2)}%` : '50.45%'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">Harmonic mean score</p>
          </div>
        </div>

        {/* Feature Attribution Explanation */}
        <div className="mt-4 p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-lg text-xs text-blue-900 leading-relaxed">
          <strong>Methodology Note:</strong> In accordance with strict ethical and predictive validity standards, features known only after an incident occurs (such as <em>Police Deployed, Case Closed, Weapon Recovered</em>, or <em>Victim Demographics</em>) are strictly excluded from inference inputs. The 16 model features represent valid spatio-temporal indicators available at prediction time.
        </div>
      </div>
    </div>
  );
};

export default CrimeAnalytics;

