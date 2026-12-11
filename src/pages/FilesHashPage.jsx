import { memo, useEffect, useMemo, useRef } from 'react';
import {
  ActionIcon,
  Button,
  Card,
  Checkbox,
  Container,
  Group,
  Progress,
  Stack,
  Text,
} from '@mantine/core';
import IconFolderPlus from '@tabler/icons-react/icons/IconFolderPlus';
import IconPlus from '@tabler/icons-react/icons/IconPlus';
import IconX from '@tabler/icons-react/icons/IconX';
import { AlertModal } from '../components/AlertModal';
import { AlgorithmsPopover } from '../components/AlgorithmsPopover';
import { CompareHashInput } from '../components/CompareHashInput';
import { ExportButton } from '../components/ExportButton';
import { MultiFileHashTable } from '../components/MultiFileHashTable';
import { PageHeader } from '../components/PageHeader';
import { useVirtualWindow } from '../hooks/useVirtualWindow';
import { selectFolderDialog, selectMultipleFilesDialog } from '../services/tauri';
import {
  useHashActions,
  useHashAlgorithms,
  useHashFiles,
  useHashFilesProgress,
} from '../state/hashContext';
import { useLocale } from '../state/settingsContext';
import { formatBytes, getFileNameFromPath } from '../utils/format';

const SELECTED_LIST_MAX_HEIGHT = 180;
const SELECTED_ITEM_HEIGHT = 44;

const clampDisplayPercentage = (raw) =>
  raw >= 100 ? 100 : Math.min(99, Math.max(0, Math.floor(raw)));

const SelectedFilesList = memo(({ paths, disabled, removeLabel, onRemove }) => {
  const { containerRef, handleScroll, startIndex, endIndex, topSpacerHeight, bottomSpacerHeight } =
    useVirtualWindow({
      itemCount: paths.length,
      itemHeight: SELECTED_ITEM_HEIGHT,
      defaultViewportHeight: SELECTED_LIST_MAX_HEIGHT,
      overscan: 6,
    });

  if (paths.length === 0) return null;

  const visiblePaths = paths.slice(startIndex, endIndex);

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      style={{ maxHeight: SELECTED_LIST_MAX_HEIGHT, overflowY: 'auto', paddingRight: 4 }}
    >
      {topSpacerHeight > 0 ? <div aria-hidden="true" style={{ height: topSpacerHeight }} /> : null}
      {visiblePaths.map((filePath) => {
        const fileName = getFileNameFromPath(filePath);
        return (
          <Group
            key={filePath}
            justify="space-between"
            align="center"
            gap="xs"
            wrap="nowrap"
            h={SELECTED_ITEM_HEIGHT}
          >
            <Stack gap={0} flex={1} miw={0}>
              <Text size="sm" fw={500} truncate="end" title={filePath}>
                {fileName}
              </Text>
              <Text size="xs" c="dimmed" truncate="end" title={filePath}>
                {filePath}
              </Text>
            </Stack>
            <ActionIcon
              variant="subtle"
              size="sm"
              color="gray"
              disabled={disabled}
              title={removeLabel}
              aria-label={removeLabel}
              onClick={() => onRemove(filePath)}
            >
              <IconX size={15} />
            </ActionIcon>
          </Group>
        );
      })}
      {bottomSpacerHeight > 0 ? (
        <div aria-hidden="true" style={{ height: bottomSpacerHeight }} />
      ) : null}
    </div>
  );
});

SelectedFilesList.displayName = 'SelectedFilesList';

const FilesHashProgress = ({ cancelling, onCancel, cancelLabel, progressCounterTemplate }) => {
  const progress = useHashFilesProgress();
  const rawOverallPercentage = progress?.overallPercentage ?? 0;
  const displayOverallPercentage = clampDisplayPercentage(rawOverallPercentage);
  const rawFilePercentage = progress?.filePercentage ?? 0;
  const displayFilePercentage = clampDisplayPercentage(rawFilePercentage);
  const totalFiles = progress?.totalFiles ?? 0;
  const currentFileNumber =
    totalFiles > 0 ? Math.min(totalFiles, (progress?.currentIndex ?? 0) + 1) : 0;
  const currentFileName = getFileNameFromPath(progress?.currentFilePath ?? '');

  return (
    <Group align="center" gap="md" wrap="nowrap">
      <Stack flex={1} gap={6} miw={0}>
        <Stack gap={4}>
          <Group justify="space-between" gap="xs" wrap="nowrap">
            <Text size="xs" fw={500}>
              {progressCounterTemplate
                .replace('{current}', String(currentFileNumber))
                .replace('{total}', String(totalFiles))}
            </Text>
            <Text size="xs" c="dimmed">
              {formatBytes(progress?.overallBytesProcessed ?? 0)} /{' '}
              {formatBytes(progress?.overallTotalBytes ?? 0)} · {displayOverallPercentage}%
            </Text>
          </Group>
          <Progress value={rawOverallPercentage} transitionDuration={0} animated />
        </Stack>

        {currentFileName ? (
          <Stack gap={3}>
            <Group justify="space-between" gap="xs" wrap="nowrap">
              <Text size="xs" c="dimmed" truncate="end" maw="60%">
                {currentFileName}
              </Text>
              <Text size="xs" c="dimmed">
                {formatBytes(progress?.fileBytesProcessed ?? 0)} /{' '}
                {formatBytes(progress?.fileTotalBytes ?? 0)} · {displayFilePercentage}%
              </Text>
            </Group>
            <Progress
              value={rawFilePercentage}
              size="xs"
              color="gray"
              transitionDuration={0}
              animated
            />
          </Stack>
        ) : null}
      </Stack>
      <Button variant="default" disabled={cancelling} loading={cancelling} onClick={onCancel}>
        {cancelLabel}
      </Button>
    </Group>
  );
};

