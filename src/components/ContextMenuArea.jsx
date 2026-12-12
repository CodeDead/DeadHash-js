import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Menu, Portal } from '@mantine/core';
import IconClipboard from '@tabler/icons-react/icons/IconClipboard';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import { useLocale } from '../state/settingsContext';
import { canReadClipboard } from '../utils/clipboard';
import { getContextMenuPosition, isContextMenuTargetFocused } from '../utils/contextMenu';

const isEditableElement = (target) => {
  if (!target || typeof target !== 'object') return false;
  const tagName = String(target.tagName ?? '').toUpperCase();
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || Boolean(target.isContentEditable);
};

export const FloatingContextMenu = ({ position, onClose, children }) => {
  const isOpen = Boolean(position);

  useEffect(() => {
    if (!isOpen) return undefined;

    window.addEventListener('click', onClose);
    window.addEventListener('contextmenu', onClose, true);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('contextmenu', onClose, true);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
    };
  }, [isOpen, onClose]);

  if (!position) return null;

  return (
    <Portal>
      <Box pos="fixed" top={position.y} left={position.x} style={{ pointerEvents: 'none' }}>
        <Menu
          key={position.id}
          opened
          position="bottom-start"
          onClose={onClose}
          shadow="md"
          width={160}
        >
          <Menu.Target>
            <Box w={1} h={1} />
          </Menu.Target>
          <Menu.Dropdown style={{ pointerEvents: 'auto' }}>{children}</Menu.Dropdown>
        </Menu>
      </Box>
    </Portal>
  );
};

export const ContextMenuArea = ({ children, onCopy, onPaste, disabled = false }) => {
  const { t } = useLocale();
  const [menuPos, setMenuPos] = useState(null);
  const openIdRef = useRef(0);
  const pasteSupported = Boolean(onPaste) && canReadClipboard();
  const hasActions = !disabled && Boolean(onCopy || pasteSupported);
  if (!hasActions && menuPos) {
    setMenuPos(null);
  }
  const activeMenuPos = hasActions ? menuPos : null;

  const closeMenu = useCallback(() => setMenuPos(null), []);

  const handleContextMenu = (event) => {
    if (!hasActions) return;
    if (onPaste && !pasteSupported && isEditableElement(event.target)) {
      return;
    }
    event.preventDefault();
    openIdRef.current += 1;

    const { x, y } = getContextMenuPosition(event);
    const targetWasFocused = isContextMenuTargetFocused(event.currentTarget);

    setMenuPos({ x, y, id: openIdRef.current, targetWasFocused });
  };

  const preventFocusSteal = (event) => {
    event.preventDefault();
  };

  return (
    <>
      <Box w="100%" onContextMenu={handleContextMenu}>
        {children}
      </Box>
      <FloatingContextMenu position={activeMenuPos} onClose={closeMenu}>
        {onCopy ? (
          <Menu.Item
            leftSection={<IconCopy size={16} />}
            onMouseDown={preventFocusSteal}
            onClick={() => {
              onCopy();
              closeMenu();
            }}
          >
            {t.copy}
          </Menu.Item>
        ) : null}
        {pasteSupported ? (
          <Menu.Item
            leftSection={<IconClipboard size={16} />}
            onMouseDown={preventFocusSteal}
            onClick={() => {
              onPaste({ wasFocused: Boolean(activeMenuPos?.targetWasFocused) });
              closeMenu();
            }}
          >
            {t.paste}
          </Menu.Item>
        ) : null}
      </FloatingContextMenu>
    </>
  );
};
