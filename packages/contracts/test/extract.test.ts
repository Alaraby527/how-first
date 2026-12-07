import { describe, expect, it } from 'vitest';
import { auditEvidence, buildCardFromExtraction, extractLocally, splitSentences } from '../src/extract.js';
import { SAMPLE_HOSTS } from '../src/samples.js';
import type { ExtractionResult } from '../src/schemas.js';

const PM = SAMPLE_HOSTS[0]!;

describe('splitSentences', () => {
  it('切出足够长的句子且不返回福利行之外的空串', () => {
    const sentences = splitSentences(PM.jdText);
    expect(sentences.length).toBeGreaterThan(5);
    expect(sentences.every((sentence) => sentence.length >= 6)).toBe(true);
  });
});

describe('离线确定性抽取', () => {
  it('识别业务角色而不是复述岗位名', () => {
    const { result } = extractLocally(PM.jobTitle, PM.jdText);
    expect(result.roleType).toContain('产品型角色');
  });

  it('每条结论都带 JD 原文 quote', () => {
    const { result } = extractLocally(PM.jobTitle, PM.jdText);
    const traceable = result.evidence.filter((item) => item.mentioned);
    expect(traceable.length).toBeGreaterThan(3);
    expect(traceable.every((item) => item.quote.length > 0)).toBe(true);
  });

  it('缺失信息只包含 JD 真没写的字段（已写明汇报关系则不再追问组织）', () => {
    const { result } = extractLocally(PM.jobTitle, PM.jdText);
    // 样例 JD 已写明"向增长产品负责人汇报"，因此不该再把它列为缺失
    expect(result.missingInfo.some((item) => item.includes('汇报对象'))).toBe(false);
    // 样例 JD 写了"快节奏"（属于强度信号），因此也不该列为缺失
    expect(result.missingInfo.some((item) => item.includes('工作强度'))).toBe(false);
    // 其余真正没写的字段仍要列出来，且每条都必须 mentioned=false
    expect(result.missingInfo.length).toBeGreaterThanOrEqual(2);
    expect(result.evidence.filter((e) => e.fieldRef === 'missingInfo').every((e) => e.mentioned === false)).toBe(true);
  });

  it('纯福利 JD：不虚构职责，并把"没写工作内容"作为缺失信息', () => {
    const jd = '我们提供六险一金、免费三餐、健身房、年度体检、弹性工作、带薪年假。';
    const { result, noDutySentence } = extractLocally('某岗位', jd);
    expect(noDutySentence).toBe(true);
    expect(result.dailyWork[0]).toContain('JD 未描述日常工作内容');
    expect(result.missingInfo.some((item) => item.includes('没有写具体工作内容'))).toBe(true);
  });
});

describe('auditEvidence — 铁律 1 与 E5', () => {
  const candidates: ExtractionResult['evidence'] = [
    { fieldRef: 'dailyWork', quote: '负责内容社区用户增长方向的产品规划', claim: 'A', mentioned: true, confidence: 0.9 },
    { fieldRef: 'dailyWork', quote: '负责搭建区块链结算系统', claim: 'B（JD 里没有）', mentioned: true, confidence: 0.9 },
    { fieldRef: 'missingInfo', quote: '', claim: 'C（承认未提及）', mentioned: false, confidence: 0.6 },
  ];

  it('溯源成功保留，声称有依据却失败则移出结论区并计入幻觉', () => {
    const audit = auditEvidence('an-x', PM.jdText, candidates);
    expect(audit.traceableCount).toBe(1);
    expect(audit.hallucinationCount).toBe(1);
    expect(audit.dropped).toHaveLength(1);
    expect(audit.dropped[0]!.claim).toBe('B（JD 里没有）');
  });

  it('主动标注未提及的条目合法保留，但只能作为待验证项', () => {
    const audit = auditEvidence('an-x', PM.jdText, candidates);
    const unmentioned = audit.evidence.filter((item) => !item.mentioned);
    expect(unmentioned).toHaveLength(1);
    expect(unmentioned[0]!.claim).toBe('C（承认未提及）');
  });

  it('空 JD 时所有声称有依据的条目都变成幻觉', () => {
    const audit = auditEvidence('an-y', '', candidates);
    expect(audit.traceableCount).toBe(0);
    expect(audit.hallucinationCount).toBe(2);
  });
});

describe('buildCardFromExtraction', () => {
  it('实况卡字段与抽取结果一致', () => {
    const extraction = extractLocally(PM.jobTitle, PM.jdText);
    const card = buildCardFromExtraction('an-1', extraction);
    expect(card.analysisId).toBe('an-1');
    expect(card.dailyWork).toEqual(extraction.result.dailyWork);
    expect(card.missingInfo).toEqual(extraction.result.missingInfo);
  });
});
