import en from './locales/en.js';

export const DEFAULT_LOCALE = 'en';

export const LANGUAGES = [
  { code: 'de', label: 'Deutsch', load: () => import('./locales/de.js') },
  { code: 'en', label: 'English', load: async () => ({ default: en }) },
  { code: 'es', label: 'Español', load: () => import('./locales/es.js') },
  { code: 'fr', label: 'Français', load: () => import('./locales/fr.js') },
  { code: 'it', label: 'Italiano', load: () => import('./locales/it.js') },
  { code: 'ja', label: '日本語', load: () => import('./locales/ja.js') },
  { code: 'nl', label: 'Nederlands', load: () => import('./locales/nl.js') },
  { code: 'pt', label: 'Português', load: () => import('./locales/pt.js') },
  { code: 'ru', label: 'Русский', load: () => import('./locales/ru.js') },
  { code: 'tr', label: 'Türkçe', load: () => import('./locales/tr.js') },
  { code: 'uk', label: 'Українська', load: () => import('./locales/uk.js') },
];

const LANGUAGE_BY_CODE = Object.fromEntries(LANGUAGES.map((lang) => [lang.code, lang]));
const LOADED_MESSAGES = { [DEFAULT_LOCALE]: en };
const IN_FLIGHT_LOADS = new Map();

export const isValidLocale = (code) => Object.hasOwn(LANGUAGE_BY_CODE, code);

export const getMessages = (code) => LOADED_MESSAGES[code] ?? LOADED_MESSAGES[DEFAULT_LOCALE];

export const loadMessages = async (code) => {
  const targetCode = isValidLocale(code) ? code : DEFAULT_LOCALE;
  if (LOADED_MESSAGES[targetCode]) {
    return LOADED_MESSAGES[targetCode];
  }

  let pending = IN_FLIGHT_LOADS.get(targetCode);
  if (!pending) {
    pending = LANGUAGE_BY_CODE[targetCode]
      .load()
      .then((mod) => {
        const messages = mod.default ?? mod;
        LOADED_MESSAGES[targetCode] = messages;
        IN_FLIGHT_LOADS.delete(targetCode);
        return messages;
      })
      .catch((error) => {
        IN_FLIGHT_LOADS.delete(targetCode);
        throw error;
      });
    IN_FLIGHT_LOADS.set(targetCode, pending);
  }

  return pending;
};

export const migrateLegacyLocaleIndex = (indexStr) => {
  const index = parseInt(indexStr, 10);
  if (Number.isInteger(index) && index >= 0 && index < LANGUAGES.length) {
    return LANGUAGES[index].code;
  }
  return DEFAULT_LOCALE;
};
