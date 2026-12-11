import { useEffect, useRef } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Container,
  Group,
  Loader,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { AlertModal } from '../components/AlertModal';
import { AlgorithmsPopover } from '../components/AlgorithmsPopover';
import { CompareHashInput } from '../components/CompareHashInput';
import { ContextMenuArea } from '../components/ContextMenuArea';
import { ExportButton } from '../components/ExportButton';
import { HashResultList } from '../components/HashResultList';
import { PageHeader } from '../components/PageHeader';
import { useHashActions, useHashAlgorithms, useHashText } from '../state/hashContext';
import { useLocale } from '../state/settingsContext';
import { copyFromInputOrValue, mergePastedText, readClipboardText } from '../utils/clipboard';

const TextHashPage = () => {
  const { t } = useLocale();
  const { hasEnabledAlgorithms } = useHashAlgorithms();
  const { text, runTextCalculation } = useHashText();
  const {
    setTextInput,
    setTextComparing,
    setTextCompareHash,
    setTextError,
    clearText,
    cancelTextCalculation,
  } = useHashActions();
  const textareaRef = useRef(null);
  const loadingRef = useRef(text.loading);
  const mountedRef = useRef(true);

  useEffect(() => {
    loadingRef.current = text.loading;
  }, [text.loading]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleCopyText = () => {
    copyFromInputOrValue(textareaRef.current, textareaRef.current?.value ?? text.input).catch(
      (error) => {
        if (mountedRef.current) setTextError(String(error));
      },
    );
  };

  const handlePasteText = () => {
    if (loadingRef.current) return;
    readClipboardText()
      .then((clipboardText) => {
        if (!mountedRef.current || loadingRef.current) return;
        const currentValue = textareaRef.current?.value ?? text.input;
        setTextInput(mergePastedText(textareaRef.current, currentValue, clipboardText));
      })
      .catch((error) => {
        if (mountedRef.current) setTextError(String(error));
      });
  };

  const canClear = Boolean(
    text.input || text.hashes?.length > 0 || (text.comparing && text.compareHash),
  );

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
                onCopy={text.input ? handleCopyText : undefined}
                onPaste={text.loading ? undefined : handlePasteText}
              >
                <Textarea
                  ref={textareaRef}
                  aria-label={t.yourTextHere}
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
                <CompareHashInput
                  value={text.compareHash}
                  onChange={setTextCompareHash}
                  onError={setTextError}
                />
              ) : null}
            </Stack>
          </Card>

          {!hasEnabledAlgorithms ? (
            <Text size="sm" c="orange">
              {t.noAlgorithmsEnabled}
            </Text>
          ) : null}

          <Group justify="space-between" align="center">
            <Group gap="xs">
              {canClear && !text.loading ? (
                <Button variant="default" onClick={clearText}>
                  {t.clear}
                </Button>
              ) : null}
              {text.hashes?.length > 0 ? (
                <ExportButton hashes={text.hashes} onError={setTextError} />
              ) : null}
            </Group>

            {text.loading ? (
              <Group gap="xs">
                <Loader size="sm" />
                <Button
                  variant="default"
                  disabled={text.cancelling}
                  loading={text.cancelling}
                  onClick={cancelTextCalculation}
                >
                  {t.cancel}
                </Button>
              </Group>
            ) : (
              <Group gap="xs">
                <AlgorithmsPopover />
                <Button disabled={!hasEnabledAlgorithms} onClick={runTextCalculation}>
                  {t.calculate}
                </Button>
              </Group>
            )}
          </Group>

          <HashResultList
            hashes={text.hashes}
            compareHash={text.comparing ? text.compareHash : null}
            stats={text.stats}
            onError={setTextError}
          />
        </Stack>
      </Container>
    </>
  );
};

export default TextHashPage;
