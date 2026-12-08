# AGENTS.md — 职得辩 工程约定

本文件是本仓库的**不可变约定**。任何 agent（含后续接手的 AI）在改动代码前必须先读本文件。若需变更下列任何一条，必须先修改本文件并说明理由，不得在代码里静默偏离。

- 项目：**新手村**（浦客松 2026 · 校园生活赛道，repo 名保留 `职得辩`）
- 产品形态：「新手村」卡片应用 —— 教大学生第一次做某件事，本期只做求职链 4 张卡（决策 D-015 / D-018 / D-020 / D-021）
- 规格与设计：`specs/zhidebian/spec.md`、`specs/zhidebian/plan.md`、`specs/zhidebian/decisions.md`、`docs/cards/四张卡-内容骨架.md`
- 交付节点：2026-12-08 提交材料 ｜ 2026-12-13 现场评审

## 变更记录

| 日期 | 变更 | 理由 |
|---|---|---|
| 2026-12-08 | 存储驱动由 `better-sqlite3` 改为 Node 内置 `node:sqlite` | `better-sqlite3` 在 Node 22.23.4 上 node-gyp 编译失败；`node:sqlite` 零依赖、免编译、同样满足单文件需求 |
| 2026-12-08 | 项目名增记「如何如何」；新增第 9 节「卡片契约」 | 产品形态由"JD 分析工具"改为"如何如何"卡片应用（D-015），契约字段必须像 3/4 节一样锁死，否则四张卡会长成四种结构 |
| 2026-12-08 | 新增第 10 节「卡片内容铁律」 | 新人接手最容易把内容写成"知识合集"而漏掉产出物；此节把"每张卡必须留下东西"写成不可变约定 |
| 2026-12-08 | 产品名由「如何如何」改为**「新手村」**（决策 D-021）；repo 名与已提交的仓库链接**不变** | 用户在资料表提交当天定名。"新手村"是一个用户能"进"的地方，而"如何如何"是抖音系列的内容标签，同名容易被评委归为内容合集；仓库名不改动以免牵动已填的提交链接 |

## 不可变约定

### 1. 技术栈（锁定，不引入替代）

- 语言：全仓 TypeScript（`strict: true`）。禁止新增 JavaScript 源文件。
- 前端：React 18 + Vite。禁止引入 Next.js / Vue / Svelte。
- 后端：Node 20 + Hono。禁止引入 Nest / Express / Fastify。
- 存储：SQLite 单文件（`data/zhidebian.db`），通过 Node 内置 **`node:sqlite`**（`DatabaseSync`；已封装为 `packages/db/src/sqlite.ts`，经 `createRequire` 取模块以绕开 Vite 对 `node:sqlite` 的解析错误）。禁止引入 Postgres / MySQL / 外部托管数据库。~~`better-sqlite3`~~ 已淘汰（Node 22 上编译失败）。
- 校验：`zod`（契约层唯一 schema 来源）。
- 样式：纯 CSS Modules 或单文件 CSS。禁止引入 UI 组件库（Tailwind / MUI / AntD 等）。
- 包管理：npm workspaces。禁止混用 pnpm/yarn lockfile。
- 测试：`vitest`。

### 2. 目录与依赖方向（硬约束）

```
packages/contracts   # 类型 + zod schema + 内置样例 + prompt 版本常量
packages/db          # migration + seed
apps/api             # Hono 服务端（LLM 代理 + 证据校验）
apps/web             # React 前端
scripts/eval.ts      # 评测脚本
```

- **`apps/web` 禁止 import `apps/api`；`apps/api` 禁止 import `apps/web`。**
- 唯一合法的跨端路径是 `packages/contracts`。
- 任何新共享类型必须先进 `packages/contracts`，禁止在两处各写一份。

### 3. 字段名（锁定，改字段名 = 破坏契约）

