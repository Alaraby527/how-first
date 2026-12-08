# 设计方案（七层）

- 关联规格：[`spec.md`](spec.md) ｜ 决策：[`decisions.md`](decisions.md) ｜ 内容底稿：[`../../docs/cards/四张卡-内容骨架.md`](../../docs/cards/四张卡-内容骨架.md)
- 目标交付：2026-12-08 提交材料；2026-12-13 现场游园评审（2 分钟演示 + 1 分钟问答）
- 产品形态：**「新手村」卡片应用**（D-015，名称见 D-021），本期只做求职链 4 张卡

## 0. 一句话方案

用户带着一件**明天就要面对的"第一次"**进来（不问专业、不问性格）→ 选一张卡 → 照卡上的**最短动作**当场做完（3–5 步）→ 得到可带走的产出物（3 类岗位／一句能写进简历的话／一条能问的与对方答的）→ 填**排除凭证三行**（我确认了什么／我排除了什么／我还不知道什么）→ 标记"我卡在哪里"。

其中卡②（判断实习是否打杂）复用 JD 引擎：把**招聘语言**翻译成**工作语言**，每条结论附 JD 原文出处，用"积累效应"五判据给判据而非给标签。**产品交付的是方法，不是答案。**

## 1. 数据层（Data Layer）

### 1.1 数据实体

| 实体 | 说明 | 关键字段 | 来源 |
|---|---|---|---|
| `SampleHost` | 内置样例岗位（零门槛入口） | `id`、`jobTitle`、`company`、`industry`、`businessLine`、`jdText`、`displayOrder` | 内置 JSON |
| `Analysis`（分析会话） | 一次分析的主记录 | `id`、`jobTitle`、`company`、`industry`、`businessLine`、`jdText`、`jdHash`、`sourceType`(`sample`\|`user_text`\|`user_upload`)、`status`(`pending`\|`running`\|`succeeded`\|`partial`\|`failed`)、`degraded`(bool)、`engineVersion`、`createdAt`、`durationMs` | 用户输入 + 服务端 |
| `RealityCard`（岗位实况卡） | 一次分析的结构化产出 | `analysisId`、`roleType`、`dailyWork[]`、`deliverables[]`、`hardGates[]`、`hiddenGates[]`、`emphasized[]`、`missingInfo[]` | LLM 抽取 |
| `Evidence`（证据条目） | **证据溯源的最小单元** | `id`、`analysisId`、`fieldRef`(指向 RealityCard 的哪个字段)、`quote`(JD 原文片段)、`claim`(结论句)、`mentioned`(bool，false=JD未提及)、`confidence` | LLM 抽取 + 服务端校验 |
| `ReverseQuestion`（面试反问） | 可当面问出口的问题 | `id`、`analysisId`、`question`、`targetsGapRef`(对应哪条 missingInfo)、`badAnswerSignal`(听到什么回答算不合适)、`sensitivity`(`safe`\|`caution`)、`adopted`(bool，用户勾选) | LLM 生成 + 用户勾选 |
| `Dilemma`（两难场景） | 从 JD 反推的真实工作冲突 | `id`、`analysisId`、`situation`、`optionA`、`optionB`、`tags[]` | LLM 生成 |
| `DilemmaChoice`（用户取舍） | **必须由用户点选** | `id`、`dilemmaId`、`chosen`(`A`\|`B`)、`chosenAt` | 用户操作（AI 不得代填） |
| `CounterHint`（反证提示） | 针对用户选择的回看 | `id`、`analysisId`、`type`(`contradiction`\|`blind_spot`)、`text`、`refs[]` | LLM 生成 + 规则校验 |
| `ExclusionReport`（排除报告） | **核心交付物** | `id`、`analysisId`、`excluded[]`、`reasons[]`(≥2 且可回指)、`personalSignals[]`、`unknowns[]`、`verdict`(`excluded`\|`not_excluded`\|`undecided`)、`verdictBy`(`user`)、`userNote`、`createdAt` | 用户确认 + LLM 草稿 |
| `EvalCase`（评测样本） | 幻觉率/溯源率的测量装置 | `id`、`jobTitle`、`jdText`、`tags[]`(`extreme_short`\|`pure_slogan`\|`no_duties`\|`normal`)、`goldenNotes` | 人工构造 + 公开 JD |
| `EvalRun` | 一次评测执行 | `id`、`engineVersion`、`caseCount`、`traceRate`、`hallucinationRate`、`hitRate`、`ranAt` | 评测脚本 |
| `Feedback`（改进产物） | 用户当场提交的判定 | `id`、`analysisId`、`fieldRef`、`rating`(`useful`\|`wrong`\|`already_knew`\|`surprising`)、`comment` | 用户操作 |

