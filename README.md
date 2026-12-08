# 新手村

**教在校生把「第一次」做成一件事的卡片应用。本期只做求职链四张卡。**

浦客松 2026 · 校园生活赛道 ｜ 仓库名沿用旧名 `职得辩`

---

## 1. 我们解决的问题

大学生正处在人生阶段的切换点：从「路径被父母安排好」走向「自己承担、自己面对」。轨道消失之后，会撞上一连串「第一次」——第一次找实习、第一次判断一个 offer 是不是白干、第一次写一份能投的简历、第一次在面试里反问。

这些「第一次」的共同点是：**没有现成且当下可用的解法**。

根因不是信息不足，而是**前人经验失效**：

- **经历不可迁移** —— 学长学姐能传结论，传不了判断过程；
- **前人经验已过期** —— 70 后父母的求职经验、几年前的「经验帖」，在时代巨变面前不再适用。

于是每一代人都要重走一遍。所以产品的铁律是：

> **不交付「前人经验的合集」，交付「可持续更新的行动路径」。**

## 2. 我们交付什么

不是知识合集，是**手里多一样东西**。

**每张卡固定七个模块**（四张卡必须同结构）：

`卡点时刻` / `最短动作` / **`做完了长这样`** / `去哪找资源` / `怎么自检` / `常见坑` / `耗时`

**每张卡结束必须留下三行「排除凭证」，第三行不许留空**：

- 我确认了什么
- 我排除了什么
- **我还不知道什么**（至少 1 条）

这一行是卡片诚实性的最小单位——留空说明我们还没帮他看清边界。

**每张卡末尾还有一行 `依据 ｜ 下次重新验证`**：写清依据材料的年份与来源，以及下次需要重新验证的时间。**写不出依据的卡宁可不上线**，因为它就是我们正在批评的那种「前人经验」。

### 本期四张卡（求职链）

| # | 卡片 | 用户带走的产出物 |
|---|---|---|
| ① | 如何第一次判断：我这个专业能去哪些岗位 | 10 个岗位名归成 3 组，圈出自己已具备的 1 项能力 |
| ② | 如何第一次判断：这个实习是不是在打杂 | 职责动词结构 + 五判据命中情况 + 3–5 条面试反问 |
| ③ | 如何第一次写出一份能投的简历 | 至少 1 条「我做了什么 + 影响是什么」 |
| ④ | 如何第一次在面试里反问 | 「我问了 X，对方原话是 Y，我更新的判断是 Z」 |

四张卡之间有流转：① 列出岗位族 → ② 贴 JD 判打杂并生成反问 → ④ 面试现场问出去、回答回写 ② → ③ 反推 JD 找出能力缺口。内容底稿见 [`docs/cards/四张卡-内容骨架.md`](docs/cards/四张卡-内容骨架.md)。

## 3. 当前代码实现状态（诚实版）

> ⚠️ 产品形态在 **2026-12-08** 由「JD 分析工具」切换为「新手村」卡片应用（决策 D-015，名称后由 D-021 定稿）。仓库里**已经跑得通的是切换之前的 JD 翻译引擎**——它是**卡② 的技术底座**（「打杂」判据的动词结构与证据溯源都由它算出来）。
>
> **卡片层尚未开工**：卡页路由 `/c/:cardId`、七模块壳组件、三行凭证填写组件都还没有。这一点不藏着。

| 层 | 现在能跑到哪 |
|---|---|
| `packages/contracts` | ✅ 类型 + zod schema（契约层唯一 schema 来源）+ 内置样例 + `V1_EXTRACT` / `V1_QUESTION` prompt 版本常量 |
| `packages/db` | ✅ Node 内置 `node:sqlite`（`DatabaseSync`）+ `0001_init` 迁移 + 幂等初始化；db 不可写时自动降级为内存存储并在 `/api/health` 暴露 |
| `apps/api` | ✅ Hono 服务端：`/api/health`、`/api/samples`、`/api/intake`、`/api/analyses`(POST/GET)、`choices`、`report`、`questions`、`feedback`、`/api/survey*` |
| 抽取引擎 | ✅ 证据溯源校验（结论必须能回指 JD 原文）+ `jdHash` 缓存复用 + 离线兜底 + 降级标签（过短 / 无职责句 / LLM 失败回退） |
| `apps/web` | ⚠️ React 18 + Vite，跑的是**旧的四步流程**（入口 → 现实卡 → 两难取舍 → 排除报告），**不是卡页路由**；断网时回退纯浏览器 demo 模式（内置离线引擎） |
| 四类人群调研 | ✅ 问卷 schema + 双口径判定（无提示回忆）+ CLI（`npm run survey*`）；真实回收仍待人工完成 |
| 测试 | ✅ `vitest` 6 个文件 **60 个用例全绿** |

**已知缺口**（不打算假装没有）：

