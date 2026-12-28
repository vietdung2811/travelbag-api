# Restore keyboard focus management in Trip Detail dialogs and label icon-only close buttons

Written against: 7b87203

## Evidence chain

- Surface: `/trips/:tripId` (`TripDetailPage` → `EditTripModal`, `PhotosTab` → `PhotoLightbox`, `TripDetailPage` → `SortableStopCard`)
- Problem: Modal dialogs (`EditTripModal` and `PhotoLightbox`) declare `role="dialog" aria-modal="true"` without trapping keyboard focus, setting initial focus, or restoring focus to the triggering element on close (`EditTripModal` also lacks `Escape` dismissal). In `SortableStopCard`, the inline editor's icon-only close button renders `<X />` without an `aria-label`.
- Design evidence: `fixing-accessibility` Priority 1–3 (icon-only controls require `aria-label`; `Escape` must close dialogs; modals must set initial focus, trap focus while open, and restore focus on close) and `baseline-ui` Components (`aria-label` on icon-only buttons).
- Owner: `web/src/lib/use-dialog-focus.ts` (new shared dialog focus hook), `web/src/features/trips/edit-trip-modal.tsx`, `web/src/features/trips/photos-tab.tsx`, `web/src/features/trips/sortable-stop-card.tsx`
- Scope and affected surfaces: `web/src/lib/use-dialog-focus.ts`, `web/src/features/trips/edit-trip-modal.tsx`, `web/src/features/trips/photos-tab.tsx`, `web/src/features/trips/sortable-stop-card.tsx`, `web/src/test/trip-detail-page.test.tsx`, `web/src/test/photos-tab.test.tsx`
- Uncertainty: None. All affected dialog mounts and close triggers were inspected directly in source.

## Design decision

Create a lightweight, zero-dependency `useDialogFocus(open, containerRef, options)` hook under `web/src/lib/use-dialog-focus.ts` that handles initial focus inside the dialog, `Tab`/`Shift+Tab` focus wrapping across focusable descendants, optional `Escape` dismissal, and focus restoration to `document.activeElement` captured when the dialog opens. Apply it to both `EditTripModal` and `PhotoLightbox`, and add an explicit Vietnamese `aria-label` plus `aria-hidden="true"` on the decorative `<X />` icon inside `SortableStopCard`.

## Reuse

- Existing dialog markup (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`/`aria-label`) in `web/src/features/trips/edit-trip-modal.tsx` and `web/src/features/trips/photos-tab.tsx`.
- Exemplar: `web/src/features/notifications/notification-bell.tsx` (`Escape` listener cleanup pattern).

A new primitive (`web/src/lib/use-dialog-focus.ts`) is required because the repository uses plain HTML/Tailwind dialogs without a headless dialog library (Radix/Base UI), and both `EditTripModal` and `PhotoLightbox` share the exact same modal focus lifecycle.

## Changes

1. `web/src/lib/use-dialog-focus.ts`
   - Change: Export `useDialogFocus({ open, containerRef, onClose, closeOnEscape = true })` that saves the previously focused element, focuses the first focusable descendant (or container with `tabIndex={-1}`), traps `Tab`/`Shift+Tab` within the dialog, calls `onClose` on `Escape` when `closeOnEscape` is true, and restores focus to the trigger when `open` transitions from `true` to `false` or on unmount.
   - Preserve: No new runtime dependencies; safe in jsdom/Vitest environments.
   - Verify: Pressing `Escape` closes `EditTripModal`; `Tab` cycles inside open dialogs; closing returns focus to the triggering control.

2. `web/src/features/trips/edit-trip-modal.tsx`
   - Change: Attach a ref and `tabIndex={-1}` to the modal panel, wire `useDialogFocus({ open, containerRef, onClose })`, and mark decorative icons `<X />`, `<AlertCircle />`, `<Trash2 />` with `aria-hidden="true"`.
   - Preserve: All form fields, owner-only restrictions, delete confirmation flow, and optimistic `expectedVersion` submit behavior.
   - Verify: Opening `EditTripModal` moves focus inside the modal, pressing `Escape` closes it, and focus returns to the `Chỉnh sửa` button.

3. `web/src/features/trips/photos-tab.tsx` (`PhotoLightbox`)
   - Change: Attach a ref and `tabIndex={-1}` to the lightbox panel and wire `useDialogFocus({ open: Boolean(memory), containerRef, onClose, closeOnEscape: !editing })` while keeping `ArrowLeft`/`ArrowRight` navigation when `!editing`.
   - Preserve: Image display, keyboard arrow navigation, inline description editing, reactions, and delete actions.
   - Verify: `Tab` stays trapped inside `PhotoLightbox`; pressing `Escape` (when not editing description) closes the lightbox and restores focus.

4. `web/src/features/trips/sortable-stop-card.tsx`
   - Change: Add `aria-label="Đóng chỉnh sửa điểm dừng"` to the icon-only close button at the inline edit header and `aria-hidden="true"` on the `<X />` icon.
   - Preserve: Inline editing form layout, time validation, and drag-and-drop handle behavior.
   - Verify: `getByRole('button', { name: 'Đóng chỉnh sửa điểm dừng' })` resolves the close button.

## Scope

- Inherit: `EditTripModal`, `PhotoLightbox`, `SortableStopCard` on `/trips/:tripId`.
- Verify: `TripDetailPage` modal tests, `PhotosTab` lightbox tests.
- Exclude: `CreateTripModal` on `/trips` (outside selected `/trips/:tripId` surface; can adopt `useDialogFocus` in a follow-up), migrating to Radix/Base UI.

## Validation

- Product: Users can navigate `EditTripModal`, `PhotoLightbox`, and `SortableStopCard` completely by keyboard without focus escaping behind modal backdrops.
- Interface: `/trips/:tripId` with `EditTripModal` open/closed, `PhotoLightbox` open/editing/closed, and `SortableStopCard` edit drawer open/closed across desktop and mobile viewports.
- System: Both modals share `useDialogFocus` instead of duplicating focus-trap code.
- Repository: `cd web && npm run typecheck && npm run lint && npm run format:check && npm test` → 0 errors, all tests pass.

## Stop conditions

- Stop if `useDialogFocus` interferes with `@dnd-kit` keyboard sensors or breaks `PhotoLightbox` inline description editing `Escape` handling.

## Design documentation

- After acceptance and validation: None (no `DESIGN.md` exists in the repository).
