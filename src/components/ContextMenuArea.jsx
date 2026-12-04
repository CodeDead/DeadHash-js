import { useEffect, useState } from 'react';
import { Box, Menu, Portal } from '@mantine/core';
import { IconClipboard, IconCopy } from '@tabler/icons-react';
import { useSettings } from '../state/settingsContext';

export const ContextMenuArea = ({ children, onCopy, onPaste }) => {
  const { t } = useSettings();
  const [menuPos, setMenuPos] = useState(null);

  useEffect(() => {
    if (!menuPos) return undefined;

    const close = () => setMenuPos(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menuPos]);

  const handleContextMenu = (event) => {
    event.preventDefault();
    setMenuPos({ x: event.clientX, y: event.clientY });
  };

  return (
    <>
      <Box w="100%" onContextMenu={handleContextMenu}>
        {children}
      </Box>
      {menuPos ? (
        <Portal>
          <Box pos="fixed" top={menuPos.y} left={menuPos.x}>
            <Menu opened onClose={() => setMenuPos(null)} shadow="md" width={160}>
              <Menu.Target>
                <Box w={1} h={1} />
              </Menu.Target>
              <Menu.Dropdown>
                {onCopy ? (
                  <Menu.Item
                    leftSection={<IconCopy size={16} />}
                    onClick={() => {
                      onCopy();
                      setMenuPos(null);
                    }}
                  >
                    {t.copy}
                  </Menu.Item>
                ) : null}
                {onPaste ? (
                  <Menu.Item
                    leftSection={<IconClipboard size={16} />}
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
