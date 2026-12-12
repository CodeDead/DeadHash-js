import { Fragment, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Container,
  Divider,
  Group,
  Radio,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Title,
  useMantineColorScheme,
} from '@mantine/core';
import { AlgorithmPresetButtons } from '../components/AlgorithmPresetButtons';
import { ConfirmModal } from '../components/ConfirmModal';
import { PageHeader } from '../components/PageHeader';
import { UpdateCheckModals } from '../components/UpdateCheckModals';
import {
  CRC_ALGORITHMS,
  CRYPTO_ALGORITHM_GROUPS,
  NON_CRYPTO_ALGORITHMS,
} from '../constants/algorithms';
import { useUpdateCheck } from '../hooks/useUpdateCheck';
import { LANGUAGES } from '../i18n';
import { useHashActions, useHashAlgorithms } from '../state/hashContext';
import {
  useHashDisplay,
  useLayoutSettings,
  useLocale,
  useRuntimeSettings,
  useSettingsActions,
} from '../state/settingsContext';

const LANGUAGE_SELECT_DATA = LANGUAGES.map((lang) => ({
  value: lang.code,
  label: lang.label,
}));

const buildGroupToggleMap = (groupAlgorithms, enabled) =>
  Object.fromEntries(groupAlgorithms.map(({ key }) => [key, enabled]));

const AlgorithmGroupSection = ({
  title,
  titleAs = 'section',
  framed = true,
  groupAlgorithms,
  cols,
  algorithms,
  onToggleAlgorithm,
  onBulkToggle,
  selectAllLabel,
  deselectAllLabel,
}) => {
  const allEnabled = groupAlgorithms.every(({ key }) => algorithms[key]);
  const grid = (
    <SimpleGrid cols={cols} spacing="sm">
      {groupAlgorithms.map(({ key, label }) => (
        <Checkbox
          key={key}
          checked={algorithms[key]}
          onChange={(e) => onToggleAlgorithm(key, e.currentTarget.checked)}
          label={label}
        />
      ))}
    </SimpleGrid>
  );

  return (
    <div>
      <Group justify="space-between" align="center" mb="xs">
        {titleAs === 'subsection' ? (
          <Text size="xs" fw={600} c="dimmed" tt="uppercase">
            {title}
          </Text>
        ) : (
          <Title order={5}>{title}</Title>
        )}
        <Button
          size="compact-xs"
          variant="subtle"
          onClick={() => onBulkToggle(buildGroupToggleMap(groupAlgorithms, !allEnabled))}
        >
          {allEnabled ? deselectAllLabel : selectAllLabel}
        </Button>
      </Group>
      {framed ? <Card withBorder>{grid}</Card> : grid}
    </div>
  );
};

