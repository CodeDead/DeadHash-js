import { useEffect, useState } from 'react';
import { Button, Card, Container, SimpleGrid, Stack, Text } from '@mantine/core';
import { AlertModal } from '../components/AlertModal';
import { PageHeader } from '../components/PageHeader';
import { FALLBACK_APP_VERSION } from '../constants/version';
import { getAppVersion, openExternalUrl } from '../services/tauri';
import { useSettings } from '../state/settingsContext';

const LICENSE_URL = 'https://codedead.com/Software/DeadHash/gpl.pdf';
const WEBSITE_URL = 'https://codedead.com';

const AboutPage = () => {
  const { t } = useSettings();
  const [appVersion, setAppVersion] = useState(FALLBACK_APP_VERSION);
  const [error, setError] = useState(null);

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

  const handleOpenUrl = async (url) => {
    try {
      await openExternalUrl(url);
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <>
      <PageHeader title={t.about} subtitle={t.aboutSubtitle} />
      <Container size="lg" py="md">
        <AlertModal
          opened={Boolean(error)}
          title={t.errorTitle}
          message={error}
          onClose={() => setError(null)}
        />

        <Stack gap="md">
          <Card withBorder>
            <Stack gap="md">
              <Text style={{ whiteSpace: 'pre-wrap' }}>
                {t.aboutMessage.replace('{x}', appVersion)}
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <Button fullWidth onClick={() => handleOpenUrl(LICENSE_URL)}>
                  {t.license}
                </Button>
                <Button fullWidth onClick={() => handleOpenUrl(WEBSITE_URL)}>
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
