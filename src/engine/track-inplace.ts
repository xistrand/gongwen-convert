import JSZip from 'jszip';
import { XMLSerializer } from '@xmldom/xmldom';
import { FormatProfile, resolveSpec } from './spec';
import { buildEvenFooterXml, buildOddFooterXml } from './templates/golden';
import { DiffItem, ScanReport } from './types';
import { parseXml, W_NS } from './xml-utils';

export async function buildInPlaceDocx(
  sourceBuffer: Buffer,
  scan: ScanReport,
  profile?: FormatProfile
): Promise<{ buffer: Buffer; diffs: DiffItem[] }> {
  const spec = resolveSpec(profile);
  const zip = await JSZip.loadAsync(sourceBuffer);
  const serializer = new XMLSerializer();

  const relsPath = 'word/_rels/document.xml.rels';
  const relsStr = (await zip.file(relsPath)?.async('string')) || '';
  const relsDoc = parseXml(relsStr);
  const relsRoot = relsDoc.documentElement;
  const oddRelId = 'rIdGwOddFooter';
  const evenRelId = 'rIdGwEvenFooter';

  const appendRel = (id: string, target: string) => {
    const rel = relsDoc.createElement('Relationship');
    rel.setAttribute('Id', id);
    rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer');
    rel.setAttribute('Target', target);
    relsRoot.appendChild(rel);
  };
  appendRel(oddRelId, 'footer_gw_odd.xml');
  appendRel(evenRelId, 'footer_gw_even.xml');
  zip.file(relsPath, serializer.serializeToString(relsDoc));
  zip.file('word/footer_gw_odd.xml', buildOddFooterXml(spec));
  zip.file('word/footer_gw_even.xml', buildEvenFooterXml(spec));

  const ctStr = (await zip.file('[Content_Types].xml')?.async('string')) || '';
  const ctDoc = parseXml(ctStr);
  const ctRoot = ctDoc.documentElement;
  for (const part of ['/word/footer_gw_odd.xml', '/word/footer_gw_even.xml']) {
    const ov = ctDoc.createElement('Override');
    ov.setAttribute('PartName', part);
    ov.setAttribute(
      'ContentType',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml'
    );
    ctRoot.appendChild(ov);
  }
  zip.file('[Content_Types].xml', serializer.serializeToString(ctDoc));

  const settingsFile = zip.file('word/settings.xml');
  if (settingsFile) {
    const sDoc = parseXml(await settingsFile.async('string'));
    if (sDoc.getElementsByTagName('w:evenAndOddHeaders').length === 0) {
      const eo = sDoc.createElementNS(W_NS, 'w:evenAndOddHeaders');
      sDoc.documentElement.appendChild(eo);
    }
    zip.file('word/settings.xml', serializer.serializeToString(sDoc));
  }

  const docStr = (await zip.file('word/document.xml')?.async('string')) || '';
  const doc = parseXml(docStr);
  const body = doc.getElementsByTagName('w:body')[0];

  if (body) {
    let sectPr: Element | null = null;
    for (let i = body.childNodes.length - 1; i >= 0; i--) {
      const n = body.childNodes[i];
      if (n.nodeType === 1 && (n as Element).localName === 'sectPr') {
        sectPr = n as Element;
        break;
      }
    }
    if (!sectPr) {
      sectPr = doc.createElementNS(W_NS, 'w:sectPr');
      body.appendChild(sectPr);
    }

    const replaceTags = new Set(['pgSz', 'pgMar', 'docGrid', 'footerReference']);
    const toRemove: Node[] = [];
    for (let i = 0; i < sectPr.childNodes.length; i++) {
      const c = sectPr.childNodes[i];
      if (c.nodeType === 1 && replaceTags.has((c as Element).localName || '')) {
        toRemove.push(c);
      }
    }
    toRemove.forEach((n) => sectPr!.removeChild(n));

    const { page, grid, fonts, sizes, spacing } = spec;
    const makeEl = (tag: string, attrs: Record<string, string | number>) => {
      const el = doc.createElementNS(W_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      return el;
    };

    const oddRef = makeEl('w:footerReference', { 'w:type': 'default', 'r:id': oddRelId });
    const evenRef = makeEl('w:footerReference', { 'w:type': 'even', 'r:id': evenRelId });
    const pgSz = makeEl('w:pgSz', { 'w:w': page.widthDxa, 'w:h': page.heightDxa });
    const pgMar = makeEl('w:pgMar', {
      'w:top': page.topDxa,
      'w:right': page.rightDxa,
      'w:bottom': page.bottomDxa,
      'w:left': page.leftDxa,
      'w:header': page.headerDxa,
      'w:footer': page.footerDxa,
      'w:gutter': page.gutterDxa,
    });
    const docGrid = makeEl('w:docGrid', {
      'w:type': grid.type,
      'w:linePitch': grid.linePitch,
      'w:charSpace': grid.charSpace,
    });

    sectPr.insertBefore(evenRef, sectPr.firstChild);
    sectPr.insertBefore(oddRef, sectPr.firstChild);
    sectPr.appendChild(pgSz);
    sectPr.appendChild(pgMar);
    sectPr.appendChild(docGrid);

    for (let i = 0; i < body.childNodes.length; i++) {
      const n = body.childNodes[i];
      if (n.nodeType !== 1 || (n as Element).localName !== 'p') continue;
      const p = n as Element;
      let pPr = p.getElementsByTagName('w:pPr')[0];
      if (!pPr || pPr.parentNode !== p) {
        pPr = doc.createElementNS(W_NS, 'w:pPr');
        p.insertBefore(pPr, p.firstChild);
      }
      const oldSp = pPr.getElementsByTagName('w:spacing')[0];
      if (oldSp && oldSp.parentNode === pPr) pPr.removeChild(oldSp);
      pPr.appendChild(
        makeEl('w:spacing', {
          'w:before': 0,
          'w:after': 0,
          'w:line': spacing.bodyLineExactDxa,
          'w:lineRule': 'exact',
        })
      );

      for (let j = 0; j < p.childNodes.length; j++) {
        const cn = p.childNodes[j];
        if (cn.nodeType !== 1 || (cn as Element).localName !== 'r') continue;
        const r = cn as Element;
        if (r.getElementsByTagName('wps:txbx').length > 0 || r.getElementsByTagName('v:textbox').length > 0) {
          continue;
        }
        let rPr = r.getElementsByTagName('w:rPr')[0];
        if (!rPr || rPr.parentNode !== r) {
          rPr = doc.createElementNS(W_NS, 'w:rPr');
          r.insertBefore(rPr, r.firstChild);
        }
        const oldFonts = rPr.getElementsByTagName('w:rFonts')[0];
        if (oldFonts && oldFonts.parentNode === rPr) rPr.removeChild(oldFonts);
        rPr.appendChild(
          makeEl('w:rFonts', {
            'w:ascii': fonts.asciiNumber,
            'w:hAnsi': fonts.asciiNumber,
            'w:eastAsia': fonts.bodyEastAsia,
            'w:cs': fonts.asciiNumber,
          })
        );
        const oldSz = rPr.getElementsByTagName('w:sz')[0];
        if (oldSz && oldSz.parentNode === rPr) rPr.removeChild(oldSz);
        rPr.appendChild(makeEl('w:sz', { 'w:val': sizes.bodyHalfPt }));
      }
    }
  }

  zip.file('word/document.xml', serializer.serializeToString(doc));
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

  const diffs: DiffItem[] = scan.dirtySignals.map((sig) => {
    switch (sig.code) {
      case 'COMMENTS':
        return {
          category: `批注（${sig.count} 条）`,
          cleanTrackBehavior: '已彻底剥离批注，确保正式印发版面洁净无批注框挤压',
          inPlaceTrackBehavior: '完整保留全部原批注记录与定位锚点',
          advice: '定稿打印选【洁净重建版】；仍需审校沟通选【原位保留版】',
        };
      case 'FOOTNOTES':
      case 'ENDNOTES':
        return {
          category: `${sig.label}（${sig.count} 条）`,
          cleanTrackBehavior: `已剥离${sig.label}，防止破坏 22 行×28 字版心网格`,
          inPlaceTrackBehavior: `完整保留全部${sig.label}引用与内容`,
          advice: `如必须保留${sig.label}请选用【原位保留版】并核对页底行距`,
        };
      case 'FLOATING_TEXTBOX':
      case 'FLOATING_DRAWING':
        return {
          category: `${sig.label}（${sig.count} 处）`,
          cleanTrackBehavior: '已移除浮动定位对象，避免遮挡正文或偏移版心',
          inPlaceTrackBehavior: '原样保留浮动对象与位置属性',
          advice: '若浮动框含重要内容，请从【原位保留版】核对或手工移入正文',
        };
      case 'COMPLEX_TABLE':
        return {
          category: `复杂合并表格（${sig.count} 处合并）`,
          cleanTrackBehavior: '按公文细黑线重建简洁网格表格（复杂跨行/跨列已拍平）',
          inPlaceTrackBehavior: '完整保留原表合并单元格结构与列宽',
          advice: '复杂台账/审批表建议优先核对【原位保留版】',
        };
      case 'SHADING_OR_HIGHLIGHT':
        return {
          category: `隐藏底纹/高亮（${sig.count} 处）`,
          cleanTrackBehavior: '已 100% 清除网页/聊天复制带入的底纹与荧光高亮',
          inPlaceTrackBehavior: '保留原有高亮/底纹以便回溯标记',
          advice: '正式发文强烈建议使用【洁净重建版】',
        };
      default:
        return {
          category: `${sig.label}（${sig.count} 处）`,
          cleanTrackBehavior: '已统一合并为单一标准公文节（A4 + 22×28 + 连续奇偶页码）',
          inPlaceTrackBehavior: '保留原有分节结构，仅对主节套用公文版心与页码',
          advice: '若各节含独立横向页面，请核对【原位保留版】',
        };
    }
  });

  return { buffer, diffs };
}
