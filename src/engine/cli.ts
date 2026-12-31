import fs from 'fs';
import path from 'path';
import { convertDocument, preScanFile } from './pipeline';
import type { FormatProfile } from './spec';
import { ConvertMode } from './types';

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const input = args.input;
  if (!input) {
    console.error(
      'Usage: node dist/engine/cli.js --input <file.docx> [--out <dir>] [--mode format-only|autocorrect] [--preset-json <file.json>] [--scan-only]'
    );
    process.exit(2);
  }

  if (args['scan-only'] === 'true') {
    const report = await preScanFile(input);
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  let profile: FormatProfile | undefined;
  if (args['preset-json']) {
    const raw = fs.readFileSync(args['preset-json'], 'utf-8');
    profile = JSON.parse(raw) as FormatProfile;
  }

  const outDir = args.out || path.dirname(path.resolve(input));
  const mode = (args.mode === 'autocorrect' ? 'autocorrect' : 'format-only') as ConvertMode;
  const result = await convertDocument(input, outDir, { mode, profile });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
