import { useEffect, useRef, useState } from 'react';
import { Button, Menu } from '@mantine/core';
import IconBraces from '@tabler/icons-react/icons/IconBraces';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconChevronDown from '@tabler/icons-react/icons/IconChevronDown';
import IconFileCode from '@tabler/icons-react/icons/IconFileCode';
import IconFileSpreadsheet from '@tabler/icons-react/icons/IconFileSpreadsheet';
import IconFileText from '@tabler/icons-react/icons/IconFileText';
import { exportHashes, exportMultiFileHashes } from '../services/tauri';
import { useSettings } from '../state/settingsContext';
import { formatHashesCase } from '../utils/format';

const EXPORT_FORMATS = [
  { id: 'csv', label: 'CSV', icon: IconFileSpreadsheet },
  { id: 'json', label: 'JSON', icon: IconBraces },
  { id: 'html', label: 'HTML', icon: IconFileCode },
  { id: 'txt', label: 'TXT', icon: IconFileText },
];

const EXPORT_FORMAT_LIST = EXPORT_FORMATS.map(({ label }) => label).join(', ');

export const ExportButton = ({ hashes, entries, disabled = false, onError }) => {
  const { t, uppercaseHashes, exportFormat, setExportFormat } = useSettings();
  const [exporting, setExporting] = useState(false);
  const [menuOpened, setMenuOpened] = useState(false);
  const [exportedTargetRef, setExportedTargetRef] = useState(null);
  const exportingRef = useRef(false);
  const mountedRef = useRef(true);
  const feedbackTimerRef = useRef(null);
  const isDisabled = disabled || exporting;
  const isMultiFile = Array.isArray(entries) && entries.length > 0;
  const activeTarget = isMultiFile ? entries : hashes;
  const exported = Boolean(activeTarget && exportedTargetRef === activeTarget);

  if (isDisabled && menuOpened) {
    setMenuOpened(false);
  }
  const effectiveMenuOpened = !isDisabled && menuOpened;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const handleExport = async (targetFormat = exportFormat) => {
    if (disabled || !activeTarget?.length || exportingRef.current) return;
    const targetRef = activeTarget;
    exportingRef.current = true;
    setExporting(true);
    setExportedTargetRef(null);
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    try {
      const saved = isMultiFile
        ? await exportMultiFileHashes(
            targetFormat,
            targetRef.map((entry) => ({
              fileName: entry.fileName,
              filePath: entry.filePath,
              hashes: formatHashesCase(entry.hashes, uppercaseHashes),
            })),
          )
        : await exportHashes(targetFormat, formatHashesCase(targetRef, uppercaseHashes));
      if (saved && mountedRef.current) {
        setExportedTargetRef(targetRef);
        feedbackTimerRef.current = setTimeout(() => {
          if (mountedRef.current) setExportedTargetRef(null);
        }, 1500);
      }
    } catch (error) {
      if (mountedRef.current) onError?.(String(error));
    } finally {
      exportingRef.current = false;
      if (mountedRef.current) setExporting(false);
    }
  };

  const handleSelectFormat = (nextFormat) => {
    if (disabled || exportingRef.current) return;
    setMenuOpened(false);
    setExportFormat(nextFormat);
    handleExport(nextFormat);
  };

  return (
    <Button.Group>
      <Button
        color={exported ? 'green' : undefined}
        leftSection={exported ? <IconCheck size={16} /> : null}
        disabled={isDisabled}
        loading={exporting}
        onClick={() => handleExport(exportFormat)}
      >
        {t.export} ({exportFormat.toUpperCase()})
      </Button>
      <Menu
        shadow="md"
        position="bottom-end"
        opened={effectiveMenuOpened}
        onChange={(nextOpened) => {
          if (!isDisabled) setMenuOpened(nextOpened);
        }}
        disabled={isDisabled}
      >
        <Menu.Target>
          <Button
            px="xs"
            color={exported ? 'green' : undefined}
            disabled={isDisabled}
            aria-label={`${t.export} (${EXPORT_FORMAT_LIST})`}
          >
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
