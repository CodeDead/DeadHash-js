import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, getMessages, isValidLocale, migrateLegacyLocaleIndex } from '../i18n';
import { SettingsContext } from './settingsContext';
import { readStoredBoolean, readStoredString, writeStoredValue } from './storage';

const VALID_EXPORT_FORMATS = new Set(['csv', 'json', 'html', 'txt']);

const DEFAULTS = {
  locale: DEFAULT_LOCALE,
  autoUpdate: true,
  canDragDrop: true,
  showHeaderThemeButton: true,
  showHeaderLanguageButton: true,
  showPageHeaders: true,
  uppercaseHashes: false,
  exportFormat: 'csv',
};

const loadInitialLocale = () => {
  const storedLocale = readStoredString('locale', '');
  if (isValidLocale(storedLocale)) return storedLocale;

  const legacyIndex = readStoredString('languageIndex', '');
  if (legacyIndex !== '') return migrateLegacyLocaleIndex(legacyIndex);

  return DEFAULTS.locale;
};

const loadInitialExportFormat = () => {
  const stored = readStoredString('exportFormat', DEFAULTS.exportFormat);
  return VALID_EXPORT_FORMATS.has(stored) ? stored : DEFAULTS.exportFormat;
};

const loadInitialSettings = () => ({
  locale: loadInitialLocale(),
  autoUpdate: readStoredBoolean('autoUpdate', DEFAULTS.autoUpdate),
  canDragDrop: readStoredBoolean('canDragDrop', DEFAULTS.canDragDrop),
  showHeaderThemeButton: readStoredBoolean('showHeaderThemeButton', DEFAULTS.showHeaderThemeButton),
  showHeaderLanguageButton: readStoredBoolean(
    'showHeaderLanguageButton',
    DEFAULTS.showHeaderLanguageButton,
  ),
  showPageHeaders: readStoredBoolean('showPageHeaders', DEFAULTS.showPageHeaders),
  uppercaseHashes: readStoredBoolean('uppercaseHashes', DEFAULTS.uppercaseHashes),
  exportFormat: loadInitialExportFormat(),
});

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(loadInitialSettings);

  useEffect(() => {
    document.documentElement.lang = settings.locale;
  }, [settings.locale]);

  const updateSetting = useCallback((key, value) => {
    writeStoredValue(key, value);
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const resetSettings = useCallback(() => {
    Object.entries(DEFAULTS).forEach(([key, value]) => {
      writeStoredValue(key, value);
    });
    setSettings({ ...DEFAULTS });
  }, []);

  const t = useMemo(() => getMessages(settings.locale), [settings.locale]);

  const value = useMemo(
    () => ({
      ...settings,
      t,
      setLocale: (locale) => {
        if (isValidLocale(locale)) updateSetting('locale', locale);
      },
      setAutoUpdate: (enabled) => updateSetting('autoUpdate', enabled),
      setCanDragDrop: (enabled) => updateSetting('canDragDrop', enabled),
      setShowHeaderThemeButton: (enabled) => updateSetting('showHeaderThemeButton', enabled),
      setShowHeaderLanguageButton: (enabled) => updateSetting('showHeaderLanguageButton', enabled),
      setShowPageHeaders: (enabled) => updateSetting('showPageHeaders', enabled),
      setUppercaseHashes: (enabled) => updateSetting('uppercaseHashes', enabled),
      setExportFormat: (format) => {
        if (VALID_EXPORT_FORMATS.has(format)) updateSetting('exportFormat', format);
      },
      resetSettings,
    }),
    [settings, t, updateSetting, resetSettings],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};
