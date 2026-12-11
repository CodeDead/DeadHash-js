import { Channel, invoke } from '@tauri-apps/api/core';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { arch, platform } from '@tauri-apps/plugin-os';

const SUPPORTED_EXPORT_FORMATS = new Set(['csv', 'json', 'html', 'txt']);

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

export const calculateFilesHash = (filePaths, options, onProgress, calcId) => {
  const channel = new Channel();
  channel.onmessage = (progress) => {
    onProgress?.(progress);
  };
  return invoke('calculate_files_hash', { filePaths, options, calcId, onProgress: channel });
};

export const cancelFilesHash = (calcId = null) => invoke('cancel_files_hash', { calcId });

export const calculateTextHash = (text, options, calcId) =>
  invoke('calculate_text_hash', { text, options, calcId });

export const cancelTextHash = (calcId = null) => invoke('cancel_text_hash', { calcId });

export const resetHashCalculations = () => invoke('reset_hash_calculations');

export const selectFileDialog = async () => {
  const selected = await open({
    multiple: false,
    directory: false,
  });
  return typeof selected === 'string' ? selected : null;
};

export const selectMultipleFilesDialog = async () => {
  const selected = await open({
    multiple: true,
    directory: false,
  });
  if (Array.isArray(selected)) {
    return selected.filter((path) => typeof path === 'string' && path.length > 0);
  }
  return typeof selected === 'string' && selected.length > 0 ? [selected] : [];
};

export const selectFolderDialog = async () => {
  const selected = await open({
    multiple: true,
    directory: true,
  });
  if (Array.isArray(selected)) {
    return selected.filter((path) => typeof path === 'string' && path.length > 0);
  }
  return typeof selected === 'string' && selected.length > 0 ? [selected] : [];
};

export const resolveInputPaths = (paths, recursive = true, expandDirectories = true) =>
  invoke('resolve_dropped_paths', { paths, recursive, expandDirectories });

export const exportHashes = async (format, hashes) => {
  if (!SUPPORTED_EXPORT_FORMATS.has(format)) {
    throw new Error(`Unsupported export format: ${format}`);
  }

  const dateStamp = getLocalDateStamp();
  const defaultFileName = `DeadHash-Export-${dateStamp}.${format}`;
  return invoke('export_hashes', { format, defaultFileName, hashes });
};

export const exportMultiFileHashes = async (format, entries) => {
  if (!SUPPORTED_EXPORT_FORMATS.has(format)) {
    throw new Error(`Unsupported export format: ${format}`);
  }

  const dateStamp = getLocalDateStamp();
  const defaultFileName = `DeadHash-Export-${dateStamp}.${format}`;
  return invoke('export_multi_file_hashes', { format, defaultFileName, entries });
};

export const openExternalUrl = (url) => openUrl(url);

export const openHelpDocumentation = () => invoke('open_help_documentation');

export const isFlatpak = () =>
  invoke('is_flatpak')
    .then((result) => Boolean(result))
    .catch(() => false);

export const getAppVersion = () => getVersion();

export const getPlatformName = () => platform();

export const getPlatformArch = () => arch();

export const subscribeDragDrop = (callback) => getCurrentWindow().onDragDropEvent(callback);