### 1.2 存储方案

- **主存储**：SQLite 单文件（`data/zhidebian.db`）。理由：单人 7 天工期、无并发压力、零运维；现场演示不依赖网络数据库。
- **迁移**：`packages/db/migrations/0001_init.sql` 单一幂等初始化脚本，`npm run db:init` 可重复执行不清空数据。
- **内置样例**：`packages/contracts/src/samples.ts` 随代码走，首次启动 seed 进 `sample_hosts` 表；演示不依赖数据库预置状态。
- **隐私边界**：JD 文本可能含公司内部信息，**只存本地 → 不接第三方分析平台**；调用 LLM 时仅传 JD 文本 + 岗位名，不传用户身份信息。

### 1.3 数据一致性契约

- `Analysis.jdHash` = JD 文本 + 岗位名 + 公司 + 业务线的 SHA-256；**命中缓存不重复调用 LLM**（省算力、稳演示、保证同输入同输出）。
- 每次分析写入 `engineVersion`（prompt 版本号），使"这次结果的来源"可追溯。
- `Evidence` 与 `RealityCard` 的 `fieldRef` 必须强一致：页面上任何一条结论，点击即可定位到 `Evidence.quote`；无 `quote` 且 `mentioned=false` 的条目**不得渲染为结论**。

## 2. 评测层（核心业务层，Evaluation Layer）

这是本产品的核心，不是附属。

### 2.1 质量判据（对应 AC-2 / AC-3 / AC-4）

| 判据 | 定义 | 目标 | 测量方式 |
|---|---|---|---|
| **证据溯源率 traceRate** | 有 JD 原文出处（`Evidence.mentioned=true` 且 `quote` 能在 JD 中定位）的结论条目 / 全部结论条目 | ≥ 90% | 服务端自动校验：对每条 `quote` 做归一化（去空格/全半角）后在 `jdText` 中做子串匹配 |
| **幻觉率 hallucinationRate** | JD 中无依据且未标注"JD 未提及"的条目 / 全部条目 | ≤ 5% | 自动校验（quote 匹配失败且 mentioned=true 的直接计为幻觉）+ 人工抽检 |
| **洞察命中率 hitRate** | 用户标记"这条是我之前没想到的"的条目 / 展示条目 | ≥ 60% | `Feedback.rating='surprising'` 埋点 |
| **降级正确率 degradeRate** | 极端输入（`extreme_short`/`pure_slogan`/`no_duties`）被正确标 `degraded=true` 且走模板路径 / 极端输入总数 | ≥ 90% | 评测脚本 |

### 2.2 评测集（`EvalCase`，构建前先于 MVP 开发）

- **规模**：MVP 阶段 ≥ 20 条；其中极端输入 ≥ 5 条（`extreme_short` 2 条、`pure_slogan` 1 条、`no_duties` 2 条）。
- **构成**（无可信线上 query，按人工构造 + 公开 JD 各半）：
  - 公开真实 JD 12 条：覆盖技术/产品/运营/销售/职能 5 类，含 1 人公司与大厂各 1 条；
  - 人工构造 bad case 5 条：纯福利话术、无职责句、只有岗位名+薪资、中英混杂、含大量内部黑话（如"闭环/赋能/对齐"）；
  - 极端输入 5 条（与上条部分重叠，单列计数）。
- **标注**：每条 JD 人工写 `goldenNotes`（这份工作真实在干什么、哪 3 句话是关键、JD 缺什么）。
- **执行**：`npm run eval` → 读取全部 `EvalCase` → 跑分析管线 → 输出 `EvalRun` 记录 + `docs/eval-report.md`（逐条列出 traceRate/hallucinationRate 与失败样本原文）。

