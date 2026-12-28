import React, { createContext, useContext, useMemo, useState } from 'react';

const STORAGE_KEY = 'crimesafe_lang';

const STRINGS = {
  en: {
    emergencyBtn: 'Emergency 112',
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
    emergencyBtn: 'आपातकाल 112',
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
