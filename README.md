# Task Factory

以 Task 为核心的团队交付协作看板：成员自由录入 Task、认领成为 Owner、组建小团队、记录进展时间线；支持 CLI / MCP 让 AI Agent 读取 Task 并提交进展。

- 设计文档：`docs/superpowers/specs/2026-12-23-task-factory-design.md`
- 前端设计稿与设计系统：`docs/ux-design/stitch_ai/`
- 高保真原型提示词：`docs/superpowers/specs/2026-12-23-frontend-mockup-prompt.md`

## 工程结构

```
apps/
  api/      Fastify + Drizzle ORM + SQLite REST API（生产环境同时托管前端静态文件）
  web/      Vite + React + TypeScript + Tailwind CSS 单页应用
packages/
  shared/   Zod 校验模型与共享 TypeScript 类型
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

首次使用有两种方式：

- **初始化正式管理员**：打开 http://127.0.0.1:5173/login →「创建管理员」页签创建第一个 Admin 账号。
- **写入演示数据**（可选，用于体验完整界面）：先停止 API，再运行：

```bash
pnpm seed
```

演示账号密码均为 `taskfactory`：`zhangwei`（Admin）、`linxiao`、`chenmo`、`sushan`、`wanghao`。
重置演示数据：`pnpm --filter @task-factory/api exec tsx src/seed-cli.ts --reset`。

## 生产构建与运行（单进程，无需 Docker）

```bash
pnpm build        # 构建 shared / api / web / cli / mcp
pnpm start        # node apps/api/dist/index.js，同时托管 API 与 apps/web/dist
```

访问 http://localhost:3001 。默认数据目录为仓库根目录 `data/`，可用环境变量覆盖：

| 变量 | 说明 | 默认值 |
|---|---|---|
| `PORT` | 监听端口 | `3001` |
| `HOST` | 监听地址 | `0.0.0.0` |
| `DATA_DIR` | SQLite 与数据目录 | `<repo>/data` |
| `SESSION_SECRET` | Cookie 签名密钥（建议设置） | 开发默认值 |

### 用 PM2 守护（台式机常驻）

```bash
npm install -g pm2        # 如未安装
pnpm build
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup               # 按提示配置开机自启
```

备份：拷贝 `data/` 目录（`task-factory.db`、`task-factory.db-wal`、`task-factory.db-shm`）。建议在低峰期使用 `sqlite3 data/task-factory.db ".backup backup.db"` 或先停进程再拷贝。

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
```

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

工具：`list_tasks`、`get_task`、`list_progress`、`add_progress`（来源自动标记为 `mcp`）。

## 测试

```bash
pnpm test
```

- API：Vitest + `fastify.inject()` + 内存 SQLite（认证、权限矩阵、状态流转、阻塞、时间线、令牌与审计）
- Web：Vitest 覆盖权限/状态流转辅助逻辑与时间线排序