### 2.3 三种评测方式

- **自动**：traceRate、hallucinationRate、degradeRate、格式合规（JSON schema 校验）、耗时 P95。
- **人工**：抽取 10 条结论逐条判定；bad case 全部人工复核。
- **LLM-as-judge（辅助，不单独作为通过依据）**：用第二个 prompt 判断"实况卡的 dailyWork 是否与 JD 一致"，与人工判定比对，只用于发现分歧点。

### 2.4 卡片层评测（形态切换后新增，对应 AC-14 / AC-16 / AC-17）

| 判据 | 定义 | 目标 | 测量方式 |
|---|---|---|---|
| **卡片闭环率** | 产出三行凭证的会话 / 进入任一张卡的会话 | ≥ 70% | 服务端事件：`POST /api/cards/:id/voucher` 成功写入 / 卡片入口曝光 |
| **三栏标注完整率** | 页面条目中"现象/推断/未提及"标注齐全且无混排的比例 | 100% | 自动校验渲染数据结构（`mentioned` + `quote` 组合），人工抽检界面 |
| **依据标注率** | 四张卡中带 `依据：__ ｜ 下次重新验证：__` 的卡数 / 4 | 100% | 内容层静态校验（schema 必填字段） |
| **凭证非空率** | 第三行"我还不知道什么"非空的比例 | 100% | schema 强制 + 单测 |

**这一层为什么必须单列**：形态从"JD 分析工具"改为"卡片应用"后，最大的失败模式不是幻觉，而是**做完什么都没留下（退化成内容合集）**。AC-14/AC-16/AC-17 就是为这个失败模式设的测量装置。

## 3. 执行层（Execution Layer）

### 3.1 包结构（契约优先，跨端只走 contracts）

```
packages/contracts/   # 唯一跨端契约：类型、zod schema、内置样例、prompt 版本常量
apps/api/             # Node + TypeScript + Hono，LLM 代理与校验（禁止被 apps/web 直接 import）
apps/web/             # React + TypeScript + Vite，页面与交互（禁止 import apps/api）
scripts/eval.ts       # 评测脚本（npm run eval）
data/                 # SQLite 数据库文件（git 忽略）
```

### 3.2 分析管线（`POST /api/analyses`）

1. **归一化**：拼接 `jobTitle + company + businessLine + jdText`，计算 `jdHash`；命中缓存直接返回既有 `Analysis` 全量结果。
2. **输入体检**（不调用 LLM）：JD 去空格后字符数 < 120、或职责句数量为 0 → 标记 `degraded=true`，附 `degradedReason`。
3. **抽取并结构化**（LLM 调用 1，`engineVersion=V1_EXTRACT`）：使用强制 JSON 输出的 prompt，要求模型为**每条结论同时给出 `quote` 原文片段**；返回后用 zod 校验 schema。
4. **证据校验**（服务端，不调 LLM）：对每条 `quote` 归一化后在 `jdText` 中查找：
   - 命中 → `mentioned=true`、写入 `Evidence`；
   - 未命中 → 若模型标了"JD 未提及" → `mentioned=false` 保留为"待验证项"；否则**降级为 missingInfo 并计入幻觉率**，页面上不得作为结论展示。
5. **生成反问与两难**（LLM 调用 2，`engineVersion=V1_QUESTION`）：输入为"缺失信息清单 + 隐性门槛"，**不重复传完整 JD**，强制每个问题带 `badAnswerSignal`。
6. **落库**：写入 `Analysis` / `RealityCard` / `Evidence` / `ReverseQuestion` / `Dilemma`，返回 `analysisId`。
7. **用户交互**：`POST /api/analyses/:id/choices`（两难选择）、`POST /api/analyses/:id/report`（生成并保存排除报告）、`PATCH /api/questions/:id`（勾选采纳）。
8. **反证提示**：用户完成全部两难后，**先用规则检查**（同一 `tags` 下的选择是否互相矛盾）→ 再有矛盾时调 LLM 生成口语化反证文本；无矛盾不调用 LLM，直接给"盲点提示"。

### 3.3 LLM 工程约束

