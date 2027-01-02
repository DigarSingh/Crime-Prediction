import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import { Skeleton } from './components/ui';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';

const JourneyViewer = lazy(() => import('./components/Journey').then(m => ({ default: m.JourneyViewer })));
const Dashboard = lazy(() => import('./components/Dashboard'));
const PredictionForm = lazy(() => import('./components/PredictionForm'));
const CrimeHeatmap = lazy(() => import('./components/CrimeHeatmap'));
const SafeCorridorPage = lazy(() => import('./components/SafeCorridorPage'));
const EmergencyResponse = lazy(() => import('./components/EmergencyResponse'));
const CrimeAnalytics = lazy(() => import('./components/CrimeAnalytics'));
const NCRBIntelligence = lazy(() => import('./components/NCRBIntelligence'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));
const About = lazy(() => import('./components/About'));
const AccountPlaces = lazy(() => import('./components/AccountPlaces'));
const Privacy = lazy(() => import('./components/Privacy'));
const TrustedContacts = lazy(() => import('./components/TrustedContacts'));

function PageFallback() {
  return (
    <div className="space-y-4 py-4" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-80 w-full" />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
          <ErrorBoundary>
            <Router basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
              <Layout>
                <Suspense fallback={<PageFallback />}>
                  <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/predict" element={<PredictionForm />} />
                    <Route path="/heatmap" element={<CrimeHeatmap fullPage={true} />} />
                    <Route path="/journey" element={<JourneyViewer />} />
                    <Route path="/safe-route" element={<SafeCorridorPage />} />
                    <Route path="/emergency" element={<EmergencyResponse />} />
                    <Route path="/account" element={<AccountPlaces />} />
                    <Route path="/privacy" element={<Privacy />} />
                    <Route path="/delete-account" element={<Privacy removal />} />
                    <Route path="/contacts" element={<TrustedContacts />} />
                    <Route path="/analytics" element={<CrimeAnalytics />} />
                    <Route path="/ncrb" element={<NCRBIntelligence />} />
                    <Route path="/admin" element={import.meta.env.MODE === 'pages'
                      ? <a className="text-accent underline" href="https://crime-prediction-india.vercel.app/admin">Open the secure admin console</a>
                      : <AdminPanel />} />
                    <Route path="/about" element={<About />} />
                    <Route path="*" element={<Dashboard />} />
                  </Routes>
                </Suspense>
              </Layout>
            </Router>
          </ErrorBoundary>
        </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
