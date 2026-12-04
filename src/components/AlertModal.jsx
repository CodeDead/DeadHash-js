import { Button, Group, Modal, Text } from '@mantine/core';
import { useSettings } from '../state/settingsContext';

export const AlertModal = ({ opened, title, message, onClose }) => {
  const { t } = useSettings();

  return (
    <Modal opened={opened} onClose={onClose} title={title} centered>
      <Text size="sm" mb="lg">
        {message}
      </Text>
      <Group justify="flex-end">
        <Button onClick={onClose}>{t.ok}</Button>
      </Group>
    </Modal>
  );
};
