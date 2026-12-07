import { serve } from '@hono/node-server';
import { tryOpenDb } from '@zhidebian/db';
import { SAMPLE_HOSTS } from '@zhidebian/contracts';
import { createApp } from './routes.js';

const PORT = Number(process.env.PORT ?? 8787);
const { db, writable } = tryOpenDb();

if (writable) {
  db.seedSamples(SAMPLE_HOSTS);
} else {
  console.warn('[api] 数据库不可写，已降级为内存模式（本次结果不会保存）');
}

const app = createApp({ db });

serve({ fetch: app.fetch, port: PORT }, (info) => {
  const mode = process.env.LLM_API_KEY ? 'LLM 模式' : '离线引擎模式（未配置 LLM_API_KEY）';
  console.log(`[api] 职得辩 API 已启动 http://127.0.0.1:${info.port} · ${mode}`);
});
