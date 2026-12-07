/**
 * 四类人群调研：导入 + 统计。
 *
 * 用法：
 *   npx tsx scripts/survey.ts import  --file docs/survey/responses.jsonl
 *   npx tsx scripts/survey.ts tally   [--out docs/survey/survey-report.md]
 *   npx tsx scripts/survey.ts demo    # 用内置样例回答跑一遍，验证口径没写坏
 *
 * 设计原则：自我认知（selfClass）与行为证据（behavioralClass）必须分别统计，
 * 不一致本身就是最重要的发现，不允许只报一个数。
 */
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { AUDIENCE_CLASSES, codeSurveyResponse, surveyResponseSchema, tallySurvey, type AudienceClass, type SurveyResponse } from '@zhidebian/contracts';
import { openDb, tryOpenDb } from '@zhidebian/db';

const CLASS_LABEL = new Map(AUDIENCE_CLASSES.map((item) => [item.id as AudienceClass, item.label]));

function parseArgs(argv: string[]) {
  const args = { command: argv[0] ?? 'tally', file: '', out: '' };
  for (let i = 1; i < argv.length; i += 1) {
    if (argv[i] === '--file') args.file = argv[i + 1] ?? '';
    if (argv[i] === '--out') args.out = argv[i + 1] ?? '';
  }
  return args;
}

function readJsonl(path: string): SurveyResponse[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('//'))
    .map((line, index) => {
      const parsed = surveyResponseSchema.safeParse(JSON.parse(line));
      if (!parsed.success) {
        throw new Error(`第 ${index + 1} 行不符合问卷结构：${parsed.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`);
      }
      return parsed.data;
    });
}

function bar(count: number, total: number, width = 24): string {
  if (total === 0) return '';
  return '█'.repeat(Math.max(count === 0 ? 0 : 1, Math.round((count / total) * width)));
}

function renderReport(rows: SurveyResponse[]): string {
  const tally = tallySurvey(rows);
  const lines: string[] = [];
  lines.push('# 四类人群调研报告（自动生成，勿手改）');
  lines.push('');
  lines.push(`- 生成时间：${new Date().toISOString()}`);
  lines.push(`- 有效样本：**${tally.total}**`);
  lines.push(`- 平均"我知道该往哪走"信心（1-5）：**${tally.averageConfidence}**`);
  lines.push('');
  lines.push('## 口径一：自我认知（问"你最像哪一种"）');
  lines.push('');
  lines.push('| 类型 | 说明 | 人数 | 占比 | |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const item of AUDIENCE_CLASSES) {
    const count = tally.bySelfClass[item.id as AudienceClass];
    const pct = tally.total === 0 ? 0 : Math.round((count / tally.total) * 100);
    lines.push(`| ${item.id} | ${item.label} | ${count} | ${pct}% | ${bar(count, tally.total)} |`);
  }
  lines.push('');
  lines.push('## 口径二：行为证据（凭"说不出岗位名 + 过去 3 个月做过什么"判定）');
  lines.push('');
  lines.push('| 类型 | 说明 | 人数 | 占比 | |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const item of AUDIENCE_CLASSES) {
    const count = tally.byBehavioralClass[item.id as AudienceClass];
    const pct = tally.total === 0 ? 0 : Math.round((count / tally.total) * 100);
    lines.push(`| ${item.id} | ${item.label} | ${count} | ${pct}% | ${bar(count, tally.total)} |`);
  }
  lines.push('');
  lines.push('## 交叉判定（这才是结论）');
  lines.push('');
  lines.push(`- 自我认知口径的最大群体：**${tally.dominantBySelf ?? '样本不足'}**${tally.dominantBySelf ? `（${CLASS_LABEL.get(tally.dominantBySelf)}）` : ''}`);
  lines.push(`- 行为证据口径的最大群体：**${tally.dominantByBehavior ?? '样本不足'}**${tally.dominantByBehavior ? `（${CLASS_LABEL.get(tally.dominantByBehavior)}）` : ''}`);
  lines.push(`- 两口径是否一致：**${tally.口径一致 ? '一致' : '不一致'}**`);
  lines.push(`- 自我认知与行为矛盾的人数：**${tally.conflictingCount}**（自称有探索意识却什么都没做，或自称完全不了解却能说出很多岗位）`);
  lines.push('');
  if (tally.total < 8) {
    lines.push('> 结论：样本不足 8 份，**还不能下结论**。不要用这份数据改 MVP 主攻人群。');
  } else if (tally.口径一致) {
    lines.push(`> 结论：两个口径都指向 ${tally.dominantByBehavior}（${CLASS_LABEL.get(tally.dominantByBehavior!)}），可以把 MVP 主攻人群写死。`);
  } else {
    lines.push(`> 结论：两口径不一致——自我认知指向 ${tally.dominantBySelf}，行为证据指向 ${tally.dominantByBehavior}。`);
    lines.push(`> **按行为证据口径（${tally.dominantByBehavior}）设计**，因为它不能被社会赞许性伪造。同时说明：学生对自己的判断本身存在 ${tally.conflictingCount} 例偏差，这本身就是产品价值的一部分。`);
  }
  lines.push('');
  lines.push('## 渠道分布');
  lines.push('');
  for (const [channel, count] of Object.entries(tally.byChannel).sort((a, b) => b[1] - a[1])) {
    lines.push(`- ${channel}：${count}`);
  }
  lines.push('');
  lines.push('## 学生最想知道的一条信息（反向校验我们做的字段对不对）');
  lines.push('');
  if (tally.topWantToKnow.length === 0) lines.push('（暂无）');
  for (const item of tally.topWantToKnow) lines.push(`- ${item.text} ×${item.count}`);
  lines.push('');
  return lines.join('\n');
}

