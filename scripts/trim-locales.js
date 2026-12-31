const fs = require('fs');
const path = require('path');

// 裁剪非中文/英文语言包，帮助控制离线包体积满足 G5 (<= 150MB)
exports.default = async function afterPack(context) {
  const localesDir = path.join(context.appOutDir, 'locales');
  if (!fs.existsSync(localesDir)) return;
  const keep = new Set(['zh-CN.pak', 'en-US.pak']);
  for (const file of fs.readdirSync(localesDir)) {
    if (!keep.has(file)) {
      fs.unlinkSync(path.join(localesDir, file));
    }
  }
};
