/**
 * 证据溯源：本产品可信度的地基。
 * 铁律 1：任何展示给用户的结论必须能通过 quote 在 jdText 中定位。
 */

/** 归一化：去空白、统一大小写、全角转半角、去掉不影响语义的标点。 */
export function normalizeText(input: string): string {
  if (!input) return '';
  return input
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .toLowerCase()
    .replace(/[\s\u200b]+/g, '')
    .replace(/[，。、；：？！“”‘’（）《》【】—…·,.!?;:"'()<>\[\]\-_/\\|~`*#@$%^&+=]/g, '');
}

export interface QuoteVerification {
  verified: boolean;
  /** 定位到的 index（归一化坐标系），未命中为 -1。 */
  index: number;
  /** 命中时从原文还原出的片段，便于界面高亮。 */
  matchedText: string;
}

/** 把归一化坐标映射回原文下标。 */
function mapNormalizedIndexToOriginal(original: string, targetIndex: number): number {
  let normalizedCount = 0;
  for (let i = 0; i < original.length; i += 1) {
    const piece = normalizeText(original[i] ?? '');
    if (piece.length === 0) continue;
    if (normalizedCount >= targetIndex) return i;
    normalizedCount += piece.length;
  }
  return original.length;
}

export function verifyQuote(quote: string, jdText: string): QuoteVerification {
  const nq = normalizeText(quote);
  const nj = normalizeText(jdText);
  if (nq.length === 0) return { verified: false, index: -1, matchedText: '' };
  const index = nj.indexOf(nq);
  if (index < 0) return { verified: false, index: -1, matchedText: '' };
  const start = mapNormalizedIndexToOriginal(jdText, index);
  const end = mapNormalizedIndexToOriginal(jdText, index + nq.length);
  return { verified: true, index, matchedText: jdText.slice(start, end) };
}

/** JD 是否明显信息不足（触发 degraded 降级路径）。 */
export function isJdTooShort(jdText: string, minChars = 120): boolean {
  return normalizeText(jdText).length < minChars;
}

const DUTY_VERBS = [
  '负责', '参与', '主导', '推动', '跟进', '维护', '搭建', '梳理', '分析', '输出',
  '撰写', '对接', '协调', '规划', '执行', '落地', '优化', '管理', 'support', 'own',
];

/** JD 是否完全没有职责句（触发 degraded 并把这本身当作洞察）。 */
export function hasDutySentence(jdText: string): boolean {
  const normalized = normalizeText(jdText);
  return DUTY_VERBS.some((verb) => normalized.includes(normalizeText(verb)));
}
