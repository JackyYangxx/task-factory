# Task Factory 设计文档

- 日期：2026-12-23
- 状态：已评审通过（待实现）

## 1. 背景与目标

团队原本按「分工交付」运作。AI 时代希望转为 **以 Task 为核心的交付模式**：任务是交付的基本单元，任何人（包括 Admin）都可以在看板录入 Task，成员自由认领 Task 成为 Owner，并由 Owner 组建小团队完成任务；过程中随时记录进展，便于每周或不定时查看。

Task Factory 是支撑这一协作模式转换的轻量内部 Web 工具。

### 成功标准（MVP 验收）

1. 团队任何人录入新需求时，第一步是进看板创建 Task，而不是私下找人。
2. 打开看板 30 秒内能看清每个进行中 Task 的 Owner、团队成员、最新进展、是否阻塞。
3. 周报/周会时，Admin 可直接从各 Task 的时间线手动汇总一周进展；成员可以让 AI Agent 通过 CLI/MCP 读取 Task 并提交总结好的进展。
4. Task 能完整走完流程到「已完成」（含提交验收、验收通过/打回）。

## 2. 范围

### MVP 包含

- 单工作空间、轻量 Web 应用（桌面优先，窄屏可用），SQLite 存储
- 账号体系：自定义账号 + 密码登录；邀请链接注册；Admin 建号兜底
- Task 看板（5 列拖拽）、Task 详情（字段 + 组队 + 进展时间线 + 代码仓）
- 我的 Task、管理后台、个人设置（含 API Token）
- 用户角色分层：Admin（系统级）、Task 发起人、Task Owner、Task Members
- REST API（`/api/v1`，OpenAPI 文档）+ Bearer Token 认证
- 最小 CLI + MCP Server（读取 Task / 时间线 + 提交进展）
- 部署在个人台式机：单个 Node 进程托管 API + Web 静态文件，SQLite + 本地文件存储

### 明确不做（Non-goals，后续演进）

- 周进展聚合视图（当前由 Admin 手动汇总周报）
- 通知推送（站内/邮件/IM 均不做）
- 评论/回复线程
- Docker 部署（后续需要时再加）
- Git 深度集成（代码仓仅存链接）
- 多工作空间/多租户、数据导出、统计图表
- 桌面端（架构上已预留 API-first 演进路径）
- 完整 CLI/MCP 写操作（仅最小读写集合）
- AI 自动摘要/草稿生成等内置 AI 功能

## 3. 角色与权限

### 角色模型

| 角色 | 层级 | 说明 |
|---|---|---|
| **Admin** | 系统级 | 你本人。可管理成员、邀请、Token；可操作任意 Task |
| **发起人（Initiator）** | Task 属性 | 创建 Task 的人，自动记录，不是系统角色 |
| **Owner** | Task 级 | 认领/被指派为该 Task 的负责人，每个 Task 至多一名 |
| **Member** | Task 级 | Owner 组建的小团队成员，0–N 名；没有 Member 时 Owner 独立完成 |

所有登录成员（Admin + Member）可见全部 Task、时间线和附件（内部透明）。

### 权限矩阵

| 操作 | Admin | 发起人 | Owner | Member | 其他成员 |
|---|---|---|---|---|---|
| 新建 Task | ✅ | —（创建即发起人） | — | ✅ | ✅ |
| 查看全部 Task/时间线/附件 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 认领待认领 Task | 指派 Owner | — | — | ✅ | ✅ |
| 修改 Task 信息（描述/技术方案/标签/优先级/截止/代码仓） | ✅ | ✅ | ✅ | — | — |
| 添加/移除 Members、编辑分工说明 | ✅ | — | ✅ | — | — |
| 移动状态（组队中→进行中→待验收，及回退） | ✅ | — | ✅ | — | — |
| 验收（待验收→已完成 / 打回进行中） | ✅ | ✅ | — | — | — |
| 取消/归档 Task | ✅ | ✅ | ✅ | — | — |
| 写进展条目 | ✅ | ✅ | ✅ | ✅ | — |
| 编辑/删除自己的条目 | ✅ | ✅ | ✅ | ✅ | — |
| 解除阻塞 | ✅ | ✅ | ✅ | — | — |
| 管理成员/邀请/吊销任意 Token | ✅ | — | — | — | — |

### 组队规则

- 任何登录成员可从「待认领」认领 Task 成为 Owner；认领时可填写组队需求（目标人数、所需能力/角色，可选）
- Owner 从系统成员列表直接添加/移除 Members（无需对方确认）；每个 Member 可附一句分工说明
- Member 可自行退出；Admin 可调整任意 Task 的 Owner 与 Members
- Owner 可选择不招人直接开始（forming → in_progress）

