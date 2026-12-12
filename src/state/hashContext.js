import { createContext, useContext } from 'react';

export const HashActionsContext = createContext(null);
export const HashAlgorithmsContext = createContext(null);
export const HashFileContext = createContext(null);
export const HashFileProgressContext = createContext(null);
export const HashFilesContext = createContext(null);
export const HashFilesProgressContext = createContext(null);
export const HashTextContext = createContext(null);
export const HashLoadingStatusContext = createContext(null);

const useRequiredContext = (Context, hookName) => {
  const context = useContext(Context);
  if (!context) {
    throw new Error(`${hookName} must be used within HashProvider`);
  }
  return context;
};

export const useHashActions = () => useRequiredContext(HashActionsContext, 'useHashActions');
export const useHashAlgorithms = () =>
  useRequiredContext(HashAlgorithmsContext, 'useHashAlgorithms');
export const useHashFile = () => useRequiredContext(HashFileContext, 'useHashFile');
export const useHashFileProgress = () => useContext(HashFileProgressContext);
export const useHashFiles = () => useRequiredContext(HashFilesContext, 'useHashFiles');
export const useHashFilesProgress = () => useContext(HashFilesProgressContext);
export const useHashText = () => useRequiredContext(HashTextContext, 'useHashText');
export const useHashLoadingStatus = () =>
  useRequiredContext(HashLoadingStatusContext, 'useHashLoadingStatus');
