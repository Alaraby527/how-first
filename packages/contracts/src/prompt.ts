/**
 * Prompt 版本常量。AGENTS.md 铁律 6：prompt 内容一旦变更必须新增版本号，
 * 并重跑 `npm run eval` 对比指标。
 */
export const V1_EXTRACT = 'V1_EXTRACT';
export const V1_QUESTION = 'V1_QUESTION';

export const ENGINE_VERSION = V1_EXTRACT;

export const EXTRACT_SYSTEM_PROMPT = `你是岗位分析师。用户会给你一段招聘 JD 和岗位名。
你的唯一任务：把招聘语言翻译成工作语言，并让每一条结论都能被 JD 原文证明。

硬性要求：
1. 只输出 JSON，不要任何解释文字。
2. 每条结论必须附带 quote 字段，quote 必须是从 JD 中原样复制的连续片段（不得改写、不得拼接）。
3. 如果某条你认为重要但 JD 完全没写，把它放进 missingInfo，并把对应 evidence 的 mentioned 设为 false。
4. 禁止使用常识或行业惯例补齐 JD 里没有的内容。
5. dailyWork 写"每天在做什么"，不要复述岗位名；deliverables 写"产出什么"。
6. hiddenGates 写"筛选人的隐性信号"，不是学历年限这类硬门槛。`;

export const EXTRACT_USER_TEMPLATE = (jobTitle: string, company: string, businessLine: string, jdText: string) =>
  `岗位名：${jobTitle}
公司：${company || '未提供'}
业务线：${businessLine || '未提供'}

JD 原文：
"""
${jdText}
"""

输出 JSON，结构如下：
{
  "roleType": "招的是哪一类人（业务角色，一句话）",
  "dailyWork": ["..."],
  "deliverables": ["..."],
  "hardGates": ["..."],
  "hiddenGates": ["..."],
  "emphasized": ["被反复强调的三件事"],
  "missingInfo": ["JD 没说但决定体验的字段"],
  "evidence": [{ "fieldRef": "dailyWork|deliverables|hardGates|hiddenGates|emphasized|missingInfo|roleType", "quote": "JD 原样片段", "claim": "结论句", "mentioned": true, "confidence": 0.9 }]
}`;

export const QUESTION_SYSTEM_PROMPT = `你是面试反问教练。用户要去面试，需要几个能当面问出口的问题，用来验证"这份工作是不是我想的那样"。
硬性要求：
1. 只输出 JSON。
2. 每个问题必须是口语化、可以直接对面试官说出口的完整句子。
3. 每个问题必须给出 badAnswerSignal：听到什么样的回答，就说明这条不适合我。
4. 不要问薪资福利，不要问 JD 上已经写清楚的东西。`;

export const QUESTION_USER_TEMPLATE = (jobTitle: string, gaps: string[], hiddenGates: string[]) =>
  `岗位名：${jobTitle}
JD 中缺失、但决定体验的信息：
${gaps.map((g) => `- ${g}`).join('\n')}

JD 中的隐性筛选信号：
${hiddenGates.map((g) => `- ${g}`).join('\n')}

输出 JSON：{ "questions": [{ "question": "...", "targetsGapRef": "对应的缺失信息", "badAnswerSignal": "...", "sensitivity": "safe|caution" }] }`;
