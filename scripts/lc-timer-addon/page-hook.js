// Runs in the page's own JS world (manifest "world": "MAIN").
// Watches the responses LeetCode's own code receives from
// /submissions/detail/<numeric id>/check/ and forwards finished results to
// content.js with window.postMessage. It makes no requests of its own and
// never touches cookies. "Run" results use non-numeric ids and are ignored.
(() => {
  "use strict";
  const CHECK_RE = /\/submissions\/detail\/(\d+)\/check\/?/;

  function forward(url, data) {
    const m = CHECK_RE.exec(url || "");
    if (!m || !data || data.state !== "SUCCESS") return;
    window.postMessage({
      source: "lc-timer-hook",
      submissionId: m[1],
      statusMsg: data.status_msg || "",
      lang: data.lang || "",
    }, window.location.origin);
  }

  const origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function (...args) {
      const p = origFetch.apply(this, args);
      try {
        const req = args[0];
        const url = typeof req === "string" ? req : (req && req.url) || String(req);
        if (CHECK_RE.test(url)) {
          p.then((resp) => resp.clone().json()).then((data) => forward(url, data)).catch(() => {});
        }
      } catch (_) { /* never break the page */ }
      return p;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      if (CHECK_RE.test(String(url))) {
        this.addEventListener("load", () => {
          try { forward(String(url), JSON.parse(this.responseText)); } catch (_) { /* ignore */ }
        });
      }
    } catch (_) { /* never break the page */ }
    return origOpen.call(this, method, url, ...rest);
  };
})();
