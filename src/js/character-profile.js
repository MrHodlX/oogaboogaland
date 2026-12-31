// A Character Profile, the island's and Ooga Chat's alike: one modal dialog a page, opened on any Ooga (a name, a
// portrait, a tile). The viewer shows the Ooga standing alone with empty hands. Drag or swipe to look around it,
// zoom with the wheel or a pinch and let go to ease back to the front (character-preview.js). The dialog also shows
// what its account has earned, a section each for badges, items, weapons and gear (`collection`, achievements.js),
// and the display name, bio, sayings, links and tipping details its owner chose to publish (profile-policy.js). The
// GitHub account sits by the name. Other links, tips and sayings expand independently in the public view, each
// tipping detail copied by a press on it, with a QR button (a pop-up of the code a wallet scans, the code and the
// address there copied the same way); nothing here pays. Owners edit beside the viewer on a wide screen or open
// Edit Profile from the overview on a narrow one. The editor has the display name (the island's own, which the world and Ooga Chat show), a short bio, the sayings (added,
// changed and removed, and fed to the Ooga's idle lines), Nostr and other links, the X account (connected by signing in
// with X, never typed), and an LNURL or
// Lightning Address, an on-chain address and a Silent Payments address. Every field is optional and checked as it is
// typed, each tip with a QR button that wakes once the field holds a valid address. Showing the editor changes nothing: an Ooga with no sayings of its own starts from its file's lines, which
// stay its lines unless the owner changes them, and the name is saved only when it was changed.
// `create(host)` takes what only the page knows: `load(handle)` (a promise of the public profile, `{ handle, display,
// revision, equipment, … }`), `save(body)` (a promise of `{ status, profile?, errors? }`), `mine()` (the handle the
// visitor owns, or null), `lines(handle)` (its file's own sayings), `preview()` (a promise, true once the 3D code is
// here), optional `accountMarks` for GitHub and X, `badge` beside the name, `volume` for a chat speaker, optional `saved(profile)`, optional `x()` (how X is connected from this page: `{ connect, disconnect }`,
// `connect(ready)` a promise of an error's words, or of nothing, the page leaving for X only if `ready()` still says so once X's address is here, and `disconnect` a promise of the
// profile without it, or null; `{ href }`, the page where it is; or null, where it can't be) and optional `qr()` (a promise, settled once `BL.qr` is here, for a page that
// fetches it later). On narrow screens the profile or owner overview follows the preview, before pet and room controls,
// the collection and moderation. The island can show a public room below the identity with the
// optional `home` control. Its lookup belongs to the visit that opened this profile.
// `open`'s `aside` holds personal controls near the player's name even when the profile can't load.
// `openTips` and `closeTips` handle the island's QR shortcut without opening the full profile.
// Returns `{ open(handle), refresh(handle, equipment), confirmAction, close(), node }`: `refresh`
// draws an open profile's Ooga again from the cast as it is now, in the
// outfit given or the one it had. Reads nothing at load but
// `window.BL`; the dialog is built on first `open`.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const TIPS = [["lnurl", "Lightning", "LNURL or Lightning Address"], ["onchain", "On-chain", "Bitcoin address"], ["silent", "Silent Payments", "Silent Payments address"]];
  // What a wallet scans for each tip: LUD-01/17's `lightning:`, BIP-21's `bitcoin:`, a Silent Payments address bare.
  const SCHEME = { lnurl: "lightning:", onchain: "bitcoin:", silent: "" };

  // Both profile surfaces and the owner's preview use the same UTC calendar month.
  const memberLabel = month => typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? "Ooga+ member since " + new Date(month + "-01T00:00:00Z").toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })
    : "";
  const make = (tag, cls, ...kids) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    for (const kid of kids) if (kid !== null && kid !== undefined) el.append(kid);
    return el;
  };
  const button = (cls, words) => { const b = make("button", cls, words); b.type = "button"; return b; };
  const outLink = (href, words) => {
    const a = make("a", "profile-link", words);
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
    return a;
  };
  // A long code shown whole on one line where it fits, else its two ends around an ellipsis; its full text is its title.
  const shortCode = (text) => text.length <= 30 ? text : `${text.slice(0, 14)}…${text.slice(-12)}`;
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* below */ }
    const area = make("textarea", "profile-copy-area");
    area.value = text; area.setAttribute("readonly", "");
    // Into the topmost open dialog: under a modal one the rest of the page is inert and cannot be selected.
    ([...document.querySelectorAll("dialog[open]")].pop() || document.body).append(area); area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    area.remove();
    return ok;
  };
  // A QR code's mark, drawn in the button's own colour: three finder squares (ring and centre) and a few modules.
  const SVG = "http://www.w3.org/2000/svg";
  const QR_MARK = "M1 1h6v6H1zM2 2v4h4V2zM3 3h2v2H3zM9 1h6v6H9zM10 2v4h4V2zM11 3h2v2h-2zM1 9h6v6H1zM2 10v4h4v-4zM3 11h2v2H3z"
    + "M9 9h2v2H9zM13 9h2v2h-2zM11 11h2v2h-2zM9 13h2v2H9zM13 13h2v2h-2z";
  const qrMark = () => {
    const svg = document.createElementNS(SVG, "svg"), path = document.createElementNS(SVG, "path");
    svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "profile-qr-mark");
    path.setAttribute("d", QR_MARK); path.setAttribute("fill", "currentColor"); path.setAttribute("fill-rule", "evenodd");
    svg.append(path);
    return svg;
  };
  const qrButton = (cls, label) => {
    const b = button(`profile-icon profile-qr ${cls}`, qrMark());
    b.setAttribute("aria-label", `Show ${label} QR code`); b.title = "Show QR code";
    b.setAttribute("aria-haspopup", "dialog");
    return b;
  };
  const ACCOUNT_MARK = {
    GitHub: "M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.3c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.3 1.8 1.3 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6a4.7 4.7 0 0 1 1.2-3.2c-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11 11 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2a4.7 4.7 0 0 1 1.2 3.2c0 4.7-2.8 5.7-5.5 6 .5.4.9 1.1.9 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3Z",
    X: "M2 2h6.4L14 9.5 20.5 2H23l-7.9 9L23 22h-6.4l-6-8L3.5 22H1l8.5-9.6ZM5.3 3.8l12.2 16.4h2.2L7.5 3.8Z"
  };
  const accountMark = (provider) => {
    const svg = document.createElementNS(SVG, "svg"), path = document.createElementNS(SVG, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "profile-provider");
    path.setAttribute("d", ACCOUNT_MARK[provider]);
    path.setAttribute("fill-rule", "evenodd");
    svg.append(path);
    return svg;
  };
  // The GitHub account behind an Ooga: its character's own login, else its handle, which is one. Shown, never edited.
  const LOGIN = /^[A-Za-z0-9-]{1,39}$/;
  const githubOf = (p) => { const login = p.github || BL.characters?.get(p.handle)?.github || p.handle; return LOGIN.test(login) ? login : null; };
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

  const create = (host) => {
    const P = BL.profilePolicy;
    let dialog = null, ui = null, preview = null, profile = null, handle = "", asked = 0, observer = null;
    const VALID = { lnurl: P.lnurl, onchain: P.onchain, silent: P.silentPayment };

    // A decision belongs to this visit. Opening a different profile also dismisses it.
    let decision = null;
    const dismiss = () => {
      if (!decision) return;
      const box = decision;
      decision = null;
      box.close();
      box.remove();
    };
    const confirmAction = (title, words, label, cancel, run, { positive = false } = {}) => {
      if (decision) return;
      const keep = button(positive ? "menu-button" : "panel-primary", cancel);
      const proceed = button(positive ? "panel-primary" : "profile-cancel", label);
      const detail = make("p", "", words);
      detail.id = "profile-decision-detail";
      const box = decision = make("dialog", "profile-dialog profile-decision", make("h2", "profile-title", title),
        detail, make("div", "profile-choices", keep, proceed));
      box.setAttribute("aria-label", title);
      box.setAttribute("aria-describedby", detail.id);
      box.addEventListener("keydown", (event) => event.stopPropagation());
      box.addEventListener("keyup", (event) => event.stopPropagation());
      box.addEventListener("cancel", (event) => { event.preventDefault(); dismiss(); });
      box.addEventListener("close", () => { if (decision === box) dismiss(); });
      keep.addEventListener("click", dismiss);
      proceed.addEventListener("click", () => {
        if (decision !== box || !box.open) return;
        dismiss();
        run();
      });
      document.body.append(box);
      box.showModal();
      keep.focus();
    };
    // A section opened at the bottom of the panel should reveal its contents too.
    const foldSection = (summary, content) => {
      const fold = make("details", "profile-fold", summary, content);
      summary.addEventListener("click", () => {
        if (!fold.open) requestAnimationFrame(() => {
          if (fold.isConnected && fold.open && dialog.open) fold.scrollIntoView({ block: "nearest" });
        });
      });
      return fold;
    };
    const build = () => {
      dialog = make("dialog", "profile-dialog");
      dialog.setAttribute("aria-labelledby", "profile-title");
      const title = make("h2", "profile-title");
      title.id = "profile-title";
      const close = button("profile-close", "×");
      close.setAttribute("aria-label", "Close profile");
      const back = button("profile-add profile-back", "← Back");
      back.setAttribute("aria-label", "Back to Your Ooga");
      back.hidden = true;
      const head = make("header", "profile-head", back, title, close);
      // The viewer.
      const canvas = make("canvas", "profile-stage");
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "img");
      const hint = make("p", "profile-hint", "Drag to rotate · Scroll or pinch to zoom");
      const stageNote = make("p", "profile-stage-note");
      const stage = make("div", "profile-stage-wrap", canvas, hint, stageNote);
      // What the account has earned, under the viewer.
      const collection = make("div", "profile-collection slab");
      collection.hidden = true;
      const look = make("div", "profile-look", stage, host.pet, host.bedroom, collection, host.appearance, host.moderation);
      const name = make("p", "profile-name"), handleLine = make("p", "profile-handle");
      const month = make("p", "profile-handle");
      month.hidden = true;
      const bio = make("p", "profile-bio");
      const githubName = make("span"), github = outLink("", githubName);
      github.className = "menu-button profile-github";
      if (host.accountMarks) github.prepend(accountMark("GitHub"));
      const section = (label, cls, note) => {
        const detail = make("span", "profile-count"), list = make("ul", cls);
        const box = foldSection(make("summary", "", label, detail), make("div", "profile-section", list, note));
        return { box, show(rows, hint) {
          box.hidden = !rows.length;
          detail.textContent = hint;
          list.replaceChildren(...rows);
        } };
      };
      const links = section("Links", "profile-links");
      const tips = section("Bitcoin tips", "profile-tips", make("p", "profile-tips-note", "Scan with your wallet or copy an address. Nothing is sent here."));
      const sayings = section("Sayings", "profile-sayings");
      const status = make("p", "profile-status");
      status.setAttribute("role", "status");
      // A page's own words under the Ooga (`open`'s `note`): a returning visitor signed out, or a first one's way in.
      const note = make("div", "profile-note slab");
      note.hidden = true;
      const identity = host.badge ? make("div", "profile-identity", name, host.badge) : name;
      const intro = make("div", "profile-intro", make("div", "", identity, month, handleLine), github);
      const body = make("div", "profile-body", intro, host.home?.node, bio, host.volume, links.box, tips.box, sayings.box);
      const ownerName = make("p", "profile-name"), login = make("p", "profile-handle");
      const edit = button("menu-button profile-add", "Edit Profile");
      const overview = make("div", "profile-overview", make("div", "", ownerName, login), edit);
      overview.hidden = true;
      // The editor replaces the overview on narrow screens.
      const form = make("form", "profile-form");
      form.noValidate = true; form.autocomplete = "off";
      form.hidden = true;
      // A page's own controls for this Ooga's player (`open`'s `aside`).
      const aside = make("div", "profile-aside slab");
      aside.hidden = true;
      const side = make("div", "profile-side", note, body, aside, overview, status, form);
      const main = make("div", "profile-main", look, side);
      // Keep keyboard order with the layout. Move the existing editor so a rotation keeps its draft.
      const stacked = window.matchMedia("(width < 760px)");
      const layout = () => {
        const parent = stacked.matches ? look : main;
        if (side.parentNode === parent) return;
        const before = stacked.matches ? stage.nextSibling : null;
        const focus = document.activeElement;
        if (parent.moveBefore) parent.moveBefore(side, before);
        else {
          parent.insertBefore(side, before);
          if (side.contains(focus)) focus.focus({ preventScroll: true });
        }
        if (fields || !overview.hidden) {
          if (stacked.matches && (dirty() || form.contains(focus))) editing = true;
          ownerView();
        }
      };
      dialog.append(head, main);
      document.body.append(dialog);
      edit.addEventListener("click", () => {
        editing = true;
        ownerView();
        main.scrollTop = 0;
        back.focus({ preventScroll: true });
      });
      back.addEventListener("click", () => confirmLeave(returnToProfile));
      close.addEventListener("click", () => confirmLeave(closeDialog));
      dialog.addEventListener("cancel", (event) => { event.preventDefault(); confirmLeave(back.hidden ? closeDialog : returnToProfile); });
      dialog.addEventListener("click", (event) => { if (event.target === dialog && !dirty()) closeDialog(); });
      // Keys typed in the dialog are the dialog's, never a scene's.
      dialog.addEventListener("keydown", (event) => event.stopPropagation());
      dialog.addEventListener("keyup", (event) => event.stopPropagation());
      ui = { title, back, main, look, side, canvas, stageNote, stage, collection, note, body, name, month, handleLine, github, githubName, bio, sayings, links, tips, aside, overview, ownerName, login, edit, status, form, stacked, layout };
    };

    // Expire the line locally before rechecking. A failed or slow read cannot extend
    // it. Refresh this line alone, leaving the editor, badges and scroll position intact.
    let stopDates = null;
    const watchDates = (who, first, started) => {
      if (first.profileDates !== true) return;
      const login = githubOf(first);
      let timer, request;
      const clear = () => {
        clearTimeout(timer);
        request?.abort();
        request = null;
        ui.month.hidden = true;
        ui.month.textContent = "";
      };
      const show = (p, at) => {
        const remaining = 60000 - (performance.now() - at);
        if (document.hidden || !dialog.open || !navigator.onLine) return;
        if (!p || remaining <= 0) {
          timer = setTimeout(refresh, 60000);
          return;
        }
        if (p.handle !== first.handle || githubOf(p) !== login || p.display !== profile?.display || p.profileDates !== true) return;
        ui.month.textContent = memberLabel(p.memberSince);
        ui.month.hidden = !ui.month.textContent;
        timer = setTimeout(refresh, remaining);
      };
      const refresh = async () => {
        clear();
        if (document.hidden || !dialog.open || !navigator.onLine) return;
        const read = request = new AbortController(), at = performance.now();
        timer = setTimeout(() => { clear(); show(null, at); }, 8000);
        let p;
        try { p = await host.load(who, true, read.signal); } catch { /* Leave the date hidden. */ }
        if (request !== read) return;
        clear();
        show(p, at);
      };
      document.addEventListener("visibilitychange", refresh);
      window.addEventListener("offline", clear);
      window.addEventListener("online", refresh);
      stopDates = () => {
        clear();
        document.removeEventListener("visibilitychange", refresh);
        window.removeEventListener("offline", clear);
        window.removeEventListener("online", refresh);
        stopDates = null;
      };
      show(first, started);
    };

    // The Ooga in the preview, once the 3D code is here; a page that cannot draw it shows a note instead.
    const showPreview = async () => {
      const ask = asked;
      ui.stageNote.textContent = "Loading Ooga…";
      ui.stage.dataset.state = "loading";
      let ok = false;
      try { ok = await host.preview(); } catch { ok = false; }
      if (ask !== asked || !dialog.open) return;
      if (!ok || !BL.characterPreview) { ui.stage.dataset.state = "none"; ui.stageNote.textContent = "This device can't show the 3D Ooga."; return; }
      try {
        if (!preview) {
          preview = BL.characterPreview.create(ui.canvas);
          observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => preview && preview.resize()) : null;
          if (observer) observer.observe(ui.canvas);
        }
        // The cast may have arrived with the 3D code, bringing the Ooga's own lines and its GitHub login: show them.
        refill();
        preview.resize();
        preview.show(profile.handle, profile.display, profile.equipment || null);
        ui.stage.dataset.state = "ready";
        ui.stageNote.textContent = "";
      } catch {
        ui.stage.dataset.state = "none";
        ui.stageNote.textContent = "This device can't show the 3D Ooga.";
      }
    };

    // A late cast can supply the default sayings and GitHub login. Leave the rest of the editor and focus alone.
    let pageTitle = null, pageNote = false;
    const refill = () => {
      fill(profile);
      if (fields) {
        const github = githubRow(profile);
        fields.github.replaceWith(github); fields.github = github;
        const defaults = host.lines(profile.handle) || [];
        if (!same(defaults, fields.defaults)) {
          if (!body().sayings) fields.sayings.replaceChildren(...defaults.map(sayingRow));
          fields.defaults = defaults;
          fields.reset.hidden = !defaults.length;
          check();
        }
      }
      if (pageTitle) ui.title.textContent = pageTitle;
      if (pageNote) ui.status.textContent = "";
    };
    // A section of the collection for each kind of thing the account holds. Badges come from the server alone, so a
    // profile it did not answer (`collection` missing) shows none; its owner sees where the first is earned.
    const showCollection = (p, owner) => {
      const boxes = [];
      for (const [key, label] of BL.achievements.SECTIONS) {
        const rows = (p.collection && p.collection[key] || []).map(({ id, at }) => {
          const a = BL.achievements.get(id);
          return a && make("li", "", BL.achievements.mark(a, "profile-badge"), make("div", "", make("p", "profile-badge-name", a.name),
            make("p", "profile-badge-about", `${a.about} ${new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`)));
        }).filter(Boolean);
        const empty = !rows.length && owner && p.collection && key === "badges";
        if (rows.length || empty) boxes.push(make("section", "profile-section", make("h3", "profile-section-head", label),
          empty ? make("p", "profile-badge-about", "None yet. Open every lesson in EntropyLab's hall to earn your first.") : make("ul", "profile-badges", ...rows)));
      }
      ui.collection.replaceChildren(...boxes);
      ui.collection.hidden = !boxes.length;
    };
    const sayingsOf = (p) => Array.isArray(p.sayings) ? p.sayings : host.lines(p.handle) || [];
    const fill = (p) => {
      profile = p;
      const owner = !!host.mine() && host.mine().toLowerCase() === p.handle.toLowerCase();
      ui.title.textContent = owner ? (ui.back.hidden ? "Your Ooga" : "Edit Profile") : "Ooga profile";
      ui.canvas.setAttribute("aria-label", `${p.display}'s Ooga. Drag or use the arrow keys to look round it, and scroll, pinch or use + and - to zoom.`);
      showCollection(p, owner);
      ui.name.textContent = p.display;
      const login = githubOf(p);
      // A late cast can replace the handle with the owner's actual login.
      if (!owner && ui.home && login !== ui.homeLogin) {
        const ask = asked;
        ui.homeLogin = login;
        ui.home.node.replaceChildren();
        ui.home.show(login, () => ask === asked && dialog.open && login === ui.homeLogin);
      }
      ui.handleLine.textContent = p.handle;
      ui.handleLine.hidden = p.handle.toLowerCase() === p.display.toLowerCase() || p.handle.toLowerCase() === login?.toLowerCase();
      ui.github.hidden = !login;
      if (login) {
        ui.github.href = `https://github.com/${login}`;
        ui.githubName.textContent = "@" + login;
        ui.github.setAttribute("aria-label", "GitHub · @" + login);
      }
      ui.bio.textContent = p.bio || "";
      ui.bio.hidden = !p.bio;
      const lines = sayingsOf(p);
      ui.sayings.show(lines.map((line) => make("li", "", line)), String(lines.length));
      const linkRows = [], labels = [];
      if (owner) {
        ui.ownerName.textContent = p.display;
        ui.login.textContent = login ? "@" + login : "";
      }
      if (p.x) {
        linkRows.push(make("li", "", host.accountMarks ? accountMark("X") : null,
          make("span", "profile-label", "X"), outLink(`https://x.com/${p.x}`, `@${p.x}`)));
        labels.push("X");
      }
      if (p.npub) { linkRows.push(tipRow("Nostr", p.npub)); labels.push("Nostr"); }
      for (const row of p.links || []) {
        const link = outLink(row.url, P.linkText({ url: row.url }));
        if (row.label) link.setAttribute("aria-label", `${row.label} · ${link.textContent}`);
        linkRows.push(make("li", "", make("span", "profile-label", row.label || "Website"), link));
        labels.push(row.label || link.textContent);
      }
      ui.links.show(linkRows, labels.join(" · "));
      const methods = TIPS.filter(([key]) => p[key]);
      ui.tips.show(methods.map(([key, label]) => tipRow(label, p[key], key)), methods.map(([, label]) => label).join(" · "));
      ui.status.textContent = !owner && !login && !p.bio && !lines.length && !linkRows.length && !methods.length ? "Nothing more here yet." : "";
      return owner;
    };
    // A button holding `kids` that copies `text()` when pressed, the word laid over it for a moment (`data-flash`).
    const copyOnPress = (cls, label, text, ...kids) => {
      const b = make("button", `profile-copyable ${cls}`, ...kids);
      b.type = "button";
      b.setAttribute("aria-label", `Copy ${label}`);
      let timer = 0;
      b.addEventListener("click", async () => {
        const ok = await copyText(text());
        b.dataset.flash = ok ? "Copied to clipboard" : "Couldn't copy";
        clearTimeout(timer);
        timer = setTimeout(() => { delete b.dataset.flash; }, 1600);
      });
      return b;
    };
    // `key` names a tip (TIPS), which gets a QR button; a link row (Nostr) has none.
    const tipRow = (label, value, key = null) => {
      const code = copyOnPress("profile-code", label, () => value, make("span", "profile-copy-label", "Copy"), shortCode(value));
      code.title = value;
      let qr = null;
      if (key) { qr = qrButton("profile-qr-small", label); qr.addEventListener("click", () => showQr(key, label, value)); }
      return make("li", "", make("span", "profile-label", label), code, qr);
    };

    // The profile opens one address. The island shortcut names the recipient and lets the visitor switch
    // between their published addresses in the same dialog. Either the code or the address copies it.
    let qrBox = null, qrText = "";
    const buildQr = () => {
      const box = make("dialog", "profile-dialog profile-qr-dialog");
      box.setAttribute("aria-labelledby", "profile-qr-title");
      const title = make("h2", "profile-title");
      title.id = "profile-qr-title";
      const close = button("profile-close", "×");
      close.setAttribute("aria-label", "Close QR code");
      const canvas = make("canvas", "profile-qr-code");
      canvas.setAttribute("role", "img");
      const shown = copyOnPress("profile-qr-copy", "address", () => qrText, canvas), status = make("p", "profile-status");
      const code = copyOnPress("profile-qr-text", "address", () => qrText);
      const methods = make("div", "profile-qr-methods");
      methods.setAttribute("role", "group"); methods.setAttribute("aria-label", "Payment method");
      const body = make("div", "profile-qr-body", methods, shown, status, code, make("p", "profile-tips-note", "Scan with your own wallet, or tap to copy. Nothing is sent from here."));
      box.append(make("header", "profile-head", title, close), body);
      document.body.append(box);
      close.addEventListener("click", () => box.close());
      box.addEventListener("click", (event) => { if (event.target === box) box.close(); });
      box.addEventListener("keydown", (event) => event.stopPropagation());
      box.addEventListener("keyup", (event) => event.stopPropagation());
      box.addEventListener("close", () => { if (!box.open) methods.replaceChildren(); });
      qrBox = { box, title, canvas, shown, code, status, methods, shortcut: false };
    };
    const showQr = async (key, label, value, recipient = "") => {
      if (!qrBox) buildQr();
      const q = qrBox;
      q.shortcut = !!recipient;
      q.methods.hidden = !recipient || !q.methods.childElementCount;
      for (const choice of q.methods.children) choice.setAttribute("aria-pressed", String(choice.dataset.method === key));
      qrText = value;
      q.title.textContent = recipient ? `${q.methods.hidden ? label : "Zap"} · @${recipient}` : `${label} QR code`;
      q.code.textContent = value;
      delete q.shown.dataset.flash; delete q.code.dataset.flash;
      q.shown.hidden = true; q.status.textContent = "Loading…";
      q.canvas.setAttribute("aria-label", `QR code for ${value}`);
      if (!q.box.open) q.box.showModal();
      let ok = !!BL.qr;
      if (!ok && host.qr) try { await host.qr(); ok = !!BL.qr; } catch { ok = false; }
      if (!q.box.open || qrText !== value) return;
      if (!ok) { q.status.textContent = "Couldn't load the QR code. Tap the address to copy it."; return; }
      BL.qr.drawTo(q.canvas, SCHEME[key] + value, { scale: 8, light: "#ffffff" });
      q.shown.hidden = false; q.status.textContent = "";
    };
    const openTips = (tips) => {
      if (!qrBox) buildQr();
      const available = TIPS.filter(([key]) => tips[key]);
      const pick = ([key, label]) => showQr(key, label, tips[key], tips.handle);
      qrBox.methods.replaceChildren();
      if (available.length > 1) for (const method of available) {
        const choice = button("menu-button", method[1]);
        choice.dataset.method = method[0];
        choice.addEventListener("click", () => pick(method));
        qrBox.methods.append(choice);
      }
      return pick(available[0]);
    };
    const closeTips = () => { if (qrBox?.shortcut && qrBox.box.open) qrBox.box.close(); };

    // On a phone build the form only on request. Keep it across a rotation while editing.
    let fields = null, start = "", rowId = 0, editing = false;
    const clearEditor = () => {
      fields = null;
      ui.form.hidden = true;
      ui.form.replaceChildren();
    };
    const ownerView = () => {
      const narrow = ui.stacked.matches;
      ui.body.hidden = true;
      ui.overview.hidden = !narrow || editing;
      ui.back.hidden = !narrow || !editing;
      ui.main.toggleAttribute("data-editing", !ui.back.hidden);
      ui.title.textContent = ui.back.hidden ? "Your Ooga" : "Edit Profile";
      if (!ui.overview.hidden) { ui.login.before(ui.month); clearEditor(); }
      else if (!fields) openEditor();
    };
    const returnToProfile = () => {
      editing = false;
      if (!ui.stacked.matches) {
        openEditor();
        fields.display.input.focus();
        return;
      }
      ownerView();
      ui.main.scrollTop = 0;
      ui.edit.focus({ preventScroll: true });
    };
    const field = (key, label, value, { area = false, max = 0, placeholder = "", help = "" } = {}) => {
      const input = make(area ? "textarea" : "input", "profile-input");
      input.id = `profile-${key}`; input.name = key; input.value = value || "";
      if (!area) input.type = "text";
      if (area) input.rows = 3;
      if (max) input.maxLength = max + 40;
      input.placeholder = placeholder;
      input.spellcheck = area;
      input.setAttribute("autocapitalize", area || key === "display" ? "sentences" : "off");
      const lab = make("label", "profile-field-label", label);
      lab.htmlFor = input.id;
      const error = make("p", "profile-error");
      error.id = `${input.id}-error`;
      const note = help ? make("p", "profile-help", help) : null;
      if (note) note.id = `${input.id}-help`;
      input.setAttribute("aria-describedby", note ? `${note.id} ${error.id}` : error.id);
      const count = max ? make("span", "profile-count") : null;
      const wrap = make("div", "profile-field", make("div", "profile-field-top", lab, count), input, note, error);
      return { wrap, input, error, count, max };
    };
    // Re-enable Add before returning focus to it when the list was full.
    const removeRow = (li, add) => {
      const next = li.nextElementSibling || li.previousElementSibling;
      li.remove();
      check();
      (next ? next.querySelector("input") : add).focus();
    };
    const rowError = (...inputs) => {
      const error = make("p", "profile-error");
      error.id = `profile-row-error-${++rowId}`;
      for (const input of inputs) input.setAttribute("aria-describedby", error.id);
      return error;
    };
    const sayingRow = (text) => {
      const input = make("input", "profile-input");
      input.type = "text"; input.value = text; input.maxLength = P.SAYING_MAX + 40;
      input.setAttribute("aria-label", "Saying");
      const remove = button("profile-icon profile-remove", "×");
      remove.setAttribute("aria-label", "Remove saying");
      const li = make("li", "profile-saying-row", make("div", "profile-row-line", input, remove), rowError(input));
      remove.addEventListener("click", () => removeRow(li, fields.addSaying));
      input.addEventListener("input", check);
      return li;
    };
    const linkRow = (row) => {
      const label = make("input", "profile-input profile-link-label"), url = make("input", "profile-input");
      label.type = url.type = "text"; label.placeholder = "Label (optional)"; url.placeholder = "https://";
      label.value = row.label || ""; url.value = row.url || ""; label.maxLength = P.LABEL_MAX + 10; url.maxLength = P.URL_MAX + 20;
      label.setAttribute("aria-label", "Link label"); url.setAttribute("aria-label", "Link address");
      url.inputMode = "url";
      url.spellcheck = false;
      url.setAttribute("autocapitalize", "off");
      const remove = button("profile-icon profile-remove", "×");
      remove.setAttribute("aria-label", "Remove link");
      const li = make("li", "profile-link-row", make("div", "profile-row-line", label, url, remove), rowError(label, url));
      remove.addEventListener("click", () => removeRow(li, fields.addLink));
      label.addEventListener("input", check); url.addEventListener("input", check);
      return li;
    };
    // The GitHub account in the editor: the account signed in with, as a link, with nothing to type into.
    const githubRow = (p) => {
      const login = githubOf(p);
      const row = make("div", "profile-field");
      if (login) row.append(make("div", "profile-field-top", make("span", "profile-field-label", "GitHub")),
        make("p", "profile-fixed", outLink(`https://github.com/${login}`, login)),
        make("p", "profile-help", "The account you sign in with. It can't be changed here."));
      else row.hidden = true;
      return row;
    };
    // The X account in the editor: the one signed in with, as a link, and the buttons that connect and remove it at once,
    // apart from Save. Connecting leaves the page, so unsaved changes are settled first.
    const xRow = (p) => {
      const row = make("div", "profile-field"), way = host.x ? host.x() : null;
      if (!p.x && !way) { row.hidden = true; return row; }
      const error = make("p", "profile-error");
      error.setAttribute("role", "alert");
      row.append(make("div", "profile-field-top", make("span", "profile-field-label", "X")));
      if (p.x) row.append(make("p", "profile-fixed", outLink(`https://x.com/${p.x}`, `@${p.x}`)));
      if (way && way.href) row.append(make("p", "profile-help", p.x ? "To change it, open your profile on " : "To show your X account, connect it in your profile on ", outLink(way.href, "Ooga Booga Land"), "."));
      else if (way && p.x) {
        const remove = button("profile-add", "Disconnect X");
        remove.addEventListener("click", async () => {
          remove.disabled = true; error.textContent = "";
          const next = await way.disconnect();
          if (!fields || !row.isConnected) return;
          if (!next) { remove.disabled = false; error.textContent = "Couldn't disconnect X. Try again."; return; }
          profile = { ...profile }; delete profile.x;
          // Back from connecting it, the note over the profile says so.
          showNote(null); pageNote = false;
          fields.x = xRow(profile); row.replaceWith(fields.x);
          fields.x.querySelector("button")?.focus();
        });
        row.append(remove);
      } else if (way) {
        const connect = button("profile-add", "Connect X");
        connect.addEventListener("click", async () => {
          if (dirty()) { error.textContent = "Save or discard your changes first."; return; }
          connect.disabled = true; error.textContent = "";
          // Asked again as the page is about to leave: the form may have been edited, or closed, meanwhile.
          const words = await way.connect(() => row.isConnected && !dirty());
          connect.disabled = false;
          error.textContent = words || (row.isConnected && dirty() ? "Save or discard your changes first." : "");
        });
        row.append(make("p", "profile-help", "Sign in with X to show your account here. Nothing is ever posted."), connect);
      }
      row.append(error);
      return row;
    };
    const openEditor = () => {
      const p = profile, defaults = host.lines(p.handle) || [];
      const display = field("display", "Display name", p.display, { max: P.DISPLAY_MAX, help: "Shown on the island and in Ooga Chat. Your GitHub login stays the same." });
      const bio = field("bio", "Bio", p.bio, { area: true, max: P.BIO_MAX, placeholder: "A few words about you" });
      const sayings = make("ol", "profile-saying-list");
      for (const line of sayingsOf(p)) sayings.append(sayingRow(line));
      const addSaying = button("profile-add", "+ Add saying"), reset = button("profile-add", "Restore defaults");
      reset.hidden = !defaults.length;
      const sayingsHelp = make("p", "profile-help", "Your Ooga says these now and then on the island.");
      const sayingsError = make("p", "profile-error");
      const x = xRow(p);
      const npub = field("npub", "Nostr public key", p.npub, { placeholder: "npub1…" });
      const links = make("ul", "profile-link-list");
      for (const row of p.links || []) links.append(linkRow(row));
      const addLink = button("profile-add", "+ Add link");
      const tips = TIPS.map(([key, label, hint]) => {
        const f = field(key, label, p[key], { placeholder: hint }), line = make("div", "profile-row-line");
        f.qr = qrButton("", label);
        f.input.replaceWith(line); line.append(f.input, f.qr);
        f.qr.addEventListener("click", () => { const value = VALID[key](f.input.value); if (value) showQr(key, label, value); });
        return f;
      });
      const error = make("p", "profile-error profile-form-error");
      error.setAttribute("role", "alert");
      const saved = make("span", "profile-saved");
      saved.setAttribute("role", "status");
      const discard = button("profile-cancel", "Discard"), save = make("button", "panel-primary profile-save", saved, make("span", "", "Save profile"));
      discard.setAttribute("aria-label", "Discard profile changes");
      discard.setAttribute("aria-haspopup", "dialog");
      save.type = "submit";
      const review = button("profile-review", "Review errors");
      review.addEventListener("click", () => {
        const input = ui.form.querySelector('[aria-invalid="true"]');
        const section = input.closest("details");
        if (section) section.open = true;
        input.focus({ preventScroll: true });
        input.scrollIntoView({ block: "center" });
      });
      // Preserve expanded sections when the editor stays open after a save or discard.
      const sections = {};
      const section = (key, title, ...kids) => {
        const count = make("span", "profile-count");
        const hint = make("span", "profile-summary");
        const group = make("fieldset", "profile-group", ...kids);
        group.setAttribute("aria-label", title);
        const summary = make("summary", "", title, count, hint);
        const fold = foldSection(summary, group);
        fold.open = !!fields?.sections[key].fold.open;
        sections[key] = { fold, count, hint };
        return fold;
      };
      const github = githubRow(p);
      ui.form.replaceChildren(
        make("fieldset", "profile-group", make("legend", "profile-section-head", "Public profile"), display.wrap, ui.month, bio.wrap),
        section("sayings", "Sayings", sayingsHelp, sayings, make("div", "profile-add-row", addSaying, reset), sayingsError),
        section("links", "Accounts & links", github, x, npub.wrap, make("span", "profile-field-label", "Web links"), links, addLink),
        section("tips", "Bitcoin tips", make("p", "profile-help", "Anyone can copy these addresses or scan their QR codes. Mainnet only."), ...tips.map((f) => f.wrap)),
        ui.aside, make("div", "profile-actions", error, discard, review, save));
      fields = { display, bio, github, sayings, addSaying, reset, sayingsError, x, npub, links, addLink, tips, sections, error, save, review, discard, saved, defaults, own: Array.isArray(p.sayings) };
      addSaying.addEventListener("click", () => {
        if (sayings.children.length >= P.SAYINGS_MAX) return;
        const li = sayingRow(""); sayings.append(li); check(); li.querySelector("input").focus();
      });
      reset.addEventListener("click", () => { sayings.replaceChildren(...fields.defaults.map(sayingRow)); fields.own = false; check(); });
      addLink.addEventListener("click", () => {
        if (links.children.length >= P.LINKS_MAX) return;
        const li = linkRow({}); links.append(li); check(); li.querySelector("input").focus();
      });
      for (const f of [display, bio, npub, ...tips]) f.input.addEventListener("input", check);
      discard.addEventListener("click", () => confirmLeave(returnToProfile));
      ui.form.onsubmit = (event) => { event.preventDefault(); submit(); };
      ui.status.textContent = ""; ui.form.hidden = false;
      start = JSON.stringify(body());
      check();
    };
    // What the form holds, as a save sends it: the name only when changed, the sayings only when they are no longer
    // the Ooga's own lines it started from.
    const body = () => {
      const f = fields, out = { revision: profile.revision };
      const name = f.display.input.value.replace(/\s+/g, " ").trim();
      if (name && name !== profile.display) out.display = name;
      out.bio = f.bio.input.value;
      const lines = [...f.sayings.querySelectorAll("input")].map((i) => i.value);
      if (f.own || !same(lines, f.defaults)) out.sayings = lines;
      out.npub = f.npub.input.value;
      out.links = [...f.links.children].map((li) => { const [label, url] = li.querySelectorAll("input"); return { label: label.value, url: url.value }; });
      for (const t of f.tips) out[t.input.name] = t.input.value;
      return out;
    };
    const dirty = () => !!fields && JSON.stringify(body()) !== start;
    const confirmLeave = (leave) => {
      if (fields?.saving) return;
      if (!dirty()) return leave();
      confirmAction("Unsaved changes", "Your edits have not been saved.", "Discard changes", "Keep editing", leave);
    };
    // Each field's word as it is typed: the policy's own reading of the whole form.
    const check = (server) => {
      const input = server instanceof Event ? server.target : null;
      const firstEdit = input && fields.discard.disabled;
      const f = fields, value = body(), { errors } = P.clean(value);
      const all = input || !server ? errors : server;
      const say = (el, input, words) => { el.textContent = words || ""; if (input) input.setAttribute("aria-invalid", words ? "true" : "false"); };
      // A name that was not changed is not judged (an older name may predate the rule).
      say(f.display.error, f.display.input, value.display !== undefined ? all.display : "");
      say(f.bio.error, f.bio.input, all.bio);
      for (const counted of [f.display, f.bio]) {
        const used = counted.input.value.trim().length;
        counted.count.textContent = `${used}/${counted.max}`;
        counted.count.dataset.over = String(used > counted.max);
      }
      [...f.sayings.children].forEach((li, i) => say(li.querySelector(".profile-error"), li.querySelector("input"), all[`sayings.${i}`]));
      say(f.sayingsError, null, all.sayings || "");
      f.addSaying.disabled = f.sayings.children.length >= P.SAYINGS_MAX;
      f.reset.disabled = !value.sayings;
      say(f.npub.error, f.npub.input, all.npub);
      [...f.links.children].forEach((li, i) => {
        const error = li.querySelector(".profile-error"), [label, url] = li.querySelectorAll("input");
        const words = all[`links.${i}`], badLabel = words?.startsWith("Label:");
        (badLabel ? url : label).setAttribute("aria-invalid", "false");
        say(error, badLabel ? label : url, words);
      });
      f.addLink.disabled = f.links.children.length >= P.LINKS_MAX;
      for (const t of f.tips) { say(t.error, t.input, all[t.input.name]); t.qr.disabled = !!all[t.input.name] || !t.input.value.trim(); }
      const bad = Object.keys(all).length > 0;
      const changed = JSON.stringify(value) !== start;
      const lines = value.sayings || f.defaults, methods = TIPS.filter(([key]) => value[key].trim());
      const describe = (section, count, hint) => {
        const issue = bad && section.fold.querySelector(".profile-error:not(:empty)");
        if (issue) hint = issue.textContent;
        if (section.count.textContent !== count) section.count.textContent = count;
        if (section.hint.textContent !== hint) section.hint.textContent = hint;
      };
      describe(f.sections.sayings, `${lines.length} / ${P.SAYINGS_MAX}`, lines[0] || "Add a line for your Ooga to say");
      describe(f.sections.links, `${value.links.length} / ${P.LINKS_MAX} links`, f.x.hidden ? "GitHub, Nostr and websites" : "GitHub, X, Nostr and websites");
      describe(f.sections.tips, `${methods.length} / ${TIPS.length}`, methods.length ? methods.map(([, label]) => label).join(" · ") : "Lightning, on-chain or Silent Payments");
      f.review.hidden = !bad || !ui.form.querySelector('[aria-invalid="true"]');
      f.save.hidden = !f.review.hidden;
      f.save.disabled = bad || f.saving || !changed;
      f.discard.disabled = f.saving || !changed;
      if (changed && !f.saving) f.saved.textContent = "";
      // A newer profile met on saving stays said until the next save, whatever is typed meanwhile.
      if (input || !server) f.error.textContent = f.conflict || "";
      // When the action bar first sticks, keep the field being edited above it.
      if (firstEdit && changed) input.scrollIntoView({ block: "nearest" });
      return !bad;
    };
    const submit = async () => {
      const f = fields;
      if (f.saving || f.save.disabled || !check()) return;
      f.saving = true; ui.back.disabled = f.discard.disabled = f.save.disabled = true; f.saved.textContent = "Saving…";
      f.conflict = f.error.textContent = "";
      // The response replaces the editor. Don't accept keystrokes it would silently overwrite.
      for (const group of ui.form.querySelectorAll("fieldset")) group.disabled = true;
      let answer;
      try { answer = await host.save(body()); } catch { answer = { status: 0 }; }
      if (fields !== f) return;
      for (const group of ui.form.querySelectorAll("fieldset")) group.disabled = false;
      f.saving = ui.back.disabled = false; f.saved.textContent = "";
      if (answer.status === 200 && answer.profile) {
        fill(answer.profile);
        if (host.saved) host.saved(answer.profile);
        if (ui.stacked.matches) {
          returnToProfile();
          ui.status.textContent = "Profile saved.";
        } else {
          openEditor();
          fields.saved.textContent = "Profile saved.";
        }
        if (preview) preview.show(answer.profile.handle, answer.profile.display, answer.profile.equipment || null);
        return;
      }
      if (answer.status === 400 && answer.errors) { check(answer.errors); f.error.textContent = "Some fields need another look."; return; }
      if (answer.status === 409 && answer.profile) {
        fill(answer.profile);
        start = "";
        f.conflict = "This profile changed elsewhere. Save again to replace it with your edits.";
        check();
        return;
      }
      check();
      f.error.textContent = answer.status === 401 ? "Sign in again to save." : answer.status === 403 ? "Only this Ooga's owner can edit it."
        : answer.status === 429 ? "Too many saves. Wait a minute and try again." : "Couldn't save. Try again.";
    };
    const closeDialog = () => {
      if (!dialog || !dialog.open) return;
      dismiss();
      if (qrBox && qrBox.box.open) qrBox.box.close();
      asked++;
      stopDates?.();
      clearEditor();
      ui.body.hidden = false;
      ui.aside.hidden = true; ui.aside.replaceChildren();
      ui.stacked.onchange = null;
      host.closed?.();
      dialog.close();
    };
    // The open profile's Ooga drawn again from the cast as it is now, in the outfit given (undefined keeps its own), and
    // its file's lines shown again where its owner has none.
    const refresh = (who, equipment) => {
      if (!dialog || !dialog.open || !profile || String(who).toLowerCase() !== profile.handle.toLowerCase()) return;
      if (equipment !== undefined) profile = { ...profile, equipment };
      if (!Array.isArray(profile.sayings) || ui.home && githubOf(profile) !== ui.homeLogin) refill();
      if (preview && ui.stage.dataset.state === "ready") preview.show(profile.handle, profile.display, profile.equipment || null, equipment === undefined);
    };

    // `note`: `{ lead, steps: [{ text, actions: [{ label, primary, href, run }] }] }`, shown over the profile; an action
    // with `run` closes the dialog first.
    const showNote = (note) => {
      ui.note.hidden = !note;
      if (!note) { ui.note.replaceChildren(); return; }
      const parts = [];
      if (note.lead) parts.push(make("p", "profile-note-lead", note.lead));
      const steps = make(note.steps && note.steps.length > 1 ? "ol" : "ul", "profile-note-steps");
      for (const step of note.steps || []) {
        const acts = (step.actions || []).map((act) => {
          if (act.href) {
            const a = make("a", act.primary ? "profile-note-act panel-primary" : "profile-note-act", act.label);
            a.href = act.href; a.target = "_blank"; a.rel = "noopener noreferrer";
            return a;
          }
          const b = button(act.primary ? "profile-note-act panel-primary" : "profile-note-act", act.label);
          b.addEventListener("click", () => { closeDialog(); act.run(); });
          return b;
        });
        steps.append(make("li", "", make("p", "profile-note-text", step.text), ...(acts.length ? [make("div", "profile-note-acts", ...acts)] : [])));
      }
      if (steps.children.length) parts.push(steps);
      ui.note.replaceChildren(...parts);
    };

    // `bare` leaves out the profile under the note (a first visit's default Ooga has none).
    const open = async (who, { note = null, title = null, profile: given = null, bare = false, aside = null, showHome = false } = {}) => {
      if (typeof who !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(who)) return false;
      if (!dialog) build();
      dismiss();
      stopDates?.();
      ui.handleLine.before(ui.month);
      const ask = ++asked;
      handle = who; pageTitle = title; pageNote = !!note;
      profile = null;
      clearEditor();
      editing = false;
      ui.back.disabled = false;
      ui.overview.hidden = ui.back.hidden = true;
      ui.main.removeAttribute("data-editing");
      ui.title.textContent = "Ooga profile";
      ui.collection.hidden = true;
      ui.name.textContent = "Loading…"; ui.handleLine.hidden = ui.github.hidden = ui.bio.hidden = true;
      host.home?.node.replaceChildren();
      ui.home = showHome ? host.home : null;
      ui.homeLogin = null;
      ui.sayings.box.hidden = ui.links.box.hidden = ui.tips.box.hidden = true;
      // A new visit starts compact on a phone. Late model and outfit updates leave the reader's choices alone.
      ui.sayings.box.open = false;
      ui.links.box.open = ui.tips.box.open = !ui.stacked.matches;
      ui.status.textContent = "";
      showNote(note);
      ui.body.hidden = bare;
      // Keep the viewer's space while loading, without showing the last player's Ooga.
      ui.stage.hidden = false; ui.stage.dataset.state = "loading"; ui.stageNote.textContent = "";
      // Keep voice controls ahead of long lists, including while the rest of the profile loads.
      if (bare) ui.status.before(ui.aside);
      else ui.links.box.before(ui.aside);
      ui.aside.replaceChildren(...(aside ? [aside] : [])); ui.aside.hidden = !aside;
      ui.stacked.onchange = ui.layout;
      ui.layout();
      if (!dialog.open) dialog.showModal();
      ui.main.scrollTop = ui.look.scrollTop = ui.side.scrollTop = 0;
      const started = performance.now();
      let p = given;
      if (!p) try { p = await host.load(who); } catch { p = null; }
      if (ask !== asked || !dialog.open) return false;
      if (!p) {
        // The player's voice controls can still be used without a public profile.
        ui.name.textContent = "@" + who;
        ui.status.textContent = "Couldn't load this profile.";
        ui.stage.hidden = true; ui.stage.dataset.state = "none";
        return false;
      }
      if (fill(p)) ownerView();
      if (!given) watchDates(who, p, started);
      if (title) ui.title.textContent = title;
      if (note) ui.status.textContent = "";
      showPreview();
      return true;
    };
    return { open, openTips, closeTips, refresh, dirty, confirmAction, close: closeDialog, get node() { return dialog; }, get preview() { return preview; }, get handle() { return handle; }, get profile() { return profile; } };
  };
  BL.characterProfile = { create, qrMark, memberLabel };
})();
