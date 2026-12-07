import { describe, expect, it } from 'vitest';
import { SAMPLE_HOSTS } from '@zhidebian/contracts';
import { openDb } from '@zhidebian/db';
import { createApp } from '../src/routes.js';

delete process.env.LLM_API_KEY;

function freshApp() {
  const db = openDb(':memory:');
  db.seedSamples(SAMPLE_HOSTS);
  return createApp({ db });
}

const PM = SAMPLE_HOSTS[0]!;

async function createAnalysis(app: ReturnType<typeof createApp>, jdText = PM.jdText, jobTitle = PM.jobTitle) {
  const response = await app.request('/api/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobTitle, jdText }),
  });
  return { response, body: (await response.json()) as any };
}

describe('API 主链路', () => {
  it('健康检查报告离线模式与引擎版本', async () => {
    const app = freshApp();
    const body = (await (await app.request('/api/health')).json()) as any;
    expect(body.ok).toBe(true);
    expect(body.mode).toBe('offline');
    expect(body.dbWritable).toBe(true);
  });

  it('创建分析：实况卡、证据、反问、两难齐备', async () => {
    const app = freshApp();
    const { response, body } = await createAnalysis(app);
    expect(response.status).toBe(201);
    expect(body.analysis.status).toBe('succeeded');
    expect(body.card.dailyWork.length).toBeGreaterThan(0);
    expect(body.evidence.length).toBeGreaterThan(0);
    expect(body.questions.length).toBeGreaterThanOrEqual(3);
    expect(body.dilemmas).toHaveLength(3);
  });

  it('幂等：同一 JD 重复提交返回同一个 analysisId', async () => {
    const app = freshApp();
    const first = await createAnalysis(app);
    const second = await createAnalysis(app);
    expect(second.body.analysis.id).toBe(first.body.analysis.id);
  });

  it('E1：过短 JD 触发 degraded，原因必须是人能看懂的一句话', async () => {
    const app = freshApp();
    const { body } = await createAnalysis(app, '招聘产品经理，待遇好。', '产品经理');
    expect(body.analysis.degraded).toBe(true);
    expect(body.analysis.degradedReason).toBeTruthy();
    expect(typeof body.analysis.degradedReason).toBe('string');
    expect(body.analysis.degradedReason.length).toBeGreaterThan(10);
  });

  it('E1b：字数过少且写了职责时，原因指向"信息不足/模板推断"', async () => {
    const app = freshApp();
    const { body } = await createAnalysis(app, '负责把需求整理成 PRD 并跟进上线。', '产品经理');
    expect(body.analysis.degraded).toBe(true);
    expect(body.analysis.degradedReason).toContain('少于 120 字');
  });

  it('E2：纯福利话术被识别为没有写工作内容', async () => {
    const app = freshApp();
    const { body } = await createAnalysis(
      app,
      '我们提供六险一金、免费三餐、健身房、年度体检、弹性工作、带薪年假、节日福利、班车接送、员工旅游、免费宿舍。',
      '某岗位',
    );
    expect(body.analysis.degraded).toBe(true);
    expect(body.analysis.degradedReason).toContain('没有写具体工作内容');
  });

  it('E7：空 JD 直接拒绝，不写库', async () => {
    const app = freshApp();
    const response = await app.request('/api/analyses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobTitle: '产品经理', jdText: '   ' }),
    });
    expect(response.status).toBe(400);
  });

  it('M3-7：用户取舍写入后产生反证提示，报告 verdictBy 恒为 user', async () => {
    const app = freshApp();
    const { body } = await createAnalysis(app);
    const id = body.analysis.id as string;
    const first = body.dilemmas[0];
    const choiceResponse = await app.request(`/api/analyses/${id}/choices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dilemmaId: first.id, chosen: 'A' }),
    });
    expect(choiceResponse.status).toBe(200);
    const choiceBody = (await choiceResponse.json()) as any;
    expect(choiceBody.hints.length).toBeGreaterThan(0);

    const reportResponse = await app.request(`/api/analyses/${id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verdict: 'excluded', userNote: '我不想每天写文档' }),
    });
    const reportBody = (await reportResponse.json()) as any;
    expect(reportBody.report.verdictBy).toBe('user');
    expect(reportBody.report.reasons.length).toBeGreaterThanOrEqual(2);

    const reloaded = (await (await app.request(`/api/analyses/${id}`)).json()) as any;
    expect(reloaded.report.verdict).toBe('excluded');
    expect(reloaded.choices).toHaveLength(1);
  });

  it('E5：无法在 JD 中定位的结论不计入结论区（evidence 全部可溯源或标未提及）', async () => {
    const app = freshApp();
    const { body } = await createAnalysis(app);
    for (const item of body.evidence as Array<{ mentioned: boolean; quote: string }>) {
      if (item.mentioned) {
        // 结论区条目必须能在 JD 原文中定位（归一化后忽略空白与全角标点）。
        const normalize = (input: string) => input.replace(/\s/g, '').replace(/[，。、；：]/g, '');
        expect(normalize(PM.jdText)).toContain(normalize(item.quote));
      }
    }
  });

  it('反问可勾选采纳并持久化', async () => {
    const app = freshApp();
    const { body } = await createAnalysis(app);
    const id = body.analysis.id as string;
    const questionId = body.questions[0].id as string;
    const response = await app.request(`/api/analyses/${id}/questions/${questionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adopted: true }),
    });
    expect(response.status).toBe(200);
    const reloaded = (await (await app.request(`/api/analyses/${id}`)).json()) as any;
    expect(reloaded.questions[0].adopted).toBe(true);
  });

  it('反馈可写入（洞察命中率的数据来源）', async () => {
    const app = freshApp();
    const { body } = await createAnalysis(app);
    const id = body.analysis.id as string;
    const response = await app.request(`/api/analyses/${id}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fieldRef: 'dailyWork', rating: 'surprising', comment: '没想到这句是重点' }),
    });
    expect(response.status).toBe(201);
  });

  it('未知 analysisId 返回 404', async () => {
    const app = freshApp();
    const response = await app.request('/api/analyses/does-not-exist');
    expect(response.status).toBe(404);
  });
});

