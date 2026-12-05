import { useEffect, useRef, useState } from 'react';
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
  const { t, uppercaseHashes, exportFormat, setExportFormat } = useSettings();
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleExport = async (targetFormat = exportFormat) => {
    if (!hashes?.length || exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      await exportHashes(targetFormat, formatHashesCase(hashes, uppercaseHashes));
    } catch (error) {
      if (mountedRef.current) onError?.(String(error));
    } finally {
      exportingRef.current = false;
      if (mountedRef.current) setExporting(false);
    }
  };

  const handleSelectFormat = (nextFormat) => {
    setExportFormat(nextFormat);
    handleExport(nextFormat);
  };

  return (
    <Button.Group>
      <Button disabled={exporting} loading={exporting} onClick={() => handleExport(exportFormat)}>
        {t.export} ({exportFormat.toUpperCase()})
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
              rightSection={exportFormat === id ? <IconCheck size={14} /> : null}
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
