import { SAMPLE_HOSTS } from '@zhidebian/contracts';
import { defaultDbPath, openDb } from './index.js';

const db = openDb(defaultDbPath());
db.seedSamples(SAMPLE_HOSTS);
const count = db.raw.prepare('SELECT COUNT(*) AS n FROM sample_hosts').get() as { n: number };
console.log(`[db:init] 数据库就绪：${defaultDbPath()}`);
console.log(`[db:init] 内置样例岗位：${count.n} 条；已有分析记录：${db.countAnalyses()} 条（幂等执行，不清空既有数据）`);
db.raw.close();
