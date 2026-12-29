# Task Factory

Task Factory 是一个以 Task 为核心的团队交付协作看板，用来支撑团队从「按分工交付」转向「以 Task 为核心的交付模式」：团队里任何人（包括管理员）都可以在看板录入 Task，成员自由认领成为 Owner，由 Owner 组建小团队完成交付，并随时在时间线上记录进展。目标是让「有新需求 → 进看板建 Task」成为默认动作，打开看板就能在 30 秒内看清每个 Task 的负责人、团队成员、最新进展以及是否阻塞。

它是一个轻量的单工作空间 Web 应用（桌面优先，窄屏可用）：单个 Node 进程同时托管 REST API 与前端页面，SQLite + 本地文件存储，适合部署在团队自己的台式机或服务器上。项目同时提供 CLI 与 MCP Server，AI Agent 可以读取 Task 与时间线、提交整理好的进展和附件，和成员一起参与交付流程。

## 核心概念

- **Task**：交付的基本单元，编号 `TF-xxx`，记录需求描述、技术方案、代码仓、优先级、标签、截止日期、Owner、成员、附件与时间线。
- **角色**：Admin（系统级，管理成员、邀请与令牌）、发起人（创建 Task 的人）、Owner（每个 Task 至多一名负责人）、Member（Owner 组建的小团队成员）。
- **流程**：待认领 → 组队中 → 进行中 → 待验收 → 已完成，支持取消与归档，以及阻塞 / 解除阻塞。
- **时间线**：进展 / 阻塞 / 里程碑 / 系统事件，标注来源（Web / CLI / MCP / API），可绑定附件。
- **AI 协作**：通过 CLI 或 MCP 读取 Task、查看时间线并提交进展，附件可真实上传。

## 相关文档

- 设计文档：`docs/superpowers/specs/2026-12-23-task-factory-design.md`
- 最终视觉设计系统（Executive Sapphire）：`docs/ux-design/stitch_ai/task_factory_design_system.md`
- Stitch 高保真设计稿（6 个页面）：`docs/ux-design/stitch_ai/`
- 早期探索稿（已废弃）：`design-system/task-factory/MASTER.md`
- 高保真原型提示词：`docs/superpowers/specs/2026-12-23-frontend-mockup-prompt.md`

## 功能概览

- **看板**：三个视图页签「看板 / 列表 / 已完成」（`view=board|list|done`，选择持久化到 localStorage）。看板视图为 4 列（待认领 / 组队中 / 进行中 / 待验收）拖拽看板；列表视图只列未结束的 Task；「已完成」为独立页签表格（ID / 任务标题 / 优先级 / 标签 / 负责人·成员 / 完成时间 / 操作，勾选「显示已归档和已取消」时包含已归档的已完成任务并标注「已归档」）。验收通过通过卡片菜单「验收通过」或详情页按钮操作。卡片支持菜单/键盘替代操作。
- **Task 详情**：需求描述与技术方案（支持 Markdown 图片）、代码仓、组队与分工、Member 自行退出；时间线支持进展 / 阻塞 / 里程碑 / 系统事件、来源标记（Web / CLI / MCP / API）、附件。
- **附件真实上传**：单文件上限 20MB，MIME 白名单（图片 `png/jpeg/webp/gif`、`pdf`、`txt`、`md`、`zip`、`doc/docx`、`xls/xlsx`），文件存 `data/uploads/`；下载需认证；创建进展可绑定最多 10 个附件；删除条目时软删关联附件。
- **认证与安全**：Cookie 会话（`@fastify/cookie` 签名，`SESSION_SECRET` 生效）、Bearer API Token、邀请链接注册（有效期 1–90 天，默认 7 天）、CSRF 同源校验（`PUBLIC_URL`）、首个管理员初始化。
- **数据层**：Task 编号使用 `TF-xxx` 文本主键（从 `TF-101` 递增）；登录后 30 秒轮询（页面可见时）+ 窗口聚焦/可见性刷新 + 顶栏手动刷新；写操作后 `refreshAll`；看板拖拽/菜单移动为乐观更新，失败回滚并提示。
- **OpenAPI**：`/api/v1/openapi.json` 与 Swagger UI `/api/v1/docs`，均需登录。
- **CLI 与 MCP**：读取 Task / 时间线、提交进展；`tfactory --file` 与 MCP `filePath` 真实上传附件。
- **账号与视觉**：空库自动初始化默认管理员 `admin / 1234`；系统只用一个「姓名」（真实姓名或花名，同时作为登录名）；整体采用蓝青渐变网格、漂浮光晕、玻璃拟态卡片、渐变主按钮、卡片/时间线光效与动效（尊重 `prefers-reduced-motion`）；**3D 视觉层**基于 `three` + `@react-three/fiber` + `@react-three/drei`：登录页全屏 3D 场景（线框多面体/环面结/发光核心/粒子/鼠标视差）与顶栏旋转 3D 核心（惰性加载，无 WebGL/reduced-motion 自动降级）。字号体系与控件尺寸经全面审查（正文 15px、标签 13px、标题 17–30px；控件 40–44px）。

