import { DOMParser } from '@xmldom/xmldom';

export const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const WP_NS = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
export const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
export const PIC_NS = 'http://schemas.openxmlformats.org/drawingml/2006/picture';

export function parseXml(xmlStr: string): Document {
  return new DOMParser({
    errorHandler: {
      warning: () => {},
      error: () => {},
      fatalError: (e: string) => {
        throw new Error(`XML parse fatal error: ${e}`);
      },
    },
  }).parseFromString(xmlStr, 'text/xml');
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * 将一段文本按“连续 ASCII 字母/数字/基本半角符号”与“中文及其他字符”切分为多个 Run，
 * 保证数字和英文显式使用 Times New Roman，中文使用规范东亚字体，且严格零增删字符。
 */
export interface TextSegment {
  text: string;
  isAscii: boolean;
}

export function splitChineseAndAscii(text: string): TextSegment[] {
  if (!text) return [];
  const regex = /([0-9A-Za-z.%/-]+)|([^0-9A-Za-z.%/-]+)/g;
  const segments: TextSegment[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1] !== undefined) {
      segments.push({ text: match[1], isAscii: true });
    } else if (match[2] !== undefined) {
      segments.push({ text: match[2], isAscii: false });
    }
  }
  return segments;
}

export function buildRunsXml(
  text: string,
  eastAsiaFont: string,
  asciiFont: string,
  szHalfPt: number,
  bold = false
): string {
  const segments = splitChineseAndAscii(text);
  if (segments.length === 0) return '';
  return segments
    .map((seg) => {
      const escaped = escapeXml(seg.text);
      const rFonts = seg.isAscii
        ? `<w:rFonts w:ascii="${asciiFont}" w:hAnsi="${asciiFont}" w:eastAsia="${eastAsiaFont}" w:cs="${asciiFont}"/>`
        : `<w:rFonts w:hint="eastAsia" w:ascii="${asciiFont}" w:hAnsi="${asciiFont}" w:eastAsia="${eastAsiaFont}" w:cs="${asciiFont}"/>`;
      const boldXml = bold ? '<w:b/><w:bCs/>' : '';
      return (
        `<w:r>` +
        `<w:rPr>${rFonts}${boldXml}<w:color w:val="000000"/><w:kern w:val="0"/><w:sz w:val="${szHalfPt}"/><w:szCs w:val="${szHalfPt}"/></w:rPr>` +
        `<w:t xml:space="preserve">${escaped}</w:t>` +
        `</w:r>`
      );
    })
    .join('');
}

export function getElementText(el: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 1) {
      const elem = node as Element;
      const local = elem.localName || elem.nodeName.split(':').pop();
      if (local === 't' || local === 'delText') {
        if (local === 't') parts.push(elem.textContent || '');
        return;
      }
      if (local === 'tab') {
        parts.push('\t');
        return;
      }
      if (local === 'br' || local === 'cr') {
        parts.push('\n');
        return;
      }
      // 跳过批注引用与文本框内部（文本框单独由 scanner 捕获）
      if (local === 'txbxContent' || local === 'del') return;
    }
    const children = node.childNodes;
    if (children) {
      for (let i = 0; i < children.length; i++) {
        walk(children[i]);
      }
    }
  };
  walk(el);
  return parts.join('');
}