- **服务端代理**：`LLM_API_KEY` 只在服务端环境变量；前端绝不接触 key。
- **强制结构化**：要求 JSON 输出 + zod 校验 + 最多 2 次重试；两次仍失败 → `status='partial'`，已抽到的字段照常展示并提示"部分内容未能生成"。
- **幂等**：同 `jdHash` + 同 `engineVersion` 直接读库。
- **降本**：内置样例的完整结果**预先跑好并落库**（seed），现场演示零等待、零网络风险。
- **超时**：单次 LLM 调用 45s 超时；超时按 `partial` 处理并给出重试按钮。

### 3.4 前端结构

```
/                        卡片入口（"你想做成哪件事"，零门槛，四张卡并列）
/c/:cardId               卡片页：七模块（卡点时刻／最短动作／做完了长这样／去哪找资源／怎么自检／常见坑／耗时）
/c/interview-basics/*    卡② 的工作区（JD 实况卡 → 取舍 → 反向提问 → 凭证）
/analyze/:analysisId     岗位实况卡（每条结论可点开溯源原文）
/questions/:analysisId   面试反问卡（勾选"我会去问"，带敏感性标注）
/dilemmas/:analysisId    场景取舍（两难选择 + 反证提示）
/report/:analysisId      排除凭证（三行 + 一句话结论）
```

### 3.5 卡片框架实现（M9）

**契约（`packages/contracts/src/cards.ts`，新增）**

```ts
CardModule = 'trigger' | 'actions' | 'done_looks_like' | 'resources'
           | 'self_check' | 'pitfalls' | 'duration'
Card       { id; title; question; modules: Record<CardModule, string[]>; basis; revalidateAt }
CardStep   { id; cardId; order; text; estMinutes }
Voucher    { id; cardId; sessionId; confirmed[]; excluded[]; unknowns[]; stuckAt?; createdAt }
```

- `modules` 的七个键是**锁定字段**（AGENTS.md 不可变约定），缺任一个即 schema 校验失败 → 单测直接拒绝。
- `Voucher.unknowns` **不得为空数组**（`min(1)`）：这是"我还不知道什么"不许留空的工程落地，也是 AC-14 与 AC-15 的数据来源。
- `Card.basis` / `Card.revalidateAt` 为必填 → AC-17（依据年份与重新验证时间）不可能被漏写。

**接口**

| 接口 | 作用 | 约束 |
|---|---|---|
| `GET /api/cards` | 四张卡列表（入口页） | 只读 |
| `GET /api/cards/:id` | 单卡七模块 + 步骤 | 只读 |
| `POST /api/cards/:id/voucher` | 写入用户三行凭证 | **只能由用户操作产生**；`unknowns` 为空 → 400 |
| `POST /api/cards/interview-basics/link` | 把某次 `analysisId` 挂到卡② 工作区 | 让引擎产出回流进卡片 |

**跨卡流转（本期必须体现，对应 AC-15）**：卡① 产出的岗位族 → 作为卡② 的输入候选；卡② 判"打杂"时用到的取舍（"我最不能接受失去什么"）→ 作为卡④ 反问的排序依据；卡④ 拿回的真实回答 → **回写卡② 的判断**；卡② 的产出物句子 → 直接进卡③ 的简历句式。**这条链必须在同一次会话内可演示（实际数据流，不是文案宣称）。**

## 4. 异常层（Exception Layer）

