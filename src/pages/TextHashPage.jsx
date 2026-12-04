import { Button, Card, Checkbox, Container, Group, Loader, Stack, Textarea } from '@mantine/core';
import { AlertModal } from '../components/AlertModal';
import { CompareHashInput } from '../components/CompareHashInput';
import { ContextMenuArea } from '../components/ContextMenuArea';
import { ExportButton } from '../components/ExportButton';
import { HashResultList } from '../components/HashResultList';
import { PageHeader } from '../components/PageHeader';
import { useHash } from '../state/hashContext';
import { useSettings } from '../state/settingsContext';

const TextHashPage = () => {
  const { t } = useSettings();
  const {
    text,
    setTextInput,
    setTextComparing,
    setTextCompareHash,
    setTextError,
    clearText,
    runTextCalculation,
  } = useHash();

  const handlePasteText = () => {
    navigator.clipboard.readText().then((clipboardText) => {
      setTextInput(clipboardText);
    });
  };

  return (
    <>
      <PageHeader title={t.text} subtitle={t.textSubtitle} />
      <Container size="lg" py="md">
        <AlertModal
          opened={Boolean(text.error)}
          title={t.errorTitle}
          message={text.error}
          onClose={() => setTextError(null)}
        />

        <Stack gap="md">
          <Card withBorder>
            <Stack gap="md">
              <ContextMenuArea
                onCopy={() => navigator.clipboard.writeText(text.input)}
                onPaste={handlePasteText}
              >
                <Textarea
                  placeholder={t.yourTextHere}
                  value={text.input}
                  disabled={text.loading}
                  onChange={(e) => setTextInput(e.currentTarget.value)}
                  autosize
                  minRows={3}
                  maxRows={6}
                />
              </ContextMenuArea>

              <Checkbox
                checked={text.comparing}
                onChange={(e) => setTextComparing(e.currentTarget.checked)}
                label={t.compare}
              />

              {text.comparing ? (
                <CompareHashInput value={text.compareHash} onChange={setTextCompareHash} />
              ) : null}
            </Stack>
          </Card>

          <Group justify="space-between" align="center">
            <Group gap="xs">
              {text.hashes?.length > 0 ? (
                <>
                  <Button variant="default" onClick={clearText}>
                    {t.clear}
                  </Button>
                  <ExportButton hashes={text.hashes} onError={setTextError} />
                </>
              ) : null}
            </Group>

            {text.loading ? (
              <Loader size="sm" />
            ) : (
              <Button disabled={!text.input || text.loading} onClick={runTextCalculation}>
                {t.calculate}
              </Button>
            )}
          </Group>

          <HashResultList
            hashes={text.hashes}
            compareHash={text.comparing ? text.compareHash : null}
          />
        </Stack>
      </Container>
    </>
  );
};

export default TextHashPage;
