import { Button, Tooltip } from '@mantine/core';
import IconExternalLink from '@tabler/icons-react/icons/IconExternalLink';
import { openExternalUrl } from '../services/tauri';
import { useSettings } from '../state/settingsContext';
import { getVirusTotalFileUrl } from '../utils/virustotal';

export const VirusTotalButton = ({ hashes, onError }) => {
  const { t } = useSettings();
  const url = getVirusTotalFileUrl(hashes);

  if (!url) return null;

  const handleOpen = async () => {
    try {
      await openExternalUrl(url);
    } catch (error) {
      onError?.(String(error));
    }
  };

  return (
    <Tooltip label={t.openInVirusTotal} withArrow>
      <Button variant="default" rightSection={<IconExternalLink size={16} />} onClick={handleOpen}>
        {t.virusTotal}
      </Button>
    </Tooltip>
  );
};
