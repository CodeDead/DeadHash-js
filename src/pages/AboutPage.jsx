import { useEffect, useRef, useState } from 'react';
import { Button, Card, Container, SimpleGrid, Stack, Text } from '@mantine/core';
import { AlertModal } from '../components/AlertModal';
import { PageHeader } from '../components/PageHeader';
import { FALLBACK_APP_VERSION } from '../constants/version';
import { getAppVersion, openExternalUrl } from '../services/tauri';
import { useLocale } from '../state/settingsContext';

const LICENSE_URL = 'https://codedead.com/Software/DeadHash/gpl.pdf';
const WEBSITE_URL = 'https://codedead.com';

const AboutPage = () => {
  const { t } = useLocale();
  const [appVersion, setAppVersion] = useState(FALLBACK_APP_VERSION);
  const [error, setError] = useState(null);
  const openingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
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
      mountedRef.current = false;
    };
  }, []);

  const handleOpenUrl = async (url) => {
    if (openingRef.current) return;
    openingRef.current = true;
    try {
      await openExternalUrl(url);
    } catch (err) {
      if (mountedRef.current) setError(String(err));
    } finally {
      openingRef.current = false;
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
