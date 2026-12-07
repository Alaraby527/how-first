import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import type { AnalysisResult, ReportVerdict, SampleHost } from '@zhidebian/contracts';
import { resolveClient, type Client } from './api.js';
import { IntakePage } from './pages/Intake.js';
import { RealityPage } from './pages/Reality.js';
import { ChallengePage } from './pages/Challenge.js';
import { VerdictPage } from './pages/Verdict.js';

export interface AppContext {
  client: Client;
  mode: string;
  engineVersion: string;
  samples: SampleHost[];
}

function Header({ mode, engineVersion }: { mode: string; engineVersion: string }) {
  const modeLabel =
    mode === 'llm'
      ? { text: 'AI 抽取模式', cls: 'tag tag-ok' }
      : mode === 'demo'
        ? { text: '演示模式（浏览器内引擎 · 无后端）', cls: 'tag tag-demo' }
        : { text: '离线引擎模式（未配置 LLM_API_KEY）', cls: 'tag tag-warn' };
  return (
    <header className="app-header">
      <Link to="/" className="brand">
        <span className="brand-mark">职得辩</span>
        <span className="brand-sub">排除法 · 招聘语言 → 工作语言</span>
      </Link>
      <div className="header-right">
        <span className={modeLabel.cls} data-testid="mode-tag">
          {modeLabel.text}
        </span>
        <span className="tag tag-quiet" data-testid="engine-version">
          {engineVersion}
        </span>
      </div>
    </header>
  );
}

function AnalysisLoader({ ctx }: { ctx: AppContext }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    ctx.client
      .get(id)
      .then(setResult)
      .catch((cause: Error) => setError(cause.message));
  }, [ctx.client, id]);

  const reload = useCallback(async () => {
    if (!id) return;
    setResult(await ctx.client.get(id));
  }, [ctx.client, id]);

  if (error) {
    return (
      <section className="panel">
        <h2>读不到这条分析</h2>
        <p className="muted">{error}</p>
        <button type="button" className="btn" onClick={() => navigate('/')}>
          回到入口
        </button>
      </section>
    );
  }
  if (!result) return <section className="panel muted">正在读取分析结果…</section>;

  return (
    <Routes>
      <Route index element={<RealityPage ctx={ctx} result={result} />} />
      <Route
        path="challenge"
        element={<ChallengePage ctx={ctx} result={result} onChanged={reload} />}
      />
      <Route path="verdict" element={<VerdictPage ctx={ctx} result={result} onSaved={reload} />} />
    </Routes>
  );
}

export function App() {
  const [ctx, setCtx] = useState<AppContext | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { client, mode, engineVersion } = await resolveClient();
        const samples = await client.samples();
        if (alive) setCtx({ client, mode, engineVersion, samples });
      } catch (error) {
        if (alive) setBootError((error as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const shell = useMemo(() => {
    if (bootError) {
      return (
        <section className="panel">
          <h2>启动失败</h2>
          <p className="muted">{bootError}</p>
        </section>
      );
    }
    if (!ctx) return <section className="panel muted">正在启动…</section>;
    return (
      <Routes>
        <Route path="/" element={<IntakePage ctx={ctx} />} />
        <Route path="/a/:id/*" element={<AnalysisLoader ctx={ctx} />} />
        <Route
          path="*"
          element={
            <section className="panel">
              <h2>没有这个页面</h2>
              <Link className="btn" to="/">
                回到入口
              </Link>
            </section>
          }
        />
      </Routes>
    );
  }, [bootError, ctx]);

  return (
    <div className="app">
      <Header mode={ctx?.mode ?? '…'} engineVersion={ctx?.engineVersion ?? '…'} />
      <main className="app-main">{shell}</main>
      <footer className="app-footer muted">
        每条结论都必须能在 JD 原文中定位；JD 没写的，一律进"待确认"，不猜。
        取舍与结论只能由你自己下。
      </footer>
    </div>
  );
}

export type { ReportVerdict };
