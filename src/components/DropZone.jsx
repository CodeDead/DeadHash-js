import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Box, Center, Overlay, Paper, Stack, Text } from '@mantine/core';
import { IconFileUpload } from '@tabler/icons-react';
import { subscribeDragDrop } from '../services/tauri';
import { useSettings } from '../state/settingsContext';

export const DropZone = ({ children, onDrop, enabled, reRoute }) => {
  const { t } = useSettings();
  const navigate = useNavigate();
  const [dragging, setDragging] = useState(false);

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
          onDrop?.(paths[0]);
          if (reRoute) navigate(reRoute);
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
  }, [enabled, onDrop, reRoute, navigate]);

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
