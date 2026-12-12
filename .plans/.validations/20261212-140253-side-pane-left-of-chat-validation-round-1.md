# Validation round 1: 20261212-140253-side-pane-left-of-chat

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: none (round 1 has no previous round)

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | noteDistrictBoxes() cuts the chat district to nothing when the pane sits left of the chat; the note can never go to the chat | Codex (blocking), Claude (should fix) | VALID — sticky-note.js: the last line of noteDistrictBoxes() sets r = min(d.r, pane.l) for every box; the chat starts right of pane.r, so r < l and the 40 px filter drops it | New step 4 (keep a box with d.l >= pane.r), comments fixed, new test case in step 6b, Affected files, Context, Hard rules, browser step 7, How to verify grep |
| F2 | Browser test dashboard uses the default HOME and no identity check before clicks | Codex (blocking) | VALID — apps/dashboard/AGENTS.md rule "A test dashboard proves it is its own before it writes" | Browser test: throwaway HOME, free port, /api/state root check before the first click |
| F3 | The drag unit test cut ends at the inner `}, { once: true });`, so the cut does not parse | Claude | VALID — selected-lines.js: the first `});` after the lsplit pointerdown start is the inner pointerup listener | Test now cuts to the first line that is exactly `  });`, lists all stand-ins (window, document, byId for lsplit and logpane) |
| F4 | #191 plan (chatmid) must also reset #logpane | Codex (non-blocking), Claude | PARTIALLY VALID — real dependency, but this plan may not edit another plan's file | Context names it; the lead chat reports it to the conductor |
| F5 | #peekdlg also covers the chat | Claude | VALID (doc only) — modal dialog, intended | One Context line |
| F6 | Edge: saved pane width larger than the room left of a wide chat; chat narrows again | Codex, Claude | VALID | Browser step 5 extended |
| F7 | Edge: chat opens or closes while the pane is open; one-frame jump at load | Claude | VALID | Browser step 6 added |

Only Codex: F2. Only Claude: F3, F5, F7.

## Validation response

Accepted: F1, F2, F3, F5, F6, F7. Partially accepted: F4 (reported, not edited in the other plan). Rejected: none.
