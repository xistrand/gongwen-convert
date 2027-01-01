import { app, shell } from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { FontCheckItem, FontCheckResult, FontLoadResult } from '../engine/types';

const FONT_ALIAS_MAP: Record<string, { familyAliases: string[]; fileStems: string[] }> = {
  方正小标宋简体: {
    familyAliases: ['方正小标宋简体', 'FZXiaoBiaoSong-B05S', 'FZXBSJW'],
    fileStems: ['方正小标宋简体', 'fzxbsjw', 'fzxiaobiaosong', '方正小标宋'],
  },
  仿宋_GB2312: {
    familyAliases: ['仿宋_GB2312', 'FangSong_GB2312'],
    fileStems: ['仿宋_gb2312', 'fangsong_gb2312', 'simfang_gb2312'],
  },
  楷体_GB2312: {
    familyAliases: ['楷体_GB2312', 'KaiTi_GB2312'],
    fileStems: ['楷体_gb2312', 'kaiti_gb2312', 'simkai_gb2312'],
  },
  黑体: {
    familyAliases: ['黑体', 'SimHei'],
    fileStems: ['黑体', 'simhei'],
  },
  宋体: {
    familyAliases: ['宋体', 'SimSun', 'NSimSun', '新宋体'],
    fileStems: ['宋体', 'simsun'],
  },
  仿宋: {
    familyAliases: ['仿宋', 'FangSong'],
    fileStems: ['仿宋', 'simfang', 'fangsong'],
  },
  楷体: {
    familyAliases: ['楷体', 'KaiTi'],
    fileStems: ['楷体', 'simkai', 'kaiti'],
  },
  方正仿宋_GBK: {
    familyAliases: ['方正仿宋_GBK', 'FZFangSong-Z02', 'FZFSK'],
    fileStems: ['方正仿宋_gbk', 'fzfsk', 'fzfangsong'],
  },
  方正楷体_GBK: {
    familyAliases: ['方正楷体_GBK', 'FZKai-Z03', 'FZKTK'],
    fileStems: ['方正楷体_gbk', 'fzktk', 'fzkai'],
  },
  方正黑体_GBK: {
    familyAliases: ['方正黑体_GBK', 'FZHei-B01', 'FZHTK'],
    fileStems: ['方正黑体_gbk', 'fzhtk', 'fzhei'],
  },
  华文中宋: {
    familyAliases: ['华文中宋', 'STZhongsong'],
    fileStems: ['华文中宋', 'stzhongs', 'stzhongsong'],
  },
  微软雅黑: {
    familyAliases: ['微软雅黑', 'Microsoft YaHei'],
    fileStems: ['微软雅黑', 'msyh'],
  },
  'Times New Roman': {
    familyAliases: ['Times New Roman'],
    fileStems: ['times', 'times new roman'],
  },
};

const FONT_DOWNLOAD_CATALOG: Record<string, { url: string; label: string }> = {
  方正小标宋简体: {
    url: 'https://www.foundertype.com/index/fontinfo/index/id/164',
    label: '方正字库官网 · 方正小标宋简体',
  },
  仿宋_GB2312: {
    url: 'https://www.fonts.net.cn/font-36143118831.html',
    label: '字体天下 · 仿宋_GB2312 下载页',
  },
  楷体_GB2312: {
    url: 'https://www.fonts.net.cn/font-36143118842.html',
    label: '字体天下 · 楷体_GB2312 下载页',
  },
  方正仿宋_GBK: {
    url: 'https://www.foundertype.com/index/fontinfo/index/id/128',
    label: '方正字库官网 · 方正仿宋_GBK',
  },
  方正楷体_GBK: {
    url: 'https://www.foundertype.com/index/fontinfo/index/id/137',
    label: '方正字库官网 · 方正楷体_GBK',
  },
  方正黑体_GBK: {
    url: 'https://www.foundertype.com/index/fontinfo/index/id/131',
    label: '方正字库官网 · 方正黑体_GBK',
  },
  华文中宋: {
    url: 'https://www.fonts.net.cn/fonts-zh/tag-%E5%8D%8E%E6%96%87%E4%B8%AD%E5%AE%8B-1.html',
    label: '字体天下 · 华文中宋下载页',
  },
  思源宋体: {
    url: 'https://github.com/adobe-fonts/source-han-serif/releases',
    label: 'GitHub 官方 · 思源宋体开源下载',
  },
  思源黑体: {
    url: 'https://github.com/adobe-fonts/source-han-sans/releases',
    label: 'GitHub 官方 · 思源黑体开源下载',
  },
};

