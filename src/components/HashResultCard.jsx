import { memo, useRef } from 'react';
import { ActionIcon, Badge, Card, Group, Text, ThemeIcon, Tooltip } from '@mantine/core';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import { useMountedRef } from '../hooks/useMountedRef';
import { useTransientValue } from '../hooks/useTransientValue';
import { useHashDisplay, useLocale } from '../state/settingsContext';
import { copySelectionOrValue, copyTextToClipboard } from '../utils/clipboard';
import { formatHash } from '../utils/format';
import { ContextMenuArea } from './ContextMenuArea';

export const HashResultCard = memo(({ hashType, hash, isMatch, onError }) => {
  const { t } = useLocale();
  const { uppercaseHashes } = useHashDisplay();
  const [copiedFlag, triggerCopied] = useTransientValue(1500);
  const copied = Boolean(copiedFlag);
  const hashTextRef = useRef(null);
  const mountedRef = useMountedRef();

  const displayHash = formatHash(hash, uppercaseHashes);

  const handleCopyFull = () => {
    copyTextToClipboard(displayHash)
      .then(() => triggerCopied())
      .catch((error) => {
        if (mountedRef.current) onError?.(String(error));
      });
  };

  const handleCopyContext = () => {
    copySelectionOrValue(hashTextRef.current, displayHash)
      .then(() => triggerCopied())
      .catch((error) => {
        if (mountedRef.current) onError?.(String(error));
      });
  };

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
          <Tooltip label={copied ? t.copied : t.copy} withArrow>
            <ActionIcon
              variant="subtle"
              size="sm"
              color={copied ? 'green' : undefined}
              aria-label={t.copy}
              onClick={handleCopyFull}
            >
              {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      <ContextMenuArea onCopy={handleCopyContext}>
        <Text
          ref={hashTextRef}
          size="sm"
          ff="monospace"
          c={isMatch ? 'green' : undefined}
          style={{ overflowWrap: 'anywhere' }}
        >
          {displayHash}
        </Text>
      </ContextMenuArea>
    </Card>
  );
});

HashResultCard.displayName = 'HashResultCard';
