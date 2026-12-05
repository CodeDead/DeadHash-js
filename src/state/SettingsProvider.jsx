import { useCallback, useEffect, useMemo, useState } from 'react';
import { getMessages, isValidLocale, loadMessages } from '../i18n';
import { isFlatpak } from '../services/tauri';
import {
  HashDisplayContext,
  LocaleContext,
  SettingsActionsContext,
  SettingsContext,
} from './settingsContext';
import { DEFAULT_SETTINGS, VALID_EXPORT_FORMATS, loadInitialSettings } from './settingsState';
import { removeStoredValue, writeStoredValue } from './storage';

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(() => loadInitialSettings());
  const [flatpakState, setFlatpakState] = useState({ resolved: false, value: false });
  const [loadedLocale, setLoadedLocale] = useState(() => ({
    code: settings.locale,
    messages: getMessages(settings.locale),
  }));

  useEffect(() => {
    let active = true;
    isFlatpak()
      .then((value) => {
        if (active) setFlatpakState({ resolved: true, value: Boolean(value) });
      })
      .catch(() => {
        if (active) setFlatpakState({ resolved: true, value: false });
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = settings.locale;
  }, [settings.locale]);

  useEffect(() => {
    let active = true;
    loadMessages(settings.locale)
      .then((messages) => {
        if (active) {
          setLoadedLocale({ code: settings.locale, messages });
        }
      })
      .catch(() => {
        if (active) {
          setLoadedLocale({ code: settings.locale, messages: getMessages(settings.locale) });
        }
      });

    return () => {
      active = false;
    };
  }, [settings.locale]);

  const updateSetting = useCallback((key, value) => {
    writeStoredValue(key, value);
    setSettings((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

  const setLocale = useCallback(
    (locale) => {
      if (isValidLocale(locale)) updateSetting('locale', locale);
    },
    [updateSetting],
  );

  const setAutoUpdate = useCallback(
    (enabled) => updateSetting('autoUpdate', enabled),
    [updateSetting],
  );

  const setCanDragDrop = useCallback(
    (enabled) => updateSetting('canDragDrop', enabled),
    [updateSetting],
  );

  const setShowHeaderThemeButton = useCallback(
    (enabled) => updateSetting('showHeaderThemeButton', enabled),
    [updateSetting],
  );

  const setShowHeaderLanguageButton = useCallback(
    (enabled) => updateSetting('showHeaderLanguageButton', enabled),
    [updateSetting],
  );

  const setShowPageHeaders = useCallback(
    (enabled) => updateSetting('showPageHeaders', enabled),
    [updateSetting],
  );

  const setUppercaseHashes = useCallback(
    (enabled) => updateSetting('uppercaseHashes', enabled),
    [updateSetting],
  );

  const setExportFormat = useCallback(
    (format) => {
      if (VALID_EXPORT_FORMATS.has(format)) updateSetting('exportFormat', format);
    },
    [updateSetting],
  );

  const resetSettings = useCallback(() => {
    Object.entries(DEFAULT_SETTINGS).forEach(([key, value]) => {
      writeStoredValue(key, value);
    });
    removeStoredValue('languageIndex');
    setSettings({ ...DEFAULT_SETTINGS });
  }, []);

  const t = useMemo(
    () =>
      loadedLocale.code === settings.locale ? loadedLocale.messages : getMessages(settings.locale),
    [loadedLocale, settings.locale],
  );

  const actionsValue = useMemo(
    () => ({
      setLocale,
      setAutoUpdate,
      setCanDragDrop,
      setShowHeaderThemeButton,
      setShowHeaderLanguageButton,
      setShowPageHeaders,
      setUppercaseHashes,
      setExportFormat,
      resetSettings,
    }),
    [
      setLocale,
      setAutoUpdate,
      setCanDragDrop,
      setShowHeaderThemeButton,
      setShowHeaderLanguageButton,
      setShowPageHeaders,
      setUppercaseHashes,
      setExportFormat,
      resetSettings,
    ],
  );

  const localeValue = useMemo(
    () => ({
      locale: settings.locale,
      t,
    }),
    [settings.locale, t],
  );

  const hashDisplayValue = useMemo(
    () => ({
      uppercaseHashes: settings.uppercaseHashes,
    }),
    [settings.uppercaseHashes],
  );

  const value = useMemo(
    () => ({
      ...settings,
      isFlatpak: flatpakState.value,
      isFlatpakResolved: flatpakState.resolved,
      t,
      ...actionsValue,
    }),
    [settings, flatpakState, t, actionsValue],
  );

  return (
    <SettingsActionsContext.Provider value={actionsValue}>
      <LocaleContext.Provider value={localeValue}>
        <HashDisplayContext.Provider value={hashDisplayValue}>
          <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
        </HashDisplayContext.Provider>
      </LocaleContext.Provider>
    </SettingsActionsContext.Provider>
  );
};
