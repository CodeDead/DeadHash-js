import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Box, Center, Overlay, Paper, Stack, Text } from '@mantine/core';
import IconFileUpload from '@tabler/icons-react/icons/IconFileUpload';
import { subscribeDragDrop } from '../services/tauri';
import { useLocale } from '../state/settingsContext';

export const DropZone = ({
  children,
  onDropSingle,
  onDropMultiple,
  enabled,
  singleRoute = '/file',
  multipleRoute = '/files',
}) => {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [dragging, setDragging] = useState(false);
  const onDropSingleRef = useRef(onDropSingle);
  const onDropMultipleRef = useRef(onDropMultiple);
  const singleRouteRef = useRef(singleRoute);
  const multipleRouteRef = useRef(multipleRoute);
  const pathnameRef = useRef(pathname);
  const navigateRef = useRef(navigate);

  useEffect(() => {
    onDropSingleRef.current = onDropSingle;
    onDropMultipleRef.current = onDropMultiple;
    singleRouteRef.current = singleRoute;
    multipleRouteRef.current = multipleRoute;
    pathnameRef.current = pathname;
    navigateRef.current = navigate;
  }, [onDropSingle, onDropMultiple, singleRoute, multipleRoute, pathname, navigate]);

  useEffect(() => {
    if (!enabled) return undefined;

    let unlisten;
    let active = true;

    subscribeDragDrop((event) => {
      if (!active) return;

      const { type, paths } = event.payload;
      if (type === 'enter' || type === 'over') {
        setDragging(true);
      } else if (type === 'drop') {
        setDragging(false);
        if (paths?.length > 0) {
          const isMultipleRoute = pathnameRef.current === multipleRouteRef.current;
          if ((isMultipleRoute || paths.length > 1) && onDropMultipleRef.current) {
            onDropMultipleRef.current(paths);
            if (multipleRouteRef.current && !isMultipleRoute) {
              navigateRef.current(multipleRouteRef.current);
            }
          } else {
            onDropSingleRef.current?.(paths[0]);
            if (singleRouteRef.current && pathnameRef.current !== singleRouteRef.current) {
              navigateRef.current(singleRouteRef.current);
            }
          }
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
