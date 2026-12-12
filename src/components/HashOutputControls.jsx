import { ActionIcon, Alert, Button, Group, Text, Tooltip } from '@mantine/core';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconInfoCircle from '@tabler/icons-react/icons/IconInfoCircle';
import IconLetterCaseLower from '@tabler/icons-react/icons/IconLetterCaseLower';
import IconLetterCaseUpper from '@tabler/icons-react/icons/IconLetterCaseUpper';
import IconX from '@tabler/icons-react/icons/IconX';
import { useHashDisplay, useLocale, useSettingsActions } from '../state/settingsContext';
import { buildCompareMismatchDetails } from '../utils/compare';

export const HashOutputActions = ({ copiedAll, onCopyAll }) => {
  const { t } = useLocale();
  const { uppercaseHashes } = useHashDisplay();
  const { setUppercaseHashes } = useSettingsActions();

  return (
    <Group gap="xs">
      <Tooltip label={t.uppercaseHashes} withArrow>
        <ActionIcon
          variant={uppercaseHashes ? 'light' : 'default'}
          size={30}
          aria-label={t.uppercaseHashes}
          aria-pressed={uppercaseHashes}
          onClick={() => setUppercaseHashes(!uppercaseHashes)}
        >
          {uppercaseHashes ? <IconLetterCaseUpper size={16} /> : <IconLetterCaseLower size={16} />}
        </ActionIcon>
      </Tooltip>

      <Button
        variant={copiedAll ? 'light' : 'default'}
        size="xs"
        color={copiedAll ? 'green' : undefined}
        leftSection={copiedAll ? <IconCheck size={14} /> : <IconCopy size={14} />}
        onClick={onCopyAll}
      >
        {copiedAll ? t.copied : t.copyAll}
      </Button>
    </Group>
  );
};

export const HashOutputAlerts = ({ algorithmsDiverged, comparison, matchMessage }) => {
  const { t } = useLocale();
  const mismatchDetails = buildCompareMismatchDetails(comparison, t);

  return (
    <>
      {algorithmsDiverged ? (
        <Alert variant="light" color="blue" icon={<IconInfoCircle size={18} />} mb="sm">
          {t.algorithmsChangedNotice}
        </Alert>
      ) : null}

      {comparison ? (
        comparison.matched ? (
          <Alert variant="light" color="green" icon={<IconCheck size={18} />} mb="sm">
            {matchMessage}
          </Alert>
        ) : (
          <Alert variant="light" color="red" icon={<IconX size={18} />} mb="sm">
            <Text size="sm" fw={500}>
              {t.compareNoMatch}
            </Text>
            {mismatchDetails.map((detail) => (
              <Text key={detail} size="xs" mt={4}>
                {detail}
              </Text>
            ))}
          </Alert>
        )
      ) : null}
    </>
  );
};
