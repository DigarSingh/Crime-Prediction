import React, { createContext, useContext, useMemo, useState } from 'react';

const STORAGE_KEY = 'crimesafe_lang';

const STRINGS = {
  en: {
    brandSub: 'Civic Safety Atlas',
    nav: {
      '/': 'Overview',
      '/predict': 'Risk Prediction',
      '/heatmap': 'Hotspot Map',
      '/emergency': 'Emergency',
      '/analytics': 'Analytics & ML',
      '/ncrb': 'NCRB District ML',
      '/admin': 'Admin Console',
      '/about': 'Methodology',
    },
    apiOnline: 'API Online',
    apiOffline: 'API Offline',
    apiChecking: 'Checking API',
    footerCharterLead: 'Prediction is not accusation.',
    footerCharterText: 'Statistical estimates reflect indexed historical density for safety awareness only.',
    footerMethodology: 'Methodology & Ethics',
    footerHelpline: 'Helpline 112',
    emergencyBtn: 'Emergency 112',
    refresh: 'Refresh',
    // Dashboard
    dashTitle: 'Operations Overview',
    dashDesc:
      'Live summary of indexed incident records, spatial geofences, emergency readiness, and transparent model diagnostics across Indian jurisdictions.',
    runRiskCheck: 'Run Risk Check',
    kpiIndexed: 'Indexed Incident Records',
    kpiGeofences: 'Monitored Geofences',
    kpiClearance: 'Historical Clearance',
    kpiNcrbAcc: 'NCRB ML Accuracy',
    // Prediction
    predTitle: 'Localized Risk Prediction',
    predDesc:
      'Evaluate neighborhood incident density across 500m, 1km, 3km, and 5km BallTree radii with calibrated pre-crime estimation, uncertainty intervals, and deterministic route comparison.',
    saveLocation: 'Save Location',
    useGps: 'Use GPS',
    computeRisk: 'Compute Localized Risk Estimate',
    computingRisk: 'Running Spatial Model...',
    // Heatmap
    hmTitle: 'Spatial Hotspot & Geofence Map',
    hmDesc: 'Empirical city hotspot nodes, dynamic monitoring geofences, and anonymous citizen incident reports across India.',
    // Analytics
    anTitle: 'Crime Analytics & Legacy Model Audit',
    anDesc: 'Verified dataset distributions, hourly/weekday uniformity audit, and leak-free temporal vs spatial cross-validation benchmarks.',
    // NCRB
    ncrbTitle: 'Official NCRB District Intelligence & Hybrid Ensemble Forecasts',
    ncrbDesc:
      'Real district-level crime records from official NCRB archives (2017–2022 across 25 categories + 2001–2014 historical IPC panel), evaluated via strictly causal Expanding-Window Temporal CV with hybrid ensemble learning.',
    exportCsv: 'Export 2023 Forecasts CSV',
    // Admin
    adminTitle: 'Admin Operations Console',
    adminDesc: 'Authenticated moderation of citizen reports, SOS alerts, validated CSV dataset ingestion, and audit log review.',
    // About
    aboutTitle: 'Methodology, Data Provenance & Ethics',
    aboutDesc:
      'Complete transparency into how CrimeSafe AI parses data, guards against leakage, quantifies uncertainty, and protects user privacy.',
    // Emergency
    emTitle: 'Emergency Response & Precinct Directory',
    emDesc:
      'One-tap national helplines, verified police precinct contacts sorted by Haversine distance, persistent SOS event logging, and anonymous citizen safety reporting.',
    logSos: 'Log SOS Beacon',
    sosLoggedPrefix: 'SOS Event',
    sosLoggedSuffix: 'Logged — Dial 112 Immediately',
    sosNoGps: 'SOS Triggered — Dial 112 Immediately',
    activeCoords: 'Active coordinates:',
    detectingGps: 'Detecting device GPS…',
    gpsDenied: 'GPS unavailable or denied — choose a city below.',
    refreshGps: 'Refresh GPS',
    nearbyStations: 'Verified Nearby Police Stations',
    filterPlaceholder: 'Filter stations...',
    noStationsTitle: 'No stations loaded yet',
    noStationsDesc: 'Grant GPS access or pick Delhi, Mumbai, Bangalore, or Dehradun above to list nearest verified precincts.',
    reportTitle: 'Anonymous Incident Report',
    reportDesc: 'Log non-emergency safety concerns at your active coordinates. No personal details required.',
    incidentType: 'Incident Type',
    severity: 'Severity',
    detailsLabel: 'Details (optional)',
    detailsPlaceholder: 'Describe street lighting, hazard, or incident briefly (avoid PII).',
    submitReport: 'Submit Anonymous Report',
    submitting: 'Submitting...',
    offlineNote: 'Helplines work offline via cached emergency card. Always dial 112 directly for physical dispatch.',
    helplines: [
      { name: 'National Emergency', number: '112', desc: 'Unified Police, Fire & Medical dispatch', primary: true },
      { name: 'Police Control Room', number: '100', desc: 'Immediate law enforcement assistance', primary: true },
      { name: 'Women Helpline', number: '1091', desc: '24/7 safety & protection support', primary: false },
      { name: 'Cybercrime Reporting', number: '1930', desc: 'Online fraud & cyber incident hotline', primary: false },
      { name: 'Ambulance / Medical', number: '108', desc: 'Emergency medical transport', primary: false },
    ],
  },
  hi: {
    brandSub: 'नागरिक सुरक्षा एटलस',
    nav: {
      '/': 'अवलोकन',
      '/predict': 'जोखिम अनुमान',
      '/heatmap': 'हॉटस्पॉट मानचित्र',
      '/emergency': 'आपातकाल',
      '/analytics': 'विश्लेषण एवं ML',
      '/ncrb': 'NCRB जिला ML',
      '/admin': 'प्रशासन कंसोल',
      '/about': 'पद्धति एवं नीति',
    },
    apiOnline: 'API सक्रिय',
    apiOffline: 'API ऑफ़लाइन',
    apiChecking: 'API जांच जारी',
    footerCharterLead: 'अनुमान का अर्थ आरोप नहीं है।',
    footerCharterText: 'ये सांख्यिकीय अनुमान केवल सुरक्षा जागरूकता के लिए ऐतिहासिक घनत्व को दर्शाते हैं।',
    footerMethodology: 'पद्धति और नैतिकता',
    footerHelpline: 'हेल्पलाइन 112',
    emergencyBtn: 'आपातकाल 112',
    refresh: 'रीफ़्रेश करें',
    // Dashboard
    dashTitle: 'संचालन अवलोकन',
    dashDesc: 'भारतीय क्षेत्रों में अनुक्रमित अपराध रिकॉर्ड, स्थानिक जियोफ़ेंस, आपातकालीन तैयारी और पारदर्शी मॉडल मूल्यांकन का सारांश।',
    runRiskCheck: 'जोखिम जांच चलाएं',
    kpiIndexed: 'अनुक्रमित घटना रिकॉर्ड',
    kpiGeofences: 'निगरानी जियोफ़ेंस',
    kpiClearance: 'ऐतिहासिक निस्तारण दर',
    kpiNcrbAcc: 'NCRB ML सटीकता',
    // Prediction
    predTitle: 'स्थानीयकृत जोखिम अनुमान',
    predDesc: '500मी, 1किमी, 3किमी और 5किमी दायरे में घटना घनत्व, अनिश्चितता अंतराल और सुरक्षित मार्ग तुलना का मूल्यांकन करें।',
    saveLocation: 'स्थान सहेजें',
    useGps: 'GPS उपयोग करें',
    computeRisk: 'स्थानीय जोखिम अनुमान निकालें',
    computingRisk: 'मॉडल चल रहा है...',
    // Heatmap
    hmTitle: 'स्थानिक हॉटस्पॉट एवं जियोफ़ेंस मानचित्र',
    hmDesc: 'भारत भर में वास्तविक शहर हॉटस्पॉट, सक्रिय निगरानी जियोफ़ेंस और गुमनाम नागरिक रिपोर्ट।',
    // Analytics
    anTitle: 'अपराध विश्लेषण एवं मॉडल ऑडिट',
    anDesc: 'सत्यापित डेटा वितरण, एकरूपता जांच और लीक-मुक्त टेम्पोरल बनाम स्थानिक मूल्यांकन।',
    // NCRB
    ncrbTitle: 'आधिकारिक NCRB जिला खुफिया एवं हाइब्रिड एन्सेम्बल पूर्वानुमान',
    ncrbDesc: 'आधिकारिक NCRB अभिलेखागार (2017–2022, 25 श्रेणियां + 2001–2014 ऐतिहासिक IPC पैनल) पर एक्सपैंडिंग-विंडो टेम्पोरल CV द्वारा मूल्यांकित पूर्वानुमान।',
    exportCsv: '2023 पूर्वानुमान CSV डाउनलोड करें',
    // Admin
    adminTitle: 'प्रशासन संचालन कंसोल',
    adminDesc: 'नागरिक रिपोर्ट समीक्षा, SOS अलर्ट प्रबंधन, सत्यापित CSV अपलोड और ऑडिट लॉग जांच।',
    // About
    aboutTitle: 'पद्धति, डेटा स्रोत एवं नैतिकता',
    aboutDesc: 'CrimeSafe AI डेटा पार्सिंग, लीकेज रोकथाम, अनिश्चितता मापन और गोपनीयता सुरक्षा की पूर्ण पारदर्शिता।',
    // Emergency
    emTitle: 'आपातकालीन सहायता और पुलिस थाना निर्देशिका',
    emDesc:
      'एक-टैप राष्ट्रीय हेल्पलाइन, दूरी के आधार पर सत्यापित पुलिस थानों के संपर्क नंबर, SOS लॉगिंग और गुमनाम सुरक्षा रिपोर्टिंग।',
    logSos: 'SOS अलर्ट दर्ज करें',
    sosLoggedPrefix: 'SOS घटना',
    sosLoggedSuffix: 'दर्ज — तुरंत 112 डायल करें',
    sosNoGps: 'SOS सक्रिय — तुरंत 112 डायल करें',
    activeCoords: 'वर्तमान स्थान:',
    detectingGps: 'GPS स्थान खोजा जा रहा है…',
    gpsDenied: 'GPS उपलब्ध नहीं है — नीचे से शहर चुनें।',
    refreshGps: 'GPS रीफ़्रेश करें',
    nearbyStations: 'निकटतम सत्यापित पुलिस थाने',
    filterPlaceholder: 'थाना खोजें...',
    noStationsTitle: 'कोई थाना लोड नहीं हुआ',
    noStationsDesc: 'निकटतम सत्यापित थानों के लिए GPS अनुमति दें या ऊपर से दिल्ली, मुंबई, बेंगलुरु या देहरादून चुनें।',
    reportTitle: 'गुमनाम घटना रिपोर्ट',
    reportDesc: 'अपने वर्तमान स्थान पर गैर-आपातकालीन सुरक्षा समस्या दर्ज करें। कोई व्यक्तिगत जानकारी आवश्यक नहीं।',
    incidentType: 'घटना का प्रकार',
    severity: 'गंभीरता',
    detailsLabel: 'विवरण (वैकल्पिक)',
    detailsPlaceholder: 'स्ट्रीट लाइट, खतरा या घटना का संक्षिप्त विवरण दें (व्यक्तिगत पहचान न लिखें)।',
    submitReport: 'गुमनाम रिपोर्ट भेजें',
    submitting: 'भेजा जा रहा है...',
    offlineNote: 'ऑफ़लाइन होने पर भी आपातकालीन हेल्पलाइन उपलब्ध रहती हैं। तत्काल पुलिस सहायता के लिए सीधे 112 डायल करें।',
    helplines: [
      { name: 'राष्ट्रीय आपातकाल', number: '112', desc: 'पुलिस, अग्निशमन और चिकित्सा सहायता', primary: true },
      { name: 'पुलिस नियंत्रण कक्ष', number: '100', desc: 'तत्काल पुलिस सहायता', primary: true },
      { name: 'महिला हेल्पलाइन', number: '1091', desc: '24/7 सुरक्षा और सहायता सेवा', primary: false },
      { name: 'साइबर अपराध रिपोर्टिंग', number: '1930', desc: 'ऑनलाइन धोखाधड़ी और साइबर शिकायत', primary: false },
      { name: 'एम्बुलेंस / चिकित्सा', number: '108', desc: 'आपातकालीन चिकित्सा परिवहन', primary: false },
    ],
  },
};

const LanguageContext = createContext({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  t: STRINGS.en,
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'hi' ? 'hi' : 'en';
    } catch {
      return 'en';
    }
  });

  const setLang = (next) => {
    const valid = next === 'hi' ? 'hi' : 'en';
    setLangState(valid);
    try {
      localStorage.setItem(STORAGE_KEY, valid);
    } catch {
      // ignore storage quota errors
    }
  };

  const value = useMemo(
    () => ({
      lang,
      setLang,
      toggleLang: () => setLang(lang === 'en' ? 'hi' : 'en'),
      t: STRINGS[lang] || STRINGS.en,
    }),
    [lang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
