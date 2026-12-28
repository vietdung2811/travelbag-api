# Replace layout-triggering width progress transitions with compositor scaleX and add reduced-motion support

Written against: 7b87203

## Evidence chain

- Surface: `/trips/:tripId` (`ChecklistTab`, `PhotosTab`, and global styles in `web/src/index.css`)
- Problem: Upload progress bars in `PhotosTab` (`web/src/features/trips/photos-tab.tsx:1286-1291`) and checklist completion progress bar in `ChecklistTab` (`web/src/features/trips/checklist-tab.tsx:307-310`) animate the layout-triggering `width` property (`transition-[width]`) — in `PhotosTab`, on every XHR `onprogress` tick across up to 3 concurrent uploads. In addition, `web/src/index.css` defines CSS transitions on `.tb-map-pin` without a `@media (prefers-reduced-motion: reduce)` rule.
- Design evidence: `fixing-motion-performance` Priority 1–2 (do not animate layout continuously; default to `transform` and `opacity`; animate `transform` instead of `width`) and `baseline-ui` Animation (never animate layout properties like `width`; respect `prefers-reduced-motion`).
- Owner: `web/src/features/trips/photos-tab.tsx`, `web/src/features/trips/checklist-tab.tsx`, `web/src/index.css`
- Scope and affected surfaces: `web/src/features/trips/photos-tab.tsx`, `web/src/features/trips/checklist-tab.tsx`, `web/src/index.css`
- Uncertainty: None. Both progress bars have fixed outer track widths (`w-full`, `w-24`) with `overflow-hidden rounded-full`, so `transform: scaleX(...)` with `origin-left` produces the exact same visual bar fill purely on the compositor thread.

## Design decision

Replace `transition-[width]` + inline `width` updates on both progress bars with compositor-only `w-full origin-left transition-transform duration-150 ease-out` + `style={{ transform: \`scaleX(${ratio})\` }}` (clamped to `[0, 1]`), and add a `@media (prefers-reduced-motion: reduce)` rule in `web/src/index.css` that disables non-essential transitions and animations.

## Reuse

- Existing progress track wrappers (`overflow-hidden rounded-full`) in `web/src/features/trips/checklist-tab.tsx` and `web/src/features/trips/photos-tab.tsx`.
- Existing theme stylesheet `web/src/index.css`.
- Exemplar: `fixing-motion-performance` compositor `transform` pattern.

## Changes

1. `web/src/features/trips/photos-tab.tsx`
   - Change: Replace `transition-[width] duration-150` + `style={{ width: ... }}` on the upload queue progress fill with `w-full origin-left transition-transform duration-150 ease-out` + `style={{ transform: \`scaleX(${Math.min(1, Math.max(0, (item.stage === 'processing' ? 100 : item.progress) / 100))})\` }}`.
   - Preserve: Progress percentage text (`Tải lên N%`), color, track height (`h-1.5`), and rounded track clipping.
   - Verify: Progress fill uses `transform: scaleX(...)` with no `transition-[width]`.

2. `web/src/features/trips/checklist-tab.tsx`
   - Change: Replace `transition-[width] duration-200` + `style={{ width: \`${progressPercent}%\` }}` on the checklist completion bar with `w-full origin-left transition-transform duration-200 ease-out` + `style={{ transform: \`scaleX(${progressPercent / 100})\` }}`.
   - Preserve: Summary counts, percentage label, track dimensions (`h-2 w-24`), and green fill color.
   - Verify: Completion bar fills proportionally via `scaleX` with zero layout reflow.

3. `web/src/index.css`
   - Change: Add `@media (prefers-reduced-motion: reduce)` targeting `.tb-map-pin` and general reduced-motion transitions/animations so users who request reduced motion do not experience unnecessary movement.
   - Preserve: `.tb-map-pin` visual size, colors, shadow, and active highlight state.
   - Verify: Under `prefers-reduced-motion: reduce`, transition durations collapse to `0.01ms` / `none`.

## Scope

- Inherit: `PhotosTab` upload queue items, `ChecklistTab` summary progress bar, and `ItineraryMap` pins via `web/src/index.css`.
- Verify: `web/src/test/photos-tab.test.tsx`, `web/src/test/checklist-tab.test.tsx`.
- Exclude: Leaflet internal pan/zoom library internals; adding `motion/react` (no JS animation library is required).

## Validation

- Product: Upload progress and checklist progress visually fill smoothly from 0% to 100% without layout thrashing.
- Interface: Progress bars at 0%, 50%, 100% across `PhotosTab` and `ChecklistTab`; reduced-motion media query enabled.
- System: Zero `transition-[width]` or `transition-[height]` usages remain on the Trip Detail workspace.
- Repository: `cd web && npm run typecheck && npm run lint && npm run format:check && npm test` → 0 errors, all tests pass.

## Stop conditions

- Stop if any progress bar depends on child text inside the scaled element (none do — both fills are empty `<div>` elements).

## Design documentation

- After acceptance and validation: None (no `DESIGN.md` exists in the repository).
