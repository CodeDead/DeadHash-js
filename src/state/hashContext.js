import { createContext, useContext } from 'react';

export const HashContext = createContext(null);

export const useHash = () => {
  const context = useContext(HashContext);
  if (!context) {
    throw new Error('useHash must be used within HashProvider');
  }
  return context;
};
