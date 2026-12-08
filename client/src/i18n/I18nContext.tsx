import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getStoredLanguage, saveStoredLanguage } from '../services/storage';
import {
  LANGUAGE_OPTIONS,
  SupportedLanguage,
  translate,
  TranslationKey,
} from './translations';

interface I18nContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: TranslationKey | string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

interface I18nProviderProps {
  children: React.ReactNode;
  initialLanguage?: SupportedLanguage;
}

const VALID_CODES = new Set<SupportedLanguage>(LANGUAGE_OPTIONS.map((o) => o.code));

export const I18nProvider: React.FC<I18nProviderProps> = ({
  children,
  initialLanguage,
}) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(() =>
    initialLanguage && VALID_CODES.has(initialLanguage)
      ? initialLanguage
      : getStoredLanguage()
  );

  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = language;
    }
  }, [language]);

  const setLanguage = useCallback((nextLang: SupportedLanguage) => {
    const valid: SupportedLanguage = VALID_CODES.has(nextLang) ? nextLang : 'en';
    setLanguageState(valid);
    saveStoredLanguage(valid);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = valid;
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey | string, params?: Record<string, string | number>) =>
      translate(language, key, params),
    [language]
  );

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  );
};

/**
 * Reads the active i18n context, or falls back cleanly to getStoredLanguage() when a
 * component is rendered standalone (such as isolated SSR tests outside <App />).
 */
export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;

  const fallbackLang = getStoredLanguage();
  return {
    language: fallbackLang,
    setLanguage: (nextLang: SupportedLanguage) => {
      saveStoredLanguage(nextLang);
    },
    t: (key: TranslationKey | string, params?: Record<string, string | number>) =>
      translate(fallbackLang, key, params),
  };
}
