import { z } from 'zod';

/**
 * 四类人群调研（PRD 前的定位调研）。
 * 目的：不是问"你属于哪一类"，而是同时收集【自我认知】与【可验证行为】，用两者交叉判定真实分布。
 * 自我认知可以被社会赞许性污染，行为不能。
 */

/** 四类人群（用户原话的四类，编号固定，禁止改语义） */
export const AUDIENCE_CLASSES = [
  {
    id: 'C1',
    label: '不知道自己专业能干嘛',
    detail: '对岗位种类完全不了解，说不出任何具体岗位名',
  },
  {
    id: 'C2',
    label: '知道有哪些岗位，但不知道具体是干嘛的',
    detail: '能说出 1-3 个岗位名，但说不清每天在做什么',
  },
  {
    id: 'C3',
    label: '明确不喜欢本专业、想转行，但不知道别的行业有什么岗位',
    detail: '已有排斥对象，缺的是可替代选项',
  },
  {
    id: 'C4',
    label: '有探索意识，但不知道从哪里开始、该做什么',
    detail: '动机不缺，缺的是第一步动作',
  },
] as const;

export type AudienceClass = (typeof AUDIENCE_CLASSES)[number]['id'];

export const surveyResponseSchema = z.object({
  /** 客户端或录入人生成，用于去重 */
  id: z.string().min(1),
  createdAt: z.string(),
  /** 渠道：wechat / qq / xiaohongshu / offline / class / other */
  channel: z.string().default('other'),
  /** 是否本校（西浦/苏州本地与否只作分层，不做筛选） */
  school: z.string().default(''),
  /** 年级：大一~大四 / 研究生 / 已毕业 */
  grade: z.string().default(''),
  /** 专业大类，自由文本，用于看"冷门专业"占比 */
  major: z.string().default(''),

  /** Q1 自我认知：你现在最像哪一种 */
  selfClass: z.enum(['C1', 'C2', 'C3', 'C4']),
  /** Q2 无提示回忆：不看任何列表，说出你能想到的岗位名（原始文本，不限制个数） */
  recallJobsRaw: z.string().default(''),
  /** Q3 行为证据：过去 3 个月为"了解某个岗位"实际做过的动作（多选） */
  actions: z.array(z.string()).default([]),
  /** Q4 主观信心 1-5 */
  confidence: z.number().int().min(1).max(5),
  /** Q5 最想知道的一条信息（自由文本，用来反向校验我们做的字段对不对） */
  wantToKnow: z.string().default(''),
});

export type SurveyResponse = z.infer<typeof surveyResponseSchema>;

export const SURVEY_ACTION_OPTIONS = [
  '问过学长学姐/老师',
  '搜过岗位介绍或 JD',
  '看过招聘软件上的岗位',
  '找过实习或兼职 JD 并投递',
  '参加过宣讲会/招聘会',
  '做过职业测评',
  '什么都没做过',
] as const;

export interface SurveyCoding {
  /** 完全无提示时能回忆出的岗位名个数 */
  recallCount: number;
  /** 行为强度分：做过的高价值动作数（"什么都没做过"不计分） */
  actionScore: number;
  /** 四类判定：行为是否支持他的自我归类 */
  behavioralClass: AudienceClass;
  /** 自我认知与行为是否矛盾 */
  conflicting: boolean;
}

const HIGH_VALUE_ACTIONS = new Set([
  '问过学长学姐/老师',
  '搜过岗位介绍或 JD',
  '看过招聘软件上的岗位',
  '找过实习或兼职 JD 并投递',
  '参加过宣讲会/招聘会',
  '做过职业测评',
]);

/** 从原始回忆文本里数出岗位名个数（按中英文标点与换行切分，纯标点与"不知道"不计）。 */
const NOISE_TOKENS = new Set(['不知道', '不清楚', '没有', '无', '暂无', '想不起来', '说不上来', '？', '?']);

