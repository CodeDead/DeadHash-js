import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Box, Overlay, Paper, Stack, Text } from '@mantine/core';
import IconFileUpload from '@tabler/icons-react/icons/IconFileUpload';
import { resolveInputPaths, subscribeDragDrop } from '../services/tauri';
import { useLocale } from '../state/settingsContext';

const SINGLE_DROP_RESOLVE_INDICATOR_DELAY_MS = 120;

export const DropZone = ({
  children,
  onDropSingle,
  onDropMultiple,
  onMultipleResolvingStart,
  onMultipleResolvingEnd,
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
  const [dragIntent, setDragIntent] = useState(null);
  const latestRef = useRef({
    onDropSingle,
    onDropMultiple,
    onMultipleResolvingStart,
    onMultipleResolvingEnd,
    onError,
    singleBusy,
    multipleBusy,
    singleRoute,
    multipleRoute,
    pathname,
    navigate,
  });

  useEffect(() => {
    latestRef.current = {
      onDropSingle,
      onDropMultiple,
      onMultipleResolvingStart,
      onMultipleResolvingEnd,
      onError,
      singleBusy,
      multipleBusy,
      singleRoute,
      multipleRoute,
      pathname,
      navigate,
    };
  }, [
    onDropSingle,
    onDropMultiple,
    onMultipleResolvingStart,
    onMultipleResolvingEnd,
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
    let resolving = false;
    let currentDragIntent = null;
    let releaseActiveResolving = null;

    const resolveDragIntent = (paths) => {
      const latest = latestRef.current;
      if (latest.pathname === latest.multipleRoute) {
        return 'multiple';
      }
      if (Array.isArray(paths) && paths.length > 1 && Boolean(latest.onDropMultiple)) {
        return 'multiple';
      }
      return 'single';
    };

    const isBusyForIntent = (intent) => {
      if (resolving) return true;
      return intent === 'multiple' ? latestRef.current.multipleBusy : latestRef.current.singleBusy;
    };

    const handleDropPaths = async (rawPaths) => {
      if (!rawPaths?.length || resolving) return;
      const initialIntent = resolveDragIntent(rawPaths);
      if (isBusyForIntent(initialIntent)) return;

      resolving = true;
      const trackMultipleResolving =
        Boolean(latestRef.current.onDropMultiple) && !latestRef.current.multipleBusy;
      let startedMultipleResolving = false;
      let releasedMultipleResolving = false;
      let resolveIndicatorTimer = null;

      const beginMultipleResolving = () => {
        if (
          !trackMultipleResolving ||
          startedMultipleResolving ||
          releasedMultipleResolving ||
          !active ||
          latestRef.current.multipleBusy
        ) {
          return;
        }
        startedMultipleResolving = true;
        latestRef.current.onMultipleResolvingStart?.();
      };

      const releaseMultipleResolving = () => {
        if (resolveIndicatorTimer !== null) {
          clearTimeout(resolveIndicatorTimer);
          resolveIndicatorTimer = null;
        }
        if (releaseActiveResolving === releaseMultipleResolving) {
          releaseActiveResolving = null;
        }
        if (startedMultipleResolving && !releasedMultipleResolving) {
          releasedMultipleResolving = true;
          latestRef.current.onMultipleResolvingEnd?.();
        }
      };

      releaseActiveResolving = releaseMultipleResolving;

      if (trackMultipleResolving) {
        if (initialIntent === 'multiple') {
          beginMultipleResolving();
        } else {
          resolveIndicatorTimer = setTimeout(() => {
            resolveIndicatorTimer = null;
            beginMultipleResolving();
          }, SINGLE_DROP_RESOLVE_INDICATOR_DELAY_MS);
        }
      }

      try {
        const expandDirectories = !(initialIntent === 'single' && latestRef.current.multipleBusy);
        let resolved;
        try {
          resolved = await resolveInputPaths(rawPaths, true, expandDirectories);
        } catch {
          resolved = { files: rawPaths, hadDirectory: false };
        }
        if (!active) return;

        const files = Array.isArray(resolved?.files) ? resolved.files : [];
        const hadDirectory = Boolean(resolved?.hadDirectory);
        if (!expandDirectories && hadDirectory) return;
        if (files.length === 0) return;

        const latest = latestRef.current;
        const isMultipleRoute = latest.pathname === latest.multipleRoute;
        const useMultiple =
          (isMultipleRoute || hadDirectory || files.length > 1) && Boolean(latest.onDropMultiple);

        if (useMultiple) {
          const ownedResolving = startedMultipleResolving;
          releaseMultipleResolving();
          if (!ownedResolving && latestRef.current.multipleBusy) return;
          const accepted = latestRef.current.onDropMultiple(files);
          if (accepted !== false && latestRef.current.multipleRoute && !isMultipleRoute) {
            latestRef.current.navigate(latestRef.current.multipleRoute);
          }
        } else {
          if (latest.singleBusy) return;
          latest.onDropSingle?.(files[0]);
          if (
            latest.singleRoute &&
            latest.pathname !== latest.singleRoute &&
            latest.pathname !== '/'
          ) {
            latest.navigate(latest.singleRoute);
          }
        }
      } catch (error) {
        if (active) latestRef.current.onError?.(String(error));
      } finally {
        resolving = false;
        releaseMultipleResolving();
      }
    };

    subscribeDragDrop((event) => {
      if (!active) return;

      const { type, paths } = event.payload;
      if (type === 'enter') {
        currentDragIntent = resolveDragIntent(paths);
        const canDrop = !isBusyForIntent(currentDragIntent);
        setDragIntent(canDrop ? currentDragIntent : null);
        setDragging(canDrop);
      } else if (type === 'over') {
        const latest = latestRef.current;
        const intent =
          latest.pathname === latest.multipleRoute ? 'multiple' : (currentDragIntent ?? 'single');
        const canDrop = !isBusyForIntent(intent);
        setDragIntent(canDrop ? intent : null);
        setDragging(canDrop);
      } else if (type === 'drop') {
        currentDragIntent = null;
        setDragging(false);
        setDragIntent(null);
        if (paths?.length > 0) {
          handleDropPaths(paths);
        }
      } else {
        currentDragIntent = null;
        setDragging(false);
        setDragIntent(null);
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
      currentDragIntent = null;
      releaseActiveResolving?.();
      setDragging(false);
      setDragIntent(null);
      unlisten?.();
    };
  }, [enabled]);

  return (
    <Box pos="relative" mih="100vh">
      {children}
      {enabled && dragging ? (
        <Overlay fixed center backgroundOpacity={0.55} blur={2} zIndex={1000}>
          <Paper p="xl" withBorder>
            <Stack align="center" gap="xs">
              <IconFileUpload size={40} />
              <Text fw={600} size="lg">
                {dragIntent === 'multiple' || pathname === multipleRoute
                  ? t.dropFilesPrompt
                  : t.dropFilePrompt}
              </Text>
            </Stack>
          </Paper>
        </Overlay>
      ) : null}
    </Box>
  );
};