describe('四类人群调研接口', () => {
  const base = {
    id: 'resp-1',
    createdAt: '2026-12-06T12:00:00Z',
    channel: 'wechat',
    school: '西浦',
    grade: '大二',
    major: '工商管理',
    selfClass: 'C1' as const,
    recallJobsRaw: '',
    actions: [] as string[],
    confidence: 2,
    wantToKnow: '这个岗位每天到底在干什么',
  };

  it('写入一条调研回答，返回行为判定结果', async () => {
    const app = freshApp();
    const response = await app.request('/api/survey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(base),
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as any;
    expect(body.coding.recallCount).toBe(0);
    expect(body.coding.behavioralClass).toBe('C1');
  });

  it('字段非法时返回 400（置信度必须是 1-5）', async () => {
    const app = freshApp();
    const response = await app.request('/api/survey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...base, confidence: 9 }),
    });
    expect(response.status).toBe(400);
  });

  it('同一份回答重复写入不会重复计数（幂等）', async () => {
    const app = freshApp();
    for (let i = 0; i < 2; i += 1) {
      await app.request('/api/survey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(base),
      });
    }
    const tally = (await (await app.request('/api/survey/tally')).json()) as any;
    expect(tally.tally.total).toBe(1);
  });

  it('样本不足时不给结论（明确说"还不能下结论"）', async () => {
    const app = freshApp();
    await app.request('/api/survey', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(base),
    });
    const tally = (await (await app.request('/api/survey/tally')).json()) as any;
    expect(tally.recommendation).toContain('不能当结论');
    expect(tally.classes).toHaveLength(4);
  });

  it('两口径不一致时，建议按行为证据口径设计', async () => {
    const app = freshApp();
    const rows = [
      { ...base, id: 's1', selfClass: 'C2' as const, recallJobsRaw: '' },
      { ...base, id: 's2', selfClass: 'C2' as const, recallJobsRaw: '' },
      { ...base, id: 's3', selfClass: 'C2' as const, recallJobsRaw: '产品经理' },
      { ...base, id: 's4', selfClass: 'C2' as const, recallJobsRaw: '运营' },
      { ...base, id: 's5', selfClass: 'C2' as const, recallJobsRaw: '' },
      { ...base, id: 's6', selfClass: 'C2' as const, recallJobsRaw: '运营' },
      {
        ...base,
        id: 's7',
        selfClass: 'C2' as const,
        recallJobsRaw: '产品、运营、市场、财务、行政',
        actions: ['搜过岗位介绍或 JD', '问过学长学姐/老师'],
      },
      {
        ...base,
        id: 's8',
        selfClass: 'C2' as const,
        recallJobsRaw: '算法、测试、运维、售前、实施',
        actions: ['看过招聘软件上的岗位', '做过职业测评'],
      },
    ];
    for (const row of rows) {
      await app.request('/api/survey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(row),
      });
    }
    const tally = (await (await app.request('/api/survey/tally')).json()) as any;
    expect(tally.tally.total).toBe(8);
    expect(tally.tally.dominantBySelf).toBe('C2');
    expect(tally.tally.dominantByBehavior).toBe('C1');
    expect(tally.tally.口径一致).toBe(false);
    expect(tally.recommendation).toContain('行为证据口径');
  });
});
