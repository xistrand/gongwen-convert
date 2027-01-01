import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { Worker } from 'worker_threads';
import type { FormatProfile } from '../engine/spec';
import {
  checkFontsAvailability,
  installFontsSystem,
  loadFontsTemporary,
  openExternalFontsFolder,
} from './font-manager';
import {
  deleteCustomPreset,
  getActivePreset,
  loadPresetStore,
  saveCustomPreset,
  setDefaultPreset,
} from './preset-store';

// 兼容性加固：规避老旧 Win7 显卡驱动导致的 GPU 黑屏/崩溃
app.disableHardwareAcceleration();

function resolveAppIconPath(): string | undefined {
  const candidates =
    process.platform === 'linux'
      ? [
          path.join(app.getAppPath(), 'assets', 'icon.png'),
          path.join(__dirname, '../../assets/icon.png'),
          path.join(__dirname, '../../build/icon.png'),
        ]
      : [
          path.join(app.getAppPath(), 'assets', 'icon.ico'),
          path.join(app.getAppPath(), 'assets', 'icon.png'),
          path.join(__dirname, '../../assets/icon.ico'),
          path.join(__dirname, '../../build/icon.ico'),
        ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function runInWorker<T>(workerData: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, 'worker.js'), { workerData });
    worker.on('message', (msg: { ok: boolean; data?: T; error?: string }) => {
      if (msg.ok) resolve(msg.data as T);
      else reject(new Error(msg.error || 'Worker execution failed'));
    });
    worker.on('error', reject);
    worker.on('exit', (code) => {
      if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
    });
  });
}

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  const iconPath = resolveAppIconPath();
  mainWindow = new BrowserWindow({
    width: 780,
    height: 620,
    minWidth: 640,
    minHeight: 520,
    title: '公文转换',
    icon: iconPath,
    backgroundColor: '#F8FAFC',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

ipcMain.handle('dialog:open-files', async () => {
  const opts: Electron.OpenDialogOptions = {
    title: '选择待转换的文档',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '文档文件 (*.docx, *.doc, *.wps)', extensions: ['docx', 'doc', 'wps'] },
    ],
  };
  const res = mainWindow
    ? await dialog.showOpenDialog(mainWindow, opts)
    : await dialog.showOpenDialog(opts);
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('doc:prescan', async (_e, filePath: string) => {
  return runInWorker({ action: 'scan', inputPath: filePath });
});

ipcMain.handle(
  'doc:convert',
  async (_e, payload: { filePath: string; mode: 'format-only' | 'autocorrect'; presetId?: string }) => {
    const outDir = path.dirname(payload.filePath);
    const activePreset = getActivePreset(payload.presetId);
    return runInWorker({
      action: 'convert',
      inputPath: payload.filePath,
      outputDir: outDir,
      mode: payload.mode,
      profile: activePreset.profile,
      presetName: activePreset.name,
    });
  }
);

ipcMain.handle('shell:show-item', async (_e, filePath: string) => {
  shell.showItemInFolder(filePath);
});

ipcMain.handle('shell:open-external', async (_e, url: string) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
  }
});

ipcMain.handle('preset:list', async () => loadPresetStore());

ipcMain.handle(
  'preset:save',
  async (
    _e,
    payload: { id?: string; name: string; profile: Partial<FormatProfile>; setAsDefault?: boolean }
  ) => saveCustomPreset(payload)
);

ipcMain.handle('preset:delete', async (_e, id: string) => deleteCustomPreset(id));

ipcMain.handle('preset:set-default', async (_e, id: string) => setDefaultPreset(id));

ipcMain.handle('font:check', async (_e, fontNames: string[]) => checkFontsAvailability(fontNames));

ipcMain.handle('font:load-temp', async (_e, filePaths: string[]) => loadFontsTemporary(filePaths));

ipcMain.handle('font:install-system', async (_e, filePaths: string[]) => installFontsSystem(filePaths));

ipcMain.handle('font:open-external-dir', async () => openExternalFontsFolder());

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
