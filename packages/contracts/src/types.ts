/**
 * 职得辩 — 跨端契约类型。
 * 字段名与 AGENTS.md 第 3 节逐字一致，禁止在别处重复定义。
 */

export const ANALYSIS_STATUS = ['pending', 'running', 'succeeded', 'partial', 'failed'] as const;
export type AnalysisStatus = (typeof ANALYSIS_STATUS)[number];

export const ANALYSIS_SOURCE_TYPE = ['sample', 'user_text', 'user_upload'] as const;
export type AnalysisSourceType = (typeof ANALYSIS_SOURCE_TYPE)[number];

export const REPORT_VERDICT = ['excluded', 'not_excluded', 'undecided'] as const;
export type ReportVerdict = (typeof REPORT_VERDICT)[number];

/** 只允许 'user'：AI 不得代表用户下结论。 */
export const REPORT_VERDICT_BY = ['user'] as const;
export type ReportVerdictBy = (typeof REPORT_VERDICT_BY)[number];

export const SENSITIVITY = ['safe', 'caution'] as const;
export type Sensitivity = (typeof SENSITIVITY)[number];

export const COUNTER_HINT_TYPE = ['contradiction', 'blind_spot'] as const;
export type CounterHintType = (typeof COUNTER_HINT_TYPE)[number];

export const FEEDBACK_RATING = ['useful', 'wrong', 'already_knew', 'surprising'] as const;
export type FeedbackRating = (typeof FEEDBACK_RATING)[number];

export const EVAL_TAGS = [
  'normal',
  'extreme_short',
  'pure_slogan',
  'no_duties',
  'mixed_language',
  'jargon_heavy',
] as const;
export type EvalTag = (typeof EVAL_TAGS)[number];

/** 结论条目归属：指向 RealityCard 的哪个字段。 */
export type FieldRef =
  | 'dailyWork'
  | 'deliverables'
  | 'hardGates'
  | 'hiddenGates'
  | 'emphasized'
  | 'missingInfo'
  | 'roleType';

export interface Evidence {
  id: string;
  analysisId: string;
  fieldRef: FieldRef;
  /** JD 原文片段（必须能在 jdText 中定位，否则不得进入结论区）。 */
  quote: string;
  /** 结论句。 */
  claim: string;
  /** false 表示 JD 未提及（只能出现在「待验证项」）。 */
  mentioned: boolean;
  /** 0~1。 */
  confidence: number;
}

export interface RealityCard {
  analysisId: string;
  roleType: string;
  dailyWork: string[];
  deliverables: string[];
  hardGates: string[];
  hiddenGates: string[];
  emphasized: string[];
  missingInfo: string[];
}

export interface Analysis {
  id: string;
  jobTitle: string;
  company: string;
  industry: string;
  businessLine: string;
  jdText: string;
  jdHash: string;
  sourceType: AnalysisSourceType;
  status: AnalysisStatus;
  degraded: boolean;
  degradedReason: string | null;
  engineVersion: string;
  createdAt: string;
  durationMs: number;
  /** 部分失败时的用户可见原因。 */
  failureReason: string | null;
}

export interface ReverseQuestion {
  id: string;
  analysisId: string;
  question: string;
  /** 这个问题在为哪条「缺失信息 / 隐性门槛」取证。 */
  targetsGapRef: string;
  /** 听到什么样的回答，说明这条不适合我。 */
  badAnswerSignal: string;
  sensitivity: Sensitivity;
  adopted: boolean;
}

export const DILEMMA_DIMENSIONS = ['delivery_pace', 'risk_tolerance', 'cross_collaboration'] as const;
export type DilemmaDimension = (typeof DILEMMA_DIMENSIONS)[number];

export interface Dilemma {
  id: string;
  analysisId: string;
  situation: string;
  optionA: string;
  optionB: string;
  /** 取值包含 DilemmaDimension 之一，外加主题标签。 */
  tags: string[];
  /** 该场景是通用兜底场景还是从 JD 反推出来的。 */
  generic: boolean;
}

export interface DilemmaChoice {
  id: string;
  dilemmaId: string;
  chosen: 'A' | 'B';
  chosenAt: string;
}

export interface CounterHint {
  id: string;
  analysisId: string;
  type: CounterHintType;
  text: string;
  refs: string[];
}

export interface ReportReason {
  text: string;
  /** 依据来源：证据 id、用户选择 id 或 'user_note'。 */
  refs: string[];
}

export interface ExclusionReport {
  id: string;
  analysisId: string;
  excluded: string[];
  reasons: ReportReason[];
  personalSignals: string[];
  unknowns: string[];
  verdict: ReportVerdict;
  verdictBy: ReportVerdictBy;
  userNote: string;
  createdAt: string;
}

export interface EvalCase {
  id: string;
  jobTitle: string;
  jdText: string;
  tags: EvalTag[];
  goldenNotes: string;
}

export interface EvalRun {
  id: string;
  engineVersion: string;
  caseCount: number;
  traceRate: number;
  hallucinationRate: number;
  degradeRate: number;
  p95DurationMs: number;
  ranAt: string;
}

export interface FeedbackItem {
  id: string;
  analysisId: string;
  fieldRef: string;
  rating: FeedbackRating;
  comment: string;
}

export interface SampleHost {
  id: string;
  jobTitle: string;
  company: string;
  industry: string;
  businessLine: string;
  jdText: string;
  displayOrder: number;
}

/** 一次分析的完整聚合，API 的全部读取端点都返回这个形状。 */
export interface AnalysisResult {
  analysis: Analysis;
  card: RealityCard;
  evidence: Evidence[];
  questions: ReverseQuestion[];
  dilemmas: Dilemma[];
  choices: DilemmaChoice[];
  hints: CounterHint[];
  report: ExclusionReport | null;
}

export interface CreateAnalysisRequest {
  jobTitle: string;
  company?: string;
  industry?: string;
  businessLine?: string;
  jdText: string;
  sourceType?: AnalysisSourceType;
  sampleId?: string;
}

export interface HealthResponse {
  ok: boolean;
  mode: 'llm' | 'offline';
  engineVersion: string;
  dbWritable: boolean;
}
