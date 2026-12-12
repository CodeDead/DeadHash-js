import { useMemo } from 'react';
import { Badge } from '@mantine/core';
import IconBolt from '@tabler/icons-react/icons/IconBolt';
import IconClock from '@tabler/icons-react/icons/IconClock';
import IconFile from '@tabler/icons-react/icons/IconFile';
import { formatBytes, formatDuration, formatThroughput } from '../utils/format';

export const HashStatsBadges = ({ stats }) => {
  const throughput = useMemo(
    () => (stats ? formatThroughput(stats.totalBytes, stats.elapsedMs) : null),
    [stats],
  );

  if (!stats) return null;

  return (
    <>
      <Badge variant="light" color="gray" tt="none" leftSection={<IconFile size={13} />}>
        {formatBytes(stats.totalBytes)}
      </Badge>
      <Badge variant="light" color="gray" tt="none" leftSection={<IconClock size={13} />}>
        {formatDuration(stats.elapsedMs)}
      </Badge>
      {throughput ? (
        <Badge variant="light" color="gray" tt="none" leftSection={<IconBolt size={13} />}>
          {throughput}
        </Badge>
      ) : null}
    </>
  );
};
