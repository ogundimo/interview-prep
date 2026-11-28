// Only job: show the running timer's minutes on the toolbar icon of the tab it runs in.
// Green while running, grey (with ‖) while paused, empty when nothing is timed.
"use strict";

browser.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== "badge" || !sender.tab) return;
  const tabId = sender.tab.id;
  browser.action.setBadgeText({ tabId, text: msg.text });
  browser.action.setBadgeBackgroundColor({ tabId, color: msg.running ? "#2cbb5d" : "#777777" });
  if (browser.action.setBadgeTextColor) browser.action.setBadgeTextColor({ tabId, color: "#ffffff" });
});
