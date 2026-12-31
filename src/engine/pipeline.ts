import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { parseDocxToAst } from './ast-parser';
import { applyAuditedAutocorrect } from './autocorrect';
import { buildChangeLogDocx, buildDualTrackDiffDocx } from './report-builder';
import { scanDocx } from './scanner';
import { buildCleanDocx } from './track-clean';
import { buildInPlaceDocx } from './track-inplace';
import { ChangeRecord, ConvertOptions, ConvertResult, DiffItem, ScanReport } from './types';

export async function preScanFile(inputPath: string): Promise<ScanReport> {
  const sourceBuffer = fs.readFileSync(inputPath);
  const zip = await JSZip.loadAsync(sourceBuffer);
  const parsed = await parseDocxToAst(zip);
  return scanDocx(zip, parsed);
}

export async function convertDocument(
  inputPath: string,
  outputDir: string,
  options: ConvertOptions
): Promise<ConvertResult> {
  const t0 = Date.now();
  const absInput = path.resolve(inputPath);
  const absOutDir = path.resolve(outputDir);
  fs.mkdirSync(absOutDir, { recursive: true });

  const baseName = path.basename(absInput, path.extname(absInput));
  const sourceBuffer = fs.readFileSync(absInput);
  const zip = await JSZip.loadAsync(sourceBuffer);

  const parsed = await parseDocxToAst(zip);
  const scan = await scanDocx(zip, parsed);

  let changes: ChangeRecord[] = [];
  if (options.mode === 'autocorrect') {
    changes = applyAuditedAutocorrect(parsed.blocks);
  }

  const enableDualTrack = options.enableDualTrack !== false;
  const isDualTrack = enableDualTrack && scan.hasDirtyElements;

  const cleanBuf = await buildCleanDocx(parsed, options.profile);
  const cleanName = isDualTrack ? `${baseName}_公文洁净版.docx` : `${baseName}_公文版.docx`;
  const cleanPath = path.join(absOutDir, cleanName);
  if (path.resolve(cleanPath) === absInput) {
    throw new Error('安全护栏触发：拒绝覆盖源文档！');
  }
  fs.writeFileSync(cleanPath, cleanBuf);

  const outputs: ConvertResult['outputs'] = { cleanDocx: cleanPath };
  let diffs: DiffItem[] = [];

  if (isDualTrack) {
    const inPlaceRes = await buildInPlaceDocx(sourceBuffer, scan, options.profile);
    const inPlacePath = path.join(absOutDir, `${baseName}_原位保留版.docx`);
    fs.writeFileSync(inPlacePath, inPlaceRes.buffer);
    outputs.inPlaceDocx = inPlacePath;
    diffs = inPlaceRes.diffs;

    const diffBuf = await buildDualTrackDiffDocx(path.basename(absInput), diffs);
    const diffPath = path.join(absOutDir, `${baseName}_版本差异说明.docx`);
    fs.writeFileSync(diffPath, diffBuf);
    outputs.diffReportDocx = diffPath;
  }

  if (options.mode === 'autocorrect') {
    const changeLogBuf = await buildChangeLogDocx(path.basename(absInput), changes);
    const changeLogPath = path.join(absOutDir, `${baseName}_改动清单.docx`);
    fs.writeFileSync(changeLogPath, changeLogBuf);
    outputs.changeLogDocx = changeLogPath;
  }

  return {
    inputPath: absInput,
    mode: options.mode,
    presetName: options.presetName,
    isDualTrack,
    scan,
    outputs,
    changes,
    diffs,
    durationMs: Date.now() - t0,
  };
}
