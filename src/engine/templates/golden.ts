import { DOC_SPEC, ResolvedDocSpec } from '../spec';

export function buildContentTypesXml(mediaExtensions: Set<string>): string {
  const extraDefaults: string[] = [];
  const mimeMap: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    bmp: 'image/bmp',
  };
  for (const ext of mediaExtensions) {
    const mime = mimeMap[ext.toLowerCase()];
    if (mime) {
      extraDefaults.push(`  <Default Extension="${ext.toLowerCase()}" ContentType="${mime}"/>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
${extraDefaults.join('\n')}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;
}

export function buildRootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
}

export function buildDocumentRelsXml(imageRels: Array<{ id: string; target: string }>): string {
  const imageEntries = imageRels
    .map(
      (rel) =>
        `  <Relationship Id="${rel.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${rel.target}"/>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>
${imageEntries}
</Relationships>`;
}

export function buildSettingsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:evenAndOddHeaders/>
  <w:defaultTabStop w:val="420"/>
  <w:characterSpacingControl w:val="compressPunctuation"/>
  <w:compat>
    <w:spaceForUL/>
    <w:balanceSingleByteDoubleByteWidth/>
    <w:doNotLeaveBackslashAlone/>
    <w:ulTrailSpace/>
    <w:doNotExpandShiftReturn/>
    <w:adjustLineHeightInTable/>
    <w:useFELayout/>
  </w:compat>
</w:settings>`;
}

export function buildStylesXml(spec: ResolvedDocSpec = DOC_SPEC): string {
  const { fonts, sizes, spacing } = spec;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${fonts.asciiNumber}" w:hAnsi="${fonts.asciiNumber}" w:eastAsia="${fonts.bodyEastAsia}" w:cs="${fonts.asciiNumber}"/>
        <w:sz w:val="${sizes.bodyHalfPt}"/>
        <w:szCs w:val="${sizes.bodyHalfPt}"/>
        <w:lang w:val="en-US" w:eastAsia="zh-CN"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault/>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr>
      <w:snapToGrid w:val="0"/>
      <w:spacing w:before="0" w:after="0" w:line="${spacing.bodyLineExactDxa}" w:lineRule="exact"/>
      <w:jc w:val="both"/>
    </w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="${fonts.asciiNumber}" w:hAnsi="${fonts.asciiNumber}" w:eastAsia="${fonts.bodyEastAsia}" w:cs="${fonts.asciiNumber}"/>
      <w:sz w:val="${sizes.bodyHalfPt}"/>
      <w:szCs w:val="${sizes.bodyHalfPt}"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Footer">
    <w:name w:val="footer"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr>
      <w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="auto"/>
    </w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="${fonts.pageNumFont}" w:hAnsi="${fonts.pageNumFont}" w:eastAsia="${fonts.pageNumFont}" w:cs="${fonts.pageNumFont}"/>
      <w:sz w:val="${sizes.pageNumHalfPt}"/>
      <w:szCs w:val="${sizes.pageNumHalfPt}"/>
    </w:rPr>
  </w:style>
</w:styles>`;
}

function buildPageNumberFooterXml(align: 'right' | 'left', spec: ResolvedDocSpec = DOC_SPEC): string {
  const { fonts, sizes, indent } = spec;
  const indXml =
    align === 'right'
      ? `<w:ind w:right="${indent.pageNumOneCharDxa}" w:rightChars="${indent.pageNumOneCharUnits}"/>`
      : `<w:ind w:left="${indent.pageNumOneCharDxa}" w:leftChars="${indent.pageNumOneCharUnits}"/>`;
  const rPr = `<w:rPr><w:rFonts w:ascii="${fonts.pageNumFont}" w:hAnsi="${fonts.pageNumFont}" w:eastAsia="${fonts.pageNumFont}" w:cs="${fonts.pageNumFont}"/><w:sz w:val="${sizes.pageNumHalfPt}"/><w:szCs w:val="${sizes.pageNumHalfPt}"/></w:rPr>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr>
      <w:pStyle w:val="Footer"/>
      ${indXml}
      <w:jc w:val="${align}"/>
    </w:pPr>
    <w:r>${rPr}<w:t xml:space="preserve">— </w:t></w:r>
    <w:r>${rPr}<w:fldChar w:fldCharType="begin"/></w:r>
    <w:r>${rPr}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r>${rPr}<w:fldChar w:fldCharType="separate"/></w:r>
    <w:r>${rPr}<w:t>1</w:t></w:r>
    <w:r>${rPr}<w:fldChar w:fldCharType="end"/></w:r>
    <w:r>${rPr}<w:t xml:space="preserve"> —</w:t></w:r>
  </w:p>
</w:ftr>`;
}

export function buildOddFooterXml(spec: ResolvedDocSpec = DOC_SPEC): string {
  return buildPageNumberFooterXml('right', spec);
}

export function buildEvenFooterXml(spec: ResolvedDocSpec = DOC_SPEC): string {
  return buildPageNumberFooterXml('left', spec);
}

export function buildSectPrXml(oddRelId = 'rId3', evenRelId = 'rId4', spec: ResolvedDocSpec = DOC_SPEC): string {
  const { page, grid } = spec;
  return `<w:sectPr>
  <w:footerReference w:type="default" r:id="${oddRelId}"/>
  <w:footerReference w:type="even" r:id="${evenRelId}"/>
  <w:pgSz w:w="${page.widthDxa}" w:h="${page.heightDxa}"/>
  <w:pgMar w:top="${page.topDxa}" w:right="${page.rightDxa}" w:bottom="${page.bottomDxa}" w:left="${page.leftDxa}" w:header="${page.headerDxa}" w:footer="${page.footerDxa}" w:gutter="${page.gutterDxa}"/>
  <w:pgNumType w:fmt="decimal" w:start="1"/>
  <w:cols w:space="720"/>
  <w:docGrid w:type="${grid.type}" w:linePitch="${grid.linePitch}" w:charSpace="${grid.charSpace}"/>
</w:sectPr>`;
}
