import de from './locales/de.js';
import en from './locales/en.js';
import es from './locales/es.js';
import fr from './locales/fr.js';
import it from './locales/it.js';
import ja from './locales/ja.js';
import nl from './locales/nl.js';
import pt from './locales/pt.js';
import ru from './locales/ru.js';
import tr from './locales/tr.js';
import uk from './locales/uk.js';

export const DEFAULT_LOCALE = 'en';

export const LANGUAGES = [
  { code: 'de', label: 'Deutsch', messages: de },
  { code: 'en', label: 'English', messages: en },
  { code: 'es', label: 'Español', messages: es },
  { code: 'fr', label: 'Français', messages: fr },
  { code: 'it', label: 'Italiano', messages: it },
  { code: 'ja', label: '日本語', messages: ja },
  { code: 'nl', label: 'Nederlands', messages: nl },
  { code: 'pt', label: 'Português', messages: pt },
  { code: 'ru', label: 'Русский', messages: ru },
  { code: 'tr', label: 'Türkçe', messages: tr },
  { code: 'uk', label: 'Українська', messages: uk },
];

const LOCALES_BY_CODE = Object.fromEntries(LANGUAGES.map((lang) => [lang.code, lang.messages]));

export const isValidLocale = (code) => Object.hasOwn(LOCALES_BY_CODE, code);

export const getMessages = (code) => LOCALES_BY_CODE[code] ?? LOCALES_BY_CODE[DEFAULT_LOCALE];

export const migrateLegacyLocaleIndex = (indexStr) => {
  const index = parseInt(indexStr, 10);
  if (Number.isInteger(index) && index >= 0 && index < LANGUAGES.length) {
    return LANGUAGES[index].code;
  }
  return DEFAULT_LOCALE;
};
