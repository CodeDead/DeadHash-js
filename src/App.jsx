import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell, Center, Loader, MantineProvider } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { AppHeader } from './components/AppHeader';
import { AppNavbar } from './components/AppNavbar';
import { DropZone } from './components/DropZone';
import { UpdateModal } from './components/UpdateModal';
import { checkForAppUpdates } from './services/updater';
import { useHash } from './state/hashContext';
import { useSettings } from './state/settingsContext';

const FileHashPage = lazy(() => import('./pages/FileHashPage'));
const TextHashPage = lazy(() => import('./pages/TextHashPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));

const App = () => {
  const { canDragDrop, autoUpdate, updateChecked, setUpdateChecked } = useSettings();
  const { setFilePath } = useHash();
  const [startupUpdate, setStartupUpdate] = useState(null);
  const [navOpened, { toggle: toggleNav, close: closeNav }] = useDisclosure(false);

  useEffect(() => {
    if (!autoUpdate || updateChecked) return;

    setUpdateChecked(true);

    checkForAppUpdates()
      .then((res) => {
        if (res?.updateAvailable) setStartupUpdate(res);
      })
      .catch(() => {
        // Silently ignore startup update network errors
      });
  }, [autoUpdate, updateChecked, setUpdateChecked]);

  return (
    <MantineProvider defaultColorScheme="auto" deduplicateInlineStyles>
      <BrowserRouter>
        <DropZone enabled={canDragDrop} onDrop={setFilePath} reRoute="/file">
          <AppShell
            header={{ height: 56 }}
            navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !navOpened } }}
          >
            <AppShell.Header>
              <AppHeader navOpened={navOpened} onToggleNav={toggleNav} />
            </AppShell.Header>
            <AppShell.Navbar p="sm">
              <AppNavbar onNavigate={closeNav} />
            </AppShell.Navbar>
            <AppShell.Main>
              <UpdateModal update={startupUpdate} onClose={() => setStartupUpdate(null)} />
              <Suspense
                fallback={
                  <Center mt="xl">
                    <Loader />
                  </Center>
                }
              >
                <Routes>
                  <Route path="/" element={<FileHashPage />} />
                  <Route path="/file" element={<FileHashPage />} />
                  <Route path="/text" element={<TextHashPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="*" element={<FileHashPage />} />
                </Routes>
              </Suspense>
            </AppShell.Main>
          </AppShell>
        </DropZone>
      </BrowserRouter>
    </MantineProvider>
  );
};

export default App;
