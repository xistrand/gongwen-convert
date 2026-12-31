const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const cli = path.join(root, 'dist', 'engine', 'cli.js');
const sample = path.join(root, 'tests', 'fixtures', 'standard', 'doc_basic.docx');
const outDir = path.join(root, 'tmp', 'smoke');

if (!fs.existsSync(cli)) {
  console.error('[FAIL] 未找到 dist/engine/cli.js，请先执行 npm run build');
  process.exit(1);
}
if (!fs.existsSync(sample)) {
  console.error('[FAIL] 未找到测试样本文档:', sample);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const raw = execFileSync(process.execPath, [cli, '--input', sample, '--out', outDir, '--mode', 'format-only'], {
  encoding: 'utf-8',
});
const res = JSON.parse(raw);

if (!res.outputs || !res.outputs.cleanDocx || !fs.existsSync(res.outputs.cleanDocx)) {
  console.error('[FAIL] 未生成输出文件');
  process.exit(1);
}

const fontsDir = path.join(root, 'assets', 'fonts');
const ttfFiles = fs.existsSync(fontsDir)
  ? fs.readdirSync(fontsDir).filter((f) => /\.(ttf|otf|ttc)$/i.test(f))
  : [];

console.log('[PASS] 转换引擎无 Python 冒烟自检通过');
console.log('  输出文件:', res.outputs.cleanDocx);
console.log('  耗时:', res.durationMs + 'ms');
console.log('  assets/fonts/ 已放置内置字体数:', ttfFiles.length, ttfFiles.length > 0 ? ttfFiles.join(', ') : '(尚未放入3款字体)');
