import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Box, Center, Overlay, Paper, Stack, Text } from '@mantine/core';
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
  const onDropSingleRef = useRef(onDropSingle);
  const onDropMultipleRef = useRef(onDropMultiple);
  const onMultipleResolvingStartRef = useRef(onMultipleResolvingStart);
  const onMultipleResolvingEndRef = useRef(onMultipleResolvingEnd);
  const onErrorRef = useRef(onError);
  const singleBusyRef = useRef(singleBusy);
  const multipleBusyRef = useRef(multipleBusy);
  const singleRouteRef = useRef(singleRoute);
  const multipleRouteRef = useRef(multipleRoute);
  const pathnameRef = useRef(pathname);
  const navigateRef = useRef(navigate);

  useEffect(() => {
    onDropSingleRef.current = onDropSingle;
    onDropMultipleRef.current = onDropMultiple;
    onMultipleResolvingStartRef.current = onMultipleResolvingStart;
    onMultipleResolvingEndRef.current = onMultipleResolvingEnd;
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
      if (pathnameRef.current === multipleRouteRef.current) {
        return 'multiple';
      }
      if (Array.isArray(paths) && paths.length > 1 && Boolean(onDropMultipleRef.current)) {
        return 'multiple';
      }
      return 'single';
    };

    const isBusyForIntent = (intent) => {
      if (resolving) return true;
      if (intent === 'multiple') {
        return multipleBusyRef.current;
      }
      return singleBusyRef.current;
    };

    const handleDropPaths = async (rawPaths) => {
      if (!rawPaths?.length || resolving) return;
      const initialIntent = resolveDragIntent(rawPaths);
      if (isBusyForIntent(initialIntent)) return;

      resolving = true;
      const trackMultipleResolving = Boolean(onDropMultipleRef.current) && !multipleBusyRef.current;
      let startedMultipleResolving = false;
      let releasedMultipleResolving = false;
      let resolveIndicatorTimer = null;

      const beginMultipleResolving = () => {
        if (
          !trackMultipleResolving ||
          startedMultipleResolving ||
          releasedMultipleResolving ||
          !active ||
          multipleBusyRef.current
        ) {
          return;
        }
        startedMultipleResolving = true;
        onMultipleResolvingStartRef.current?.();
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
          onMultipleResolvingEndRef.current?.();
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
        const expandDirectories = !(initialIntent === 'single' && multipleBusyRef.current);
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

        const isMultipleRoute = pathnameRef.current === multipleRouteRef.current;
        const useMultiple =
          (isMultipleRoute || hadDirectory || files.length > 1) &&
          Boolean(onDropMultipleRef.current);

        if (useMultiple) {
          const ownedResolving = startedMultipleResolving;
          releaseMultipleResolving();
          if (!ownedResolving && multipleBusyRef.current) return;
          const accepted = onDropMultipleRef.current(files);
          if (accepted !== false && multipleRouteRef.current && !isMultipleRoute) {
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
        const intent =
          pathnameRef.current === multipleRouteRef.current
            ? 'multiple'
            : (currentDragIntent ?? 'single');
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
        <Overlay fixed opacity={0.55} blur={2} zIndex={1000}>
          <Center h="100%">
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
          </Center>
        </Overlay>
      ) : null}
    </Box>
  );
};
