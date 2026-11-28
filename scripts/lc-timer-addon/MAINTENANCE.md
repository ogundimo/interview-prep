# LC Timer: maintenance notes

[Scripts](../README.md#firefox-add-on-automatic-leetcode-timing)

The add-on depends on LeetCode's page structure in a few places. A LeetCode redesign can break any of them without warning. If something stops working, check this list first (Firefox console: Ctrl+Shift+J on the problem page).

| Feature | Depends on | File | If it breaks |
|---|---|---|---|
| Accepted detection (main) | Responses from `/submissions/detail/<numeric id>/check/` with `state: "SUCCESS"` and `status_msg: "Accepted"` | `page-hook.js` | No Save box after Accepted. The DOM fallback below may still catch it |
| Accepted detection (fallback) | Submit button `[data-e2e-locator="console-submit-button"]` and result `[data-e2e-locator="submission-result"]` with the text "Accepted" | `content.js` | Same as above |
| Start on first keypress | The editor being Monaco (`.monaco-editor`) or CodeMirror (`.cm-editor`) | `content.js` `isEditorKey` | Timer never starts |
| Problem number and title | A link `a[href^="/problems/<slug>"]` with the text `"<number>. <title>"`, or the tab title | `content.js` `scrapeMeta` | Records have no `questionId`. The importer then falls back to NeetCode 150, the cache, or the LeetCode API by slug |
| Difficulty (target in the timer box) | An element with the class `text-difficulty-easy`/`-medium`/`-hard` | `content.js` `scrapeMeta` | No target shown. The import is unaffected (prep has its own difficulty) |
| Language | `localStorage["global_lang"]`, or `lang` in the check response | `content.js`, `page-hook.js` | Import uses the entry's default language |
| **New attempt after a code reset** | LeetCode's "Reset to default code" asking for confirmation in a dialog whose text contains **"default code"**, with a button labelled exactly **"Confirm"** | `content.js` `isResetConfirm` | Resetting the code after a Save no longer starts a fresh timer. Use the **New attempt** button in the timer box instead. To fix: inspect the reset dialog and update the text checks |

The code reset is matched on visible text on purpose: LeetCode's class names are generated and change on every deploy, while the wording rarely does. If LeetCode rewords the dialog or the button, this check stops matching. It fails safe: nothing is logged by mistake, you just lose the shortcut.

## Releasing an update

Bump `version` in `manifest.json`, then run `sign.ps1` (see [Scripts](../README.md#firefox-add-on-automatic-leetcode-timing)). Firefox picks the update up from `updates.json` on `main` within a day, or at once via `about:addons` → gear → *Check for Updates*.
