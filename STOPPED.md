# Run stopped: session 27, US-052-AC12 (12 December 2026)

The tablet-displays run (`prompts/RUN-TABLETS.md`) stopped after session 27's one allowed recovery also failed its completion gate. Session 28 was not started. Nothing of session 27 is on `main`.

## Where things stand

| Session | PR | State |
|---|---|---|
| 26 Tablet server | [#34](https://github.com/mdalfianahmad/revamp-presenter/pull/34) | Merged. 21 criteria closed. One recovery round (review). `main` green. |
| 27 Tablet page | [#35](https://github.com/mdalfianahmad/revamp-presenter/pull/35) | Draft, titled "NOT DONE". Not merged. Gate 15/16 twice. |
| 28 Tablet settings | none | Not started. |

## The failed item

Gate item 4 ("every test asserts the criterion's actual requirement") fails for **US-052-AC12**, an automated criterion:

> The page shows no cursor, scrollbar, text selection, context menu or focus ring, and pinch and double-tap do not zoom. No touch, key or wheel input sends a request or changes the picture.

Everything else in AC12 is proven, including pinch. **"Double-tap does not zoom" cannot be proven by any test the sandbox or CI can run.** The test only checks the page's settings, so it cannot tell pass from fail.

## Evidence

- **Session 27, head b34ac17:** reported 15/16 with item 4 failed. Its pinch and double-tap coverage was a proxy only: `touch-action: none`, `user-scalable=no`, and `visualViewport.scale === 1` after taps. Its synthetic pinch never zoomed, even on a page that allows zoom.
- **Recovery on Opus, head 654f4dc:**
  - **Pinch, proven in Chromium.** `tests/browser/us-052-zoom.spec.ts:105` sends a real two-finger touch pinch to the real tablet page. A control at `:94` serves the same page with its zoom blocking removed, and the same gesture zooms it to 5. With the control route switched on, the real-page test goes red.
  - **Pinch in WebKit is skipped.** Playwright can send only one-finger taps in WebKit, so no pinch can be sent there.
  - **Double tap is not proven.** Nothing tried made even the zoomable control page zoom on a double tap:
    - Chromium headless shell, full headless, and headed under Xvfb;
    - two taps, raw touch events, and `synthesizeTapGesture` with `tapCount: 2`;
    - the `DoubleTapToZoomInTabletMode` flag;
    - WebKit taps.

    Double-tap zoom appears to be off in desktop Linux Chromium.
- **CI:** the run on 654f4dc, 49041442675, is green: Vitest 1085, Playwright 450 passed with 2 skipped, cargo 174. The rest of the gate passes.
- `data/` and `assets/logos/` are untouched (`sha256sum -c data/SHA256SUMS` OK).

This is not a code defect. The page blocks zoom the standard way, and pinch is proven blocked. The criterion asks for an automated proof that the available browsers cannot give. Reclassifying the double-tap half or waiving it would mean dropping or contradicting a criterion. Neither a session nor the orchestrator may do that.

## The decision Alfian needs to make

Choose one:

1. **Recommended: amend US-052-AC12.** Move "double-tap does not zoom" into a `[manual]` step, for example a new check under US-052-AC15 on a real tablet. Everything else in AC12, including pinch, stays automated as tested.
   - **What you do:** reply "amend AC12 double-tap to manual".
   - **What happens next:** a short follow-up edits PRD.md with your date. The existing proxy assertions stay as extra checks. PR #35 is re-reviewed, then merged, and session 28 runs.
2. **Keep it automated** and add an Android emulator job to CI, so the double tap is tested in real Android Chrome. This is slower, costs more CI time, and is new infrastructure that no session has scoped.

## Nothing else is blocked

- PR #35 is otherwise complete. Its decisions are recorded in NOTES.md under the "S27" and "S27 fix" lines.
- Two defects outside session 27's scope were worked around and recorded in NOTES.md:
  - `src/presenting/validate.ts` rejects `/asset/<hash>` sources;
  - the policy's `font-src` lacks `data:`.
- Resume with `prompts/RUN-TABLETS.md`. Its resume rule starts at session 27 (PR #35 not merged).
