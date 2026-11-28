/* global LCT */
"use strict";

const $ = (id) => document.getElementById(id);
let state = { active: [], logs: [] };

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

// Firefox popups can't show confirm(): require a second click within 3 s instead.
function armed(btn, prompt = "Sure? Click again") {
  if (btn.dataset.armed) return true;
  const text = btn.textContent;
  btn.dataset.armed = "1";
  btn.textContent = prompt;
  setTimeout(() => { delete btn.dataset.armed; btn.textContent = text; }, 3000);
  return false;
}

function label(r) {
  return r.questionId ? `${r.questionId}. ${r.title || r.slug}` : r.title || r.slug;
}

function renderActive() {
  const box = $("active");
  box.replaceChildren();
  if (!state.active.length) {
    box.append(el("p", "Nothing running. Type in a LeetCode editor to start.", "empty"));
    return;
  }
  for (const a of state.active) {
    const div = el("div", null, "active");
    div.append(el("div", label(a)));
    const line = el("div");
    const clock = el("span", LCT.clock(LCT.elapsedMs(a)), "clock");
    clock.dataset.slug = a.slug;
    line.append(clock, el("span", a.runningSince ? "running" : "paused", "state"));
    div.append(line);
    const row = el("div", null, "row");
    const btn = (text, fn) => { const b = el("button", text); b.addEventListener("click", fn); row.append(b); };
    btn("Log: attempted", () => logActive(a.slug, "attempted"));
    btn("Log: gave up", () => logActive(a.slug, "gave-up"));
    btn("Discard", async (e) => {
      if (!armed(e.target)) return;
      await LCT.removeActive(a.slug);
      refresh();
    });
    div.append(row);
    box.append(div);
  }
}

function renderLogs() {
  const t = $("logs");
  t.replaceChildren();
  if (!state.logs.length) {
    const tr = el("tr");
    tr.append(el("td", "No saved attempts yet.", "empty"));
    t.append(tr);
    return;
  }
  for (const r of state.logs) {
    const tr = el("tr", null, r.exported ? "exp" : "");
    tr.append(el("td", r.date), el("td", label(r), "t"), el("td", `${r.minutes} m`), el("td", r.outcome),
              el("td", r.exported ? "exported" : "new"));
    t.append(tr);
  }
}

async function refresh() {
  state = await LCT.all();
  renderActive();
  renderLogs();
}

async function logActive(slug, outcome) {
  const a = await LCT.getActive(slug);
  if (!a) return refresh();
  const rec = await LCT.finish(a, outcome);
  $("msg").textContent = `Saved ${label(rec)}: ${rec.minutes} min, ${outcome}.`;
  refresh();
}

function download(records) {
  const payload = { format: "lc-timer/1", exported_at: new Date().toISOString(),
                    records: records.map(({ exported, ...r }) => r) };
  const blob = new Blob([JSON.stringify(payload, null, 1) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = `lc-timer-${LCT.localDate()}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

$("download").addEventListener("click", async () => {
  await refresh();
  const fresh = state.logs.filter((r) => !r.exported);
  if (!fresh.length) { $("msg").textContent = "Nothing new to export."; return; }
  download(fresh);
  const upd = {};
  for (const r of fresh) upd["log:" + r.uid] = { ...r, exported: true };
  await browser.storage.local.set(upd);
  $("msg").textContent = `Exported ${fresh.length} record(s). Run: prep import --timer <file>`;
  refresh();
});

$("redownload").addEventListener("click", async () => {
  await refresh();
  if (!state.logs.length) { $("msg").textContent = "Nothing saved."; return; }
  download(state.logs);
  $("msg").textContent = `Downloaded ${state.logs.length} record(s).`;
});

$("clear").addEventListener("click", async () => {
  await refresh();
  const done = state.logs.filter((r) => r.exported);
  if (!done.length) { $("msg").textContent = "No exported records to clear."; return; }
  if (!armed($("clear"), `Delete ${done.length}? Click again`)) return;
  await browser.storage.local.remove(done.map((r) => "log:" + r.uid));
  $("msg").textContent = `Cleared ${done.length} record(s).`;
  refresh();
});

setInterval(() => {
  for (const c of document.querySelectorAll(".clock")) {
    const a = state.active.find((x) => x.slug === c.dataset.slug);
    if (a) c.textContent = LCT.clock(LCT.elapsedMs(a));
  }
}, 1000);
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  // Heartbeats only update the clock data; re-render (and reset buttons) on real changes.
  const structural = Object.entries(changes).some(([k, c]) =>
    k.startsWith("log:") || !c.oldValue || !c.newValue || !!c.oldValue.runningSince !== !!c.newValue.runningSince);
  if (structural) { refresh(); return; }
  for (const c of Object.values(changes)) {
    const i = state.active.findIndex((a) => a.slug === c.newValue.slug);
    if (i >= 0) state.active[i] = c.newValue;
  }
});

refresh();
