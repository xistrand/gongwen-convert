import type { FormatProfile } from './spec';

export type ConvertMode = 'format-only' | 'autocorrect';

export type ParagraphRole =
  | 'title'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'heading4'
  | 'body'
  | 'attachment_note'
  | 'signature'
  | 'date'
  | 'postscript'
  | 'attachment_tag'
  | 'attachment_title'
  | 'blank';

export interface DirtySignal {
  code:
    | 'COMMENTS'
    | 'FOOTNOTES'
    | 'ENDNOTES'
    | 'FLOATING_TEXTBOX'
    | 'FLOATING_DRAWING'
    | 'COMPLEX_TABLE'
    | 'SHADING_OR_HIGHLIGHT'
    | 'MULTI_SECTION';
  label: string;
  count: number;
  detail: string;
}

export interface TextFlawSignal {
  paragraphIndex: number;
  rule: 'DATE_LEADING_ZERO' | 'HEADING_PUNCTUATION' | 'EXTRA_SPACES' | 'LONG_TITLE_WRAP';
  description: string;
  before: string;
  suggested: string;
}

export interface ScanReport {
  hasDirtyElements: boolean;
  dirtySignals: DirtySignal[];
  hasTextFlaws: boolean;
  textFlaws: TextFlawSignal[];
  paragraphCount: number;
  tableCount: number;
  imageCount: number;
}

export interface ChangeRecord {
  paragraphIndex: number;
  rule: string;
  before: string;
  after: string;
}

export interface DiffItem {
  category: string;
  cleanTrackBehavior: string;
  inPlaceTrackBehavior: string;
  advice: string;
}

export interface ParagraphBlock {
  kind: 'paragraph';
  index: number;
  role: ParagraphRole;
  text: string;
  lines?: string[];
  inlineImages?: Array<{
    relId: string;
    mediaPath: string;
    cx: number;
    cy: number;
  }>;
}

export interface TableBlock {
  kind: 'table';
  index: number;
  rows: string[][];
}

export type DocBlock = ParagraphBlock | TableBlock;

export interface ParsedDocument {
  blocks: DocBlock[];
  mediaFiles: Map<string, Buffer>;
}

export interface FormatPreset {
  id: string;
  name: string;
  readonly?: boolean;
  updatedAt: string;
  profile: FormatProfile;
}

export interface PresetStoreData {
  defaultPresetId: string;
  presets: FormatPreset[];
}

export interface FontCheckItem {
  fontName: string;
  installed: boolean;
  source: 'system' | 'bundled' | 'external' | 'missing';
  localFilePath?: string;
  downloadUrl?: string;
  downloadLabel?: string;
}

export interface FontCheckResult {
  items: FontCheckItem[];
  bundledDir: string;
  externalDir: string;
  checkedAt: string;
}

export interface FontLoadResult {
  ok: boolean;
  mode: 'temporary' | 'system';
  loadedFiles: string[];
  message: string;
}

export interface ConvertOptions {
  mode: ConvertMode;
  enableDualTrack?: boolean;
  profile?: FormatProfile;
  presetName?: string;
}

export interface ConvertResult {
  inputPath: string;
  mode: ConvertMode;
  presetName?: string;
  isDualTrack: boolean;
  scan: ScanReport;
  outputs: {
    cleanDocx: string;
    inPlaceDocx?: string;
    changeLogDocx?: string;
    diffReportDocx?: string;
  };
  changes: ChangeRecord[];
  diffs: DiffItem[];
  durationMs: number;
}
