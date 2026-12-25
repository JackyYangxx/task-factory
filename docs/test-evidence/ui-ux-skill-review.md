# UI/UX Pro Max（v2.15.0）前端审查报告

- 日期：2026-12-25
- 审查对象：Task Factory Web（React 18 + Vite + Tailwind + React Three Fiber）
- Skill 更新来源：`nextlevelbuilder/ui-ux-pro-max-skill`（GitHub，最新提交 `b3e87f8`，2026-12-24；版本 2.15.0）
  - 能力：80 种风格（51 active）、194 套产品配色与推理规则、74 组字体、141 条 UX 指南、105 个图标、20 个 GSAP 预设、25 种图表、23 个技术栈（含 `react` / `html-tailwind` / `threejs`）
  - 本地更新：`~/.agents/skills/ui-ux-pro-max`（`~/.claude/skills/ui-ux-pro-max` 软链指向此处），旧版备份 `~/.agents/skills/ui-ux-pro-max.backup-20261225`

## 1. 已执行的 Skill 查询

| 目的 | 命令（更新后 skill） | 关键结论 |
|---|---|---|
| 强制 UX 校验 | `--domain ux "animation accessibility z-index loading"` | 加载态、z-index 分层、无限动画仅用于 loading/实时状态、字体 font-display |
| 焦点可见 | `--domain ux "focus not obscured keyboard"` | 需要 `scroll-padding-top` 防止 sticky header 遮挡焦点；焦点环必须可见 |
| 拖拽替代 | `--domain ux "dragging movements alternative"` | 拖拽必须提供按钮/菜单/键盘替代（WCAG 2.5.7） |
| 表单校验 | `--domain ux "error summary validation"` | 错误摘要可聚焦、失败后保留输入、避免过早校验 |
| 标签溢出 | `--domain ux "badge chip label wraps"` | 紧凑标签单行不换行、集合 flex-wrap、截断需可发现完整值 |
| 实时徽标 | `--domain ux "live badge count screen reader"` | 异步计数使用原子 status，不要每个徽标都是 live region |
| 动画中断 | `--domain ux "rapid chip animation interrupted"` | 动画可取消，不依赖 transitionend 决定状态 |
| React 栈 | `--stack react "rerender memo list performance"` | 避免盲目 memo；用 Profiler 衡量；Compiler 优先 |
| HTML/Tailwind 栈 | `--stack html-tailwind "overflow nowrap responsive layout"` | 标签 flex-wrap/nowrap/truncate、line-clamp、图片预留尺寸、响应式内边距 |
| 3D 栈（重试一次命中） | `--stack threejs "canvas scene performance"` | 单页单 renderer、resize 更新 camera aspect、按 canvas 尺寸渲染、触摸非必要；已由 R3F 封装满足 |
| 动效参考 | `--domain gsap "dashboard micro interactions"` | hover 150–200ms / power1.out；transform/opacity；reduced-motion 跳过 |
| Design System 对照 | `--design-system "internal task management kanban ..." --variance 5 --motion 7 --density 8` | 通用建议为 App Shell + Flat/青绿/Plus Jakarta；与本项目已确认的 Executive Sapphire + Stitch 设计稿 + 用户要求的 3D 科技感冲突，**按 skill 规则“推荐不得覆盖仓库/品牌决策”未替换品牌**，只采纳其 UX 规则 |

## 2. 审查发现与已修复项

| # | Skill 规则 | 当前问题 | 修复 |
|---|---|---|---|
| 1 | Infinite animations 仅用于 loader/实时状态 | 顶栏扫描线、看板列流光、登录光束/卡片扫描线、徽标脉冲等装饰性无限动画过多 | 移除这些装饰性无限动画（保留静态渐变光边/光带）；仅保留: 极慢背景光晕/aurora（品牌氛围，26s/24s）、3D 场景旋转、LIVE 指示与阻塞状态脉冲；所有动画在 `prefers-reduced-motion` 下停止 |
| 2 | Focus Not Obscured + Focus States | sticky header 可能遮挡锚点/滚动聚焦；普通链接无统一焦点环 | `html { scroll-padding-top: 4.5rem }`；全局 `a:focus-visible` 焦点环；LoginPage 错误提示可聚焦并自动聚焦 |
| 3 | Loading States | 首屏 `refreshAll` 完成前 `#root` 空白 | `index.html` 内置品牌化启动加载屏（logo + spinner + `role=status`），React 挂载后自动替换；3D 懒加载有 fallback |
| 4 | Images reserve space / Lazy loading | 附件图片预览尺寸随图片加载变化 | 图片预览固定容器 `h-24 w-36` + `loading="lazy"` + `decoding="async"` |
| 5 | Compact label overflow | 需核对 chips/tags/telemetry | 全部 `whitespace-nowrap` / `flex-wrap`，长文本 `truncate`/`line-clamp-2`；本次新增 `text-wrap: balance` 给标题 |
| 6 | Touch target ≥44px vs 紧凑桌面 | 上轮把桌面控件降到 40px 改善比例，触摸设备不足 44px | 新增 `@media (pointer: coarse)`：按钮/输入/下拉最小高度 44px，卡片更多操作按钮 44×44px；桌面保持 40px 比例 |
| 7 | Dragging alternative | 看板拖拽为主 | 已有卡片「⋯ → 移动到…」菜单与 dnd-kit KeyboardSensor 替代（已自动化测试） |
| 8 | Forms: preserve input / inline error | 已基本满足；登录错误在卡片顶部 | 失败保留所有输入；错误 `role=alert` 可聚焦；新建 Task 标题错误就近显示 |
| 9 | Three.js：single renderer / resize / canvas sizing | 登录页与顶栏各自可能有 Canvas | 同一时刻仅 1 个 Canvas（未登录=登录 3D 场景；登录后=顶栏技术球）；R3F 自动处理 resize/aspect；DPR≤1.5；`React.lazy` 分包；WebGL 不可用/reduced-motion/测试环境自动降级 |
| 10 | Z-index scale | Toast 使用 `z-[100]` | 调整为 `z-[60]`（Header 30 / Modal 50 / Toast 60） |
| 11 | Font-display / contrast / dark mode | `display=swap` 已有；明暗主题已有 | 保留；暗色主题下光晕/边框/文字对比单独检查通过 |

## 3. 修复后验证

- `pnpm --filter @task-factory/web exec tsc --noEmit`：通过
- `pnpm --filter @task-factory/web test`：13 个文件 89 个用例通过
- `pnpm build`、`pnpm test`（169）、`pnpm test:e2e`：全部通过
- 浏览器实测：登录/看板/列表/已完成/详情/管理后台/设置/暗色/375px 无溢出；3D 场景与顶栏 3D 核心正常渲染；控制台无运行时错误。

## 4. 保留的取舍 / 已知限制

- **品牌与 3D 动态**：用户明确要求 Executive Sapphire + 3D 科技感；因此保留缓慢背景光晕/aurora 与 3D 场景的连续运动（低频、低幅度、可降级），以及阻塞状态/ LIVES 的指示动画；未采用 skill 通用设计系统的青绿/Flat/无渐变建议。
- 3D 代码块约 820KB（gzip ~220KB），已懒加载且仅登录页/顶栏各一个 Canvas；低端集显可能掉帧，已限 DPR 与几何复杂度。
- 未引入 axe-core / Playwright 自动化无障碍与真实浏览器 E2E；触屏 44px 下部分视觉略大。