**`Analysis`**
`id` / `jobTitle` / `company` / `industry` / `businessLine` / `jdText` / `jdHash` / `sourceType` / `status` / `degraded` / `degradedReason` / `engineVersion` / `createdAt` / `durationMs`

**`RealityCard`**
`analysisId` / `roleType` / `dailyWork` / `deliverables` / `hardGates` / `hiddenGates` / `emphasized` / `missingInfo`

**`Evidence`**
`id` / `analysisId` / `fieldRef` / `quote` / `claim` / `mentioned` / `confidence`

**`ReverseQuestion`**
`id` / `analysisId` / `question` / `targetsGapRef` / `badAnswerSignal` / `sensitivity` / `adopted`

**`Dilemma` / `DilemmaChoice`**
`id` / `analysisId` / `situation` / `optionA` / `optionB` / `tags`
`id` / `dilemmaId` / `chosen` / `chosenAt`

**`CounterHint`**
`id` / `analysisId` / `type` / `text` / `refs`

**`ExclusionReport`**
`id` / `analysisId` / `excluded` / `reasons` / `personalSignals` / `unknowns` / `verdict` / `verdictBy` / `userNote` / `createdAt`

**`EvalCase` / `EvalRun`**
`id` / `jobTitle` / `jdText` / `tags` / `goldenNotes`
`id` / `engineVersion` / `caseCount` / `traceRate` / `hallucinationRate` / `hitRate` / `ranAt`

**`Feedback`**
`id` / `analysisId` / `fieldRef` / `rating` / `comment`

### 4. 状态枚举（锁定值，禁止新增字面量）

- `Analysis.status`：`pending` | `running` | `succeeded` | `partial` | `failed`
- `Analysis.sourceType`：`sample` | `user_text` | `user_upload`
- `ExclusionReport.verdict`：`excluded` | `not_excluded` | `undecided`
- `ExclusionReport.verdictBy`：`user`（**只允许这一个值**；AI 不得代表用户下结论）
- `ReverseQuestion.sensitivity`：`safe` | `caution`
- `CounterHint.type`：`contradiction` | `blind_spot`
- `Feedback.rating`：`useful` | `wrong` | `already_knew` | `surprising`
- `EvalCase.tags` 取值：`normal` | `extreme_short` | `pure_slogan` | `no_duties` | `mixed_language` | `jargon_heavy`

### 5. 端口与环境变量

- API 端口：**8787**（`PORT` 可覆盖，默认 8787）。
- Web 开发端口：**5173**（Vite 默认）；开发期通过 Vite proxy 把 `/api` 转发到 `http://127.0.0.1:8787`。
- 环境变量名锁定：`LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`、`PORT`、`DB_PATH`。
- **`LLM_API_KEY` 只允许存在于服务端**（`.env`，已 git 忽略）。任何情况下不得出现在 `apps/web` 代码、前端产物或客户端请求中。
- `.env*`、`*.pem`、`*.key`、`id_rsa*`、`.npmrc` 为只读保护路径。

### 6. 业务铁律（不可用工程手段绕过）

1. **每条结论必须带来源。** `RealityCard` 中任何展示给用户的结论条目，必须能通过 `Evidence.quote` 在 `jdText` 中定位（归一化后子串匹配）。匹配失败的条目不得进入结论区。
2. **JD 未提及必须显式标注。** 不得用模型常识补齐后当成 JD 结论输出；`mentioned=false` 的条目只能出现在"待验证项"。
3. **降级必须可见。** `degraded=true` / `status='partial'` / 模板推断，一律以固定黄色标签暴露，不得静默。
4. **取舍与结论只能由用户产生。** `DilemmaChoice`、`ExclusionReport.verdict` 只能由用户操作写入；服务端不得提供"自动选一个"的接口。
5. **同输入同输出。** 相同 `jdHash` + 相同 `engineVersion` 必须直接复用已落库结果，不重复调用 LLM。
6. **prompt 改动必须升版本。** `packages/contracts/src/prompt.ts` 中的 `V1_EXTRACT` / `V1_QUESTION` 一旦内容变更，必须新增版本号（如 `V2_EXTRACT`），并重跑 `npm run eval` 对比指标。

