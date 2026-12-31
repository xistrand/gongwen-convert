import JSZip from 'jszip';
import { detectTextFlaws } from './autocorrect';
import { DirtySignal, ParsedDocument, ScanReport } from './types';
import { parseXml } from './xml-utils';

/**
 * 阶段 1：内存预检器
 * - 精准识别触发 P5（双轨兜底）的脏/复杂元素
 * - 精准识别触发 P3（显式二选一）的文本瑕疵
 */
export async function scanDocx(zip: JSZip, parsed: ParsedDocument): Promise<ScanReport> {
  const dirtySignals: DirtySignal[] = [];
  const docXmlStr = (await zip.file('word/document.xml')?.async('string')) || '';
  const doc = parseXml(docXmlStr);

  // 1. 批注
  const commentsFile = zip.file('word/comments.xml');
  if (commentsFile) {
    const cDoc = parseXml(await commentsFile.async('string'));
    const count = cDoc.getElementsByTagName('w:comment').length;
    if (count > 0) {
      dirtySignals.push({
        code: 'COMMENTS',
        label: '批注',
        count,
        detail: `检测到 ${count} 条批注`,
      });
    }
  }

  // 2. 脚注 / 尾注（排除内置 separator / continuationSeparator）
  for (const [path, tag, code, label] of [
    ['word/footnotes.xml', 'w:footnote', 'FOOTNOTES', '脚注'],
    ['word/endnotes.xml', 'w:endnote', 'ENDNOTES', '尾注'],
  ] as const) {
    const f = zip.file(path);
    if (f) {
      const xDoc = parseXml(await f.async('string'));
      const els = xDoc.getElementsByTagName(tag);
      let realCount = 0;
      for (let i = 0; i < els.length; i++) {
        const type = els[i].getAttribute('w:type');
        if (!type || (type !== 'separator' && type !== 'continuationSeparator')) {
          realCount++;
        }
      }
      if (realCount > 0) {
        dirtySignals.push({
          code,
          label,
          count: realCount,
          detail: `检测到 ${realCount} 条${label}`,
        });
      }
    }
  }

  // 3. 浮动文本框 / 浮动图形
  const txbxCount =
    doc.getElementsByTagName('wps:txbx').length + doc.getElementsByTagName('v:textbox').length;
  if (txbxCount > 0) {
    dirtySignals.push({
      code: 'FLOATING_TEXTBOX',
      label: '浮动文本框',
      count: txbxCount,
      detail: `检测到 ${txbxCount} 个文本框对象`,
    });
  }

  const anchorCount = doc.getElementsByTagName('wp:anchor').length;
  if (anchorCount > 0 && txbxCount === 0) {
    dirtySignals.push({
      code: 'FLOATING_DRAWING',
      label: '浮动图文对象',
      count: anchorCount,
      detail: `检测到 ${anchorCount} 个浮动定位图文`,
    });
  }

  // 4. 复杂合并单元格表格
  const gridSpanCount = doc.getElementsByTagName('w:gridSpan').length;
  const vMergeCount = doc.getElementsByTagName('w:vMerge').length;
  if (gridSpanCount + vMergeCount > 0) {
    dirtySignals.push({
      code: 'COMPLEX_TABLE',
      label: '复杂合并单元格表格',
      count: gridSpanCount + vMergeCount,
      detail: `检测到表格跨行/跨列合并标记 ${gridSpanCount + vMergeCount} 处`,
    });
  }

  // 5. 网页/聊天复制的隐藏底纹或高亮
  const shdEls = doc.getElementsByTagName('w:shd');
  let nonWhiteShd = 0;
  for (let i = 0; i < shdEls.length; i++) {
    const fill = (shdEls[i].getAttribute('w:fill') || '').toUpperCase();
    if (fill && fill !== 'AUTO' && fill !== 'FFFFFF') {
      nonWhiteShd++;
    }
  }
  const highlightCount = doc.getElementsByTagName('w:highlight').length;
  if (nonWhiteShd + highlightCount > 0) {
    dirtySignals.push({
      code: 'SHADING_OR_HIGHLIGHT',
      label: '隐藏底纹/高亮',
      count: nonWhiteShd + highlightCount,
      detail: `检测到非白色底纹或高亮 ${nonWhiteShd + highlightCount} 处`,
    });
  }

  // 6. 正文内分节符（多节结构）
  const pPrEls = doc.getElementsByTagName('w:pPr');
  let inlineSectPr = 0;
  for (let i = 0; i < pPrEls.length; i++) {
    if (pPrEls[i].getElementsByTagName('w:sectPr').length > 0) {
      inlineSectPr++;
    }
  }
  if (inlineSectPr > 0) {
    dirtySignals.push({
      code: 'MULTI_SECTION',
      label: '多节分节符',
      count: inlineSectPr,
      detail: `检测到 ${inlineSectPr} 处正文分节符`,
    });
  }

  const textFlaws = detectTextFlaws(parsed.blocks);

  const paragraphCount = parsed.blocks.filter((b) => b.kind === 'paragraph').length;
  const tableCount = parsed.blocks.filter((b) => b.kind === 'table').length;

  return {
    hasDirtyElements: dirtySignals.length > 0,
    dirtySignals,
    hasTextFlaws: textFlaws.length > 0,
    textFlaws,
    paragraphCount,
    tableCount,
    imageCount: parsed.mediaFiles.size,
  };
}
