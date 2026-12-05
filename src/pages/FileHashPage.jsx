import {
  Button,
  Card,
  Checkbox,
  Container,
  Group,
  Progress,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { AlertModal } from '../components/AlertModal';
import { CompareHashInput } from '../components/CompareHashInput';
import { ExportButton } from '../components/ExportButton';
import { HashResultList } from '../components/HashResultList';
import { PageHeader } from '../components/PageHeader';
import { VirusTotalButton } from '../components/VirusTotalButton';
import { selectFileDialog } from '../services/tauri';
import { useHash } from '../state/hashContext';
import { useSettings } from '../state/settingsContext';
import { formatBytes } from '../utils/format';

const FileHashPage = () => {
  const { t } = useSettings();
  const {
    file,
    setFilePath,
    setFileComparing,
    setFileCompareHash,
    setFileError,
    clearFile,
    runFileCalculation,
    cancelFileCalculation,
  } = useHash();

  const handleSelectFile = async () => {
    if (file.loading) return;
    try {
      const selected = await selectFileDialog();
      if (selected) setFilePath(selected);
    } catch (error) {
      setFileError(String(error));
    }
  };

  const progressPercentage = file.progress?.percentage ?? 0;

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
                  placeholder={t.filePath}
                  value={file.path ?? ''}
                  readOnly
                  disabled={file.loading}
                  onClick={handleSelectFile}
                />
                <Button disabled={file.loading} onClick={handleSelectFile}>
                  {t.select}
                </Button>
              </Group>

              <Checkbox
                checked={file.comparing}
                onChange={(e) => setFileComparing(e.currentTarget.checked)}
                label={t.compare}
              />

              {file.comparing ? (
                <CompareHashInput value={file.compareHash} onChange={setFileCompareHash} />
              ) : null}
            </Stack>
          </Card>

          {file.loading ? (
            <Group align="center" gap="md" wrap="nowrap">
              <Stack flex={1} gap={4}>
                <Progress value={progressPercentage} animated />
                <Group justify="space-between">
                  <Text size="xs" c="dimmed">
                    {formatBytes(file.progress?.bytesProcessed ?? 0)} /{' '}
                    {formatBytes(file.progress?.totalBytes ?? 0)}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {Math.round(progressPercentage)}%
                  </Text>
                </Group>
              </Stack>
              <Button variant="default" onClick={cancelFileCalculation}>
                {t.cancel}
              </Button>
            </Group>
          ) : (
            <Group justify="space-between" align="center">
              <Group gap="xs">
                {file.hashes?.length > 0 ? (
                  <>
                    <Button variant="default" onClick={clearFile}>
                      {t.clear}
                    </Button>
                    <VirusTotalButton hashes={file.hashes} onError={setFileError} />
                    <ExportButton hashes={file.hashes} onError={setFileError} />
                  </>
                ) : null}
              </Group>

              <Button disabled={!file.path} onClick={runFileCalculation}>
                {t.calculate}
              </Button>
            </Group>
          )}

          <HashResultList
            hashes={file.hashes}
            compareHash={file.comparing ? file.compareHash : null}
            stats={file.stats}
          />
        </Stack>
      </Container>
    </>
  );
};

export default FileHashPage;