const FilesHashPage = () => {
  const { t } = useLocale();
  const { hasEnabledAlgorithms } = useHashAlgorithms();
  const { files, runFilesCalculation } = useHashFiles();
  const {
    addFilesPaths,
    addFilesFromFolders,
    removeFilesPath,
    retryFilesPath,
    setFilesComparing,
    setFilesCompareHash,
    setFilesError,
    clearFiles,
    cancelFilesCalculation,
  } = useHashActions();

  const isBusy = files.loading || Boolean(files.retryingPath);
  const resolvingFolder = files.resolving;
  const controlsDisabled = isBusy || resolvingFolder;
  const selectingRef = useRef(false);
  const controlsDisabledRef = useRef(controlsDisabled);
  const mountedRef = useRef(true);

  useEffect(() => {
    controlsDisabledRef.current = controlsDisabled;
  }, [controlsDisabled]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleAddFiles = async () => {
    if (controlsDisabled || selectingRef.current) return;
    selectingRef.current = true;
    try {
      const selected = await selectMultipleFilesDialog();
      if (selected.length > 0 && mountedRef.current && !controlsDisabledRef.current) {
        addFilesPaths(selected);
      }
    } catch (error) {
      if (mountedRef.current) setFilesError(String(error));
    } finally {
      selectingRef.current = false;
    }
  };

  const handleAddFolder = async () => {
    if (controlsDisabled || selectingRef.current) return;
    selectingRef.current = true;
    try {
      const folders = await selectFolderDialog();
      if (folders.length > 0 && mountedRef.current && !controlsDisabledRef.current) {
        await addFilesFromFolders(folders);
      }
    } catch (error) {
      if (mountedRef.current) setFilesError(String(error));
    } finally {
      selectingRef.current = false;
    }
  };

  const exportEntries = useMemo(
    () =>
      Array.isArray(files.results)
        ? files.results
            .filter((item) => item.status === 'completed' && item.hashes?.length > 0)
            .map((item) => ({
              fileName: getFileNameFromPath(item.path),
              filePath: item.path,
              hashes: item.hashes,
            }))
        : [],
    [files.results],
  );

  const canClear = Boolean(
    files.paths.length > 0 || files.results?.length > 0 || (files.comparing && files.compareHash),
  );

  return (
    <>
      <PageHeader title={t.files} subtitle={t.filesSubtitle} />
      <Container size="lg" py="md">
        <AlertModal
          opened={Boolean(files.error)}
          title={t.errorTitle}
          message={files.error}
          onClose={() => setFilesError(null)}
        />

        <Stack gap="md">
          <Card withBorder>
            <Stack gap="md">
              <Group justify="space-between" align="center" gap="sm">
                <Text size="sm" c={files.paths.length > 0 ? undefined : 'dimmed'} fw={500}>
                  {files.paths.length > 0
                    ? t.filesSelected.replace('{x}', String(files.paths.length))
                    : t.noFilesSelected}
                </Text>
                <Group gap="xs">
                  <Button
                    variant="default"
                    leftSection={<IconFolderPlus size={16} />}
                    loading={resolvingFolder}
                    disabled={controlsDisabled}
                    onClick={handleAddFolder}
                  >
                    {t.addFolder}
                  </Button>
                  <Button
                    leftSection={<IconPlus size={16} />}
                    disabled={controlsDisabled}
                    onClick={handleAddFiles}
                  >
                    {t.addFiles}
                  </Button>
                </Group>
              </Group>

              <SelectedFilesList
                paths={files.paths}
                disabled={controlsDisabled}
                removeLabel={t.removeFile}
                onRemove={removeFilesPath}
              />

              <Checkbox
                checked={files.comparing}
                onChange={(e) => setFilesComparing(e.currentTarget.checked)}
                label={t.compare}
              />

              {files.comparing ? (
                <CompareHashInput
                  value={files.compareHash}
                  onChange={setFilesCompareHash}
                  onError={setFilesError}
                />
              ) : null}
            </Stack>
          </Card>

          {!hasEnabledAlgorithms ? (
            <Text size="sm" c="orange">
              {t.noAlgorithmsEnabled}
            </Text>
          ) : null}

          {isBusy ? (
            <FilesHashProgress
              cancelling={files.cancelling}
              onCancel={cancelFilesCalculation}
              cancelLabel={t.cancel}
              progressCounterTemplate={t.fileProgressCounter}
            />
          ) : (
            <Group justify="space-between" align="center">
              <Group gap="xs">
                {canClear ? (
                  <Button variant="default" disabled={controlsDisabled} onClick={clearFiles}>
                    {t.clear}
                  </Button>
                ) : null}
                {exportEntries.length > 0 ? (
                  <ExportButton
                    entries={exportEntries}
                    disabled={controlsDisabled}
                    onError={setFilesError}
                  />
                ) : null}
              </Group>

              <Group gap="xs">
                <AlgorithmsPopover disabled={controlsDisabled} />
                <Button
                  disabled={files.paths.length === 0 || !hasEnabledAlgorithms || controlsDisabled}
                  onClick={runFilesCalculation}
                >
                  {t.calculate}
                </Button>
              </Group>
            </Group>
          )}

          {files.results?.length > 0 ? (
            <MultiFileHashTable
              results={files.results}
              compareHash={files.comparing ? files.compareHash : null}
              stats={files.stats}
              busy={controlsDisabled}
              retryingPath={files.retryingPath}
              onRemoveFile={removeFilesPath}
              onRetryFile={retryFilesPath}
              onError={setFilesError}
            />
          ) : null}
        </Stack>
      </Container>
    </>
  );
};

export default FilesHashPage;
