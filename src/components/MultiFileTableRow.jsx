import { memo } from 'react';
import { ActionIcon, Badge, Group, Stack, Table, Text, ThemeIcon } from '@mantine/core';
import IconAlertCircle from '@tabler/icons-react/icons/IconAlertCircle';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconExternalLink from '@tabler/icons-react/icons/IconExternalLink';
import IconRefresh from '@tabler/icons-react/icons/IconRefresh';
import IconX from '@tabler/icons-react/icons/IconX';
import { formatHash } from '../utils/format';
import styles from './MultiFileHashTable.module.css';

const DUPLICATE_BADGE_COLORS = ['violet', 'blue', 'cyan', 'teal', 'grape', 'orange'];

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

const FILE_SIZE_STYLE = { whiteSpace: 'nowrap', flexShrink: 0 };

export const MultiFileTableRow = memo(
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
    retryDisabled,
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

    if (row.status === 'error') {
      return (
        <Table.Tr
          className={styles.row}
          data-striped={isStriped || undefined}
          style={{ height: rowHeight }}
        >
          <Table.Td className={styles.stickyCell}>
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
                  disabled={(busy && !isRetryingRow) || retryDisabled}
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
      <Table.Tr
        className={styles.row}
        data-striped={isStriped || undefined}
        style={{ height: rowHeight }}
      >
        <Table.Td className={styles.stickyCell}>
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
                  <Text size="xs" c="dimmed" style={FILE_SIZE_STYLE}>
                    {formattedSize}
                  </Text>
                ) : null}
                {dupInfo ? (
                  <Badge size="xs" variant="light" color={dupColor} tt="none" miw={0}>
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
          const hashValue = hashByType?.get(alg);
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