function getDownloadInfo(fontName: string): { url: string; label: string } {
  const hit = FONT_DOWNLOAD_CATALOG[fontName];
  if (hit) return hit;
  return {
    url: `https://www.fonts.net.cn/fonts-zh/tag-${encodeURIComponent(fontName)}-1.html`,
    label: `直接检索下载「${fontName}」`,
  };
}

export function getBundledFontsDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'fonts');
  }
  return path.join(app.getAppPath(), 'assets', 'fonts');
}

export function getExternalFontsDir(): string {
  if (process.env.GONGWEN_PORTABLE_DIR) {
    return path.join(process.env.GONGWEN_PORTABLE_DIR, 'fonts');
  }
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'fonts');
  }
  if (process.env.APPIMAGE) {
    return path.join(path.dirname(process.env.APPIMAGE), 'fonts');
  }
  if (app.isPackaged) {
    if (process.platform === 'linux' && app.getPath('exe').startsWith('/opt/')) {
      return path.join(os.homedir(), '.local', 'share', 'fonts', 'gongwen-convert');
    }
    return path.join(path.dirname(app.getPath('exe')), 'fonts');
  }
  return path.join(app.getAppPath(), 'fonts');
}

function listFontFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  const walk = (cur: string, depth: number) => {
    if (depth > 3) return;
    try {
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (/\.(ttf|otf|ttc)$/i.test(entry.name)) {
          results.push(full);
        }
      }
    } catch {
      // ignore unreadable dirs
    }
  };
  walk(dirPath, 0);
  return results;
}

function matchFontFile(fontName: string, files: string[]): string | undefined {
  const lowerTarget = fontName.toLowerCase();
  const alias = FONT_ALIAS_MAP[fontName];
  const stems = alias ? alias.fileStems.map((s) => s.toLowerCase()) : [lowerTarget];

  for (const fp of files) {
    const stem = path.basename(fp, path.extname(fp)).toLowerCase();
    if (stem === lowerTarget || stems.includes(stem)) {
      return fp;
    }
  }
  for (const fp of files) {
    const stem = path.basename(fp, path.extname(fp)).toLowerCase();
    if (fontName === '仿宋' && stem.includes('gb2312')) continue;
    if (fontName === '楷体' && stem.includes('gb2312')) continue;
    if (stems.some((s) => s.length >= 2 && stem.includes(s))) {
      return fp;
    }
  }
  return undefined;
}

function execCommand(cmd: string, args: string[], timeoutMs = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: 'utf-8', timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error((stderr || err.message || `${cmd} 执行失败`).trim()));
        return;
      }
      resolve(stdout || '');
    });
  });
}

function runPowerShellScript(scriptContent: string, timeoutMs = 20000): Promise<string> {
  return new Promise((resolve, reject) => {
    const tmpFile = path.join(
      os.tmpdir(),
      `gw_ps_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.ps1`
    );
    fs.writeFileSync(tmpFile, '\uFEFF' + scriptContent, 'utf-8');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpFile],
      { encoding: 'utf-8', windowsHide: true, timeout: timeoutMs },
      (err, stdout, stderr) => {
        try {
          if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
        } catch {
          // ignore cleanup
        }
        if (err) {
          reject(new Error((stderr || err.message || 'PowerShell 执行失败').trim()));
          return;
        }
        resolve(stdout || '');
      }
    );
  });
}

