import { useRef, useState } from 'react';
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
import { readStoredString, writeStoredValue } from '../state/storage';
import { formatHashesCase } from '../utils/format';

const EXPORT_FORMATS = [
  { id: 'csv', label: 'CSV', icon: IconFileSpreadsheet },
  { id: 'json', label: 'JSON', icon: IconBraces },
  { id: 'html', label: 'HTML', icon: IconFileCode },
  { id: 'txt', label: 'TXT', icon: IconFileText },
];

const VALID_FORMAT_IDS = new Set(EXPORT_FORMATS.map(({ id }) => id));

const loadInitialFormat = () => {
  const stored = readStoredString('exportFormat', 'csv');
  return VALID_FORMAT_IDS.has(stored) ? stored : 'csv';
};

export const ExportButton = ({ hashes, onError }) => {
  const { t, uppercaseHashes } = useSettings();
  const [format, setFormat] = useState(loadInitialFormat);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);

  const handleExport = async (targetFormat = format) => {
    if (!hashes?.length || exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      await exportHashes(targetFormat, formatHashesCase(hashes, uppercaseHashes));
    } catch (error) {
      onError?.(String(error));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const handleSelectFormat = (nextFormat) => {
    setFormat(nextFormat);
    writeStoredValue('exportFormat', nextFormat);
    handleExport(nextFormat);
  };

  return (
    <Button.Group>
      <Button disabled={exporting} loading={exporting} onClick={() => handleExport(format)}>
        {t.export} ({format.toUpperCase()})
      </Button>
      <Menu shadow="md" position="bottom-end">
        <Menu.Target>
          <Button px="xs" disabled={exporting} aria-label={t.export}>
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