## 工程结构

```
apps/
  api/      Fastify + Drizzle ORM + SQLite REST API（生产环境同时托管前端静态文件）
  web/      Vite + React + TypeScript + Tailwind CSS 单页应用
packages/
  shared/   共享类型、枚举与 Zod 校验模型
  cli/      tfactory 命令行工具（调 REST API）
  mcp/      MCP Server（stdio，调 REST API）
data/       SQLite 数据库与上传目录（已 gitignore）
```

## 本地开发

需要 Node.js 22+ 与 pnpm。

```bash
pnpm install

# 终端 1：启动 API（http://127.0.0.1:3001）
pnpm dev:api

# 终端 2：启动 Web（http://127.0.0.1:5173，/api 代理到 3001）
pnpm dev:web
```

首次使用：

- **默认管理员**：空数据库首次启动时自动创建管理员 `admin / 1234`；登录页只提供「登录」「邀请注册」两个页签（不再有创建管理员流程）。登录后请到「个人设置」修改密码。
- **写入演示数据**（可选，用于体验完整界面）：先停止 API，再运行：

```bash
pnpm seed
```

演示数据账号：`admin`（管理员，密码 `1234`）；成员 `linxiao`、`chenmo`、`sushan`、`wanghao`（密码均为 `taskfactory`）。成员也可以由管理员在「管理后台 → 生成邀请链接」邀请注册。
重置演示数据：`pnpm --filter @task-factory/api exec tsx src/seed-cli.ts --reset`。

**账号命名**：系统只使用一个名称（可填真实姓名或花名，同时作为登录名）。邀请注册与新建成员只填写「姓名」+ 密码，不再单独设置账号；历史数据中的旧登录名仍可登录。

## 生产构建与运行（单进程，无需 Docker）

```bash
cp .env.example .env   # 可选：按需填写 SESSION_SECRET、PUBLIC_URL 等
pnpm build             # 构建 shared / api / web / cli / mcp
pnpm start             # node apps/api/dist/index.js，同时托管 API 与 apps/web/dist
```

访问 http://localhost:3001 （默认管理员 `admin / 1234`，首次登录后请修改密码）。默认数据目录为仓库根目录 `data/`（数据库 `data/task-factory.db`，上传文件 `data/uploads/`），可用环境变量覆盖：

| 变量 | 说明 | 默认值 |
|---|---|---|
| `PORT` | 监听端口 | `3001` |
| `HOST` | 监听地址 | `0.0.0.0` |
| `DATA_DIR` | SQLite 与数据目录（含 `uploads/`） | `<repo>/data` |
| `SESSION_SECRET` | Cookie 签名密钥；生产环境务必设置为随机长字符串 | 开发默认值 |
| `PUBLIC_URL` | 对外访问地址；用于 HTTPS 下 `Secure` Cookie、CSRF 允许来源与邀请链接生成 | 空（按请求 Host 推断） |

> 使用反向代理或 HTTPS 时，请设置 `PUBLIC_URL=https://your-domain`，否则 Cookie 的 `Secure` 标记、CSRF 同源校验与邀请链接可能不符合预期。

### 用 PM2 守护（台式机常驻）

API 启动时会自动读取仓库根目录的 `.env`（`cp .env.example .env` 后编辑即可），因此 PM2 配置只需设置 `NODE_ENV=production`；也可以在启动命令前临时传环境变量（会覆盖 `.env`）：

```bash
npm install -g pm2        # 如未安装
cp .env.example .env      # 按需填写 SESSION_SECRET、PUBLIC_URL、PORT 等
pnpm build
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup               # 按提示配置开机自启
```

> 首次部署在另一台机器上运行 `pnpm install` 时，`better-sqlite3` 可能需要本机编译：macOS 先执行 `xcode-select --install`，Linux 需要 `build-essential` / `python3`。Node.js 需 22+。
>
> 局域网内其他成员访问：确保防火墙放行 3001 端口，用 `http://<台式机IP>:3001` 访问即可（`PUBLIC_URL` 可留空按请求 Host 推断）；若要通过域名/HTTPS 或反向代理对外，设置 `PUBLIC_URL=https://your-domain`。

备份：拷贝整个 `data/` 目录（`task-factory.db`、`task-factory.db-wal`、`task-factory.db-shm` 以及 `data/uploads/` 上传文件一并拷贝）。建议在低峰期使用 `sqlite3 data/task-factory.db ".backup backup.db"` 或先停进程再拷贝。

