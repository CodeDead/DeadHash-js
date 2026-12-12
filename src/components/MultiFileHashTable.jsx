import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Card,
  CloseButton,
  Group,
  Menu,
  SegmentedControl,
  Select,
  Table,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import IconAlertCircle from '@tabler/icons-react/icons/IconAlertCircle';
import IconArrowDown from '@tabler/icons-react/icons/IconArrowDown';
import IconArrowUp from '@tabler/icons-react/icons/IconArrowUp';
import IconArrowsSort from '@tabler/icons-react/icons/IconArrowsSort';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconFiles from '@tabler/icons-react/icons/IconFiles';
import IconSearch from '@tabler/icons-react/icons/IconSearch';
import { useExternalOpener } from '../hooks/useExternalOpener';
import { useMountedRef } from '../hooks/useMountedRef';
import { useTransientValue } from '../hooks/useTransientValue';
import { useVirtualWindow } from '../hooks/useVirtualWindow';
import { openExternalUrl } from '../services/tauri';
import { useHashAlgorithms } from '../state/hashContext';
import { hasAlgorithmDivergence } from '../state/hashState';
import { useHashDisplay, useLocale } from '../state/settingsContext';
import { copySelectionOrValue, copyTextToClipboard } from '../utils/clipboard';
import { getContextMenuPosition } from '../utils/contextMenu';
import { detectDuplicateFiles, evaluateMultiFileComparison } from '../utils/compare';
import {
  buildDisambiguatedParents,
  formatBytes,
  formatHashesForClipboard,
  formatMultiFileHashesForClipboard,
  getFileNameFromPath,
} from '../utils/format';
import { getVirusTotalFileUrl } from '../utils/virustotal';
import { FloatingContextMenu } from './ContextMenuArea';
import { HashOutputActions, HashOutputAlerts } from './HashOutputControls';
import { HashStatsBadges } from './HashStatsBadges';
import { MultiFileTableRow } from './MultiFileTableRow';

const SHORT_ALGORITHMS = new Set(['CRC1', 'CRC8', 'CRC16', 'CRC24', 'CRC32', 'XXH32']);
const FILE_COLUMN_WIDTH = 240;
const ACTIONS_COLUMN_WIDTH = 104;
const SHORT_ALGO_COLUMN_WIDTH = 132;
const DEFAULT_ALGO_COLUMN_WIDTH = 220;
const ERROR_COLUMN_WIDTH = 360;
const TABLE_MAX_HEIGHT = 520;
const ROW_HEIGHT_COMPACT = 56;
const ROW_HEIGHT_WITH_PARENT = 76;
const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const STICKY_HEADER_CELL_STYLE = {
  position: 'sticky',
  left: 0,
  zIndex: 4,
  backgroundColor: 'var(--mantine-color-body)',
  boxShadow:
    'inset -1px 0 0 var(--mantine-color-default-border), inset 0 -1px 0 var(--table-border-color)',
};

const SPACER_CELL_STYLE = { padding: 0, border: 0 };

