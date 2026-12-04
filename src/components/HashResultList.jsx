import { Box, Stack, Title } from '@mantine/core';
import { useSettings } from '../state/settingsContext';
import { HashResultCard } from './HashResultCard';

export const HashResultList = ({ hashes, compareHash }) => {
  const { t } = useSettings();

  if (!hashes?.length) return null;

  return (
    <Box mt="xs">
      <Title order={4} mb="sm">
        {t.output}
      </Title>
      <Stack gap="sm">
        {hashes.map((item) => (
          <HashResultCard
            key={`${item.type}-${item.hash}`}
            hashType={item.type}
            hash={item.hash}
            compareHash={compareHash}
          />
        ))}
      </Stack>
    </Box>
  );
};
