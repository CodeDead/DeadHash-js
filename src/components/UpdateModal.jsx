import { useEffect, useRef } from 'react';
import { Button, Group, Modal, Text } from '@mantine/core';
import { useMountedRef } from '../hooks/useMountedRef';
import { openExternalUrl } from '../services/tauri';
import { useLocale } from '../state/settingsContext';

export const UpdateModal = ({ update, onClose, onError }) => {
  const { t } = useLocale();
  const openingRef = useRef(false);
  const mountedRef = useMountedRef();
  const updateRef = useRef(update);
  const opened = Boolean(update?.updateAvailable);
  const hasActions = Boolean(update?.downloadUrl || update?.infoUrl);

  useEffect(() => {
    updateRef.current = update;
  }, [update]);

  const openUpdateLink = async (url, { closeOnSuccess = false } = {}) => {
    if (openingRef.current || !url) return;
    const targetUpdate = update;
    openingRef.current = true;
    try {
      await openExternalUrl(url);
      if (closeOnSuccess && mountedRef.current && updateRef.current === targetUpdate) {
        onClose();
      }
    } catch (error) {
      if (mountedRef.current && updateRef.current === targetUpdate) {
        onClose();
        onError?.(String(error));
      }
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
          <Button variant="light" onClick={() => openUpdateLink(update.infoUrl)}>
            {t.information}
          </Button>
        ) : null}
        {update?.downloadUrl ? (
          <Button onClick={() => openUpdateLink(update.downloadUrl, { closeOnSuccess: true })}>
            {t.download}
          </Button>
        ) : null}
      </Group>
    </Modal>
  );
};
