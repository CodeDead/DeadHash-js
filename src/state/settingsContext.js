import { createContext, useContext } from 'react';

export const LocaleContext = createContext(null);
export const HashDisplayContext = createContext(null);
export const LayoutSettingsContext = createContext(null);
export const RuntimeSettingsContext = createContext(null);
export const SettingsActionsContext = createContext(null);

const useRequiredContext = (Context, hookName) => {
  const context = useContext(Context);
  if (!context) {
    throw new Error(`${hookName} must be used within SettingsProvider`);
  }
  return context;
};

export const useLocale = () => useRequiredContext(LocaleContext, 'useLocale');
export const useHashDisplay = () => useRequiredContext(HashDisplayContext, 'useHashDisplay');
export const useLayoutSettings = () =>
  useRequiredContext(LayoutSettingsContext, 'useLayoutSettings');
export const useRuntimeSettings = () =>
  useRequiredContext(RuntimeSettingsContext, 'useRuntimeSettings');
export const useSettingsActions = () =>
  useRequiredContext(SettingsActionsContext, 'useSettingsActions');
