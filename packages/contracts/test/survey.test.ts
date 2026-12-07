import { describe, expect, it } from 'vitest';
import { SURVEY_ACTION_OPTIONS, codeSurveyResponse, countRecalledJobs, tallySurvey, type SurveyResponse } from '../src/survey.js';

function make(partial: Partial<SurveyResponse>): SurveyResponse {
  return {
    id: 'r1',
    createdAt: '2026-12-06T00:00:00Z',
    channel: 'wechat',
    school: '',
    grade: '大三',
    major: '工商管理',
    selfClass: 'C2',
    recallJobsRaw: '产品经理、运营',
    actions: [],
    confidence: 3,
    wantToKnow: '',
    ...partial,
  };
}

describe('countRecalledJobs', () => {
  it('按中英文标点切分岗位名', () => {
    expect(countRecalledJobs('产品经理、运营，数据分析师/算法工程师')).toBe(4);
  });
  it('空白与"不知道"都算 0', () => {
    expect(countRecalledJobs('   ')).toBe(0);
    expect(countRecalledJobs('》。')).toBe(0);
  });
});

describe('codeSurveyResponse — 行为证据判定', () => {
  it('一个岗位名都说不出 → C1', () => {
    const coding = codeSurveyResponse(make({ selfClass: 'C1', recallJobsRaw: '' }));
    expect(coding.behavioralClass).toBe('C1');
  });

  it('说得出 1-3 个但几乎没行动 → C2', () => {
    const coding = codeSurveyResponse(make({ recallJobsRaw: '产品经理' }));
    expect(coding.behavioralClass).toBe('C2');
    expect(coding.actionScore).toBe(0);
  });

  it('有持续行动 → C4', () => {
    const coding = codeSurveyResponse(
      make({ selfClass: 'C4', actions: ['搜过岗位介绍或 JD', '问过学长学姐/老师'] }),
    );
    expect(coding.behavioralClass).toBe('C4');
    expect(coding.actionScore).toBe(2);
  });

  it('自称想转行但没去看过别的行业 → 仍判 C3（动机≠行动）', () => {
    const coding = codeSurveyResponse(make({ selfClass: 'C3', recallJobsRaw: '会计', actions: ['什么都没做过'] }));
    expect(coding.behavioralClass).toBe('C3');
  });

  it('自称有探索意识但什么都没做 → 标记矛盾（社会赞许性偏差）', () => {
    const coding = codeSurveyResponse(make({ selfClass: 'C4', actions: ['什么都没做过'] }));
    expect(coding.conflicting).toBe(true);
  });

  it('选项里的"什么都没做过"不计行为分', () => {
    const coding = codeSurveyResponse(make({ actions: ['什么都没做过'] }));
    expect(coding.actionScore).toBe(0);
    expect(SURVEY_ACTION_OPTIONS).toContain('什么都没做过');
  });
});

describe('tallySurvey', () => {
  it('两个口径的最大群体一致时标记为一致', () => {
    const rows = [
      // 行为层：4 个"说不出岗位 + 没有任何行动" → C1
      make({ id: 'a', selfClass: 'C1', recallJobsRaw: '' }),
      make({ id: 'b', selfClass: 'C1', recallJobsRaw: '   ' }),
      make({ id: 'c', selfClass: 'C1', recallJobsRaw: '不知道' }),
      make({ id: 'd', selfClass: 'C1', recallJobsRaw: '', actions: ['什么都没做过'] }),
      // 行为层：2 个真的在探索 → C4
      make({ id: 'e', selfClass: 'C4', recallJobsRaw: '产品、运营、市场、财务、行政', actions: ['搜过岗位介绍或 JD', '问过学长学姐/老师'] }),
      make({ id: 'f', selfClass: 'C4', recallJobsRaw: '算法、测试、运维、售前、实施', actions: ['看过招聘软件上的岗位', '做过职业测评'] }),
    ];
    const tally = tallySurvey(rows);
    expect(tally.total).toBe(6);
    expect(tally.byBehavioralClass.C1).toBe(4);
    expect(tally.byBehavioralClass.C4).toBe(2);
    expect(tally.dominantByBehavior).toBe('C1');
    expect(tally.dominantBySelf).toBe('C1');
    expect(tally.口径一致).toBe(true);
    expect(tally.averageConfidence).toBeCloseTo(3);
  });

  it('两个口径给出不同答案时，明确标记不一致（这才是要报告的发现）', () => {
    const rows = [
      make({ id: 'a', selfClass: 'C2', recallJobsRaw: '' }),
      make({ id: 'b', selfClass: 'C2', recallJobsRaw: '' }),
      make({ id: 'c', selfClass: 'C2', recallJobsRaw: '产品经理' }),
      make({ id: 'd', selfClass: 'C2', recallJobsRaw: '运营' }),
      make({ id: 'e', selfClass: 'C4', recallJobsRaw: '产品、运营、市场、财务', actions: ['搜过岗位介绍或 JD', '问过学长学姐/老师'] }),
    ];
    const tally = tallySurvey(rows);
    expect(tally.dominantBySelf).toBe('C2');
    expect(tally.dominantByBehavior).toBe('C1');
    expect(tally.口径一致).toBe(false);
    expect(tally.conflictingCount).toBeGreaterThan(0);
  });

  it('空数据集不崩、结论为空', () => {
    const tally = tallySurvey([]);
    expect(tally.total).toBe(0);
    expect(tally.dominantByBehavior).toBeNull();
    expect(tally.口径一致).toBe(false);
  });

  it('统计出最想知道的信息', () => {
    const tally = tallySurvey([
      make({ id: 'a', wantToKnow: '每天到底在干什么' }),
      make({ id: 'b', wantToKnow: '每天到底在干什么' }),
      make({ id: 'c', wantToKnow: '工资多少' }),
    ]);
    expect(tally.topWantToKnow[0]).toEqual({ text: '每天到底在干什么', count: 2 });
  });
});