- `npm run eval` → `scripts/eval.ts`、`npm run seed` → `packages/db/src/seed.ts` 在 `package.json` 里声明了，但这两个文件**目前不在仓库里**，两条脚本跑不通（`npm run eval` 是 AGENTS.md §7 的验收入口之一）；
- 卡片层任务 M9 / M10 全部未开工（见 [`specs/zhidebian/tasks.md`](specs/zhidebian/tasks.md)）；
- 四张卡的「**做完了长这样**」目前是示例骨架，标注 `【待真实素材】`，交付前必须换成真实材料或标注公开来源与年份。

## 4. 快速开始

```bash
# 环境：Node 20+（本机实测 Node 22.23.4 / npm 10.9.9），npm workspaces
npm install
npm run db:init     # 幂等初始化 data/zhidebian.db，写进 3 条内置样例岗位
npm run dev:api     # http://127.0.0.1:8787
npm run dev:web     # http://127.0.0.1:5173（Vite proxy 把 /api 转发到 8787）
```

**没有配置 LLM key 也能跑**，实测 `/api/health` 返回：

```json
{"ok":true,"mode":"offline","engineVersion":"V1_EXTRACT","dbWritable":true}
```

- **离线引擎模式**：服务端检测不到 `LLM_API_KEY` 时自动进入，用确定性引擎产出全部结论；
- **纯浏览器 demo 模式**：前端连不上后端时回退到 `packages/contracts` 里的离线引擎，零等待、断网可演示。

## 5. 环境变量

| 变量 | 说明 |
|---|---|
| `LLM_API_KEY` | **只允许存在于服务端 `.env`**（已 git 忽略）。任何情况下不得出现在 `apps/web` 代码、前端产物或客户端请求中 |
| `LLM_BASE_URL` | LLM 接口地址 |
| `LLM_MODEL` | 模型名 |
| `PORT` | API 端口，默认 **8787** |
| `DB_PATH` | SQLite 单文件路径，默认 `data/zhidebian.db` |

## 6. 验收命令

```bash
npm run build      # tsc(strict) + vite build，必须退出码 0
npm test           # vitest run，核心路径必须全绿
npm run db:init    # 幂等初始化数据库
npm run survey:tally  # 调研统计
```

本仓库当前实测：`npm run build` = 0，`npm test` = 0（6 文件 / 60 用例），`npm run db:init` = 0。

## 7. 目录结构

```
packages/contracts   # 类型 + zod schema + 内置样例 + prompt 版本常量（唯一合法的跨端共享路径）
packages/db          # node:sqlite 封装 + migration
apps/api             # Hono 服务端（LLM 代理 + 证据校验 + 调研接口）
apps/web             # React 18 + Vite 前端
scripts/survey.ts    # 调研 CLI
specs/zhidebian/     # PRD / 决策记录 / 计划 / 任务清单
docs/                # 四张卡内容底稿、调研材料、赛事要求
```

依赖方向是硬约束：`apps/web` 禁止 import `apps/api`，`apps/api` 禁止 import `apps/web`。

## 8. 三条不可绕过的产品铁律

1. **每条结论必须带来源。** 展示给在校生的任何结论条目，都必须能通过 `Evidence.quote` 在 JD 原文中定位（归一化后子串匹配）；匹配失败的条目不得进入结论区。
2. **JD 未提及必须显式标注。** 不准用模型常识补齐后当成 JD 结论输出；`mentioned=false` 的条目只能出现在「待验证项」。
3. **取舍与结论只能由用户产生。** `DilemmaChoice` 与 `ExclusionReport.verdict` 只能由用户操作写入，服务端不提供「自动选一个」的接口。

另外两条工程约束：**降级必须可见**（`degraded=true` / `status='partial'` 一律以固定标签暴露，不得静默）；**同输入同输出**（相同 `jdHash` + 相同 `engineVersion` 直接复用落库结果，不重复调用 LLM）。

## 9. 文档导航

| 文件 | 内容 |
|---|---|
| [`AGENTS.md`](AGENTS.md) | 工程约定（不可变约定，改代码前必须先读） |
| [`specs/zhidebian/spec.md`](specs/zhidebian/spec.md) | PRD：问题、竞品、目标与边界 |
| [`specs/zhidebian/decisions.md`](specs/zhidebian/decisions.md) | 决策记录（D-015 / D-018 / D-020 等） |
| [`specs/zhidebian/tasks.md`](specs/zhidebian/tasks.md) | 任务清单与三层验收 |
| [`docs/cards/四张卡-内容骨架.md`](docs/cards/四张卡-内容骨架.md) | 本期四张卡的内容底稿 |
| [`docs/赛事提交要求.md`](docs/赛事提交要求.md) | 赛事规则核实版（提交物、评分、扣分红线） |
| [`docs/submission.md`](docs/submission.md) | 作品描述 + 110 秒演示脚本 |
| [`docs/survey/`](docs/survey/) | 四类人群调研材料与报告 |

---

**面向评委的一句话**：我们做的不是又一个岗位信息工具，而是**帮在校生把「我排除了什么」留在他自己手里**——因为方向的选择，只能由他自己下。
