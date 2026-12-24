# Task Factory 设计文档

- 日期：2026-12-23
- 状态：已定稿并实现（最终实现状态）
- 视觉基准：`docs/ux-design/stitch_ai/task_factory_design_system.md`（Executive Sapphire）
- 高保真设计稿：`docs/ux-design/stitch_ai/` 下的 6 个 Stitch 页面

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
- 账号体系：单一姓名/昵称（可填真实姓名或花名，同时作为登录名）+ 密码登录；邀请链接注册（可设有效期）；Admin 建号兜底；空库首次启动自动初始化默认管理员 `admin / 1234`
- Task 看板（看板 / 列表 / 已完成 三个视图页签；看板为 4 列拖拽，已完成独立表格页签）、Task 详情（字段 + 组队 + 进展时间线 + 附件 + 代码仓）
- 我的 Task、管理后台、个人设置（含 API Token）
- 用户角色分层：Admin（系统级）、Task 发起人、Task Owner、Task Members
- REST API（`/api/v1`，OpenAPI 文档 `/api/v1/openapi.json` 与 Swagger UI `/api/v1/docs`，均需登录）+ Bearer Token 认证
- 真实附件上传/下载：本地文件存储 `data/uploads/`，单文件上限 20MB、MIME 白名单；任务描述/技术方案支持 Markdown 图片
- 最小 CLI + MCP Server（读取 Task / 时间线 + 提交进展，支持附件上传）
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
| 退出 Task（`leave`） | —（可用成员管理移除） | — | ❌（409） | ✅ | — |
| 移动状态（组队中↔进行中、提交验收） | ✅ | — | ✅ | — | — |
| 打回（待验收→进行中） | ✅ | ✅ | ❌ | — | — |
| 验收通过（待验收→已完成） | ✅ | ✅ | — | — | — |
| 取消 Task（未完成状态→已取消） | ✅ | ✅ | ✅ | — | — |
| 归档 Task（仅已完成/已取消可执行） | ✅ | ✅ | ✅ | — | — |
| 写进展条目 | ✅ | ✅ | ✅ | ✅ | — |
| 编辑/删除自己的条目 | ✅ | ✅ | ✅ | ✅ | — |
| 解除阻塞 | ✅ | ✅ | ✅ | — | — |
| 管理成员/邀请/吊销任意 Token | ✅ | — | — | — | — |

### 组队规则

