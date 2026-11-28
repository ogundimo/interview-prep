// Shared by content.js and popup.js. Storage layout (browser.storage.local):
//   "active:<slug>" -> attempt in progress
//     {slug, questionId, title, difficulty, lang, start (ISO), segments: [[startMs, endMs], ...],
//      runningSince (ms | null), lastBeat (ms)}
//   "log:<uid>"     -> finished record (see LCT.finish)
// Elapsed time = closed segments + the open one, like scripts/prepkit/timer.py.
/* exported LCT */
"use strict";

const LCT = {
  // A running segment is trusted only up to this long after the last heartbeat
  // (tab closed, browser crashed or machine asleep).
  BEAT_GRACE_MS: 15000,

  // Target minutes by difficulty, same as data/config.json "targets".
  TARGETS: { Easy: 15, Medium: 25, Hard: 40 },

  activeKey: (slug) => "active:" + slug,

  openEnd(a, now) {
    return Math.min(now, (a.lastBeat || a.runningSince) + LCT.BEAT_GRACE_MS);
  },

  elapsedMs(a, now = Date.now()) {
    let ms = 0;
    for (const [s, e] of a.segments) ms += Math.max(0, e - s);
    if (a.runningSince) ms += Math.max(0, LCT.openEnd(a, now) - a.runningSince);
    return ms;
  },

  clock(ms) {
    const s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  },

  localDate(d = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },

  async getActive(slug) {
    const key = LCT.activeKey(slug);
    return (await browser.storage.local.get(key))[key] || null;
  },

  saveActive(a) {
    return browser.storage.local.set({ [LCT.activeKey(a.slug)]: a });
  },

  removeActive(slug) {
    return browser.storage.local.remove(LCT.activeKey(slug));
  },

  // Close the open segment (if any) at `end` (defaults to now, capped by the heartbeat).
  closeSegment(a, end) {
    if (!a.runningSince) return;
    const stop = end ?? LCT.openEnd(a, Date.now());
    if (stop > a.runningSince) a.segments.push([a.runningSince, stop]);
    a.runningSince = null;
  },

  // outcome: "solved" (accepted), "attempted" or "gave-up".
  async finish(a, outcome, extra = {}) {
    LCT.closeSegment(a, extra.end);
    const minutes = Math.round(LCT.elapsedMs(a) / 6000) / 10;
    const rec = {
      uid: `${a.slug}@${a.start}`,
      slug: a.slug,
      questionId: a.questionId || null,
      title: a.title || null,
      difficulty: a.difficulty || null,
      start: a.start,
      minutes,
      outcome,
      lang: extra.lang || a.lang || null,
      date: LCT.localDate(),
      exported: false,
    };
    await browser.storage.local.set({ ["log:" + rec.uid]: rec });
    await LCT.removeActive(a.slug);
    return rec;
  },

  async all() {
    const items = await browser.storage.local.get(null);
    const active = [];
    const logs = [];
    for (const [k, v] of Object.entries(items)) {
      if (k.startsWith("active:")) active.push(v);
      else if (k.startsWith("log:")) logs.push(v);
    }
    logs.sort((x, y) => (x.start < y.start ? 1 : -1));
    return { active, logs };
  },
};
