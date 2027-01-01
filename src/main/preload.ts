import { contextBridge, ipcRenderer } from 'electron';
import type { FormatProfile } from '../engine/spec';

const electronMod = require('electron') as {
  webUtils?: { getPathForFile?: (file: File) => string };
};

contextBridge.exposeInMainWorld('gongwenApi', {
  platform: process.platform,
  getPathForFile: (file: File) => {
    try {
      if (electronMod.webUtils && typeof electronMod.webUtils.getPathForFile === 'function') {
        return electronMod.webUtils.getPathForFile(file) || '';
      }
    } catch {
      // fallback for Electron 22
    }
    return (file as File & { path?: string }).path || '';
  },
  pickFiles: () => ipcRenderer.invoke('dialog:open-files'),
  preScan: (filePath: string) => ipcRenderer.invoke('doc:prescan', filePath),
  convert: (filePath: string, mode: 'format-only' | 'autocorrect', presetId?: string) =>
    ipcRenderer.invoke('doc:convert', { filePath, mode, presetId }),
  openFolder: (filePath: string) => ipcRenderer.invoke('shell:show-item', filePath),
  openExternalUrl: (url: string) => ipcRenderer.invoke('shell:open-external', url),
  listPresets: () => ipcRenderer.invoke('preset:list'),
  savePreset: (payload: {
    id?: string;
    name: string;
    profile: Partial<FormatProfile>;
    setAsDefault?: boolean;
  }) => ipcRenderer.invoke('preset:save', payload),
  deletePreset: (id: string) => ipcRenderer.invoke('preset:delete', id),
  setDefaultPreset: (id: string) => ipcRenderer.invoke('preset:set-default', id),
  checkFonts: (fontNames: string[]) => ipcRenderer.invoke('font:check', fontNames),
  loadFontsTemporary: (filePaths: string[]) => ipcRenderer.invoke('font:load-temp', filePaths),
  installFontsSystem: (filePaths: string[]) => ipcRenderer.invoke('font:install-system', filePaths),
  openExternalFontsDir: () => ipcRenderer.invoke('font:open-external-dir'),
});
