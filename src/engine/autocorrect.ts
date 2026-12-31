import { ChangeRecord, DocBlock, TextFlawSignal } from './types';

const DATE_ZERO_RE = /(\d{4})年0([1-9])月0?([1-9]|[12]\d|3[01])日|(\d{4})年(1[0-2]|[1-9])月0([1-9])日/g;
const BAD_L1_RE = /^([一二三四五六七八九十百]+)[\.．,，]\s*/;
const BAD_L2_RE = /^\(([一二三四五六七八九十百]+)\)\s*/;
const BAD_L3_RE = /^(\d+)[、，]\s*/;

export function suggestDateFix(text: string): string {
  return text.replace(/(\d{4})年0?(\d{1,2})月0?(\d{1,2})日/g, (_m, y, mo, d) => {
    return `${y}年${parseInt(mo, 10)}月${parseInt(d, 10)}日`;
  });
}

/**
 * 确定性标题梯形/菱形断行建议（不增删任何字，仅插入换行符）：
 * 仅在标题超过 22 字且未含手动换行时触发，尽量在“关于/的/及/与”等词界切分，
 * 优先形成上长下短或菱形对称排列。
 */
export function suggestTitleLines(title: string): string[] {
  const clean = title.trim();
  if (clean.includes('\n')) return clean.split('\n');
  if (clean.length <= 22) return [clean];

  const breakKeywords = ['关于', '的', '通知', '意见', '报告', '决定', '方案', '函', '公告', '通告'];
  const target = Math.ceil(clean.length * 0.55); // 上略长下略短呈倒梯形，或在 45%-60% 间取词界
  let bestPos = -1;
  let bestDist = Infinity;

  for (const kw of breakKeywords) {
    let idx = clean.indexOf(kw);
    while (idx !== -1) {
      const cutPos = kw === '关于' ? idx : idx + kw.length;
      if (cutPos >= 6 && cutPos <= clean.length - 4) {
        const dist = Math.abs(cutPos - target);
        if (dist < bestDist) {
          bestDist = dist;
          bestPos = cutPos;
        }
      }
      idx = clean.indexOf(kw, idx + 1);
    }
  }

  if (bestPos === -1) {
    bestPos = Math.ceil(clean.length / 2);
  }
  return [clean.slice(0, bestPos), clean.slice(bestPos)];
}

export function detectTextFlaws(blocks: DocBlock[]): TextFlawSignal[] {
  const flaws: TextFlawSignal[] = [];

  for (const block of blocks) {
    if (block.kind !== 'paragraph' || block.role === 'blank') continue;
    const raw = block.text;

    // 1. 日期虚位（如 2026年07月01日）
    if (DATE_ZERO_RE.test(raw)) {
      DATE_ZERO_RE.lastIndex = 0;
      const fixed = suggestDateFix(raw);
      if (fixed !== raw) {
        flaws.push({
          paragraphIndex: block.index,
          rule: 'DATE_LEADING_ZERO',
          description: '日期含前导零虚位（公文规范月、日不编虚位）',
          before: raw,
          suggested: fixed,
        });
      }
    }

    // 2. 非标准结构序数标点（一. / (一) / 1、）
    if (BAD_L1_RE.test(raw)) {
      flaws.push({
        paragraphIndex: block.index,
        rule: 'HEADING_PUNCTUATION',
        description: '一级序数标点不规范（应使用全角顿号“一、”）',
        before: raw,
        suggested: raw.replace(BAD_L1_RE, '$1、'),
      });
    } else if (BAD_L2_RE.test(raw)) {
      flaws.push({
        paragraphIndex: block.index,
        rule: 'HEADING_PUNCTUATION',
        description: '二级序数使用半角括号（应使用全角“（一）”）',
        before: raw,
        suggested: raw.replace(BAD_L2_RE, '（$1）'),
      });
    } else if (BAD_L3_RE.test(raw) && raw.length <= 60) {
      flaws.push({
        paragraphIndex: block.index,
        rule: 'HEADING_PUNCTUATION',
        description: '三级序数误用顿号（应使用半角下脚点“1.”）',
        before: raw,
        suggested: raw.replace(BAD_L3_RE, '$1.'),
      });
    }

    // 3. 段首/段尾冗余空白字符
    if (/^[\s\u3000]+|[\s\u3000]+$/.test(raw)) {
      flaws.push({
        paragraphIndex: block.index,
        rule: 'EXTRA_SPACES',
        description: '段落首尾存在冗余空格（应通过段落缩进控制）',
        before: raw,
        suggested: raw.replace(/^[\s\u3000]+|[\s\u3000]+$/g, ''),
      });
    }

    // 4. 超长标题建议梯形断行
    if (block.role === 'title' && raw.trim().length > 22 && !raw.includes('\n')) {
      const lines = suggestTitleLines(raw);
      flaws.push({
        paragraphIndex: block.index,
        rule: 'LONG_TITLE_WRAP',
        description: '标题超过单行容量，建议按词意完整排成梯形回行',
        before: raw,
        suggested: lines.join('\n'),
      });
    }
  }

  return flaws;
}

/**
 * 仅在用户显式授权 (mode === 'autocorrect') 时调用。
 * 每一处文本变更都必须精确登记到 ChangeRecord[]，满足 G2 100% 审计留痕。
 */
export function applyAuditedAutocorrect(blocks: DocBlock[]): ChangeRecord[] {
  const records: ChangeRecord[] = [];

  for (const block of blocks) {
    if (block.kind !== 'paragraph' || block.role === 'blank') continue;
    let current = block.text;

    // 1. 清除段首/段尾冗余空格
    const trimmed = current.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
    if (trimmed !== current) {
      records.push({
        paragraphIndex: block.index,
        rule: '清除段首/段尾冗余空格',
        before: current,
        after: trimmed,
      });
      current = trimmed;
    }

    // 2. 修正日期虚位
    const dateFixed = suggestDateFix(current);
    if (dateFixed !== current) {
      records.push({
        paragraphIndex: block.index,
        rule: '规范日期（月、日不编虚位）',
        before: current,
        after: dateFixed,
      });
      current = dateFixed;
    }

    // 3. 修正非标序数标点
    let punctFixed = current;
    if (BAD_L1_RE.test(punctFixed)) {
      punctFixed = punctFixed.replace(BAD_L1_RE, '$1、');
      block.role = 'heading1';
    } else if (BAD_L2_RE.test(punctFixed)) {
      punctFixed = punctFixed.replace(BAD_L2_RE, '（$1）');
      block.role = 'heading2';
    } else if (BAD_L3_RE.test(punctFixed) && punctFixed.length <= 60) {
      punctFixed = punctFixed.replace(BAD_L3_RE, '$1.');
      block.role = 'heading3';
    }
    if (punctFixed !== current) {
      records.push({
        paragraphIndex: block.index,
        rule: '修正结构层次序数标点',
        before: current,
        after: punctFixed,
      });
      current = punctFixed;
    }

    // 4. 长标题梯形回行
    if (block.role === 'title' && current.length > 22 && !current.includes('\n')) {
      const lines = suggestTitleLines(current);
      if (lines.length > 1) {
        const joined = lines.join('\n');
        records.push({
          paragraphIndex: block.index,
          rule: '公文标题词意完整梯形回行',
          before: current,
          after: joined,
        });
        block.lines = lines;
        current = joined;
      }
    }

    block.text = current;
  }

  return records;
}
