import React from 'react';
import { Link } from 'react-router-dom';

const About = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fadeIn pb-12">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 shadow-sm border border-slate-800">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-900/60 border border-blue-700/50 text-blue-300 text-xs font-semibold mb-3">
          <span className="w-2 h-2 rounded-full bg-blue-400"></span>
          Platform Architecture & Governance Documentation
        </div>
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
          About CrimeSafe AI Platform
        </h1>
        <p className="mt-2 text-slate-300 text-sm sm:text-base max-w-2xl leading-relaxed">
          An advanced public-safety analytics platform engineered for statistical crime risk estimation, dynamic spatial geofencing, and rapid emergency dispatch coordination.
        </p>
      </div>

      {/* 3 Core Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="card-gov p-6 border-t-4 border-t-blue-600">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xl mb-3">
            🤖
          </div>
          <h2 className="text-base font-bold text-slate-900 mb-1">Leak-Free Machine Learning</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Utilizes a calibrated Random Forest classifier trained exclusively on valid pre-crime spatio-temporal features. Excludes post-incident variables to prevent data leakage.
          </p>
        </div>

        <div className="card-gov p-6 border-t-4 border-t-amber-500">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-xl mb-3">
            🗺️
          </div>
          <h2 className="text-base font-bold text-slate-900 mb-1">Dynamic Geofenced Perimeters</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Continuously monitors high-intensity crime clusters across major Indian cities with proactive entry detection, density scoring, and spatial proximity decay.
          </p>
        </div>

        <div className="card-gov p-6 border-t-4 border-t-red-600">
          <div className="w-10 h-10 rounded-lg bg-red-50 text-red-600 flex items-center justify-center text-xl mb-3">
            🚨
          </div>
          <h2 className="text-base font-bold text-slate-900 mb-1">Emergency Dispatch Protocol</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Sub-second nearest police precinct discovery with calculated distances, verified station direct telephone lines, and one-touch integration with India&apos;s 112 system.
          </p>
        </div>
      </div>

      {/* Feature Engineering & Data Leakage Prevention */}
      <div className="card-gov p-6 sm:p-8 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-lg font-bold text-slate-900">
            Spatio-Temporal Feature Engineering vs Data Leakage
          </h2>
          <p className="text-xs text-slate-500">
            Methodological safeguards ensuring realistic, honest, and reproducible predictive capability.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-2">
            <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
              <span>✅</span> Approved Pre-Crime Features (Inference Inputs)
            </h3>
            <ul className="text-xs text-emerald-950 space-y-1.5 list-disc list-inside">
              <li><strong>Spatial Coordinates:</strong> Latitude, Longitude, and City encoding.</li>
              <li><strong>Cyclical Time Transforms:</strong> Sine and cosine harmonic transforms for Hour (0-23), Day of Week (0-6), and Month (1-12).</li>
              <li><strong>Temporal Vulnerability Flags:</strong> Late-night window indicators and weekend markers.</li>
              <li><strong>Hotspot Proximity:</strong> Geodesic distance (Haversine) to nearest high-intensity historical crime clusters.</li>
              <li><strong>Multi-Scale Spatial Density:</strong> Local historical incidents across 500m, 1km, 3km, and 5km radii.</li>
            </ul>
          </div>

          <div className="p-4 bg-red-50/70 border border-red-200 rounded-lg space-y-2">
            <h3 className="text-xs font-bold text-red-900 uppercase tracking-wider flex items-center gap-1.5">
              <span>🚫</span> Strictly Excluded Post-Crime Leakage Variables
            </h3>
            <ul className="text-xs text-red-950 space-y-1.5 list-disc list-inside">
              <li><strong>Police Deployed:</strong> Only known after units respond to a report.</li>
              <li><strong>Case Closed &amp; Date Closed:</strong> Outcome of lengthy legal proceedings.</li>
              <li><strong>Weapon Used / Recovered:</strong> Determined solely upon crime scene investigation.</li>
              <li><strong>Victim Age &amp; Gender:</strong> Identified only after an incident occurs.</li>
              <li><strong>Crime Description:</strong> Direct proxy for target label; causes 99.9% false accuracy if uncleaned.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* System Architecture */}
      <div className="card-gov p-6 sm:p-8 space-y-4">
        <h2 className="text-lg font-bold text-slate-900 pb-2 border-b border-slate-100">
          Full-Stack Technology Stack
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
            <p className="text-xs font-bold text-slate-900 mb-1">Frontend Layer</p>
            <p className="text-xs text-slate-600">
              React 18 SPA, React Router v6, Tailwind CSS GovTech Design System, React-Leaflet interactive cartography, Chart.js 4 visual intelligence.
            </p>
          </div>
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
            <p className="text-xs font-bold text-slate-900 mb-1">Backend REST API</p>
            <p className="text-xs text-slate-600">
              Python 3.11, Flask application server, secure multipart file streaming, Haversine geospatial proximity math, Shapely polygon collision detection.
            </p>
          </div>
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
            <p className="text-xs font-bold text-slate-900 mb-1">Machine Learning</p>
            <p className="text-xs text-slate-600">
              Scikit-Learn CalibratedClassifierCV, 100-estimator RandomForestClassifier, Stratified split validation, Sigmoid calibration, Joblib persistence.
            </p>
          </div>
        </div>
      </div>

      {/* Responsible AI Notice */}
      <div className="p-6 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
        <h2 className="text-sm font-bold text-amber-900 uppercase tracking-wider flex items-center gap-2">
          <span>⚖️</span> Responsible AI &amp; Ethical Governance Charter
        </h2>
        <p className="text-xs text-amber-950 leading-relaxed">
          <strong>Prediction ≠ Accusation:</strong> The predictions and visualizations presented in this system reflect statistical correlations within historical datasets for the sole purpose of public awareness, situational preparedness, and civic resource allocation. No individual, community, or demographic group is singled out, profiled, or presumed guilty. User geolocation queries are processed locally and anonymized in flight.
        </p>
      </div>

      {/* Quick Links */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
        <div className="text-xs text-slate-500">
          AI-Based Crime Prediction and Emergency Response System • Version 2.0
        </div>
        <div className="flex items-center gap-4 text-xs font-semibold text-blue-600">
          <Link to="/" className="hover:underline">Dashboard</Link>
          <Link to="/predict" className="hover:underline">Prediction</Link>
          <Link to="/heatmap" className="hover:underline">Heatmap</Link>
          <Link to="/emergency" className="hover:underline">Emergency</Link>
          <Link to="/analytics" className="hover:underline">Analytics</Link>
          <Link to="/admin" className="hover:underline">Admin</Link>
        </div>
      </div>
    </div>
  );
};

export default About;
