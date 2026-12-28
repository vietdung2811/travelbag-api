# Adopt existing @theme color tokens and baseline layout/typography rules in Trip Detail shell

Written against: 7b87203

## Evidence chain

- Surface: `/trips/:tripId` (`ToastProvider` → `AppShell` → `TripDetailPage`)
- Problem: Even though `web/src/index.css:3-18` declares 13 semantic Tailwind v4 `@theme` color tokens (`--color-paper`, `--color-surface`, `--color-subtle`, `--color-ink`, `--color-ink-secondary`, `--color-ink-muted`, `--color-accent`, `--color-accent-hover`, `--color-accent-soft`, `--color-danger`, `--color-danger-soft`, `--color-success`, `--color-success-soft`), `AppShell`, `ToastProvider`, and `TripDetailPage` bypass them with hardcoded hex arbitrary classes (`bg-[#F7F6F2]`, `text-[#1A1917]`, `bg-[#C2410C]`, etc.). Additionally, `AppShell` uses `min-h-screen` instead of `min-h-dvh`, `ToastProvider` uses arbitrary `z-[60]` without `safe-area-inset` offsets, and headings in `AppShell` and `TripDetailPage` use `tracking-tight` without `text-balance`.
- Design evidence: `web/src/index.css:3-18` (authoritative local `@theme` token definitions) and `baseline-ui` rules (use existing theme tokens before arbitrary hexes; fixed `z-index` scale with no arbitrary `z-[*]`; `min-h-dvh` instead of `min-h-screen`; `safe-area-inset` on fixed elements; `text-balance` on headings without `tracking-*`).
- Owner: `web/src/index.css` (token definitions), `web/src/components/app-shell.tsx`, `web/src/components/toast-provider.tsx`, `web/src/features/trips/trip-detail-page.tsx`
- Scope and affected surfaces: `web/src/components/app-shell.tsx`, `web/src/components/toast-provider.tsx`, `web/src/features/trips/trip-detail-page.tsx`
- Uncertainty: None. Every hardcoded hex in the targeted files maps 1:1 to an existing `--color-*` token in `web/src/index.css` (preserving identical rendered colors).

## Design decision

Migrate `AppShell`, `ToastProvider`, and `TripDetailPage` to consume the existing `@theme` color utilities (`bg-paper`, `bg-surface`, `bg-subtle`, `text-ink`, `text-ink-secondary`, `text-ink-muted`, `bg-accent`, `hover:bg-accent-hover`, `bg-accent-soft`, `text-danger`, `bg-danger-soft`, `text-success`, `bg-success-soft`), replace `min-h-screen` with `min-h-dvh`, replace `z-[60]` with Tailwind's fixed scale `z-50` plus `safe-area-inset` offsets on `ToastProvider`, and replace `tracking-tight` with `text-balance` on headings.

## Reuse

- `@theme` color tokens in `web/src/index.css:3-18`:
  - `bg-paper` (`#F7F6F2`), `bg-surface` (`#FFFFFF`), `bg-subtle` (`#EFEDE6`)
  - `text-ink` (`#1A1917`), `text-ink-secondary` (`#57534E`), `text-ink-muted` (`#78716C`)
  - `bg-accent` / `text-accent` / `border-accent` (`#C2410C`), `hover:bg-accent-hover` / `text-accent-hover` (`#9A3412`), `bg-accent-soft` (`#FFF7ED`)
  - `text-danger` / `border-danger` (`#B91C1C`), `bg-danger-soft` (`#FEF2F2`)
  - `text-success` / `border-success` (`#15803D`), `bg-success-soft` (`#F0FDF4`)
- Exemplar: `web/src/index.css` `@layer base` consuming `var(--color-paper)` and `var(--color-ink)`.

## Changes

1. `web/src/components/app-shell.tsx`
   - Change: Replace `min-h-screen bg-[#F7F6F2] text-[#1A1917]` with `min-h-dvh bg-paper text-ink`; replace remaining hex classes with `@theme` utilities (`bg-paper/95`, `bg-accent`, `text-ink`, `text-ink-secondary`, `bg-surface`, `hover:bg-subtle`); remove `tracking-tight` from the brand wordmark; use `size-7` / `size-4` / `size-3.5` for square icons/badges.
   - Preserve: Exact visual palette, sticky header height (`h-14`), navigation links, `NotificationBell`, and logout flow.
   - Verify: Rendered colors and spacing match existing visual identity while consuming `@theme` tokens.

2. `web/src/components/toast-provider.tsx`
   - Change: Replace `z-[60]` with `z-50` and apply safe-area offsets (`top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))]` or inline `style={{ top: 'max(1rem, env(safe-area-inset-top))', right: 'max(1rem, env(safe-area-inset-right))' }}`); migrate `VARIANT_STYLES` hexes to `border-danger/25 bg-danger-soft text-danger`, `border-success/25 bg-success-soft text-success`, `bg-surface text-ink`, `text-accent`.
   - Preserve: Toast stacking limit (4), auto-dismiss timers, ARIA live attributes, and `data-testid="toast-item"`.
   - Verify: `auth-password-toast.test.tsx` and `notification-bell.test.tsx` continue passing with zero arbitrary `z-[60]`.

3. `web/src/features/trips/trip-detail-page.tsx`
   - Change: Replace `tracking-tight` on the trip `<h1>` with `text-balance`; migrate hardcoded `#F7F6F2`, `#EFEDE6`, `#1A1917`, `#57534E`, `#78716C`, `#C2410C`, `#9A3412`, `#FFF7ED`, `#B91C1C`, `#FEF2F2`, `#15803D`, `#F0FDF4` classes to their exact `@theme` utility tokens (`bg-paper`, `bg-subtle`, `text-ink`, `text-ink-secondary`, `text-ink-muted`, `bg-accent`, `text-accent-hover`, `bg-accent-soft`, `text-danger`, `bg-danger-soft`, `text-success`, `bg-success-soft`).
   - Preserve: All interactive tabs, drag-and-drop itinerary, finalize/history/proposals panels, and map layout.
   - Verify: Identical palette rendered via Tailwind v4 `@theme` tokens; `trip-detail-page.test.tsx` passes.

## Scope

- Inherit: All routes wrapped by `AppShell` and `ToastProvider`, plus `/trips/:tripId` chrome.
- Verify: `trip-detail-page.test.tsx`, `auth-password-toast.test.tsx`, `notification-bell.test.tsx`.
- Exclude: Auth pages and sibling tab internals (can follow the same `@theme` token migration incrementally in follow-up plans without widening this change).

## Validation

- Product: Visual palette and layout remain consistent with zero color drift, while mobile safe-area notches and dynamic viewport height (`dvh`) are respected.
- Interface: `/trips/:tripId` across desktop (`1280px`) and mobile (`375px`) viewports, plus active toast stack.
- System: Zero arbitrary `z-[60]` or `min-h-screen` in shell/toast; `@theme` tokens actively consumed instead of dead CSS variables.
- Repository: `cd web && npm run typecheck && npm run lint && npm run format:check && npm run build && npm test` → 0 errors, all tests pass.

## Stop conditions

- Stop if Tailwind v4 fails to generate utilities for any `--color-*` token defined in `web/src/index.css`.

## Design documentation

- After acceptance and validation: None (no `DESIGN.md` exists in the repository).
