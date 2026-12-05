import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Box, Center, Overlay, Paper, Stack, Text } from '@mantine/core';
import IconFileUpload from '@tabler/icons-react/icons/IconFileUpload';
import { subscribeDragDrop } from '../services/tauri';
import { useSettings } from '../state/settingsContext';

export const DropZone = ({ children, onDrop, enabled, reRoute }) => {
  const { t } = useSettings();
  const navigate = useNavigate();
  const [dragging, setDragging] = useState(false);
  const onDropRef = useRef(onDrop);
  const reRouteRef = useRef(reRoute);
  const navigateRef = useRef(navigate);

  useEffect(() => {
    onDropRef.current = onDrop;
    reRouteRef.current = reRoute;
    navigateRef.current = navigate;
  }, [onDrop, reRoute, navigate]);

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
          onDropRef.current?.(paths[0]);
          if (reRouteRef.current) navigateRef.current(reRouteRef.current);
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
                  {t.dropFilePrompt}
                </Text>
              </Stack>
            </Paper>
          </Center>
        </Overlay>
      ) : null}
    </Box>
  );
};
