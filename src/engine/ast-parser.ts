import JSZip from 'jszip';
import { DocBlock, ParagraphBlock, ParagraphRole, ParsedDocument } from './types';
import { getElementText, parseXml } from './xml-utils';

const L1_RE = /^[一二三四五六七八九十百]+、/;
const L2_RE = /^（[一二三四五六七八九十百]+）/;
const L3_RE = /^\d+\./;
const L4_RE = /^（\d+）/;
const DATE_RE = /^\d{4}年\d{1,2}月\d{1,2}日$/;
const ATTACH_NOTE_RE = /^附件[：:]/;
const ATTACH_TAG_RE = /^附件\s*\d*$/;

export async function parseDocxToAst(zip: JSZip): Promise<ParsedDocument> {
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('无效的 .docx 文件：缺少 word/document.xml');
  }
  const docXmlStr = await docFile.async('string');
  const doc = parseXml(docXmlStr);

  // 读取 document.xml.rels 中的图片映射
  const relMap = new Map<string, string>();
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsDoc = parseXml(await relsFile.async('string'));
    const relEls = relsDoc.getElementsByTagName('Relationship');
    for (let i = 0; i < relEls.length; i++) {
      const rel = relEls[i];
      const id = rel.getAttribute('Id') || '';
      const target = rel.getAttribute('Target') || '';
      const type = rel.getAttribute('Type') || '';
      if (type.endsWith('/image') && id && target) {
        const normalized = target.startsWith('word/') ? target : `word/${target.replace(/^\//, '')}`;
        relMap.set(id, normalized);
      }
    }
  }

  const mediaFiles = new Map<string, Buffer>();
  for (const mediaPath of relMap.values()) {
    const f = zip.file(mediaPath);
    if (f) {
      mediaFiles.set(mediaPath, await f.async('nodebuffer'));
    }
  }

  const body = doc.getElementsByTagName('w:body')[0];
  if (!body) {
    throw new Error('无效的 .docx 文件：缺少 w:body');
  }

  const rawBlocks: DocBlock[] = [];
  let blockIdx = 0;

  for (let i = 0; i < body.childNodes.length; i++) {
    const node = body.childNodes[i];
    if (node.nodeType !== 1) continue;
    const elem = node as Element;
    const local = elem.localName || elem.nodeName.split(':').pop();

    if (local === 'p') {
      const text = getElementText(elem);
      const inlineImages: ParagraphBlock['inlineImages'] = [];

      // 提取嵌入式图片 (wp:inline)
      const inlines = elem.getElementsByTagName('wp:inline');
      for (let j = 0; j < inlines.length; j++) {
        const inl = inlines[j];
        const extent = inl.getElementsByTagName('wp:extent')[0];
        const blip = inl.getElementsByTagName('a:blip')[0];
        const embedId = blip?.getAttribute('r:embed') || '';
        const mediaPath = relMap.get(embedId);
        if (mediaPath) {
          inlineImages.push({
            relId: embedId,
            mediaPath,
            cx: parseInt(extent?.getAttribute('cx') || '3600000', 10),
            cy: parseInt(extent?.getAttribute('cy') || '2400000', 10),
          });
        }
      }

      rawBlocks.push({
        kind: 'paragraph',
        index: blockIdx++,
        role: text.trim().length === 0 && inlineImages.length === 0 ? 'blank' : 'body',
        text,
        inlineImages: inlineImages.length > 0 ? inlineImages : undefined,
      });
    } else if (local === 'tbl') {
      const rows: string[][] = [];
      const trList = elem.getElementsByTagName('w:tr');
      for (let r = 0; r < trList.length; r++) {
        const tr = trList[r];
        if (tr.parentNode !== elem) continue;
        const cells: string[] = [];
        const tcList = tr.getElementsByTagName('w:tc');
        for (let c = 0; c < tcList.length; c++) {
          const tc = tcList[c];
          if (tc.parentNode !== tr) continue;
          const cellParagraphs = tc.getElementsByTagName('w:p');
          const cellTexts: string[] = [];
          for (let p = 0; p < cellParagraphs.length; p++) {
            cellTexts.push(getElementText(cellParagraphs[p]).trim());
          }
          cells.push(cellTexts.filter(Boolean).join('\n'));
        }
        rows.push(cells);
      }
      rawBlocks.push({
        kind: 'table',
        index: blockIdx++,
        rows,
      });
    }
  }

  classifyParagraphRoles(rawBlocks);
  return { blocks: rawBlocks, mediaFiles };
}

function classifyParagraphRoles(blocks: DocBlock[]): void {
  const paras = blocks.filter((b): b is ParagraphBlock => b.kind === 'paragraph');
  const nonEmpty = paras.filter((p) => p.text.trim().length > 0);
  if (nonEmpty.length === 0) return;

  // 1. 识别主标题：首个非空短段落（不含一级序数，长度 <= 80）
  let titleAssigned = false;
  let inAttachmentSection = false;
  let expectAttachmentTitle = false;

  for (let i = 0; i < nonEmpty.length; i++) {
    const p = nonEmpty[i];
    const trimmed = p.text.trim();

    if (ATTACH_TAG_RE.test(trimmed)) {
      p.role = 'attachment_tag';
      inAttachmentSection = true;
      expectAttachmentTitle = true;
      continue;
    }

    if (expectAttachmentTitle) {
      p.role = 'attachment_title';
      expectAttachmentTitle = false;
      continue;
    }

    if (!titleAssigned && !inAttachmentSection && i === 0 && trimmed.length <= 80 && !L1_RE.test(trimmed)) {
      p.role = 'title';
      titleAssigned = true;
      continue;
    }

    if (ATTACH_NOTE_RE.test(trimmed) && !inAttachmentSection) {
      p.role = 'attachment_note';
      continue;
    }

    if (DATE_RE.test(trimmed)) {
      p.role = 'date';
      // 紧邻成文日期前的短行通常为发文机关署名
      if (i > 0) {
        const prev = nonEmpty[i - 1];
        const prevTrim = prev.text.trim();
        if (
          prev.role === 'body' &&
          prevTrim.length <= 30 &&
          !prevTrim.endsWith('。') &&
          !L1_RE.test(prevTrim) &&
          !L2_RE.test(prevTrim)
        ) {
          prev.role = 'signature';
        }
      }
      // 紧邻成文日期后带圆括号的段落为附注
      if (i + 1 < nonEmpty.length) {
        const next = nonEmpty[i + 1];
        const nextTrim = next.text.trim();
        if (/^[（(].+[）)]$/.test(nextTrim)) {
          next.role = 'postscript';
        }
      }
      continue;
    }

    if (p.role === 'postscript') continue;

    if (L1_RE.test(trimmed)) {
      p.role = 'heading1';
    } else if (L2_RE.test(trimmed)) {
      p.role = 'heading2';
    } else if (L3_RE.test(trimmed)) {
      p.role = 'heading3';
    } else if (L4_RE.test(trimmed)) {
      p.role = 'heading4';
    } else {
      p.role = 'body';
    }
  }
}