## OpenAPI 文档

- Swagger UI：http://localhost:3001/api/v1/docs
- OpenAPI JSON：http://localhost:3001/api/v1/openapi.json

两个端点均需登录（浏览器中先登录 Web 会话，或使用 `Authorization: Bearer tf_live_xxx`），未登录返回 401。

## 访问令牌、CLI 与 MCP

成员在「个人设置 → 个人访问令牌（CLI / MCP）」生成 `tf_live_xxx`（明文只显示一次）。它是 Task Factory 自己的 API 令牌，不是外部 AI 模型 API Key。

### CLI

```bash
# 构建后可用 node packages/cli/dist/index.js，或 pnpm link --global 后使用 tfactory
node packages/cli/dist/index.js login --server http://localhost:3001 --token tf_live_xxxx
node packages/cli/dist/index.js whoami
node packages/cli/dist/index.js tasks list --mine
node packages/cli/dist/index.js tasks show TF-101
echo "已完成接口联调" | node packages/cli/dist/index.js progress add TF-101 --type progress --message -
node packages/cli/dist/index.js progress add TF-101 --type progress --message "上传联调截图" --file ./screenshot.png
```

`--file <path>` 会真实调用 `POST /api/v1/tasks/:id/attachments` 上传文件并绑定到该进展条目（受 20MB 与 MIME 白名单约束）。

### MCP Server

MCP 客户端（Claude Code / Cursor 等）stdio 配置示例：

```json
{
  "mcpServers": {
    "task-factory": {
      "command": "node",
      "args": ["/absolute/path/to/task-factory/packages/mcp/dist/index.js"],
      "env": {
        "TASKFACTORY_API_URL": "http://localhost:3001",
        "TASKFACTORY_TOKEN": "tf_live_xxxx"
      }
    }
  }
}
```

| 工具 | 参数 | 说明 |
|---|---|---|
| `list_tasks` | `mine`、`status`、`priority`、`tag`、`owner`、`search` | 列出 Task，支持按状态/优先级/标签/负责人/关键词筛选 |
| `get_task` | `taskId`、`entryLimit`（默认 10） | 读取 Task 详情、成员、代码仓与最近进展 |
| `list_progress` | `taskId`、`limit`（默认 20）、`offset` | 分页读取进展时间线（最新在前） |
| `add_progress` | `taskId`、`type`（`progress`/`block`/`milestone`）、`content`、`filePath`（可选） | 提交进展，来源自动标记为 `mcp`；`filePath` 真实上传附件并绑定；`block` 会将 Task 置为阻塞 |

## 测试

```bash
pnpm test        # 单元/集成测试：shared + API + Web
pnpm test:e2e    # 无浏览器全链路 E2E：自动构建 shared/api/cli/mcp 后运行 scripts/e2e.mjs
```

`pnpm test` 依次运行 shared 构建与单测、API 集成测试、Web 单元/组件测试（共 169 个用例：33 + 47 + 89）。

