import { useMemo, useRef } from 'react';
import { Checkbox, Stack, Text, TextInput } from '@mantine/core';
import { useEditableClipboard } from '../hooks/useEditableClipboard';
import { useHashAlgorithms } from '../state/hashContext';
import { useLocale } from '../state/settingsContext';
import { analyzeCompareHash } from '../utils/compare';
import { ContextMenuArea } from './ContextMenuArea';

const CompareHashInput = ({ value, onChange, onError }) => {
  const { t } = useLocale();
  const { algorithms } = useHashAlgorithms();
  const inputRef = useRef(null);
  const clipboardMenuProps = useEditableClipboard({
    inputRef,
    value,
    onChange,
    onError,
  });

  const analysis = useMemo(() => analyzeCompareHash(value, algorithms), [value, algorithms]);
  const candidateLabels = analysis?.candidates.map((alg) => alg.label).join(', ') ?? '';

  return (
    <Stack gap={4}>
      <ContextMenuArea {...clipboardMenuProps}>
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

export const CompareHashSection = ({ comparing, onToggleComparing, value, onChange, onError }) => {
  const { t } = useLocale();

  return (
    <>
      <Checkbox
        checked={comparing}
        onChange={(e) => onToggleComparing(e.currentTarget.checked)}
        label={t.compare}
      />

      {comparing ? <CompareHashInput value={value} onChange={onChange} onError={onError} /> : null}
    </>
  );
};
