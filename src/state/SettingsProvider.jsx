import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VALID_EXPORT_FORMATS } from '../constants/exportFormats';
import { getLoadedMessages, getMessages, isValidLocale, loadMessages } from '../i18n';
import { isFlatpak } from '../services/tauri';
import {
  HashDisplayContext,
  LayoutSettingsContext,
  LocaleContext,
  RuntimeSettingsContext,
  SettingsActionsContext,
} from './settingsContext';
import { DEFAULT_SETTINGS, loadInitialSettings } from './settingsState';
import { writeStoredValue } from './storage';

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(() => loadInitialSettings());
  const settingsRef = useRef(settings);
  const [flatpakState, setFlatpakState] = useState({ resolved: false, value: false });
  const [loadedLocale, setLoadedLocale] = useState(() => ({
    code: settings.locale,
    messages: getMessages(settings.locale),
  }));

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    let active = true;
    isFlatpak().then((value) => {
      if (active) setFlatpakState({ resolved: true, value });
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
    const applyLoadedMessages = (messages) => {
      if (!active) return;
      setLoadedLocale((prev) =>
        prev.code === settings.locale && prev.messages === messages
          ? prev
          : { code: settings.locale, messages },
      );
    };

    loadMessages(settings.locale)
      .then(applyLoadedMessages)
      .catch(() => {
        applyLoadedMessages(getMessages(settings.locale));
      });

    return () => {
      active = false;
    };
  }, [settings.locale]);

  const updateSetting = useCallback((key, value) => {
    if (settingsRef.current[key] === value) return;
    settingsRef.current = { ...settingsRef.current, [key]: value };
    writeStoredValue(key, value);
    setSettings((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

  const updateBooleanSetting = useCallback(
    (key, enabled) => updateSetting(key, Boolean(enabled)),
    [updateSetting],
  );

  const setLocale = useCallback(
    (locale) => {
      if (isValidLocale(locale)) updateSetting('locale', locale);
    },
    [updateSetting],
  );

  const setAutoUpdate = useCallback(
    (enabled) => updateBooleanSetting('autoUpdate', enabled),
    [updateBooleanSetting],
  );

  const setCanDragDrop = useCallback(
    (enabled) => updateBooleanSetting('canDragDrop', enabled),
    [updateBooleanSetting],
  );

  const setShowHeaderThemeButton = useCallback(
    (enabled) => updateBooleanSetting('showHeaderThemeButton', enabled),
    [updateBooleanSetting],
  );

  const setShowHeaderLanguageButton = useCallback(
    (enabled) => updateBooleanSetting('showHeaderLanguageButton', enabled),
    [updateBooleanSetting],
  );

  const setShowPageHeaders = useCallback(
    (enabled) => updateBooleanSetting('showPageHeaders', enabled),
    [updateBooleanSetting],
  );

  const setUppercaseHashes = useCallback(
    (enabled) => updateBooleanSetting('uppercaseHashes', enabled),
    [updateBooleanSetting],
  );

  const setExportFormat = useCallback(
    (format) => {
      if (VALID_EXPORT_FORMATS.has(format)) updateSetting('exportFormat', format);
    },
    [updateSetting],
  );

  const resetSettings = useCallback(() => {
    const nextSettings = { ...DEFAULT_SETTINGS };
    settingsRef.current = nextSettings;
    Object.entries(nextSettings).forEach(([key, value]) => {
      writeStoredValue(key, value);
    });
    setSettings(nextSettings);
  }, []);

  const t = useMemo(() => {
    if (loadedLocale.code === settings.locale) return loadedLocale.messages;
    return getLoadedMessages(settings.locale) ?? loadedLocale.messages;
  }, [loadedLocale, settings.locale]);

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
      exportFormat: settings.exportFormat,
    }),
    [settings.uppercaseHashes, settings.exportFormat],
  );

  const layoutSettingsValue = useMemo(
    () => ({
      showHeaderThemeButton: settings.showHeaderThemeButton,
      showHeaderLanguageButton: settings.showHeaderLanguageButton,
      showPageHeaders: settings.showPageHeaders,
    }),
    [settings.showHeaderThemeButton, settings.showHeaderLanguageButton, settings.showPageHeaders],
  );

  const runtimeSettingsValue = useMemo(
    () => ({
      autoUpdate: settings.autoUpdate,
      canDragDrop: settings.canDragDrop,
      isFlatpak: flatpakState.value,
      isFlatpakResolved: flatpakState.resolved,
    }),
    [settings.autoUpdate, settings.canDragDrop, flatpakState],
  );

  return (
    <SettingsActionsContext.Provider value={actionsValue}>
      <LocaleContext.Provider value={localeValue}>
        <HashDisplayContext.Provider value={hashDisplayValue}>
          <LayoutSettingsContext.Provider value={layoutSettingsValue}>
            <RuntimeSettingsContext.Provider value={runtimeSettingsValue}>
              {children}
            </RuntimeSettingsContext.Provider>
          </LayoutSettingsContext.Provider>
        </HashDisplayContext.Provider>
      </LocaleContext.Provider>
    </SettingsActionsContext.Provider>
  );
};
