import { useEffect, useRef, useState } from 'react';
import { Box, Menu, Portal } from '@mantine/core';
import IconClipboard from '@tabler/icons-react/icons/IconClipboard';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import { useLocale } from '../state/settingsContext';
import { canReadClipboard } from '../utils/clipboard';

const isEditableElement = (target) => {
  if (!target || typeof target !== 'object') return false;
  const tagName = String(target.tagName ?? '').toUpperCase();
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || Boolean(target.isContentEditable);
};

export const ContextMenuArea = ({ children, onCopy, onPaste, disabled = false }) => {
  const { t } = useLocale();
  const [menuPos, setMenuPos] = useState(null);
  const openIdRef = useRef(0);
  const pasteSupported = Boolean(onPaste) && canReadClipboard();
  const hasActions = !disabled && Boolean(onCopy || pasteSupported);
  const isOpen = hasActions && Boolean(menuPos);

  useEffect(() => {
    if (!isOpen) return undefined;

    const close = () => setMenuPos(null);
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('blur', close);
    };
  }, [isOpen]);

  const handleContextMenu = (event) => {
    if (!hasActions) return;
    if (onPaste && !pasteSupported && isEditableElement(event.target)) {
      return;
    }
    event.preventDefault();
    openIdRef.current += 1;

    let x = event.clientX;
    let y = event.clientY;
    if (x === 0 && y === 0 && typeof event.currentTarget?.getBoundingClientRect === 'function') {
      const rect = event.currentTarget.getBoundingClientRect();
      x = Math.round(rect.left + Math.min(rect.width / 2, 24));
      y = Math.round(rect.top + Math.min(rect.height / 2, 24));
    }

    setMenuPos({ x, y, id: openIdRef.current });
  };

  const preventFocusSteal = (event) => {
    event.preventDefault();
  };

  return (
    <>
      <Box w="100%" onContextMenu={handleContextMenu}>
        {children}
      </Box>
      {isOpen ? (
        <Portal>
          <Box pos="fixed" top={menuPos.y} left={menuPos.x} style={{ pointerEvents: 'none' }}>
            <Menu
              key={menuPos.id}
              opened
              position="bottom-start"
              onClose={() => setMenuPos(null)}
              shadow="md"
              width={160}
            >
              <Menu.Target>
                <Box w={1} h={1} />
              </Menu.Target>
              <Menu.Dropdown style={{ pointerEvents: 'auto' }}>
                {onCopy ? (
                  <Menu.Item
                    leftSection={<IconCopy size={16} />}
                    onMouseDown={preventFocusSteal}
                    onClick={() => {
                      onCopy();
                      setMenuPos(null);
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
                      onPaste();
                      setMenuPos(null);
                    }}
                  >
                    {t.paste}
                  </Menu.Item>
                ) : null}
              </Menu.Dropdown>
            </Menu>
          </Box>
        </Portal>
      ) : null}
    </>
  );
};
