import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  CloseButton,
  Group,
  Menu,
  Portal,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import IconAlertCircle from '@tabler/icons-react/icons/IconAlertCircle';
import IconArrowDown from '@tabler/icons-react/icons/IconArrowDown';
import IconArrowUp from '@tabler/icons-react/icons/IconArrowUp';
import IconArrowsSort from '@tabler/icons-react/icons/IconArrowsSort';
import IconBolt from '@tabler/icons-react/icons/IconBolt';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconClock from '@tabler/icons-react/icons/IconClock';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconExternalLink from '@tabler/icons-react/icons/IconExternalLink';
import IconFile from '@tabler/icons-react/icons/IconFile';
import IconFiles from '@tabler/icons-react/icons/IconFiles';
import IconInfoCircle from '@tabler/icons-react/icons/IconInfoCircle';
import IconLetterCaseLower from '@tabler/icons-react/icons/IconLetterCaseLower';
import IconLetterCaseUpper from '@tabler/icons-react/icons/IconLetterCaseUpper';
import IconRefresh from '@tabler/icons-react/icons/IconRefresh';
import IconSearch from '@tabler/icons-react/icons/IconSearch';
import IconX from '@tabler/icons-react/icons/IconX';
import { useVirtualWindow } from '../hooks/useVirtualWindow';
import { openExternalUrl } from '../services/tauri';
import { useHashAlgorithms } from '../state/hashContext';
import { hasAlgorithmDivergence } from '../state/hashState';
import { useHashDisplay, useLocale, useSettingsActions } from '../state/settingsContext';
import { copySelectionOrValue, copyTextToClipboard } from '../utils/clipboard';
import { detectDuplicateFiles, evaluateMultiFileComparison } from '../utils/compare';
import {
  buildDisambiguatedParents,
  formatBytes,
  formatDuration,
  formatHash,
  formatHashesForClipboard,
  formatMultiFileHashesForClipboard,
  formatThroughput,
  getFileNameFromPath,
} from '../utils/format';
import { getVirusTotalFileUrl } from '../utils/virustotal';

const DUPLICATE_BADGE_COLORS = ['violet', 'blue', 'cyan', 'teal', 'grape', 'orange'];
const SHORT_ALGORITHMS = new Set(['CRC1', 'CRC8', 'CRC16', 'CRC24', 'CRC32', 'XXH32']);
const FILE_COLUMN_WIDTH = 240;
const ACTIONS_COLUMN_WIDTH = 104;
const SHORT_ALGO_COLUMN_WIDTH = 132;
const DEFAULT_ALGO_COLUMN_WIDTH = 220;
const ERROR_COLUMN_WIDTH = 360;
const TABLE_MAX_HEIGHT = 520;
const ROW_HEIGHT_COMPACT = 54;
const ROW_HEIGHT_WITH_PARENT = 68;
const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const STICKY_HEADER_CELL_STYLE = {
  position: 'sticky',
  left: 0,
  zIndex: 3,
  backgroundColor: 'var(--mantine-color-body)',
  boxShadow: 'inset -1px 0 0 var(--mantine-color-default-border)',
};

const STICKY_EVEN_CELL_STYLE = {
  position: 'sticky',
  left: 0,
  zIndex: 2,
  backgroundColor: 'var(--mantine-color-body)',
  boxShadow: 'inset -1px 0 0 var(--mantine-color-default-border)',
};

const STICKY_ODD_CELL_STYLE = {
  position: 'sticky',
  left: 0,
  zIndex: 2,
  backgroundColor: 'var(--table-striped-color)',
  boxShadow: 'inset -1px 0 0 var(--mantine-color-default-border)',
};

const HASH_TEXT_STYLE = {
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontFamily: 'var(--mantine-font-family-monospace)',
  fontSize: 'var(--mantine-font-size-xs)',
};

const CELL_FLEX_STYLE = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  minWidth: 0,
};

const SPACER_CELL_STYLE = { padding: 0, border: 0 };

const getAlgorithmColumnWidth = (alg) =>
  SHORT_ALGORITHMS.has(alg) ? SHORT_ALGO_COLUMN_WIDTH : DEFAULT_ALGO_COLUMN_WIDTH;

