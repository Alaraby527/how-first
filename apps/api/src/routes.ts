import { Hono } from 'hono';
import {
  AUDIENCE_CLASSES,
  ENGINE_VERSION,
  SAMPLE_HOSTS,
  buildExclusionReport,
  choiceRequestSchema,
  codeSurveyResponse,
  computeCounterHints,
  createAnalysisRequestSchema,
  feedbackSchema,
  reportRequestSchema,
  surveyResponseSchema,
  tallySurvey,
  type DilemmaChoice,
  type FeedbackItem,
  type SurveyResponse,
} from '@zhidebian/contracts';
import type { Db } from '@zhidebian/db';
import { analyze, currentMode, intake, openAnalysisDraft, readMemory, writeMemory } from './pipeline.js';
import { newId } from './hash.js';

export interface AppOptions {
  db: Db;
}

/** 调研数据的内存降级副本（DB 不可写时仍能收集，进程重启即丢，且在 /api/health 暴露降级）。 */
const surveyMemory = new Map<string, SurveyResponse>();

export function createApp({ db }: AppOptions) {
  const app = new Hono();

  const getStored = (id: string) => db.getAnalysis(id) ?? readMemory(id) ?? null;

  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      mode: currentMode(),
      engineVersion: ENGINE_VERSION,
      dbWritable: db.writable,
    }),
  );

  app.get('/api/samples', (c) => c.json({ samples: SAMPLE_HOSTS }));

  app.post('/api/intake', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { jdText?: string };
    return c.json(intake(body.jdText ?? ''));
  });

  app.post('/api/analyses', async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = createAnalysisRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: 'BAD_REQUEST', detail: parsed.error.issues.map((issue) => issue.message) }, 400);
    }
    const request = parsed.data;
    const draft = openAnalysisDraft(request);
    if (draft.jdText.trim().length === 0) {
      return c.json({ error: 'EMPTY_JD', detail: 'JD 内容为空，请粘贴岗位描述或选择一个样例岗位' }, 400);
    }
    const result = await analyze({ request, db });
    return c.json(result, 201);
  });

  app.get('/api/analyses', (c) => {
    const limit = Number(c.req.query('limit') ?? 10);
    return c.json({ analyses: db.listRecentAnalyses(Number.isFinite(limit) ? limit : 10) });
  });

  app.get('/api/analyses/:id', (c) => {
    const stored = getStored(c.req.param('id'));
    if (!stored) return c.json({ error: 'NOT_FOUND' }, 404);
    return c.json(stored);
  });

  app.post('/api/analyses/:id/choices', async (c) => {
    const id = c.req.param('id');
    const stored = getStored(id);
    if (!stored) return c.json({ error: 'NOT_FOUND' }, 404);
    const parsed = choiceRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'BAD_REQUEST', detail: parsed.error.issues.map((i) => i.message) }, 400);
    if (!stored.dilemmas.some((dilemma) => dilemma.id === parsed.data.dilemmaId)) {
      return c.json({ error: 'UNKNOWN_DILEMMA' }, 400);
    }
    const choice: DilemmaChoice = {
      id: `${id}-choice-${parsed.data.dilemmaId}`,
      dilemmaId: parsed.data.dilemmaId,
      chosen: parsed.data.chosen,
      chosenAt: new Date().toISOString(),
    };
    db.upsertChoice(id, choice);
    const choices = db.getChoices(id);
    const hints = computeCounterHints(stored.dilemmas, choices, id);
    db.saveHints(id, hints);
    const refreshed = getStored(id);
    if (refreshed && !db.writable) writeMemory({ ...refreshed, choices, hints });
    return c.json({ choice, choices, hints });
  });

  app.post('/api/analyses/:id/report', async (c) => {
    const id = c.req.param('id');
    const stored = getStored(id);
    if (!stored) return c.json({ error: 'NOT_FOUND' }, 404);
    const parsed = reportRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'BAD_REQUEST', detail: parsed.error.issues.map((i) => i.message) }, 400);
    const choices = db.getChoices(id);
    const report = buildExclusionReport({
      analysisId: id,
      card: stored.card,
      evidence: stored.evidence,
      dilemmas: stored.dilemmas,
      choices,
      hints: stored.hints,
      verdict: parsed.data.verdict,
      userNote: parsed.data.userNote ?? '',
    });
    const finalReport = parsed.data.excluded?.length
      ? { ...report, excluded: parsed.data.excluded }
      : report;
    db.saveReport(finalReport);
    const refreshed = getStored(id);
    if (refreshed && !db.writable) writeMemory({ ...refreshed, report: finalReport, choices });
    return c.json({ report: finalReport });
  });

  app.patch('/api/analyses/:id/questions/:questionId', async (c) => {
    const id = c.req.param('id');
    const questionId = c.req.param('questionId');
    const stored = getStored(id);
    if (!stored) return c.json({ error: 'NOT_FOUND' }, 404);
    if (!stored.questions.some((question) => question.id === questionId)) {
      return c.json({ error: 'UNKNOWN_QUESTION' }, 404);
    }
    const body = (await c.req.json().catch(() => ({}))) as { adopted?: boolean };
    const adopted = body.adopted !== false;
    db.setQuestionAdopted(id, questionId, adopted);
    const refreshed = getStored(id);
    if (refreshed && !db.writable) {
      writeMemory({
        ...refreshed,
        questions: refreshed.questions.map((question) =>
          question.id === questionId ? { ...question, adopted } : question,
        ),
      });
    }
    return c.json({ questionId, adopted });
  });

  app.post('/api/analyses/:id/feedback', async (c) => {
    const id = c.req.param('id');
    const stored = getStored(id);
    if (!stored) return c.json({ error: 'NOT_FOUND' }, 404);
    const parsed = feedbackSchema
      .omit({ id: true, analysisId: true })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'BAD_REQUEST', detail: parsed.error.issues.map((i) => i.message) }, 400);
    const item: FeedbackItem = { id: newId('fb'), analysisId: id, ...parsed.data };
    db.addFeedback(item);
    return c.json({ feedback: item }, 201);
  });

  // ---- 四类人群调研（PRD 前的定位调研，不是产品功能的一部分）----
  // 设计要点：recallJobsRaw 是【无提示回忆】，不提供任何候选列表——
  // 一旦给了选项，就测不出"他到底知不知道有这个岗位"，而这正是我们要测的东西。
  app.post('/api/survey', async (c) => {
    const parsed = surveyResponseSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'BAD_REQUEST', detail: parsed.error.issues.map((i) => i.message) }, 400);
    }
    const response = parsed.data;
    db.saveSurveyResponse(response);
    if (!db.writable) surveyMemory.set(response.id, response);
    return c.json({ response, coding: codeSurveyResponse(response) }, 201);
  });

  app.get('/api/survey/responses', (c) => {
    const rows = db.writable
      ? db.listSurveyResponses()
      : [...surveyMemory.values()];
    return c.json({ responses: rows, tally: tallySurvey(rows) });
  });

  app.get('/api/survey/tally', (c) => {
    const rows = db.writable ? db.listSurveyResponses() : [];
    const tally = tallySurvey(rows);
    return c.json({
      tally,
      classes: AUDIENCE_CLASSES,
      /** 结论建议：两口径一致才敢把 MVP 主攻人群写死 */
      recommendation: (() => {
        const enough = tally.total >= 8;
        const prefix = enough ? '' : `样本仅 ${tally.total} 份（少于 8 份），以下只是初步方向、不能当结论：`;
        const body = tally.口径一致
          ? `两个口径都指向 ${tally.dominantByBehavior}${enough ? '，可以把 MVP 主攻人群写死为 ' : '，倾向主攻 '}${tally.dominantByBehavior}。`
          : `自我认知口径指向 ${tally.dominantBySelf}，行为证据口径指向 ${tally.dominantByBehavior}——不一致，按行为证据口径（${tally.dominantByBehavior}）设计入口，因为它不能被社会赞许性伪造。`;
        return `${prefix}${body}`;
      })(),
    });
  });

  return app;
}