- **共享层（`packages/shared`，Vitest，33 个用例）**：Zod schema 单测——`addEntrySchema`（仅允许 `cli`/`mcp`/`api` 来源，拒绝 `web`/`system` 与客户端 `system` 类型；`attachmentIds` 上限 10；内容非空）、`createTaskSchema` / `updateTaskSchema`（标题、priority、tags、仓库 URL、截止日期、部分更新与清空）、`claimTaskSchema`、`moveStatusSchema`、`updateEntrySchema`、`addMemberSchema`、`updateMemberSchema`、`setOwnerSchema`、`createInviteSchema`（1–90 天、默认 7 天）、`createTokenSchema`、`registerSchema` / `createUserSchema` / `loginSchema` / `changePasswordSchema` / `updateProfileSchema`；以及 `STATUS_LABEL` / `PRIORITY_LABEL` / `ENTRY_TYPE_LABEL` / `BOARD_COLUMNS` / `ENTRY_TYPES` / `ENTRY_SOURCES` / `ERROR_CODES` 常量导出。
- **API 集成测试（`apps/api`，Vitest + `fastify.inject()` + 临时/内存 SQLite，47 个用例）**：覆盖认证（首次 setup 仅一次、登录/停用/改密/资料校验、邀请有效期与过期/已用/重复账号/无效邀请、Cookie 签名篡改与 Secure 标记）、权限矩阵（Admin/发起人/Owner/Member/其他成员；含发起人不可管理成员）、状态流转全部允许/禁止路径与 403/409、取消/归档规则（仅 done/cancelled、幂等）、阻塞/解除阻塞与重复解除、成员增改删与系统事件、时间线（分页默认 20/offset/上限、系统事件不可编辑删除、条目作者权限、`source` 推导与伪造拒绝）、附件（全部 MIME 白名单、20MB/413、未登录、缺失文件、路径穿越文件名、跨 Task/已绑定/超过 10 个、删除条目软删附件且下载 404）、CSRF 同源校验（POST/PATCH/DELETE、Origin/Referer、畸形 Origin、无 Origin 放行）、Bearer 令牌（下发/吊销/lastUsedAt/管理员吊销任意 Token/停用用户失效/非 Admin 403）、`auth/status`、OpenAPI 鉴权、Owner 指派清理 `task_members`、统一错误体与未知路由。
- **Web 单元/组件测试（`apps/web`，Vitest + jsdom + Testing Library，13 个文件 89 个用例）**：
  - `src/lib/api.test.ts`（10 个）：权限辅助函数、角色判断、状态流转与时间线/最新进展辅助逻辑；
  - `src/__tests__/TaskCard.test.tsx`（9 个）：卡片菜单移动与空态、Escape 关闭、`in_review` 角色可见性、阻塞/已验收/已取消标记、进展摘要/标签/目标人数/逾期日期；
  - `src/__tests__/TaskDetailPage.test.tsx`（20 个）：时间线默认只展开最新一条非系统条目与展开/折叠、系统事件与来源/AI 标记、附件下载与图片预览、编辑/删除自己的条目、发布进展（含 attachmentIds 与移除待上传附件）、认领（组队需求）、开始/提交验收/打回、验收与打回角色显隐、取消/归档按钮（仅 done/cancelled）、阻塞横幅与解除阻塞、成员增改删、Admin 变更 Owner、编辑抽屉、公开状态与归档只读约束；
  - `src/__tests__/NewTaskDrawer.test.tsx`（7 个）：标题校验与错误清除、字段/标签/仓库映射、创建后图片上传并写回描述、移除待上传图片、创建失败保留表单并提示；
  - `src/__tests__/EditTaskDrawer.test.tsx`（3 个）：标题校验、全字段/标签/仓库替换提交、图片上传追加 Markdown；
  - `src/__tests__/LoginPage.test.tsx` + `LoginPageFlows.test.tsx`（8 个）：仅登录/邀请注册两页签、单一姓名输入、登录成功/失败与密码显隐、邀请链接预填与错误、邀请提交与通用错误；
  - `src/__tests__/BoardPage.test.tsx`（6 个）：四列活跃看板 + 已完成独立页签表格、筛选（搜索/Owner/标签/优先级/已归档开关）/列表视图/已完成页签切换、菜单移动乐观更新成功与失败回滚 toast、验收通过后移入已完成页签；
  - `src/__tests__/AppShell.test.tsx`（6 个）：导航与 Admin 入口、主题切换、登出、30 秒可见轮询、focus/visibilitychange 刷新、手动刷新禁用态与失败 toast；
  - `src/__tests__/AdminPage.test.tsx`（6 个）：非管理员拦截、邀请有效期（默认/30 天/1–90 钳制/URL/失败提示）、成员建号/重置密码/停用启用、Token 审计与吊销确认；
  - `src/__tests__/SettingsPage.test.tsx`（6 个）：资料保存、改密与失败提示、Token 生成明文只显示一次/吊销/已吊销标记、CLI/MCP 指南与 OpenAPI 链接；
  - `src/__tests__/MyTasksPage.test.tsx`（2 个）：我负责的/我参与的/我发起的 Tab 分组与归档/取消排除、空态；
  - `src/__tests__/Markdown.test.tsx`（4 个）：Markdown 渲染、XSS 过滤（script/onerror/javascript:）、空附件与图片预览/文件下载链接。
- **全链路 E2E（`pnpm test:e2e`，`scripts/e2e.mjs`，无需浏览器）**：用随机本地端口 + 临时 `DATA_DIR`/临时 `HOME` 启动构建后的 API（不触碰仓库 `data/`），串联真实 REST API、CLI（`login`、`whoami`、`tasks list/show`、`progress add` 含 stdin/`--file`/block）与 MCP Server（stdio `initialize`、`tools/list`、`list_tasks`、`add_progress` 含 `filePath`、`get_task`、`list_progress`），覆盖「管理员初始化 → 邀请注册 → 建 Task → 认领 → 组队 → API/CLI/MCP 进展与附件 → 成员退出 → 提交验收 → 验收通过 → 归档 → 令牌吊销后 CLI 失效」，结束后清理子进程与临时目录。
- **未覆盖范围**：dnd-kit 的真实指针拖拽手势（目前用菜单/键盘替代路径验证乐观更新与回滚）、响应式断点与视觉对比度依赖人工/设计评审；未引入 Playwright 等真实浏览器 E2E。
