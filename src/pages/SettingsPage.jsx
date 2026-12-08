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
import { useSettings } from '../state/settingsContext';

const LANGUAGE_SELECT_DATA = LANGUAGES.map((lang) => ({
  value: lang.code,
  label: lang.label,
}));

const SettingsPage = () => {
  const {
    locale,
    autoUpdate,
    isFlatpak,
    isFlatpakResolved,
    canDragDrop,
    showHeaderThemeButton,
    showHeaderLanguageButton,
    showPageHeaders,
    uppercaseHashes,
    t,
    setLocale,
    setAutoUpdate,
    setCanDragDrop,
    setShowHeaderThemeButton,
    setShowHeaderLanguageButton,
    setShowPageHeaders,
    setUppercaseHashes,
    resetSettings,
  } = useSettings();
  const showUpdateControls = isFlatpakResolved && !isFlatpak;
  const showDragDropControl = isFlatpakResolved && !isFlatpak;
  const { algorithms } = useHashAlgorithms();
  const { setAlgorithmEnabled, resetAlgorithms } = useHashActions();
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
        {showUpdateControls ? (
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
                {showUpdateControls ? (
                  <Checkbox
                    checked={autoUpdate}
                    onChange={(e) => setAutoUpdate(e.currentTarget.checked)}
                    label={t.autoUpdate}
                  />
                ) : null}
                {showDragDropControl ? (
                  <Checkbox
                    checked={canDragDrop}
                    onChange={(e) => setCanDragDrop(e.currentTarget.checked)}
                    label={t.dragAndDrop}
                  />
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
            <Title order={4} mb="xs">
              {t.cryptography}
            </Title>
            <Card withBorder>
              <Stack gap="md">
                {CRYPTO_ALGORITHM_GROUPS.map((group, index) => (
                  <Fragment key={group.id}>
                    {index > 0 ? <Divider /> : null}
                    <div>
                      <Text size="xs" fw={600} c="dimmed" tt="uppercase" mb="xs">
                        {group.labelKey ? t[group.labelKey] : group.label}
                      </Text>
                      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
                        {group.algorithms.map(({ key, label }) => (
                          <Checkbox
                            key={key}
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
            </Card>
          </div>

          <div>
            <Title order={4} mb="xs">
              {t.cyclicRedundancyCheck}
            </Title>
            <Card withBorder>
              <SimpleGrid cols={{ base: 2, sm: 5 }} spacing="sm">
                {CRC_ALGORITHMS.map(({ key, label }) => (
                  <Checkbox
                    key={key}
                    checked={algorithms[key]}
                    onChange={(e) => setAlgorithmEnabled(key, e.currentTarget.checked)}
                    label={label}
                  />
                ))}
              </SimpleGrid>
            </Card>
          </div>

          <div>
            <Title order={4} mb="xs">
              {t.nonCryptographic}
            </Title>
            <Card withBorder>
              <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm">
                {NON_CRYPTO_ALGORITHMS.map(({ key, label }) => (
                  <Checkbox
                    key={key}
                    checked={algorithms[key]}
                    onChange={(e) => setAlgorithmEnabled(key, e.currentTarget.checked)}
                    label={label}
                  />
                ))}
              </SimpleGrid>
            </Card>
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

          <Group justify={showUpdateControls ? 'space-between' : 'flex-end'}>
            {showUpdateControls ? (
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
