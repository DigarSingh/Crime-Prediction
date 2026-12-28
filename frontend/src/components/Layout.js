import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BookOpen,
  Compass,
  Landmark,
  Map,
  Menu,
  Moon,
  PhoneCall,
  Route,
  Settings2,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';

const NAV_ITEMS = [
  { path: '/', label: 'Overview', icon: Activity },
  { path: '/predict', label: 'Risk Prediction', icon: Compass },
  { path: '/heatmap', label: 'Hotspot Map', icon: Map },
  { path: '/safe-route', label: 'Safe Route', icon: Route },
  { path: '/emergency', label: 'Emergency', icon: PhoneCall },
  { path: '/analytics', label: 'Analytics & ML', icon: BarChart3 },
  { path: '/ncrb', label: 'NCRB District ML', icon: Landmark },
  { path: '/admin', label: 'Admin Console', icon: Settings2 },
  { path: '/about', label: 'Methodology', icon: BookOpen },
];

export default function Layout({ children }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [apiOnline, setApiOnline] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { lang, languages, setLang, t } = useLanguage();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    api
      .get('/api/health')
      .then((res) => {
        if (active) setApiOnline(res.data?.status === 'healthy');
      })
      .catch(() => {
        if (active) setApiOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const triggerEmergency = () => {
    navigate('/emergency');
    setDrawerOpen(false);
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('sosTriggered'));
    }, 100);
  };

  const NavContent = ({ onSelect }) => (
    <div className="flex flex-col h-full">
      <div className="px-4 h-16 flex items-center gap-3 border-b border-white/10 shrink-0">
        <div className="w-8 h-8 rounded-md bg-[#175c76] text-white flex items-center justify-center shrink-0">
          <Shield className="w-4.5 h-4.5" strokeWidth={2} />
        </div>
        <div className="min-w-0 leading-tight">
          <span className="block font-bold text-sm text-white tracking-tight truncate">CrimeSafe AI</span>
          <span className="block text-[11px] text-[#8ea5b0] truncate">{t.brandSub}</span>
        </div>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => {
          const active = location.pathname === path;
          return (
            <Link
              key={path}
              to={path}
              onClick={onSelect}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#175c76] text-white'
                  : 'text-[#c9d7de] hover:bg-[#19313d] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2.1 : 1.75} />
              <span className="truncate">{t.nav?.[path] || label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={triggerEmergency}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-[#be3422] hover:bg-[#a62c1c] text-white text-sm font-bold transition-colors"
        >
          <PhoneCall className="w-4 h-4" strokeWidth={2.2} />
          <span>{t.emergencyBtn}</span>
        </button>

        <div className="px-2 pt-1 space-y-2 text-xs text-[#9fb3bd]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                apiOnline === true ? 'bg-[#44ba99]' : apiOnline === false ? 'bg-[#f06a56]' : 'bg-[#e6a844]'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">
              {apiOnline === true ? t.apiOnline : apiOnline === false ? t.apiOffline : t.apiChecking}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label={t.languageLabel || 'Language'}
              className="flex-1 min-w-0 bg-[#19313d] text-[#d8e4e8] border border-white/15 rounded px-2 py-1 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[#4aa3c4]"
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code} className="bg-[#11222b] text-white">
                  {l.native}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="shrink-0 inline-flex items-center justify-center p-1.5 rounded hover:bg-[#19313d] text-[#d8e4e8] transition-colors border border-white/10"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Fixed Desktop Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-rail z-40 border-r border-white/5">
        <NavContent />
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <button
            type="button"
            className="fixed inset-0 bg-black/50"
            aria-label="Close navigation menu"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-rail h-full flex flex-col shadow-raised">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
              className="absolute top-3.5 right-3 p-1.5 rounded-md text-[#d8e4e8] hover:bg-[#19313d]"
            >
              <X className="w-5 h-5" />
            </button>
            <NavContent onSelect={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-30 h-14 bg-rail text-white px-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="p-1.5 -ml-1.5 rounded-md text-[#d8e4e8] hover:bg-[#19313d]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link to="/" className="flex items-center gap-2 font-bold text-sm tracking-tight text-white">
              <Shield className="w-4 h-4 text-[#4aa3c4]" />
              <span>CrimeSafe AI</span>
            </Link>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label={t.languageLabel || 'Language'}
              className="bg-[#19313d] text-[#d8e4e8] border border-white/15 rounded px-1.5 py-1 text-[11px] font-medium max-w-[80px]"
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code} className="bg-[#11222b] text-white">
                  {l.native}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="p-1.5 rounded-md text-[#d8e4e8] hover:bg-[#19313d]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={triggerEmergency}
              className="px-2.5 py-1 rounded bg-[#be3422] hover:bg-[#a62c1c] text-white text-xs font-bold"
            >
              112 SOS
            </button>
          </div>
        </header>

        <main id="main-content" className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>

        <footer className="border-t border-line bg-surface/60 mt-auto">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-ink-muted">
            <p>
              <strong className="text-ink-secondary">{t.footerCharterLead}</strong> {t.footerCharterText}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 shrink-0">
              <span className="text-ink-secondary font-medium whitespace-nowrap">Made By Digar</span>
              <Link to="/about" className="hover:text-ink transition-colors whitespace-nowrap">
                {t.footerMethodology}
              </Link>
              <a href="tel:112" className="font-mono font-semibold text-risk-high hover:underline whitespace-nowrap">
                {t.footerHelpline}
              </a>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
