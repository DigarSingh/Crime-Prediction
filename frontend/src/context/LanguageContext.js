import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { INDIAN_LANGUAGES, VALID_LANG_CODES } from '../i18n/languages';
import { BASE_EN, getTranslations } from '../i18n/translations';

const STORAGE_KEY = 'crimesafe_lang';

const LanguageContext = createContext({
  lang: 'en',
  languages: INDIAN_LANGUAGES,
  setLang: () => {},
  toggleLang: () => {},
  t: BASE_EN,
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved && VALID_LANG_CODES.has(saved) ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = (next) => {
    const valid = VALID_LANG_CODES.has(next) ? next : 'en';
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
      languages: INDIAN_LANGUAGES,
      setLang,
      toggleLang: () => setLang(lang === 'en' ? 'hi' : 'en'),
      t: getTranslations(lang),
    }),
    [lang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
