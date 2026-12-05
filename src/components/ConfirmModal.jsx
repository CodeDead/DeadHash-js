import { Button, Group, Modal, Text } from '@mantine/core';
import { useLocale } from '../state/settingsContext';

export const ConfirmModal = ({ opened, title, message, onConfirm, onClose }) => {
  const { t } = useLocale();

  const handleConfirm = () => {
    onConfirm?.();
    onClose();
  };

  return (
    <Modal opened={opened} onClose={onClose} title={title} centered>
      <Text size="sm" mb="lg">
        {message}
      </Text>
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          {t.no}
        </Button>
        <Button onClick={handleConfirm}>{t.yes}</Button>
      </Group>
    </Modal>
  );
};
