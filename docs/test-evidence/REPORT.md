# Task Factory 验收测试报告

- 日期：2026-12-24
- 环境：macOS Darwin 25.6.0 / Node v24.14.0 / pnpm 10.12.1
- 验证对象：生产构建 `apps/api/dist/index.js` + `apps/web/dist` + SQLite
- 数据：全新临时目录 `DATA_DIR=/tmp/tf-v2-data`（演示种子数据；未使用仓库本地 `data/`）
- 账号：默认管理员 `admin / 1234`（登录后请到个人设置修改密码）；演示成员 `linxiao / chenmo / sushan / wanghao`（密码 `taskfactory`）
- 代码基线：在已推送的 `a36775e` 基础上加入默认管理员、单一姓名模型与科技感视觉升级（工作区最新代码，待提交）

## 结论

在当前环境下**可以正常使用**：全量构建通过、169 个自动化测试全部通过、自动化全链路 E2E 通过；浏览器端对登录、看板/列表/已完成三页签、详情页上传附件、管理后台、设置、OpenAPI、暗色模式与 375px 窄屏全部验证通过。

## 1. 自动化测试证据

| 检查项 | 命令 | 结果 | 日志 |
|---|---|---|---|
| 全量构建 | `pnpm build` | `BUILD_EXIT=0`（shared / api / web / cli / mcp） | [logs/rep-build.log](logs/rep-build.log) |
| 自动化测试 | `pnpm test` | `TEST_EXIT=0`：**169 passed**（shared 33 + API 47 + Web 89） | [logs/rep-test.log](logs/rep-test.log) |
| 全链路 E2E | `pnpm test:e2e` | `E2E_EXIT=0`：`[e2e] 全链路 E2E 通过` | [logs/rep-e2e.log](logs/rep-e2e.log) |

E2E 脚本（`scripts/e2e.mjs`）自动启动构建后的 API，使用随机端口 + 临时 `DATA_DIR` + 临时 `HOME`，覆盖默认管理员 `admin / 1234` 登录、邀请注册（单姓名）、建 Task、认领/组队、API/CLI/MCP 进展与附件、成员退出、提交验收、验收通过、归档、Token 吊销后 CLI 失效。

## 2. 干净环境启动与 API 证据

- 全新临时数据目录：`DATA_DIR=/tmp/tf-v2-data pnpm seed` 写入演示数据（默认管理员 admin/1234 + 成员）
- 启动生产服务：`DATA_DIR=/tmp/tf-v2-data SESSION_SECRET=v2-secret PUBLIC_URL=http://127.0.0.1:3001 node apps/api/dist/index.js`
- 其他 API 检查见 [api-checks.txt](api-checks.txt)：
  - 未登录访问 `/api/v1/openapi.json`、`/api/v1/docs` → 401
  - 恶意 Origin 的登录写请求 → 403 `CSRF_FORBIDDEN`
  - 默认管理员 `admin / 1234` 登录 → 200（name=管理员, systemRole=admin）
  - 登录后 `/api/v1/openapi.json` → 200，31 个 paths
  - 登录后 `/api/v1/docs` → 200 Swagger UI
  - 登录后 `/api/v1/tasks` → 200，10 个 Task

## 3. 浏览器端到端验证（隔离浏览器上下文，1440×900）

