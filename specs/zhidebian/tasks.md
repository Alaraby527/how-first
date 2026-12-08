# 任务清单

规则：完成一项才勾选；`git commit` 要求本文件无未勾选项。每个模块一轮 TDD（RED → GREEN → REFACTOR）。
形态已由"JD 分析工具"改为"新手村"卡片应用（D-015，名称见 D-021），故 M4/M5 之后新增 **M9 卡片框架层** 与 **M10 卡片内容层**。

## M0 工程底座 ✅

- [x] M0-1 npm workspaces 根 `package.json`（build / test / eval / db:init 脚本）
- [x] M0-2 四包骨架 `packages/contracts`、`packages/db`、`apps/api`、`apps/web`（TypeScript strict）
- [x] M0-3 `.gitignore`（`node_modules`、`data`、`.env*`、`dist`）

## M1 契约层（packages/contracts）✅

- [x] M1-1 `types.ts` 全部类型（字段名与 AGENTS.md 第 3 节逐字一致）
- [x] M1-2 `schemas.ts` zod schema + 状态枚举字面量联合
- [x] M1-3 `prompt.ts` `V1_EXTRACT` / `V1_QUESTION`
- [x] M1-4 `samples.ts` 3 个内置样例岗位
- [x] M1-5 `evidence.ts` `normalizeText` / `verifyQuote`
- [x] M1-6 单测：schema、`verifyQuote` 四类用例

## M2 数据层（packages/db）✅

- [x] M2-1 `migrations/0001_init.sql` 全部表 + 索引（幂等）
- [x] M2-2 `seed` 写入样例
- [x] M2-3 `npm run db:init` 可重复执行

## M3 执行层（apps/api）✅

- [x] M3-1 Hono 骨架 + `PORT=8787` + `/api/health`
- [x] M3-2 `jdHash` 幂等复用
- [x] M3-3 输入体检：过短 / 无职责句 / 空输入 → `degraded`
- [x] M3-4 LLM 客户端：45s 超时、zod 校验、重试 2 次、失败回退离线引擎
- [x] M3-5 `POST /api/analyses` 主链路
- [x] M3-6 证据校验：定位失败 → 移出结论区、计幻觉、转待验证
- [x] M3-7 `POST /api/analyses/:id/choices`（不提供自动选择接口）
- [x] M3-8 反证提示（矛盾优先，无矛盾给盲点）
- [x] M3-9 `PATCH /api/.../questions/:id` 勾选采纳
- [x] M3-10 `POST /api/analyses/:id/report`（`verdictBy` 恒为 `user`）
- [x] M3-11 数据库不可写降级内存；无 Key 进入离线模式
- [x] M3-12 集成测试：主链路 + 幂等 + 异常分支

## M4 评测层（`scripts/eval.ts`）

- [ ] M4-1 构建 20 条 `EvalCase`（含 5 条极端输入）+ 人工写 `goldenNotes`
- [ ] M4-2 `npm run eval` 跑分：traceRate / hallucinationRate / degradeRate / P95
- [ ] M4-3 产出 `docs/eval-report.md`（含失败样本 JD 原文）
- [ ] M4-4 达标校验：traceRate ≥90%、hallucinationRate ≤5%、degradeRate ≥90%

## M5 展示层（apps/web）

- [x] M5-1 首页 + 粘贴入口（不含自我描述字段）
- [x] M5-2 岗位实况卡页：结论 + JD 原文同屏，悬停高亮
- [x] M5-3 待验证项区 + "JD 未提及"标签 + 一键加入提问清单
- [x] M5-4 面试反问页：`badAnswerSignal` + 敏感性标注 + 勾选采纳
- [x] M5-5 场景取舍页：两难选择 + 即时反证提示（不评分）
- [ ] M5-6 排除报告页：三行凭证版式 + 一句话结论复制 + 导出图片
- [x] M5-7 降级/部分失败横幅
- [ ] M5-8 移动端只读适配
- [ ] M5-9 **卡片路由与七模块壳**（卡点时刻／最短动作／**做完了长这样**／去哪找资源／怎么自检／常见坑／耗时）
- [ ] M5-10 四张卡入口页（"你想做成哪件事"，零门槛）

## M6 三层验收（每层需人工确认后才创建标记）

- [ ] M6-1 状态层：`npm run build` + `npm test` 退出码 0 → 确认后创建 `.accepted-mvp-state`
- [ ] M6-2 内容层：真实数据库行抽查 + 证据溯源对账 → 确认后创建 `.accepted-mvp-content`
- [ ] M6-3 页面链路层：真实前端路径走通，页面数字 == API == 落库 → 确认后创建 `.accepted-mvp-page`

## M7 交付材料

- [ ] M7-1 `docs/handoff.md`：已验证 / 仍需人工判断 / 已知不足
- [x] M7-2 `docs/submission.md`：作品描述 + 仓库链接 + 110 秒演示脚本
- [ ] M7-3 现场演示数据核对（离线可跑、零等待）

## M8 四类人群调研（**已降级 P2**，代码与脚本保留，不再作为 PRD 前置）

- [x] M8-1～M8-10 问卷 schema、双口径判定、`survey_responses` 表、三个接口、CLI、问卷脚本、解读规则
- [ ] M8-11 真实回收 ≥40 份问卷 + ≥6 个深访（**需真人回收，AI 不能代填**）
- [ ] M8-12 按解读规则回写结论（**需人确认哪一类最多**）

## M9 卡片框架层（形态切换的工程底座）

- [ ] M9-1 `packages/contracts/src/cards.ts`：`Card` / `CardStep` / `CardModule` 类型 + zod schema（七模块字段锁定）
- [ ] M9-2 `ExclusionVoucher` 三行凭证类型 + schema（`unknowns` 不得为空）
- [ ] M9-3 单测：七模块齐全校验、凭证 `unknowns` 为空时拒绝
- [ ] M9-4 `apps/api` 卡片读取接口 `GET /api/cards` / `GET /api/cards/:id`
- [ ] M9-5 `apps/api` 凭证写入接口 `POST /api/cards/:id/voucher`（只能由用户产生）
- [ ] M9-6 `apps/web` 卡片路由 + 七模块壳组件
- [ ] M9-7 `apps/web` 凭证填写组件（三行强制）

## M10 卡片内容层（本期求职链四张卡）

- [ ] M10-1 卡① 内容定稿并接入（专业→岗位族，**给方法不给对照表**）
- [ ] M10-2 卡② 内容定稿并接入（复用 JD 引擎，打杂五判据）
- [ ] M10-3 卡③ 内容定稿并接入（反推法，产出**一条**能写的句子）
- [ ] M10-4 卡④ 内容定稿并接入（产出"我问了 X，对方答 Y"，回写卡②）
- [ ] M10-5 每张卡补 `依据：____ ｜ 下次重新验证：____` 行（AC-17）
- [ ] M10-6 四张卡"做完了长这样"填入真实素材或标注公开来源（Q-008 未定则先走后者）
- [ ] M10-7 跨卡流转跑通（卡①→卡②→卡④→回写卡②→卡③），AC-15 数据流可演示
