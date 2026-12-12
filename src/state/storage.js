const getDefaultStorage = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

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

export const readStoredString = (key, defaultValue, storage = getDefaultStorage()) => {
  try {
    return storage?.getItem(key) ?? defaultValue;
  } catch {
    return defaultValue;
  }
};
