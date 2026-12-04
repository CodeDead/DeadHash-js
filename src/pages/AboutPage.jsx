import { useEffect, useState } from 'react';
import { Button, Card, Container, SimpleGrid, Stack, Text } from '@mantine/core';
import { PageHeader } from '../components/PageHeader';
import { UpdateCheckModals } from '../components/UpdateCheckModals';
import { useUpdateCheck } from '../hooks/useUpdateCheck';
import { getAppVersion, openExternalUrl } from '../services/tauri';
import { useSettings } from '../state/settingsContext';

const LICENSE_URL = 'https://codedead.com/Software/DeadHash/gpl.pdf';
const WEBSITE_URL = 'https://codedead.com';

const AboutPage = () => {
  const { t } = useSettings();
  const { result, error, clearResult, clearError } = useUpdateCheck();
  const [appVersion, setAppVersion] = useState('2.2.3');

  useEffect(() => {
    let active = true;
    getAppVersion()
      .then((version) => {
        if (active && version) setAppVersion(version);
      })
      .catch(() => {
        // Fallback outside Tauri runtime
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <PageHeader title={t.about} subtitle={t.aboutSubtitle} />
      <Container size="lg" py="md">
        <UpdateCheckModals
          result={result}
          error={error}
          onClearResult={clearResult}
          onClearError={clearError}
        />

        <Stack gap="md">
          <Card withBorder>
            <Stack gap="md">
              <Text style={{ whiteSpace: 'pre-wrap' }}>
                {t.aboutMessage.replace('{x}', appVersion)}
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <Button fullWidth onClick={() => openExternalUrl(LICENSE_URL)}>
                  {t.license}
                </Button>
                <Button fullWidth onClick={() => openExternalUrl(WEBSITE_URL)}>
                  {t.codedead}
                </Button>
              </SimpleGrid>
            </Stack>
          </Card>
        </Stack>
      </Container>
    </>
  );
};

export default AboutPage;
