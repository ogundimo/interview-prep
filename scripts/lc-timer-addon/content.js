// Isolated-world content script on leetcode.com. Starts timing on the first
// keypress in the code editor, pauses while the tab is hidden, and asks to save
// when a submission comes back Accepted. Never reads cookies, makes no requests.
/* global LCT */
"use strict";

const PROBLEM_RE = /^\/problems\/([^/]+)/;
const BEAT_MS = 5000;

let slug = null;          // problem shown in this tab
let attempt = null;       // in-memory copy of storage "active:<slug>"
let savedThisPage = new Map(); // slug -> minutes saved since load: typing won't restart until "New attempt" or a code reset
let submitPendingUntil = 0;
let lastHandled = 0;
let lastBeatSave = 0;
let deciding = false;      // Accepted dialog open: timer stays stopped

const currentSlug = () => (PROBLEM_RE.exec(location.pathname) || [])[1] || null;

// ------------------------------------------------------------ page metadata

function scrapeMeta(s) {
  const meta = {};
  for (const a of document.querySelectorAll(`a[href^="/problems/${s}"]`)) {
    const m = /^\s*(\d+)\.\s+(.+?)\s*$/.exec(a.textContent || "");
    if (m) { meta.questionId = m[1]; meta.title = m[2]; break; }
  }
  if (!meta.title) {
    const t = document.title.replace(/\s*-\s*LeetCode.*$/i, "").trim();
    const m = /^(\d+)\.\s+(.+)$/.exec(t);
    if (m) { meta.questionId = m[1]; meta.title = m[2]; } else if (t) meta.title = t;
  }
  const diffEl = document.querySelector('[class*="text-difficulty-"]');
  const dm = diffEl && /text-difficulty-(easy|medium|hard)/i.exec(diffEl.className);
  if (dm) meta.difficulty = dm[1][0].toUpperCase() + dm[1].slice(1).toLowerCase();
  try {
    const lang = JSON.parse(localStorage.getItem("global_lang") || "null");
    if (typeof lang === "string") meta.lang = lang;
  } catch (_) { /* not set */ }
  return meta;
}

function fillMeta(a) {
  const meta = scrapeMeta(a.slug);
  for (const k of ["questionId", "title", "difficulty", "lang"]) {
    if (meta[k] && (!a[k] || k === "lang")) a[k] = meta[k];
  }
}

// ------------------------------------------------------------ timer state

async function persist() {
  if (!attempt) return;
  attempt.lastBeat = Date.now();
  lastBeatSave = attempt.lastBeat;
  await LCT.saveActive(attempt);
}

async function pause() {
  if (!attempt || !attempt.runningSince) return;
  LCT.closeSegment(attempt, Date.now());
  await persist();
}

async function resume() {
  if (!attempt || attempt.runningSince || document.hidden || deciding) return;
  attempt.runningSince = Date.now();
  await persist();
}

async function startAttempt() {
  const now = Date.now();
  attempt = { slug, start: new Date(now).toISOString(), segments: [], runningSince: now, lastBeat: now };
  fillMeta(attempt);
  await persist();
}

// Load (or recover after reload) the attempt for the problem now on screen.
async function onRoute() {
  const s = currentSlug();
  if (s === slug) return;
  await pause();
  slug = s;
  attempt = slug ? await LCT.getActive(slug) : null;
  if (!attempt) return;
  if (attempt.runningSince) LCT.closeSegment(attempt); // the page went away while running: stop at last beat
  await resume();
  if (document.hidden) await persist();
}

function isEditorKey(e) {
  if (["Shift", "Control", "Alt", "Meta", "CapsLock", "Tab", "Escape"].includes(e.key)) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false; // copy, select-all, undo... aren't solving
  const t = e.target;
  return !!(t && t.closest && t.closest(".monaco-editor, .cm-editor"));
}

document.addEventListener("keydown", (e) => {
  if (!slug || attempt || savedThisPage.has(slug) || !isEditorKey(e)) return;
  attempt = {}; // claim synchronously so fast typing doesn't start twice
  startAttempt().then(render);
}, true);

// Fresh attempt after a Save: the "New attempt" button or LeetCode's code reset.
function newAttempt() {
  if (!slug || attempt) return;
  savedThisPage.delete(slug);
  attempt = {};
  startAttempt().then(render);
}

document.addEventListener("visibilitychange", () => {
  (document.hidden ? pause() : resume()).then(render);
});

