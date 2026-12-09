import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core';
import IconAlertCircle from '@tabler/icons-react/icons/IconAlertCircle';
import IconBolt from '@tabler/icons-react/icons/IconBolt';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconClock from '@tabler/icons-react/icons/IconClock';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconFile from '@tabler/icons-react/icons/IconFile';
import IconFiles from '@tabler/icons-react/icons/IconFiles';
import IconLetterCaseLower from '@tabler/icons-react/icons/IconLetterCaseLower';
import IconLetterCaseUpper from '@tabler/icons-react/icons/IconLetterCaseUpper';
import IconX from '@tabler/icons-react/icons/IconX';
import { useHashAlgorithms } from '../state/hashContext';
import { useHashDisplay, useLocale, useSettingsActions } from '../state/settingsContext';
import { copySelectionOrValue, copyTextToClipboard } from '../utils/clipboard';
import { evaluateMultiFileComparison } from '../utils/compare';
import {
  formatBytes,
  formatDuration,
  formatHash,
  formatHashesForClipboard,
  formatMultiFileHashesForClipboard,
  formatThroughput,
  getFileNameFromPath,
} from '../utils/format';
import { ContextMenuArea } from './ContextMenuArea';
import { VirusTotalButton } from './VirusTotalButton';

const HashCell = memo(({ hash, isMatch, onError }) => {
  const { t } = useLocale();
  const { uppercaseHashes } = useHashDisplay();
  const [copied, setCopied] = useState(false);
  const textRef = useRef(null);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const displayHash = formatHash(hash, uppercaseHashes);

  const markCopied = () => {
    if (!mountedRef.current) return;
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (mountedRef.current) setCopied(false);
    }, 1500);
  };

  const handleCopyFull = () => {
    copyTextToClipboard(displayHash)
      .then(markCopied)
      .catch((error) => {
        if (mountedRef.current) onError?.(String(error));
      });
  };

  const handleCopyContext = () => {
    copySelectionOrValue(textRef.current, displayHash)
      .then(markCopied)
      .catch((error) => {
        if (mountedRef.current) onError?.(String(error));
      });
  };

  return (
    <Group gap={4} wrap="nowrap" align="center">
      <ContextMenuArea onCopy={handleCopyContext}>
        <Tooltip label={displayHash} multiline maw={420} withArrow openDelay={250}>
          <Text
            ref={textRef}
            size="xs"
            ff="monospace"
            truncate="end"
            maw={180}
            fw={isMatch ? 600 : undefined}
            c={isMatch ? 'green' : undefined}
          >
            {displayHash}
          </Text>
        </Tooltip>
      </ContextMenuArea>
      <Tooltip label={copied ? t.copied : t.copy} withArrow>
        <ActionIcon
          variant="subtle"
          size="xs"
          color={copied ? 'green' : undefined}
          aria-label={t.copy}
          onClick={handleCopyFull}
        >
          {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
        </ActionIcon>
      </Tooltip>
    </Group>
  );
});

HashCell.displayName = 'HashCell';

const FileRowCopyButton = memo(({ hashes, onError }) => {
  const { t } = useLocale();
  const { uppercaseHashes } = useHashDisplay();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = () => {
    copyTextToClipboard(formatHashesForClipboard(hashes, uppercaseHashes))
      .then(() => {
        if (!mountedRef.current) return;
        setCopied(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          if (mountedRef.current) setCopied(false);
        }, 1500);
      })
      .catch((error) => {
        if (mountedRef.current) onError?.(String(error));
      });
  };

  return (
    <Tooltip label={copied ? t.copied : t.copyAll} withArrow>
      <ActionIcon
        variant="subtle"
        size="sm"
        color={copied ? 'green' : undefined}
        aria-label={t.copyAll}
        onClick={handleCopy}
      >
        {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
      </ActionIcon>
    </Tooltip>
  );
});

FileRowCopyButton.displayName = 'FileRowCopyButton';

