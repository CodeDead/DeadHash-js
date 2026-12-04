import { Channel, invoke } from '@tauri-apps/api/core';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { platform } from '@tauri-apps/plugin-os';

const EXPORT_FILTERS = {
  csv: { name: 'CSV', extensions: ['csv'] },
  json: { name: 'JSON', extensions: ['json'] },
  html: { name: 'HTML', extensions: ['html'] },
  txt: { name: 'Text', extensions: ['txt'] },
};

export const calculateFileHash = (filePath, options, onProgress) => {
  const channel = new Channel();
  channel.onmessage = (progress) => {
    onProgress?.(progress);
  };
  return invoke('calculate_file_hash', { filePath, options, onProgress: channel });
};

export const cancelFileHash = () => invoke('cancel_file_hash');

export const calculateTextHash = (text, options) =>
  invoke('calculate_text_hash', { text, options });

export const selectFileDialog = async () => {
  const selected = await open({
    multiple: false,
    directory: false,
  });
  return typeof selected === 'string' ? selected : null;
};

export const exportHashes = async (format, hashes) => {
  const filter = EXPORT_FILTERS[format];
  if (!filter) {
    throw new Error(`Unsupported export format: ${format}`);
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filePath = await save({
    defaultPath: `DeadHash-Export-${dateStamp}.${format}`,
    filters: [filter],
  });

  if (!filePath) return false;

  await invoke('export_hashes', { filePath, format, hashes });
  return true;
};

export const openExternalUrl = (url) => openUrl(url);

export const openHelpDocumentation = () => invoke('open_help_documentation');

export const getAppVersion = () => getVersion();

export const getPlatformName = () => {
  const current = platform();
  if (current === 'windows') return 'win32';
  if (current === 'macos') return 'darwin';
  return current;
};

export const subscribeDragDrop = (callback) => getCurrentWindow().onDragDropEvent(callback);
