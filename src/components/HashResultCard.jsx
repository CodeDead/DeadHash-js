import { ActionIcon, Badge, Card, Group, Text, ThemeIcon, Tooltip } from '@mantine/core';
import { useClipboard } from '@mantine/hooks';
import { IconCheck, IconCopy } from '@tabler/icons-react';
import { useSettings } from '../state/settingsContext';
import { ContextMenuArea } from './ContextMenuArea';

export const HashResultCard = ({ hashType, hash, compareHash }) => {
  const { t } = useSettings();
  const clipboard = useClipboard({ timeout: 1500 });

  const trimmedCompare = compareHash?.trim();
  const isMatch = Boolean(trimmedCompare) && trimmedCompare.toLowerCase() === hash.toLowerCase();

  return (
    <Card withBorder>
      <Group justify="space-between" align="center" mb="xs">
        <Badge variant="light">{hashType}</Badge>
        <Group gap="xs">
          {isMatch ? (
            <ThemeIcon color="green" variant="light" size="sm">
              <IconCheck size={14} />
            </ThemeIcon>
          ) : null}
          <Tooltip label={t.copy} withArrow>
            <ActionIcon
              variant="subtle"
              size="sm"
              color={clipboard.copied ? 'green' : undefined}
              aria-label={t.copy}
              onClick={() => clipboard.copy(hash)}
            >
              {clipboard.copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      <ContextMenuArea onCopy={() => clipboard.copy(hash)}>
        <Text
          size="sm"
          ff="monospace"
          c={isMatch ? 'green' : undefined}
          style={{ overflowWrap: 'anywhere' }}
        >
          {hash}
        </Text>
      </ContextMenuArea>
    </Card>
  );
};
