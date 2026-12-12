import { Button, Group } from '@mantine/core';
import {
  ALL_ALGORITHMS_DISABLED,
  ALL_ALGORITHMS_ENABLED,
  DEFAULT_ALGORITHM_OPTIONS,
} from '../constants/algorithms';
import { useHashActions } from '../state/hashContext';
import { useLocale } from '../state/settingsContext';

export const AlgorithmPresetButtons = ({ gap = 'xs', justify }) => {
  const { t } = useLocale();
  const { setAlgorithmsBulk } = useHashActions();

  return (
    <Group gap={gap} justify={justify}>
      <Button
        size="compact-xs"
        variant="light"
        onClick={() => setAlgorithmsBulk(ALL_ALGORITHMS_ENABLED)}
      >
        {t.selectAll}
      </Button>
      <Button
        size="compact-xs"
        variant="light"
        color="gray"
        onClick={() => setAlgorithmsBulk(ALL_ALGORITHMS_DISABLED)}
      >
        {t.deselectAll}
      </Button>
      <Button
        size="compact-xs"
        variant="light"
        color="teal"
        onClick={() => setAlgorithmsBulk(DEFAULT_ALGORITHM_OPTIONS)}
      >
        {t.recommended}
      </Button>
    </Group>
  );
};
