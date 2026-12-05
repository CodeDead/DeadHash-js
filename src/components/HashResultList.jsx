import { Alert, Badge, Box, Group, Stack, Text, Title } from '@mantine/core';
import { IconBolt, IconCheck, IconClock, IconFile, IconX } from '@tabler/icons-react';
import { useHash } from '../state/hashContext';
import { useSettings } from '../state/settingsContext';
import { evaluateComparison } from '../utils/compare';
import { formatBytes, formatDuration, formatThroughput } from '../utils/format';
import { HashResultCard } from './HashResultCard';

export const HashResultList = ({ hashes, compareHash, stats }) => {
  const { t } = useSettings();
  const { algorithms } = useHash();

  if (!hashes?.length) return null;

  const comparison = evaluateComparison(hashes, compareHash, algorithms);
  const throughput = stats ? formatThroughput(stats.totalBytes, stats.elapsedMs) : null;

  let mismatchDetail = null;
  if (comparison && !comparison.matched) {
    if (!comparison.analysis.isValidHex) {
      mismatchDetail = t.compareInvalidHex;
    } else if (comparison.missingDisabledCandidates.length > 0) {
      const disabledLabels = comparison.missingDisabledCandidates
        .map((alg) => alg.label)
        .join(', ');
      mismatchDetail = t.compareDisabledHint.replace('{x}', disabledLabels);
    }
  }

  return (
    <Box mt="xs">
      <Group justify="space-between" align="center" gap="xs" mb="sm">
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
            {mismatchDetail ? (
              <Text size="xs" mt={4}>
                {mismatchDetail}
              </Text>
            ) : null}
          </Alert>
        )
      ) : null}

      <Stack gap="sm">
        {hashes.map((item) => (
          <HashResultCard
            key={`${item.type}-${item.hash}`}
            hashType={item.type}
            hash={item.hash}
            compareHash={compareHash}
          />
        ))}
      </Stack>
    </Box>
  );
};
