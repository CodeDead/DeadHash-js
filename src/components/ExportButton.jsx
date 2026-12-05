import { useState } from 'react';
import { Button, Menu } from '@mantine/core';
import {
  IconBraces,
  IconCheck,
  IconChevronDown,
  IconFileCode,
  IconFileSpreadsheet,
  IconFileText,
} from '@tabler/icons-react';
import { exportHashes } from '../services/tauri';
import { useSettings } from '../state/settingsContext';
import { formatHashesCase } from '../utils/format';

const EXPORT_FORMATS = [
  { id: 'csv', label: 'CSV', icon: IconFileSpreadsheet },
  { id: 'json', label: 'JSON', icon: IconBraces },
  { id: 'html', label: 'HTML', icon: IconFileCode },
  { id: 'txt', label: 'TXT', icon: IconFileText },
];

export const ExportButton = ({ hashes, onError }) => {
  const { t, uppercaseHashes } = useSettings();
  const [format, setFormat] = useState('csv');

  const handleExport = async (targetFormat = format) => {
    if (!hashes?.length) return;
    try {
      await exportHashes(targetFormat, formatHashesCase(hashes, uppercaseHashes));
    } catch (error) {
      onError?.(String(error));
    }
  };

  const handleSelectFormat = (nextFormat) => {
    setFormat(nextFormat);
    handleExport(nextFormat);
  };

  return (
    <Button.Group>
      <Button onClick={() => handleExport(format)}>
        {t.export} ({format.toUpperCase()})
      </Button>
      <Menu shadow="md" position="bottom-end">
        <Menu.Target>
          <Button px="xs" aria-label={t.export}>
            <IconChevronDown size={16} />
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {EXPORT_FORMATS.map(({ id, label, icon: Icon }) => (
            <Menu.Item
              key={id}
              leftSection={<Icon size={16} />}
              rightSection={format === id ? <IconCheck size={14} /> : null}
              onClick={() => handleSelectFormat(id)}
            >
              {label}
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </Button.Group>
  );
};
