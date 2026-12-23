---
name: "Task Factory"
description: "Data-dense, scannable engineering collaboration design system with crisp sapphire surfaces, high-contrast status semantics, and restrained micro-interactions."
---

## Overview

Task Factory is an internal collaboration workspace for small engineering teams (5–20 people) shifting from role-based silos to task-centric delivery, with first-class support for AI Agents via CLI and MCP. The visual language is an **executive business & tech-forward command workspace**—crisp, authoritative, and precision-engineered, with subtle telemetry micro-animations.

- **Audience:** Engineering leads, product executives, and AI-assisted delivery teams.
- **Tone:** Authoritative, composed, and precision-driven.
- **Theme Polarity:** Light-first (`#F8FAFC` platinum-slate canvas with `#FFFFFF` elevated cards and `#0F172A` obsidian ink), paired with a deep midnight-obsidian dark mode (`#0B0F19` canvas) for low-glare technical focus.

## Colors

The palette anchors on executive sapphire (`#00288E` light primary, `#B8C4FF` dark primary) and steel-cyan (`#006398` secondary), paired with a high-contrast cobalt CTA (`#003D99`) for primary creation actions like "新建 Task". Neutral surfaces use cool platinum-slate (`#F8FAFC` / `#F1F5F9` / `#FFFFFF`) with crisp `#CBD5E1` hairline borders.

- **Brand & Accent:** `#1E40AF` (legacy `brand-teal` token alias preserved for focus rings and active brand marks), `#0284C7` (`brand-secondary`) for tech telemetry highlights, and `#003D99` (`accent`) for primary creation CTAs with crisp white ink.
- **Semantic Status:** Distinct status tokens for `status-todo` (待认领), `status-teaming` (组队中), `status-progress` (进行中), `status-review` (待验收), `status-done` (已完成), `status-blocked` (阻塞 `#DC2626`), and priority levels (`priority-high`, `priority-medium`, `priority-low`), always paired with Lucide icons or text labels.

```yaml
colors:
  brand-teal: "#1E40AF"
  brand-secondary: "#0284C7"
  accent: "#003D99"
  accent-hover: "#00288E"
  ring: "#1E40AF"
  status-todo: "#475569"
  status-teaming: "#0284C7"
  status-progress: "#1D4ED8"
  status-review: "#B45309"
  status-done: "#15803D"
  status-blocked: "#DC2626"
  priority-high: "#DC2626"
  priority-medium: "#B45309"
  priority-low: "#475569"
  light:
    primary: "#00288E"
    on-primary: "#FFFFFF"
    primary-container: "#DBEAFE"
    on-primary-container: "#1E3A8A"
    secondary: "#006398"
    on-secondary: "#FFFFFF"
    secondary-container: "#E0F2FE"
    on-secondary-container: "#0C4A6E"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#991B1B"
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#F8FAFC"
    on-surface: "#0F172A"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F5F9"
    surface-container: "#E2E8F0"
    surface-container-high: "#CBD5E1"
    surface-container-highest: "#94A3B8"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#CBD5E1"
  dark:
    primary: "#93C5FD"
    on-primary: "#002584"
    primary-container: "#1E3A8A"
    on-primary-container: "#DBEAFE"
    secondary: "#38BDF8"
    on-secondary: "#003351"
    secondary-container: "#0C4A6E"
    on-secondary-container: "#E0F2FE"
    error: "#FCA5A5"
    on-error: "#450A0A"
    error-container: "#7F1D1D"
    on-error-container: "#FEE2E2"
    background: "#0B0F19"
    on-background: "#E2E8F0"
    surface: "#0B0F19"
    on-surface: "#E2E8F0"
    surface-container-lowest: "#070A12"
    surface-container-low: "#111827"
    surface-container: "#161F30"
    surface-container-high: "#1E293B"
    surface-container-highest: "#334155"
    on-surface-variant: "#94A3B8"
    outline: "#64748B"
    outline-variant: "#1E293B"
```

## Typography

A technical pairing combining **Fira Code** for headings, Task IDs (`TF-104`), repository URLs, and tabular metrics with **Fira Sans** (and **Noto Sans SC** / `PingFang SC` fallback) for crisp Chinese and Latin body copy. Body text starts at `16px` (`body-md`) with `1.5–1.75` line height for sustained reading comfort.

Icons: Lucide

```yaml
typography:
  display-lg:
    fontFamily: "Fira Code"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Fira Code"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Fira Code"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Fira Code"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Fira Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Fira Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Fira Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Fira Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Fira Code"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Desktop-first (`1440px` and `1280px`) fluid workspace with a persistent top navigation bar (`56px` height). The board page has three view tabs — 看板 / 列表 / 已完成: the Kanban view shows a 4-column board (待认领 / 组队中 / 进行中 / 待验收), the list view lists active tasks only, and 已完成 is a separate tab showing completed tasks in a table (ID / 任务标题 / 优先级 / 标签 / 负责人·成员 / 完成时间 / 操作). On `375px` mobile viewports, the Kanban board scrolls horizontally with full-width usable cards (`288px–320px`), while detail pages stack into a single column. All spacing follows a strict `4px / 8px` rhythm.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Tonal layering paired with crisp `1px` borders (`outline-variant`) and 3 restrained shadow tiers:
- **Tier 1 (Cards):** `surface-container-lowest` (`#FFFFFF`) over `surface` (`#F8FAFC`) with a subtle `1px` border and `shadow-sm` on hover.
- **Tier 2 (Dropdowns / Popovers):** `shadow-md` with `1px` border.
- **Tier 3 (Drawers / Modals / Toasts):** `shadow-xl` with a translucent backdrop scrim.

## Shapes

Clean, utilitarian rounded corners: `8px` (`DEFAULT`) for buttons, inputs, and badges; `12px` (`md`) for Kanban cards and list containers; `16px` (`lg`) for drawers and modals; `9999px` (`full`) for avatars and status pills.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Fast, understated micro-interactions (`150ms–250ms`) limited to `transform`, `opacity`, and color transitions so cards never jump or cause layout shift. All animations respect `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, engineering-grade Simplified Chinese (`简体中文`), free of buzzwords.
- **Actions:** Explicit verb-object labels (`新建 Task`, `认领 Task`, `提交验收`, `解除阻塞`, `生成邀请链接`).
- **Status & Formatting:** Never rely on color alone—pair status and priority with Lucide icons and text labels. Timestamps and Task IDs (`TF-101`) use `tabular-nums` in `Fira Code`.
- **Empty & Error States:** Clear empty-column guidance (`暂无进行中的 Task`) and inline field-level validation errors.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
