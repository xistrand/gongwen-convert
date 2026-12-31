/**
 * 公文格式硬规范常量（依据公文格式规范与参考 WPS 模板精确校准）
 * 单位换算：1 mm ≈ 56.6929 dxa (twips)，1 pt = 20 dxa，字号 sz 为半磅值 (pt * 2)
 */
export interface FormatProfile {
  titleFont: string;
  titleSizeHalfPt: number;
  titleLineExactPt: number;
  level1Font: string;
  level1SizeHalfPt: number;
  level2Font: string;
  level2SizeHalfPt: number;
  level3Font: string;
  level3SizeHalfPt: number;
  level4Font: string;
  level4SizeHalfPt: number;
  bodyFont: string;
  bodySizeHalfPt: number;
  bodyLineExactPt: number;
  asciiFont: string;
  pageNumFont: string;
  pageNumSizeHalfPt: number;
}

export const DEFAULT_FORMAT_PROFILE: FormatProfile = {
  titleFont: '方正小标宋简体',
  titleSizeHalfPt: 44,      // 2号 = 22pt
  titleLineExactPt: 36,     // 固定值 36pt
  level1Font: '黑体',
  level1SizeHalfPt: 32,     // 3号 = 16pt
  level2Font: '楷体_GB2312',
  level2SizeHalfPt: 32,     // 3号 = 16pt
  level3Font: '仿宋_GB2312',
  level3SizeHalfPt: 32,     // 3号 = 16pt
  level4Font: '仿宋_GB2312',
  level4SizeHalfPt: 32,     // 3号 = 16pt
  bodyFont: '仿宋_GB2312',
  bodySizeHalfPt: 32,       // 3号 = 16pt
  bodyLineExactPt: 28,      // 固定值 28pt
  asciiFont: 'Times New Roman',
  pageNumFont: '宋体',
  pageNumSizeHalfPt: 28,    // 4号 = 14pt
};

export const CHINESE_FONT_SIZE_OPTIONS: Array<{ label: string; halfPt: number; pt: number }> = [
  { label: '一号 (26pt)', halfPt: 52, pt: 26 },
  { label: '小一 (24pt)', halfPt: 48, pt: 24 },
  { label: '二号 (22pt)', halfPt: 44, pt: 22 },
  { label: '小二 (18pt)', halfPt: 36, pt: 18 },
  { label: '三号 (16pt)', halfPt: 32, pt: 16 },
  { label: '小三 (15pt)', halfPt: 30, pt: 15 },
  { label: '四号 (14pt)', halfPt: 28, pt: 14 },
  { label: '小四 (12pt)', halfPt: 24, pt: 12 },
  { label: '五号 (10.5pt)', halfPt: 21, pt: 10.5 },
];

export const COMMON_FONT_OPTIONS: string[] = [
  '方正小标宋简体',
  '仿宋_GB2312',
  '楷体_GB2312',
  '黑体',
  '宋体',
  '仿宋',
  '楷体',
  '方正仿宋_GBK',
  '方正楷体_GBK',
  '方正黑体_GBK',
  '华文中宋',
  '微软雅黑',
  'Times New Roman',
];

export function formatHalfPtLabel(halfPt: number): string {
  const hit = CHINESE_FONT_SIZE_OPTIONS.find((item) => item.halfPt === halfPt);
  return hit ? hit.label : `${halfPt / 2}pt`;
}

export interface ResolvedDocSpec {
  page: {
    widthDxa: number;
    heightDxa: number;
    topDxa: number;
    leftDxa: number;
    rightDxa: number;
    bottomDxa: number;
    headerDxa: number;
    footerDxa: number;
    gutterDxa: number;
  };
  grid: {
    type: string;
    linePitch: number;
    charSpace: number;
  };
  fonts: {
    titleEastAsia: string;
    bodyEastAsia: string;
    level1EastAsia: string;
    level2EastAsia: string;
    level3EastAsia: string;
    level4EastAsia: string;
    attachmentTagEastAsia: string;
    asciiNumber: string;
    pageNumFont: string;
  };
  sizes: {
    titleHalfPt: number;
    level1HalfPt: number;
    level2HalfPt: number;
    level3HalfPt: number;
    level4HalfPt: number;
    bodyHalfPt: number;
    pageNumHalfPt: number;
  };
  spacing: {
    bodyLineExactDxa: number;
    titleLineExactDxa: number;
  };
  indent: {
    twoCharsDxa: number;
    twoCharsUnits: number;
    dateRightFourCharsDxa: number;
    dateRightFourCharsUnits: number;
    pageNumOneCharDxa: number;
    pageNumOneCharUnits: number;
  };
}

export function resolveSpec(profile?: Partial<FormatProfile>): ResolvedDocSpec {
  const p: FormatProfile = { ...DEFAULT_FORMAT_PROFILE, ...(profile || {}) };
  const bodyPt = p.bodySizeHalfPt / 2;
  const pageNumPt = p.pageNumSizeHalfPt / 2;

  return {
    page: {
      widthDxa: 11906,
      heightDxa: 16838,
      topDxa: 2098,
      leftDxa: 1588,
      rightDxa: 1474,
      bottomDxa: 1984,
      headerDxa: 851,
      footerDxa: 1587,
      gutterDxa: 0,
    },
    grid: {
      type: 'linesAndChars',
      linePitch: 574,
      charSpace: -1683,
    },
    fonts: {
      titleEastAsia: p.titleFont,
      bodyEastAsia: p.bodyFont,
      level1EastAsia: p.level1Font,
      level2EastAsia: p.level2Font,
      level3EastAsia: p.level3Font,
      level4EastAsia: p.level4Font,
      attachmentTagEastAsia: p.level1Font,
      asciiNumber: p.asciiFont,
      pageNumFont: p.pageNumFont,
    },
    sizes: {
      titleHalfPt: p.titleSizeHalfPt,
      level1HalfPt: p.level1SizeHalfPt,
      level2HalfPt: p.level2SizeHalfPt,
      level3HalfPt: p.level3SizeHalfPt,
      level4HalfPt: p.level4SizeHalfPt,
      bodyHalfPt: p.bodySizeHalfPt,
      pageNumHalfPt: p.pageNumSizeHalfPt,
    },
    spacing: {
      bodyLineExactDxa: Math.round(p.bodyLineExactPt * 20),
      titleLineExactDxa: Math.round(p.titleLineExactPt * 20),
    },
    indent: {
      twoCharsDxa: Math.round(bodyPt * 2 * 20),
      twoCharsUnits: 200,
      dateRightFourCharsDxa: Math.round(bodyPt * 4 * 20),
      dateRightFourCharsUnits: 400,
      pageNumOneCharDxa: Math.round(pageNumPt * 20),
      pageNumOneCharUnits: 100,
    },
  };
}

export const DOC_SPEC: ResolvedDocSpec = resolveSpec();
