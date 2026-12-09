import { useRef } from 'react';
import { ActionIcon, Button, Tooltip } from '@mantine/core';
import IconExternalLink from '@tabler/icons-react/icons/IconExternalLink';
import { openExternalUrl } from '../services/tauri';
import { useLocale } from '../state/settingsContext';
import { getVirusTotalFileUrl } from '../utils/virustotal';

export const VirusTotalButton = ({ hashes, onError, compact = false }) => {
  const { t } = useLocale();
  const openingRef = useRef(false);
  const url = getVirusTotalFileUrl(hashes);

  if (!url) return null;

  const handleOpen = async () => {
    if (openingRef.current) return;
    openingRef.current = true;
    try {
      await openExternalUrl(url);
    } catch (error) {
      onError?.(String(error));
    } finally {
      openingRef.current = false;
    }
  };

  if (compact) {
    return (
      <Tooltip label={t.openInVirusTotal} withArrow>
        <ActionIcon variant="subtle" size="sm" aria-label={t.openInVirusTotal} onClick={handleOpen}>
          <IconExternalLink size={16} />
        </ActionIcon>
      </Tooltip>
    );
  }

  return (
    <Tooltip label={t.openInVirusTotal} withArrow>
      <Button variant="default" rightSection={<IconExternalLink size={16} />} onClick={handleOpen}>
        {t.virusTotal}
      </Button>
    </Tooltip>
  );
};
