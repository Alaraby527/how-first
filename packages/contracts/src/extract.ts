import { verifyQuote } from './evidence.js';
import type { ExtractionResult } from './schemas.js';
import type { Evidence, FieldRef, RealityCard } from './types.js';

/**
 * 离线确定性引擎（degraded / 演示模式）。
 * 它不是"假数据"：它的每一条结论都来自 JD 原文的句子切分与关键词打分，
 * 因此同样满足铁律 1（每条结论必须能被 JD 原文证明）。
 */

const BUCKETS: Record<Exclude<FieldRef, 'roleType'>, string[]> = {
  dailyWork: ['负责', '参与', '主导', '推动', '跟进', '维护', '搭建', '梳理', '对接', '协调', '规划', '执行'],
  deliverables: ['输出', '撰写', '文档', '报告', '计划', '方案', '分析', '复盘', 'prd', '材料', '预警', '页面'],
  hardGates: ['本科', '硕士', '学历', '专业', '届', '年经验', '应届'],
  hiddenGates: ['抗压', '快节奏', '主动', 'owner', '从0到1', '出差', '轮岗', '驻厂', '加班', '多任务', '同时推进'],
  emphasized: ['优先', '必须', '熟练', '能力', '敏感', '意识', '热情'],
  missingInfo: [],
};

const GAP_LIBRARY: Array<{ need: string[]; claim: string }> = [
  {
    need: ['汇报', '上级', 'leader', '团队规模', '组织'],
    claim: 'JD 没有说明汇报对象与团队规模，这直接决定你每天被谁推动、能不能拿到支持',
  },
  {
    need: ['加班', '工作强度', '作息', '弹性', '节奏', '驻厂', '出差', '轮岗'],
    claim: 'JD 没有说明真实工作强度与作息，这通常与描述给人的印象差距最大',
  },
  {
    need: ['考核', '绩效', 'kpi', 'okr', '晋升', '转正'],
    claim: 'JD 没有说明考核方式与转正标准，这决定你入职后按什么被评价',
  },
  {
    need: ['协作', '跨部门', '对接', '协同', '沟通'],
    claim: 'JD 没有说明协作方与冲突处理方式，这决定你每天要花多少时间在推动别人上',
  },
  {
    need: ['成长', '培训', '带教', 'mentor', '轮岗'],
    claim: 'JD 没有说明带教与成长路径，这决定前半年你是自学还是有人带',
  },
];

const ROLE_KEYWORDS: Array<{ keys: string[]; role: string }> = [
  { keys: ['产品', 'prd', '需求', '增长'], role: '做需求与方案的产品型角色' },
  { keys: ['市场', '品牌', '营销', '传播', '投放'], role: '做品牌传播与活动落地的市场型角色' },
  { keys: ['供应链', '采购', '库存', '物料', '计划'], role: '做计划、采购与库存的供应链型角色' },
  { keys: ['运营', '内容', '社群', '用户'], role: '做用户与内容运营的执行型角色' },
  { keys: ['研发', '开发', '算法', '工程师', '技术'], role: '写代码交付系统的技术型角色' },
  { keys: ['销售', '客户', '商机', '渠道'], role: '背指标、跑客户的销售型角色' },
];

const BENEFIT_WORDS = ['六险一金', '五险一金', '福利', '免费', '体检', '年假', '健身房', '下午茶', '班车', '节日', '内购', '补贴', '旅游', '调薪', '宿舍'];

