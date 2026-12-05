import { createContext, useContext } from 'react';

export const HashContext = createContext(null);
export const HashActionsContext = createContext(null);
export const HashAlgorithmsContext = createContext(null);

export const useHash = () => {
  const context = useContext(HashContext);
  if (!context) {
    throw new Error('useHash must be used within HashProvider');
  }
  return context;
};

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