- 任何登录成员可从「待认领」认领 Task 成为 Owner；认领时可填写组队需求（目标人数、所需能力/角色，可选）；Admin 可直接指派 Owner
- Owner 从系统成员列表直接添加/移除 Members（无需对方确认）；每个 Member 可附一句分工说明
- Member 可自行退出 Task：`POST /api/v1/tasks/:id/leave`；Owner 不能退出（返回 409，需先移交 Owner 或由 Admin 调整）
- Admin 可调整任意 Task 的 Owner 与 Members；**Owner 不在 `task_members` 中**，Admin 将已有的 Member 设为 Owner 时，会同时把该用户从 `task_members` 移除
- Owner 可选择不招人直接开始（forming → in_progress）
- 打回（in_review → in_progress）仅 Admin/发起人可执行，Owner 不可打回；Owner 仍可执行 forming↔in_progress 与提交验收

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
│   ├── shared/       # 共享类型、枚举、Zod 校验模型（Web/CLI/MCP 共用）
│   ├── cli/          # 命令行工具（tfactory）
│   └── mcp/          # MCP Server（stdio）
├── design-system/    # 早期 ui-ux-pro-max 探索稿（MASTER.md，已被 Stitch 稿取代）
├── docs/             # 设计文档、Stitch 设计系统与高保真设计稿
├── data/             # SQLite 数据库、上传文件（已 gitignore）
├── .env.example      # 环境变量示例
└── ecosystem.config.cjs
```

### 技术选型

- **API**：Fastify + TypeScript，Drizzle ORM，SQLite（WAL 模式），文件存本地 `data/uploads/`
- **Web**：Vite + React + TypeScript，React Router，Tailwind CSS，dnd-kit（拖拽），Lucide 图标；数据层采用轻量快照 store（`useSyncExternalStore`），不使用 TanStack Query
- **共享校验/类型**：`packages/shared` 导出共享类型、枚举与 Zod schema（含 `Attachment`、`addEntrySchema` 的 source 限制等）；Web 从 shared 导入类型与常量，API、CLI、MCP 同样复用 shared
- **权限辅助**：前端与后端的权限判断辅助（如能否编辑/移动/验收）当前各自保留实现，服务端始终为最终裁决方；共享层只放纯类型、枚举、常量与校验 schema
- **OpenAPI 文档**：`GET /api/v1/openapi.json` 与 `GET /api/v1/docs`（Swagger UI），**均需登录**（未登录返回 401）
- **认证**：Web 用 HttpOnly Cookie 会话（`@fastify/cookie` 签名，`SESSION_SECRET` 生效）；CLI/MCP/未来桌面端用 Bearer API Token；两者走同一鉴权层
- **CSRF**：对 `POST/PATCH/DELETE` 且带 `Origin`/`Referer` 的请求校验同源（与 `PUBLIC_URL`/Host 比对），不匹配返回 403 `CSRF_FORBIDDEN`；无 `Origin` 的 CLI/curl 请求放行；Cookie 在 HTTPS 下自动 `Secure`（依据 `PUBLIC_URL`）
- **实时性**：不做 WebSocket；登录后 30 秒轮询（页面可见时）+ 窗口 focus / `visibilitychange` 刷新 + 顶栏手动刷新按钮；写操作后 `refreshAll`；看板拖拽/菜单移动为乐观更新，失败回滚（重新拉取）并 toast
- **部署**：不用 Docker。构建后由 Fastify 单进程同时托管 REST API 和 `apps/web/dist` 静态文件（带 SPA 回退路由），监听单个端口。用 PM2 守护（崩溃重启、开机自启），或 systemd/launchd
- **数据与备份**：`data/task-factory.db` + `data/uploads/`；备份 = 拷贝整个 `data/` 目录（数据库与上传文件一并拷贝）
- **环境变量**：`PORT`、`HOST`、`DATA_DIR`、`SESSION_SECRET`、`PUBLIC_URL`（见根目录 `.env.example`）

### 首次启动与账号命名

- 空数据库首次启动时（`buildApp({ autoInitAdmin: true })`，生产入口 `index.ts` 默认开启）自动创建默认管理员：username `admin`、name `管理员`、password `1234`、systemRole `admin`；日志提示登录后修改密码。数据库已有用户时不做任何事。
- 登录页**不再提供「创建管理员」页签/流程**：只保留「登录」「邀请注册」两个页签；登录表单标签为「姓名 / 账号」，并提示首次部署默认管理员 `admin / 1234`，登录后到个人设置修改密码。
- `GET /api/v1/auth/status` 与 `POST /api/v1/auth/setup` 仍保留供系统集成/测试使用，但前端登录页不再调用或展示创建管理员入口。
- **单一姓名模型**：系统显示与登录只使用一个名称字段（可填真实姓名或花名）。注册/Admin 建号时只填写「姓名」+ 密码，后端内部 `username` 默认取 `name.trim().toLowerCase()`（可选传 `username` 以兼容旧接口/历史数据）；登录时先按 username 查找，未命中再按显示名 `name` 查找。

## 5. 数据模型（SQLite）

- Task 主键 `tasks.id` 采用 `TF-xxx` 文本主键（如 `TF-101`，从 `TF-101` 递增），并兼作展示编号；不再是 UUID
- 其他表的主键使用内部 ID（UUID/随机字符串），不在界面展示
- 时间统一 UTC 存储，前端按本地时区显示

| 表 | 关键字段 | 说明 |
|---|---|---|
| `users` | id, username(唯一), name, email(可空), password_hash, system_role(`admin`/`member`), is_active, created_at | 登录用自定义账号 `username`；`name` 为显示名 |
| `invites` | id, token(唯一), created_by, expires_at, used_at, used_by, created_at | 邀请链接；注册后创建 member 账号；创建支持可选 `expiresInDays`（1–90，默认 7） |
| `sessions` | id, user_id, expires_at, created_at | Web Cookie 会话（Cookie 经 `SESSION_SECRET` 签名） |
| `api_tokens` | id, user_id, name, token_hash, token_prefix, last_used_at, revoked_at, created_at | 只存哈希，明文仅创建时显示一次 |
| `tasks` | id(`TF-xxx` 文本主键), title, description(Markdown), tech_solution(Markdown, 可空), status, priority(`high`/`medium`/`low`), due_date(可空), initiator_id, owner_id(可空), team_size_target(可空), team_needs(可空), blocked(布尔), blocked_reason(可空), archived_at(可空), created_at, updated_at | status 枚举：`open`（待认领）/ `forming`（组队中）/ `in_progress`（进行中）/ `in_review`（待验收）/ `done`（已完成）/ `cancelled`（已取消）；`team_size_target`/`team_needs` 为认领时填写的目标人数与所需能力/角色 |
| `tags` + `task_tags` | tags(name 唯一) / task_tags(task_id, tag_id) | 标签多对多，便于筛选 |
| `task_members` | (task_id, user_id) 主键, responsibility(分工说明, 可空), added_by, added_at | Owner 不在其中，Owner 是 `tasks.owner_id` |
| `task_repos` | id, task_id, name, url, sort_order | 代码仓链接，0–N 个 |
| `progress_entries` | id, task_id, author_id(系统事件为 NULL), type(`progress`/`block`/`milestone`/`system`), content(Markdown), source(`web`/`cli`/`mcp`/`api`/`system`), edited_at, deleted_at, created_at | 统一时间线；系统事件自动生成、只读；API 返回时附带 `attachments: Attachment[]` |
| `attachments` | id, task_id, progress_entry_id(可空), uploaded_by, original_name, mime_type, size, storage_path, created_at, deleted_at | 文件存 `data/uploads/`；支持软删（`deleted_at`）；软删条目同时软删关联附件 |

### 业务规则

- **阻塞**：`tasks.blocked` 是唯一事实来源。发布 `type=block` 的进展条目会自动置为阻塞（记录 blocked_reason）；Owner/Admin/发起人点「解除阻塞」清零并写系统事件；阻塞/解除都进时间线。
- **系统事件**：认领、Owner 变更、成员加入/移除/退出、状态变更、标记/解除阻塞、归档、验收通过/打回，自动写入 `type=system` 条目（附操作人）；`source=system` 仅内部生成。
- **时间线 source 推导**：写入 schema 仅允许客户端传 `cli`/`mcp`/`api`（可省略）；服务端按认证方式推导并落库——Cookie 会话强制为 `web`；Bearer 令牌默认 `api`（CLI/MCP 显式传 `cli`/`mcp`）；系统事件仅内部生成。客户端不可伪造 `web`/`system`。
- **状态流转**：
  - `open` 认领（或 Admin 指派 Owner）→ `forming`（认领时可填目标人数/所需能力）；Owner 可选“直接开始” → `in_progress`
  - `forming` → `in_progress` → `in_review`（提交验收）
  - `in_review` → `done`（验收通过，验收人：发起人或 Admin）或 → `in_progress`（打回，仅 Admin/发起人；Owner 不可打回）
  - 任意未完成状态可 → `cancelled`
  - 归档仅 `done`/`cancelled` 可执行，否则返回 409（`archived_at`，默认看板/列表不显示）
- **Member 退出**：`POST /api/v1/tasks/:id/leave`，Member 可自行退出；Owner 不能退出，返回 409。Owner 变更时若新 Owner 原本是 Member，自动从 `task_members` 中移除。
- **删除**：Task 不做物理删除；时间线条目软删（`deleted_at`），保留审计痕迹；条目删除时软删其关联附件。
- **附件**：真实上传实现——
  - `POST /api/v1/tasks/:id/attachments`：multipart 字段名 `file`，单文件上限 20MB；MIME 白名单：图片 `png/jpeg/webp/gif`、`pdf`、`txt`、`md`、`zip`、`doc/docx`、`xls/xlsx`；文件存 `data/uploads/`
  - `GET /api/v1/attachments/:id`：需认证下载（软删附件不可下载）
  - 创建进展条目可传 `attachmentIds`（最多 10 个）绑定到条目；条目删除时软删关联附件
  - 任务描述/技术方案支持 Markdown 图片：先通过上传接口上传，再在 Markdown 中引用 `/api/v1/attachments/:id` 链接
- **验收**：默认验收人是 Task 发起人或 Admin。

## 6. 认证、权限与 REST API

### 认证

- **Web**：`POST /api/v1/auth/login`（`username` 或显示姓名 + 密码）→ 下发 HttpOnly Cookie 会话。Cookie 使用 `@fastify/cookie` 签名，`SESSION_SECRET` 生效；`SameSite=Lax`；当 `PUBLIC_URL` 为 HTTPS 时启用 `Secure`。会话存 `sessions` 表，可过期/登出失效。
- **CSRF 防护**：对 `POST/PATCH/DELETE` 且带 `Origin`/`Referer` 的请求校验同源（基于 `PUBLIC_URL`/Host）；不匹配返回 403 `CSRF_FORBIDDEN`；无 `Origin` 的 CLI/curl 请求放行。
- **公开接口**：`GET /api/v1/auth/status`（返回 `{initialized}`）、`POST /api/v1/auth/setup`（仅未初始化时可用）、`POST /api/v1/auth/login`、`POST /api/v1/auth/register`（凭邀请 token）。
- **API Token**：`Authorization: Bearer tf_xxx`。存哈希（如 SHA-256）+ 前缀；创建时明文只显示一次；个人设置生成/命名/吊销；Admin 后台可吊销任意 Token 并查看最近使用时间。Token 权限等同所属用户。
- **邀请注册**：Admin 生成邀请链接（支持可选 `expiresInDays`，1–90，默认 7），返回 `{ invite, url }`，其中 `url` 基于 `PUBLIC_URL` 生成 → 成员打开链接填写**姓名**（真实姓名或花名，同时作为登录名）与密码注册为 member；Admin 也可直接建号（姓名 + 初始密码，不再单独填写账号）。
- 除上述公开接口外，所有 `/api/v1/*` 要求认证；`GET /api/v1/openapi.json` 与 `GET /api/v1/docs` 也要求登录（未登录 401）。

### REST API 概览（`/api/v1`，JSON，Zod 校验）

- **Auth**：`auth/status`（公开）、`auth/setup`（公开，仅首次）、`auth/login`、`auth/logout`、`auth/me`、`auth/change-password`
- **邀请与用户**：`invites`（创建，返回 `{invite, url}`；列表；注册）、`users`（Admin 增改、停用、重置密码）、`tokens`（个人 CRUD）
- **Task**：`tasks`（列表，默认全量 + 筛选/搜索；创建；详情；更新）、`tasks/:id/claim`、`status`、`accept`、`reject`、`cancel`、`archive`、`block`、`unblock`、`leave`
- **团队与关联**：`tasks/:id/members`（增删、改分工）、`tasks/:id/repos`、`tasks/:id/tags`；Admin 指派已有 Member 为 Owner 时自动从 `task_members` 移除
- **时间线**：`tasks/:id/entries`（列表分页，默认 20 条，最大 500；创建，可带 `attachmentIds` ≤10；返回条目含 `attachments: Attachment[]`）、`entries/:id`（编辑/删除）
- **附件**：`POST /api/v1/tasks/:id/attachments`（multipart `file`，20MB、MIME 白名单）、`GET /api/v1/attachments/:id`（需认证下载）
- **OpenAPI**：`GET /api/v1/openapi.json`、`GET /api/v1/docs`（Swagger UI），均需登录
- **通用**：写操作返回更新后的资源；错误统一 `{ error: { code, message, details? } }`；Task 列表默认全量 + 筛选；条目列表默认 20 条、最大 500

## 7. Web 页面与交互

### 视觉设计系统（Executive Sapphire）

最终视觉以 `docs/ux-design/stitch_ai/task_factory_design_system.md` 为准；`design-system/task-factory/MASTER.md` 仅为早期 ui-ux-pro-max 探索稿，已被 Stitch 设计系统取代（其中旧的青绿 `#0D9488` / 橙 `#EA580C` 配色已废弃，不得再使用）。

- **配色**：主色 executive sapphire `#00288E`（暗色 `#B8C4FF` / `#93C5FD` 系列），主 CTA `#003D99`，辅助 steel-cyan `#006398`；中性面为铂金灰（亮色 `#F8FAFC` / `#F1F5F9` / `#FFFFFF`，边框 `#CBD5E1`，正文 `#0F172A`；暗色画布 `#0B0F19`）；状态色（待认领/组队中/进行中/待验收/已完成/阻塞 `#DC2626`）与优先级色语义化 token，组件内不写死 hex
- **动态感 / 科技感增强**：全局固定渐变网格背景 + 4 枚缓慢漂浮的蓝/青光晕（ambient orbs）+ 漂移 aurora 光层；玻璃拟态顶栏（backdrop blur + 自动流动的渐变扫描光边）与品牌发光标识；主按钮统一蓝→青渐变 + hover 流光与光晕；看板列顶部流动光带与状态点发光、顶部实时遥测条（LIVE / 计数 chips）；任务卡片顶部渐变线 + hover 上浮/青蓝光晕（阻塞卡片红色脉冲边框）；详情页卡片 HUD 角标与顶部渐变细线、最新时间线条目发光、阻塞横幅渐变；登录页动态光晕/垂直扫描光束 + 玻璃卡片 + 脉冲徽标；页面 fade-up 入场、模态框/Toast 入场动效与渐变描边。
- **Three.js 3D 视觉层**：使用 `three` + `@react-three/fiber` + `@react-three/drei`。登录页 `LoginScene3D` 为全屏透明 3D 场景（线框二十面体、环面结、十二面体、发光核心与旋转光环、Octahedron 节点、Sparkles 粒子、随鼠标视差缓慢旋转）；应用顶栏常驻 `TechOrb3D`（28px 旋转线框二十面体 + 发光内核）。3D 组件通过 `React.lazy` 独立分包懒加载；`prefers-reduced-motion`、无 WebGL 或测试环境下自动降级为 CSS 发光球/纯 CSS 背景，不阻塞交互。
- **字号与控件比例**：正文字号 `body-sm` 15px/24px、`label-sm` 13px/18px、`label-lg` 15px/22px、`title-md` 17px/26px、`headline-md` 22px/30px、`headline-lg` 28px/36px，页面标题 30px；通用按钮/输入/下拉/工具栏控件桌面高度 40px（含边框约 42px），登录关键输入与按钮 44px，输入内边距 14×8px；避免小字配大框。所有动画仅使用 transform/opacity/颜色，并严格遵守 `prefers-reduced-motion`。
- **字体**：Fira Code（标题、Task ID `TF-101`、仓库链接、等宽数字）+ Fira Sans（正文与标签），中文回退 `Noto Sans SC` / `PingFang SC`；正文 ≥16px，行高 1.5–1.75
- **图标**：统一 Lucide SVG 图标，不用 emoji 当图标
- **主题**：完整明暗双主题（语义 token，跟随 `prefers-color-scheme` / 手动切换）
- **形状与间距**：4px/8px 间距节奏；按钮/输入/徽章 8px、看板卡片 12px、抽屉/弹窗 16px、头像/状态胶囊全圆
- **动效**：150–250ms，仅 transform/opacity/color，`prefers-reduced-motion` 生效；无布局抖动
- **Stitch 设计稿 6 个页面**：
  1. `task_factory_1`：登录与邀请注册
  2. `task_factory_2`：看板首页
  3. `task_tf_101`：Task 详情页 TF-101
  4. `task_task_factory`：我的 Task
  5. `task_factory_3`：个人设置与 CLI/MCP 接入
  6. `task_factory_4`：管理后台

### 页面结构

1. **登录 / 邀请注册页**：仅「登录」「邀请注册」两个页签；登录表单为「姓名 / 账号」+ 密码（提示默认管理员 `admin / 1234`，登录后修改）；邀请链接进入注册页只需填写 邀请码、姓名（真实姓名或花名，同时作为登录名）、密码
2. **看板（首页）**
   - 顶部：搜索框、筛选（Owner / 标签 / 优先级 / 显示已归档和已取消）、顶栏手动刷新按钮、新建 Task 按钮、用户菜单
   - **4 列**：待认领 → 组队中 → 进行中 → 待验收；卡片可拖拽（dnd-kit），按权限可拖，非法流转由后端拒绝并回滚
   - **视图页签**：工具栏提供「看板 / 列表 / 已完成」三个页签（URL `view=board|list|done`，默认看板；选择持久化到 localStorage，进入详情再返回保持不变）
   - **看板视图**：只显示 4 个活跃状态列（待认领 / 组队中 / 进行中 / 待验收）；勾选「显示已归档和已取消」时在看板下方显示已取消 / 已归档卡片区
   - **列表视图**：只列未结束的 Task（`open/forming/in_progress/in_review`）；勾选「显示已归档和已取消」时附带显示已取消与已归档（非 done）任务
   - **已完成页签**：独立表格展示已完成（`done`）Task，列为 ID / 任务标题 / 优先级 / 标签 / 负责人·成员 / 完成时间 / 操作；勾选「显示已归档和已取消」时包含已归档的已完成任务并标注「已归档」；验收通过通过卡片菜单「验收通过」或详情页按钮操作（不再使用拖入已完成区域的交互）
   - 卡片：ID、标题、Owner 与成员数、优先级色标、标签、截止日期（逾期标红）、阻塞红色标记（图标 + 文字）、最新一条进展摘要（1–2 行 + 时间）、更新时间
   - 新建 Task 抽屉：标题、描述（Markdown + 图片上传）、优先级、标签、截止日期、代码仓（可空）；创建后进入「待认领」，创建者即发起人
   - 卡片必须提供菜单/键盘替代操作（「移动到…」等），不可只依赖拖拽
3. **Task 详情页**
   - 头部：标题、状态徽章、优先级、操作按钮（认领 / 开始 / 提交验收 / 验收通过 / 打回 / 取消 / 归档 / 编辑 / 编辑分工 / 退出 Task）
   - 左栏：需求描述、技术方案（可后补，均支持 Markdown 与图片）、代码仓列表
   - 右栏：发起人、Owner、Members（添加/移除/分工说明，Member 可自行退出）、标签、截止日期、时间
   - 阻塞时顶部红色横幅（含原因）+ 有权者可见「解除阻塞」
   - 时间线：顶部输入区（Markdown、类型：进展 / 阻塞 / 里程碑、附件上传）；**默认只展开最新一条详情，其余折叠为摘要行**（作者 · 类型 · 时间 · 一行预览），点击展开；系统事件用不同样式；来源标记（Web/CLI/MCP/API）；附件列表可下载；自己的条目可编辑/删除
4. **我的 Task**：三个 Tab——我负责的 / 我参与的 / 我发起的
5. **管理后台（Admin）**：成员列表（建号、停用、重置密码）、邀请链接（可设有效期，展示邀请 URL）、Token 管理（查看/吊销）
6. **个人设置**：姓名、改密码、API Token（生成 → 命名 → 明文只显示一次 → 可吊销），附 CLI/MCP 接入说明与 OpenAPI 文档入口

### 前端数据层

- 采用轻量快照 store（基于 `useSyncExternalStore`），**不使用 TanStack Query**
- 登录后 30 秒轮询（仅页面可见时）+ 窗口 `focus` / `visibilitychange` 刷新 + 顶栏手动刷新按钮
- 所有写操作完成后调用 `refreshAll` 拉取最新快照
- 看板拖拽与菜单移动采用乐观更新：先更新本地状态，失败后回滚（重新拉取）并 toast 提示
- 拖拽与表单处理始终保持键盘/菜单替代操作与无障碍约束（见下）
- 列表分页默认：时间线条目默认 20 条（最大 500）；Task 列表默认全量 + 筛选

### UI 设计约束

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
- `tfactory progress add <task-id> --type progress|block|milestone --message <text|-> [--file <path>] [--json]`：`--message -` 从 stdin 读取，便于 AI Agent 管道输入；`--file <path>` 会**真实调用附件上传接口**（`POST /api/v1/tasks/:id/attachments`）并将附件 id 绑定到新条目（同样受 20MB 与 MIME 白名单约束）；来源标记为 `cli`
- MVP 仅覆盖「读 + 提交进展（含附件上传）」（含 `whoami`）；状态流转/组队等写操作留二期

### MCP Server（`packages/mcp`，stdio 模式，本地启动）

- Tools：
  - `list_tasks`（支持 `mine`、`status`、`owner`、`tag`、`priority`、搜索）
  - `get_task`（详情 + 成员 + 代码仓 + 最近 N 条进展）
  - `list_progress`（分页读时间线）
  - `add_progress`（提交进展条目：`taskId`、`type`、`content`、可选 `filePath`；`filePath` 会真实上传附件并绑定到条目；来源自动标记为 `mcp`）
- 配置：`TASKFACTORY_API_URL` + `TASKFACTORY_TOKEN`
- 通过 REST API 访问，不直连数据库；不内嵌任何 AI 模型能力；复用 `packages/shared` 的类型/枚举/校验
- 典型用法：成员让 AI Agent 读取某 Task 进展 → 总结 → 调用 `add_progress` 提交（可附本地文件）

## 9. 错误处理与并发

- 统一错误体 `{ error: { code, message, details? } }`；HTTP 状态码：400 校验、401 未登录、403 无权限、404 不存在、409 状态冲突、413 文件过大；CSRF 失败为 403 `CSRF_FORBIDDEN`
- 非法状态流转返回 409 并说明原因（如：Owner 打回、归档非 done/cancelled、Owner 退出 Task）
- 前端拖拽/菜单移动先乐观更新，失败后回滚（重新拉取）并 toast 提示
- 并发编辑：MVP 采用 last-write-wins，配合轮询 + 聚焦刷新；不引入分布式锁
- 前端：401 自动跳转登录；表单错误就近显示；附件类型白名单 + 20MB 上限
- 请求超时显示明确反馈与重试入口

## 10. 测试策略

- **后端（API 集成测试）**：Vitest + `fastify.inject()` + 临时/内存 SQLite；重点覆盖：
  - 权限矩阵（每种角色允许/拒绝），含 Owner 不可打回、Member 可退出、Owner 退出 409
  - 状态流转、认领/验收/阻塞、归档规则（仅 done/cancelled，否则 409）
  - 附件：上传（白名单/20MB/413）、认证下载、绑定条目（`attachmentIds` ≤10）、删除条目软删关联附件
  - 时间线系统事件、时间线 `source` 服务端推导（Cookie→web、Bearer→api/cli/mcp、不可伪造 system）
  - CSRF 同源校验（Origin/Referer 不匹配 403 `CSRF_FORBIDDEN`；无 Origin 放行）
  - Token 认证、邀请注册与有效期、`auth/status`、默认管理员自动初始化（autoInitAdmin）与单一姓名登录/建号
  - OpenAPI 端点鉴权（未登录 401）、管理员指派已有 Member 为 Owner 时清理 `task_members`
- **前端（Web 单元/组件测试）**：Vitest + Testing Library 覆盖权限/时间线排序等辅助逻辑、看板拖拽回滚、键盘/菜单移动替代、时间线折叠展开、表单校验
- **共享层**：Zod schema 单测（含 `addEntrySchema` source 限制、`Attachment` 类型）；TypeScript strict
- **E2E（可选加分项）**：Playwright 覆盖「建 Task → 认领 → 组队 → 进展（含附件） → 验收完成」主流程

## 11. 部署

- 构建 `apps/web` 与 `apps/api` 后，由 Fastify 单进程托管 API + 静态前端（SPA 回退），单端口
- 台式机上用 PM2 守护（`ecosystem.config.cjs`，自动重启、日志、开机自启），数据目录 `data/`
- 环境变量：`PORT`、`HOST`、`DATA_DIR`、`SESSION_SECRET`、`PUBLIC_URL`；可复制 `.env.example` 到 `.env` 或通过 PM2/系统环境注入
- **`PUBLIC_URL`** 用于：HTTPS 下为 Cookie 加 `Secure`、CSRF 同源校验的允许来源、邀请链接 URL 生成；生产环境应设为实际访问地址（如 `https://task.example.com`）
- 首次启动访问登录页：空库自动初始化默认管理员 `admin / 1234`（登录后请在个人设置修改密码）；登录页不再有「创建管理员」入口
- 备份：拷贝 `data/` 目录，包含 SQLite 数据库文件（`task-factory.db`、`-wal`、`-shm`）与 `data/uploads/` 上传文件
- 需要时可后续切换 Nginx 或 Docker，不影响前后端分离结构
