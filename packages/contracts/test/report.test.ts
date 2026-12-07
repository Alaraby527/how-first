import { describe, expect, it } from 'vitest';
import { computeCounterHints, pickDilemmas } from '../src/dilemmas.js';
import { extractLocally, buildCardFromExtraction } from '../src/extract.js';
import { buildExclusionReport } from '../src/report.js';
import { SAMPLE_HOSTS } from '../src/samples.js';
import { exclusionReportSchema } from '../src/schemas.js';
import type { DilemmaChoice } from '../src/types.js';

const PM = SAMPLE_HOSTS[0]!;
const card = buildCardFromExtraction('an-x', extractLocally(PM.jobTitle, PM.jdText));

describe('pickDilemmas', () => {
  it('恰好产出 3 个两难，且每个都带维度标签', () => {
    const dilemmas = pickDilemmas(card, 'an-x');
    expect(dilemmas).toHaveLength(3);
    expect(dilemmas.every((item) => item.tags.length > 0)).toBe(true);
  });

  it('同一 seed 结果稳定（可复现）', () => {
    expect(pickDilemmas(card, 'an-x')).toEqual(pickDilemmas(card, 'an-x'));
  });
});

describe('computeCounterHints — 只给反证与盲点，不评分', () => {
  const dilemmas = pickDilemmas(card, 'an-x');

  it('同一维度选了两次不同答案 → contradiction', () => {
    const sameDimension = dilemmas.filter((d) => d.id !== dilemmas[0]!.id).length;
    expect(sameDimension).toBeGreaterThan(0);
    // 构造同维度冲突：把第 1 与第 2 个两难强制视为同维度
    const forced = [
      { ...dilemmas[0]!, tags: ['delivery_pace'] },
      { ...dilemmas[1]!, tags: ['delivery_pace'] },
    ];
    const choices: DilemmaChoice[] = [
      { id: 'c1', dilemmaId: forced[0]!.id, chosen: 'A', chosenAt: '2026-12-06T00:00:00Z' },
      { id: 'c2', dilemmaId: forced[1]!.id, chosen: 'B', chosenAt: '2026-12-06T00:01:00Z' },
    ];
    const hints = computeCounterHints(forced, choices, 'an-x');
    expect(hints.some((hint) => hint.type === 'contradiction')).toBe(true);
  });

  it('同一维度选择一致 → blind_spot', () => {
    const forced = [
      { ...dilemmas[0]!, tags: ['delivery_pace'] },
      { ...dilemmas[1]!, tags: ['delivery_pace'] },
    ];
    const choices: DilemmaChoice[] = [
      { id: 'c1', dilemmaId: forced[0]!.id, chosen: 'A', chosenAt: '2026-12-06T00:00:00Z' },
      { id: 'c2', dilemmaId: forced[1]!.id, chosen: 'A', chosenAt: '2026-12-06T00:01:00Z' },
    ];
    const hints = computeCounterHints(forced, choices, 'an-x');
    expect(hints.some((hint) => hint.type === 'blind_spot')).toBe(true);
  });

  it('未作答时给出"先做完取舍题"的提示而不是空白', () => {
    const hints = computeCounterHints(dilemmas, [], 'an-x');
    expect(hints).toHaveLength(1);
    expect(hints[0]!.text).toContain('取舍题');
  });
});

describe('buildExclusionReport — 交付物契约', () => {
  const dilemmas = pickDilemmas(card, 'an-x');
  const evidence = extractLocally(PM.jobTitle, PM.jdText).result.evidence.map((item, index) => ({
    id: `ev-${index}`,
    analysisId: 'an-x',
    fieldRef: item.fieldRef,
    quote: item.quote,
    claim: item.claim,
    mentioned: item.mentioned,
    confidence: item.confidence,
  }));
  const choices: DilemmaChoice[] = [
    { id: 'c1', dilemmaId: dilemmas[0]!.id, chosen: 'B', chosenAt: '2026-12-06T00:00:00Z' },
  ];

  it('verdictBy 恒为 user，且通过 zod 契约校验', () => {
    const report = buildExclusionReport({
      analysisId: 'an-x',
      card,
      evidence,
      dilemmas,
      choices,
      hints: computeCounterHints(dilemmas, choices, 'an-x'),
      verdict: 'excluded',
      userNote: '不想每天写文档',
    });
    expect(report.verdictBy).toBe('user');
    expect(exclusionReportSchema.safeParse(report).success).toBe(true);
  });

  it('排除依据至少 2 条', () => {
    const report = buildExclusionReport({
      analysisId: 'an-x',
      card,
      evidence,
      dilemmas,
      choices,
      hints: [],
      verdict: 'excluded',
      userNote: '',
    });
    expect(report.reasons.length).toBeGreaterThanOrEqual(2);
  });

  it('从用户取舍里产出"关于我自己"的信号', () => {
    const report = buildExclusionReport({
      analysisId: 'an-x',
      card,
      evidence,
      dilemmas,
      choices,
      hints: [],
      verdict: 'excluded',
      userNote: '',
    });
    expect(report.personalSignals.length).toBeGreaterThan(0);
    expect(report.personalSignals.join('')).not.toContain('还没有回答取舍题');
  });

  it('仍然保留"还不确定的"部分，不冒充已确认', () => {
    const report = buildExclusionReport({
      analysisId: 'an-x',
      card,
      evidence,
      dilemmas,
      choices,
      hints: [],
      verdict: 'excluded',
      userNote: '',
    });
    expect(report.unknowns.length).toBeGreaterThan(0);
  });

  it('verdict=undecided 时明确表达暂不排除', () => {
    const report = buildExclusionReport({
      analysisId: 'an-x',
      card,
      evidence,
      dilemmas,
      choices: [],
      hints: [],
      verdict: 'undecided',
      userNote: '',
    });
    expect(report.verdict).toBe('undecided');
    expect(report.excluded[0]).toContain('待定');
  });
});
