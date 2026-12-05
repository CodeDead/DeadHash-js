const getDefaultStorage = () => globalThis.localStorage;

export const readStoredBoolean = (key, defaultValue, storage = getDefaultStorage()) => {
  try {
    const raw = storage?.getItem(key);
    if (raw === null || raw === undefined) return defaultValue;
    return raw === 'true';
  } catch {
    return defaultValue;
  }
};

export const writeStoredValue = (key, value, storage = getDefaultStorage()) => {
  try {
    storage?.setItem(key, String(value));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
};

export const removeStoredValue = (key, storage = getDefaultStorage()) => {
  try {
    storage?.removeItem(key);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
};

export const readStoredString = (key, defaultValue, storage = getDefaultStorage()) => {
  try {
    return storage?.getItem(key) ?? defaultValue;
  } catch {
    return defaultValue;
  }
};
