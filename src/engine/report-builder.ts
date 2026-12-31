import JSZip from 'jszip';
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
import { ChangeRecord, DiffItem } from './types';
import { buildRunsXml } from './xml-utils';

async function wrapReportDocx(title: string, subtitle: string, headers: string[], rows: string[][]): Promise<Buffer> {
  const outZip = new JSZip();
  const totalWidth = 8844;
  const colW = Math.floor(totalWidth / headers.length);
  const gridCols = headers.map(() => `<w:gridCol w:w="${colW}"/>`).join('');

  const makeRow = (cells: string[], isHeader: boolean) => {
    const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : '';
    const tds = cells
      .map((cell) => {
        const runs = buildRunsXml(cell, '仿宋_GB2312', 'Times New Roman', isHeader ? 24 : 22, isHeader);
        return `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>${shd}</w:tcPr><w:p><w:pPr><w:spacing w:before="80" w:after="80" w:line="340" w:lineRule="exact"/><w:jc w:val="left"/></w:pPr>${runs}</w:p></w:tc>`;
      })
      .join('');
    return `<w:tr>${tds}</w:tr>`;
  };

  const titleXml = `<w:p><w:pPr><w:spacing w:before="0" w:after="160" w:line="600" w:lineRule="exact"/><w:jc w:val="center"/></w:pPr>${buildRunsXml(title, '黑体', 'Times New Roman', 36, true)}</w:p>`;
  const subXml = `<w:p><w:pPr><w:spacing w:before="0" w:after="200" w:line="420" w:lineRule="exact"/><w:jc w:val="left"/></w:pPr>${buildRunsXml(subtitle, '仿宋_GB2312', 'Times New Roman', 24, false)}</w:p>`;

  const tableXml = `<w:tbl>
  <w:tblPr>
    <w:tblW w:w="${totalWidth}" w:type="dxa"/>
    <w:tblBorders>
      <w:top w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:bottom w:val="single" w:sz="6" w:space="0" w:color="334155"/>
      <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
      <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
    </w:tblBorders>
  </w:tblPr>
  <w:tblGrid>${gridCols}</w:tblGrid>
  ${makeRow(headers, true)}
  ${rows.map((r) => makeRow(r, false)).join('\n')}
</w:tbl>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${titleXml}
    ${subXml}
    ${tableXml}
    ${buildSectPrXml('rId3', 'rId4')}
  </w:body>
</w:document>`;

  outZip.file('[Content_Types].xml', buildContentTypesXml(new Set()));
  outZip.file('_rels/.rels', buildRootRelsXml());
  outZip.file('word/_rels/document.xml.rels', buildDocumentRelsXml([]));
  outZip.file('word/settings.xml', buildSettingsXml());
  outZip.file('word/styles.xml', buildStylesXml());
  outZip.file('word/footer1.xml', buildOddFooterXml());
  outZip.file('word/footer2.xml', buildEvenFooterXml());
  outZip.file('word/document.xml', documentXml);
  return outZip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function buildChangeLogDocx(sourceFileName: string, changes: ChangeRecord[]): Promise<Buffer> {
  const rows =
    changes.length > 0
      ? changes.map((c) => [`第 ${c.paragraphIndex + 1} 段`, c.rule, c.before, c.after])
      : [['-', '无文本改动', '原文未发现需修正的字符级瑕疵', '保持原文一致']];

  return wrapReportDocx(
    '公文自动纠偏改动清单（可审计副本）',
    `源文件：${sourceFileName} ｜ 共记录 ${changes.length} 处字符级变动（原文件未被覆盖）`,
    ['位置', '纠偏规则', '修改前（原文）', '修改后（公文版）'],
    rows
  );
}

export async function buildDualTrackDiffDocx(sourceFileName: string, diffs: DiffItem[]): Promise<Buffer> {
  const rows = diffs.map((d) => [d.category, d.cleanTrackBehavior, d.inPlaceTrackBehavior, d.advice]);
  return wrapReportDocx(
    '双轨版本差异说明（洁净重建版 vs 原位保留版）',
    `源文件：${sourceFileName} ｜ 因检测到复杂/脏元素，系统已并行生成两份公文版供按需选用：`,
    ['检出元素', '洁净重建版（保版心 100% 合规）', '原位保留版（保原元素不丢失）', '选用建议'],
    rows
  );
}
