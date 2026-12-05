import { Button, Group, Modal, Text } from '@mantine/core';
import { openExternalUrl } from '../services/tauri';
import { useSettings } from '../state/settingsContext';

export const UpdateModal = ({ update, onClose }) => {
  const { t } = useSettings();

  if (!update?.updateAvailable) return null;

  const handleDownload = () => {
    if (update.downloadUrl) openExternalUrl(update.downloadUrl);
    onClose();
  };

  const handleInfo = () => {
    if (update.infoUrl) openExternalUrl(update.infoUrl);
  };

  return (
    <Modal opened onClose={onClose} title={t.updateAvailable} centered>
      <Text size="sm" mb="lg">
        {t.newVersion.replace('{x}', update.version)}
      </Text>
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          {t.cancel}
        </Button>
        {update.infoUrl ? (
          <Button variant="light" onClick={handleInfo}>
            {t.information}
          </Button>
        ) : null}
        {update.downloadUrl ? <Button onClick={handleDownload}>{t.download}</Button> : null}
      </Group>
    </Modal>
  );
};
