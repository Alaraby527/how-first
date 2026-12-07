import type { QuestionResult } from './schemas.js';
import type { ReverseQuestion } from './types.js';
import { V1_QUESTION } from './prompt.js';

/**
 * 面试反问生成（R3）。
 * 关键不在"问得漂亮"，而在每个问题都带 badAnswerSignal：
 * 听到什么样的回答，就说明这条不适合我。
 */

const QUESTION_PATTERNS: Array<{ need: string[]; question: string; bad: string; sensitivity: 'safe' | 'caution' }> = [
  {
    need: ['汇报', '上级', 'leader', '团队规模', '组织'],
    question: '这个岗位在日常工作里主要向谁汇报？团队现在大概多少人，我在其中负责哪一块？',
    bad: '如果对方说不清汇报关系，或团队只有你一个人扛这块业务，说明你入职后可能没有支持也没有边界。',
    sensitivity: 'safe',
  },
  {
    need: ['加班', '工作强度', '作息', '弹性', '节奏', '驻厂', '出差', '轮岗'],
    question: '这个岗位最忙的时候大概是什么节奏？比如上一个季度，团队平均的加班情况是怎样的？',
    bad: '如果对方用「看项目」回避具体数字，或直接说「我们这里都很拼」，请按最忙的版本去预期。',
    sensitivity: 'caution',
  },
  {
    need: ['考核', '绩效', 'kpi', 'okr', '晋升', '转正'],
    question: '这个岗位入职后按什么被评价？试用期转正主要看哪一两件事？',
    bad: '如果对方只说「综合表现」，说明评价标准不透明，你会在半年后才发现自己被按什么标准衡量。',
    sensitivity: 'safe',
  },
  {
    need: ['协作', '跨部门', '对接', '协同', '沟通'],
    question: '这个岗位每天打交道最多的部门是哪个？如果两边意见不一致，通常怎么解决？',
    bad: '如果答案是「靠自己推动」，说明这份工作的很大一部分精力会花在说服别人，而不是做专业本身。',
    sensitivity: 'safe',
  },
  {
    need: ['成长', '培训', '带教', 'mentor', '轮岗'],
    question: '如果我入职，前三个月会有人带我吗？带我的人大概会投入多少时间？',
    bad: '如果对方说「大家都是自学成长」，说明成长速度完全取决于你自己摸索。',
    sensitivity: 'safe',
  },
  {
    need: ['缺失', '未提及', '没有说明'],
    question: 'JD 里没有写到的一个问题：这个岗位过去一年最大的变化是什么？为什么会变？',
    bad: '如果对方说「业务方向调整过好几次」，说明这个岗位的职责可能还在漂移，你需要确认进来之后做什么。',
    sensitivity: 'caution',
  },
];

const FALLBACK = {
  question: '如果我入职，你觉得最能判断我做得好的信号是什么？',
  badAnswerSignal: '如果对方答不出具体信号，说明这个岗位的成功标准还没有被定义清楚。',
  sensitivity: 'safe' as const,
};

/** 离线生成（degraded / 演示模式）。输入是缺失信息清单与隐性门槛。 */
export function buildQuestionsLocally(gaps: string[], hiddenGates: string[], limit = 5): QuestionResult {
  const haystack = [...gaps, ...hiddenGates].join(' ').toLowerCase();
  const picked: QuestionResult['questions'] = [];

  for (const pattern of QUESTION_PATTERNS) {
    if (picked.length >= limit) break;
    const hit = pattern.need.some((need) => haystack.includes(need.toLowerCase()));
    if (!hit) continue;
    picked.push({
      question: pattern.question,
      targetsGapRef: gaps.find((gap) => pattern.need.some((need) => gap.toLowerCase().includes(need.toLowerCase()))) ?? pattern.need[0]!,
      badAnswerSignal: pattern.bad,
      sensitivity: pattern.sensitivity,
    });
  }

  // 缺失信息不足时，用通用问题补齐，保证最低 3 个（E10 同源策略）。
  for (const pattern of QUESTION_PATTERNS) {
    if (picked.length >= Math.min(3, limit)) break;
    if (picked.some((q) => q.question === pattern.question)) continue;
    picked.push({
      question: pattern.question,
      targetsGapRef: gaps[0] ?? '通用：JD 未写明但决定体验的信息',
      badAnswerSignal: pattern.bad,
      sensitivity: pattern.sensitivity,
    });
  }
  if (picked.length === 0) {
    picked.push({ ...FALLBACK, targetsGapRef: gaps[0] ?? '通用' });
  }
  return { questions: picked.slice(0, limit) };
}

export function toReverseQuestions(
  analysisId: string,
  result: QuestionResult,
): ReverseQuestion[] {
  return result.questions.map((item, index) => ({
    id: `${analysisId}-q-${index + 1}`,
    analysisId,
    question: item.question,
    targetsGapRef: item.targetsGapRef,
    badAnswerSignal: item.badAnswerSignal,
    sensitivity: item.sensitivity,
    adopted: false,
  }));
}

export const QUESTION_ENGINE_VERSION = V1_QUESTION;