const SettingsPage = () => {
  const { locale, t } = useLocale();
  const { uppercaseHashes } = useHashDisplay();
  const { showHeaderThemeButton, showHeaderLanguageButton, showPageHeaders } = useLayoutSettings();
  const { autoUpdate, isFlatpak, isFlatpakResolved, canDragDrop } = useRuntimeSettings();
  const {
    setLocale,
    setAutoUpdate,
    setCanDragDrop,
    setShowHeaderThemeButton,
    setShowHeaderLanguageButton,
    setShowPageHeaders,
    setUppercaseHashes,
    resetSettings,
  } = useSettingsActions();
  const isNativeDesktop = isFlatpakResolved && !isFlatpak;
  const { algorithms } = useHashAlgorithms();
  const { setAlgorithmEnabled, setAlgorithmsBulk, resetAlgorithms } = useHashActions();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const { loading, result, error, checkUpdates, clearResult, clearError, setError } =
    useUpdateCheck();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleResetAll = () => {
    resetSettings();
    resetAlgorithms();
    setColorScheme('auto');
  };

  return (
    <>
      <PageHeader title={t.settings} subtitle={t.settingsSubtitle} />
      <Container size="lg" py="md">
        {isNativeDesktop ? (
          <UpdateCheckModals
            result={result}
            error={error}
            onClearResult={clearResult}
            onClearError={clearError}
            onError={setError}
          />
        ) : null}

        <Stack gap="lg">
          <div>
            <Title order={4} mb="xs">
              {t.general}
            </Title>
            <Card withBorder>
              <Stack gap="sm">
                {isNativeDesktop ? (
                  <>
                    <Checkbox
                      checked={autoUpdate}
                      onChange={(e) => setAutoUpdate(e.currentTarget.checked)}
                      label={t.autoUpdate}
                    />
                    <Checkbox
                      checked={canDragDrop}
                      onChange={(e) => setCanDragDrop(e.currentTarget.checked)}
                      label={t.dragAndDrop}
                    />
                  </>
                ) : null}
                <Checkbox
                  checked={showHeaderThemeButton}
                  onChange={(e) => setShowHeaderThemeButton(e.currentTarget.checked)}
                  label={t.showHeaderThemeButton}
                />
                <Checkbox
                  checked={showHeaderLanguageButton}
                  onChange={(e) => setShowHeaderLanguageButton(e.currentTarget.checked)}
                  label={t.showHeaderLanguageButton}
                />
                <Checkbox
                  checked={showPageHeaders}
                  onChange={(e) => setShowPageHeaders(e.currentTarget.checked)}
                  label={t.showPageHeaders}
                />
                <Checkbox
                  checked={uppercaseHashes}
                  onChange={(e) => setUppercaseHashes(e.currentTarget.checked)}
                  label={t.uppercaseHashes}
                />
                <Select
                  mt="xs"
                  label={t.language}
                  value={locale}
                  onChange={(value) => {
                    if (value) setLocale(value);
                  }}
                  data={LANGUAGE_SELECT_DATA}
                  allowDeselect={false}
                />
              </Stack>
            </Card>
          </div>

          <div>
            <Group justify="space-between" align="center" mb="sm" wrap="wrap" gap="xs">
              <Title order={4}>{t.algorithms}</Title>
              <AlgorithmPresetButtons />
            </Group>

            <Stack gap="md">
              <div>
                <Title order={5} mb="xs">
                  {t.cryptography}
                </Title>
                <Card withBorder>
                  <Stack gap="md">
                    {CRYPTO_ALGORITHM_GROUPS.map((group, index) => (
                      <Fragment key={group.id}>
                        {index > 0 ? <Divider /> : null}
                        <AlgorithmGroupSection
                          title={group.labelKey ? t[group.labelKey] : group.label}
                          titleAs="subsection"
                          framed={false}
                          groupAlgorithms={group.algorithms}
                          cols={{ base: 2, sm: 4 }}
                          algorithms={algorithms}
                          onToggleAlgorithm={setAlgorithmEnabled}
                          onBulkToggle={setAlgorithmsBulk}
                          selectAllLabel={t.selectAll}
                          deselectAllLabel={t.deselectAll}
                        />
                      </Fragment>
                    ))}
                  </Stack>
                </Card>
              </div>

              <AlgorithmGroupSection
                title={t.cyclicRedundancyCheck}
                groupAlgorithms={CRC_ALGORITHMS}
                cols={{ base: 2, sm: 5 }}
                algorithms={algorithms}
                onToggleAlgorithm={setAlgorithmEnabled}
                onBulkToggle={setAlgorithmsBulk}
                selectAllLabel={t.selectAll}
                deselectAllLabel={t.deselectAll}
              />

              <AlgorithmGroupSection
                title={t.nonCryptographic}
                groupAlgorithms={NON_CRYPTO_ALGORITHMS}
                cols={{ base: 2, sm: 3 }}
                algorithms={algorithms}
                onToggleAlgorithm={setAlgorithmEnabled}
                onBulkToggle={setAlgorithmsBulk}
                selectAllLabel={t.selectAll}
                deselectAllLabel={t.deselectAll}
              />
            </Stack>
          </div>

          <div>
            <Title order={4} mb="xs">
              {t.theme}
            </Title>
            <Card withBorder>
              <Radio.Group
                label={t.themeStyle}
                value={colorScheme}
                onChange={(val) => setColorScheme(val)}
              >
                <Group mt="xs">
                  <Radio value="auto" label={t.default} />
                  <Radio value="light" label={t.light} />
                  <Radio value="dark" label={t.dark} />
                </Group>
              </Radio.Group>
            </Card>
          </div>

          <Group justify={isNativeDesktop ? 'space-between' : 'flex-end'}>
            {isNativeDesktop ? (
              <Button onClick={checkUpdates} loading={loading}>
                {t.checkForUpdates}
              </Button>
            ) : null}
            <Button variant="outline" color="red" onClick={() => setConfirmOpen(true)}>
              {t.reset}
            </Button>
          </Group>
        </Stack>

        <ConfirmModal
          opened={confirmOpen}
          title={t.confirmation}
          message={t.confirmResetSettings}
          onConfirm={handleResetAll}
          onClose={() => setConfirmOpen(false)}
        />
      </Container>
    </>
  );
};

export default SettingsPage;
