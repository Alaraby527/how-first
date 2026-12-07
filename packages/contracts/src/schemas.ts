import { z } from 'zod';
import {
  ANALYSIS_SOURCE_TYPE,
  ANALYSIS_STATUS,
  COUNTER_HINT_TYPE,
  EVAL_TAGS,
  FEEDBACK_RATING,
  REPORT_VERDICT,
  REPORT_VERDICT_BY,
  SENSITIVITY,
} from './types.js';

export const evidenceSchema = z.object({
  id: z.string().min(1),
  analysisId: z.string().min(1),
  fieldRef: z.enum([
    'dailyWork',
    'deliverables',
    'hardGates',
    'hiddenGates',
    'emphasized',
    'missingInfo',
    'roleType',
  ]),
  quote: z.string(),
  claim: z.string().min(1),
  mentioned: z.boolean(),
  confidence: z.number().min(0).max(1),
});

export const realityCardSchema = z.object({
  analysisId: z.string().min(1),
  roleType: z.string().min(1),
  dailyWork: z.array(z.string()),
  deliverables: z.array(z.string()),
  hardGates: z.array(z.string()),
  hiddenGates: z.array(z.string()),
  emphasized: z.array(z.string()),
  missingInfo: z.array(z.string()),
});

export const analysisSchema = z.object({
  id: z.string().min(1),
  jobTitle: z.string(),
  company: z.string(),
  industry: z.string(),
  businessLine: z.string(),
  jdText: z.string(),
  jdHash: z.string().min(1),
  sourceType: z.enum(ANALYSIS_SOURCE_TYPE),
  status: z.enum(ANALYSIS_STATUS),
  degraded: z.boolean(),
  degradedReason: z.string().nullable(),
  engineVersion: z.string().min(1),
  createdAt: z.string(),
  durationMs: z.number().nonnegative(),
  failureReason: z.string().nullable(),
});

/** LLM 抽取结果的 schema：zod 校验失败即触发重试 → 仍失败转 partial（E3）。 */
export const extractionResultSchema = z.object({
  roleType: z.string().min(1),
  dailyWork: z.array(z.string()).min(1),
  deliverables: z.array(z.string()),
  hardGates: z.array(z.string()),
  hiddenGates: z.array(z.string()),
  emphasized: z.array(z.string()),
  missingInfo: z.array(z.string()),
  evidence: z
    .array(
      z.object({
        fieldRef: evidenceSchema.shape.fieldRef,
        quote: z.string(),
        claim: z.string().min(1),
        mentioned: z.boolean(),
        confidence: z.number().min(0).max(1).default(0.8),
      }),
    )
    .min(1),
});
export type ExtractionResult = z.infer<typeof extractionResultSchema>;

export const questionResultSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(1),
        targetsGapRef: z.string().min(1),
        badAnswerSignal: z.string().min(1),
        sensitivity: z.enum(SENSITIVITY),
      }),
    )
    .min(1),
});
export type QuestionResult = z.infer<typeof questionResultSchema>;

export const reverseQuestionSchema = z.object({
  id: z.string().min(1),
  analysisId: z.string().min(1),
  question: z.string().min(1),
  targetsGapRef: z.string(),
  badAnswerSignal: z.string().min(1),
  sensitivity: z.enum(SENSITIVITY),
  adopted: z.boolean(),
});

export const dilemmaSchema = z.object({
  id: z.string().min(1),
  analysisId: z.string().min(1),
  situation: z.string().min(1),
  optionA: z.string().min(1),
  optionB: z.string().min(1),
  tags: z.array(z.string()).min(1),
  generic: z.boolean(),
});

export const dilemmaChoiceSchema = z.object({
  id: z.string().min(1),
  dilemmaId: z.string().min(1),
  chosen: z.enum(['A', 'B']),
  chosenAt: z.string(),
});

export const counterHintSchema = z.object({
  id: z.string().min(1),
  analysisId: z.string().min(1),
  type: z.enum(COUNTER_HINT_TYPE),
  text: z.string().min(1),
  refs: z.array(z.string()),
});

export const exclusionReportSchema = z.object({
  id: z.string().min(1),
  analysisId: z.string().min(1),
  excluded: z.array(z.string()).min(1),
  reasons: z
    .array(z.object({ text: z.string().min(1), refs: z.array(z.string()) }))
    .min(2, '排除依据至少 2 条'),
  personalSignals: z.array(z.string()),
  unknowns: z.array(z.string()).min(1),
  verdict: z.enum(REPORT_VERDICT),
  verdictBy: z.enum(REPORT_VERDICT_BY),
  userNote: z.string(),
  createdAt: z.string(),
});

export const evalCaseSchema = z.object({
  id: z.string().min(1),
  jobTitle: z.string().min(1),
  jdText: z.string().min(1),
  tags: z.array(z.enum(EVAL_TAGS)).min(1),
  goldenNotes: z.string().min(1),
});

export const feedbackSchema = z.object({
  id: z.string().min(1),
  analysisId: z.string().min(1),
  fieldRef: z.string().min(1),
  rating: z.enum(FEEDBACK_RATING),
  comment: z.string(),
});

export const createAnalysisRequestSchema = z.object({
  jobTitle: z.string().min(1, '岗位名不能为空'),
  company: z.string().optional(),
  industry: z.string().optional(),
  businessLine: z.string().optional(),
  jdText: z.string(),
  sourceType: z.enum(ANALYSIS_SOURCE_TYPE).optional(),
  sampleId: z.string().optional(),
});

export const choiceRequestSchema = z.object({
  dilemmaId: z.string().min(1),
  chosen: z.enum(['A', 'B']),
});

export const reportRequestSchema = z.object({
  verdict: z.enum(REPORT_VERDICT),
  userNote: z.string().max(2000).optional(),
  excluded: z.array(z.string()).optional(),
});