const MultiFileTableRow = memo(
  ({
    entry,
    algorithmColumns,
    parentHint,
    matchedTypesForRow,
    dupInfo,
    uppercaseHashes,
    isStriped,
    rowHeight,
    busy,
    isRetryingRow,
    isRowCopied,
    copiedCellAlg,
    labels,
    onCopyCell,
    onCopyRow,
    onOpenVirusTotal,
    onRemoveFile,
    onRetryFile,
  }) => {
    const { row, path, fileName, hashByType, formattedSize, virusTotalUrl } = entry;
    const rowBg = isStriped ? 'var(--table-striped-color)' : 'var(--mantine-color-body)';
    const stickyStyle = isStriped ? STICKY_ODD_CELL_STYLE : STICKY_EVEN_CELL_STYLE;

    if (row.status === 'error') {
      return (
        <Table.Tr style={{ height: rowHeight, backgroundColor: rowBg }}>
          <Table.Td style={stickyStyle}>
            <Group gap={6} wrap="nowrap" miw={0}>
              <ThemeIcon color="red" variant="light" size="xs">
                <IconAlertCircle size={12} />
              </ThemeIcon>
              <Stack gap={0} miw={0} flex={1}>
                <Text size="sm" fw={500} truncate="end" c="red" title={path}>
                  {fileName}
                </Text>
                {parentHint ? (
                  <Text size="xs" c="dimmed" truncate="end" title={path}>
                    {parentHint}
                  </Text>
                ) : null}
              </Stack>
            </Group>
          </Table.Td>
          <Table.Td>
            <Group gap={4} wrap="nowrap">
              {onRetryFile ? (
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  loading={isRetryingRow}
                  disabled={busy && !isRetryingRow}
                  title={labels.retryFile}
                  aria-label={labels.retryFile}
                  onClick={() => onRetryFile(path)}
                >
                  <IconRefresh size={16} />
                </ActionIcon>
              ) : null}
              {onRemoveFile ? (
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  color="gray"
                  disabled={busy}
                  title={labels.removeFile}
                  aria-label={labels.removeFile}
                  onClick={() => onRemoveFile(path)}
                >
                  <IconX size={16} />
                </ActionIcon>
              ) : null}
            </Group>
          </Table.Td>
          <Table.Td colSpan={Math.max(algorithmColumns.length, 1)}>
            <Text size="xs" c="red" truncate="end" title={row.error}>
              {row.error}
            </Text>
          </Table.Td>
        </Table.Tr>
      );
    }

    const rowMatched = Boolean(matchedTypesForRow);
    const dupColor = dupInfo
      ? DUPLICATE_BADGE_COLORS[(dupInfo.groupId - 1) % DUPLICATE_BADGE_COLORS.length]
      : null;

    return (
      <Table.Tr style={{ height: rowHeight, backgroundColor: rowBg }}>
        <Table.Td style={stickyStyle}>
          <Group gap={6} wrap="nowrap" miw={0}>
            {rowMatched ? (
              <ThemeIcon color="green" variant="light" size="xs">
                <IconCheck size={12} />
              </ThemeIcon>
            ) : null}
            <Stack gap={1} miw={0} flex={1}>
              <Text
                size="sm"
                fw={500}
                truncate="end"
                c={rowMatched ? 'green' : undefined}
                title={path}
              >
                {fileName}
              </Text>
              {parentHint ? (
                <Text size="xs" c="dimmed" truncate="end" title={path}>
                  {parentHint}
                </Text>
              ) : null}
              <Group gap={6} wrap="nowrap">
                {formattedSize ? (
                  <Text size="xs" c="dimmed">
                    {formattedSize}
                  </Text>
                ) : null}
                {dupInfo ? (
                  <Badge size="xs" variant="light" color={dupColor} tt="none">
                    {labels.duplicateGroup.replace('{x}', String(dupInfo.groupId))}
                  </Badge>
                ) : null}
              </Group>
            </Stack>
          </Group>
        </Table.Td>
        <Table.Td>
          <Group gap={4} wrap="nowrap">
            <ActionIcon
              variant="subtle"
              size="sm"
              color={isRowCopied ? 'green' : undefined}
              title={isRowCopied ? labels.copied : labels.copyAll}
              aria-label={labels.copyAll}
              onClick={() => onCopyRow(path, row.hashes)}
            >
              {isRowCopied ? <IconCheck size={16} /> : <IconCopy size={16} />}
            </ActionIcon>
            {virusTotalUrl ? (
              <ActionIcon
                variant="subtle"
                size="sm"
                title={labels.openInVirusTotal}
                aria-label={labels.openInVirusTotal}
                onClick={() => onOpenVirusTotal(virusTotalUrl)}
              >
                <IconExternalLink size={16} />
              </ActionIcon>
            ) : null}
            {onRemoveFile ? (
              <ActionIcon
                variant="subtle"
                size="sm"
                color="gray"
                disabled={busy}
                title={labels.removeFile}
                aria-label={labels.removeFile}
                onClick={() => onRemoveFile(path)}
              >
                <IconX size={16} />
              </ActionIcon>
            ) : null}
          </Group>
        </Table.Td>
        {algorithmColumns.map((alg) => {
          const hashValue = hashByType.get(alg);
          if (!hashValue) {
            return (
              <Table.Td key={alg}>
                <Text size="xs" c="dimmed">
                  —
                </Text>
              </Table.Td>
            );
          }

          const displayHash = formatHash(hashValue, uppercaseHashes);
          const isMatch = Boolean(matchedTypesForRow?.has(alg));
          const isCellCopied = copiedCellAlg === alg;

          return (
            <Table.Td key={alg}>
              <div style={CELL_FLEX_STYLE}>
                <span
                  data-hash-value={displayHash}
                  data-hash-path={path}
                  data-hash-alg={alg}
                  title={displayHash}
                  style={{
                    ...HASH_TEXT_STYLE,
                    fontWeight: isMatch ? 600 : undefined,
                    color: isMatch ? 'var(--mantine-color-green-text)' : undefined,
                  }}
                >
                  {displayHash}
                </span>
                <ActionIcon
                  variant="subtle"
                  size="xs"
                  color={isCellCopied ? 'green' : undefined}
                  title={isCellCopied ? labels.copied : labels.copy}
                  aria-label={labels.copy}
                  onClick={() => onCopyCell(path, alg, displayHash)}
                >
                  {isCellCopied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                </ActionIcon>
              </div>
            </Table.Td>
          );
        })}
      </Table.Tr>
    );
  },
);

MultiFileTableRow.displayName = 'MultiFileTableRow';

export const MultiFileHashTable = memo(
  ({
    results,
    compareHash,
    stats,
    busy = false,
    retryingPath = null,
    onRemoveFile,
    onRetryFile,
    onError,
  }) => {
    const { t } = useLocale();
    const { uppercaseHashes } = useHashDisplay();
    const { setUppercaseHashes } = useSettingsActions();
    const { algorithms } = useHashAlgorithms();
    const [copiedResultsRef, setCopiedResultsRef] = useState(null);
    const [copiedTarget, setCopiedTarget] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [sortBy, setSortBy] = useState('default');
    const [contextMenu, setContextMenu] = useState(null);
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const deferredCompareHash = useDeferredValue(compareHash);
    const copyAllTimerRef = useRef(null);
    const cellCopyTimerRef = useRef(null);
    const openingVtRef = useRef(false);
    const contextMenuIdRef = useRef(0);
    const mountedRef = useRef(true);
    const uppercaseRef = useRef(uppercaseHashes);
    const copiedAll = Boolean(results && copiedResultsRef === results);

    useEffect(() => {
      uppercaseRef.current = uppercaseHashes;
    }, [uppercaseHashes]);

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        if (copyAllTimerRef.current) clearTimeout(copyAllTimerRef.current);
        if (cellCopyTimerRef.current) clearTimeout(cellCopyTimerRef.current);
      };
    }, []);

    useEffect(() => {
      if (!contextMenu) return undefined;
      const close = () => setContextMenu(null);
      window.addEventListener('click', close);
      window.addEventListener('contextmenu', close, true);
      window.addEventListener('scroll', close, true);
      window.addEventListener('blur', close);
      return () => {
        window.removeEventListener('click', close);
        window.removeEventListener('contextmenu', close, true);
        window.removeEventListener('scroll', close, true);
        window.removeEventListener('blur', close);
      };
    }, [contextMenu]);

    const indexedRows = useMemo(() => {
      if (!Array.isArray(results)) return [];
      return results.map((row) => {
        const path = row.path ?? '';
        const fileName = getFileNameFromPath(path);
        const hashByType =
          row.status === 'completed' && Array.isArray(row.hashes)
            ? new Map(row.hashes.map((item) => [item.type, item.hash]))
            : null;
        return {
          row,
          path,
          fileName,
          fileNameLower: fileName.toLowerCase(),
          pathLower: path.toLowerCase(),
          hashByType,
          sizeBytes: row.status === 'completed' ? (row.stats?.totalBytes ?? -1) : -1,
          formattedSize:
            row.status === 'completed' && row.stats ? formatBytes(row.stats.totalBytes) : null,
          virusTotalUrl: row.status === 'completed' ? getVirusTotalFileUrl(row.hashes) : null,
        };
      });
    }, [results]);

    const completedResults = useMemo(
      () =>
        Array.isArray(results)
          ? results.filter((item) => item?.status === 'completed' && item.hashes?.length > 0)
          : [],
      [results],
    );

    const errorCount = useMemo(
      () =>
        Array.isArray(results) ? results.filter((item) => item?.status === 'error').length : 0,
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

    const algorithmsDiverged = useMemo(
      () => hasAlgorithmDivergence(algorithmColumns, algorithms),
      [algorithmColumns, algorithms],
    );

    const comparison = useMemo(
      () => evaluateMultiFileComparison(results, deferredCompareHash, algorithms),
      [results, deferredCompareHash, algorithms],
    );

    const duplicates = useMemo(() => detectDuplicateFiles(results), [results]);

    const disambiguatedParents = useMemo(
      () =>
        indexedRows.length > 1
          ? buildDisambiguatedParents(indexedRows.map((e) => e.path))
          : new Map(),
      [indexedRows],
    );

    const throughput = useMemo(
      () => (stats ? formatThroughput(stats.totalBytes, stats.elapsedMs) : null),
      [stats],
    );

    const filterOptions = useMemo(() => {
      const options = [{ value: 'all', label: t.filterAll }];
      if (comparison) {
        options.push({ value: 'matches', label: t.filterMatches });
      }
      if (duplicates.groupCount > 0) {
        options.push({ value: 'duplicates', label: t.filterDuplicates });
      }
      if (errorCount > 0) {
        options.push({ value: 'failed', label: t.filterFailed });
      }
      return options;
    }, [comparison, duplicates.groupCount, errorCount, t]);

    const effectiveStatusFilter = filterOptions.some((opt) => opt.value === statusFilter)
      ? statusFilter
      : 'all';

    const sortOptions = useMemo(
      () => [
        { value: 'default', label: t.sortDefault },
        { value: 'name-asc', label: t.sortNameAsc },
        { value: 'name-desc', label: t.sortNameDesc },
        { value: 'size-desc', label: t.sortSizeDesc },
        { value: 'size-asc', label: t.sortSizeAsc },
      ],
      [t],
    );

    const rowLabels = useMemo(
      () => ({
        copy: t.copy,
        copyAll: t.copyAll,
        copied: t.copied,
        openInVirusTotal: t.openInVirusTotal,
        removeFile: t.removeFile,
        retryFile: t.retryFile,
        duplicateGroup: t.duplicateGroup,
      }),
      [t],
    );

    const displayedEntries = useMemo(() => {
      if (indexedRows.length === 0) return [];
      const needle = deferredSearchQuery.trim().toLowerCase();

      const filtered = indexedRows.filter((entry) => {
        if (effectiveStatusFilter === 'matches') {
          if (!comparison?.matchesByPath?.has(entry.path)) return false;
        } else if (effectiveStatusFilter === 'duplicates') {
          if (!duplicates.groupsByPath.has(entry.path)) return false;
        } else if (effectiveStatusFilter === 'failed') {
          if (entry.row.status !== 'error') return false;
        }

        if (needle && !entry.fileNameLower.includes(needle) && !entry.pathLower.includes(needle)) {
          return false;
        }

        return true;
      });

      if (sortBy === 'default') return filtered;

      return [...filtered].sort((a, b) => {
        if (sortBy === 'name-asc' || sortBy === 'name-desc') {
          const cmp = NAME_COLLATOR.compare(a.fileName, b.fileName);
          return sortBy === 'name-asc' ? cmp : -cmp;
        }
        return sortBy === 'size-desc' ? b.sizeBytes - a.sizeBytes : a.sizeBytes - b.sizeBytes;
      });
    }, [indexedRows, deferredSearchQuery, effectiveStatusFilter, comparison, duplicates, sortBy]);

    const rowHeight = disambiguatedParents.size > 0 ? ROW_HEIGHT_WITH_PARENT : ROW_HEIGHT_COMPACT;

    const {
      containerRef,
      handleScroll,
      startIndex,
      endIndex,
      topSpacerHeight,
      bottomSpacerHeight,
    } = useVirtualWindow({
      itemCount: displayedEntries.length,
      itemHeight: rowHeight,
      defaultViewportHeight: TABLE_MAX_HEIGHT,
      overscan: 6,
    });

    const markCopiedTarget = useCallback((nextTarget) => {
      if (!mountedRef.current) return;
      setCopiedTarget(nextTarget);
      if (cellCopyTimerRef.current) clearTimeout(cellCopyTimerRef.current);
      cellCopyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopiedTarget(null);
      }, 1500);
    }, []);

    const handleCopyCell = useCallback(
      (path, alg, displayHash) => {
        copyTextToClipboard(displayHash)
          .then(() => markCopiedTarget({ kind: 'cell', path, alg }))
          .catch((error) => {
            if (mountedRef.current) onError?.(String(error));
          });
      },
      [markCopiedTarget, onError],
    );

    const handleCopyRow = useCallback(
      (path, hashes) => {
        copyTextToClipboard(formatHashesForClipboard(hashes, uppercaseRef.current))
          .then(() => markCopiedTarget({ kind: 'row', path }))
          .catch((error) => {
            if (mountedRef.current) onError?.(String(error));
          });
      },
      [markCopiedTarget, onError],
    );

    const handleOpenVirusTotal = useCallback(
      async (url) => {
        if (openingVtRef.current) return;
        openingVtRef.current = true;
        try {
          await openExternalUrl(url);
        } catch (error) {
          if (mountedRef.current) onError?.(String(error));
        } finally {
          openingVtRef.current = false;
        }
      },
      [onError],
    );

    const handleTableContextMenu = useCallback((event) => {
      const targetEl = event.target?.closest?.('[data-hash-value]');
      if (!targetEl) return;

      event.preventDefault();
      contextMenuIdRef.current += 1;

      let x = event.clientX;
      let y = event.clientY;
      if (x === 0 && y === 0 && typeof targetEl.getBoundingClientRect === 'function') {
        const rect = targetEl.getBoundingClientRect();
        x = Math.round(rect.left + Math.min(rect.width / 2, 24));
        y = Math.round(rect.top + Math.min(rect.height / 2, 24));
      }

      setContextMenu({
        x,
        y,
        id: contextMenuIdRef.current,
        targetEl,
        hashValue: targetEl.getAttribute('data-hash-value') ?? '',
        path: targetEl.getAttribute('data-hash-path') ?? '',
        alg: targetEl.getAttribute('data-hash-alg') ?? '',
      });
    }, []);

    const handleCopyFromContextMenu = useCallback(() => {
      if (!contextMenu) return;
      const { targetEl, hashValue, path, alg } = contextMenu;
      setContextMenu(null);
      copySelectionOrValue(targetEl, hashValue)
        .then(() => markCopiedTarget({ kind: 'cell', path, alg }))
        .catch((error) => {
          if (mountedRef.current) onError?.(String(error));
        });
    }, [contextMenu, markCopiedTarget, onError]);

    const totalTableWidth = useMemo(() => {
      const algWidth =
        algorithmColumns.length > 0
          ? algorithmColumns.reduce((sum, alg) => sum + getAlgorithmColumnWidth(alg), 0)
          : ERROR_COLUMN_WIDTH;
      return FILE_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH + algWidth;
    }, [algorithmColumns]);

    if (!results?.length) return null;

    const handleCopyAll = () => {
      const targetResults = results;
      copyTextToClipboard(formatMultiFileHashesForClipboard(completedResults, uppercaseHashes))
        .then(() => {
          if (!mountedRef.current) return;
          setCopiedResultsRef(targetResults);
          if (copyAllTimerRef.current) clearTimeout(copyAllTimerRef.current);
          copyAllTimerRef.current = setTimeout(() => {
            if (mountedRef.current) setCopiedResultsRef(null);
          }, 1500);
        })
        .catch((error) => {
          if (mountedRef.current) onError?.(String(error));
        });
    };

    const handleToggleNameSort = () => {
      setSortBy((prev) => {
        if (prev === 'name-asc') return 'name-desc';
        if (prev === 'name-desc') return 'default';
        return 'name-asc';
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

    const totalColumns = 2 + Math.max(algorithmColumns.length, 1);
    const visibleEntries = displayedEntries.slice(startIndex, endIndex);

    return (
      <Box mt="xs">
        <Group justify="space-between" align="center" gap="xs" mb="sm">
          <Group align="center" gap="xs">
            <Title order={4}>{t.output}</Title>
            <Group gap="xs">
              <Badge variant="light" color="gray" tt="none" leftSection={<IconFiles size={13} />}>
                {completedResults.length}
              </Badge>
              {duplicates.groupCount > 0 ? (
                <Badge
                  variant="light"
                  color="violet"
                  tt="none"
                  leftSection={<IconCopy size={13} />}
                >
                  {t.duplicateFilesCount.replace('{x}', String(duplicates.duplicateFileCount))}
                </Badge>
              ) : null}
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
                  <Badge
                    variant="light"
                    color="gray"
                    tt="none"
                    leftSection={<IconFile size={13} />}
                  >
                    {formatBytes(stats.totalBytes)}
                  </Badge>
                  <Badge
                    variant="light"
                    color="gray"
                    tt="none"
                    leftSection={<IconClock size={13} />}
                  >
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

        {algorithmsDiverged ? (
          <Alert variant="light" color="blue" icon={<IconInfoCircle size={18} />} mb="sm">
            {t.algorithmsChangedNotice}
          </Alert>
        ) : null}

        {comparison ? (
          comparison.matched ? (
            <Alert variant="light" color="green" icon={<IconCheck size={18} />} mb="sm">
              {t.compareFilesMatch
                .replace('{matched}', String(comparison.matchedCount))
                .replace('{total}', String(comparison.totalCompleted))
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

        <Group justify="space-between" align="center" gap="xs" mb="xs" wrap="wrap">
          <TextInput
            size="xs"
            w={{ base: '100%', sm: 240 }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.currentTarget.value)}
            placeholder={t.filterFiles}
            aria-label={t.filterFiles}
            leftSection={<IconSearch size={14} />}
            rightSection={
              searchQuery ? (
                <CloseButton size="xs" aria-label={t.clear} onClick={() => setSearchQuery('')} />
              ) : null
            }
          />

          <Group gap="xs" wrap="wrap">
            {filterOptions.length > 1 ? (
              <SegmentedControl
                size="xs"
                value={effectiveStatusFilter}
                onChange={setStatusFilter}
                data={filterOptions}
              />
            ) : null}

            <Select
              size="xs"
              w={160}
              aria-label={t.sortBy}
              value={sortBy}
              onChange={(value) => {
                if (value) setSortBy(value);
              }}
              data={sortOptions}
              allowDeselect={false}
            />
          </Group>
        </Group>

        <Card withBorder p={0}>
          <div
            ref={containerRef}
            onScroll={handleScroll}
            style={{ maxHeight: TABLE_MAX_HEIGHT, overflow: 'auto', position: 'relative' }}
          >
            <Table
              highlightOnHover
              stickyHeader
              verticalSpacing="xs"
              horizontalSpacing="sm"
              style={{ tableLayout: 'fixed', width: totalTableWidth, minWidth: '100%' }}
            >
              <colgroup>
                <col style={{ width: FILE_COLUMN_WIDTH }} />
                <col style={{ width: ACTIONS_COLUMN_WIDTH }} />
                {algorithmColumns.length > 0 ? (
                  algorithmColumns.map((alg) => (
                    <col key={alg} style={{ width: getAlgorithmColumnWidth(alg) }} />
                  ))
                ) : (
                  <col style={{ width: ERROR_COLUMN_WIDTH }} />
                )}
              </colgroup>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th style={STICKY_HEADER_CELL_STYLE}>
                    <UnstyledButton onClick={handleToggleNameSort}>
                      <Group gap={4} wrap="nowrap">
                        <Text size="sm" fw={700}>
                          {t.file}
                        </Text>
                        {sortBy === 'name-asc' ? (
                          <IconArrowUp size={14} />
                        ) : sortBy === 'name-desc' ? (
                          <IconArrowDown size={14} />
                        ) : (
                          <IconArrowsSort size={14} opacity={0.5} />
                        )}
                      </Group>
                    </UnstyledButton>
                  </Table.Th>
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
              <Table.Tbody onContextMenu={handleTableContextMenu}>
                {displayedEntries.length === 0 ? (
                  <Table.Tr>
                    <Table.Td colSpan={totalColumns}>
                      <Text size="sm" c="dimmed" ta="center" py="md">
                        {t.noMatchingFiles}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ) : (
                  <>
                    {topSpacerHeight > 0 ? (
                      <tr aria-hidden="true" style={{ height: topSpacerHeight }}>
                        <td colSpan={totalColumns} style={SPACER_CELL_STYLE} />
                      </tr>
                    ) : null}
                    {visibleEntries.map((entry, offset) => {
                      const absoluteIndex = startIndex + offset;
                      const isRowCopied =
                        copiedTarget?.kind === 'row' && copiedTarget.path === entry.path;
                      const copiedCellAlg =
                        copiedTarget?.kind === 'cell' && copiedTarget.path === entry.path
                          ? copiedTarget.alg
                          : null;

                      return (
                        <MultiFileTableRow
                          key={entry.path}
                          entry={entry}
                          algorithmColumns={algorithmColumns}
                          parentHint={disambiguatedParents.get(entry.path) ?? null}
                          matchedTypesForRow={comparison?.matchesByPath?.get(entry.path) ?? null}
                          dupInfo={duplicates.groupsByPath.get(entry.path) ?? null}
                          uppercaseHashes={uppercaseHashes}
                          isStriped={absoluteIndex % 2 === 1}
                          rowHeight={rowHeight}
                          busy={busy}
                          isRetryingRow={retryingPath === entry.path}
                          isRowCopied={isRowCopied}
                          copiedCellAlg={copiedCellAlg}
                          labels={rowLabels}
                          onCopyCell={handleCopyCell}
                          onCopyRow={handleCopyRow}
                          onOpenVirusTotal={handleOpenVirusTotal}
                          onRemoveFile={onRemoveFile}
                          onRetryFile={onRetryFile}
                        />
                      );
                    })}
                    {bottomSpacerHeight > 0 ? (
                      <tr aria-hidden="true" style={{ height: bottomSpacerHeight }}>
                        <td colSpan={totalColumns} style={SPACER_CELL_STYLE} />
                      </tr>
                    ) : null}
                  </>
                )}
              </Table.Tbody>
            </Table>
          </div>
        </Card>

        {contextMenu ? (
          <Portal>
            <Box
              pos="fixed"
              top={contextMenu.y}
              left={contextMenu.x}
              style={{ pointerEvents: 'none' }}
            >
              <Menu
                key={contextMenu.id}
                opened
                position="bottom-start"
                onClose={() => setContextMenu(null)}
                shadow="md"
                width={160}
              >
                <Menu.Target>
                  <Box w={1} h={1} />
                </Menu.Target>
                <Menu.Dropdown style={{ pointerEvents: 'auto' }}>
                  <Menu.Item
                    leftSection={<IconCopy size={16} />}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={handleCopyFromContextMenu}
                  >
                    {t.copy}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Box>
          </Portal>
        ) : null}
      </Box>
    );
  },
);

MultiFileHashTable.displayName = 'MultiFileHashTable';