function demoRows(): SurveyResponse[] {
  const make = (partial: Partial<SurveyResponse> & { id: string }): SurveyResponse => ({
    createdAt: new Date().toISOString(),
    channel: 'demo',
    school: '',
    grade: '大三',
    major: '',
    selfClass: 'C2',
    recallJobsRaw: '',
    actions: [],
    confidence: 3,
    wantToKnow: '',
    ...partial,
  });
  return [
    make({ id: 'd1', selfClass: 'C1', recallJobsRaw: '', confidence: 1 }),
    make({ id: 'd2', selfClass: 'C1', recallJobsRaw: '不知道', confidence: 2, wantToKnow: '我这个专业到底能投什么' }),
    make({ id: 'd3', selfClass: 'C2', recallJobsRaw: '产品经理' }),
    make({ id: 'd4', selfClass: 'C3', recallJobsRaw: '会计', wantToKnow: '转行能去哪、要怎么开始' }),
    make({ id: 'd5', selfClass: 'C4', recallJobsRaw: '产品、运营、市场、财务', actions: ['搜过岗位介绍或 JD', '问过学长学姐/老师'], confidence: 4 }),
  ];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === 'demo') {
    const text = renderReport(demoRows());
    console.log(text);
    return;
  }

  const { db, writable } = tryOpenDb();
  if (!writable) {
    throw new Error(`数据库不可写，无法导入调研数据：${db.openError ?? '未知原因'}`);
  }

  if (args.command === 'import') {
    const file = resolve(args.file || 'docs/survey/responses.jsonl');
    const rows = readJsonl(file);
    if (rows.length === 0) {
      console.log(`没有可导入的记录：${file} 不存在或为空。`);
      return;
    }
    for (const row of rows) db.saveSurveyResponse(row);
    const tally = tallySurvey(db.listSurveyResponses());
    console.log(`已导入 ${rows.length} 条（去重后库内共 ${tally.total} 条）。`);
    console.log(`自我认知口径最大群体：${tally.dominantBySelf ?? '样本不足'}；行为证据口径最大群体：${tally.dominantByBehavior ?? '样本不足'}；口径一致：${tally.口径一致}`);
    return;
  }

  if (args.command === 'add') {
    // 现场访谈用：一行一条，直接追加进 jsonl，再决定何时 import。
    const file = resolve(args.file || 'docs/survey/responses.jsonl');
    mkdirSync(dirname(file), { recursive: true });
    const row = JSON.parse(readFileSync(0, 'utf8')) as SurveyResponse;
    const parsed = surveyResponseSchema.parse(row);
    appendFileSync(file, `${JSON.stringify(parsed)}\n`, 'utf8');
    console.log(`已追加到 ${file}：${parsed.id}`);
    return;
  }

  // tally
  const rows = db.listSurveyResponses();
  const text = renderReport(rows);
  if (args.out) {
    const out = resolve(args.out);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text, 'utf8');
    console.log(`报告已写入 ${out}`);
  } else {
    console.log(text);
  }
}

main().catch((error) => {
  console.error(`调研脚本失败：${(error as Error).message}`);
  process.exitCode = 1;
});
