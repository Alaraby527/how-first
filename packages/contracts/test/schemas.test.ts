import { describe, expect, it } from 'vitest';
import { extractionResultSchema, questionResultSchema } from '../src/schemas.js';

describe('LLM 输出契约（E3 的判定依据）', () => {
  it('缺少 dailyWork 的抽取结果被拒绝', () => {
    const bad = { roleType: 'r', dailyWork: [], evidence: [] };
    expect(extractionResultSchema.safeParse(bad).success).toBe(false);
  });

  it('没有 quote 的证据条目仍可解析，但由 auditEvidence 负责拦截', () => {
    const good = {
      roleType: '做需求的产品型角色',
      dailyWork: ['日常要做的：负责增长'],
      deliverables: [],
      hardGates: [],
      hiddenGates: [],
      emphasized: [],
      missingInfo: [],
      evidence: [{ fieldRef: 'dailyWork', quote: '负责增长', claim: '日常要做的：负责增长', mentioned: true }],
    };
    const parsed = extractionResultSchema.parse(good);
    expect(parsed.evidence[0]!.confidence).toBe(0.8);
  });

  it('非法 fieldRef 被拒绝', () => {
    const bad = {
      roleType: 'r',
      dailyWork: ['x'],
      deliverables: [],
      hardGates: [],
      hiddenGates: [],
      emphasized: [],
      missingInfo: [],
      evidence: [{ fieldRef: '不存在的字段', quote: 'q', claim: 'c', mentioned: true, confidence: 1 }],
    };
    expect(extractionResultSchema.safeParse(bad).success).toBe(false);
  });

  it('反问必须有 badAnswerSignal', () => {
    const bad = { questions: [{ question: '你们加班吗？', targetsGapRef: 'g', sensitivity: 'safe' }] };
    expect(questionResultSchema.safeParse(bad).success).toBe(false);
  });
});