async function getInstalledFontFamilies(): Promise<Set<string>> {
  const result = new Set<string>();

  if (process.platform === 'linux') {
    try {
      const out = await execCommand('fc-list', [':', 'family'], 10000);
      for (const line of out.split(/\r?\n/)) {
        for (const part of line.split(',')) {
          const trimmed = part.trim();
          if (trimmed) result.add(trimmed.toLowerCase());
        }
      }
    } catch {
      const linuxDirs = [
        '/usr/share/fonts',
        '/usr/local/share/fonts',
        path.join(os.homedir(), '.local', 'share', 'fonts'),
        path.join(os.homedir(), '.fonts'),
      ];
      for (const d of linuxDirs) {
        for (const fp of listFontFiles(d)) {
          result.add(path.basename(fp, path.extname(fp)).toLowerCase());
        }
      }
    }
    return result;
  }

  if (process.platform !== 'win32') {
    return result;
  }

  const ps = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Drawing',
    '$col = New-Object System.Drawing.Text.InstalledFontCollection',
    'foreach ($f in $col.Families) {',
    '  Write-Output $f.Name',
    '  try { Write-Output ($f.GetName(2052)) } catch {}',
    '  try { Write-Output ($f.GetName(1033)) } catch {}',
    '}',
  ].join('\r\n');

  try {
    const out = await runPowerShellScript(ps, 12000);
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) result.add(trimmed.toLowerCase());
    }
  } catch {
    const winFonts = listFontFiles('C:\\Windows\\Fonts');
    for (const fp of winFonts) {
      result.add(path.basename(fp, path.extname(fp)).toLowerCase());
    }
  }
  return result;
}

function isFontInstalled(fontName: string, installedSet: Set<string>): boolean {
  const lower = fontName.toLowerCase();
  if (installedSet.has(lower)) return true;
  const alias = FONT_ALIAS_MAP[fontName];
  if (alias) {
    for (const a of alias.familyAliases) {
      if (installedSet.has(a.toLowerCase())) return true;
    }
  }
  return false;
}

export async function checkFontsAvailability(fontNames: string[]): Promise<FontCheckResult> {
  const uniqueNames = Array.from(new Set(fontNames.map((f) => f.trim()).filter(Boolean)));
  const bundledDir = getBundledFontsDir();
  const externalDir = getExternalFontsDir();
  const bundledFiles = listFontFiles(bundledDir);
  const externalFiles = listFontFiles(externalDir);
  const installedSet = await getInstalledFontFamilies();

  const items: FontCheckItem[] = uniqueNames.map((fontName) => {
    if (isFontInstalled(fontName, installedSet)) {
      return { fontName, installed: true, source: 'system' };
    }
    const bundledHit = matchFontFile(fontName, bundledFiles);
    if (bundledHit) {
      return {
        fontName,
        installed: false,
        source: 'bundled',
        localFilePath: bundledHit,
      };
    }
    const extHit = matchFontFile(fontName, externalFiles);
    if (extHit) {
      return {
        fontName,
        installed: false,
        source: 'external',
        localFilePath: extHit,
      };
    }
    const dl = getDownloadInfo(fontName);
    return {
      fontName,
      installed: false,
      source: 'missing',
      downloadUrl: dl.url,
      downloadLabel: dl.label,
    };
  });

  return {
    items,
    bundledDir,
    externalDir,
    checkedAt: new Date().toISOString(),
  };
}

