import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@mantine/core/styles.css';
import App from './App';
import { HashProvider } from './state/HashProvider';
import { SettingsProvider } from './state/SettingsProvider';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SettingsProvider>
      <HashProvider>
        <App />
      </HashProvider>
    </SettingsProvider>
  </StrictMode>,
);
