import { createContext, useContext } from 'react';

export const HashActionsContext = createContext(null);
export const HashAlgorithmsContext = createContext(null);
export const HashFileContext = createContext(null);
export const HashFileProgressContext = createContext(null);
export const HashFilesContext = createContext(null);
export const HashFilesProgressContext = createContext(null);
export const HashTextContext = createContext(null);
export const HashLoadingStatusContext = createContext(null);

export const useHashActions = () => {
  const context = useContext(HashActionsContext);
  if (!context) {
    throw new Error('useHashActions must be used within HashProvider');
  }
  return context;
};

export const useHashAlgorithms = () => {
  const context = useContext(HashAlgorithmsContext);
  if (!context) {
    throw new Error('useHashAlgorithms must be used within HashProvider');
  }
  return context;
};

export const useHashFile = () => {
  const context = useContext(HashFileContext);
  if (!context) {
    throw new Error('useHashFile must be used within HashProvider');
  }
  return context;
};

export const useHashFileProgress = () => useContext(HashFileProgressContext);

export const useHashFiles = () => {
  const context = useContext(HashFilesContext);
  if (!context) {
    throw new Error('useHashFiles must be used within HashProvider');
  }
  return context;
};

export const useHashFilesProgress = () => useContext(HashFilesProgressContext);

export const useHashText = () => {
  const context = useContext(HashTextContext);
  if (!context) {
    throw new Error('useHashText must be used within HashProvider');
  }
  return context;
};

export const useHashLoadingStatus = () => {
  const context = useContext(HashLoadingStatusContext);
  if (!context) {
    throw new Error('useHashLoadingStatus must be used within HashProvider');
  }
  return context;
};
