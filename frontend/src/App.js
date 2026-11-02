import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import PredictionForm from './components/PredictionForm';
import CrimeHeatmap from './components/CrimeHeatmap';
import EmergencyResponse from './components/EmergencyResponse';
import CrimeAnalytics from './components/CrimeAnalytics';
import AdminPanel from './components/AdminPanel';
import About from './components/About';
import './App.css';

function AppContent() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleSOSClick = () => {
    navigate('/emergency');
    setMobileMenuOpen(false);
    window.dispatchEvent(new CustomEvent('sosTriggered'));
  };

  const navLinks = [
    { path: '/', label: 'Dashboard', icon: '📊' },
    { path: '/predict', label: 'Prediction', icon: '🔮' },
    { path: '/heatmap', label: 'Heatmap', icon: '🗺️' },
    { path: '/emergency', label: 'Emergency', icon: '🚨' },
    { path: '/analytics', label: 'Analytics', icon: '📈' },
    { path: '/admin', label: 'Admin', icon: '⚙️' },
    { path: '/about', label: 'About', icon: 'ℹ️' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900 font-sans">
      {/* Top Navigation Bar */}
      <nav className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-50 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo and Brand */}
            <div className="flex items-center gap-6">
              <Link
                to="/"
                className="flex items-center gap-2.5 text-white hover:text-blue-300 transition-colors"
                onClick={() => setMobileMenuOpen(false)}
              >
                <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white font-extrabold text-lg shadow-sm">
                  🛡️
                </div>
                <div className="leading-tight">
                  <span className="font-extrabold text-base tracking-tight block">CrimeSafe AI</span>
                  <span className="text-[10px] text-blue-300 font-semibold tracking-wider uppercase block">
                    Public Safety Platform
                  </span>
                </div>
              </Link>

              {/* Desktop Nav Links */}
              <div className="hidden lg:flex items-center space-x-1">
                {navLinks.map((item) => {
                  const isActive = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <span className="text-xs">{item.icon}</span>
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Right Action: SOS Button and Mobile Hamburger */}
            <div className="flex items-center gap-3">
              <button
                onClick={handleSOSClick}
                className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg shadow-sm transition-all transform hover:scale-[1.02] flex items-center gap-1.5 border border-red-500"
              >
                <span className="animate-pulse">🆘</span>
                <span className="hidden sm:inline">EMERGENCY</span> SOS
              </button>

              {/* Mobile Menu Toggle Button */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus:outline-none"
                aria-label="Toggle navigation"
              >
                {mobileMenuOpen ? (
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-slate-900 border-t border-slate-800 px-4 pt-2 pb-4 space-y-1 animate-fadeIn">
            {navLinks.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="text-base">{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </nav>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/predict" element={<PredictionForm />} />
          <Route path="/heatmap" element={<CrimeHeatmap fullPage={true} />} />
          <Route path="/emergency" element={<EmergencyResponse />} />
          <Route path="/analytics" element={<CrimeAnalytics />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="/about" element={<About />} />
        </Routes>
      </main>

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-400 border-t border-slate-800 mt-auto text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-base">🛡️</span>
              <span className="font-semibold text-slate-200">
                AI-Based Crime Prediction and Emergency Response System
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 text-slate-400">
              <Link to="/" className="hover:text-slate-200 transition-colors">Dashboard</Link>
              <Link to="/predict" className="hover:text-slate-200 transition-colors">Prediction</Link>
              <Link to="/heatmap" className="hover:text-slate-200 transition-colors">Heatmap</Link>
              <Link to="/emergency" className="hover:text-slate-200 transition-colors">Emergency</Link>
              <Link to="/analytics" className="hover:text-slate-200 transition-colors">Analytics</Link>
              <Link to="/admin" className="hover:text-slate-200 transition-colors">Admin</Link>
              <Link to="/about" className="hover:text-slate-200 transition-colors">About & Ethics</Link>
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-400">
            <p>
              &copy; {new Date().getFullYear()} National Crime Intelligence & Public Safety Platform. All rights reserved.
            </p>
            <p className="text-slate-400">
              Responsible AI • Statistical Modeling • Emergency Dial 112
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}

export default App;