| 编号 | 异常 | 触发条件 | 处理策略 | 用户可见反馈 |
|---|---|---|---|---|
| E1 | JD 过短 | 归一化后 < 120 字符 | `degraded=true`，走同类模板 + 显式标注 | "你提供的 JD 信息较少，以下结论基于同类岗位模板推断，请重点在面试中确认" |
| E2 | 纯福利话术/无职责句 | 职责动作词命中数为 0 | 同上，并把"这份 JD 没写职责"本身作为洞察输出 | "这段 JD 只写了待遇，没写工作内容——这本身是一个信号" |
| E3 | LLM 返回非 JSON | zod 校验失败 | 重试 2 次 → 仍失败则 `partial` | "生成结果不完整，已展示可用部分" + 重试按钮 |
| E4 | LLM 超时 | > 45s | 中止本次调用，保留已完成步骤 | 同上 + "网络较慢，可重试" |
| E5 | 证据溯源失败 | `quote` 在 JD 中匹配不到且模型未标未提及 | **从结论区移除**，转入"待验证项"并计幻觉 | 结论区不展示；"待验证项"里可见，可一键加入提问清单 |
| E6 | 用户中途退出 | 分析完成但未生成报告 | 保留 `Analysis`，首页展示"继续上次分析" | 首页出现续做入口 |
| E7 | 空输入/粘贴图片 | JD 字段为空或仅含空格 | 前端拦截，不发请求 | 输入框下方即时提示，不消耗 LLM 调用 |
| E8 | 数据库不可写 | SQLite 写入异常 | 内存降级：本次分析结果照常返回但不落库 | 顶部条提示"本次结果未保存，请截图保留" |
| E9 | LLM API Key 未配置 | 服务端环境变量缺失 | 启动时健康检查失败，直接进入**演示模式**（只读样例数据） | 首页横幅"当前为演示数据模式" |
| E10 | 两难场景数量不足 | LLM 只生成 < 3 个 | 用通用场景池补齐，并标注"通用场景" | 场景卡片右上角标"通用" |
| E11 | 卡片七模块缺失 | 内容录入时缺任一模块 | schema 拒绝写入；构建期报错 | 该卡不出现在入口页（宁可少一张，不出半张） |
| E12 | 凭证第三行留空 | 用户提交时 `unknowns` 为空 | 400 拒绝，不落库 | "这一行不能空——留空说明我们帮你看得还不够细，请写下你最不确定的一点" |
| E13 | 卡片内容过期 | 超过 `revalidateAt` 未复核 | 卡顶部显示"依据 2026 秋招行情，正在重新核实" | 黄色标签，不隐藏 |
| E14 | 用户只想看不想做 | 读了步骤但未做任何动作 | 不阻塞浏览，但入口页与卡尾明确标"这张卡的产出物是 ____，不做就没有" | 卡尾固定展示凭证模板 |

**异常处理的统一原则**：任何降级都必须**对用户可见**，禁止静默把模板结果当真实结论输出——这直接对应 AC-3（幻觉率 ≤ 5%）。

## 5. 展示层（Presentation Layer）

### 5.1 页面与关键交互

- **卡片入口页**：第一屏只问"**你想做成哪件事**"，四张卡并列（每卡显示：一句话题目、产出物是什么、预计耗时）。**不要求任何自我描述**（对应 D-009 漏斗风险）。
- **卡片页（七模块壳）**：固定顺序 = 卡点时刻（"这就是我"）→ 最短动作 → **做完了长这样** → 去哪找资源 → 怎么自检 → 常见坑 → 耗时。每卡尾部固定三行凭证输入。
- **卡② 工作区**：左侧结论列表，右侧 JD 原文；**点击任一结论 → 右侧对应原句高亮**（"招聘语言 → 工作语言"的视觉证明，也是现场 40 秒看懂的关键）。
- **面试反问卡**：每个问题下方直接给出"听到什么回答算不合适"；勾选即计入采纳率。
- **场景取舍**：一次只显示一个两难，选完立刻给反证提示（不评分、不给标准答案）；用户选出的"我最不能接受失去什么"用于下游判定（AC-15）。
- **排除凭证**：三行固定版式，提供"复制为一句话结论"按钮与"导出图片"。

### 5.2 视觉与信息设计原则

1. **对照优先**：所有抽象结论必须与 JD 原句同屏出现，杜绝"黑箱输出"。
2. **不替用户下结论**：报告里"是否排除"的按钮由用户按；AI 生成的部分统一用"候选表述"样式区分（如浅灰底 + 可编辑）。
3. **诚实标注**：`degraded`、`partial`、"JD 未提及"必须用固定样式（黄色标签）暴露，不藏进折叠区。
4. **移动端**：只保证提问卡与报告页可读（现场游园用手机扫码看）。

### 5.3 现场演示脚本（游园评审：2 分钟演示 + 1 分钟问答，总预算 110 秒）