## 4. 总体架构与技术栈

### 方案选择

采用 **前后端分离**：后端提供统一 REST API，Web / CLI / MCP / 未来桌面端都作为独立客户端通过 API 交互，不直连数据库。前端可独立演进（如未来替换为桌面壳）。

### 仓库结构（pnpm monorepo）

```
task-factory/
├── apps/
│   ├── api/          # Fastify + TypeScript + Drizzle ORM + SQLite
│   └── web/          # Vite + React + TypeScript SPA
├── packages/
│   ├── shared/       # Zod 校验模型、API 类型定义、API 客户端封装
│   ├── cli/          # 命令行工具（tfactory）
│   └── mcp/          # MCP Server（stdio）
├── design-system/    # ui-ux-pro-max 持久化的设计系统（MASTER.md）
└── docs/             # 设计与计划文档
```

### 技术选型

- **API**：Fastify + TypeScript，Drizzle ORM，SQLite（WAL 模式），文件存本地 `data/uploads/`
- **Web**：Vite + React + TypeScript，React Router，TanStack Query（缓存/刷新），Tailwind CSS + 组件库，dnd-kit（拖拽）
- **共享校验/类型**：Zod 定义在 `packages/shared`，前后端与 CLI/MCP 共用；API 提供 OpenAPI 文档（`/api/v1/docs`，需登录）
- **认证**：Web 用 HttpOnly Cookie 会话；CLI/MCP/未来桌面端用 Bearer API Token；两者走同一鉴权层
- **实时性**：不做 WebSocket；TanStack Query 窗口聚焦刷新 + 30 秒轮询 + 手动刷新
- **部署**：不用 Docker。构建后由 Fastify 单进程同时托管 REST API 和 `apps/web/dist` 静态文件（带 SPA 回退路由），监听单个端口。用 PM2 守护（崩溃重启、开机自启），或 systemd/launchd
- **数据与备份**：`data/task-factory.db` + `data/uploads/`；备份 = 拷贝 `data/` 目录
- **环境变量**：`PORT`、`DATA_DIR`、`SESSION_SECRET`、`PUBLIC_URL`

### 首次启动

数据库无用户时进入「创建管理员」页面，创建 Admin 账号（不设默认密码）。

## 5. 数据模型（SQLite）

ID 统一使用 UUID；时间统一 UTC 存储，前端按本地时区显示。

| 表 | 关键字段 | 说明 |
|---|---|---|
| `users` | id, username(唯一), name, email(可空), password_hash, system_role(`admin`/`member`), is_active, created_at | 登录用自定义账号 `username`；`name` 为显示名 |
| `invites` | id, token(唯一), created_by, expires_at, used_at, used_by, created_at | 邀请链接；注册后创建 member 账号 |
| `sessions` | id, user_id, expires_at, created_at | Web Cookie 会话 |
| `api_tokens` | id, user_id, name, token_hash, token_prefix, last_used_at, revoked_at, created_at | 只存哈希，明文仅创建时显示一次 |
| `tasks` | id, title, description(Markdown), tech_solution(Markdown, 可空), status, priority(`high`/`medium`/`low`), due_date(可空), initiator_id, owner_id(可空), team_size_target(可空), team_needs(可空), blocked(布尔), blocked_reason(可空), archived_at(可空), created_at, updated_at | status 枚举：`open`（待认领）/ `forming`（组队中）/ `in_progress`（进行中）/ `in_review`（待验收）/ `done`（已完成）/ `cancelled`（已取消）；`team_size_target`/`team_needs` 为认领时填写的目标人数与所需能力/角色 |
| `tags` + `task_tags` | tags(name 唯一) / task_tags(task_id, tag_id) | 标签多对多，便于筛选 |
| `task_members` | (task_id, user_id) 主键, responsibility(分工说明, 可空), added_by, added_at | Owner 不在其中，Owner 是 `tasks.owner_id` |
| `task_repos` | id, task_id, name, url, sort_order | 代码仓链接，0–N 个 |
| `progress_entries` | id, task_id, author_id(系统事件为 NULL), type(`progress`/`block`/`milestone`/`system`), content(Markdown), source(`web`/`cli`/`mcp`/`api`/`system`), edited_at, deleted_at, created_at | 统一时间线；系统事件自动生成、只读 |
| `attachments` | id, task_id, progress_entry_id(可空), uploaded_by, original_name, mime_type, size, storage_path, created_at | 文件存 `data/uploads/`；软删条目同时软删关联 |

### 业务规则

