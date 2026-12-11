import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Box, Center, Overlay, Paper, Stack, Text } from '@mantine/core';
import IconFileUpload from '@tabler/icons-react/icons/IconFileUpload';
import { resolveInputPaths, subscribeDragDrop } from '../services/tauri';
import { useLocale } from '../state/settingsContext';

export const DropZone = ({
  children,
  onDropSingle,
  onDropMultiple,
  onError,
  enabled,
  singleBusy = false,
  multipleBusy = false,
  singleRoute = '/file',
  multipleRoute = '/files',
}) => {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [dragging, setDragging] = useState(false);
  const onDropSingleRef = useRef(onDropSingle);
  const onDropMultipleRef = useRef(onDropMultiple);
  const onErrorRef = useRef(onError);
  const singleBusyRef = useRef(singleBusy);
  const multipleBusyRef = useRef(multipleBusy);
  const singleRouteRef = useRef(singleRoute);
  const multipleRouteRef = useRef(multipleRoute);
  const pathnameRef = useRef(pathname);
  const navigateRef = useRef(navigate);
  const resolvingRef = useRef(false);

  useEffect(() => {
    onDropSingleRef.current = onDropSingle;
    onDropMultipleRef.current = onDropMultiple;
    onErrorRef.current = onError;
    singleBusyRef.current = singleBusy;
    multipleBusyRef.current = multipleBusy;
    singleRouteRef.current = singleRoute;
    multipleRouteRef.current = multipleRoute;
    pathnameRef.current = pathname;
    navigateRef.current = navigate;
  }, [
    onDropSingle,
    onDropMultiple,
    onError,
    singleBusy,
    multipleBusy,
    singleRoute,
    multipleRoute,
    pathname,
    navigate,
  ]);

  useEffect(() => {
    if (!enabled) return undefined;

    let unlisten;
    let active = true;

    const isCurrentRouteBusy = () => {
      const current = pathnameRef.current;
      if (current === multipleRouteRef.current) return multipleBusyRef.current;
      if (current === '/' || current === singleRouteRef.current) return singleBusyRef.current;
      return false;
    };

    const handleDropPaths = async (rawPaths) => {
      if (!rawPaths?.length || resolvingRef.current) return;
      if (isCurrentRouteBusy()) return;

      resolvingRef.current = true;
      try {
        let resolved;
        try {
          resolved = await resolveInputPaths(rawPaths, true);
        } catch {
          resolved = { files: rawPaths, hadDirectory: false };
        }
        if (!active) return;

        const files = Array.isArray(resolved?.files) ? resolved.files : [];
        const hadDirectory = Boolean(resolved?.hadDirectory);
        if (files.length === 0) return;

        const isMultipleRoute = pathnameRef.current === multipleRouteRef.current;
        const useMultiple =
          (isMultipleRoute || hadDirectory || files.length > 1) &&
          Boolean(onDropMultipleRef.current);

        if (useMultiple) {
          if (multipleBusyRef.current) return;
          onDropMultipleRef.current(files);
          if (multipleRouteRef.current && !isMultipleRoute) {
            navigateRef.current(multipleRouteRef.current);
          }
        } else {
          if (singleBusyRef.current) return;
          onDropSingleRef.current?.(files[0]);
          if (
            singleRouteRef.current &&
            pathnameRef.current !== singleRouteRef.current &&
            pathnameRef.current !== '/'
          ) {
            navigateRef.current(singleRouteRef.current);
          }
        }
      } catch (error) {
        if (active) onErrorRef.current?.(String(error));
      } finally {
        resolvingRef.current = false;
      }
    };

    subscribeDragDrop((event) => {
      if (!active) return;

      const { type, paths } = event.payload;
      if (type === 'enter' || type === 'over') {
        setDragging(!isCurrentRouteBusy());
      } else if (type === 'drop') {
        setDragging(false);
        if (paths?.length > 0) {
          handleDropPaths(paths);
        }
      } else {
        setDragging(false);
      }
    })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Ignore outside Tauri runtime
      });

    return () => {
      active = false;
      setDragging(false);
      unlisten?.();
    };
  }, [enabled]);

  return (
    <Box pos="relative" mih="100vh">
      {children}
      {enabled && dragging ? (
        <Overlay fixed opacity={0.55} blur={2} zIndex={1000}>
          <Center h="100%">
            <Paper p="xl" withBorder>
              <Stack align="center" gap="xs">
                <IconFileUpload size={40} />
                <Text fw={600} size="lg">
                  {pathname === multipleRoute ? t.dropFilesPrompt : t.dropFilePrompt}
                </Text>
              </Stack>
            </Paper>
          </Center>
        </Overlay>
      ) : null}
    </Box>
  );
};
