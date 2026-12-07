import { V1_EXTRACT } from './prompt.js';
import type {
  CounterHint,
  Dilemma,
  DilemmaChoice,
  DilemmaDimension,
  Evidence,
  ExclusionReport,
  RealityCard,
  ReportReason,
  ReportVerdict,
} from './types.js';

/**
 * 排除报告（R4）：本产品唯一的"交付物"。
 * 铁律 4：verdict 只能由用户操作写入，verdictBy 恒为 'user'。
 */

export interface ReportInput {
  analysisId: string;
  card: RealityCard;
  evidence: Evidence[];
  dilemmas: Dilemma[];
  choices: DilemmaChoice[];
  hints: CounterHint[];
  verdict: ReportVerdict;
  userNote: string;
  now?: string;
}

const SIGNAL_MEANING: Record<DilemmaDimension, { label: string; a: string; b: string }> = {
  delivery_pace: {
    label: '交付节奏',
    a: '你更愿意按期交付、接受带缺陷上线，说明你能忍受"不完美但先跑起来"',
    b: '你更愿意争取延期把事做对，说明你受不了"明知有问题还发出去"',
  },
  risk_tolerance: {
    label: '目标与风险',
    a: '你偏好稳妥、可量化的目标，说明"高不确定 + 高上限"的叙事打动不了你',
    b: '你愿意接下更高目标，说明确定性对你的吸引力弱于成长空间',
  },
  cross_collaboration: {
    label: '冲突处理方式',
    a: '你倾向当场把分歧讲清楚，说明"表面和气、会后再说"的环境会让你难受',
    b: '你倾向会后单独对齐，说明高频公开对峙的环境会持续消耗你',
  },
};

function choiceRefsOf(choices: DilemmaChoice[]): string[] {
  return choices.map((choice) => choice.id);
}

function reasonFromEvidence(evidence: Evidence[]): ReportReason | null {
  const best = [...evidence]
    .filter((item) => item.mentioned)
    .sort((a, b) => b.confidence - a.confidence)[0];
  if (!best) return null;
  return {
    text: `JD 原句已写明：${best.claim.replace(/^(日常要做的|交付物|硬门槛|隐性筛选信号|被反复强调)：/, '')}`,
    refs: [best.id],
  };
}

function reasonFromChoices(dilemmas: Dilemma[], choices: DilemmaChoice[]): ReportReason | null {
  const last = choices[choices.length - 1];
  if (!last) return null;
  const dilemma = dilemmas.find((item) => item.id === last.dilemmaId);
  if (!dilemma) return null;
  const dimension = (dilemma.tags[0] ?? 'delivery_pace') as DilemmaDimension;
  const meaning = SIGNAL_MEANING[dimension] ?? SIGNAL_MEANING.delivery_pace;
  const picked = last.chosen === 'A' ? meaning.a : meaning.b;
  return {
    text: `你的取舍暴露了你在意的点：场景「${dilemma.situation.slice(0, 22)}…」你选择了「${
      last.chosen === 'A' ? dilemma.optionA.slice(0, 20) : dilemma.optionB.slice(0, 20)
    }…」，${picked}。`,
    refs: [last.id],
  };
}

function reasonFromHiddenGates(card: RealityCard, evidence: Evidence[]): ReportReason | null {
  const hidden = evidence.find((item) => item.fieldRef === 'hiddenGates' && item.mentioned);
  if (hidden) {
    return {
      text: `JD 用「${hidden.quote.slice(0, 30)}」这类措辞筛人——它描述的是工作状态，不是工作内容。`,
      refs: [hidden.id],
    };
  }
  if (card.hiddenGates.length > 0) {
    return { text: `JD 里的隐性筛选信号：${card.hiddenGates[0]!.slice(0, 40)}`, refs: [] };
  }
  return null;
}

export function buildExclusionReport(input: ReportInput): ExclusionReport {
  const { analysisId, card, evidence, dilemmas, choices, hints, verdict, userNote } = input;
  const target = [card.roleType, ...card.dailyWork.slice(0, 1)]
    .filter(Boolean)
    .join(' · ');

  const reasons: ReportReason[] = [];
  const fromEvidence = reasonFromEvidence(evidence);
  if (fromEvidence) reasons.push(fromEvidence);
  const fromChoices = reasonFromChoices(dilemmas, choices);
  if (fromChoices) reasons.push(fromChoices);
  const fromHidden = reasonFromHiddenGates(card, evidence);
  if (fromHidden) reasons.push(fromHidden);

  if (verdict === 'undecided') {
    reasons.length = 0;
    reasons.push({
      text: `你选择了"暂不排除"。已收集到的可用信息：${card.dailyWork[0] ?? 'JD 未写明日常工作'}。`,
      refs: evidence.slice(0, 1).map((item) => item.id),
    });
    reasons.push({
      text: '还没有足够证据下结论，这本身是诚实的结论——下面这些当面问清后就可以定。',
      refs: choiceRefsOf(choices),
    });
  }
  while (reasons.length < 2) {
    reasons.push({
      text:
        reasons.length === 0
          ? `JD 未写明日常工作细节，这是"信息不足"而不是"没有信息"：${card.missingInfo[0] ?? '请把缺失信息带进面试确认'}`
          : `你还没有做完取舍题，缺少"关于你自己"的信号：${card.missingInfo[0] ?? '建议先完成三个场景取舍'}`,
      refs: [],
    });
  }

  const dimensionTags = new Set(
    choices
      .map((choice) => dilemmas.find((item) => item.id === choice.dilemmaId)?.tags[0])
      .filter((tag): tag is string => Boolean(tag)),
  );
  const personalSignals: string[] = [];
  for (const tag of dimensionTags) {
    const meaning = SIGNAL_MEANING[tag as DilemmaDimension];
    if (!meaning) continue;
    const choice = [...choices].reverse().find((item) => {
      const dilemma = dilemmas.find((d) => d.id === item.dilemmaId);
      return dilemma?.tags.includes(tag);
    });
    if (!choice) continue;
    personalSignals.push(choice.chosen === 'A' ? meaning.a : meaning.b);
  }
  if (personalSignals.length === 0) {
    personalSignals.push('你还没有回答取舍题，所以这份报告里暂时没有"关于你自己"的信号。');
  }

  const unknowns = [...card.missingInfo];
  for (const hint of hints) {
    if (hint.type === 'contradiction') unknowns.push(hint.text);
  }
  if (unknowns.length === 0) {
    unknowns.push('JD 未写明、需当面确认的信息：汇报关系、考核方式、真实工作强度。');
  }

  return {
    id: `${analysisId}-report`,
    analysisId,
    excluded: [
      verdict === 'excluded' ? `${target}（你已确认排除）` : `${target}（待定，暂不排除）`,
    ],
    reasons: reasons.slice(0, 4),
    personalSignals,
    unknowns,
    verdict,
    verdictBy: 'user',
    userNote,
    createdAt: input.now ?? new Date().toISOString(),
  };
}

export const REPORT_ENGINE_VERSION = V1_EXTRACT;
