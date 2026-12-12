import { Button, Tooltip } from '@mantine/core';
import IconExternalLink from '@tabler/icons-react/icons/IconExternalLink';
import { useExternalOpener } from '../hooks/useExternalOpener';
import { openExternalUrl } from '../services/tauri';
import { useLocale } from '../state/settingsContext';
import { getVirusTotalFileUrl } from '../utils/virustotal';

export const VirusTotalButton = ({ hashes, onError }) => {
  const { t } = useLocale();
  const handleOpen = useExternalOpener(openExternalUrl, onError);
  const url = getVirusTotalFileUrl(hashes);

  if (!url) return null;

  return (
    <Tooltip label={t.openInVirusTotal} withArrow>
      <Button
        variant="default"
        rightSection={<IconExternalLink size={16} />}
        onClick={() => handleOpen(url)}
      >
        {t.virusTotal}
      </Button>
    </Tooltip>
  );
};
