import {
  EXTRACT_SYSTEM_PROMPT,
  EXTRACT_USER_TEMPLATE,
  QUESTION_SYSTEM_PROMPT,
  QUESTION_USER_TEMPLATE,
  buildQuestionsLocally,
  extractLocally,
  extractionResultSchema,
  questionResultSchema,
  type ExtractionResult,
  type QuestionResult,
} from '@zhidebian/contracts';

export type LlmMode = 'llm' | 'offline';

export interface LlmCallOutcome<T> {
  value: T;
  source: 'llm' | 'offline';
  attempts: number;
  failureReason: string | null;
}

const TIMEOUT_MS = 45_000;
const MAX_ATTEMPTS = 2; // AGENTS.md：重试 2 次（首次 + 1 次重试）后转 partial

function config() {
  const apiKey = process.env.LLM_API_KEY ?? '';
  const baseUrl = (process.env.LLM_BASE_URL ?? 'https://api.deepseek.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL ?? 'deepseek-chat';
  return { apiKey, baseUrl, model, enabled: apiKey.length > 0 };
}

export function llmMode(): LlmMode {
  return config().enabled ? 'llm' : 'offline';
}

/** 从模型返回文本中提取第一个 JSON 对象。 */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('响应中没有 JSON 对象');
  return JSON.parse(candidate.slice(start, end + 1));
}

async function callChat(system: string, user: string): Promise<string> {
  const { apiKey, baseUrl, model } = config();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error('LLM 返回为空');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

async function callWithRetry<T>(
  system: string,
  user: string,
  parse: (raw: unknown) => T,
  offline: () => T,
): Promise<LlmCallOutcome<T>> {
  if (!config().enabled) {
    return { value: offline(), source: 'offline', attempts: 0, failureReason: '未配置 LLM_API_KEY，使用离线确定性引擎' };
  }
  let lastError = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const text = await callChat(system, user);
      const parsed = parse(extractJson(text));
      return { value: parsed, source: 'llm', attempts: attempt, failureReason: null };
    } catch (error) {
      lastError = (error as Error).message;
    }
  }
  return {
    value: offline(),
    source: 'offline',
    attempts: MAX_ATTEMPTS,
    failureReason: `LLM 调用失败（${lastError}），已回退到离线引擎`,
  };
}

export async function extractCard(input: {
  jobTitle: string;
  company: string;
  businessLine: string;
  jdText: string;
}): Promise<LlmCallOutcome<ExtractionResult>> {
  return callWithRetry(
    EXTRACT_SYSTEM_PROMPT,
    EXTRACT_USER_TEMPLATE(input.jobTitle, input.company, input.businessLine, input.jdText),
    (raw) => extractionResultSchema.parse(raw),
    () => extractLocally(input.jobTitle, input.jdText).result,
  );
}

export async function generateQuestions(input: {
  jobTitle: string;
  gaps: string[];
  hiddenGates: string[];
}): Promise<LlmCallOutcome<QuestionResult>> {
  return callWithRetry(
    QUESTION_SYSTEM_PROMPT,
    QUESTION_USER_TEMPLATE(input.jobTitle, input.gaps, input.hiddenGates),
    (raw) => questionResultSchema.parse(raw),
    () => buildQuestionsLocally(input.gaps, input.hiddenGates),
  );
}
