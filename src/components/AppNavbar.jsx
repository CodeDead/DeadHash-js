import { useLocation, useNavigate } from 'react-router';
import { Divider, NavLink, Stack } from '@mantine/core';
import {
  IconFile,
  IconFileText,
  IconHelp,
  IconInfoCircle,
  IconKey,
  IconSettings,
} from '@tabler/icons-react';
import { openHelpDocumentation } from '../services/tauri';
import { useSettings } from '../state/settingsContext';

export const AppNavbar = ({ onNavigate, onError }) => {
  const { t } = useSettings();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const isFileRoute = pathname === '/' || pathname === '/file';

  const goTo = (path) => {
    onNavigate?.();
    if (pathname !== path) {
      navigate(path);
    }
  };

  const openHelp = () => {
    onNavigate?.();
    openHelpDocumentation().catch((error) => {
      onError?.(String(error));
    });
  };

  return (
    <Stack gap="xs">
      <NavLink
        label={t.cryptography}
        leftSection={<IconKey size={18} />}
        defaultOpened
        childrenOffset={24}
      >
        <NavLink
          label={t.file}
          leftSection={<IconFile size={16} />}
          active={isFileRoute}
          onClick={() => goTo('/file')}
        />
        <NavLink
          label={t.text}
          leftSection={<IconFileText size={16} />}
          active={pathname === '/text'}
          onClick={() => goTo('/text')}
        />
      </NavLink>

      <Divider />

      <NavLink
        label={t.settings}
        leftSection={<IconSettings size={18} />}
        active={pathname === '/settings'}
        onClick={() => goTo('/settings')}
      />

      <Divider />

      <NavLink label={t.help} leftSection={<IconHelp size={18} />} onClick={openHelp} />

      <NavLink
        label={t.about}
        leftSection={<IconInfoCircle size={18} />}
        active={pathname === '/about'}
        onClick={() => goTo('/about')}
      />
    </Stack>
  );
};
