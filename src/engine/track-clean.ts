import JSZip from 'jszip';
import { FormatProfile, ResolvedDocSpec, resolveSpec } from './spec';
import {
  buildContentTypesXml,
  buildDocumentRelsXml,
  buildEvenFooterXml,
  buildOddFooterXml,
  buildRootRelsXml,
  buildSectPrXml,
  buildSettingsXml,
  buildStylesXml,
} from './templates/golden';
import { ParagraphBlock, ParsedDocument, TableBlock } from './types';
import { buildRunsXml } from './xml-utils';

function buildBlankParagraphXml(spec: ResolvedDocSpec): string {
  const { fonts, sizes, spacing } = spec;
  return `<w:p><w:pPr><w:snapToGrid w:val="0"/><w:spacing w:before="0" w:after="0" w:line="${spacing.bodyLineExactDxa}" w:lineRule="exact"/><w:rPr><w:rFonts w:ascii="${fonts.asciiNumber}" w:hAnsi="${fonts.asciiNumber}" w:eastAsia="${fonts.bodyEastAsia}" w:cs="${fonts.asciiNumber}"/><w:sz w:val="${sizes.bodyHalfPt}"/><w:szCs w:val="${sizes.bodyHalfPt}"/></w:rPr></w:pPr></w:p>`;
}

