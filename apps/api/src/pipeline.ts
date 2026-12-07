import {
  ENGINE_VERSION,
  SAMPLE_HOSTS,
  auditEvidence,
  buildCardFromExtraction,
  computeCounterHints,
  extractLocally,
  hasDutySentence,
  isJdTooShort,
  pickDilemmas,
  toReverseQuestions,
  type Analysis,
  type AnalysisResult,
  type CreateAnalysisRequest,
} from '@zhidebian/contracts';
import type { Db, StoredResult } from '@zhidebian/db';
import { computeJdHash, newId } from './hash.js';
import { generateQuestions, llmMode } from './llm.js';

export interface AnalyzeOptions {
  request: CreateAnalysisRequest;
  db: Db;
}

/** 内存降级存储（E8）：数据库不可写时仍能走完整个演示。 */
const memoryStore = new Map<string, StoredResult>();

export function readMemory(id: string): StoredResult | undefined {
  return memoryStore.get(id);
}

export function writeMemory(result: StoredResult): void {
  memoryStore.set(result.analysis.id, result);
}

export function resolveInput(request: CreateAnalysisRequest) {
  const sample = request.sampleId ? SAMPLE_HOSTS.find((item) => item.id === request.sampleId) : undefined;
  return {
    sample,
    jobTitle: (request.jobTitle || sample?.jobTitle || '').trim(),
    company: (request.company ?? sample?.company ?? '').trim(),
    industry: (request.industry ?? sample?.industry ?? '').trim(),
    businessLine: (request.businessLine ?? sample?.businessLine ?? '').trim(),
    jdText: (request.jdText || sample?.jdText || '').trim(),
  };
}

export function openAnalysisDraft(request: CreateAnalysisRequest) {
  const input = resolveInput(request);
  const jdHash = computeJdHash({
    jobTitle: input.jobTitle,
    company: input.company,
    businessLine: input.businessLine,
    jdText: input.jdText,
  });
  return { ...input, jdHash };
}

/** 只读体检：不消耗 LLM 调用，前端可直接调用做输入校验（E1/E2/E7）。 */
export function intake(jdText: string) {
  const local = extractLocally('', jdText);
  const tooShort = isJdTooShort(jdText);
  const noDuty = !hasDutySentence(jdText);
  return {
    normalizedLength: local.normalizedLength,
    tooShort,
    noDutySentence: noDuty || local.noDutySentence,
    empty: jdText.trim().length === 0,
  };
}

export async function analyze({ request, db }: AnalyzeOptions): Promise<AnalysisResult> {
  const startedAt = Date.now();
  const { sample, jobTitle, company, industry, businessLine, jdText, jdHash } = openAnalysisDraft(request);

  // 铁律 5：同 jdHash + 同 engineVersion 直接复用（不重复消耗 LLM 调用）。
  const cached = db.findByHash(jdHash, ENGINE_VERSION) ?? memoryStore.get(`hash:${jdHash}`);
  if (cached) {
    // 命中缓存的这条记录可能来自另一个库实例（例如测试里每个用例新建的 :memory:，
    // 或进程内缓存），必须确保它在当前库里可见，否则后续 choices/report 会找不到它。
    if (db.writable && !db.getAnalysis(cached.analysis.id)) {
      try {
        db.insertAnalysis(cached, []);
      } catch {
        /* 落库失败不阻断读取 */
      }
    }
    return { ...cached };
  }

  const analysisId = newId('an');
  const local = extractLocally(jobTitle, jdText);
  const tooShort = isJdTooShort(jdText);
  const noDuty = !hasDutySentence(jdText);
  const degraded = tooShort || noDuty || local.noDutySentence;

  // 降级原因优先级：先讲学生能听懂的行为信号（没写工作内容），再讲字数这种技术性原因。
  const degradedReason = noDuty || local.noDutySentence
    ? '这段 JD 只写了待遇与要求，没有写具体工作内容——这本身是一个信号：工作内容需要当面问清'
    : tooShort
      ? `你提供的 JD 只有 ${local.normalizedLength} 字（少于 120 字），以下结论基于同类岗位模板推断，请重点在面试中确认`
      : null;

  const audit = auditEvidence(analysisId, jdText, local.result.evidence);
  const card = buildCardFromExtraction(analysisId, local);
  const dilemmas = pickDilemmas(card, analysisId);

  const questionOutcome = await generateQuestions({
    jobTitle,
    gaps: card.missingInfo,
    hiddenGates: card.hiddenGates,
  });
  const questions = toReverseQuestions(analysisId, questionOutcome.value);

  // 状态语义（与 AGENTS.md 枚举一致）：
  //   succeeded → 所有结论均可在 JD 原文中定位
  //   partial   → 有内容无法定位（降级路径），或 LLM 调用失败后回退离线引擎
  //   offline   → 未配置 LLM_API_KEY，使用确定性离线引擎（这是设计内的正常路径）
  const offlineMode = llmMode() === 'offline';
  const status: Analysis['status'] = offlineMode
    ? 'succeeded'
    : questionOutcome.failureReason
      ? 'partial'
      : 'succeeded';

  const failureReason =
    audit.hallucinationCount > 0
      ? `有 ${audit.hallucinationCount} 条内容无法在 JD 原文中定位，已移出结论区并计入待验证项`
      : questionOutcome.failureReason;

  const analysis: Analysis = {
    id: analysisId,
    jobTitle,
    company,
    industry,
    businessLine,
    jdText,
    jdHash,
    sourceType: request.sourceType ?? (sample ? 'sample' : 'user_text'),
    status,
    degraded,
    degradedReason,
    engineVersion: ENGINE_VERSION,
    createdAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    failureReason,
  };

  const result: StoredResult = {
    analysis: { ...analysis, durationMs: Date.now() - startedAt },
    card,
    evidence: audit.evidence,
    questions,
    dilemmas,
    choices: [],
    hints: computeCounterHints(dilemmas, [], analysisId),
    report: null,
  };

  if (db.writable) {
    try {
      db.insertAnalysis(result, audit.dropped);
    } catch {
      db.writable = false;
      writeMemory(result);
    }
  } else {
    writeMemory(result);
  }
  memoryStore.set(`hash:${jdHash}`, result);
  return result;
}

export function currentMode(): 'llm' | 'offline' {
  return llmMode();
}
