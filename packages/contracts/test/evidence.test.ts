import { describe, expect, it } from 'vitest';
import { hasDutySentence, isJdTooShort, normalizeText, verifyQuote } from '../src/evidence.js';

const JD = `岗位职责：
1. 负责内容社区用户增长方向的产品规划，围绕拉新、留存、活跃制定阶段性目标；
任职要求：
1. 本科及以上学历，专业不限。`;

describe('normalizeText', () => {
  it('去掉空白与全角标点，统一大小写', () => {
    expect(normalizeText('产品 经理，负责：增长。')).toBe(normalizeText('产品经理负责增长'));
    expect(normalizeText('ＰＲＤ')).toBe('prd');
  });
});

describe('verifyQuote — 铁律 1 的执行点', () => {
  it('原句直接命中', () => {
    const result = verifyQuote('负责内容社区用户增长方向的产品规划', JD);
    expect(result.verified).toBe(true);
    expect(result.matchedText).toContain('负责内容社区用户增长方向的产品规划');
  });

  it('忽略空白与标点差异仍命中', () => {
    const result = verifyQuote('负责内容社区用户增长方向的产品规划围绕拉新留存活跃制定阶段性目标', JD);
    expect(result.verified).toBe(true);
  });

  it('改写过的句子无法命中（必须计为幻觉）', () => {
    const result = verifyQuote('负责短视频平台的算法优化与模型训练', JD);
    expect(result.verified).toBe(false);
    expect(result.index).toBe(-1);
  });

  it('空字符串不命中', () => {
    expect(verifyQuote('', JD).verified).toBe(false);
  });
});

describe('输入体检', () => {
  it('少于 120 字判定为信息不足（这段短 JD 约 90 字）', () => {
    expect(normalizeText(JD).length).toBeLessThan(120);
    expect(isJdTooShort(JD)).toBe(true);
  });

  it('长 JD 不触发信息不足', () => {
    expect(isJdTooShort(JD + '负责增长实验的设计与复盘，每周输出实验结论并推动上线。'.repeat(6))).toBe(false);
  });

  it('无职责动词判定为没有写工作内容', () => {
    expect(hasDutySentence('我们提供六险一金、免费三餐、健身房。')).toBe(false);
    expect(hasDutySentence(JD)).toBe(true);
  });
});
