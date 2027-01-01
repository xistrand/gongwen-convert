const fs = require('fs');
const path = require('path');

// 1. 裁剪非中文/英文语言包，控制离线包体积
// 2. Linux/统信 UOS 打包时自动写入免安装启动脚本（附带 --no-sandbox，适配未开开发者模式的绿色版运行）
exports.default = async function afterPack(context) {
  const localesDir = path.join(context.appOutDir, 'locales');
  if (fs.existsSync(localesDir)) {
    const keep = new Set(['zh-CN.pak', 'en-US.pak']);
    for (const file of fs.readdirSync(localesDir)) {
      if (!keep.has(file)) {
        fs.unlinkSync(path.join(localesDir, file));
      }
    }
  }

  if (context.electronPlatformName === 'linux') {
    const launcherPath = path.join(context.appOutDir, '启动公文转换.sh');
    const launcher = [
      '#!/usr/bin/env bash',
      'set -e',
      'DIR="$(cd "$(dirname "$0")" && pwd)"',
      'export GONGWEN_PORTABLE_DIR="$DIR"',
      'exec "$DIR/gongwen-convert" --no-sandbox "$@"',
      '',
    ].join('\n');
    fs.writeFileSync(launcherPath, launcher, { encoding: 'utf-8', mode: 0o755 });
  }
};
