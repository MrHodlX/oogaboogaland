// Hosted chat throw rules (#730), shared by the Worker, stage and offline fixture. One deadline represents the
// whole queue. Adding time at the tail leaves the current fade untouched, even for a simultaneous volley.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const defaults = Object.freeze({ enabled: true, threshold: 5, gap: 10000, fade: 1000, duration: 10000, recovery: 10000 });
  const choices = {
    threshold: [0, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 100],
    gap: [3000, 5000, 10000, 15000, 20000, 30000, 60000],
    fade: [1000, 2000, 3000, 5000],
    duration: [3000, 5000, 10000, 15000, 20000, 30000],
    recovery: [5000, 10000, 15000, 20000, 30000, 60000]
  };
  // Older clients send just enabled and threshold. Preserve the room's timing on those edits.
  const read = (s, previous = defaults) => {
    if (typeof s.enabled !== "boolean" || !choices.threshold.includes(s.threshold)) return null;
    const rules = { enabled: s.enabled };
    for (const key in choices) {
      const value = s[key] === undefined ? previous[key] : s[key];
      if (!choices[key].includes(value)) return null;
      rules[key] = value;
    }
    return rules;
  };
  const same = (a, b) => {
    for (const key in defaults) if (a[key] !== b[key]) return false;
    return true;
  };
  const eligible = (row) => row && !row.reconnecting && (row.role === "speaker" || row.rank === "host" || row.rank === "cohost");
  const count = (meter, now) => Math.max(0, Math.ceil((meter.drain - now) / (meter.fade || defaults.fade)));
  const expires = (meter) => meter.mute ? meter.mute + (meter.recovery || defaults.recovery) : meter.drain;
  const hit = (meter, rules, now) => {
    if (meter?.mute && expires(meter) > now) return meter;
    const { threshold, fade, duration, recovery } = rules;
    if (!threshold) return null;
    const next = { drain: Math.max(now, meter?.drain || 0) + fade, mute: 0, fade };
    // A later settings change must not shorten or extend a mute already in progress.
    return count(next, now) >= threshold ? { drain: 0, mute: now + duration, duration, recovery } : next;
  };
  BL.chatThrowPolicy = { defaults, choices, read, same, eligible, count, expires, hit };
})();