/** 按换行与中文标点切句，保留原文片段用于 quote。 */
export function splitSentences(jdText: string): string[] {
  return jdText
    .split(/[\n\r]+/)
    .flatMap((line) => line.split(/(?<=[。；！？])/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
}

function score(sentence: string, keywords: string[]): number {
  const lower = sentence.toLowerCase();
  return keywords.reduce((acc, kw) => (lower.includes(kw.toLowerCase()) ? acc + 1 : acc), 0);
}

function topSentences(sentences: string[], keywords: string[], limit: number): string[] {
  return sentences
    .map((sentence) => ({ sentence, score: score(sentence, keywords) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.sentence.length - b.sentence.length)
    .slice(0, limit)
    .map((item) => item.sentence);
}

function detectRole(jobTitle: string, jdText: string): string {
  const haystack = `${jobTitle} ${jdText}`.toLowerCase();
  const hit = ROLE_KEYWORDS.find((entry) => entry.keys.some((key) => haystack.includes(key)));
  return hit ? hit.role : '通用执行型角色（JD 未明确业务角色）';
}

function isBenefitLine(sentence: string): boolean {
  return score(sentence, BENEFIT_WORDS) > 0 && score(sentence, BUCKETS.dailyWork) === 0;
}

function claimFor(fieldRef: Exclude<FieldRef, 'roleType'>, sentence: string): string {
  const cleaned = sentence.replace(/^\d+\s*[.、)）]\s*/, '').replace(/[。；]$/, '').trim();
  switch (fieldRef) {
    case 'dailyWork':
      return `日常要做的：${cleaned}`;
    case 'deliverables':
      return `交付物：${cleaned}`;
    case 'hardGates':
      return `硬门槛：${cleaned}`;
    case 'hiddenGates':
      return `隐性筛选信号：${cleaned}（JD 用它筛人，而不是写在工作内容里）`;
    case 'emphasized':
      return `被反复强调：${cleaned}`;
    case 'missingInfo':
      return cleaned;
    default:
      return cleaned;
  }
}

export interface LocalExtraction {
  result: ExtractionResult;
  /** 归一化后的 JD 字符数，用于 degraded 判定与展示。 */
  normalizedLength: number;
  /** 是否识别的职责句为 0。 */
  noDutySentence: boolean;
}

/**
 * 从 JD 抽取岗位实况卡（离线）。limitPerField 控制每个字段的条目上限。
 */
export function extractLocally(jobTitle: string, jdText: string): LocalExtraction {
  const sentences = splitSentences(jdText).filter((s) => !isBenefitLine(s));
  const normalizedLength = jdText.replace(/\s/g, '').length;
  const noDutySentence = topSentences(sentences, BUCKETS.dailyWork, 1).length === 0;

  const picks: Record<Exclude<FieldRef, 'roleType' | 'missingInfo'>, string[]> = {
    dailyWork: topSentences(sentences, BUCKETS.dailyWork, 4),
    deliverables: topSentences(sentences, BUCKETS.deliverables, 3),
    hardGates: topSentences(sentences, BUCKETS.hardGates, 3),
    hiddenGates: topSentences(sentences, BUCKETS.hiddenGates, 3),
    emphasized: topSentences(sentences, BUCKETS.emphasized, 3),
  };

  const wholeNormalized = jdText.toLowerCase();
  const missingInfo: string[] = [];
  const missingEvidence: ExtractionResult['evidence'] = [];

  if (noDutySentence) {
    missingInfo.push('这份 JD 只写了待遇与要求，没有写具体工作内容——这本身就是一个需要当面问清的信号');
  }
  for (const gap of GAP_LIBRARY) {
    const mentioned = gap.need.some((need) => wholeNormalized.includes(need));
    if (!mentioned) {
      missingInfo.push(gap.claim);
      missingEvidence.push({
        fieldRef: 'missingInfo',
        quote: '',
        claim: gap.claim,
        mentioned: false,
        confidence: 0.6,
      });
    }
  }

  const evidence: ExtractionResult['evidence'] = [];
  const pushField = (fieldRef: Exclude<FieldRef, 'roleType' | 'missingInfo'>, claims: string[]) => {
    for (const sentence of picks[fieldRef]) {
      evidence.push({
        fieldRef,
        quote: sentence,
        claim: claimFor(fieldRef, sentence),
        mentioned: true,
        confidence: 0.85,
      });
    }
    return claims;
  };

  const dailyWork = pushField(
    'dailyWork',
    picks.dailyWork.map((s) => claimFor('dailyWork', s)),
  );
  const deliverables = pushField(
    'deliverables',
    picks.deliverables.map((s) => claimFor('deliverables', s)),
  );
  const hardGates = pushField(
    'hardGates',
    picks.hardGates.map((s) => claimFor('hardGates', s)),
  );
  const hiddenGates = pushField(
    'hiddenGates',
    picks.hiddenGates.map((s) => claimFor('hiddenGates', s)),
  );
  const emphasized = pushField(
    'emphasized',
    picks.emphasized.map((s) => claimFor('emphasized', s)),
  );

  const roleType = detectRole(jobTitle, jdText);

  const result: ExtractionResult = {
    roleType,
    dailyWork: dailyWork.length ? dailyWork : ['JD 未描述日常工作内容'],
    deliverables,
    hardGates,
    hiddenGates,
    emphasized,
    missingInfo,
    evidence: [...evidence, ...missingEvidence],
  };

  return { result, normalizedLength, noDutySentence };
}

/** 依据 fieldRef 把 evidence 组装成实况卡。 */
export function buildCardFromExtraction(analysisId: string, extraction: LocalExtraction): RealityCard {
  const { result } = extraction;
  return {
    analysisId,
    roleType: result.roleType,
    dailyWork: result.dailyWork,
    deliverables: result.deliverables,
    hardGates: result.hardGates,
    hiddenGates: result.hiddenGates,
    emphasized: result.emphasized,
    missingInfo: result.missingInfo,
  };
}

/** 证据校验（服务端，不调 LLM）：铁律 1 与 E5 的执行点。 */
export interface EvidenceAudit {
  evidence: Evidence[];
  /** 应当从结论区移除的条目（溯源失败且未标未提及）。 */
  dropped: Evidence[];
  traceableCount: number;
  hallucinationCount: number;
  total: number;
}

export function auditEvidence(
  analysisId: string,
  jdText: string,
  candidates: ExtractionResult['evidence'],
): EvidenceAudit {
  const kept: Evidence[] = [];
  const dropped: Evidence[] = [];
  let traceableCount = 0;
  let hallucinationCount = 0;

  candidates.forEach((candidate, index) => {
    const verified = verifyQuote(candidate.quote, jdText);
    const base: Evidence = {
      id: `${analysisId}-ev-${index + 1}`,
      analysisId,
      fieldRef: candidate.fieldRef,
      quote: verified.verified ? verified.matchedText : candidate.quote,
      claim: candidate.claim,
      mentioned: verified.verified ? true : candidate.mentioned === false ? false : true,
      confidence: candidate.confidence,
    };

    if (verified.verified) {
      traceableCount += 1;
      kept.push(base);
      return;
    }
    if (candidate.mentioned === false) {
      // JD 未提及：合法，但只能出现在「待验证项」。
      kept.push({ ...base, mentioned: false, confidence: Math.min(base.confidence, 0.6) });
      return;
    }
    // 声称有依据却定位失败 → 幻觉，移出结论区。
    hallucinationCount += 1;
    dropped.push({ ...base, mentioned: false });
  });

  return {
    evidence: kept,
    dropped,
    traceableCount,
    hallucinationCount,
    total: candidates.length,
  };
}
