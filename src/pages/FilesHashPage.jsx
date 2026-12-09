import { useEffect, useMemo, useRef } from 'react';
import {
  ActionIcon,
  Button,
  Card,
  Checkbox,
  Container,
  Group,
  Progress,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import IconPlus from '@tabler/icons-react/icons/IconPlus';
import IconX from '@tabler/icons-react/icons/IconX';
import { AlertModal } from '../components/AlertModal';
import { CompareHashInput } from '../components/CompareHashInput';
import { ExportButton } from '../components/ExportButton';
import { MultiFileHashTable } from '../components/MultiFileHashTable';
import { PageHeader } from '../components/PageHeader';
import { selectMultipleFilesDialog } from '../services/tauri';
import {
  useHashActions,
  useHashAlgorithms,
  useHashFiles,
  useHashFilesProgress,
} from '../state/hashContext';
import { useLocale } from '../state/settingsContext';
import { formatBytes, getFileNameFromPath } from '../utils/format';

const FilesHashProgress = ({ cancelling, onCancel, cancelLabel, progressCounterTemplate }) => {
  const progress = useHashFilesProgress();
  const rawPercentage = progress?.overallPercentage ?? 0;
  const displayPercentage =
    rawPercentage >= 100 ? 100 : Math.min(99, Math.max(0, Math.floor(rawPercentage)));
  const totalFiles = progress?.totalFiles ?? 0;
  const currentFileNumber =
    totalFiles > 0 ? Math.min(totalFiles, (progress?.currentIndex ?? 0) + 1) : 0;
  const currentFileName = getFileNameFromPath(progress?.currentFilePath ?? '');

  return (
    <Group align="center" gap="md" wrap="nowrap">
      <Stack flex={1} gap={4} miw={0}>
        <Group justify="space-between" gap="xs" wrap="nowrap">
          <Text size="xs" fw={500}>
            {progressCounterTemplate
              .replace('{current}', String(currentFileNumber))
              .replace('{total}', String(totalFiles))}
          </Text>
          {currentFileName ? (
            <Text size="xs" c="dimmed" truncate="end" maw="60%">
              {currentFileName}
            </Text>
          ) : null}
        </Group>
        <Progress value={rawPercentage} animated />
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            {formatBytes(progress?.overallBytesProcessed ?? 0)} /{' '}
            {formatBytes(progress?.overallTotalBytes ?? 0)}
          </Text>
          <Text size="xs" c="dimmed">
            {displayPercentage}%
          </Text>
        </Group>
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
    removeFilesPath,
    setFilesComparing,
    setFilesCompareHash,
    setFilesError,
    clearFiles,
    cancelFilesCalculation,
  } = useHashActions();

  const selectingRef = useRef(false);
  const loadingRef = useRef(files.loading);
  const mountedRef = useRef(true);

  useEffect(() => {
    loadingRef.current = files.loading;
  }, [files.loading]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleAddFiles = async () => {
    if (files.loading || selectingRef.current) return;
    selectingRef.current = true;
    try {
      const selected = await selectMultipleFilesDialog();
      if (selected.length > 0 && mountedRef.current && !loadingRef.current) {
        addFilesPaths(selected);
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
                <Button
                  leftSection={<IconPlus size={16} />}
                  disabled={files.loading}
                  onClick={handleAddFiles}
                >
                  {t.addFiles}
                </Button>
              </Group>

              {files.paths.length > 0 ? (
                <ScrollArea.Autosize mah={180} offsetScrollbars>
                  <Stack gap={6}>
                    {files.paths.map((filePath) => {
                      const fileName = getFileNameFromPath(filePath);
                      return (
                        <Group
                          key={filePath}
                          justify="space-between"
                          align="center"
                          gap="xs"
                          wrap="nowrap"
                        >
                          <Stack gap={0} flex={1} miw={0}>
                            <Text size="sm" fw={500} truncate="end">
                              {fileName}
                            </Text>
                            <Tooltip label={filePath} multiline maw={480} withArrow openDelay={300}>
                              <Text size="xs" c="dimmed" truncate="end">
                                {filePath}
                              </Text>
                            </Tooltip>
                          </Stack>
                          <Tooltip label={t.removeFile} withArrow>
                            <ActionIcon
                              variant="subtle"
                              size="sm"
                              color="gray"
                              disabled={files.loading}
                              aria-label={t.removeFile}
                              onClick={() => removeFilesPath(filePath)}
                            >
                              <IconX size={15} />
                            </ActionIcon>
                          </Tooltip>
                        </Group>
                      );
                    })}
                  </Stack>
                </ScrollArea.Autosize>
              ) : null}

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

          {files.loading ? (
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
                  <Button variant="default" onClick={clearFiles}>
                    {t.clear}
                  </Button>
                ) : null}
                {exportEntries.length > 0 ? (
                  <ExportButton entries={exportEntries} onError={setFilesError} />
                ) : null}
              </Group>

              <Button
                disabled={files.paths.length === 0 || !hasEnabledAlgorithms}
                onClick={runFilesCalculation}
              >
                {t.calculate}
              </Button>
            </Group>
          )}

          <MultiFileHashTable
            results={files.results}
            compareHash={files.comparing ? files.compareHash : null}
            stats={files.stats}
            onError={setFilesError}
          />
        </Stack>
      </Container>
    </>
  );
};

export default FilesHashPage;
