import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AppContext } from '../App.js';

export function IntakePage({ ctx }: { ctx: AppContext }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'sample' | 'paste'>('sample');
  const [jobTitle, setJobTitle] = useState('');
  const [jdText, setJdText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(sampleId: string) {
    setBusy(sampleId);
    setError(null);
    try {
      const result = await ctx.client.analyze({ sampleId });
      navigate(`/a/${result.analysis.id}`);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function submitPaste() {
    setBusy('paste');
    setError(null);
    try {
      const result = await ctx.client.analyze({ jobTitle, jdText });
      navigate(`/a/${result.analysis.id}`);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="intake">
      <section className="hero">
        <h1>不是你不知道想干什么，是你没法排除任何一个选项。</h1>
        <p className="lede">
          招聘 JD 是用 HR 语言写的，面试官提问也有套路。我们把这两样东西翻成"这份工作每天到底在干什么"，
          每条结论都指回原文。看完你再决定：<strong>排除它，还是留着继续问</strong>。
        </p>
        <p className="muted small">
          先选一个你更好奇的岗位场景就行 —— 不用填专业、不用填性格、不用注册。
        </p>
      </section>

      <div className="tabs">
        <button type="button" className={tab === 'sample' ? 'tab active' : 'tab'} onClick={() => setTab('sample')}>
          选一个样例岗位（0 等待）
        </button>
        <button type="button" className={tab === 'paste' ? 'tab active' : 'tab'} onClick={() => setTab('paste')}>
          粘贴一段真实 JD
        </button>
      </div>

      {tab === 'sample' ? (
        <div className="grid">
          {ctx.samples.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="card sample-card"
              onClick={() => pick(sample.id)}
              disabled={busy !== null}
              data-testid={`sample-${sample.id}`}
            >
              <span className="card-kicker">
                {sample.industry} · {sample.businessLine}
              </span>
              <span className="card-title">{sample.jobTitle}</span>
              <span className="card-company">{sample.company}</span>
              <span className="card-hint">
                {busy === sample.id ? '正在把 JD 翻成工作语言…' : '看看这活儿每天到底在干什么 →'}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <section className="panel">
          <label className="field">
            <span>岗位名（例如：增长产品经理）</span>
            <input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} placeholder="岗位名" />
          </label>
          <label className="field">
            <span>把 JD 原文整段粘进来</span>
            <textarea
              rows={12}
              value={jdText}
              onChange={(event) => setJdText(event.target.value)}
              placeholder="直接从招聘软件复制，包含职责和要求两部分效果最好"
              data-testid="jd-input"
            />
          </label>
          <button type="button" className="btn primary" onClick={submitPaste} disabled={busy !== null} data-testid="analyze-btn">
            {busy === 'paste' ? '正在分析…' : '开始拆解这段 JD'}
          </button>
          <p className="muted small">
            提示：如果这段 JD 只写了福利和待遇、没写具体工作，我们不会替你编一份工作内容 —— 会直接告诉你"没写"。
          </p>
        </section>
      )}

      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
