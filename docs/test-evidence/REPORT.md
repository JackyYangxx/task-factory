# Task Factory 验收测试报告

- 日期：2026-12-24
- 环境：macOS Darwin 25.6.0 / Node v24.14.0 / pnpm 10.12.1
- 验证对象：生产构建 `apps/api/dist/index.js` + `apps/web/dist` + SQLite
- 数据：全新临时目录 `DATA_DIR=/tmp/tf-acceptance-data`（演示种子数据；未使用仓库本地 `data/`）
- 代码基线：git HEAD `a36775e`（已推送到 origin/main；包含已完成独立页签改造及全部测试/文档；工作区仅新增本报告目录 `docs/test-evidence/`）

## 结论

在当前环境下**可以正常使用**：全量构建通过、164 个自动化测试全部通过、自动化全链路 E2E 通过；浏览器端对登录、看板/列表/已完成三页签、详情页上传附件、管理后台、设置、OpenAPI、暗色模式与 375px 窄屏全部验证通过。

## 1. 自动化测试证据

| 检查项 | 命令 | 结果 | 日志 |
|---|---|---|---|
| 全量构建 | `pnpm build` | `BUILD_EXIT=0`（shared / api / web / cli / mcp） | [logs/rep-build.log](logs/rep-build.log) |
| 自动化测试 | `pnpm test` | `TEST_EXIT=0`：**164 passed**（shared 32 + API 44 + Web 88） | [logs/rep-test.log](logs/rep-test.log) |
| 全链路 E2E | `pnpm test:e2e` | `E2E_EXIT=0`：`[e2e] 全链路 E2E 通过` | [logs/rep-e2e.log](logs/rep-e2e.log) |

E2E 脚本（`scripts/e2e.mjs`）自动启动构建后的 API，使用随机端口 + 临时 `DATA_DIR` + 临时 `HOME`，串联真实 REST API、CLI 与 MCP：

```
[e2e] API 已启动：http://127.0.0.1:60158，临时 DATA_DIR=.../tf-e2e-uBrBlU/data
[e2e] API 建任务 / 认领 / 组队 / 进展 / 附件通过
[e2e] CLI 登录 / 查询 / stdin 进展 / --file 附件 / 阻塞通过
[e2e] MCP initialize / tools / list_tasks / add_progress --filePath / get_task / list_progress 通过
[e2e] 成员退出 / 提交验收 / 验收通过 / 归档 / 列表可见性通过
[e2e] Token 吊销后 CLI 鉴权失败符合预期
[e2e] 全链路 E2E 通过
```

## 2. 干净环境启动与 API 证据

- 全新临时数据目录：`DATA_DIR=/tmp/tf-acceptance-data pnpm seed` → 写入演示数据（[logs/seed.log](logs/seed.log)）
- 启动生产服务：`DATA_DIR=/tmp/tf-acceptance-data SESSION_SECRET=acceptance-secret PUBLIC_URL=http://127.0.0.1:3001 node apps/api/dist/index.js`（[logs/server.log](logs/server.log)）
- `GET /api/v1/auth/status` → `{"initialized":true}`
- 其他 API 检查见 [api-checks.txt](api-checks.txt)：
  - 未登录访问 `/api/v1/openapi.json`、`/api/v1/docs` → 401
  - 恶意 Origin 的登录写请求 → 403 `CSRF_FORBIDDEN`
  - 登录后 `/api/v1/openapi.json` → 200，31 个 paths
  - 登录后 `/api/v1/docs` → 200 Swagger UI
  - 登录后 `/api/v1/tasks` → 200，10 个 Task

## 3. 浏览器端到端验证（隔离浏览器上下文，1440×900）

| # | 验证步骤 | 结果 | 证据截图 |
|---|---|---|---|
| 1 | 打开登录页，使用自定义账号 `zhangwei / taskfactory` 登录 | 登录成功进入 `/board` | [01-login.png](01-login.png) |
| 2 | 看板页签：4 个活跃列（待认领/组队中/进行中/待验收），三页签切换，非 open 卡片显示截止日期 | 正常 | [02-board.png](02-board.png) |
| 3 | 切换到「列表」页签：仅显示未结束 Task（open/forming/in_progress/in_review） | 正常 | [03-list.png](03-list.png) |
| 4 | 切换到「已完成」页签：独立表格（TF-100、TF-099） | 正常 | [04-done-tab.png](04-done-tab.png) |
| 5 | 打开 TF-103 详情，上传 `e2e-upload.png` 并发布进展；时间线从 2 条变 3 条，附件出现在最新条目；下载 `/api/v1/attachments/att-...` 返回 200 | 正常 | [05-task-detail-attachment.png](05-task-detail-attachment.png) |
| 6 | 打开 TF-101 详情：阻塞横幅、需求描述/技术方案/代码仓、时间线默认只展开最新一条非系统条目 | 正常 | [06-task-detail-blocked.png](06-task-detail-blocked.png) |
| 7 | 管理后台：有效邀请链接、成员列表、访问令牌审计、邀请有效期输入 | 正常 | [07-admin.png](07-admin.png) |
| 8 | 个人设置：资料/改密、个人访问令牌、CLI/MCP 指南、OpenAPI 链接 | 正常 | [08-settings.png](08-settings.png) |
| 9 | 访问 `/api/v1/docs`：登录后 Swagger UI 正常渲染（Task Factory API 0.1.0，OAS 3.0） | 正常 | [09-openapi-docs.png](09-openapi-docs.png) |
| 10 | 切换暗色主题：`html.dark` + `colorScheme=dark`，页面正常 | 正常 | [10-dark-board.png](10-dark-board.png) |
| 11 | 375×812 移动端看板：工具栏换行、看板列横向滚动、无页面级横向溢出 | 正常 | [11-mobile-board.png](11-mobile-board.png) |

浏览器控制台：除首次未登录访问 `/auth/me` 的预期 401 外，无运行时错误。

## 4. 已知未自动化/未覆盖项

- 未引入 Playwright 真实浏览器自动化 E2E；浏览器流程本次通过自动化脚本 + 人工操作截图取证（无浏览器全链路 E2E 已由 `pnpm test:e2e` 覆盖）。
- dnd-kit 真实指针拖拽手势未自动化（乐观更新/回滚通过菜单/键盘替代路径自动化覆盖，真实拖拽由人工验证）。
- 响应式断点、对比度、焦点环、`prefers-reduced-motion` 等视觉/可访问性依赖人工与设计评审。
- CLI/MCP 异常输入路径、Session 自然过期等少量低性价比边界未单测。

## 5. 复现步骤

```bash
cd /Users/fxy/Documents/projects/task-factory
pnpm build
pnpm test
pnpm test:e2e

# 干净环境启动（示例）
rm -rf /tmp/tf-acceptance-data && mkdir -p /tmp/tf-acceptance-data
DATA_DIR=/tmp/tf-acceptance-data pnpm seed
DATA_DIR=/tmp/tf-acceptance-data SESSION_SECRET=acceptance-secret PUBLIC_URL=http://127.0.0.1:3001 node apps/api/dist/index.js
# 浏览器打开 http://127.0.0.1:3001/login → zhangwei / taskfactory
```
