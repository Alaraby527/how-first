import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnalysisResult, ReportVerdict } from '@zhidebian/contracts';
import type { AppContext } from '../App.js';
import { StepNav } from '../components/StepNav.js';

const VERDICTS: Array<{ value: ReportVerdict; label: string; hint: string }> = [
  { value: 'excluded', label: '我可以排除它了', hint: '写下让你排除它的那条理由' },
  { value: 'not_excluded', label: '我留着它，继续了解', hint: '写下你想继续确认的那一点' },
  { value: 'undecided', label: '我还是不确定', hint: '不确定也是结论 —— 带上待确认清单去面试' },
];

export function VerdictPage({
  ctx,
  result,
  onSaved,
}: {
  ctx: AppContext;
  result: AnalysisResult;
  onSaved: () => Promise<void>;
}) {
  const [verdict, setVerdict] = useState<ReportVerdict>(result.report?.verdict ?? 'undecided');
  const [note, setNote] = useState(result.report?.userNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const report = result.report;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await ctx.client.report(result.analysis.id, verdict, note);
      await onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="analysis">
      <StepNav id={result.analysis.id} current={3} />

      <section className="panel">
        <h2>结论只能由你下</h2>
        <p className="muted">
          我们不会替你判断"适不适合"。这里做的只有一件事：把你已经掌握的信息整理成一份能带走的排除报告。
        </p>
        <div className="verdict-options">
          {VERDICTS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={verdict === option.value ? 'option picked' : 'option'}
              onClick={() => setVerdict(option.value)}
              data-testid={`verdict-${option.value}`}
            >
              <strong>{option.label}</strong>
              <span className="muted small">{option.hint}</span>
            </button>
          ))}
        </div>
        <label className="field">
          <span>用你自己的话说一句（会出现在报告里）</span>
          <textarea
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="例如：我不想把时间花在无休止的跨部门对齐上"
            data-testid="user-note"
          />
        </label>
        <button type="button" className="btn primary" onClick={save} disabled={busy} data-testid="save-report">
          {busy ? '正在生成…' : report ? '更新我的排除报告' : '生成排除报告'}
        </button>
        {error ? <p className="error">{error}</p> : null}
      </section>

      {report ? (
        <section className="panel report" data-testid="report">
          <h2>排除报告</h2>
          <p className="muted small">
            结论由你填写 · verdictBy = {report.verdictBy} · 你的结论 = {report.verdict} · {report.createdAt.slice(0, 19).replace('T', ' ')}
          </p>

          <div className="report-block">
            <h3>排除项 / 保留项</h3>
            <ul>
              {report.excluded.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="report-block">
            <h3>依据（每条都可回查）</h3>
            <ol>
              {report.reasons.map((reason, index) => (
                <li key={index} data-testid={`reason-${index}`}>
                  {reason.text}
                  {reason.refs.length > 0 ? <span className="tag tag-quiet">出处 {reason.refs.length} 处</span> : null}
                </li>
              ))}
            </ol>
          </div>

          <div className="report-block">
            <h3>关于我自己，这次暴露了什么</h3>
            <ul>
              {report.personalSignals.map((signal) => (
                <li key={signal}>{signal}</li>
              ))}
            </ul>
          </div>

          <div className="report-block">
            <h3>仍然不确定的（带进面试）</h3>
            <ul>
              {report.unknowns.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          {report.userNote ? (
            <div className="report-block">
              <h3>你的原话</h3>
              <p>{report.userNote}</p>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="muted">还没有报告。选择上面的结论后点"生成排除报告"。</p>
      )}

      <div className="cta-row">
        <Link className="btn" to="/">
          换一个岗位继续排除
        </Link>
        <Link className="btn" to={`/a/${result.analysis.id}/challenge`}>
          回去改我的取舍
        </Link>
      </div>
    </div>
  );
}