const getAlgorithmColumnWidth = (alg) =>
  SHORT_ALGORITHMS.has(alg) ? SHORT_ALGO_COLUMN_WIDTH : DEFAULT_ALGO_COLUMN_WIDTH;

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
    const { algorithms, hasEnabledAlgorithms } = useHashAlgorithms();
    const [copiedResultsRef, triggerCopiedResults] = useTransientValue(1500);
    const [copiedTarget, triggerCopiedTarget] = useTransientValue(1500);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [sortBy, setSortBy] = useState('default');
    const [contextMenu, setContextMenu] = useState(null);
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const deferredCompareHash = useDeferredValue(compareHash);
    const contextMenuIdRef = useRef(0);
    const contextMenuTargetRef = useRef(null);
    const mountedRef = useMountedRef();
    const uppercaseRef = useRef(uppercaseHashes);
    const resultsRef = useRef(results);
    const copiedAll = Boolean(results && copiedResultsRef === results);
    const activeCopiedTarget =
      copiedTarget && copiedTarget.resultsRef === results ? copiedTarget : null;
    if (contextMenu && contextMenu.resultsRef !== results) {
      setContextMenu(null);
    }
    const activeContextMenu =
      contextMenu && contextMenu.resultsRef === results && results?.length ? contextMenu : null;

    useEffect(() => {
      uppercaseRef.current = uppercaseHashes;
    }, [uppercaseHashes]);

    useEffect(() => {
      resultsRef.current = results;
      contextMenuTargetRef.current = null;
    }, [results]);

    useEffect(
      () => () => {
        contextMenuTargetRef.current = null;
      },
      [],
    );

    const closeContextMenu = useCallback(() => {
      contextMenuTargetRef.current = null;
      setContextMenu(null);
    }, []);

    const { indexedRows, completedResults, errorCount, algorithmColumns } = useMemo(() => {
      if (!Array.isArray(results)) {
        return { indexedRows: [], completedResults: [], errorCount: 0, algorithmColumns: [] };
      }

      const rows = new Array(results.length);
      const completed = [];
      const columns = [];
      const seenColumns = new Set();
      let errors = 0;

      for (let i = 0; i < results.length; i += 1) {
        const row = results[i];
        const path = row.path ?? '';
        const fileName = getFileNameFromPath(path);
        const isCompleted = row.status === 'completed';
        let hashByType = null;

        if (isCompleted && Array.isArray(row.hashes)) {
          hashByType = new Map();
          for (const item of row.hashes) {
            hashByType.set(item.type, item.hash);
            if (!seenColumns.has(item.type)) {
              seenColumns.add(item.type);
              columns.push(item.type);
            }
          }
          if (row.hashes.length > 0) {
            completed.push(row);
          }
        } else if (row?.status === 'error') {
          errors += 1;
        }

        rows[i] = {
          row,
          path,
          fileName,
          pathLower: path.toLowerCase(),
          hashByType,
          sizeBytes: isCompleted ? (row.stats?.totalBytes ?? -1) : -1,
          formattedSize: isCompleted && row.stats ? formatBytes(row.stats.totalBytes) : null,
          virusTotalUrl: isCompleted ? getVirusTotalFileUrl(row.hashes) : null,
        };
      }

      return {
        indexedRows: rows,
        completedResults: completed,
        errorCount: errors,
        algorithmColumns: columns,
      };
    }, [results]);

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

    const isFilterAvailable = filterOptions.some((opt) => opt.value === statusFilter);
    if (!isFilterAvailable && statusFilter !== 'all') {
      setStatusFilter('all');
    }
    const effectiveStatusFilter = isFilterAvailable ? statusFilter : 'all';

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

        if (needle && !entry.pathLower.includes(needle)) {
          return false;
        }

        return true;
      });

      if (sortBy === 'default') return filtered;

      return [...filtered].sort((a, b) => {
        if (sortBy === 'name-asc' || sortBy === 'name-desc') {
          const cmp =
            NAME_COLLATOR.compare(a.fileName, b.fileName) || NAME_COLLATOR.compare(a.path, b.path);
          return sortBy === 'name-asc' ? cmp : -cmp;
        }
        if (a.sizeBytes < 0 && b.sizeBytes < 0) return 0;
        if (a.sizeBytes < 0) return 1;
        if (b.sizeBytes < 0) return -1;
        return sortBy === 'size-desc' ? b.sizeBytes - a.sizeBytes : a.sizeBytes - b.sizeBytes;
      });
    }, [indexedRows, deferredSearchQuery, effectiveStatusFilter, comparison, duplicates, sortBy]);

    const rowHeight = disambiguatedParents.size > 0 ? ROW_HEIGHT_WITH_PARENT : ROW_HEIGHT_COMPACT;

    const {
      containerRef,
      handleScroll,
      scrollToTop,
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

    const filterScrollKey =
      effectiveStatusFilter === 'matches'
        ? `matches:${deferredCompareHash ?? ''}`
        : effectiveStatusFilter;
    const prevFilterScrollKeyRef = useRef(filterScrollKey);
    useEffect(() => {
      if (prevFilterScrollKeyRef.current !== filterScrollKey) {
        prevFilterScrollKeyRef.current = filterScrollKey;
        scrollToTop();
      }
    }, [filterScrollKey, scrollToTop]);

    const markCopiedTarget = useCallback(
      (nextTarget, targetResults) => {
        triggerCopiedTarget({ ...nextTarget, resultsRef: targetResults });
      },
      [triggerCopiedTarget],
    );

    const handleCopyCell = useCallback(
      (path, alg, displayHash) => {
        const targetResults = resultsRef.current;
        copyTextToClipboard(displayHash)
          .then(() => markCopiedTarget({ kind: 'cell', path, alg }, targetResults))
          .catch((error) => {
            if (mountedRef.current) onError?.(String(error));
          });
      },
      [markCopiedTarget, mountedRef, onError],
    );

    const handleCopyRow = useCallback(
      (path, hashes) => {
        const targetResults = resultsRef.current;
        copyTextToClipboard(formatHashesForClipboard(hashes, uppercaseRef.current))
          .then(() => markCopiedTarget({ kind: 'row', path }, targetResults))
          .catch((error) => {
            if (mountedRef.current) onError?.(String(error));
          });
      },
      [markCopiedTarget, mountedRef, onError],
    );

    const handleOpenVirusTotal = useExternalOpener(openExternalUrl, onError);

    const handleTableContextMenu = useCallback((event) => {
      const origin = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
      const targetEl = origin?.closest?.('[data-hash-value]');
      if (!targetEl) return;

      event.preventDefault();
      contextMenuIdRef.current += 1;

      const { x, y } = getContextMenuPosition(event, targetEl);

      contextMenuTargetRef.current = targetEl;
      setContextMenu({
        x,
        y,
        id: contextMenuIdRef.current,
        resultsRef: resultsRef.current,
        hashValue: targetEl.getAttribute('data-hash-value') ?? '',
        path: targetEl.getAttribute('data-hash-path') ?? '',
        alg: targetEl.getAttribute('data-hash-alg') ?? '',
      });
    }, []);

    const handleCopyFromContextMenu = useCallback(() => {
      if (!activeContextMenu) return;
      const targetEl = contextMenuTargetRef.current;
      const { hashValue, path, alg, resultsRef: targetResults } = activeContextMenu;
      closeContextMenu();
      copySelectionOrValue(targetEl, hashValue)
        .then(() => markCopiedTarget({ kind: 'cell', path, alg }, targetResults))
        .catch((error) => {
          if (mountedRef.current) onError?.(String(error));
        });
    }, [activeContextMenu, closeContextMenu, markCopiedTarget, mountedRef, onError]);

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
        .then(() => triggerCopiedResults(targetResults))
        .catch((error) => {
          if (mountedRef.current) onError?.(String(error));
        });
    };

    const handleToggleNameSort = () => {
      closeContextMenu();
      setSortBy((prev) => {
        if (prev === 'name-asc') return 'name-desc';
        if (prev === 'name-desc') return 'default';
        return 'name-asc';
      });
      scrollToTop();
    };

    const totalColumns = 2 + Math.max(algorithmColumns.length, 1);
    const hasLongAlgorithmColumn = algorithmColumns.some((alg) => !SHORT_ALGORITHMS.has(alg));
    const retryDisabled = completedResults.length === 0 && !hasEnabledAlgorithms;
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
              <HashStatsBadges stats={stats} />
            </Group>
          </Group>

          {completedResults.length > 0 ? (
            <HashOutputActions copiedAll={copiedAll} onCopyAll={handleCopyAll} />
          ) : null}
        </Group>

        <HashOutputAlerts
          algorithmsDiverged={algorithmsDiverged}
          comparison={comparison}
          matchMessage={
            comparison?.matched
              ? t.compareFilesMatch
                  .replace('{matched}', String(comparison.matchedCount))
                  .replace('{total}', String(comparison.totalCompleted))
                  .replace('{algos}', comparison.matchedTypes.join(', '))
              : ''
          }
        />

        <Group justify="space-between" align="center" gap="xs" mb="xs" wrap="wrap">
          <TextInput
            size="xs"
            w={{ base: '100%', sm: 240 }}
            value={searchQuery}
            onChange={(e) => {
              closeContextMenu();
              setSearchQuery(e.currentTarget.value);
              scrollToTop();
            }}
            placeholder={t.filterFiles}
            aria-label={t.filterFiles}
            leftSection={<IconSearch size={14} />}
            rightSection={
              searchQuery ? (
                <CloseButton
                  size="xs"
                  aria-label={t.clear}
                  onClick={() => {
                    closeContextMenu();
                    setSearchQuery('');
                    scrollToTop();
                  }}
                />
              ) : null
            }
          />

          <Group gap="xs" wrap="wrap">
            {filterOptions.length > 1 ? (
              <SegmentedControl
                size="xs"
                value={effectiveStatusFilter}
                onChange={(value) => {
                  closeContextMenu();
                  setStatusFilter(value);
                  scrollToTop();
                }}
                data={filterOptions}
              />
            ) : null}

            <Select
              size="xs"
              w={{ base: '100%', sm: 200 }}
              comboboxProps={{ width: 'max-content', position: 'bottom-end' }}
              aria-label={t.sortBy}
              value={sortBy}
              onChange={(value) => {
                if (value) {
                  closeContextMenu();
                  setSortBy(value);
                  scrollToTop();
                }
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
              stickyHeader
              verticalSpacing={6}
              horizontalSpacing="sm"
              style={{ tableLayout: 'fixed', width: '100%', minWidth: totalTableWidth }}
            >
              <colgroup>
                <col style={{ width: FILE_COLUMN_WIDTH }} />
                <col style={{ width: ACTIONS_COLUMN_WIDTH }} />
                {algorithmColumns.length > 0 ? (
                  algorithmColumns.map((alg) => (
                    <col
                      key={alg}
                      style={
                        hasLongAlgorithmColumn && SHORT_ALGORITHMS.has(alg)
                          ? { width: SHORT_ALGO_COLUMN_WIDTH }
                          : undefined
                      }
                    />
                  ))
                ) : (
                  <col />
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
                        <td
                          colSpan={totalColumns}
                          style={{ ...SPACER_CELL_STYLE, height: topSpacerHeight }}
                        />
                      </tr>
                    ) : null}
                    {visibleEntries.map((entry, offset) => {
                      const absoluteIndex = startIndex + offset;
                      const isRowCopied =
                        activeCopiedTarget?.kind === 'row' &&
                        activeCopiedTarget.path === entry.path;
                      const copiedCellAlg =
                        activeCopiedTarget?.kind === 'cell' &&
                        activeCopiedTarget.path === entry.path
                          ? activeCopiedTarget.alg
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
                          retryDisabled={retryDisabled}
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
                        <td
                          colSpan={totalColumns}
                          style={{ ...SPACER_CELL_STYLE, height: bottomSpacerHeight }}
                        />
                      </tr>
                    ) : null}
                  </>
                )}
              </Table.Tbody>
            </Table>
          </div>
        </Card>

        <FloatingContextMenu position={activeContextMenu} onClose={closeContextMenu}>
          <Menu.Item
            leftSection={<IconCopy size={16} />}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleCopyFromContextMenu}
          >
            {t.copy}
          </Menu.Item>
        </FloatingContextMenu>
      </Box>
    );
  },
);

MultiFileHashTable.displayName = 'MultiFileHashTable';
