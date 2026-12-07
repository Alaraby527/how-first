import type {
  AnalysisResult,
  CounterHint,
  DilemmaChoice,
  ExclusionReport,
  ReportVerdict,
  SampleHost,
} from '@zhidebian/contracts';
import { SAMPLE_HOSTS } from '@zhidebian/contracts';

export interface Client {
  health(): Promise<{ ok: boolean; mode: string; engineVersion: string; dbWritable: boolean }>;
  samples(): Promise<SampleHost[]>;
  analyze(input: { sampleId?: string; jobTitle?: string; jdText?: string }): Promise<AnalysisResult>;
  get(id: string): Promise<AnalysisResult>;
  choose(id: string, dilemmaId: string, chosen: 'A' | 'B'): Promise<{ choices: DilemmaChoice[]; hints: CounterHint[] }>;
  report(id: string, verdict: ReportVerdict, userNote: string): Promise<ExclusionReport>;
  adopt(id: string, questionId: string, adopted: boolean): Promise<void>;
}

/** 开发/演示用的浏览器内引擎：无后端时页面链路仍然可走通（并在页面上明确标注）。 */
const demoStore = new Map<string, AnalysisResult>();

export const demoClient: Client = {
  async health() {
    return { ok: true, mode: 'demo', engineVersion: 'v1-offline-demo', dbWritable: false };
  },
  async samples() {
    return SAMPLE_HOSTS;
  },
  async analyze(input) {
    const { offlineAnalyze } = await import('@zhidebian/contracts');
    const sample = input.sampleId ? SAMPLE_HOSTS.find((item) => item.id === input.sampleId) : undefined;
    const result = offlineAnalyze({
      analysisId: `demo-${input.sampleId ?? 'custom'}`,
      jobTitle: input.jobTitle ?? sample?.jobTitle ?? '',
      jdText: input.jdText ?? sample?.jdText ?? '',
    });
    demoStore.set(result.analysis.id, result);
    return result;
  },
  async get(id) {
    const found = demoStore.get(id);
    if (!found) throw new Error('演示模式下游览器内没有这条分析，请重新选择样例岗位');
    return found;
  },
  async choose(id, dilemmaId, chosen) {
    const found = await this.get(id);
    const choice: DilemmaChoice = {
      id: `${id}-choice-${dilemmaId}`,
      dilemmaId,
      chosen,
      chosenAt: new Date().toISOString(),
    };
    const choices = [...found.choices.filter((item) => item.dilemmaId !== dilemmaId), choice];
    const { computeCounterHints } = await import('@zhidebian/contracts');
    const hints = computeCounterHints(found.dilemmas, choices, id);
    demoStore.set(id, { ...found, choices, hints });
    return { choices, hints };
  },
  async report(id, verdict, userNote) {
    const found = await this.get(id);
    const { buildExclusionReport } = await import('@zhidebian/contracts');
    const report = buildExclusionReport({
      analysisId: id,
      card: found.card,
      evidence: found.evidence,
      dilemmas: found.dilemmas,
      choices: found.choices,
      hints: found.hints,
      verdict,
      userNote,
    });
    demoStore.set(id, { ...found, report });
    return report;
  },
  async adopt(id, questionId, adopted) {
    const found = await this.get(id);
    demoStore.set(id, {
      ...found,
      questions: found.questions.map((question) => (question.id === questionId ? { ...question, adopted } : question)),
    });
  },
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`API ${response.status} ${detail.slice(0, 160)}`);
  }
  return (await response.json()) as T;
}

export const httpClient: Client = {
  health: () => request('/api/health'),
  samples: async () => (await request<{ samples: SampleHost[] }>('/api/samples')).samples,
  analyze: (input) =>
    request<AnalysisResult>('/api/analyses', { method: 'POST', body: JSON.stringify(input) }),
  get: (id) => request<AnalysisResult>(`/api/analyses/${id}`),
  choose: (id, dilemmaId, chosen) =>
    request<{ choices: DilemmaChoice[]; hints: CounterHint[] }>(`/api/analyses/${id}/choices`, {
      method: 'POST',
      body: JSON.stringify({ dilemmaId, chosen }),
    }),
  report: async (id, verdict, userNote) =>
    (await request<{ report: ExclusionReport }>(`/api/analyses/${id}/report`, {
      method: 'POST',
      body: JSON.stringify({ verdict, userNote }),
    })).report,
  adopt: async (id, questionId, adopted) => {
    await request(`/api/analyses/${id}/questions/${questionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ adopted }),
    });
  },
};

/** 先探测后端；不可用则退回演示模式，并在页头固定标签暴露（E8：降级必须可见）。 */
export async function resolveClient(): Promise<{ client: Client; mode: string; engineVersion: string }> {
  try {
    const health = await httpClient.health();
    return { client: httpClient, mode: health.mode, engineVersion: health.engineVersion };
  } catch {
    return { client: demoClient, mode: 'demo', engineVersion: 'v1-offline-demo' };
  }
}