- **阻塞**：`tasks.blocked` 是唯一事实来源。发布 `type=block` 的进展条目会自动置为阻塞（记录 blocked_reason）；Owner/Admin/发起人点「解除阻塞」清零并写系统事件；阻塞/解除都进时间线。
- **系统事件**：认领、Owner 变更、成员加入/移除、状态变更、标记/解除阻塞、归档、验收通过/打回，自动写入 `type=system` 条目（附操作人）。
- **状态流转**：
  - `open` 认领 → `forming`（Owner 认领时可填目标人数/所需能力）；Owner 可选“直接开始” → `in_progress`
  - `forming` → `in_progress` → `in_review`
  - `in_review` → `done`（验收通过，验收人：发起人或 Admin）或 → `in_progress`（打回）
  - 任意未完成状态可 → `cancelled`
  - 已完成/已取消可归档（`archived_at`，默认看板/列表不显示）
- **删除**：Task 不做物理删除；时间线条目软删（`deleted_at`），保留审计痕迹。
- **验收**：默认验收人是 Task 发起人或 Admin。

## 6. 认证、权限与 REST API

### 认证

- **Web**：`POST /api/v1/auth/login`（`username` + 密码）→ 下发 HttpOnly Cookie 会话（SameSite=Lax；写操作校验 Origin/CSRF）；会话存 `sessions` 表，可过期/登出失效。
- **API Token**：`Authorization: Bearer tf_xxx`。存哈希（如 SHA-256）+ 前缀；创建时明文只显示一次；个人设置生成/命名/吊销；Admin 后台可吊销任意 Token 并查看最近使用时间。Token 权限等同所属用户。
- **邀请注册**：Admin 生成邀请链接（可设有效期）→ 成员打开链接填写姓名/账号/密码注册为 member；Admin 也可直接建号（姓名/账号/初始密码）。
- 除登录、注册（凭邀请 token）外，所有 `/api/v1/*` 要求认证；OpenAPI 文档 `/api/v1/docs` 需登录。

### REST API 概览（`/api/v1`，JSON，Zod 校验）

- **Auth**：`auth/login`、`auth/logout`、`auth/me`、`auth/change-password`
- **邀请与用户**：`invites`（创建/列表/注册）、`users`（Admin 增改、停用、重置密码）、`tokens`（个人 CRUD）
- **Task**：`tasks`（列表，支持筛选/搜索/分页；创建；详情；更新）、`tasks/:id/claim`、`status`、`accept`、`reject`、`cancel`、`archive`、`block`、`unblock`
- **团队与关联**：`tasks/:id/members`（增删、改分工）、`tasks/:id/repos`、`tasks/:id/tags`
- **时间线**：`tasks/:id/entries`（列表分页，默认 20 条；创建）、`entries/:id`（编辑/删除）、附件上传（multipart，单文件上限 20MB，类型白名单）与下载（需认证）
- **通用**：写操作返回更新后的资源；错误统一 `{ error: { code, message, details? } }`；Task 列表默认全量 + 筛选

## 7. Web 页面与交互

### 页面结构

1. **登录 / 邀请注册页**：账号 + 密码登录；邀请链接进入注册页（姓名、账号、密码）
2. **看板（首页）**
   - 顶部：搜索框、筛选（Owner / 标签 / 优先级 / 显示已归档和已取消）、新建 Task 按钮、用户菜单
   - 5 列：待认领 → 组队中 → 进行中 → 待验收 → 已完成；卡片可拖拽（dnd-kit），按权限可拖，非法流转由后端拒绝并回弹
   - 卡片：标题、Owner 与成员数、优先级色标、标签、截止日期（逾期标红）、阻塞红色标记（图标+文字）、最新一条进展摘要（1–2 行 + 时间）、更新时间
   - 新建 Task 抽屉：标题、描述（Markdown + 图片上传）、优先级、标签、截止日期、代码仓（可空）；创建后进入「待认领」，创建者即发起人
   - 卡片必须提供菜单/键盘替代操作（「移动到…」等），不可只依赖拖拽
3. **Task 详情页**
   - 头部：标题、状态徽章、优先级、操作按钮（认领 / 开始 / 提交验收 / 验收通过 / 打回 / 取消 / 归档 / 编辑）
   - 左栏：需求描述、技术方案（可后补）、代码仓列表
   - 右栏：发起人、Owner、Members（添加/移除/分工说明）、标签、截止日期、时间
   - 阻塞时顶部红色横幅（含原因）+ 有权者可见「解除阻塞」
   - 时间线：顶部输入区（Markdown、类型：进展 / 阻塞 / 里程碑、附件）；**默认只展开最新一条详情，其余折叠为摘要行**（作者 · 类型 · 时间 · 一行预览），点击展开；系统事件用不同样式；来源标记（Web/CLI/MCP）；自己的条目可编辑/删除
