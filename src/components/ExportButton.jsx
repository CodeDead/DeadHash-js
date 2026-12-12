import { useRef, useState } from 'react';
import { Button, Menu } from '@mantine/core';
import IconBraces from '@tabler/icons-react/icons/IconBraces';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconChevronDown from '@tabler/icons-react/icons/IconChevronDown';
import IconFileCode from '@tabler/icons-react/icons/IconFileCode';
import IconFileSpreadsheet from '@tabler/icons-react/icons/IconFileSpreadsheet';
import IconFileText from '@tabler/icons-react/icons/IconFileText';
import { EXPORT_FORMAT_IDS } from '../constants/exportFormats';
import { useMountedRef } from '../hooks/useMountedRef';
import { useTransientValue } from '../hooks/useTransientValue';
import { exportHashes, exportMultiFileHashes } from '../services/tauri';
import { useHashDisplay, useLocale, useSettingsActions } from '../state/settingsContext';
import { formatHashesCase } from '../utils/format';

const EXPORT_FORMAT_ICONS = {
  csv: IconFileSpreadsheet,
  json: IconBraces,
  html: IconFileCode,
  txt: IconFileText,
};

const EXPORT_FORMATS = EXPORT_FORMAT_IDS.map((id) => ({
  id,
  label: id.toUpperCase(),
  icon: EXPORT_FORMAT_ICONS[id],
}));

const EXPORT_FORMAT_LIST = EXPORT_FORMATS.map(({ label }) => label).join(', ');

export const ExportButton = ({ hashes, entries, disabled = false, onError }) => {
  const { t } = useLocale();
  const { uppercaseHashes, exportFormat } = useHashDisplay();
  const { setExportFormat } = useSettingsActions();
  const [exporting, setExporting] = useState(false);
  const [menuOpened, setMenuOpened] = useState(false);
  const [exportedTargetRef, triggerExported, clearExported] = useTransientValue(1500);
  const exportingRef = useRef(false);
  const mountedRef = useMountedRef();
  const isDisabled = disabled || exporting;
  const isMultiFile = Array.isArray(entries) && entries.length > 0;
  const activeTarget = isMultiFile ? entries : hashes;
  const exported = Boolean(activeTarget && exportedTargetRef === activeTarget);

  if (isDisabled && menuOpened) {
    setMenuOpened(false);
  }
  const effectiveMenuOpened = !isDisabled && menuOpened;

  const handleExport = async (targetFormat = exportFormat) => {
    if (disabled || !activeTarget?.length || exportingRef.current) return;
    const targetRef = activeTarget;
    exportingRef.current = true;
    setExporting(true);
    clearExported();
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
      if (saved) {
        triggerExported(targetRef);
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
