import { useEffect, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import IconBolt from '@tabler/icons-react/icons/IconBolt';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconClock from '@tabler/icons-react/icons/IconClock';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconFile from '@tabler/icons-react/icons/IconFile';
import IconLetterCaseLower from '@tabler/icons-react/icons/IconLetterCaseLower';
import IconLetterCaseUpper from '@tabler/icons-react/icons/IconLetterCaseUpper';
import IconX from '@tabler/icons-react/icons/IconX';
import { useHashAlgorithms } from '../state/hashContext';
import { useSettings } from '../state/settingsContext';
import { copyTextToClipboard } from '../utils/clipboard';
import { evaluateComparison } from '../utils/compare';
import {
  formatBytes,
  formatDuration,
  formatHashesForClipboard,
  formatThroughput,
} from '../utils/format';
import { HashResultCard } from './HashResultCard';

export const HashResultList = ({ hashes, compareHash, stats, onError }) => {
  const { t, uppercaseHashes, setUppercaseHashes } = useSettings();
  const { algorithms } = useHashAlgorithms();
  const [copiedAll, setCopiedAll] = useState(false);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!hashes?.length) return null;

  const comparison = evaluateComparison(hashes, compareHash, algorithms);
  const throughput = stats ? formatThroughput(stats.totalBytes, stats.elapsedMs) : null;
  const trimmedCompareLower = compareHash?.trim().toLowerCase() ?? '';

  const handleCopyAll = () => {
    copyTextToClipboard(formatHashesForClipboard(hashes, uppercaseHashes))
      .then(() => {
        if (!mountedRef.current) return;
        setCopiedAll(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          if (mountedRef.current) setCopiedAll(false);
        }, 1500);
      })
      .catch((error) => {
        if (mountedRef.current) onError?.(String(error));
      });
  };

  const mismatchDetails = [];
  if (comparison && !comparison.matched) {
    if (!comparison.analysis.isValidHex) {
      mismatchDetails.push(t.compareInvalidHex);
    } else {
      if (comparison.missingUncalculatedCandidates.length > 0) {
        const uncalculatedLabels = comparison.missingUncalculatedCandidates
          .map((alg) => alg.label)
          .join(', ');
        mismatchDetails.push(t.compareRecalculateHint.replace('{x}', uncalculatedLabels));
      }
      if (comparison.missingDisabledCandidates.length > 0) {
        const disabledLabels = comparison.missingDisabledCandidates
          .map((alg) => alg.label)
          .join(', ');
        mismatchDetails.push(t.compareDisabledHint.replace('{x}', disabledLabels));
      }
    }
  }

  return (
    <Box mt="xs">
      <Group justify="space-between" align="center" gap="xs" mb="sm">
        <Group align="center" gap="xs">
          <Title order={4}>{t.output}</Title>
          {stats ? (
            <Group gap="xs">
              <Badge variant="light" color="gray" tt="none" leftSection={<IconFile size={13} />}>
                {formatBytes(stats.totalBytes)}
              </Badge>
              <Badge variant="light" color="gray" tt="none" leftSection={<IconClock size={13} />}>
                {formatDuration(stats.elapsedMs)}
              </Badge>
              {throughput ? (
                <Badge variant="light" color="gray" tt="none" leftSection={<IconBolt size={13} />}>
                  {throughput}
                </Badge>
              ) : null}
            </Group>
          ) : null}
        </Group>

        <Group gap="xs">
          <Tooltip label={t.uppercaseHashes} withArrow>
            <ActionIcon
              variant={uppercaseHashes ? 'light' : 'default'}
              size={30}
              aria-label={t.uppercaseHashes}
              aria-pressed={uppercaseHashes}
              onClick={() => setUppercaseHashes(!uppercaseHashes)}
            >
              {uppercaseHashes ? (
                <IconLetterCaseUpper size={16} />
              ) : (
                <IconLetterCaseLower size={16} />
              )}
            </ActionIcon>
          </Tooltip>

          <Button
            variant={copiedAll ? 'light' : 'default'}
            size="xs"
            color={copiedAll ? 'green' : undefined}
            leftSection={copiedAll ? <IconCheck size={14} /> : <IconCopy size={14} />}
            onClick={handleCopyAll}
          >
            {copiedAll ? t.copied : t.copyAll}
          </Button>
        </Group>
      </Group>

      {comparison ? (
        comparison.matched ? (
          <Alert variant="light" color="green" icon={<IconCheck size={18} />} mb="sm">
            {t.compareMatch.replace('{x}', comparison.matchedTypes.join(', '))}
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

      <Stack gap="sm">
        {hashes.map((item) => (
          <HashResultCard
            key={`${item.type}-${item.hash}`}
            hashType={item.type}
            hash={item.hash}
            isMatch={
              Boolean(trimmedCompareLower) && trimmedCompareLower === item.hash.toLowerCase()
            }
            onError={onError}
          />
        ))}
      </Stack>
    </Box>
  );
};
