import { Box, Container, Divider, Stack, Text, Title } from '@mantine/core';
import { useLayoutSettings } from '../state/settingsContext';

export const PageHeader = ({ title, subtitle }) => {
  const { showPageHeaders } = useLayoutSettings();

  if (!showPageHeaders) return null;

  return (
    <>
      <Box py="lg" px="md">
        <Container size="sm">
          <Stack align="center" gap={4}>
            <Title order={2} ta="center">
              <Text span inherit variant="gradient" gradient={{ from: 'pink', to: 'yellow' }}>
                {title}
              </Text>
            </Title>
            <Text size="md" c="dimmed" ta="center">
              {subtitle}
            </Text>
          </Stack>
        </Container>
      </Box>
      <Divider />
    </>
  );
};
