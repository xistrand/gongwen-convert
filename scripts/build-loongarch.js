const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) {
      const key = k.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[key] = val;
    }
  }
  return args;
}

function copyDirSync(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(s, d);
    } else if (entry.isSymbolicLink()) {
      const target = fs.readlinkSync(s);
      fs.symlinkSync(target, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function collectProductionDeps(rootDir) {
  const nodeModules = path.join(rootDir, 'node_modules');
  const visited = new Set();
  const queue = Object.keys(PKG.dependencies || {});

  while (queue.length > 0) {
    const name = queue.shift();
    if (!name || visited.has(name)) continue;
    const pkgDir = path.join(nodeModules, name);
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) continue;
    visited.add(name);
    try {
      const subPkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
      const subDeps = Object.keys(subPkg.dependencies || {});
      for (const dep of subDeps) {
        if (!visited.has(dep)) queue.push(dep);
      }
    } catch {
      // ignore malformed sub-package json
    }
  }
  return Array.from(visited);
}

function hasCommand(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const arch = args.arch === 'loongarch64' ? 'loongarch64' : 'loong64';
  const electronZip = args['electron-zip'] || process.env.LOONG_ELECTRON_ZIP;
  const outBase = path.resolve(ROOT, args.out || 'release');

  if (!electronZip || !fs.existsSync(electronZip)) {
    console.error('[ERROR] 请通过 --electron-zip <路径> 或环境变量 LOONG_ELECTRON_ZIP 提供龙芯 Electron 预编译 zip 包。');
    console.error('  - 统信 UOS 25 / 新世界（loong64, glibc >= 2.38）：https://github.com/darkyzhou/electron-loong64/releases');
    console.error('  - 统信 UOS 20 / 旧世界（loongarch64, ABI 1.0）：https://github.com/loongson/electron/releases');
    process.exit(1);
  }

  if (!fs.existsSync(path.join(ROOT, 'dist', 'main', 'index.js'))) {
    console.error('[ERROR] 未找到 dist/main/index.js，请先运行 npm run build');
    process.exit(1);
  }

  const stageDir = path.join(outBase, `linux-${arch}-unpacked`);
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });

  console.log(`[1/5] 解压龙芯 Electron (${arch}) 壳体: ${electronZip}`);
  if (process.platform === 'win32') {
    execFileSync('powershell.exe', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${electronZip.replace(/'/g, "''")}' -DestinationPath '${stageDir.replace(/'/g, "''")}' -Force`,
    ], { stdio: 'inherit' });
  } else {
    execFileSync('unzip', ['-q', '-o', electronZip, '-d', stageDir], { stdio: 'inherit' });
  }

  // 重命名主可执行文件为 gongwen-convert
  const origBin = path.join(stageDir, 'electron');
  const targetBin = path.join(stageDir, 'gongwen-convert');
  if (fs.existsSync(origBin)) {
    fs.renameSync(origBin, targetBin);
    try { fs.chmodSync(targetBin, 0o755); } catch {}
  }

  // 裁剪语言包
  const localesDir = path.join(stageDir, 'locales');
  if (fs.existsSync(localesDir)) {
    const keep = new Set(['zh-CN.pak', 'en-US.pak']);
    for (const f of fs.readdirSync(localesDir)) {
      if (!keep.has(f)) fs.unlinkSync(path.join(localesDir, f));
    }
  }

  // 清理默认示例包并注入业务源码与生产依赖（纯 JS，零原生二进制）
  console.log('[2/5] 注入「公文转换」应用代码与内置字体槽位...');
  const resourcesDir = path.join(stageDir, 'resources');
  const defaultAsar = path.join(resourcesDir, 'default_app.asar');
  if (fs.existsSync(defaultAsar)) fs.unlinkSync(defaultAsar);

  const appDir = path.join(resourcesDir, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  copyDirSync(path.join(ROOT, 'dist'), path.join(appDir, 'dist'));
  fs.mkdirSync(path.join(appDir, 'assets'), { recursive: true });
  for (const iconFile of ['icon.png', 'icon.ico']) {
    const srcIcon = path.join(ROOT, 'assets', iconFile);
    if (fs.existsSync(srcIcon)) {
      fs.copyFileSync(srcIcon, path.join(appDir, 'assets', iconFile));
    }
  }

  // 写入精简版 package.json
  const minimalPkg = {
    name: PKG.name,
    version: PKG.version,
    description: PKG.description,
    main: PKG.main,
    author: PKG.author,
  };
  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify(minimalPkg, null, 2), 'utf-8');

  // 仅拷贝生产依赖（jszip, @xmldom/xmldom 及其纯 JS 子依赖）
  const prodDeps = collectProductionDeps(ROOT);
  for (const dep of prodDeps) {
    copyDirSync(path.join(ROOT, 'node_modules', dep), path.join(appDir, 'node_modules', dep));
  }
  console.log(`  已复制纯 JS 生产依赖 (${prodDeps.length} 个): ${prodDeps.join(', ')}`);

  // 拷贝内置字体目录（如有）
  copyDirSync(path.join(ROOT, 'assets', 'fonts'), path.join(resourcesDir, 'fonts'));

  // 写入免安装启动脚本（适配未开开发者模式与非 root 绿色运行）
  const launcherPath = path.join(stageDir, '启动公文转换.sh');
  const launcherContent = [
    '#!/usr/bin/env bash',
    'set -e',
    'DIR="$(cd "$(dirname "$0")" && pwd)"',
    'export GONGWEN_PORTABLE_DIR="$DIR"',
    'exec "$DIR/gongwen-convert" --no-sandbox "$@"',
    '',
  ].join('\n');
  fs.writeFileSync(launcherPath, launcherContent, { encoding: 'utf-8', mode: 0o755 });

  // 生成绿色版 .tar.gz（Linux 下执行）
  const tarName = `gongwen-convert-${PKG.version}-linux-${arch}.tar.gz`;
  const tarPath = path.join(outBase, tarName);
  if (process.platform !== 'win32' && hasCommand('tar')) {
    console.log(`[3/5] 打包龙芯绿色免安装压缩包: ${tarName}`);
    execFileSync('tar', ['-czf', tarPath, '-C', outBase, `linux-${arch}-unpacked`], { stdio: 'inherit' });
  } else {
    console.log('[3/5] 非 Linux 环境，已保留解压目录供直接压缩:', stageDir);
  }

  // 生成标准 .deb 安装包（若系统存在 dpkg-deb）
  if (process.platform !== 'win32' && hasCommand('dpkg-deb')) {
    console.log(`[4/5] 打包龙芯统信 .deb 安装包 (Architecture: ${arch})...`);
    const debRoot = path.join(outBase, `_deb_${arch}`);
    fs.rmSync(debRoot, { recursive: true, force: true });

    const optDir = path.join(debRoot, 'opt', 'gongwen-convert');
    const appsDir = path.join(debRoot, 'usr', 'share', 'applications');
    const iconsDir = path.join(debRoot, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps');
    const debianDir = path.join(debRoot, 'DEBIAN');
    fs.mkdirSync(appsDir, { recursive: true });
    fs.mkdirSync(iconsDir, { recursive: true });
    fs.mkdirSync(debianDir, { recursive: true });

    copyDirSync(stageDir, optDir);
    fs.copyFileSync(path.join(ROOT, 'build', 'icon.png'), path.join(iconsDir, 'gongwen-convert.png'));

    const desktopEntry = [
      '[Desktop Entry]',
      'Name=公文转换',
      'Name[zh_CN]=公文转换',
      'Comment=离线公文正文一键格式转换工具',
      'Comment[zh_CN]=离线公文正文一键格式转换工具',
      'Exec=/opt/gongwen-convert/gongwen-convert --no-sandbox %U',
      'Icon=gongwen-convert',
      'Terminal=false',
      'Type=Application',
      'Categories=Office;',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(appsDir, 'gongwen-convert.desktop'), desktopEntry, 'utf-8');

    const control = [
      'Package: gongwen-convert',
      `Version: ${PKG.version}`,
      'Section: utils',
      'Priority: optional',
      `Architecture: ${arch}`,
      'Maintainer: xistrand <xistrand@users.noreply.github.com>',
      'Description: 公文转换 - 离线公文正文一键格式转换工具',
      ' 面向国产统信 UOS 与龙芯 LoongArch64 的离线公文正文排版工具，',
      ' 支持国标公文排版、自定义常用预设、双轨兜底与公文字体免密码按需安装。',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(debianDir, 'control'), control, 'utf-8');

    const debName = `gongwen-convert-${PKG.version}-linux-${arch}.deb`;
    const debPath = path.join(outBase, debName);
    try {
      execFileSync('dpkg-deb', ['--build', '--root-owner-group', debRoot, debPath], { stdio: 'inherit' });
    } catch {
      execFileSync('dpkg-deb', ['--build', debRoot, debPath], { stdio: 'inherit' });
    }
    fs.rmSync(debRoot, { recursive: true, force: true });
    console.log(`[5/5] 龙芯 (${arch}) 打包完成: ${debPath}`);
  } else {
    console.log('[4/5] 当前环境未检测到 dpkg-deb，已跳过 .deb 打包（绿色目录已就绪）。');
  }
}

main();