1. **0–15s｜一句话问题**：「大学生不是没选项，是**没人告诉他第一次该怎么办**——学长学姐的经验传不下来，爸妈的经验已经过期。」
2. **15–50s｜打开卡② 做一遍（核心 35 秒，现场真的做，不是播视频）**：点卡片入口 → 选《这个实习是不是在打杂》→ 粘贴一段真实 JD → 点一条最反直觉的结论 → 右侧 JD 原句高亮。「每一条结论都能指回 JD 的哪一句，我们不猜。」
3. **50–75s｜反问与取舍**：展示"听到什么回答算不合适"，以及用户自己选的"我最不能接受失去什么"如何决定了这几个问题的排序。
4. **75–95s｜凭证三行**：现场填完 → 屏幕出现"我确认了什么／我排除了什么／我还不知道什么"，并展示卡④ 把这句"还不知道"变成带去面试的问题。
5. **95–110s｜收尾**：「这不是岗位百科，是一张能做完的卡。同一套结构可以复制到学习、生活里的每一个第一次。」

**1 分钟问答预备**（评委高频问题，答案固定在 `docs/submission.md` 中）：
- 「这和招聘 App 有什么区别？」→ 招聘 App 帮你加选项、投递；我们教你别再自己硬扛第一次，且每条结论可溯源。
- 「这不就是内容合集/抖音'如何如何'？」→ 抖音给你结论，我们让你**当场产出一个可带走的东西**并留下凭证；四张卡都要求做完留痕（AC-14）。
- 「AI 幻觉怎么办？」→ 每条结论强制带 JD 原文出处，服务端子串校验，定位失败直接不进结论区；`docs/eval-report.md` 有评测集跑分。
- 「断网怎么办？」→ 无 key 自动进入离线模式，样例结果预跑落库，现场零网络依赖。
- 「这和校园生活赛道有什么关系？」→ 用户是**在校生**（大三下找第一份实习、大四秋招前的岔路口），例证全部来自校内真实 JD 与校友经历。

## 6. 改进产物层（Improvement Artifacts）

| 产物 | 内容 | 产出时点 |
|---|---|---|
| [`spec.md`](spec.md) | PRD：根因、需求 R0–R15、验收 AC-2–AC-17、不做清单、自动化边界 | 已完成 |
| [`decisions.md`](decisions.md) | 仍然有效的决策（D-006～D-025）与未决问题（Q-003/006/007/008/009） | 已完成 |
| [`archive-v1-v3.md`](archive-v1-v3.md) | v1–v3 定义与旧版 spec 留档（含被推翻的假设逐条） | 已完成 |
| [`../../docs/cards/四张卡-内容骨架.md`](../../docs/cards/四张卡-内容骨架.md) | 四张卡内容底稿（七模块 + 五判据 + 凭证模板） | 已完成 |
| 本文件 [`plan.md`](plan.md) | 七层设计 | 已完成 |
| [`../../AGENTS.md`](../../AGENTS.md) | 不可变约定（栈、字段名、状态枚举、端口、禁改项） | 已完成 |
| [`tasks.md`](tasks.md) | 任务清单（含 M9 卡片框架层 / M10 卡片内容层） | 持续 |
| `packages/contracts/src/prompt.ts` | prompt 版本常量，任何改动必须升版本号 | mvp 阶段 |
| `docs/eval-report.md` | 评测集跑分与失败样本原文 | mvp 阶段 |
| `docs/smoke-report.md` | testing 阶段只读冒烟报告 | testing 阶段 |
| `docs/regression-report.md` | bugfix 阶段回归报告 | bugfix 阶段 |
| [`../../docs/handoff.md`](../../docs/handoff.md) | 交付说明：已验证什么、仍需人工判断什么、已知不足 | delivery 阶段 |
| [`../../docs/submission.md`](../../docs/submission.md) | 赛事提交材料（作品描述、仓库链接、110 秒演示脚本、问答预备） | delivery 阶段 |
| [`../../docs/赛事提交要求.md`](../../docs/赛事提交要求.md) | 官网核实清单（必交项、评分维度、扣分红线） | 已完成 |

**反馈闭环**：`Feedback` 表（用户当场标记"有用/错了/早就知道/没想到"）→ 每周汇总进 `docs/eval-report.md` 的失败样本区 → 修改 prompt 并升 `engineVersion` → 重跑评测集对比 `EvalRun` 前后指标。**prompt 改动没有评测对比，不算完成。**

