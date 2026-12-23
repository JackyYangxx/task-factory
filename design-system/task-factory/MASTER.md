# Design System Master File

> ⚠️ **已废弃 / 早期探索稿**
>
> **此文件为早期 ui-ux-pro-max 探索稿，最终视觉以 `docs/ux-design/stitch_ai/task_factory_design_system.md`（Executive Sapphire）为准。**
>
> 下方配色、字体与组件值已同步为最终 Executive Sapphire 规范，仅供查阅；**请勿再使用早期探索稿中的青绿 `#0D9488` / 橙 `#EA580C` 配色**。实际实现与组件细节请以 Stitch 设计系统与 `docs/ux-design/stitch_ai/` 下的 6 个设计稿页面为准。

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Task Factory
**Generated:** 2026-12-23 09:29:04
**Category:** Productivity Tool
**Status:** Superseded by `docs/ux-design/stitch_ai/task_factory_design_system.md` (Executive Sapphire)

---

## Global Rules

### Color Palette

> 以下为最终 Executive Sapphire 关键值（同步自 Stitch 设计系统）。旧稿的青绿 `#0D9488`、橙 `#EA580C`、浅青背景 `#F0FDFA` 等均已废弃。

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#00288E` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#006398` | `--color-secondary` |
| Accent/CTA | `#003D99` | `--color-accent` |
| Accent Hover | `#00288E` | `--color-accent-hover` |
| Background (Light) | `#F8FAFC` | `--color-background` |
| Surface (Light) | `#F1F5F9` / `#FFFFFF` | `--color-surface` |
| Foreground | `#0F172A` | `--color-foreground` |
| Muted | `#E2E8F0` | `--color-muted` |
| Border | `#CBD5E1` | `--color-border` |
| Destructive | `#DC2626` | `--color-destructive` |
| Ring | `#1E40AF` | `--color-ring` |
| Background (Dark) | `#0B0F19` | `--color-background-dark` |

**Color Notes:** Executive sapphire `#00288E` / cobalt CTA `#003D99` + cool platinum-slate neutrals; full light & dark themes via semantic tokens. 语义状态色（待认领 / 组队中 / 进行中 / 待验收 / 已完成 / 阻塞）与优先级色以 Stitch 设计系统为准。

### Typography

- **Heading / ID / Code Font:** Fira Code
- **Body Font:** Fira Sans
- **Chinese Fallback:** Noto Sans SC / PingFang SC
- **Mood:** dashboard, data, analytics, code, technical, precise
- **Google Fonts:** [Fira Code + Fira Sans](https://fonts.google.com/share?selection.family=Fira+Code:wght@400;500;600;700|Fira+Sans:wght@300;400;500;600;700)
- **Icons:** Lucide（不用 emoji 当图标）

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600;700&family=Fira+Sans:wght@300;400;500;600;700&display=swap');
```

### Spacing Variables

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

> 下列样式已同步为 Executive Sapphire 关键值；完整组件（Badge / Button / Card / Input Field / Tabs 等）与 token 见 `docs/ux-design/stitch_ai/task_factory_design_system.md`。

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #003D99;
  color: white;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  background: #00288E;
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #00288E;
  border: 2px solid #00288E;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #FFFFFF;
  border: 1px solid #CBD5E1;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-sm);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-md);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #CBD5E1;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #00288E;
  outline: none;
  box-shadow: 0 0 0 3px #00288E20;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Micro-interactions

**Keywords:** Small animations, gesture-based, tactile feedback, subtle animations, contextual interactions, responsive

**Best For:** Mobile apps, touchscreen UIs, productivity tools, user-friendly, consumer apps, interactive components

**Key Effects:** Small hover (50-100ms), loading spinners, success/error state anim, gesture-triggered (swipe/pinch), haptic

### Page Pattern

**Pattern Name:** Real-Time / Operations Landing

- **Conversion Strategy:** For ops/security/iot products. Demo or sandbox link. Trust signals.
- **CTA Placement:** Primary CTA in nav + After metrics
- **Section Order:** 1. Hero (product + live preview or status), 2. Key metrics/indicators, 3. How it works, 4. CTA (Start trial / Contact)

---

## Anti-Patterns (Do NOT Use)

- ❌ Complex onboarding
- ❌ Slow performance
- ❌ Teal `#0D9488` / orange `#EA580C` early-exploration palette (superseded by Executive Sapphire)

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Lucide)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
