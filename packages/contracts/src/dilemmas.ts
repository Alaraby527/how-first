import type { CounterHint, Dilemma, DilemmaChoice, DilemmaDimension, RealityCard } from './types.js';

/**
 * 场景取舍（R5）。两难必须来自"这份工作里真实存在的取舍"，
 * 而不是人格测验：所有选项都合理，只有用户自己知道自己更受不了哪一边。
 */

export interface DilemmaTemplate {
  dimension: DilemmaDimension;
  situation: string;
  optionA: string;
  optionB: string;
  /** 该两难在这类工作里成立的信号词。 */
  signals: string[];
}

export const DILEMMA_TEMPLATES: DilemmaTemplate[] = [
  {
    dimension: 'delivery_pace',
    situation: '方案已经跟三个部门对齐，上线前一天业务方临时要求改核心逻辑，明天就要交付。',
    optionA: '先按期上线，把改动排进下一版，接受这一版带着已知缺陷发布。',
    optionB: '坚持改完再上，向上争取延期，接受被质疑交付节奏慢。',
    signals: ['快节奏', '同时推进', '上线', '迭代', '敏捷'],
  },
  {
    dimension: 'risk_tolerance',
    situation: '你要为一个新方向定目标。数据只能支持"稳妥但平庸"的方案，而团队想要一个更冒险的更高目标。',
    optionA: '按数据定一个能达成的目标，先拿到确定性。',
    optionB: '接下更高目标，接受可能完不成、但上限更高的结果。',
    signals: ['从0到1', '增长', '目标', '创新', '突破'],
  },
  {
    dimension: 'cross_collaboration',
    situation: '研发认为你的需求不合理并当众反驳，而你的上级在场。',
    optionA: '当场把分歧讲清楚，用数据争到底，哪怕气氛紧张。',
    optionB: '先接下来，会后单独找研发对齐，避免公开冲突。',
    signals: ['沟通', '协调', '跨部门', '对接', '协作'],
  },
  {
    dimension: 'delivery_pace',
    situation: '一个不属于你职责范围、但会影响你项目进度的问题出现了，没人主动认领。',
    optionA: '自己接下来处理，先把事推动起来。',
    optionB: '按流程上报，等明确的责任人出现再推进。',
    signals: ['推动', '落地', 'owner', '主动', '协同'],
  },
  {
    dimension: 'risk_tolerance',
    situation: '你的方案被上级否掉了，理由是他更喜欢另一个做法，但你认为自己的方案更对。',
    optionA: '按上级的方案执行，保留意见，把精力放在执行质量上。',
    optionB: '再准备一轮材料去说服他，哪怕要占用额外时间。',
    signals: ['汇报', '上级', '负责', '主导'],
  },
  {
    dimension: 'cross_collaboration',
    situation: '供应商或合作方连续两次延期，再拖下去要影响你的交付，而对方态度很好。',
    optionA: '直接升级到对方上级，用压力换确定性。',
    optionB: '继续配合协调，用时间换关系，接受交付风险。',
    signals: ['供应商', '客户', '合作', '交期', '外部'],
  },
];

/** 通用兜底场景池（E10：LLM 生成不足时补齐，界面上会标「通用」）。 */
export const GENERIC_DILEMMA_TEMPLATES = DILEMMA_TEMPLATES.slice(0, 3);

export function pickDilemmas(card: RealityCard, seed: string, limit = 3): Dilemma[] {
  const haystack = [
    card.roleType,
    ...card.dailyWork,
    ...card.deliverables,
    ...card.hiddenGates,
    ...card.emphasized,
  ]
    .join(' ')
    .toLowerCase();

  const scored = DILEMMA_TEMPLATES.map((template, index) => ({
    template,
    score: template.signals.reduce((acc, signal) => (haystack.includes(signal.toLowerCase()) ? acc + 1 : acc), 0),
    index,
  }));

  const matched = scored.filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);
  const chosen = matched.slice(0, limit).map((item) => item.template);
  const seenDimensions = new Set(chosen.map((template) => template.dimension));

  // 优先保证三个维度各有一道，不足的用通用池补齐并标记 generic。
  for (const template of DILEMMA_TEMPLATES) {
    if (chosen.length >= limit) break;
    if (seenDimensions.has(template.dimension)) continue;
    if (chosen.some((c) => c.situation === template.situation)) continue;
    chosen.push(template);
    seenDimensions.add(template.dimension);
  }
  for (const template of GENERIC_DILEMMA_TEMPLATES) {
    if (chosen.length >= limit) break;
    if (chosen.some((c) => c.situation === template.situation)) continue;
    chosen.push(template);
  }

  return chosen.slice(0, limit).map((template, index) => ({
    id: `${seed}-dl-${index + 1}`,
    analysisId: seed,
    situation: template.situation,
    optionA: template.optionA,
    optionB: template.optionB,
    tags: [template.dimension],
    generic: !matched.some((m) => m.template.situation === template.situation),
  }));
}

const DIMENSION_MEANING: Record<DilemmaDimension, string> = {
  delivery_pace: '交付节奏',
  risk_tolerance: '风险偏好',
  cross_collaboration: '冲突处理方式',
};

/**
 * 反证提示：先用规则查矛盾（不调 LLM），无矛盾时给盲点提示。
 * 铁律：不评分、不给标准答案。
 */
export function computeCounterHints(
  dilemmas: Dilemma[],
  choices: DilemmaChoice[],
  seed: string,
): CounterHint[] {
  const hints: CounterHint[] = [];
  const byDimension = new Map<string, Array<{ dilemma: Dilemma; choice: DilemmaChoice }>>();

  for (const choice of choices) {
    const dilemma = dilemmas.find((d) => d.id === choice.dilemmaId);
    if (!dilemma) continue;
    for (const tag of dilemma.tags) {
      const list = byDimension.get(tag) ?? [];
      list.push({ dilemma, choice });
      byDimension.set(tag, list);
    }
  }

  let index = 0;
  for (const [dimension, items] of byDimension) {
    if (items.length < 2) continue;
    const picks = new Set(items.map((item) => item.choice.chosen));
    if (picks.size > 1) {
      const label = DIMENSION_MEANING[dimension as DilemmaDimension] ?? dimension;
      hints.push({
        id: `${seed}-hint-${(index += 1)}`,
        analysisId: seed,
        type: 'contradiction',
        text: `你在「${label}」上选了两次不同的答案。这不是错，但说明这条并不是你想象中那么确定——它更像取决于当时的心情或团队氛围，值得在面试里再问一遍。`,
        refs: items.map((item) => item.choice.id),
      });
    } else {
      const first = items[0]!;
      const label = DIMENSION_MEANING[dimension as DilemmaDimension] ?? dimension;
      const picked = first.choice.chosen === 'A' ? first.dilemma.optionA : first.dilemma.optionB;
      hints.push({
        id: `${seed}-hint-${(index += 1)}`,
        analysisId: seed,
        type: 'blind_spot',
        text: `你在「${label}」上稳定地选择了同一边（${picked.slice(0, 24)}…）。这是很明确的信号，但要警惕：真实工作里这一点往往由你的直属上级决定，而不是由你选。可以在面试里确认对方是什么风格。`,
        refs: [first.choice.id],
      });
    }
  }

  if (hints.length === 0) {
    hints.push({
      id: `${seed}-hint-1`,
      analysisId: seed,
      type: 'blind_spot',
      text: '你还没做完取舍题。先把三个场景选完，才会出现针对你自己的反证提示。',
      refs: [],
    });
  }
  return hints;
}
