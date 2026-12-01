# ADC — design context

Canonical design system: [docs/DESIGN.md](docs/DESIGN.md). Use existing ADC orange (#c2410c for accessible interactive accents), ivory shell (#fbf7f2), white work surface, dark text, Poppins. Existing branding and logo are preserved. Avoid unnecessary cards, repeated borders, metrics in authoring workspaces and large empty regions. Use compact navigation, clear typography, recognizable commands, visible focus, meaningful status, and progressive disclosure.

## Pages (Operate)
A single white document surface, inline title and text editing, contextual add and block menus, structured block preview with local settings, PDF importer at its block. Use one dedicated investor preview rather than split view. Adapt to container width, keyboard and touch; preserve review, access and save semantics.

## Adaptive viewport density
Use full available private workspace width (up to 1600px), compact 34–44px navigation rows depending on pointer and width, 12px spacing, and restrained headings. On wide public welcome screens use a side-by-side logo and copy/CTA rather than a tall vertical stack; preserve all text. Private shells occupy 100dvh with independently scrollable navigation and main content. Never use CSS zoom, scaling, fixed content clipping or a global font-size reduction to fit screens. Retain natural scroll for long articles, editor, forms, keyboard and accessibility. Regression targets include 1365×632, 1024×600 and 390×844; test with real content or synthetic fixtures before production.

Editorial coordination: keep optional reviewer selection next to submit, show assignment as a compact line, no new sidebar or modal; use the existing review queue with a personal task filter. Assignment does not change authorization. Respect narrow container, focus, long names and missing/revoked reviewer states.

Block editing: visible per-block delete action, contextual section deletion bounded by the next heading of equal/higher level, reversible last deletion within the mounted draft/language, no deletion of stored assets or published content. Preserve insertion between blocks, keyboard move controls and duplication; enforce the existing 300-block limit on insertion and duplication. Chart row deletion removes the corresponding values in all series.

Draft content history: up to 40 previous in-memory bilingual snapshots, redo cleared after a new edit, reset on loading a saved version/page. Native text editing shortcuts remain untouched; page-level buttons operate on blocks and their fields, not page metadata. Section move/duplicate preserves nested content and sibling hierarchy. No persistent local storage, new dependencies or permission changes.

Batch editing: explicit selection mode with stable block IDs, select all, clear, move, duplicate, delete and copy in document order; deletion participates in the existing content undo stack. Internal clipboard is memory-only, scoped to mounted room/editor capability, cleared on room or capability change, never uses OS clipboard or storage. Paste before/after any block or at end, with fresh IDs and existing count/size bounds. Source language displayed; content is not translated. Copy does not copy document permissions or change the live revision.

New page selection must only resolve to a saved section after an explicitly confirmed creation, not from stale form metadata on navigation. Regression: create, save, copy, open a blank destination, paste in place.

Version history: on-demand inline panel, bounded list and selected text comparison against latest saved version, FR/EN switch, no full-room preload, no direct rollback publication. Restoring creates a fresh draft with provenance; dirty/frozen states block restore.

Autosave: compact optional checkbox and live status near the existing Save command. Keep manual Save; server confirmation and refreshed revision must be distinguished from unsaved local input. Avoid repeating success toasts for automatic writes. Do not store confidential content in browser persistence.

Editorial conflict comparison: use the version comparison layout, explicit accessible field radio choices, current server version visible, whole-language block selection, manual save only. No automatic overwrite.

Long documents: optional compact heading outline with keyboard-focus navigation; direct single-block positioning by stable ID, separate from sibling-only section moves. All moves remain in the draft undo history. Removing a PDF block closes its inline importer without deleting the stored document. No changes to published content or access controls.

Editorial notices: compact bell and unread count in the editorial workspace, expandable personal list with explicit confirmed read and page navigation; no global overlay, no investor exposure or automatic mail. Preserve dirty draft on navigation and show errors instead of false empty states.

Scheduled publication uses the existing compact approval toolbar with explicitly labelled UTC date/time, pending status and cancel action. The current public version stays visible until actual publication; a blocked schedule is visible to editors without claiming success.

Inline import stop action remains keyboard-accessible outside the disabled editing controls during batch work. Distinguish an uploaded-but-unattached PDF from failed upload; retain confirmed IDs for attachment-only retry without a false completion.

Investor library: a compact bilingual load-more button under the existing document list, visible for empty intermediate pages; loaded counts are not totals. Inline failure/retry and explicit refresh reset. Embedded PDF metadata is resolved independently for the opened section; unavailable references are not displayed. Preserve existing document actions, typography and mobile layout.

Administrative PDF library: compact labelled title/category/status controls, explicit submit/reset, cursor navigation with current lot and displayed count. Empty intermediate lots explain continuation; loading/error states do not pretend a zero result. Legacy selectors expose a visible 100-row limitation until individually migrated.

Page document selector: retain the quick recent-document select and add a collapsible inline library search, with labeled filters, explicit loading/error/empty-lot states, previous/next and accessible document selection. Keep the editor and upload actions in place; do not navigate away or auto-save merely from opening search.

Batch import progress: one compact native progress element labeled confirmed storage bytes; show measured completion and separate in-flight status. Preserve failure rows and retry keys, never equate a transmitted byte with a saved draft.

Large PDF upload: show per-file confirmed fragment percentage in the existing row status, then assembly/verification and draft registration. Retain the separate batch-level confirmed-draft progress; distinguish integrity restart from network resume. No new modal or storage URL.
