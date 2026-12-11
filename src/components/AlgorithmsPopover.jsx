import { Fragment, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  Divider,
  Group,
  Popover,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core';
import IconAdjustmentsHorizontal from '@tabler/icons-react/icons/IconAdjustmentsHorizontal';
import {
  ALL_ALGORITHMS,
  CRC_ALGORITHMS,
  CRYPTO_ALGORITHM_GROUPS,
  DEFAULT_ALGORITHM_OPTIONS,
  NON_CRYPTO_ALGORITHMS,
} from '../constants/algorithms';
import { useHashActions, useHashAlgorithms } from '../state/hashContext';
import { useLocale } from '../state/settingsContext';

const ALL_ENABLED_MAP = Object.fromEntries(ALL_ALGORITHMS.map(({ key }) => [key, true]));
const NONE_ENABLED_MAP = Object.fromEntries(ALL_ALGORITHMS.map(({ key }) => [key, false]));

export const AlgorithmsPopover = ({ disabled = false }) => {
  const { t } = useLocale();
  const { algorithms } = useHashAlgorithms();
  const { setAlgorithmEnabled, setAlgorithmsBulk } = useHashActions();
  const [opened, setOpened] = useState(false);

  if (disabled && opened) {
    setOpened(false);
  }
  const effectiveOpened = !disabled && opened;

  const enabledCount = useMemo(
    () => ALL_ALGORITHMS.reduce((count, { key }) => count + (algorithms[key] ? 1 : 0), 0),
    [algorithms],
  );

  const sections = useMemo(
    () => [
      ...CRYPTO_ALGORITHM_GROUPS.map((group) => ({
        id: group.id,
        label: group.labelKey ? t[group.labelKey] : group.label,
        algorithms: group.algorithms,
      })),
      {
        id: 'crc',
        label: t.cyclicRedundancyCheck,
        algorithms: CRC_ALGORITHMS,
      },
      {
        id: 'non-crypto',
        label: t.nonCryptographic,
        algorithms: NON_CRYPTO_ALGORITHMS,
      },
    ],
    [t],
  );

  return (
    <Popover
      opened={effectiveOpened}
      onChange={(nextOpened) => {
        if (!disabled) setOpened(nextOpened);
      }}
      disabled={disabled}
      width={340}
      position="bottom-end"
      shadow="md"
      withArrow
    >
      <Popover.Target>
        <Button
          variant="default"
          disabled={disabled}
          onClick={() => setOpened((prev) => !prev)}
          leftSection={<IconAdjustmentsHorizontal size={16} />}
          rightSection={
            <Badge size="xs" variant="light" color={enabledCount === 0 ? 'orange' : 'gray'}>
              {enabledCount}
            </Badge>
          }
        >
          {t.algorithms}
        </Button>
      </Popover.Target>
      <Popover.Dropdown p="sm">
        <Stack gap="xs">
          <Group gap={6} justify="space-between">
            <Button
              size="compact-xs"
              variant="light"
              onClick={() => setAlgorithmsBulk(ALL_ENABLED_MAP)}
            >
              {t.selectAll}
            </Button>
            <Button
              size="compact-xs"
              variant="light"
              color="gray"
              onClick={() => setAlgorithmsBulk(NONE_ENABLED_MAP)}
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

          <Divider />

          <ScrollArea.Autosize mah={300} offsetScrollbars>
            <Stack gap="xs">
              {sections.map((section, index) => (
                <Fragment key={section.id}>
                  {index > 0 ? <Divider /> : null}
                  <div>
                    <Text size="xs" fw={600} c="dimmed" tt="uppercase" mb={6}>
                      {section.label}
                    </Text>
                    <SimpleGrid cols={2} spacing={6}>
                      {section.algorithms.map(({ key, label }) => (
                        <Checkbox
                          key={key}
                          size="xs"
                          checked={algorithms[key]}
                          onChange={(e) => setAlgorithmEnabled(key, e.currentTarget.checked)}
                          label={label}
                        />
                      ))}
                    </SimpleGrid>
                  </div>
                </Fragment>
              ))}
            </Stack>
          </ScrollArea.Autosize>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
};