## 7. 风险层（Risk Layer）

| 编号 | 风险 | 概率 | 影响 | 应对 |
|---|---|---|---|---|
| K-1 | **用户不愿投入 15 分钟**（漏斗在第一步崩掉） | 中 | 高 | **形态已解决一半**：卡片形态下"不会做"本身就是动机（D-015）；入口只问"你想做成哪件事"，零门槛；样例一键跑，首屏 3 秒内看到结果长什么样 |
| K-2 | **LLM 幻觉导致结论不可信** | 中 | 高 | 强制每条结论带 quote + 服务端子串校验（E5）；未命中的条目直接不出现在结论区；评测报告公开指标 |
| K-3 | **单人 7 天做不完** | 中 | 高 | 锁 P0（R0–R12）；P1/P2 全不做；样例数据预跑落库；不做爬虫/账号/社区 |
| K-4 | **现场网络不稳 / LLM 不可用** | 中 | 中 | 演示全部走离线引擎 + 预跑样例（E9/D-021） |
| K-5 | **评审认为"这只是个 JD 分析器"** | 低 | 高 | 演示脚本以**卡片**开场而非引擎（见 5.3）；引擎只在 35 秒处作为"卡的底座"露出 |
| K-6 | **与作者既有作品自我重叠** | 低 | 中 | 边界写进不做清单第 2 条：既有作品是"怎么拿到 offer"，本产品是"第一次该怎么办" |
| K-7 | **JD 版权与合规** | 低 | 中 | 只用公开 JD 与用户自行提供；不抓取、不二次分发全文；样例脱敏 |
| K-8 | **赛道适配度被质疑** | 中 | 中 | §9.5 赛道约束：面向评委的表述锚定在校生；例证来自校内真实 JD 与校友经历 |
| K-9 | **提交时间紧（12-08 23:59）** | 高 | 中 | 12-08 完成文档与仓库整理；引擎与三层验收已在位；卡片内容按 M10 分四轮推进 |
| K-10 | **Q-003 未决**：内置样例 JD 未确定 | 高 | 中 | 先用公开招聘页面 JD（脱敏）建 3 条样例，作者可替换 |
| K-11 | **卡片退化成内容合集**（翻完什么都没做出来） | 高 | 高（同时拉低完成度 25 分与场景真实性 30 分） | 七模块中的"做完了长这样"为必填（E11）；凭证第三行不空（E12）；AC-14 闭环率 ≥70% 可测量 |
| K-12 | **"专业→岗位族"映射做不扎实**（只给出泛泛岗位名） | 中 | 高（卡① 是本产品最能体现创新性的一张） | 给**方法**不给对照表：先抄满 10 个岗位名再归类的操作步骤 + 可反复使用的 JD 反查逻辑（D-016 的"可持续更新"落地处） |
| K-13 | **打杂判据误判**（把靠近核心的岗位判成打杂） | 中 | 中 | 判据只输出"会留下什么"而不是"打杂/不打杂"标签；输出五判据各自的证据与缺失，由用户判断 |

## 8. 施工顺序（依赖关系）

1. `packages/contracts`（类型 + zod schema + 样例 + prompt 版本常量 + **cards.ts 卡片契约**）
2. `packages/db`（migration + seed 样例 + **cards / vouchers 表**）
3. `apps/api`（校验层、分析管线、**卡片与凭证接口**、异常分支 E1–E14）
4. `scripts/eval.ts` + `EvalCase` → 第一份 `docs/eval-report.md`
5. `apps/web`（**卡片入口 → 七模块壳 → 卡② 工作区** → 反问卡 → 取舍 → 凭证）
6. 卡片内容（M10：卡① → 卡② → 卡③ → 卡④，逐卡一轮）
7. 三层验收（状态层 / 内容层 / 页面链路层）→ 交付材料

**与形态切换相关的顺序约束**：步骤 5 的七模块壳必须在步骤 6 之前完成——否则四张卡会长成四种不同结构，一致性成本会在最后一刻爆炸。**步骤 6 每张卡完成后即可独立演示**，不要等四张卡全好才第一次看效果。