export function countRecalledJobs(raw: string): number {
  return raw
    .split(/[\s,，、;；/|\n\r]+/)
    .map((token) => token.replace(/^[。，、；：！？.\s《》"'（）()]+|[。，、；：！？.\s《》"'（）()]+$/g, ''))
    .filter((token) => token.length >= 2)
    .filter((token) => !NOISE_TOKENS.has(token))
    .length;
}

export function codeSurveyResponse(response: SurveyResponse): SurveyCoding {
  const recallCount = countRecalledJobs(response.recallJobsRaw);
  const actionScore = response.actions.filter((action) => HIGH_VALUE_ACTIONS.has(action)).length;
  const didNothing = response.actions.includes('什么都没做过') || actionScore === 0;

  let behavioralClass: AudienceClass;
  if (response.selfClass === 'C3') {
    // 想转行的人，行为层看他有没有真的去看别的行业
    behavioralClass = actionScore >= 2 ? 'C4' : 'C3';
  } else if (recallCount === 0) {
    behavioralClass = 'C1';
  } else if (recallCount <= 3 && actionScore <= 1) {
    behavioralClass = 'C2';
  } else if (actionScore >= 2) {
    behavioralClass = 'C4';
  } else {
    behavioralClass = 'C2';
  }

  const conflicting =
    (response.selfClass === 'C4' && didNothing) ||
    (response.selfClass === 'C1' && recallCount >= 4) ||
    (response.selfClass === 'C2' && recallCount === 0);

  return { recallCount, actionScore, behavioralClass, conflicting };
}

export interface SurveyTally {
  total: number;
  bySelfClass: Record<AudienceClass, number>;
  byBehavioralClass: Record<AudienceClass, number>;
  byChannel: Record<string, number>;
  conflictingCount: number;
  averageConfidence: number;
  topWantToKnow: Array<{ text: string; count: number }>;
  /** 结论：行为证据口径下的最大群体 */
  dominantByBehavior: AudienceClass | null;
  /** 结论：自我认知口径下的最大群体 */
  dominantBySelf: AudienceClass | null;
  /** 两个口径是否给出同一个答案（决定 MVP 主攻人群是否稳） */
 口径一致: boolean;
}

export function tallySurvey(responses: SurveyResponse[]): SurveyTally {
  const empty = (): Record<AudienceClass, number> => ({ C1: 0, C2: 0, C3: 0, C4: 0 });
  const bySelfClass = empty();
  const byBehavioralClass = empty();
  const byChannel: Record<string, number> = {};
  const wantCount = new Map<string, number>();
  let conflictingCount = 0;
  let confidenceSum = 0;

  for (const response of responses) {
    const coding = codeSurveyResponse(response);
    bySelfClass[response.selfClass] += 1;
    byBehavioralClass[coding.behavioralClass] += 1;
    byChannel[response.channel] = (byChannel[response.channel] ?? 0) + 1;
    confidenceSum += response.confidence;
    if (coding.conflicting) conflictingCount += 1;
    const want = response.wantToKnow.trim();
    if (want.length > 0) wantCount.set(want, (wantCount.get(want) ?? 0) + 1);
  }

  const topBy = (record: Record<AudienceClass, number>): AudienceClass | null => {
    let best: AudienceClass | null = null;
    let bestValue = 0;
    for (const key of ['C1', 'C2', 'C3', 'C4'] as AudienceClass[]) {
      if (record[key] > bestValue) {
        best = key;
        bestValue = record[key];
      }
    }
    return best;
  };

  const dominantByBehavior = topBy(byBehavioralClass);
  const dominantBySelf = topBy(bySelfClass);

  return {
    total: responses.length,
    bySelfClass,
    byBehavioralClass,
    byChannel,
    conflictingCount,
    averageConfidence: responses.length === 0 ? 0 : Number((confidenceSum / responses.length).toFixed(2)),
    topWantToKnow: [...wantCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([text, count]) => ({ text, count })),
    dominantByBehavior,
    dominantBySelf,
    口径一致: dominantByBehavior !== null && dominantByBehavior === dominantBySelf,
  };
}