function escapePsSingleQuote(str: string): string {
  return str.replace(/'/g, "''");
}

function escapeShSingleQuote(str: string): string {
  return str.replace(/'/g, "'\\''");
}

export async function loadFontsTemporary(filePaths: string[]): Promise<FontLoadResult> {
  const validFiles = Array.from(new Set(filePaths)).filter((fp) => fp && fs.existsSync(fp));
  if (validFiles.length === 0) {
    return {
      ok: false,
      mode: 'temporary',
      loadedFiles: [],
      message: '未找到可供加载的本地字体文件，请确认字体已内置或放入外置 fonts 文件夹。',
    };
  }

  // Linux / 统信 UOS：直接写入当前用户 ~/.local/share/fonts 并刷新 fc-cache（全程免管理员密码且重启永久保留）
  if (process.platform === 'linux') {
    const userFontsDir = path.join(os.homedir(), '.local', 'share', 'fonts', 'gongwen-convert');
    fs.mkdirSync(userFontsDir, { recursive: true });
    const installedNames: string[] = [];
    for (const src of validFiles) {
      const dest = path.join(userFontsDir, path.basename(src));
      fs.copyFileSync(src, dest);
      installedNames.push(path.basename(src));
    }
    try {
      await execCommand('fc-cache', ['-f', path.join(os.homedir(), '.local', 'share', 'fonts')], 20000);
    } catch {
      // 部分极简环境无 fc-cache 时忽略，重启 WPS 后字体目录仍可被读取
    }
    return {
      ok: true,
      mode: 'temporary',
      loadedFiles: installedNames,
      message: `已免密码安装 ${installedNames.length} 款字体到当前用户字体目录（~/.local/share/fonts/gongwen-convert），关闭并重开 WPS 即可永久生效。`,
    };
  }

  if (process.platform !== 'win32') {
    return { ok: false, mode: 'temporary', loadedFiles: [], message: '当前操作系统暂不支持自动加载字体。' };
  }

  const cacheDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'GongwenConvert', 'font-cache');
  fs.mkdirSync(cacheDir, { recursive: true });

  const cachedPaths: string[] = [];
  for (const src of validFiles) {
    const dest = path.join(cacheDir, path.basename(src));
    try {
      fs.copyFileSync(src, dest);
      cachedPaths.push(dest);
    } catch {
      cachedPaths.push(fs.existsSync(dest) ? dest : src);
    }
  }

  const pathLiterals = cachedPaths.map((p) => `'${escapePsSingleQuote(p)}'`).join(', ');
  const ps = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$sig = @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public class GwFontLoader {',
    '  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]',
    '  public static extern int AddFontResourceW(string lpFileName);',
    '  [DllImport("user32.dll", CharSet = CharSet.Auto)]',
    '  public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);',
    '}',
    '"@',
    'Add-Type -TypeDefinition $sig -ErrorAction SilentlyContinue',
    `$files = @(${pathLiterals})`,
    '$count = 0',
    'foreach ($f in $files) {',
    '  $r = [GwFontLoader]::AddFontResourceW($f)',
    '  if ($r -gt 0) { $count++ }',
    '}',
    '$res = [UIntPtr]::Zero',
    '[void][GwFontLoader]::SendMessageTimeout([IntPtr]0xFFFF, 0x001D, [UIntPtr]::Zero, [IntPtr]::Zero, 2, 2000, [ref]$res)',
    'Write-Output "LOADED:$count"',
  ].join('\r\n');

  await runPowerShellScript(ps, 15000);
  return {
    ok: true,
    mode: 'temporary',
    loadedFiles: cachedPaths.map((p) => path.basename(p)),
    message: `已免管理员临时加载 ${cachedPaths.length} 款字体（本次开机有效；如 WPS 已打开，关闭后重开文档即可生效）。`,
  };
}

export async function installFontsSystem(filePaths: string[]): Promise<FontLoadResult> {
  const validFiles = Array.from(new Set(filePaths)).filter((fp) => fp && fs.existsSync(fp));
  if (validFiles.length === 0) {
    return {
      ok: false,
      mode: 'system',
      loadedFiles: [],
      message: '未找到可供安装的本地字体文件。',
    };
  }

  // Linux / 统信 UOS：通过 pkexec 弹窗授权安装至全局 /usr/local/share/fonts/gongwen-convert
  if (process.platform === 'linux') {
    const destDir = '/usr/local/share/fonts/gongwen-convert';
    const copyCmds = validFiles
      .map((src) => `cp -f '${escapeShSingleQuote(src)}' '${destDir}/${escapeShSingleQuote(path.basename(src))}'`)
      .join(' && ');
    const shCmd = `mkdir -p '${destDir}' && ${copyCmds} && chmod -R a+rX '${destDir}' && fc-cache -f`;
    try {
      await execCommand('pkexec', ['sh', '-c', shCmd], 60000);
      return {
        ok: true,
        mode: 'system',
        loadedFiles: validFiles.map((p) => path.basename(p)),
        message: `已全局安装 ${validFiles.length} 款字体到 ${destDir}（所有账户可用；重开 WPS 即可生效）。`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        mode: 'system',
        loadedFiles: [],
        message: `全局安装未完成（可能取消了授权或受系统策略限制，建议改用左侧免密码安装）：${msg}`,
      };
    }
  }

  if (process.platform !== 'win32') {
    return { ok: false, mode: 'system', loadedFiles: [], message: '当前操作系统暂不支持系统级字体安装。' };
  }

  const innerScriptPath = path.join(os.tmpdir(), `gw_install_fonts_${Date.now()}.ps1`);
  const pathLiterals = validFiles.map((p) => `'${escapePsSingleQuote(p)}'`).join(', ');
  const innerPs = [
    '$ErrorActionPreference = "Stop"',
    '$sig = @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public class GwSysFont {',
    '  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]',
    '  public static extern int AddFontResourceW(string lpFileName);',
    '  [DllImport("user32.dll", CharSet = CharSet.Auto)]',
    '  public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);',
    '}',
    '"@',
    'Add-Type -TypeDefinition $sig -ErrorAction SilentlyContinue',
    '$fontsDir = Join-Path $env:WINDIR "Fonts"',
    '$regPath = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts"',
    `$files = @(${pathLiterals})`,
    'foreach ($src in $files) {',
    '  $name = [System.IO.Path]::GetFileName($src)',
    '  $stem = [System.IO.Path]::GetFileNameWithoutExtension($src)',
    '  $ext = [System.IO.Path]::GetExtension($src).ToLower()',
    '  $dest = Join-Path $fontsDir $name',
    '  if (-not (Test-Path $dest)) { Copy-Item -LiteralPath $src -Destination $dest -Force }',
    '  $suffix = if ($ext -eq ".otf") { " (OpenType)" } else { " (TrueType)" }',
    '  New-ItemProperty -Path $regPath -Name ($stem + $suffix) -PropertyType String -Value $name -Force | Out-Null',
    '  [void][GwSysFont]::AddFontResourceW($dest)',
    '}',
    '$res = [UIntPtr]::Zero',
    '[void][GwSysFont]::SendMessageTimeout([IntPtr]0xFFFF, 0x001D, [UIntPtr]::Zero, [IntPtr]::Zero, 2, 2000, [ref]$res)',
  ].join('\r\n');

  fs.writeFileSync(innerScriptPath, '\uFEFF' + innerPs, 'utf-8');

  const launcherPs = [
    `$p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','${escapePsSingleQuote(innerScriptPath)}'`,
    'if ($p.ExitCode -ne 0) { exit $p.ExitCode }',
  ].join('\r\n');

  try {
    await runPowerShellScript(launcherPs, 60000);
    return {
      ok: true,
      mode: 'system',
      loadedFiles: validFiles.map((p) => path.basename(p)),
      message: `已永久安装 ${validFiles.length} 款字体到系统目录（如 WPS 已打开，关闭后重开文档即可生效）。`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      mode: 'system',
      loadedFiles: [],
      message: `系统安装未完成（可能取消了管理员授权）：${msg}`,
    };
  } finally {
    try {
      if (fs.existsSync(innerScriptPath)) fs.unlinkSync(innerScriptPath);
    } catch {
      // ignore cleanup
    }
  }
}

export async function openExternalFontsFolder(): Promise<string> {
  const dir = getExternalFontsDir();
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
  return dir;
}