| # | 验证步骤 | 结果 | 证据截图 |
|---|---|---|---|
| 1 | 登录页只有「登录 / 邀请注册」两页签，无创建管理员入口；提示默认管理员 admin / 1234 | 正常 | [01-login.png](01-login.png) |
| 2 | 用 `admin / 1234` 登录进入看板；科技感网格 + 光晕 + 玻璃顶栏；4 个活跃列 | 正常 | [02-board.png](02-board.png) |
| 3 | 切换到「列表」页签：仅显示未结束 Task | 正常 | [03-list.png](03-list.png) |
| 4 | 切换到「已完成」页签：独立表格 | 正常 | [04-done-tab.png](04-done-tab.png) |
| 5 | 打开 TF-103 详情，上传 `e2e-upload.png` 并发布进展；时间线 2→3 条，附件下载 200 | 正常 | [05-task-detail-attachment.png](05-task-detail-attachment.png) |
| 6 | 打开 TF-101 详情：阻塞横幅、需求描述/技术方案/代码仓、默认仅展开最新一条非系统进展 | 正常 | [06-task-detail-blocked.png](06-task-detail-blocked.png) |
| 7 | 管理后台：邀请链接、成员列表（单一姓名）、Token 审计、邀请有效期 | 正常 | [07-admin.png](07-admin.png) |
| 8 | 个人设置：单一姓名资料、改密（含默认密码提示）、访问令牌、CLI/MCP 指南、OpenAPI 链接 | 正常 | [08-settings.png](08-settings.png) |
| 9 | `/api/v1/docs`：登录后 Swagger UI 正常渲染（Task Factory API 0.1.0，OAS 3.0） | 正常 | [09-openapi-docs.png](09-openapi-docs.png) |
| 10 | 暗色主题：`html.dark` + `colorScheme=dark` | 正常 | [10-dark-board.png](10-dark-board.png) |
| 11 | 375×812 移动端看板：工具栏换行、看板列横向滚动、无页面级横向溢出 | 正常 | [11-mobile-board.png](11-mobile-board.png) |

浏览器控制台：除首次未登录访问 `/auth/me` 的预期 401 外，无运行时错误。

## 4. 本轮功能与视觉变更

- 全面前端审查：修复小字大控件（字号体系 body-sm 15 / label-sm 13 / title-md 17 / 标题 28-30；控件 40-44px）、输入内边距收敛；详见 `frontend-audit.md`。
- 新增 Three.js 3D 视觉层（three + @react-three/fiber + @react-three/drei）：登录页全屏 3D 场景与顶栏 TechOrb3D 旋转核心，惰性加载并在 reduced-motion/无 WebGL 时降级；看板新增 LIVE 遥测条与更强动态光效。

- 登录页移除「创建管理员」页签/流程；空库启动自动初始化默认管理员 `admin / 1234`，登录后可在个人设置修改密码。
- 单一姓名模型：邀请注册、新建成员、个人设置均只保留一个「姓名」输入（真实姓名或花名，同时作为登录名）；登录支持姓名或历史账号；后端 `username` 可选，省略时取姓名小写。
- 科技感 / 动态感视觉升级：渐变网格背景 + 漂浮光晕、玻璃拟态顶栏/卡片、渐变主按钮与品牌发光、看板列顶部光带与状态点发光、卡片 hover 光晕、阻塞卡片红色脉冲、时间线最新条目发光、登录页动态背景与玻璃卡片、模态框/Toast 动效；暗色主题同步适配，尊重 `prefers-reduced-motion`。

## 5. 已知未自动化/未覆盖项

- 未引入 Playwright 真实浏览器自动化 E2E；浏览器流程通过无浏览器全链路 E2E + 本次人工操作截图取证。
- dnd-kit 真实指针拖拽手势未自动化（乐观更新/回滚通过菜单/键盘替代路径自动化覆盖，真实拖拽由人工验证）。
- 响应式断点、对比度、焦点环、`prefers-reduced-motion` 等视觉/可访问性依赖人工与设计评审。
- CLI/MCP 异常输入路径、Session 自然过期等少量低性价比边界未单测。

## 6. 复现步骤

```bash
cd /Users/fxy/Documents/projects/task-factory
pnpm build
pnpm test
pnpm test:e2e

rm -rf /tmp/tf-v2-data && mkdir -p /tmp/tf-v2-data
DATA_DIR=/tmp/tf-v2-data pnpm seed
DATA_DIR=/tmp/tf-v2-data SESSION_SECRET=v2-secret PUBLIC_URL=http://127.0.0.1:3001 node apps/api/dist/index.js
# 浏览器打开 http://127.0.0.1:3001/login → admin / 1234
```
