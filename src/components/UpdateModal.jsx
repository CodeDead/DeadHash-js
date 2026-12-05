import { Button, Group, Modal, Text } from '@mantine/core';
import { openExternalUrl } from '../services/tauri';
import { useSettings } from '../state/settingsContext';

export const UpdateModal = ({ update, onClose, onError }) => {
  const { t } = useSettings();

  if (!update?.updateAvailable) return null;

  const hasActions = Boolean(update.downloadUrl || update.infoUrl);

  const handleDownload = async () => {
    if (update.downloadUrl) {
      try {
        await openExternalUrl(update.downloadUrl);
      } catch (error) {
        onError?.(String(error));
      }
    }
    onClose();
  };

  const handleInfo = async () => {
    if (update.infoUrl) {
      try {
        await openExternalUrl(update.infoUrl);
      } catch (error) {
        onClose();
        onError?.(String(error));
      }
    }
  };

  return (
    <Modal opened onClose={onClose} title={t.updateAvailable} centered>
      <Text size="sm" mb="lg">
        {t.newVersion.replace('{x}', update.version)}
      </Text>
      <Group justify="flex-end">
        <Button variant={hasActions ? 'default' : 'filled'} onClick={onClose}>
          {hasActions ? t.cancel : t.ok}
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