export const MultiFileHashTable = ({ results, compareHash, stats, onError }) => {
  const { t } = useLocale();
  const { uppercaseHashes } = useHashDisplay();
  const { setUppercaseHashes } = useSettingsActions();
  const { algorithms } = useHashAlgorithms();
  const [copiedResultsRef, setCopiedResultsRef] = useState(null);
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const copiedAll = Boolean(results && copiedResultsRef === results);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const completedResults = useMemo(
    () =>
      Array.isArray(results)
        ? results.filter((item) => item?.status === 'completed' && item.hashes?.length > 0)
        : [],
    [results],
  );

  const errorCount = useMemo(
    () => (Array.isArray(results) ? results.filter((item) => item?.status === 'error').length : 0),
    [results],
  );

  const algorithmColumns = useMemo(() => {
    const columns = [];
    const seen = new Set();
    for (const item of completedResults) {
      for (const hashItem of item.hashes) {
        if (!seen.has(hashItem.type)) {
          seen.add(hashItem.type);
          columns.push(hashItem.type);
        }
      }
    }
    return columns;
  }, [completedResults]);

  const comparison = useMemo(
    () => evaluateMultiFileComparison(results, compareHash, algorithms),
    [results, compareHash, algorithms],
  );

  const throughput = useMemo(
    () => (stats ? formatThroughput(stats.totalBytes, stats.elapsedMs) : null),
    [stats],
  );

  if (!results?.length) return null;

  const handleCopyAll = () => {
    const targetResults = results;
    copyTextToClipboard(formatMultiFileHashesForClipboard(completedResults, uppercaseHashes))
      .then(() => {
        if (!mountedRef.current) return;
        setCopiedResultsRef(targetResults);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          if (mountedRef.current) setCopiedResultsRef(null);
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
          <Group gap="xs">
            <Badge variant="light" color="gray" tt="none" leftSection={<IconFiles size={13} />}>
              {completedResults.length}
            </Badge>
            {errorCount > 0 ? (
              <Badge
                variant="light"
                color="red"
                tt="none"
                leftSection={<IconAlertCircle size={13} />}
              >
                {t.filesFailed.replace('{x}', String(errorCount))}
              </Badge>
            ) : null}
            {stats ? (
              <>
                <Badge variant="light" color="gray" tt="none" leftSection={<IconFile size={13} />}>
                  {formatBytes(stats.totalBytes)}
                </Badge>
                <Badge variant="light" color="gray" tt="none" leftSection={<IconClock size={13} />}>
                  {formatDuration(stats.elapsedMs)}
                </Badge>
                {throughput ? (
                  <Badge
                    variant="light"
                    color="gray"
                    tt="none"
                    leftSection={<IconBolt size={13} />}
                  >
                    {throughput}
                  </Badge>
                ) : null}
              </>
            ) : null}
          </Group>
        </Group>

        {completedResults.length > 0 ? (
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
        ) : null}
      </Group>

      {comparison ? (
        comparison.matched ? (
          <Alert variant="light" color="green" icon={<IconCheck size={18} />} mb="sm">
            {t.compareFilesMatch
              .replace('{count}', String(comparison.matchedCount))
              .replace('{algos}', comparison.matchedTypes.join(', '))}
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

      <Card withBorder p={0}>
        <Table.ScrollContainer minWidth={500}>
          <Table striped highlightOnHover verticalSpacing="xs" horizontalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t.file}</Table.Th>
                <Table.Th>{t.actions}</Table.Th>
                {algorithmColumns.length > 0 ? (
                  algorithmColumns.map((alg) => (
                    <Table.Th key={alg}>
                      <Badge variant="light" size="sm">
                        {alg}
                      </Badge>
                    </Table.Th>
                  ))
                ) : (
                  <Table.Th>{t.errorTitle}</Table.Th>
                )}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {results.map((row) => {
                const fileName = getFileNameFromPath(row.path);
                if (row.status === 'error') {
                  return (
                    <Table.Tr key={row.path}>
                      <Table.Td>
                        <Group gap={6} wrap="nowrap">
                          <ThemeIcon color="red" variant="light" size="xs">
                            <IconAlertCircle size={12} />
                          </ThemeIcon>
                          <Tooltip label={row.path} multiline maw={420} withArrow openDelay={250}>
                            <Text size="sm" fw={500} truncate="end" maw={220} c="red">
                              {fileName}
                            </Text>
                          </Tooltip>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Text size="xs" c="dimmed">
                          —
                        </Text>
                      </Table.Td>
                      <Table.Td colSpan={Math.max(algorithmColumns.length, 1)}>
                        <Text size="xs" c="red">
                          {row.error}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  );
                }

                const hashByType = new Map(row.hashes.map((item) => [item.type, item.hash]));
                const matchedTypesForRow = comparison?.matchesByPath?.get(row.path) ?? null;
                const rowMatched = Boolean(matchedTypesForRow);

                return (
                  <Table.Tr key={row.path}>
                    <Table.Td>
                      <Group gap={6} wrap="nowrap">
                        {rowMatched ? (
                          <ThemeIcon color="green" variant="light" size="xs">
                            <IconCheck size={12} />
                          </ThemeIcon>
                        ) : null}
                        <Stack gap={0} miw={0}>
                          <Tooltip label={row.path} multiline maw={420} withArrow openDelay={250}>
                            <Text
                              size="sm"
                              fw={500}
                              truncate="end"
                              maw={220}
                              c={rowMatched ? 'green' : undefined}
                            >
                              {fileName}
                            </Text>
                          </Tooltip>
                          {row.stats ? (
                            <Text size="xs" c="dimmed">
                              {formatBytes(row.stats.totalBytes)}
                            </Text>
                          ) : null}
                        </Stack>
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <FileRowCopyButton hashes={row.hashes} onError={onError} />
                        <VirusTotalButton hashes={row.hashes} onError={onError} compact />
                      </Group>
                    </Table.Td>
                    {algorithmColumns.map((alg) => {
                      const hashValue = hashByType.get(alg);
                      return (
                        <Table.Td key={alg}>
                          {hashValue ? (
                            <HashCell
                              hash={hashValue}
                              isMatch={Boolean(matchedTypesForRow?.has(alg))}
                              onError={onError}
                            />
                          ) : (
                            <Text size="xs" c="dimmed">
                              —
                            </Text>
                          )}
                        </Table.Td>
                      );
                    })}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
    </Box>
  );
};
