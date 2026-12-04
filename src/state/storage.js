export const readStoredBoolean = (key, defaultValue) => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return raw === 'true';
  } catch {
    return defaultValue;
  }
};

export const writeStoredValue = (key, value) => {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
};

export const readStoredString = (key, defaultValue) => {
  try {
    return localStorage.getItem(key) ?? defaultValue;
  } catch {
    return defaultValue;
  }
};
