(function () {
  "use strict";
  const BL = window.BL = window.BL || {};
  // `data-shown="<name>"` on an element for as long as it is not `hidden`, for the rules elsewhere on the page that look for
  // it with `:has()`. Safari matches a rule that looks for `[hidden]` from the body, a sibling or an earlier part of the
  // page against every element each time anything at all is shown or hidden: 25 to 35 ms a change for all of them together.
  // A rule on `[data-shown="<name>"]` is matched only when an element of that name changes. The attribute follows `hidden`
  // before the next paint, however `hidden` was set.
  const names = new WeakMap();
  const mark = el => {
    if (el.hidden) el.removeAttribute("data-shown");
    else if (!el.hasAttribute("data-shown")) el.setAttribute("data-shown", names.get(el));
  };
  const changes = new MutationObserver(records => { for (const record of records) mark(record.target); });
  const watch = (name, ...elements) => {
    for (const el of elements) { names.set(el, name); mark(el); changes.observe(el, { attributes: true, attributeFilter: ["hidden"] }); }
  };
  // The page's own elements. One a script makes is watched by the module that makes it.
  const PAGE = {
    arena: "#keep-shipwars-map", attack: "#attack-hud", blackjack: "#blackjack-panel", boat: "#keep-boat",
    card: ".race-results", dice: "#keep-dice", dsb: "#dsb-context, #dsb-ticket", duel: "#duel-stack > *",
    gear: "#weapon-hud, #magazine-hud, #jetpack-hud, #gorilla-smash-hud", mic: "#mic-note", music: "#keep-now", occasion: "#block-occasion",
    paint: "#block-paint", panel: "#players-panel, #chat-panel, #cloud-panel, #poker-panel", radar: "#minimap", reload: "#reload-notice",
    tables: '#poker-panel [data-den-page="tables"], #blackjack-list', views: ".presets", vitals: "#keep-side",
    war: "#keep-shipwars"
  };
  for (const name in PAGE) watch(name, ...document.querySelectorAll(PAGE[name]));
  BL.shown = { watch };
})();
