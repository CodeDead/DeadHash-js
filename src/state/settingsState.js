import { VALID_EXPORT_FORMATS } from '../constants/exportFormats.js';
import { DEFAULT_LOCALE, isValidLocale } from '../i18n/index.js';
import { readStoredBoolean, readStoredString } from './storage.js';

export const DEFAULT_SETTINGS = {
  locale: DEFAULT_LOCALE,
  autoUpdate: true,
  canDragDrop: true,
  showHeaderThemeButton: true,
  showHeaderLanguageButton: true,
  showPageHeaders: true,
  uppercaseHashes: false,
  exportFormat: 'csv',
};

const loadInitialLocale = (storage) => {
  const storedLocale = readStoredString('locale', '', storage);
  return isValidLocale(storedLocale) ? storedLocale : DEFAULT_SETTINGS.locale;
};

const loadInitialExportFormat = (storage) => {
  const stored = readStoredString('exportFormat', DEFAULT_SETTINGS.exportFormat, storage);
  return VALID_EXPORT_FORMATS.has(stored) ? stored : DEFAULT_SETTINGS.exportFormat;
};

export const loadInitialSettings = (storage) => ({
  locale: loadInitialLocale(storage),
  autoUpdate: readStoredBoolean('autoUpdate', DEFAULT_SETTINGS.autoUpdate, storage),
  canDragDrop: readStoredBoolean('canDragDrop', DEFAULT_SETTINGS.canDragDrop, storage),
  showHeaderThemeButton: readStoredBoolean(
    'showHeaderThemeButton',
    DEFAULT_SETTINGS.showHeaderThemeButton,
    storage,
  ),
  showHeaderLanguageButton: readStoredBoolean(
    'showHeaderLanguageButton',
    DEFAULT_SETTINGS.showHeaderLanguageButton,
    storage,
  ),
  showPageHeaders: readStoredBoolean('showPageHeaders', DEFAULT_SETTINGS.showPageHeaders, storage),
  uppercaseHashes: readStoredBoolean('uppercaseHashes', DEFAULT_SETTINGS.uppercaseHashes, storage),
  exportFormat: loadInitialExportFormat(storage),
});

export const shouldEnableDragDrop = ({ canDragDrop, isFlatpak, isFlatpakResolved }) =>
  Boolean(canDragDrop && isFlatpakResolved && !isFlatpak);
