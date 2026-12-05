import { Stack, Text, TextInput } from '@mantine/core';
import { useHash } from '../state/hashContext';
import { useSettings } from '../state/settingsContext';
import { analyzeCompareHash } from '../utils/compare';
import { ContextMenuArea } from './ContextMenuArea';

export const CompareHashInput = ({ value, onChange }) => {
  const { t } = useSettings();
  const { algorithms } = useHash();

  const handlePaste = () => {
    navigator.clipboard.readText().then((text) => {
      onChange(text);
    });
  };

  const analysis = analyzeCompareHash(value, algorithms);
  const candidateLabels = analysis?.candidates.map((alg) => alg.label).join(', ') ?? '';

  return (
    <Stack gap={4}>
      <ContextMenuArea onCopy={() => navigator.clipboard.writeText(value)} onPaste={handlePaste}>
        <TextInput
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
