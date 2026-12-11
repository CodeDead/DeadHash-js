import { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Divider, Loader, NavLink, Stack } from '@mantine/core';
import IconFile from '@tabler/icons-react/icons/IconFile';
import IconFiles from '@tabler/icons-react/icons/IconFiles';
import IconFileText from '@tabler/icons-react/icons/IconFileText';
import IconHelp from '@tabler/icons-react/icons/IconHelp';
import IconInfoCircle from '@tabler/icons-react/icons/IconInfoCircle';
import IconKey from '@tabler/icons-react/icons/IconKey';
import IconSettings from '@tabler/icons-react/icons/IconSettings';
import { openHelpDocumentation } from '../services/tauri';
import { useHashLoadingStatus } from '../state/hashContext';
import { useLocale } from '../state/settingsContext';

export const AppNavbar = ({ onNavigate, onError }) => {
  const { t } = useLocale();
  const { fileLoading, filesLoading, textLoading } = useHashLoadingStatus();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const openingHelpRef = useRef(false);

  const isFileRoute = pathname === '/' || pathname === '/file';

  const goTo = (path) => {
    onNavigate?.();
    if (path === '/file' && isFileRoute) return;
    if (pathname !== path) {
      navigate(path);
    }
  };

  const openHelp = () => {
    onNavigate?.();
    if (openingHelpRef.current) return;
    openingHelpRef.current = true;
    openHelpDocumentation()
      .catch((error) => {
        onError?.(String(error));
      })
      .finally(() => {
        openingHelpRef.current = false;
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
          rightSection={fileLoading ? <Loader size={14} /> : null}
          active={isFileRoute}
          onClick={() => goTo('/file')}
        />
        <NavLink
          label={t.files}
          leftSection={<IconFiles size={16} />}
          rightSection={filesLoading ? <Loader size={14} /> : null}
          active={pathname === '/files'}
          onClick={() => goTo('/files')}
        />
        <NavLink
          label={t.text}
          leftSection={<IconFileText size={16} />}
          rightSection={textLoading ? <Loader size={14} /> : null}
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
