/**
 * The one shared class that blends a programme logo into the plate behind it (Alfian's request,
 * 4 December 2026: no white box behind `btb.png` and `revamp.png` on a cream plate). Styled in
 * `logo-blend.css` (multiply, token `--logo-blend-mode` in `src/styles/tokens.css`), loaded by
 * `logos.ts`. Kept apart from `logos.ts` so tests can read it without importing image files.
 */
export const LOGO_BLEND_CLASS = "logo-blend";