### 7. 验证命令（唯一的验收入口）

```
npm run build      # 全仓构建，必须退出码 0
npm test           # vitest，核心路径必须全绿
npm run eval       # 评测集跑分，产出 docs/eval-report.md
npm run db:init    # 幂等初始化数据库
```

- 禁止把"测试通过"等同于"功能完成"；三层验收（状态层 / 内容层 / 页面链路层）必须逐层留下证据。
- 页面展示的数字必须等于 API 返回，也必须等于数据库落库值；三者不一致即视为未完成。

### 8. Git 纪律

- 只在 `feat/zhidebian` 分支提交，禁止直接提交到 `main` / `master` / `develop` / `release*`。
- 提交前必须：`npm run build` 通过 + `npm test` 通过 + `specs/zhidebian/tasks.md` 中对应任务已勾选。
- 禁止 `git reset --hard`、`git clean -fdx`、`git checkout .` 等破坏性命令；需要时由人手动执行。
- 禁止 `git push --force`（`--force-with-lease` 允许）。

### 9. 卡片契约（锁定，四张卡必须同结构）

**`Card`**
`id` / `title` / `question` / `product` / `modules` / `basis` / `revalidateAt`

**`Card.modules` 的七个键（缺任一个即 schema 校验失败，禁止增删）**
`trigger`（卡点时刻） / `actions`（最短动作） / `doneLooksLike`（**做完了长这样**） / `resources`（去哪找资源） / `selfCheck`（怎么自检） / `pitfalls`（常见坑） / `duration`（耗时）

**`CardStep`**
`id` / `cardId` / `order` / `text` / `estMinutes`

**`Voucher`（排除凭证）**
`id` / `cardId` / `sessionId` / `confirmed` / `excluded` / `unknowns` / `stuckAt` / `createdAt`

- `Voucher.unknowns` **不得为空数组**（schema `min(1)`）：第三行"我还不知道什么"不许留空。
- `Card.basis` / `Card.revalidateAt` 为必填：每张卡必须写清依据材料的年份与来源，以及下次重新验证时间。
- 卡片路由锁定：入口 `/`（问"你想做成哪件事"）｜卡页 `/c/:cardId`｜卡② 工作区 `/c/interview-basics/*`。
- 卡片接口锁定：`GET /api/cards`、`GET /api/cards/:id`、`POST /api/cards/:id/voucher`（**只能由用户操作产生**，`unknowns` 空 → 400）、`POST /api/cards/interview-basics/link`。

### 10. 卡片内容铁律（不可用"内容更全"绕过）

1. **每张卡必须有产出物。** 没有"做完了长这样"的卡不得上线（构建期即拒绝）。读者读完不该只"知道更多"，而要**手里多一样东西**。
2. **"我还不知道什么"不许留空。** 留空说明我们还没有帮他看清边界；这一行是卡片诚实性的最小单位。
3. **每张卡必须带依据与重新验证时间。** 写不出依据的卡宁可不上——它就是我们批评的"前人经验"。
4. **不做"存在型第一次"。** 没有"做完了"判据的问题（如"第一次没有既定轨道该去往何处"）不做成卡；只在入口用一句话承认它存在，然后说清我们做的是他明天要面对的那件具体的事。
5. **给方法不给对照表。** 岗位族、简历句式、反问清单都不能只给结论清单：必须给出**能反复使用的操作步骤**（如"抄满 10 个岗位名再归类"），否则卡片会随行情过期。
6. **一切对外表述锚定在校生。** 面向评委与卡面文案中，"用户"是**在校生**（大三下找第一份实习、大四秋招前的岔路口），不出现"求职者"。依据：官网"作品明显偏离申报赛道，扣 5–10 分"。

### 11. 验证命令补充

```
npm run survey:tally   # 调研统计（P2 保留）
```