function buildInlineImageRunXml(relId: string, picId: number, cx: number, cy: number): string {
  const maxCx = 5616000;
  let finalCx = cx;
  let finalCy = cy;
  if (finalCx > maxCx && finalCx > 0) {
    const ratio = maxCx / finalCx;
    finalCx = maxCx;
    finalCy = Math.round(finalCy * ratio);
  }
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${finalCx}" cy="${finalCy}"/><wp:docPr id="${picId}" name="Picture ${picId}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${picId}" name="img_${picId}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${finalCx}" cy="${finalCy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function renderParagraphXml(
  block: ParagraphBlock,
  spec: ResolvedDocSpec,
  imageRelIdMap: Map<string, string>,
  nextPicId: () => number
): string {
  const { fonts, sizes, spacing, indent } = spec;

  if (block.role === 'blank' && (!block.inlineImages || block.inlineImages.length === 0)) {
    return '';
  }

  let eastAsia = fonts.bodyEastAsia;
  let sz = sizes.bodyHalfPt;
  let lineExact = spacing.bodyLineExactDxa;
  let jc: 'both' | 'center' | 'right' | 'left' = 'both';
  let indXml = `<w:ind w:firstLine="${indent.twoCharsDxa}" w:firstLineChars="${indent.twoCharsUnits}"/>`;
  let pageBreakBefore = '';
  let prefixXml = '';
  let suffixXml = '';

  switch (block.role) {
    case 'title':
      eastAsia = fonts.titleEastAsia;
      sz = sizes.titleHalfPt;
      lineExact = spacing.titleLineExactDxa;
      jc = 'center';
      indXml = '<w:ind w:firstLine="0" w:firstLineChars="0"/>';
      suffixXml = buildBlankParagraphXml(spec);
      break;
    case 'heading1':
      eastAsia = fonts.level1EastAsia;
      sz = sizes.level1HalfPt;
      break;
    case 'heading2':
      eastAsia = fonts.level2EastAsia;
      sz = sizes.level2HalfPt;
      break;
    case 'heading3':
      eastAsia = fonts.level3EastAsia;
      sz = sizes.level3HalfPt;
      break;
    case 'heading4':
      eastAsia = fonts.level4EastAsia;
      sz = sizes.level4HalfPt;
      break;
    case 'attachment_note':
      prefixXml = buildBlankParagraphXml(spec);
      break;
    case 'signature':
      prefixXml = buildBlankParagraphXml(spec);
      jc = 'right';
      indXml = `<w:ind w:right="${indent.dateRightFourCharsDxa}" w:rightChars="${indent.dateRightFourCharsUnits}"/>`;
      break;
    case 'date':
      jc = 'right';
      indXml = `<w:ind w:right="${indent.dateRightFourCharsDxa}" w:rightChars="${indent.dateRightFourCharsUnits}"/>`;
      break;
    case 'postscript':
      prefixXml = buildBlankParagraphXml(spec);
      break;
    case 'attachment_tag':
      pageBreakBefore = '<w:pageBreakBefore/>';
      eastAsia = fonts.attachmentTagEastAsia;
      sz = sizes.level1HalfPt;
      jc = 'left';
      indXml = '<w:ind w:firstLine="0" w:firstLineChars="0"/>';
      break;
    case 'attachment_title':
      eastAsia = fonts.titleEastAsia;
      sz = sizes.titleHalfPt;
      lineExact = spacing.titleLineExactDxa;
      jc = 'center';
      indXml = '<w:ind w:firstLine="0" w:firstLineChars="0"/>';
      suffixXml = buildBlankParagraphXml(spec);
      break;
    default:
      break;
  }

  let runsXml = '';
  if (block.lines && block.lines.length > 1) {
    runsXml = block.lines
      .map((line, idx) => {
        const lineRuns = buildRunsXml(line, eastAsia, fonts.asciiNumber, sz);
        return idx < block.lines!.length - 1 ? `${lineRuns}<w:r><w:br/></w:r>` : lineRuns;
      })
      .join('');
  } else if (block.text.includes('\n')) {
    const parts = block.text.split('\n');
    runsXml = parts
      .map((line, idx) => {
        const lineRuns = buildRunsXml(line, eastAsia, fonts.asciiNumber, sz);
        return idx < parts.length - 1 ? `${lineRuns}<w:r><w:br/></w:r>` : lineRuns;
      })
      .join('');
  } else {
    const isHeadingRole = block.role === 'heading1' || block.role === 'heading2';
    const inlineMatch =
      isHeadingRole && (eastAsia !== fonts.bodyEastAsia || sz !== sizes.bodyHalfPt)
        ? block.text.match(
            /^([\s\u3000]*(?:[一二三四五六七八九十百]+、|（[一二三四五六七八九十百]+）)[^。：:？！\n]{1,45}[。：:？！])([\s\S]*\S[\s\S]*)$/
          )
        : null;
    if (inlineMatch) {
      runsXml =
        buildRunsXml(inlineMatch[1], eastAsia, fonts.asciiNumber, sz) +
        buildRunsXml(inlineMatch[2], fonts.bodyEastAsia, fonts.asciiNumber, sizes.bodyHalfPt);
    } else {
      runsXml = buildRunsXml(block.text, eastAsia, fonts.asciiNumber, sz);
    }
  }

  if (block.inlineImages && block.inlineImages.length > 0) {
    for (const img of block.inlineImages) {
      const newRelId = imageRelIdMap.get(img.mediaPath);
      if (newRelId) {
        runsXml += buildInlineImageRunXml(newRelId, nextPicId(), img.cx, img.cy);
      }
    }
    if (!block.text.trim()) {
      jc = 'center';
      indXml = '<w:ind w:firstLine="0" w:firstLineChars="0"/>';
      lineExact = 0;
    }
  }

  const spacingXml =
    lineExact > 0
      ? `<w:spacing w:before="0" w:after="0" w:line="${lineExact}" w:lineRule="exact"/>`
      : '<w:spacing w:before="120" w:after="120"/>';

  const pXml = `<w:p>
  <w:pPr>
    ${pageBreakBefore}
    <w:snapToGrid w:val="0"/>
    ${spacingXml}
    ${indXml}
    <w:jc w:val="${jc}"/>
    <w:rPr>
      <w:rFonts w:ascii="${fonts.asciiNumber}" w:hAnsi="${fonts.asciiNumber}" w:eastAsia="${eastAsia}" w:cs="${fonts.asciiNumber}"/>
      <w:sz w:val="${sz}"/>
      <w:szCs w:val="${sz}"/>
    </w:rPr>
  </w:pPr>
  ${runsXml}
</w:p>`;

  return `${prefixXml}${pXml}${suffixXml}`;
}

function renderTableXml(block: TableBlock, spec: ResolvedDocSpec): string {
  const { fonts, sizes } = spec;
  const colCount = Math.max(1, ...block.rows.map((r) => r.length));
  const tableWidth = 8844;
  const colW = Math.floor(tableWidth / colCount);
  const gridCols = Array.from({ length: colCount }, () => `<w:gridCol w:w="${colW}"/>`).join('');

  const rowsXml = block.rows
    .map((row, rIdx) => {
      const cellsXml = Array.from({ length: colCount }, (_, cIdx) => {
        const text = row[cIdx] || '';
        const eastAsia = rIdx === 0 ? fonts.level1EastAsia : fonts.bodyEastAsia;
        const runs = buildRunsXml(text, eastAsia, fonts.asciiNumber, sizes.pageNumHalfPt);
        return `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="40" w:after="40" w:line="360" w:lineRule="exact"/><w:jc w:val="${rIdx === 0 ? 'center' : 'left'}"/></w:pPr>${runs}</w:p></w:tc>`;
      }).join('');
      return `<w:tr>${cellsXml}</w:tr>`;
    })
    .join('');

  return `<w:tbl>
  <w:tblPr>
    <w:tblW w:w="${tableWidth}" w:type="dxa"/>
    <w:jc w:val="center"/>
    <w:tblBorders>
      <w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/>
      <w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>
      <w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>
      <w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    </w:tblBorders>
  </w:tblPr>
  <w:tblGrid>${gridCols}</w:tblGrid>
  ${rowsXml}
</w:tbl>`;
}

export async function buildCleanDocx(parsed: ParsedDocument, profile?: FormatProfile): Promise<Buffer> {
  const spec = resolveSpec(profile);
  const outZip = new JSZip();
  const mediaExts = new Set<string>();
  const imageRels: Array<{ id: string; target: string }> = [];
  const imageRelIdMap = new Map<string, string>();

  let imgIdx = 1;
  for (const [origMediaPath, buf] of parsed.mediaFiles.entries()) {
    const ext = origMediaPath.split('.').pop() || 'png';
    mediaExts.add(ext);
    const cleanFileName = `media/image${imgIdx}.${ext}`;
    const relId = `rIdImg${imgIdx}`;
    outZip.file(`word/${cleanFileName}`, buf);
    imageRels.push({ id: relId, target: cleanFileName });
    imageRelIdMap.set(origMediaPath, relId);
    imgIdx++;
  }

  let picIdCounter = 100;
  const nextPicId = () => picIdCounter++;

  const bodyChunks: string[] = [];
  for (const block of parsed.blocks) {
    if (block.kind === 'paragraph') {
      const xml = renderParagraphXml(block, spec, imageRelIdMap, nextPicId);
      if (xml) bodyChunks.push(xml);
    } else {
      bodyChunks.push(renderTableXml(block, spec));
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    ${bodyChunks.join('\n    ')}
    ${buildSectPrXml('rId3', 'rId4', spec)}
  </w:body>
</w:document>`;

  outZip.file('[Content_Types].xml', buildContentTypesXml(mediaExts));
  outZip.file('_rels/.rels', buildRootRelsXml());
  outZip.file('word/_rels/document.xml.rels', buildDocumentRelsXml(imageRels));
  outZip.file('word/styles.xml', buildStylesXml(spec));
  outZip.file('word/settings.xml', buildSettingsXml());
  outZip.file('word/footer1.xml', buildOddFooterXml(spec));
  outZip.file('word/footer2.xml', buildEvenFooterXml(spec));
  outZip.file('word/document.xml', documentXml);

  return outZip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