4. **我的 Task**：三个 Tab——我负责的 / 我参与的 / 我发起的
5. **管理后台（Admin）**：成员列表（建号、停用、重置密码）、邀请链接、Token 管理（查看/吊销）
6. **个人设置**：姓名、改密码、API Token（生成 → 命名 → 明文只显示一次 → 可吊销），附 CLI/MCP 接入说明

### UI 设计约束（来自 ui-ux-pro-max）

详细设计系统见 `design-system/task-factory/MASTER.md`，核心约束：

- **风格**：数据密集但易扫读的效率工具风 + 细微交互反馈；青绿主色 `#0D9488`、橙色主按钮 `#EA580C`；语义状态色；完整明暗双主题（语义 token，不在组件里写死 hex）
- **字体**：Fira Sans（正文）+ Fira Code（代码/ID/仓库链接），中文回退 PingFang SC / Noto Sans SC；正文 ≥16px，行高 1.5–1.75
- **图标**：统一使用 Lucide SVG 图标，不用 emoji 当图标
- **可访问性**：对比度 ≥4.5:1；可见焦点环；状态不能只靠颜色表达（阻塞 = 图标 + 文字）；键盘可达（含拖拽替代菜单）；触摸目标 ≥44px；`prefers-reduced-motion` 生效
- **交互反馈**：微交互 150–300ms；表单错误就近显示；空状态/骨架屏/加载按钮禁用态；破坏性操作需确认；toast 3–5 秒自动消失
- **响应式**：断点 375 / 768 / 1024 / 1440；桌面优先，窄屏看板横向滚动可用；无页面级失控横向滚动
- **界面语言**：中文；Markdown 渲染做 XSS 过滤

## 8. CLI 与 MCP

### CLI（`packages/cli`，命令名 `tfactory`）

- `tfactory login --server <url> --token <token>`：保存配置到 `~/.tfactory/config.json`（也支持 `TASKFACTORY_API_URL` / `TASKFACTORY_TOKEN` 环境变量）
- `tfactory whoami`
- `tfactory tasks list [--mine] [--status open] [--owner me] [--json]`
- `tfactory tasks show <id> [--json]`：详情 + 成员 + 代码仓 + 最近进展
- `tfactory progress add <task-id> --type progress|block|milestone --message <text|-> [--file <path>] [--json]`：`--message -` 从 stdin 读取，便于 AI Agent 管道输入
- MVP 仅覆盖「读 + 提交进展」（含 `whoami`）；状态流转/组队等写操作留二期

### MCP Server（`packages/mcp`，stdio 模式，本地启动）

- Tools：
  - `list_tasks`（支持 `mine`、`status`、`owner`、`tag`、`priority`、搜索）
  - `get_task`（详情 + 成员 + 代码仓 + 最近 N 条进展）
  - `list_progress`（分页读时间线）
  - `add_progress`（提交进展条目：类型、Markdown 内容、来源自动标记为 `mcp`）
- 配置：`TASKFACTORY_API_URL` + `TASKFACTORY_TOKEN`
- 通过 REST API 访问，不直连数据库；不内嵌任何 AI 模型能力
- 典型用法：成员让 AI Agent 读取某 Task 进展 → 总结 → 调用 `add_progress` 提交

## 9. 错误处理与并发

- 统一错误体 `{ error: { code, message, details? } }`；HTTP 状态码：400 校验、401 未登录、403 无权限、404 不存在、409 状态冲突、413 文件过大
- 非法状态流转返回 409 并说明原因；前端拖拽先乐观更新，失败回弹并 toast 提示
- 并发编辑：MVP 采用 last-write-wins，配合轮询 + 聚焦刷新；不引入分布式锁
- 前端：401 自动跳转登录；表单错误就近显示；附件类型白名单 + 20MB 上限
- 请求超时显示明确反馈与重试入口

## 10. 测试策略

- **后端**：Vitest + `fastify.inject()` + 临时 SQLite；重点覆盖权限矩阵（每种角色允许/拒绝）、状态流转、认领/验收/阻塞、时间线系统事件、Token 认证、邀请注册
- **前端**：Vitest + Testing Library 覆盖看板拖拽回弹、键盘/菜单移动替代、时间线折叠展开、表单校验
- **共享层**：Zod schema 单测；TypeScript strict
- **E2E（可选加分项）**：Playwright 覆盖「建 Task → 认领 → 组队 → 进展 → 验收完成」主流程

## 11. 部署

- 构建 `apps/web` 与 `apps/api` 后，由 Fastify 单进程托管 API + 静态前端（SPA 回退），单端口
- 台式机上用 PM2 守护（自动重启、日志、开机自启），数据目录 `data/`
- 首次启动访问进入「创建管理员」页面
- 需要时可后续切换 Nginx 或 Docker，不影响前后端分离结构
