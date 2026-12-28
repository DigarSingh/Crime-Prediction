import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { formatCoord, formatPercent, jsDayToPythonWeekday, sanitizeCsvCell } from '../utils/format';
import { RiskMeter, StatCell } from '../components/ui';
import { LanguageProvider, useLanguage } from '../context/LanguageContext';
import { INDIAN_LANGUAGES } from '../i18n/languages';
import { getTranslations } from '../i18n/translations';
import { ThemeProvider, useTheme } from '../context/ThemeContext';

describe('format utilities', () => {
  test('converts JS weekday (0=Sun) to Python weekday (0=Mon)', () => {
    expect(jsDayToPythonWeekday(0)).toBe(6); // Sunday -> 6
    expect(jsDayToPythonWeekday(1)).toBe(0); // Monday -> 0
    expect(jsDayToPythonWeekday(6)).toBe(5); // Saturday -> 5
  });

  test('formats coordinates and percents safely', () => {
    expect(formatCoord(28.631523, 4)).toBe('28.6315');
    expect(formatCoord('invalid')).toBe('—');
    expect(formatPercent(0.4939, 1)).toBe('49.4%');
    expect(formatPercent(0, 1)).toBe('0.0%');
  });

  test('sanitizes CSV formula injection cells', () => {
    expect(sanitizeCsvCell('=1+1')).toBe("'=1+1");
    expect(sanitizeCsvCell('+CMD')).toBe("'+CMD");
    expect(sanitizeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell('Delhi, India')).toBe('"Delhi, India"');
    expect(sanitizeCsvCell('Mumbai')).toBe('Mumbai');
  });
});

describe('UI primitives', () => {
  test('StatCell renders label, value, and detail', () => {
    render(<StatCell label="Indexed Records" value="40,980" detail="30 cities" />);
    expect(screen.getByText('Indexed Records')).toBeInTheDocument();
    expect(screen.getByText('40,980')).toBeInTheDocument();
    expect(screen.getByText('30 cities')).toBeInTheDocument();
  });

  test('RiskMeter displays score, uncertainty interval, and progressbar aria', () => {
    render(
      <RiskMeter
        score={62.4}
        uncertainty={{ lower: 48.4, upper: 76.4 }}
        label="Localized Risk"
      />
    );
    expect(screen.getByText('62.4%')).toBeInTheDocument();
    expect(screen.getByText('[48–76%]')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '62');
  });
});

describe('ThemeProvider', () => {
  function Probe() {
    const { theme, toggleTheme } = useTheme();
    return (
      <button type="button" onClick={toggleTheme}>
        mode:{theme}
      </button>
    );
  }

  test('toggles theme and updates data-theme attribute', () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>
    );
    const btn = screen.getByRole('button');
    const initial = btn.textContent;
    fireEvent.click(btn);
    expect(btn.textContent).not.toBe(initial);
    expect(['light', 'dark']).toContain(document.documentElement.getAttribute('data-theme'));
  });
});

describe('LanguageProvider', () => {
  function LangProbe() {
    const { lang, toggleLang, t } = useLanguage();
    return (
      <button type="button" onClick={toggleLang}>
        {lang}:{t.emergencyBtn}
      </button>
    );
  }

  test('switches cleanly between English and Hindi emergency copy', () => {
    render(
      <LanguageProvider>
        <LangProbe />
      </LanguageProvider>
    );
    const btn = screen.getByRole('button');
    expect(btn.textContent).toBe('en:Emergency 112');
    fireEvent.click(btn);
    expect(btn.textContent).toBe('hi:आपातकाल 112');
  });

  test('provides complete nav, page titles, and 5 helplines across all 10 Indian languages', () => {
    expect(INDIAN_LANGUAGES).toHaveLength(10);
    for (const lang of INDIAN_LANGUAGES) {
      const tr = getTranslations(lang.code);
      expect(tr.dashTitle).toBeTruthy();
      expect(tr.hmTitle).toBeTruthy();
      expect(tr.emTitle).toBeTruthy();
      expect(tr.ncrbTitle).toBeTruthy();
      expect(tr.aboutTitle).toBeTruthy();
      expect(tr.helplines).toHaveLength(5);
      expect(tr.nav['/']).toBeTruthy();
      expect(tr.nav['/emergency']).toBeTruthy();
      expect(tr.mapLocateMe).toBeTruthy();
      expect(tr.mapLayers).toBeTruthy();
    }
  });
});
