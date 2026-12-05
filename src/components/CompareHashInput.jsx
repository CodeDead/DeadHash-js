import { useRef } from 'react';
import { Stack, Text, TextInput } from '@mantine/core';
import { useHashAlgorithms } from '../state/hashContext';
import { useSettings } from '../state/settingsContext';
import { copyFromInputOrValue, mergePastedText, readClipboardText } from '../utils/clipboard';
import { analyzeCompareHash } from '../utils/compare';
import { ContextMenuArea } from './ContextMenuArea';

export const CompareHashInput = ({ value, onChange, onError }) => {
  const { t } = useSettings();
  const { algorithms } = useHashAlgorithms();
  const inputRef = useRef(null);

  const handleCopy = () => {
    copyFromInputOrValue(inputRef.current, value).catch((error) => {
      onError?.(String(error));
    });
  };

  const handlePaste = () => {
    readClipboardText()
      .then((text) => {
        const currentValue = inputRef.current?.value ?? value;
        onChange(mergePastedText(inputRef.current, currentValue, text));
      })
      .catch((error) => {
        onError?.(String(error));
      });
  };

  const analysis = analyzeCompareHash(value, algorithms);
  const candidateLabels = analysis?.candidates.map((alg) => alg.label).join(', ') ?? '';

  return (
    <Stack gap={4}>
      <ContextMenuArea onCopy={handleCopy} onPaste={handlePaste}>
        <TextInput
          ref={inputRef}
          w="100%"
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          placeholder={t.compareHash}
        />
      </ContextMenuArea>

      {analysis && !analysis.isValidHex ? (
        <Text size="xs" c="orange">
          {t.compareInvalidHex}
        </Text>
      ) : null}

      {analysis?.isValidHex && analysis.candidates.length > 0 ? (
        <>
          <Text size="xs" c="dimmed">
            {t.compareLengthHint
              .replace('{len}', String(analysis.length))
              .replace('{algos}', candidateLabels)}
          </Text>
          {analysis.allCandidatesDisabled ? (
            <Text size="xs" c="orange">
              {t.compareDisabledHint.replace('{x}', candidateLabels)}
            </Text>
          ) : null}
        </>
      ) : null}
    </Stack>
  );
};
