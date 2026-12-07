import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { AnalysisResult, CounterHint, Dilemma } from '@zhidebian/contracts';
import type { AppContext } from '../App.js';
import { StepNav } from '../components/StepNav.js';

function DimensionTag({ dilemma }: { dilemma: Dilemma }) {
  const label: Record<string, string> = {
    delivery_pace: '交付节奏',
    risk_tolerance: '目标与风险',
    cross_collaboration: '冲突处理',
  };
  const tag = dilemma.tags[0] ?? '';
  return <span className="tag tag-quiet">{label[tag] ?? '真实取舍'}</span>;
}

export function ChallengePage({
  ctx,
  result,
  onChanged,
}: {
  ctx: AppContext;
  result: AnalysisResult;
  onChanged: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [picked, setPicked] = useState<Record<string, 'A' | 'B'>>(
    Object.fromEntries(result.choices.map((choice) => [choice.dilemmaId, choice.chosen])),
  );
  const [hints, setHints] = useState<CounterHint[]>(result.hints);
  const [busy, setBusy] = useState(false);

  async function pick(dilemma: Dilemma, side: 'A' | 'B') {
    setBusy(true);
    setPicked((current) => ({ ...current, [dilemma.id]: side }));
    try {
      const response = await ctx.client.choose(result.analysis.id, dilemma.id, side);
      setHints(response.hints);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  const answered = Object.keys(picked).length;

  return (
    <div className="analysis">
      <StepNav id={result.analysis.id} current={2} />

      <section className="panel">
        <h2>三个真实场景，你怎么选？</h2>
        <p className="muted">
          没有标准答案。选完我们会把你自己的取舍和 JD 里的信号对一遍 —— 如果两边冲突，我们会直接说出来。
        </p>
        <p className="muted small" data-testid="answered-count">
          已作答 {answered} / {result.dilemmas.length}
        </p>

        <ol className="dilemmas">
          {result.dilemmas.map((dilemma) => (
            <li key={dilemma.id} data-testid={`dilemma-${dilemma.id}`}>
              <div className="dilemma-head">
                <DimensionTag dilemma={dilemma} />
                <p className="dilemma-situation">{dilemma.situation}</p>
              </div>
              <div className="dilemma-options">
                {(['A', 'B'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    className={picked[dilemma.id] === side ? 'option picked' : 'option'}
                    onClick={() => pick(dilemma, side)}
                    disabled={busy}
                    data-testid={`dilemma-${dilemma.id}-${side}`}
                  >
                    <span className="option-key">{side}</span>
                    {side === 'A' ? dilemma.optionA : dilemma.optionB}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel">
        <h2>你自己的取舍 vs 这份 JD</h2>
        {hints.length === 0 ? (
          <p className="muted">先做完上面的取舍题。</p>
        ) : (
          <ul className="hints" data-testid="hints">
            {hints.map((hint) => (
              <li key={hint.id} className={hint.type === 'contradiction' ? 'hint contradiction' : 'hint blind-spot'}>
                <span className="tag tag-quiet">{hint.type === 'contradiction' ? '和你自己冲突' : '你的盲点'}</span>
                <p>{hint.text}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="cta-row">
        <button
          type="button"
          className="btn primary"
          disabled={answered === 0}
          onClick={() => navigate(`/a/${result.analysis.id}/verdict`)}
          data-testid="goto-verdict"
        >
          下一步：给出我的排除结论 →
        </button>
        <Link className="btn" to={`/a/${result.analysis.id}`}>
          回头看 JD 拆解
        </Link>
      </div>
    </div>
  );
}
