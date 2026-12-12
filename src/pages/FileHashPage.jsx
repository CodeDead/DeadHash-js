import { Button, Card, Container, Group, Progress, Stack, Text, TextInput } from '@mantine/core';
import { AlertModal } from '../components/AlertModal';
import { AlgorithmsPopover } from '../components/AlgorithmsPopover';
import { CompareHashSection } from '../components/CompareHashInput';
import { ExportButton } from '../components/ExportButton';
import { HashResultList } from '../components/HashResultList';
import { PageHeader } from '../components/PageHeader';
import { VirusTotalButton } from '../components/VirusTotalButton';
import { useDialogPicker } from '../hooks/useDialogPicker';
import { selectFileDialog } from '../services/tauri';
import {
  useHashActions,
  useHashAlgorithms,
  useHashFile,
  useHashFileProgress,
} from '../state/hashContext';
import { useLocale } from '../state/settingsContext';
import { clampProgressPercentage, formatBytes } from '../utils/format';

const FileHashProgress = ({ cancelling, onCancel, cancelLabel }) => {
  const progress = useHashFileProgress();
  const rawPercentage = progress?.percentage ?? 0;
  const displayPercentage = clampProgressPercentage(rawPercentage);

  return (
    <Group align="center" gap="md" wrap="nowrap">
      <Stack flex={1} gap={4}>
        <Progress value={rawPercentage} transitionDuration={0} animated />
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            {formatBytes(progress?.bytesProcessed ?? 0)} / {formatBytes(progress?.totalBytes ?? 0)}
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

const FileHashPage = () => {
  const { t } = useLocale();
  const { hasEnabledAlgorithms } = useHashAlgorithms();
  const file = useHashFile();
  const {
    setFilePath,
    setFileComparing,
    setFileCompareHash,
    setFileError,
    clearFile,
    runFileCalculation,
    cancelFileCalculation,
  } = useHashActions();

  const runPicker = useDialogPicker({ disabled: file.loading, onError: setFileError });

  const handleSelectFile = () =>
    runPicker(selectFileDialog, (selected) => {
      if (selected) setFilePath(selected);
    });

  const canClear = Boolean(
    file.path || file.hashes?.length > 0 || (file.comparing && file.compareHash),
  );

  return (
    <>
      <PageHeader title={t.file} subtitle={t.fileSubtitle} />
      <Container size="lg" py="md">
        <AlertModal
          opened={Boolean(file.error)}
          title={t.errorTitle}
          message={file.error}
          onClose={() => setFileError(null)}
        />

        <Stack gap="md">
          <Card withBorder>
            <Stack gap="md">
              <Group align="flex-end" gap="sm" wrap="nowrap">
                <TextInput
                  flex={1}
                  aria-label={t.filePath}
                  placeholder={t.filePath}
                  value={file.path ?? ''}
                  readOnly
                  disabled={file.loading}
                  styles={{ input: { cursor: file.loading ? 'default' : 'pointer' } }}
                  onClick={handleSelectFile}
                />
                <Button disabled={file.loading} onClick={handleSelectFile}>
                  {t.select}
                </Button>
              </Group>

              <CompareHashSection
                comparing={file.comparing}
                onToggleComparing={setFileComparing}
                value={file.compareHash}
                onChange={setFileCompareHash}
                onError={setFileError}
              />
            </Stack>
          </Card>

          {!hasEnabledAlgorithms ? (
            <Text size="sm" c="orange">
              {t.noAlgorithmsEnabled}
            </Text>
          ) : null}

          {file.loading ? (
            <FileHashProgress
              cancelling={file.cancelling}
              onCancel={cancelFileCalculation}
              cancelLabel={t.cancel}
            />
          ) : (
            <Group justify="space-between" align="center">
              <Group gap="xs">
                {canClear ? (
                  <Button variant="default" onClick={clearFile}>
                    {t.clear}
                  </Button>
                ) : null}
                {file.hashes?.length > 0 ? (
                  <>
                    <VirusTotalButton hashes={file.hashes} onError={setFileError} />
                    <ExportButton hashes={file.hashes} onError={setFileError} />
                  </>
                ) : null}
              </Group>

              <Group gap="xs">
                <AlgorithmsPopover />
                <Button disabled={!file.path || !hasEnabledAlgorithms} onClick={runFileCalculation}>
                  {t.calculate}
                </Button>
              </Group>
            </Group>
          )}

          <HashResultList
            hashes={file.hashes}
            compareHash={file.comparing ? file.compareHash : null}
            stats={file.stats}
            onError={setFileError}
          />
        </Stack>
      </Container>
    </>
  );
};

export default FileHashPage;
