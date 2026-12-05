import { createContext, useContext } from 'react';

export const SettingsContext = createContext(null);
export const LocaleContext = createContext(null);
export const HashDisplayContext = createContext(null);
export const SettingsActionsContext = createContext(null);

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within SettingsProvider');
  }
  return context;
};

export const useLocale = () => {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocale must be used within SettingsProvider');
  }
  return context;
};

export const useHashDisplay = () => {
  const context = useContext(HashDisplayContext);
  if (!context) {
    throw new Error('useHashDisplay must be used within SettingsProvider');
  }
  return context;
};

export const useSettingsActions = () => {
  const context = useContext(SettingsActionsContext);
  if (!context) {
    throw new Error('useSettingsActions must be used within SettingsProvider');
  }
  return context;
};
