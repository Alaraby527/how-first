import { auditEvidence, buildCardFromExtraction, extractLocally } from './extract.js';
import { hasDutySentence, isJdTooShort } from './evidence.js';
import { computeCounterHints, pickDilemmas } from './dilemmas.js';
import { buildQuestionsLocally, toReverseQuestions } from './questions.js';
import { ENGINE_VERSION } from './prompt.js';
import type { Analysis, AnalysisResult } from './types.js';

export interface OfflineAnalyzeInput {
  analysisId: string;
  jobTitle: string;
  jdText: string;
  company?: string;
  industry?: string;
  businessLine?: string;
  sourceType?: Analysis['sourceType'];
  createdAt?: string;
}

/**
 * 端到端离线分析（无网络、无 LLM key、无数据库）。
 * 用于：浏览器演示降级（E8）、评测集基座、单元测试。
 * 与 apps/api 的 pipeline 使用同一批原子函数，因此结论一致。
 */
export function offlineAnalyze(input: OfflineAnalyzeInput): AnalysisResult {
  const startedAt = Date.now();
  const jdText = input.jdText.trim();
  const local = extractLocally(input.jobTitle, jdText);
  const tooShort = isJdTooShort(jdText);
  const noDuty = !hasDutySentence(jdText);
  const audit = auditEvidence(input.analysisId, jdText, local.result.evidence);
  const card = buildCardFromExtraction(input.analysisId, local);
  const dilemmas = pickDilemmas(card, input.analysisId);
  const hints = computeCounterHints(dilemmas, [], input.analysisId);
  // 离线路径同样走"缺失信息 → 反问"的同源策略，保证与在线路径口径一致。
  const questions = toReverseQuestions(
    input.analysisId,
    buildQuestionsLocally(card.missingInfo, card.hiddenGates),
  );

  const degraded = tooShort || noDuty || local.noDutySentence;
  const analysis: Analysis = {
    id: input.analysisId,
    jobTitle: input.jobTitle,
    company: input.company ?? '',
    industry: input.industry ?? '',
    businessLine: input.businessLine ?? '',
    jdText,
    jdHash: `offline-${input.analysisId}`,
    sourceType: input.sourceType ?? 'sample',
    status: audit.hallucinationCount > 0 ? 'partial' : 'succeeded',
    degraded,
    degradedReason: noDuty || local.noDutySentence
      ? '这段 JD 只写了待遇与要求，没有写具体工作内容——这本身是一个信号：工作内容需要当面问清'
      : tooShort
        ? `你提供的 JD 只有 ${local.normalizedLength} 字（少于 120 字），以下结论基于同类岗位模板推断，请重点在面试中确认`
        : null,
    engineVersion: ENGINE_VERSION,
    createdAt: input.createdAt ?? new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    failureReason:
      audit.hallucinationCount > 0
        ? `有 ${audit.hallucinationCount} 条内容无法在 JD 原文中定位，已移出结论区并计入待验证项`
        : null,
  };

  return {
    analysis,
    card,
    evidence: audit.evidence,
    questions,
    dilemmas,
    choices: [],
    hints,
    report: null,
  };
}
