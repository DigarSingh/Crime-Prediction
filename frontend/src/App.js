import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useNavigate } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import PredictionForm from './components/PredictionForm';
import EmergencyResponse from './components/EmergencyResponse';
import About from './components/About';
import './App.css';

function AppContent() {
  const [activePage, setActivePage] = useState('dashboard');
  const navigate = useNavigate();

  const handleSOSClick = () => {
    setActivePage('emergency');
    navigate('/emergency');
    // Trigger a custom event that the EmergencyResponse component can listen to
    window.dispatchEvent(new CustomEvent('sosTriggered'));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Navigation Bar */}
      <nav className="bg-white shadow-lg">
        <div className="px-4 mx-auto max-w-7xl sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <div className="flex items-center flex-shrink-0">
                <span className="text-2xl font-bold text-primary">🚨 CrimeSafe AI</span>
              </div>3
              <div className="hidden sm:ml-6 sm:flex sm:space-x-8">
                <Link
                  to="/"
                  className={`${activePage === 'dashboard'
                    ? 'border-primary text-gray-900'
                    : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
                    } inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors`}
                  onClick={() => setActivePage('dashboard')}
                >
                  Dashboard
                </Link>
                <Link
                  to="/predict"
                  className={`${activePage === 'predict'
                    ? 'border-primary text-gray-900'
                    : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
                    } inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors`}
                  onClick={() => setActivePage('predict')}
                >
                  Crime Prediction
                </Link>
                <Link
                  to="/emergency"
                  className={`${activePage === 'emergency'
                    ? 'border-primary text-gray-900'
                    : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
                    } inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors`}
                  onClick={() => setActivePage('emergency')}
                >
                  Emergency Response
                </Link>
                <Link
                  to="/about"
                  className={`${activePage === 'about'
                    ? 'border-primary text-gray-900'
                    : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
                    } inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors`}
                  onClick={() => setActivePage('about')}
                >
                  About
                </Link>
              </div>
            </div>
            <div className="flex items-center">
              <button
                onClick={handleSOSClick}
                className="px-4 py-2 font-semibold text-white transition-colors transform rounded-lg bg-danger hover:bg-red-700 hover:scale-105"
              >
                🆘 SOS
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="py-6 mx-auto max-w-7xl sm:px-6 lg:px-8">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/predict" element={<PredictionForm />} />
          <Route path="/emergency" element={<EmergencyResponse />} />
          <Route path="/about" element={<About />} />
        </Routes>
      </main>

      {/* Footer */}
      <footer className="mt-12 bg-white shadow-lg">
        <div className="px-4 py-6 mx-auto max-w-7xl sm:px-6 lg:px-8">
          <p className="text-sm text-center text-gray-500">
            AI-Based Crime Prediction and Emergency Response System Made with by Sanket khajuria .
          </p>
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
