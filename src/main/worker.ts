import { parentPort, workerData } from 'worker_threads';
import { convertDocument, preScanFile } from '../engine/pipeline';
import type { FormatProfile } from '../engine/spec';
import { ConvertMode } from '../engine/types';

interface WorkerRequest {
  action: 'scan' | 'convert';
  inputPath: string;
  outputDir?: string;
  mode?: ConvertMode;
  profile?: FormatProfile;
  presetName?: string;
}

async function run() {
  const req = workerData as WorkerRequest;
  try {
    if (req.action === 'scan') {
      const report = await preScanFile(req.inputPath);
      parentPort?.postMessage({ ok: true, data: report });
    } else {
      const res = await convertDocument(req.inputPath, req.outputDir || '', {
        mode: req.mode || 'format-only',
        profile: req.profile,
        presetName: req.presetName,
      });
      parentPort?.postMessage({ ok: true, data: res });
    }
  } catch (err) {
    parentPort?.postMessage({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

run();
