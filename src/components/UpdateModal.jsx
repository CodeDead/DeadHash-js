import { useRef } from 'react';
import { Button, Group, Modal, Text } from '@mantine/core';
import { openExternalUrl } from '../services/tauri';
import { useLocale } from '../state/settingsContext';

export const UpdateModal = ({ update, onClose, onError }) => {
  const { t } = useLocale();
  const openingRef = useRef(false);
  const opened = Boolean(update?.updateAvailable);
  const hasActions = Boolean(update?.downloadUrl || update?.infoUrl);

  const handleDownload = async () => {
    if (openingRef.current) return;
    if (update?.downloadUrl) {
      openingRef.current = true;
      try {
        await openExternalUrl(update.downloadUrl);
      } catch (error) {
        onError?.(String(error));
      } finally {
        openingRef.current = false;
      }
    }
    onClose();
  };

  const handleInfo = async () => {
    if (openingRef.current || !update?.infoUrl) return;
    openingRef.current = true;
    try {
      await openExternalUrl(update.infoUrl);
    } catch (error) {
      onClose();
      onError?.(String(error));
    } finally {
      openingRef.current = false;
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t.updateAvailable} centered>
      <Text size="sm" mb="lg">
        {t.newVersion.replace('{x}', update?.version ?? '')}
      </Text>
      <Group justify="flex-end">
        <Button variant={hasActions ? 'default' : 'filled'} onClick={onClose}>
          {hasActions ? t.cancel : t.ok}
        </Button>
        {update?.infoUrl ? (
          <Button variant="light" onClick={handleInfo}>
            {t.information}
          </Button>
        ) : null}
        {update?.downloadUrl ? <Button onClick={handleDownload}>{t.download}</Button> : null}
      </Group>
    </Modal>
  );
};
