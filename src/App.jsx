import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell, Center, Loader, MantineProvider } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { AlertModal } from './components/AlertModal';
import { AppHeader } from './components/AppHeader';
import { AppNavbar } from './components/AppNavbar';
import { DropZone } from './components/DropZone';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UpdateModal } from './components/UpdateModal';
import FileHashPage from './pages/FileHashPage';
import { checkForAppUpdates, shouldCheckForUpdates } from './services/updater';
import { useHashActions, useHashLoadingStatus } from './state/hashContext';
import { useSettings } from './state/settingsContext';
import { shouldEnableDragDrop } from './state/settingsState';

const FilesHashPage = lazy(() => import('./pages/FilesHashPage'));
const TextHashPage = lazy(() => import('./pages/TextHashPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));

const App = () => {
  const { canDragDrop, autoUpdate, isFlatpak, isFlatpakResolved, t } = useSettings();
  const { setFilePath, addFilesPaths, beginFilesResolving, endFilesResolving } = useHashActions();
  const { fileLoading, filesLoading } = useHashLoadingStatus();
  const dragDropEnabled = shouldEnableDragDrop({
    canDragDrop,
    isFlatpak,
    isFlatpakResolved,
  });
  const initialAutoUpdateRef = useRef(autoUpdate);
  const updateCheckedRef = useRef(false);
  const [startupUpdate, setStartupUpdate] = useState(null);
  const [appError, setAppError] = useState(null);
  const [navOpened, { toggle: toggleNav, close: closeNav }] = useDisclosure(false);

  useEffect(() => {
    if (updateCheckedRef.current || !isFlatpakResolved) return undefined;
    if (
      !shouldCheckForUpdates({
        autoUpdate: initialAutoUpdateRef.current,
        isFlatpak,
        isFlatpakResolved,
      })
    ) {
      updateCheckedRef.current = true;
      return undefined;
    }

    let active = true;
    const controller = new AbortController();

    checkForAppUpdates({ signal: controller.signal })
      .then((res) => {
        if (!active) return;
        updateCheckedRef.current = true;
        if (res?.updateAvailable) setStartupUpdate(res);
      })
      .catch(() => {
        if (active) updateCheckedRef.current = true;
        // Silently ignore startup update network errors
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [isFlatpak, isFlatpakResolved]);

  return (
    <MantineProvider defaultColorScheme="auto" deduplicateInlineStyles>
      <ErrorBoundary title={t.errorTitle} reloadLabel={t.reload}>
        <BrowserRouter>
          <DropZone
            enabled={dragDropEnabled}
            singleBusy={fileLoading}
            multipleBusy={filesLoading}
            onDropSingle={setFilePath}
            onDropMultiple={addFilesPaths}
            onMultipleResolvingStart={beginFilesResolving}
            onMultipleResolvingEnd={endFilesResolving}
            onError={setAppError}
            singleRoute="/file"
            multipleRoute="/files"
          >
            <AppShell
              header={{ height: 56 }}
              navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !navOpened } }}
            >
              <AppShell.Header>
                <AppHeader navOpened={navOpened} onToggleNav={toggleNav} />
              </AppShell.Header>
              <AppShell.Navbar p="sm">
                <AppNavbar onNavigate={closeNav} onError={setAppError} />
              </AppShell.Navbar>
              <AppShell.Main>
                <AlertModal
                  opened={Boolean(appError)}
                  title={t.errorTitle}
                  message={appError}
                  onClose={() => setAppError(null)}
                />
                <UpdateModal
                  update={startupUpdate}
                  onClose={() => setStartupUpdate(null)}
                  onError={setAppError}
                />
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
                    <Route path="/files" element={<FilesHashPage />} />
                    <Route path="/text" element={<TextHashPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="*" element={<Navigate to="/file" replace />} />
                  </Routes>
                </Suspense>
              </AppShell.Main>
            </AppShell>
          </DropZone>
        </BrowserRouter>
      </ErrorBoundary>
    </MantineProvider>
  );
};

export default App;
