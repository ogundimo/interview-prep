# Scripts: the `prep` CLI

[Home](../README.md) · [Templates](../templates/README.md) · [Data](../data/README.md)

Pure Python 3.12+ with one dependency (PyYAML). Works in PowerShell, cmd and Git Bash.

## Setup (once)

```powershell
cd C:\Users\Ogund\Projects\interview-prep
python -m pip install -e .     # puts `prep` on your PATH
prep --help
```

Without installing, use the wrappers from the repo root: `.\prep <command>` (cmd/PowerShell, runs `prep.cmd`) or `./prep <command>` (Git Bash).

## Commands

| Command | What it does |
|---|---|
| `prep new lc 146 ["LRU Cache"] [--lang java]` | Note + solution file from the template; title, difficulty, pattern folder and tags come from NeetCode 150 or the LeetCode API |
| `prep new sd url-shortener` · `ood` · `concept` · `note <area>` · `oa <platform>` · `star` · `mock` | Same, for the other entry types |
| `prep start lc 146` | Start the timer (`prep start sd url-shortener` for a phased design mock) |
| `prep pause` · `prep resume` · `prep status` · `prep cancel` | Timer control |
| `prep phase` | System design: close the current phase and print its time vs target |
| `prep stop [-o solved -g good -y]` | Stop, ask for outcome and grade (suggested from time vs target), append to `data/attempts.csv`, reschedule, rebuild |
| `prep log lc 146 23 -o hints [--date 2026-11-14]` | Add a time by hand |
| `prep due [--days 7]` | Today's and overdue reviews, with the command to start each one |
| `prep find <tag or name or number> [--text]` | Search across all sections |
| `prep next` · `prep plan` | Today's tasks · the 7-day plan |
| `prep build` | Regenerate frontmatter, indexes, charts, dashboard, plan |
| `prep import [--sync] [--remote]` | Pull solutions from the LeetHub repo and link them to timed attempts |
| `prep import --timer lc-timer-2026-11-27.json [--dry-run] [-y]` | Add attempts timed by the [Firefox add-on](#firefox-add-on-automatic-leetcode-timing) |
| `prep master lc 1 [--undo]` | Stop reviewing something you know cold |
| `prep interview add 2027-01-20 "Company" [--type mock]` | Schedule an interview or mock (drives *Next mock* and the taper) |
| `prep check` | Verify every relative link and anchor in the repo |
| `prep samples remove` | Delete the sample entries once you have your own |

## Firefox add-on: automatic LeetCode timing

[lc-timer-addon/](lc-timer-addon/) times problems you solve in LeetCode's own editor, so you don't need `prep start` / `prep stop`.

- Starts on your first keypress in the editor (per problem); a reload resumes the same attempt.
- Pauses while the tab is hidden and resumes when you come back.
- Shows the time in a small box at the bottom-right of the page (orange once past the target; × hides it until reload) and as minutes on the toolbar icon (green running, grey paused). The popup only opens when you click the icon.
- When a submission is **Accepted** the timer stops and a small box asks: **Save**, **Keep timing** or **Discard** (Enter = Save, Esc = Keep timing). After Discard, your next keypress starts a fresh timer. After Save, typing doesn't restart it (so tidying up or resubmitting can't log a fake review): click **New attempt** in the timer box, or reset the code with LeetCode's *Reset to default code*. Keys pressed with Ctrl/Alt held (copy, undo...) never start the timer. Not solved? Use the toolbar popup: *Log: attempted* or *Log: gave up* (both import as `failed`), or *Discard*.
- Some features depend on LeetCode's page structure; see [MAINTENANCE.md](lc-timer-addon/MAINTENANCE.md) if one stops working after a LeetCode redesign.
- Permissions: `storage` and leetcode.com only. It reads LeetCode's own submission-check responses in the page; it never reads cookies and makes no network requests.

**Install (temporary, until Firefox restarts):** `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on...* → pick `scripts/lc-timer-addon/manifest.json`. Needs Firefox 128+.

**Install (permanent):** Firefox only keeps signed add-ons. Sign it as unlisted (private, not on the store) with your own key from [addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/). Store the key once, encrypted for your Windows account (outside the repo):

```powershell
New-Item -ItemType Directory -Force $HOME\.secrets | Out-Null
Get-Credential -Message "User = JWT issuer, Password = JWT secret" | Export-Clixml $HOME\.secrets\amo-credential.xml
```

**Updates (automatic):** installed copies check [updates.json](lc-timer-addon/updates.json) on `main` about once a day (or at once: `about:addons` → gear → *Check for Updates*). To ship an update, bump `version` in `manifest.json`, then:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\lc-timer-addon\sign.ps1 -Release
```

That signs the add-on, uploads the `.xpi` as GitHub release `lc-timer-v<version>`, and adds it to `updates.json`. Commit `manifest.json` + `updates.json` and push to `main`; Firefox does the rest. Without `-Release` it only signs, and you open the `.xpi` from `scripts\lc-timer-addon\web-ext-artifacts\` (gitignored) by hand.

**Import:** popup → *Download JSON* (exports new records and marks them exported), then:

```powershell
prep import --timer $HOME\Downloads\lc-timer-2026-11-27.json --dry-run   # preview
prep import --timer $HOME\Downloads\lc-timer-2026-11-27.json             # asks for grades like `prep stop`; -y accepts the suggestions
```

Rows get `source=addon` and count as timed. A problem with no entry yet is created the same way as `prep new lc <n>`. The add-on start time is kept in the note, so importing the same file twice adds nothing. After importing, *Clear exported* in the popup.

## Layout

| File | Role |
|---|---|
| [prep.py](prep.py) | Entry point |
| [prepkit/core.py](prepkit/core.py) | Paths, config, frontmatter I/O, item registry, attempt log |
| [prepkit/srs.py](prepkit/srs.py) | Interval ladder, grades, mastery, legacy spreading |
| [prepkit/metrics.py](prepkit/metrics.py) | Speed stats, weekly trend, weakness score |
| [prepkit/plan.py](prepkit/plan.py) | 7-day plan, new/review mix, interleaving |
| [prepkit/charts.py](prepkit/charts.py) | SVG charts (light and dark mode) |
| [prepkit/build.py](prepkit/build.py) | Dashboard, indexes, entry refresh |
| [prepkit/timer.py](prepkit/timer.py) | Timer and attempt logging |
| [prepkit/entries.py](prepkit/entries.py) | Templates, LeetCode lookup, reference resolution |
| [prepkit/importer.py](prepkit/importer.py) | LeetHub import and sync, add-on import |
| [prepkit/cli.py](prepkit/cli.py) | Argument parsing |

**CI sync of a private LeetHub repo:** create a fine-grained token with *Contents: read-only* on `LEETCODE-PROBLEMS` and save it as the repository secret `LEETHUB_TOKEN`. Without it, the Action skips the sync and `prep import --sync` works locally.

Set `PREP_TODAY=2026-12-01` to see the dashboard as it will look on another date.
