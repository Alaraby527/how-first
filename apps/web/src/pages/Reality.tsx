import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnalysisResult, Evidence, FieldRef } from '@zhidebian/contracts';
import type { AppContext } from '../App.js';
import { StepNav } from '../components/StepNav.js';

const FIELD_LABEL: Record<FieldRef, string> = {
  roleType: '业务角色',
  dailyWork: '日常要做的',
  deliverables: '交付物',
  hardGates: '硬门槛',
  hiddenGates: '隐性筛选信号',
  emphasized: '被反复强调',
  missingInfo: '待验证项',
};

const CONCLUSION_FIELDS: FieldRef[] = ['dailyWork', 'deliverables', 'hardGates', 'hiddenGates', 'emphasized'];

function Section({
  field,
  items,
  evidence,
  onHover,
}: {
  field: FieldRef;
  items: string[];
  evidence: Evidence[];
  onHover: (quote: string | null) => void;
}) {
  const fieldEvidence = evidence.filter((item) => item.fieldRef === field && item.mentioned);
  if (items.length === 0 && fieldEvidence.length === 0) return null;
  return (
    <div className="section" data-testid={`section-${field}`}>
      <h3>{FIELD_LABEL[field]}</h3>
      <ul>
        {items.map((item, index) => {
          const match = fieldEvidence[index];
          return (
            <li
              key={`${field}-${index}`}
              onMouseEnter={() => onHover(match?.quote ?? null)}
              onMouseLeave={() => onHover(null)}
              data-testid={`item-${field}-${index}`}
            >
              <span>{item}</span>
              {match ? (
                <span className="quote-chip" title={match.quote}>
                  JD 原句 ✓
                </span>
              ) : (
                <span className="quote-chip quote-none" title="JD 未直接写明，属推断">
                  推断
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function RealityPage({ ctx, result }: { ctx: AppContext; result: AnalysisResult }) {
  const [hover, setHover] = useState<string | null>(null);
  const { analysis, card, evidence, questions } = result;
  const [adopted, setAdopted] = useState<Record<string, boolean>>(
    Object.fromEntries(questions.map((question) => [question.id, question.adopted])),
  );

  const jdSegments = useMemo(() => {
    const normalized = analysis.jdText;
    if (!hover) return [{ text: normalized, hit: false }];
    const compact = (value: string) => value.replace(/\s/g, '').replace(/[，。、；：]/g, '');
    const target = compact(hover);
    if (target.length === 0) return [{ text: normalized, hit: false }];
    const parts: Array<{ text: string; hit: boolean }> = [];
    let cursor = 0;
    let plain = '';
    let compactSoFar = '';
    const indexMap: number[] = [];
    for (let i = 0; i < normalized.length; i += 1) {
      const char = normalized[i]!;
      const compactChar = compact(char);
      if (compactChar.length === 0) {
        plain += char;
        continue;
      }
      compactSoFar += compactChar;
      indexMap[compactSoFar.length - 1] = plain.length;
      plain += char;
    }
    const position = compactSoFar.indexOf(target);
    if (position < 0) return [{ text: normalized, hit: false }];
    const startInPlain = indexMap[position]!;
    const endInPlain = (indexMap[position + target.length - 1] ?? plain.length - 1) + 1;
    plain = '';
    for (let i = 0; i < normalized.length; i += 1) plain += normalized[i];
    void cursor;
    parts.push({ text: normalized.slice(0, startInPlain), hit: false });
    parts.push({ text: normalized.slice(startInPlain, endInPlain), hit: true });
    parts.push({ text: normalized.slice(endInPlain), hit: false });
    return parts;
  }, [analysis.jdText, hover]);

  async function toggleAdopt(questionId: string) {
    const next = !adopted[questionId];
    setAdopted((current) => ({ ...current, [questionId]: next }));
    await ctx.client.adopt(result.analysis.id, questionId, next).catch(() => undefined);
  }

  const unmentioned = evidence.filter((item) => !item.mentioned);

  return (
    <div className="analysis">
      <StepNav id={result.analysis.id} current={1} />

      <div className="analysis-head">
        <div>
          <h1>
            {analysis.jobTitle}
            {analysis.company ? <span className="muted"> · {analysis.company}</span> : null}
          </h1>
          <p className="muted small">
            引擎 {analysis.engineVersion} · 状态 {analysis.status} · 耗时 {analysis.durationMs}ms · 结论 {evidence.filter((item) => item.mentioned).length} 条（全部带原文出处）
          </p>
        </div>
        <div className="badges">
          {analysis.degraded ? (
            <span className="tag tag-warn" data-testid="degraded-tag">
              信息不足 · 模板推断
            </span>
          ) : (
            <span className="tag tag-ok">JD 内容充足</span>
          )}
          <span className="tag tag-quiet">{card.roleType}</span>
        </div>
      </div>

      {analysis.degraded ? (
        <div className="notice warn" data-testid="degraded-reason">
          <strong>这一段 JD 信息不足</strong>
          <p>{analysis.degradedReason}</p>
        </div>
      ) : null}

      {analysis.failureReason ? <div className="notice quiet">{analysis.failureReason}</div> : null}

      <div className="two-col">
        <section className="panel">
          <h2>这份工作每天到底在干什么</h2>
          <p className="muted small">鼠标移到任意结论上，右侧 JD 原文会高亮对应那一句。</p>
          {CONCLUSION_FIELDS.map((field) => (
            <Section
              key={field}
              field={field}
              items={card[field] as string[]}
              evidence={evidence}
              onHover={setHover}
            />
          ))}
          <div className="section" data-testid="section-missingInfo">
            <h3>JD 里没写的（待当面确认）</h3>
            <ul>
              {card.missingInfo.map((item, index) => (
                <li key={`missing-${index}`}>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="panel jd-panel">
          <h2>JD 原文</h2>
          <pre className="jd-text" data-testid="jd-text">
            {jdSegments.map((segment, index) =>
              segment.hit ? (
                <mark key={index}>{segment.text}</mark>
              ) : (
                <span key={index}>{segment.text}</span>
              ),
            )}
          </pre>
          {unmentioned.length > 0 ? (
            <details className="muted small">
              <summary>有 {unmentioned.length} 条内容没有落在 JD 原文里，已移出结论区</summary>
              <ul>
                {unmentioned.map((item) => (
                  <li key={item.id}>{item.claim}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      </div>

      <section className="panel">
        <h2>面试时可以当面问这些（听到什么回答算不合适，已经写好）</h2>
        <p className="muted small">勾选你要带走的问题。</p>
        <ol className="questions">
          {questions.map((question) => (
            <li key={question.id} data-testid={`question-${question.id}`}>
              <label>
                <input
                  type="checkbox"
                  checked={adopted[question.id] ?? false}
                  onChange={() => toggleAdopt(question.id)}
                />
                <div>
                  <p className="q-text">{question.question}</p>
                  <p className="muted small">
                    用来验证：{question.targetsGapRef} · 危险回答信号：{question.badAnswerSignal}
                    {question.sensitivity === 'caution' ? ' · 敏感问题，建议私下问' : ''}
                  </p>
                </div>
              </label>
            </li>
          ))}
        </ol>
      </section>

      <div className="cta-row">
        <Link className="btn primary" to={`/a/${result.analysis.id}/challenge`} data-testid="goto-challenge">
          下一步：拿三个真实场景检验自己 →
        </Link>
      </div>
    </div>
  );
}