setInterval(async () => {
  await onRoute();
  if (attempt && attempt.runningSince) {
    const now = Date.now();
    if (now - attempt.lastBeat > LCT.BEAT_GRACE_MS) {
      // machine slept or the tab was frozen: drop the gap
      LCT.closeSegment(attempt);
      attempt.runningSince = now;
    }
    if (now - lastBeatSave >= BEAT_MS) await persist();
    else attempt.lastBeat = now;
  }
  render();
}, 1000);

// ------------------------------------------------------------ in-page timer + toolbar badge

let overlay = null;
let overlayHidden = false;
let lastBadge = null;

function buildOverlay() {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483647;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    .box { font: 600 13px ui-monospace, Consolas, monospace; display: flex; align-items: center; gap: 6px;
           padding: 4px 8px; border-radius: 6px; background: #1e1e1ecc; color: #eee;
           box-shadow: 0 1px 4px #0006; user-select: none; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #888; }
    .running .dot { background: #2cbb5d; }
    .over .t { color: #ffa116; }
    .tgt { color: #aaa; font-weight: 400; }
    .saved .dot { background: #2cbb5d; border-radius: 2px; }
    button { all: unset; cursor: pointer; color: #aaa; padding: 0 2px; }
    button:hover { color: #fff; }
    .new { font: 600 12px system-ui, sans-serif; color: #2cbb5d; display: none; }
    .saved .new { display: inline; }
  </style><div class="box" title="LC Timer (pauses while this tab is hidden)">
    <span class="dot"></span><span class="t"></span><span class="tgt"></span>
    <button class="new" title="Time this problem again from 00:00">New attempt</button>
    <button class="hide" aria-label="Hide timer" title="Hide until reload">×</button></div>`;
  const box = root.querySelector(".box");
  root.querySelector(".hide").addEventListener("click", () => { overlayHidden = true; render(); });
  root.querySelector(".new").addEventListener("click", newAttempt);
  document.documentElement.append(host);
  return { host, box, t: root.querySelector(".t"), tgt: root.querySelector(".tgt") };
}

function render() {
  const live = attempt && attempt.slug && attempt.slug === slug ? attempt : null;
  const ms = live ? LCT.elapsedMs(live) : 0;
  const running = !!(live && live.runningSince);
  const target = live ? LCT.TARGETS[live.difficulty] : null;

  const badge = live ? `${Math.floor(ms / 60000)}${running ? "" : "‖"}` : "";
  if (badge !== lastBadge) {
    lastBadge = badge;
    browser.runtime.sendMessage({ type: "badge", text: badge, running }).catch(() => {});
  }

  const saved = !live && slug && savedThisPage.has(slug);
  if ((!live && !saved) || overlayHidden) {
    if (overlay) overlay.host.style.display = "none";
    return;
  }
  if (!overlay || !overlay.host.isConnected) overlay = buildOverlay();
  overlay.host.style.display = "";
  if (saved) {
    overlay.t.textContent = `Saved ${savedThisPage.get(slug)}m`;
    overlay.tgt.textContent = "";
    overlay.box.className = "box saved";
    return;
  }
  overlay.t.textContent = LCT.clock(ms);
  overlay.tgt.textContent = target ? `/ ${target}m` : "";
  overlay.box.className = "box" + (running ? " running" : "") + (target && ms > target * 60000 ? " over" : "");
}

// Popup logged or discarded this attempt.
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !slug) return;
  const ch = changes[LCT.activeKey(slug)];
  if (ch && !ch.newValue) { attempt = null; render(); }
});

// ------------------------------------------------------------ accepted detection

// In-page Save / Keep timing / Discard dialog. Resolves to "save" | "keep" | "discard".
function askAccepted(name, mins, target) {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;right:12px;bottom:52px;z-index:2147483647;";
    const root = host.attachShadow({ mode: "closed" });
    const over = target && Number(mins) > target;
    root.innerHTML = `<style>
      .box { font: 13px system-ui, sans-serif; width: 260px; padding: 12px; border-radius: 8px;
             background: #262626; color: #eee; box-shadow: 0 4px 16px #0008; }
      .h { font-weight: 600; color: #2cbb5d; margin-bottom: 6px; }
      .n { margin-bottom: 2px; }
      .m { font: 600 18px ui-monospace, Consolas, monospace; margin-bottom: 10px; }
      .m.over { color: #ffa116; }
      .m b { font-weight: 600; }
      .m span { font: 400 12px system-ui, sans-serif; color: #aaa; }
      .row { display: flex; gap: 6px; }
      button { font: inherit; flex: 1; padding: 5px 0; border: 0; border-radius: 5px; cursor: pointer;
               background: #3a3a3a; color: #eee; }
      button.save { background: #2cbb5d; color: #fff; font-weight: 600; }
      button:hover { filter: brightness(1.15); }
      .k { color: #888; font-size: 11px; margin-top: 6px; }
    </style><div class="box" role="dialog" aria-label="LC Timer: Accepted">
      <div class="h">Accepted</div><div class="n"></div>
      <div class="m"><b></b> min <span></span></div>
      <div class="row"><button class="save">Save</button><button class="keep">Keep timing</button>
      <button class="discard">Discard</button></div>
      <div class="k">Enter = Save · Esc = Keep timing</div></div>`;
    // dynamic values via textContent only, never HTML
    root.querySelector(".n").textContent = name;
    root.querySelector(".m b").textContent = mins;
    root.querySelector(".m span").textContent = target ? `/ ${target} target` : "";
    if (over) root.querySelector(".m").classList.add("over");
    const done = (choice) => {
      document.removeEventListener("keydown", onKey, true);
      host.remove();
      resolve(choice);
    };
    const onKey = (e) => {
      if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); done("save"); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done("keep"); }
    };
    for (const c of ["save", "keep", "discard"]) root.querySelector("." + c).addEventListener("click", () => done(c));
    document.addEventListener("keydown", onKey, true);
    document.documentElement.append(host);
    root.querySelector(".save").focus();
  });
}

async function onAccepted(lang) {
  const now = Date.now();
  if (deciding || !attempt || !attempt.slug || now - lastHandled < 10000) return;
  lastHandled = now;
  submitPendingUntil = 0;
  deciding = true;
  const a = attempt;
  LCT.closeSegment(a, now);
  await persist();
  fillMeta(a);
  render();
  const mins = (LCT.elapsedMs(a) / 60000).toFixed(1);
  const name = a.questionId ? `${a.questionId}. ${a.title}` : a.title || a.slug;
  const choice = await askAccepted(name, mins, LCT.TARGETS[a.difficulty]);
  deciding = false;
  if (attempt !== a) { render(); return; } // discarded from the popup meanwhile
  if (choice === "save") {
    const rec = await LCT.finish(a, "solved", { lang, end: now });
    savedThisPage.set(a.slug, rec.minutes);
    attempt = null;
  } else if (choice === "discard") {
    await LCT.removeActive(a.slug);
    attempt = null;
  } else {
    await resume();
  }
  render();
}

// Preferred: the check API response, forwarded by page-hook.js.
window.addEventListener("message", (e) => {
  const d = e.data;
  if (e.source !== window || !d || d.source !== "lc-timer-hook") return;
  if (d.statusMsg === "Accepted") onAccepted(d.lang || null);
});

// Fallback: the "Accepted" banner, only shortly after clicking Submit
// (so viewing old submissions never triggers it).
// LeetCode's "Reset to default code" asks for confirmation in a dialog whose text
// mentions "default code". Text-based on purpose; see MAINTENANCE.md if it stops working.
function isResetConfirm(t) {
  const btn = t.closest("button");
  if (!btn || !/^\s*confirm\s*$/i.test(btn.textContent || "")) return false;
  for (let n = btn.parentElement, i = 0; n && i < 8; n = n.parentElement, i++) {
    if (/default code/i.test(n.textContent || "")) return true;
  }
  return false;
}

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('[data-e2e-locator="console-submit-button"]')) {
    submitPendingUntil = Date.now() + 120000;
  }
  // After a Save, resetting the code starts a fresh attempt. Mid-attempt, a reset is
  // just part of the same attempt, so the timer keeps going.
  if (slug && savedThisPage.has(slug) && isResetConfirm(t)) newAttempt();
}, true);

new MutationObserver(() => {
  if (Date.now() > submitPendingUntil) return;
  const el = document.querySelector('[data-e2e-locator="submission-result"]');
  if (el && /^\s*Accepted\s*$/.test(el.textContent || "")) onAccepted(null);
}).observe(document.documentElement, { childList: true, subtree: true });

onRoute();
