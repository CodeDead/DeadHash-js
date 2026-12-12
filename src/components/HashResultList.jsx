import { useMemo } from 'react';
import { Box, Group, Stack, Title } from '@mantine/core';
import { useMountedRef } from '../hooks/useMountedRef';
import { useTransientValue } from '../hooks/useTransientValue';
import { useHashAlgorithms } from '../state/hashContext';
import { hasAlgorithmDivergence } from '../state/hashState';
import { useHashDisplay, useLocale } from '../state/settingsContext';
import { copyTextToClipboard } from '../utils/clipboard';
import { evaluateComparison } from '../utils/compare';
import { formatHashesForClipboard } from '../utils/format';
import { HashOutputActions, HashOutputAlerts } from './HashOutputControls';
import { HashResultCard } from './HashResultCard';
import { HashStatsBadges } from './HashStatsBadges';

export const HashResultList = ({ hashes, compareHash, stats, onError }) => {
  const { t } = useLocale();
  const { uppercaseHashes } = useHashDisplay();
  const { algorithms } = useHashAlgorithms();
  const [copiedHashesRef, triggerCopiedHashes] = useTransientValue(1500);
  const mountedRef = useMountedRef();
  const copiedAll = Boolean(hashes && copiedHashesRef === hashes);

  const comparison = useMemo(
    () => evaluateComparison(hashes, compareHash, algorithms),
    [hashes, compareHash, algorithms],
  );
  const matchedTypeSet = useMemo(
    () => (comparison?.matched ? new Set(comparison.matchedTypes) : null),
    [comparison],
  );
  const algorithmsDiverged = useMemo(
    () =>
      hasAlgorithmDivergence(
        hashes?.map((item) => item.type),
        algorithms,
      ),
    [hashes, algorithms],
  );

  if (!hashes?.length) return null;

  const handleCopyAll = () => {
    const targetHashes = hashes;
    copyTextToClipboard(formatHashesForClipboard(targetHashes, uppercaseHashes))
      .then(() => triggerCopiedHashes(targetHashes))
      .catch((error) => {
        if (mountedRef.current) onError?.(String(error));
      });
  };

  return (
    <Box mt="xs">
      <Group justify="space-between" align="center" gap="xs" mb="sm">
        <Group align="center" gap="xs">
          <Title order={4}>{t.output}</Title>
          {stats ? (
            <Group gap="xs">
              <HashStatsBadges stats={stats} />
            </Group>
          ) : null}
        </Group>

        <HashOutputActions copiedAll={copiedAll} onCopyAll={handleCopyAll} />
      </Group>

      <HashOutputAlerts
        algorithmsDiverged={algorithmsDiverged}
        comparison={comparison}
        matchMessage={
          comparison?.matched
            ? t.compareMatch.replace('{x}', comparison.matchedTypes.join(', '))
            : ''
        }
      />

      <Stack gap="sm">
        {hashes.map((item) => (
          <HashResultCard
            key={`${item.type}-${item.hash}`}
            hashType={item.type}
            hash={item.hash}
            isMatch={Boolean(matchedTypeSet?.has(item.type))}
            onError={onError}
          />
        ))}
      </Stack>
    </Box>
  );
};
