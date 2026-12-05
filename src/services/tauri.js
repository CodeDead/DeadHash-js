import { Channel, invoke } from '@tauri-apps/api/core';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { arch, platform } from '@tauri-apps/plugin-os';

const EXPORT_FILTERS = {
  csv: { name: 'CSV', extensions: ['csv'] },
  json: { name: 'JSON', extensions: ['json'] },
  html: { name: 'HTML', extensions: ['html'] },
  txt: { name: 'Text', extensions: ['txt'] },
};

const getLocalDateStamp = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const calculateFileHash = (filePath, options, onProgress, calcId) => {
  const channel = new Channel();
  channel.onmessage = (progress) => {
    onProgress?.(progress);
  };
  return invoke('calculate_file_hash', { filePath, options, calcId, onProgress: channel });
};

export const cancelFileHash = (calcId = null) => invoke('cancel_file_hash', { calcId });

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

  const dateStamp = getLocalDateStamp();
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

export const getPlatformName = () => platform();

export const getPlatformArch = () => arch();

export const subscribeDragDrop = (callback) => getCurrentWindow().onDragDropEvent(callback);
