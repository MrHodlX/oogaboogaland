// Oogatron board, ported from rules-without-rulers/oogatron (its jumbotron/data.js + views.js).
// Data baked in as BL.jumbotronData by scripts/jumbotron-data.mjs for the first paint;
// oogatron-live.js may push fresher payloads in through refreshData at runtime.
// jumbotron-data.js is that bake (oogatron schema 3, from /v2/stats), generated and never edited.
//
// The hub board is a cached cabinet with bitmap views: the recent-contributions feed, org totals
// with issue counts, per-repo totals and leaderboards. The totals chart highlights the latest
// reported week. The main rotation shows only org panels. Popup readers show org, combined
// selected-repo, or single-repo panels according to their own filters. Navigation is mounted on
// the frame in cave-sign style: paper-white block chevrons on the side rails page, and one dot per slide on
// the bottom rail (the current one lit) jumps. `tapAt(worldRay)` resolves a tap through the
// cabinet's inverted world matrix, answers `screen` or `rear` for a display so the hub opens the
// shared board dialog (`hud.openBoard`), and pages only from the rails; `prevView`, `goToView` and
// `boardToWorld` do the rest, and any manual change restarts the auto-rotate timer. `canvas`,
// `version`, `index`, `count`, `caption` and `goToView` describe the cabinet. Each floating reader
// owns its canvas and adjusts its column widths independently of the cabinet and other readers.
// `refreshData` accepts a live payload; a stable curved surface samples the repainted canvas, so refreshes
// change one texture revision without rebuilding meshes. Hosted pages can fill the baked recent list from a separate file.
// The bridge side has its own clock and rail controls. Its readers use the same counts and paint routine,
// following Merge Rock's existing feed without touching the front readers or their filters.
//
// Its 5x7 alphabet is jumbotron-font.js's, exported again under `text`.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { box, bevelBox, merge, scopedMap } = BL.models;
  const { createNode, addChild } = BL.scene;
  const { mat4 } = BL.math;

  // Palette extracted from this world's own materials (see oogatron Phase 4).
  const PALETTE = {
    screenBg: "#050808",
    grid: "#131e1d",
    track: "#2a3936",
    text: "#fffdf4",
    dim: "#ceddd8",
    accent: "#ffb34f",
    commits: "#46ff70",
    prs: "#3fd1c5",
    reviews: "#88bcff",
    comments: "#f5c542",
    issues: "#ff7967",
    plank: "#a9773f",
    woodDark: "#5c4425",
    nail: "#3a2a18",
    woodJoint: "#42301a"
  };

  const BASE_W = 240, BOARD_W = BASE_W + 8, BOARD_H = 108;

  const { GLYPH_H, measureText, fitText } = BL.jumbotronFont;
  // Only the in-world displays use the pixel alphabet. Readers keep the same column grid but
  // paint text at higher resolution on a clear canvas so the window supplies a single layer of glass.
  const readerFonts = new WeakMap();
  const readerContext = canvas => {
    const ctx = canvas.getContext("2d");
    readerFonts.set(ctx, getComputedStyle(document.body).getPropertyValue("--ui-font").trim() || "system-ui");
    return ctx;
  };
  const drawText = (ctx, text, x, y, color, scale = 1, align = "left") => {
    const font = readerFonts.get(ctx);
    if (!font) {
      BL.jumbotronFont.drawText(ctx, text, align === "right" ? x - measureText(text, scale) : x, y, color, scale);
      return;
    }
    ctx.font = (y === 3 ? "650 " : "500 ") + 7 * scale + "px " + font;
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    ctx.textAlign = align;
    ctx.fillText(text, x, y + GLYPH_H * scale / 2, measureText(text, scale));
  };

  const normalizeCounts = (counts) => ({
    commits: (counts && counts.commits || 0) | 0, prs: (counts && counts.prs || 0) | 0,
    reviews: (counts && counts.reviews || 0) | 0, issues: (counts && counts.issues || 0) | 0,
    comments: (counts && counts.comments || 0) | 0
  });
  const normalizeWeekly = (weekly) => Array.isArray(weekly)
    ? weekly.map((w) => ({ week: String(w.week), commits: w.commits | 0, prs: w.prs | 0, reviews: w.reviews | 0, issues: w.issues | 0, comments: w.comments | 0 })).sort((a, b) => a.week < b.week ? -1 : 1)
    : [];
  const normalizeBoard = (b) => Array.isArray(b) ? b.map((e) => ({ login: String(e.login), count: e.count | 0 })) : [];
  const normalizeBoards = (lb) => ({
    commits: normalizeBoard(lb && lb.commits), prs: normalizeBoard(lb && lb.prs),
    reviews: normalizeBoard(lb && lb.reviews), comments: normalizeBoard(lb && lb.comments),
    issues: normalizeBoard(lb && lb.issues)
  });
  // Board rows carry GitHub logins; a character maps its login to the in-game name.
  const displayLabel = (c) => c.login.startsWith("email:") ? "anonymous" : BL.characters.displayOfLogin(c.login);

  // Oogatron schema 3 (/v2/stats): org-wide totals/leaderboards, a per-repo
  // breakdown with its own leaderboards and last activity, plus the recent
  // contributions feed.
  const parseStats = (json) => {
    if (typeof json !== "object" || json === null) throw new Error("stats payload is not an object");
    if (!json.meta || json.meta.schema_version !== 3) throw new Error("unsupported stats schema_version");
    if (!Array.isArray(json.repos)) throw new Error("stats repos is not an array");
    if (!Array.isArray(json.contributors)) throw new Error("stats contributors is not an array");
    json = BL.activityRepos.normalizeStats(json);
    const contributors = json.contributors.map((c) => ({ login: String(c.login) }));
    const byLogin = new Map(contributors.map((c) => [c.login, c]));
    const repos = json.repos.map((r) => {
      const weekly = normalizeWeekly(r.weekly);
      return {
        name: String(r.name),
        totals: { contributors: (r.totals && r.totals.contributors || 0) | 0, ...normalizeCounts(r.totals) },
        lastActivityAt: typeof r.last_activity_at === "string" ? r.last_activity_at : null,
        leaderboards: normalizeBoards(r.leaderboards),
        weeklyTotals: weekly.map((w) => ({ week: w.week, total: w.commits + w.prs + w.reviews + w.issues + w.comments }))
      };
    });
    const recent = (Array.isArray(json.recent) ? json.recent : []).map((e) => ({
      login: String(e.login), repo: String(e.repo), type: String(e.type), occurredAt: String(e.occurred_at),
      draft: e.draft === true,
      eventKey: typeof e.event_key === "string" ? e.event_key : JSON.stringify([e.repo, e.login, e.type, e.occurred_at, e.draft === true])
    })).sort(compareRecent);
    // Org-wide weekly series: the repos' weeks summed.
    const weeklyMap = new Map();
    for (const r of repos) {
      for (const w of r.weeklyTotals) {
        let agg = weeklyMap.get(w.week);
        if (!agg) { agg = { week: w.week, total: 0 }; weeklyMap.set(w.week, agg); }
        agg.total += w.total;
      }
    }
    const weeklyTotals = [...weeklyMap.values()].sort((a, b) => a.week < b.week ? -1 : 1);
    return {
      org: String(json.meta.org || ""),
      generatedAt: String(json.meta.generated_at || ""),
      totals: { contributors: json.totals.contributors | 0, ...normalizeCounts(json.totals) },
      leaderboards: normalizeBoards(json.leaderboards),
      repos, recent, contributors, byLogin, weeklyTotals,
      latestWeek: weeklyTotals.length ? weeklyTotals[weeklyTotals.length - 1].week : null
    };
  };

  const clearBoard = (ctx, resolution = 1, width = BOARD_W) => {
    const reader = readerFonts.has(ctx);
    if (reader) resolution = 4;
    if (ctx.canvas.width !== width * resolution) ctx.canvas.width = width * resolution;
    if (ctx.canvas.height !== BOARD_H * resolution) ctx.canvas.height = BOARD_H * resolution;
    ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
    if (reader) {
      ctx.clearRect(0, 0, width, BOARD_H);
      return;
    }
    ctx.fillStyle = PALETTE.screenBg;
    ctx.fillRect(0, 0, width, BOARD_H);
  };
  // Keep both ends of long handles and repository names so shared prefixes stay distinguishable.
  const shortLabel = (text, width) => {
    const fit = fitText(text, width, 1);
    return fit === text ? text : fit.slice(0, -5) + ".." + text.slice(-3);
  };
  const countText = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rightText = (ctx, text, x, y, color, scale = 1) =>
    drawText(ctx, text, x, y, color, scale, "right");
  const emptyBoard = (ctx, text, width = BOARD_W) => drawText(ctx, text, Math.round((width - measureText(text)) / 2), 50, PALETTE.dim);
  const header = (ctx, title, right, color = PALETTE.accent, width = BOARD_W) => {
    ctx.fillStyle = readerFonts.has(ctx) ? "#ffffff0c" : PALETTE.grid;
    ctx.fillRect(0, 0, width, 13);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 2, 13);
    drawText(ctx, title, 6, 3, color);
    if (right) rightText(ctx, right, width - 4, 3, PALETTE.dim);
  };

  // Shared body for the org (Live Wire) and per-repo totals boards:
  // headline counts left, weekly activity sparkline right.
  const renderTotalsBoard = (ctx, scope, totals, weeklyTotals, width) => {
    const resolution = 5, spark = weeklyTotals.slice(-10);
    clearBoard(ctx, resolution, width);
    const week = spark.length ? shortLabel(spark[spark.length - 1].week, 72) : "";
    header(ctx, `${shortLabel(scope, width - 58 - measureText(week))} TOTALS`, week, PALETTE.accent, width);
    const rows = [
      ["PARTICIPANTS", totals.contributors, PALETTE.accent],
      ["COMMITS", totals.commits, PALETTE.commits],
      ["PULL REQUESTS", totals.prs, PALETTE.prs],
      ["REVIEWS", totals.reviews, PALETTE.reviews],
      ["ISSUES", totals.issues, PALETTE.issues],
      ["COMMENTS", totals.comments, PALETTE.comments]
    ];
    // Use the whole width when a contributor filter rules out a weekly series.
    const extra = width - BASE_W, shift = Math.round(extra / 2);
    const edge = spark.length ? 153 + shift : width - 6;
    for (let i = 0; i < rows.length; i++) {
      const [label, value, color] = rows[i], y = 18 + 15 * i, v = countText(value);
      ctx.fillStyle = color;
      ctx.fillRect(4, y, 2, 10);
      const size = Math.min(1.4, Math.floor((51 + shift) * resolution / measureText(v)) / resolution);
      drawText(ctx, label, 10, y + 1, PALETTE.text, 1.2);
      rightText(ctx, v, edge, y + Math.round((10 - 7 * size) / 2), color, size);
    }
    if (spark.length > 0) {
      const peak = Math.max(...spark.map(w => w.total), 1), latest = countText(spark[spark.length - 1].total);
      const x = 165 + shift, span = width - x - 8, step = (span + 3) / 10;
      ctx.fillStyle = readerFonts.has(ctx) ? "#ffffff0c" : PALETTE.grid;
      ctx.fillRect(x - 5, 17, span + 10, 87);
      drawText(ctx, "WEEKLY", x, 22, PALETTE.dim);
      drawText(ctx, "ACTIVITY", x, 32, PALETTE.dim);
      drawText(ctx, latest, x, 44, PALETTE.accent, Math.min(1.6, Math.floor(span * resolution / measureText(latest)) / resolution));
      ctx.fillStyle = PALETTE.track;
      for (let y = 63; y <= 99; y += 12) ctx.fillRect(x, y, span, 1);
      for (let i = 0; i < spark.length; i++) {
        const h = spark[i].total ? Math.max(1, Math.round(spark[i].total / peak * 36)) : 0;
        ctx.fillStyle = i === spark.length - 1 ? PALETTE.accent : PALETTE.prs;
        if (h) ctx.fillRect(width - 6 - (spark.length - i) * step, 99 - h, step - 2, h);
      }
    }
    return false;
  };

  const renderTotals = (ctx, model, params, nowMs, width = BOARD_W) =>
    renderTotalsBoard(ctx, params?.scope === "multi" ? "MULTI" : model.filtered ? "FILTERED"
      : (model.org || "OOGABOOGAX").toUpperCase(), model.totals, model.weeklyTotals, width);

  const renderRepo = (ctx, model, params, nowMs, width = BOARD_W) => {
    const repo = model.repos.find((r) => r.name === (params && params.name)) || model.repos[0];
    if (!repo) {
      clearBoard(ctx, 1, width);
      emptyBoard(ctx, "NO REPOS", width);
      return false;
    }
    return renderTotalsBoard(ctx, repo.name.toUpperCase(), repo.totals, repo.weeklyTotals, width);
  };

  const renderLeaderboard = (ctx, model, params, nowMs, width = BOARD_W) => {
    const type = params && params.type || "commits";
    // Without a repo param the board uses the current org or multi-repo aggregate.
    const repo = params && params.repo ? model.repos.find((r) => r.name === params.repo) : null;
    const board = (repo ? repo.leaderboards : model.leaderboards)[type] || [];
    const color = PALETTE[type] || PALETTE.accent;
    clearBoard(ctx, 1, width);
    const scope = repo ? repo.name : params?.scope === "multi" ? "MULTI" : model.filtered ? "FILTERED" : model.org;
    header(ctx, `TOP ${type.toUpperCase()}`, shortLabel(scope.toUpperCase(), 128 + width - BASE_W), color, width);
    const top = board.slice(0, 7);
    if (!top.length) emptyBoard(ctx, "NO ACTIVITY", width);
    const maxV = Math.max(...top.map((e) => e.count), 1);
    const barX = 119 + Math.round((width - BASE_W) / 2), barMax = width - barX - 10 - Math.max(29, measureText(countText(maxV)));
    top.forEach((e, i) => {
      const c = model.byLogin.get(e.login), y = 18 + i * 13;
      const name = displayLabel(c || e);
      const label = shortLabel(readerFonts.has(ctx) ? name : name.toUpperCase(), barX - 22);
      ctx.fillStyle = i === 0 ? color : PALETTE.grid;
      ctx.fillRect(3, y - 2, 11, 11);
      drawText(ctx, String(i + 1), 6, y, i === 0 ? PALETTE.screenBg : PALETTE.dim);
      drawText(ctx, label, 18, y, PALETTE.text);
      ctx.fillStyle = PALETTE.track;
      ctx.fillRect(barX, y + 1, barMax, 5);
      ctx.fillStyle = color;
      if (e.count) ctx.fillRect(barX, y + 1, Math.max(1, Math.round(e.count / maxV * barMax)), 5);
      rightText(ctx, countText(e.count), width - 4, y, color);
    });
    return false;
  };

  const TYPE_COLOR = { commit: "commits", pr: "prs", review: "reviews", merge: "accent", issue: "issues", comment: "comments" };
  const RECENT_TYPES = ["commit", "pr", "review", "merge", "issue", "comment"];
  const ROLLUP_RANK = { merge: 0, pr: 1, commit: 2, review: 3, issue: 4, comment: 5 };
  const compareRecent = (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)
    || (ROLLUP_RANK[a.type] ?? 6) - (ROLLUP_RANK[b.type] ?? 6)
    || (a.eventKey < b.eventKey ? -1 : a.eventKey > b.eventKey ? 1 : 0);
  const rollupRecent = (rows) => {
    const groups = new Map(), rolled = [];
    for (const row of rows) {
      const stamp = Date.parse(row.occurredAt);
      const key = `${row.login}\0${row.repo}`;
      let group = groups.get(key);
      if (!group || !Number.isFinite(stamp) || !Number.isFinite(group.rollupStamp)
          || group.rollupStamp - stamp >= 60000) {
        group = { ...row, rolledCount: 1, rollupStamp: stamp };
        groups.set(key, group);
        rolled.push(group);
        continue;
      }
      group.rolledCount++;
      if (stamp > Date.parse(group.occurredAt)) group.occurredAt = row.occurredAt;
      const rank = ROLLUP_RANK[row.type] ?? 6, previous = ROLLUP_RANK[group.type] ?? 6;
      if (rank < previous || rank === previous && group.draft && !row.draft) {
        group.type = row.type;
        group.draft = row.draft;
      }
    }
    rolled.sort(compareRecent);
    return rolled;
  };
  // Short relative age for the recent feed, against wall-clock now.
  const recentAge = (at, nowMs) => {
    const ms = nowMs - at;
    if (!Number.isFinite(ms) || ms < 0) return "NOW";
    const minutes = Math.floor(ms / 60000);
    if (!minutes) return "NOW";
    if (minutes < 60) return `${minutes}M`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}H`;
    return `${Math.floor(hours / 24)}D`;
  };

  // The latest ten matching events, newest first, with no age cutoff.
  // Readers filter the complete history before this display limit is applied.
  const renderRecent = (ctx, model, params, nowMs, width = BOARD_W) => {
    clearBoard(ctx, 1, width);
    // In a single-repo reader, name the project once and give that column to the handles.
    const extra = width - BOARD_W, repo = params?.repo, reader = readerFonts.has(ctx);
    // Reserve the extra eight columns for 13-character handles on the fixed display.
    const repoX = 87 + Math.round(extra / 2), typeX = 171 + extra;
    // Center the heading over a three-character slot. Shorter ages end on the same edge as 10M.
    const ageRight = width - 6, ageWidth = 16;
    if (reader) {
      header(ctx, "Recent", "", PALETTE.accent, width);
      drawText(ctx, "Age", ageRight - ageWidth / 2, 3, PALETTE.dim, 1, "center");
      if (repo) rightText(ctx, shortLabel(repo, 59 + extra), typeX - 5, 3, PALETTE.dim);
      else drawText(ctx, params?.multi ? "Multi repo" : "Repository", repoX, 3, PALETTE.dim);
      drawText(ctx, "Action", typeX, 3, PALETTE.dim);
    } else {
      header(ctx, "RECENT", "AGE", PALETTE.accent, width);
      drawText(ctx, "REPOSITORY", repoX, 3, PALETTE.dim);
      drawText(ctx, "ACTION", typeX, 3, PALETTE.dim);
    }
    const rows = params?.rows || model.recent;
    if (!rows.length) {
      emptyBoard(ctx, "NO ACTIVITY", width);
      return false;
    }
    // Keep the ten-row spacing so shorter lists stay at the top.
    const step = (BOARD_H - 4 - GLYPH_H - 16) / 9;
    for (let i = 0; i < 10 && i < rows.length; i++) {
      const e = rows[i], y = Math.round(16 + i * step);
      // A draft PR reads muted: it is announced, not landed.
      const draft = e.type === "pr" && e.draft && !(e.rolledCount > 1);
      const color = draft ? PALETTE.dim : PALETTE[TYPE_COLOR[e.type]] || PALETTE.accent;
      if (i % 2) {
        ctx.fillStyle = readerFonts.has(ctx) ? "#ffffff0c" : PALETTE.grid;
        ctx.fillRect(0, y - 1, width, 9);
      }
      const name = displayLabel(e);
      drawText(ctx, shortLabel(reader ? name : name.toUpperCase(), repo ? typeX - 12 : repoX - 7), 6, y, PALETTE.text);
      if (!repo) drawText(ctx, shortLabel(reader ? e.repo : e.repo.toUpperCase(), typeX - repoX - 7), repoX, y, PALETTE.dim);
      const age = recentAge(Date.parse(e.occurredAt), nowMs);
      const ageX = reader ? ageRight - Math.max(ageWidth, measureText(age)) : width - 4 - measureText(age);
      const label = draft ? "DRAFT PR" : e.type.toUpperCase() + (e.rolledCount > 1 ? "+" : "");
      const scale = Math.min(1, (ageX - typeX - 3) / measureText(label));
      drawText(ctx, label, typeX, y + (GLYPH_H * (1 - scale)) / 2, color, scale);
      if (reader) rightText(ctx, age, ageRight, y, PALETTE.dim);
      else drawText(ctx, age, ageX, y, PALETTE.dim, 1);
    }
    return false;
  };

  const VIEWS = { recent: renderRecent, totals: renderTotals, repo: renderRepo, leaderboard: renderLeaderboard };
  const SW = 20 / 9, SH = 1, BORDER = 0.16, DEPTH = 0.14, FRAME_D = 0.3;
  // Enlarge the visible opening on both faces. The rails, cap, controls,
  // fasteners and legs keep their original dimensions in cabinet space.
  const RAIL = (SH + 2 * BORDER) / 7.5, SCREEN_SCALE = 1.5;
  const OPEN_X = (SW / 2 + BORDER - RAIL) * SCREEN_SCALE * BOARD_W / BASE_W, OPEN_Y = (SH / 2 + BORDER - RAIL) * SCREEN_SCALE;
  const OUTER_W = 2 * (OPEN_X + RAIL), OUTER_H = 2 * (OPEN_Y + RAIL);
  const FX = 2 * OPEN_X / SW, FY = 2 * OPEN_Y / SH;
  const CAP = 0.12, TOP = OUTER_H / 2 + CAP;
  const DROP = OUTER_H / 2 + 0.336, POST_BURY = 0.25;
  const CURVE_HALF = (OUTER_W + 0.2) / 2, CURVE_SAG = 0.07, CURVE_STEP = CURVE_HALF / 6;
  const curveOffset = (x, curved) => curved ? CURVE_SAG * (x / CURVE_HALF) ** 2 : 0;
  const FRAME_Z = 0.02 + DEPTH / 2 - FRAME_D / 2;
  // The curved cabinet's front in its own space, for tracing it: half its width, its foot and its cap, and how far forward it is at `x`.
  const FACE = { x: OUTER_W / 2, bottom: -OUTER_H / 2, top: TOP, front: (x) => 0.02 + DEPTH / 2 + curveOffset(x, true) };
  const cabinetGeometry = (drop) => {
    const outerW = OUTER_W, outerH = OUTER_H;
    const t = RAIL;
    // Rails sit forward of the backing, never flush: coplanar faces make the board sparkle from either side.
    // The rails' faces stay where the chrome and the tap plane expect them (z = 0.02 + DEPTH / 2); the timber
    // grows backwards to FRAME_D, so the cabinet reads as thick bevelled wood like the island's signs.
    const fz = FRAME_Z;
    const parts = [
      // Backing is 0.024 narrower than the rails (0.012 a side): matching their extent flickers coplanar seams.
      // Recess the backing equally between both sets of controls, inside the bevelled rails.
      box({ w: outerW - 0.024, h: outerH - 0.024, d: 0.16, color: PALETTE.plank, offset: { z: fz } }),
      bevelBox({ w: outerW - 0.008, h: t, d: FRAME_D, color: PALETTE.woodDark, offset: { y: outerH / 2 - t / 2, z: fz } }),
      bevelBox({ w: outerW - 0.008, h: t, d: FRAME_D, color: PALETTE.woodDark, offset: { y: -(outerH / 2 - t / 2), z: fz } }),
      // Side rails a clear 0.02 shallower front and back than the top and bottom ones they overlap at the corners.
      bevelBox({ w: t, h: outerH - 0.008, d: FRAME_D - 0.04, color: PALETTE.woodDark, bevel: 0.022, offset: { x: outerW / 2 - t / 2, z: fz } }),
      bevelBox({ w: t, h: outerH - 0.008, d: FRAME_D - 0.04, color: PALETTE.woodDark, bevel: 0.022, offset: { x: -(outerW / 2 - t / 2), z: fz } }),
      // A thick cap plank along the top, overhanging the frame like a sign's header.
      bevelBox({ w: outerW + 0.2, h: CAP, d: FRAME_D + 0.08, color: PALETTE.plank, offset: { y: outerH / 2 + CAP / 2, z: fz } })
    ];
    // No thin strips: edge-on they fall below a pixel and sparkle against the screen. Depth comes from chunky parts.
    const nx = outerW / 2 - t / 2, ny = outerH / 2 - t / 2;
    for (const side of [-1, 1]) for (const [px, py] of [[-nx, ny], [nx, ny], [-nx, -ny], [nx, -ny]]) {
      parts.push(box({ w: 0.1, h: 0.1, d: 0.014, color: PALETTE.woodJoint, offset: { x: px, y: py, z: fz + side * (FRAME_D / 2 + 0.005) } }));
      parts.push(box({ w: 0.07, h: 0.07, d: 0.028, color: PALETTE.nail, offset: { x: px, y: py, z: fz + side * (FRAME_D / 2 + 0.022) } }));
    }
    const legX = SW / 2 - 0.18, bottom = -outerH / 2;
    for (const sx of [-legX, legX]) {
      // Overlap the lower rail and bury the feet in the uneven rim.
      const postH = bottom + 0.015 + drop + POST_BURY;
      parts.push(bevelBox({ w: 0.2, h: postH, d: 0.2, color: PALETTE.woodDark, offset: { x: sx, y: bottom + 0.015 - postH / 2, z: fz } }));
    }
    return merge(...parts);
  };
  // Clip only the long timber faces into shallow strips before bending them; short joints and posts keep their shape.
  const curvedCabinetGeometry = (source) => {
    const geo = { verts: [], faces: [], lines: [] }, verts = source.verts;
    const clip = (points, edge, above) => {
      const out = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        const insideA = above ? a[0] >= edge : a[0] <= edge;
        const insideB = above ? b[0] >= edge : b[0] <= edge;
        if (insideA) out.push(a);
        if (insideA !== insideB) {
          const t = (edge - a[0]) / (b[0] - a[0]);
          out.push([edge, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
        }
      }
      return out;
    };
    const append = (points, face) => {
      if (points.length < 3) return;
      const indices = [];
      for (const p of points) {
        indices.push(geo.verts.length / 3);
        geo.verts.push(p[0], p[1], p[2] + curveOffset(p[0], true));
      }
      geo.faces.push({ ...face, i: indices });
    };
    for (const face of source.faces) {
      const points = face.i.map((index) => [verts[index * 3], verts[index * 3 + 1], verts[index * 3 + 2]]);
      let min = Infinity, max = -Infinity;
      for (const p of points) { min = Math.min(min, p[0]); max = Math.max(max, p[0]); }
      if (max - min <= CURVE_STEP) { append(points, face); continue; }
      for (let i = 0; i < 12; i++) {
        const left = -CURVE_HALF + i * CURVE_STEP, right = left + CURVE_STEP;
        if (right <= min || left >= max) continue;
        append(clip(clip(points, left, true), right, false), face);
      }
    }
    return geo;
  };
  const cabinets = scopedMap();
  const cabinet = (drop, curved) => {
    const key = `${curved}/${drop}`;
    if (!cabinets.has(key)) {
      const frame = cabinetGeometry(drop);
      cabinets.set(key, curved ? curvedCabinetGeometry(frame) : frame);
    }
    return cabinets.get(key);
  };

  // The opaque display sits just behind the rails.
  const SCREEN_Z = 0.053;

  const pushQuad = (geo, x0, x1, y0, y1, z, color, emissive, curved = false, fit = 1) => {
    const steps = curved ? Math.max(1, Math.ceil((x1 - x0) / CURVE_STEP)) : 1;
    for (let i = 0; i < steps; i++) {
      const left = x0 + (x1 - x0) * i / steps, right = x0 + (x1 - x0) * (i + 1) / steps;
      const base = geo.verts.length / 3, zl = z + curveOffset(left * fit, curved), zr = z + curveOffset(right * fit, curved);
      geo.verts.push(left, y0, zl, right, y0, zr, right, y1, zr, left, y1, zl);
      geo.faces.push({ i: [base, base + 1, base + 2, base + 3], color, emissive });
    }
  };

  // A board's picture at the size the world shows it. It is made the first time a renderer reads it, and painted again
  // only when one reads it after a change, so a board nobody can see holds no canvas and repaints nothing.
  const RESOLUTION = 5;
  const worldPicture = (paint) => {
    let canvas = null, ctx = null, stale = true;
    return {
      get canvas() {
        if (!canvas) {
          canvas = document.createElement("canvas");
          canvas.width = BOARD_W * RESOLUTION; canvas.height = BOARD_H * RESOLUTION;
          ctx = canvas.getContext("2d", { alpha: false });
        }
        if (stale) { stale = false; paint(ctx); }
        return canvas;
      },
      change() { stale = true; },
      dispose() { stale = false; if (canvas) canvas.width = canvas.height = 0; }
    };
  };
  const screenGeometryFrom = (picture, curved) => {
    const geo = { verts: [], faces: [], lines: [], castShadow: false };
    pushQuad(geo, -SW / 2, SW / 2, -SH / 2, SH / 2, SCREEN_Z, [255, 255, 255], 1, curved, FX);
    geo.imageSurface = { get canvas() { return picture.canvas; }, version: 0, rect: [-SW / 2, -SH / 2, SW, SH], pixelScreen: true, tessellated: curved };
    return geo;
  };

  // ---- Frame-mounted navigation chrome -------------------------------------
  // Paper-white square-pixel arrows painted flat on the side rails. Circular indicators on the bottom rail use
  // the popup's dark stone and orange selection colours. Small clearance above the wood avoids coplanar flicker.
  const CHROME_WHITE = [243, 239, 228];
  const DOT_DARK = [38, 33, 28], DOT_ORANGE = [255, 179, 79];
  const CHROME_CELL = 0.031, CHROME_PIXEL = 0.03;
  const ARROW_Z = 0.074, DOT_Z = 0.1;
  const RAIL_X = OUTER_W / 2 - RAIL / 2, RAIL_Y = OUTER_H / 2 - RAIL / 2;
  // 4x7 chevrons, rows top-first; mirrored for the right rail.
  const ARROW_LEFT = ["0001", "0010", "0100", "1000", "0100", "0010", "0001"];
  const ARROW_RIGHT = ARROW_LEFT.map((row) => [...row].reverse().join(""));
  const pushBlock = (geo, cx, cy, size, z, color, emissive, curved) => {
    pushQuad(geo, cx - size / 2, cx + size / 2, cy - size / 2, cy + size / 2, z, color, emissive, curved);
  };
  const pushArrow = (geo, rows, cx, curved) => {
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] !== "1") continue;
        const x = cx + (c - (rows[r].length - 1) / 2) * CHROME_CELL;
        const y = ((rows.length - 1) / 2 - r) * CHROME_CELL;
        pushBlock(geo, x, y, CHROME_PIXEL, ARROW_Z, CHROME_WHITE, 0.25, curved);
      }
    }
  };
  const pushDot = (geo, cx, cy, color, emissive, curved) => {
    // Size marks the active page even when the orange is hard to distinguish.
    const base = geo.verts.length / 3, indices = [], radius = emissive ? 0.041 : 0.028;
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      const x = cx + Math.cos(angle) * radius;
      geo.verts.push(x, cy + Math.sin(angle) * radius, DOT_Z + curveOffset(x, curved));
      indices.push(base + i);
    }
    geo.faces.push({ i: indices, color, emissive });
  };
  // The dot row's geometry and hit-test share this layout; pitch shrinks so
  // the row stays clear of the corner joint plates however long the cycle.
  const dotLayout = (n) => {
    const pitch = Math.max(0.07, Math.min(0.15, (OUTER_W - 0.8) / Math.max(1, n)));
    return { pitch, x0: -((n - 1) * pitch) / 2 };
  };
  const chromeGeometryFrom = (count, current, curved) => {
    const geo = { verts: [], faces: [], lines: [] };
    pushArrow(geo, ARROW_LEFT, -RAIL_X, curved);
    pushArrow(geo, ARROW_RIGHT, RAIL_X, curved);
    const { pitch, x0 } = dotLayout(count);
    for (let i = 0; i < count; i++) {
      const lit = i === current;
      pushDot(geo, x0 + i * pitch, -RAIL_Y, lit ? DOT_ORANGE : DOT_DARK, lit ? 0.9 : 0, curved);
    }
    geo.castShadow = false;
    return geo;
  };

  // Mirror the face through the cabinet centre. Reverse the bend in rear-local space
  // while keeping the same relief between the screen, arrows, dots and rails.
  const REAR_Z = 2 * FRAME_Z - SCREEN_Z;
  const bendRear = (geometry, curved, fit) => {
    const v = geometry.verts;
    for (let i = 0; i < v.length; i += 3) v[i + 2] -= SCREEN_Z + 2 * curveOffset(v[i] * fit, curved);
  };
  const mountChrome = (parent, curved, rear) => {
    // The navigation chrome lives on the wood frame, unscaled cabinet space.
    const chromeNode = createNode({ geometry: null });
    addChild(parent, chromeNode);
    let chromeCount = -1, chromeCurrent = -1;
    const chromeVariants = [];
    const releaseChrome = (renderer) => {
      for (let i = 0; i < chromeVariants.length; i++) {
        if (renderer?.releaseGeometry) renderer.releaseGeometry(chromeVariants[i]);
        chromeNode.children[i].geometry = null;
      }
      chromeVariants.length = chromeNode.children.length = 0;
      chromeNode.geometry = null; chromeCount = chromeCurrent = -1;
    };
    const refreshChrome = (renderer, count, current) => {
      if (count !== chromeCount) {
        releaseChrome(renderer);
        for (let i = 0; i < count; i++) {
          const geometry = chromeGeometryFrom(count, i, curved);
          if (rear) bendRear(geometry, curved, 1);
          chromeVariants.push(geometry);
          // Ownership only: hidden alternatives stay live through scene parking and GPU pruning.
          addChild(chromeNode, createNode({ geometry, visible: false }));
        }
        chromeCount = count;
      }
      // Prepare once, and idempotently again after a context restore or a scene's GPU pruning. Cycling must never
      // create/delete buffers in a settled frame; the curved variants keep their authored normals.
      if (renderer?.prepareGeometry) for (let i = 0; i < chromeVariants.length; i++) renderer.prepareGeometry(chromeVariants[i]);
      if (current === chromeCurrent) return;
      chromeCurrent = current;
      chromeNode.geometry = chromeVariants[current];
    };
    return { refresh: refreshChrome, release: releaseChrome };
  };

  // One latest merge per repository. Count lit repositories, never infer a PR total from the feed.
  const mergeRockBoard = (parent, curved) => {
    const { REPOS, SECTIONS } = BL.repoIslandData, { state, RECENT } = BL.repoFeed;
    const sections = SECTIONS.map(s => ({ name: s.name.toUpperCase(), color: BL.repoIslandModels.STYLES[s.id].paints[0], total: 0, lit: 0 }));
    const projects = REPOS.map((repo, i) => {
      const section = sections[SECTIONS.findIndex(s => s.id === repo.section)];
      section.total++;
      return { name: repo.name.toUpperCase(), entry: state.repos[i], section };
    });
    const picture = worldPicture(ctx => drawPage(ctx, board.index, BOARD_W));
    const root = createNode({ position: { x: 0, y: 0, z: REAR_Z }, rotation: { x: 0, y: Math.PI, z: 0 } });
    const geometry = screenGeometryFrom(picture, curved);
    bendRear(geometry, curved, FX);
    const screen = createNode({ geometry, scale: { x: FX, y: FY, z: 1 } });
    addChild(root, screen);
    addChild(parent, root);
    const chrome = mountChrome(root, curved, true);
    const limit = 7, pages = Math.ceil(sections.length / limit), latest = new Array(limit);
    const cool = PALETTE.prs, warm = PALETTE.accent;
    let lit = 0, active = 0, newest = 0, minute = -1, boundary = Infinity, version = -1, status = "", last = 0, switched = 0, interval = 0;
    const tally = now => {
      lit = active = newest = 0;
      boundary = Infinity;
      for (const section of sections) section.lit = 0;
      for (const project of projects) {
        const at = project.entry.changedAt;
        if (!at || now - at >= RECENT) continue;
        if (now < at) { boundary = Math.min(boundary, at); continue; }
        boundary = Math.min(boundary, at + RECENT);
        lit++;
        if (++project.section.lit === 1) active++;
        // Keep just the visible rows in time order, breaking ties in catalog order.
        let i = newest;
        while (i && latest[i - 1].entry.changedAt < at) {
          if (i < limit) latest[i] = latest[i - 1];
          i--;
        }
        if (i < limit) latest[i] = project;
        if (newest < limit) newest++;
      }
    };
    const metric = (ctx, label, x, count, total, color, span) => {
      drawText(ctx, label, x, 20, PALETTE.dim);
      drawText(ctx, (state.read ? count : "--") + "/" + total, x, 34, color, 2.5);
      ctx.fillStyle = PALETTE.track;
      ctx.fillRect(x, 59, span, 4);
      ctx.fillStyle = color;
      if (count) ctx.fillRect(x, 59, Math.max(1, Math.round(span * count / total)), 4);
    };
    const pageTitle = page => page === 0 ? "MERGE ROCK" : page === 1 ? "LATEST MERGES" : "LIT BY SECTION " + (page - 1) + "/" + pages;
    const drawPage = (ctx, page, width) => {
      const extra = width - BASE_W, half = Math.round(extra / 2);
      clearBoard(ctx, RESOLUTION, width);
      header(ctx, pageTitle(page), status || "LAST 24H", warm, width);
      const unavailable = status === "LOADING" ? "WAITING FOR MERGE DATA" : "MERGE DATA UNAVAILABLE";
      if (!page) {
        metric(ctx, "LIT REPOS", 6, lit, projects.length, PALETTE.commits, 108 + half);
        metric(ctx, "ACTIVE SECTIONS", 126 + half, active, sections.length, cool, 108 + half);
        if (!state.read) drawText(ctx, unavailable, 6, 83, PALETTE.dim);
        else if (newest) {
          drawText(ctx, "LATEST MERGE", 6, 73, PALETTE.dim);
          drawText(ctx, shortLabel(latest[0].name, 128 + extra), 6, 87, PALETTE.text, 1.5);
          rightText(ctx, recentAge(latest[0].entry.changedAt, minute), width - 6, 87, warm, 1.5);
        } else drawText(ctx, "NO MERGES IN THE LAST 24H", 6, 83, PALETTE.dim);
      } else if (page === 1) {
        if (!newest) emptyBoard(ctx, state.read ? "NO MERGES IN THE LAST 24H" : unavailable, width);
        for (let i = 0; i < newest; i++) {
          const { name, section, entry } = latest[i], y = 18 + i * 13;
          const pr = "PR " + entry.number;
          ctx.fillStyle = section.color;
          ctx.fillRect(4, y - 1, 4, 9);
          drawText(ctx, shortLabel(name, 190 + extra - measureText(pr)), 12, y, PALETTE.text);
          rightText(ctx, pr, width - 33, y, cool);
          rightText(ctx, recentAge(entry.changedAt, minute), width - 4, y, warm);
        }
      } else {
        const start = (page - 2) * limit;
        for (let i = 0; i < limit && start + i < sections.length; i++) {
          const s = sections[start + i], y = 18 + i * 13;
          ctx.fillStyle = s.color;
          ctx.fillRect(4, y - 1, 4, 9);
          drawText(ctx, s.name, 12, y, s.lit ? PALETTE.text : PALETTE.dim);
          ctx.fillStyle = PALETTE.track;
          ctx.fillRect(125 + half, y + 1, 74 + half, 5);
          ctx.fillStyle = cool;
          ctx.fillRect(125 + half, y + 1, Math.round((74 + half) * s.lit / s.total), 5);
          rightText(ctx, (state.read ? s.lit : "--") + "/" + s.total, width - 4, y, s.lit ? warm : PALETTE.dim);
        }
      }
    };
    const paint = () => {
      picture.change();
      board.version = ++geometry.imageSurface.version;
    };
    const board = {
      floating: true, get canvas() { return picture.canvas; }, count: 2 + pages, index: 0, version: 0, paused: false,
      createReader(saved) {
        const canvas = document.createElement("canvas"), context = readerContext(canvas);
        const page = saved?.screen.params.page ?? board.index;
        let width = BOARD_W, seen = -1, at = last;
        const view = { name: "merge", params: { page: Math.max(0, Math.min(page, board.count - 1)) } };
        return {
          title: "Team Bitcoin", floating: true, canvas, count: board.count, view, version: 0, paused: saved?.paused ?? false,
          get index() { return view.params.page; },
          get caption() { return pageTitle(this.index); },
          pageCaption: pageTitle,
          setPaused(value) { this.paused = value; at = last; },
          go(i) { view.params.page = i; seen = -1; at = last; },
          setAspect(factor) {
            const next = Math.round(BOARD_W * factor);
            if (width === next) return false;
            width = next; seen = -1;
            return true;
          },
          update() {
            if (state.read && !this.paused && interval > 0 && last - at >= interval) this.go((this.index + 1) % board.count);
            if (seen === board.version) return;
            drawPage(context, this.index, width);
            seen = board.version;
            this.version++;
          },
          dispose() { canvas.width = canvas.height = 0; }
        };
      },
      setPaused(value) { board.paused = value; switched = last; },
      go(i) { board.index = i; switched = last; paint(); },
      tick(renderer, elapsed, cycle, now, minuteAt) {
        last = elapsed; interval = cycle;
        const offline = !state.enabled || !state.supported || state.lastError;
        const label = state.read ? offline ? "LAST KNOWN" : "" : offline ? "OFFLINE" : "LOADING";
        const recount = state.version !== version || now >= boundary || minuteAt < minute;
        const changed = recount || status !== label || (board.index < 2 && newest && minute !== minuteAt);
        if (version < 0 || !state.read || status === "LOADING" || status === "OFFLINE") switched = elapsed;
        status = label; version = state.version; minute = minuteAt;
        if (recount) tally(now);
        if (state.read && !board.paused && cycle > 0 && elapsed - switched >= cycle) board.go((board.index + 1) % board.count);
        else if (changed) paint();
        chrome.refresh(renderer, board.count, board.index);
      },
      dispose(renderer) {
        chrome.release(renderer);
        renderer?.releaseGeometry?.(geometry);
        screen.geometry = null;
        picture.dispose();
      }
    };
    return board;
  };

  const create = ({ data, position = { x: 0, y: 0, z: 0 }, ry = 0, scale = 1, width = 1, curved = false, drop = DROP } = {}) => {
    const canvas = document.createElement("canvas");
    canvas.width = BOARD_W;
    canvas.height = BOARD_H;
    // Popup readers and the pixel-content regression inspect this opaque public board canvas.
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    const picture = worldPicture(world => {
      world.imageSmoothingEnabled = false;
      world.drawImage(canvas, 0, 0, world.canvas.width, world.canvas.height);
    });

    let model = null;
    try {
      model = parseStats(data);
    } catch (e) {
      model = null; // Bad data leaves model null (awaiting screen); the island must not break.
    }

    let view = { name: "recent", params: undefined };
    let cycleIndex = 0;
    let rotateEvery = 8;
    let paused = false;
    let lastElapsed = 0;
    let lastSwitchAt = 0;
    let resetRotation = false;
    let dirty = true;
    // All canvases use one minute-aligned age sample, even when painted at different times or paused on Recent.
    let recentNow = Math.floor(Date.now() / 60000) * 60000;
    // World->local for board taps, cached: the cabinet never moves once placed.
    const tapInverse = new Float32Array(16);
    let tapInverseValid = false;
    const TAP_P = [0, 0, 0], TAP_D = [0, 0, 0];
    const TAP_HIT = { bx: 0, by: 0, lx: 0, ly: 0, t: 0, rear: false };

    // The island board and unfiltered readers show org pages. A filtered reader
    // shows either one repo or the combined selection, never both scopes.
    const BOARD_TYPES = ["commits", "prs", "reviews", "comments", "issues"];
    const BOARD_EVENT_TYPES = { commits: "commit", prs: "pr", reviews: "review", comments: "comment", issues: "issue" };
    const buildCycle = (source = model, filtered = false, repoFilter = null) => {
      const types = source?.boardTypes || BOARD_TYPES;
      const repo = repoFilter !== null && source?.repos.length === 1 ? source.repos[0] : null;
      const multi = repoFilter !== null && source?.repos.length > 1;
      const c = [{ name: "recent", params: repo ? { repo: repo.name } : multi ? { scope: "multi" } : undefined }];
      if (repoFilter !== null && !repo && !multi) return c;
      if (repo) {
        if (!source?.typeFiltered) c.push({ name: "repo", params: { name: repo.name } });
        for (const type of types) {
          if (filtered && !repo.leaderboards[type].length) continue;
          c.push({ name: "leaderboard", params: { type, repo: repo.name } });
        }
      } else {
        if (!source?.typeFiltered) c.push({ name: "totals", params: multi ? { scope: "multi" } : undefined });
        for (const type of types) {
          if (filtered && !source.leaderboards[type].length) continue;
          c.push({ name: "leaderboard", params: multi ? { type, scope: "multi" } : { type } });
        }
      }
      return c;
    };
    let cycleViews = buildCycle(model);
    const cycle = () => cycleViews;

    // Build a reader's projection only on a filter edit or a new feed, never per frame.
    const filteredModel = (source, filters) => {
      if (!source || filters.repos === null && filters.users === null && filters.types === null) return source;
      const users = filters.users === null ? null : new Set(filters.users);
      const repos = filters.repos === null ? null : new Set(filters.repos);
      const types = filters.types === null ? null : new Set(filters.types);
      const pickBoards = (boards) => Object.fromEntries(BOARD_TYPES.map((type) =>
        [type, users ? boards[type].filter((row) => users.has(row.login)) : boards[type]]));
      const totalsOf = (boards) => {
        const logins = new Set(), totals = { contributors: 0 };
        for (const type of BOARD_TYPES) {
          totals[type] = 0;
          for (const row of boards[type]) { totals[type] += row.count; logins.add(row.login); }
        }
        totals.contributors = logins.size;
        return totals;
      };
      const selectedRepos = source.repos.filter((repo) => !repos || repos.has(repo.name)).map((repo) => {
        const leaderboards = pickBoards(repo.leaderboards);
        return { ...repo, leaderboards, totals: users ? totalsOf(leaderboards) : repo.totals,
          // The feed has no per-user weekly history; don't show other users' history.
          weeklyTotals: users ? [] : repo.weeklyTotals };
      });
      let leaderboards = pickBoards(source.leaderboards), totals = users ? totalsOf(leaderboards) : source.totals;
      let weeklyTotals = users ? [] : source.weeklyTotals;
      if (repos) {
        leaderboards = {};
        for (const type of BOARD_TYPES) {
          const counts = new Map();
          for (const repo of selectedRepos) for (const row of repo.leaderboards[type]) {
            counts.set(row.login, (counts.get(row.login) || 0) + row.count);
          }
          leaderboards[type] = [...counts].map(([login, count]) => ({ login, count }))
            .sort((a, b) => b.count - a.count || a.login.localeCompare(b.login));
        }
        totals = totalsOf(leaderboards);
        if (!users) for (const type of BOARD_TYPES) totals[type] = selectedRepos.reduce((sum, repo) => sum + repo.totals[type], 0);
        const weeks = new Map();
        for (const repo of selectedRepos) for (const week of repo.weeklyTotals) weeks.set(week.week, (weeks.get(week.week) || 0) + week.total);
        weeklyTotals = [...weeks].map(([week, total]) => ({ week, total })).sort((a, b) => a.week < b.week ? -1 : a.week > b.week ? 1 : 0);
      }
      const boardTypes = types === null ? null : BOARD_TYPES.filter((type) => types.has(BOARD_EVENT_TYPES[type]));
      return { ...source, filtered: true, typeFiltered: types !== null, boardTypes, repos: selectedRepos, leaderboards, totals, weeklyTotals,
        recent: source.recent.filter((row) => (!repos || repos.has(row.repo)) && (!users || users.has(row.login)) && (!types || types.has(row.type))) };
    };

    // A line of the hub's own over every page of the front board (new-year.js), until it is taken down with null.
    let notice = null;
    const renderBoard = (target) => {
      if (notice) {
        clearBoard(target);
        notice(target, BOARD_W);
        return;
      }
      if (!model) {
        clearBoard(target);
        drawText(target, "OOGATRON", 62, 44, PALETTE.accent, 2);
        drawText(target, "AWAITING DATA", 57, 60, PALETTE.dim, 1);
        return;
      }
      (VIEWS[view.name] || VIEWS.totals)(target, model, view.params, recentNow);
    };

    const node = createNode({
      position: { x: position.x, y: position.y, z: position.z },
      rotation: { x: 0, y: ry, z: 0 },
      scale: { x: scale * width, y: scale, z: scale },
      geometry: cabinet(drop, curved)
    });
    // Drawn at board size then scaled in to clear the rails; z is left alone.
    const screenNode = createNode({ geometry: screenGeometryFrom(picture, curved), scale: { x: FX, y: FY, z: 1 } });
    // The renderer can upload the screen before its first repaint.
    screenNode.geometry.imageSurface.pixelScale = BOARD_W * RESOLUTION / canvas.width;
    addChild(node, screenNode);
    const frontChrome = mountChrome(node, curved, false);
    const rear = mergeRockBoard(node, curved);
    // Counts every repaint of the board, so a copy of it (the hub's close-up) knows when to redraw.
    let version = 0;
    const refresh = () => {
      renderBoard(ctx);
      // Keep one texture through every slide. Tell WebGL how many texels make one source pixel.
      picture.change();
      screenNode.geometry.imageSurface.pixelScale = BOARD_W * RESOLUTION / canvas.width;
      screenNode.geometry.imageSurface.version++;
      dirty = false;
      version++;
    };
    // A world ray -> board pixel, or null off the screen: invert the cabinet's
    // world matrix (the mirror-ripples pattern), intersect the screen plane in
    // local space, then map through the screen fit back to raster coordinates.
    const boardAt = (ray) => {
      if (!tapInverseValid) {
        mat4.invert(tapInverse, node.world);
        tapInverseValid = true;
      }
      mat4.transformPoint(TAP_P, tapInverse, ray.ox, ray.oy, ray.oz);
      TAP_D[0] = tapInverse[0] * ray.dx + tapInverse[4] * ray.dy + tapInverse[8] * ray.dz;
      TAP_D[1] = tapInverse[1] * ray.dx + tapInverse[5] * ray.dy + tapInverse[9] * ray.dz;
      TAP_D[2] = tapInverse[2] * ray.dx + tapInverse[6] * ray.dy + tapInverse[10] * ray.dz;
      if (!TAP_D[2]) return null;
      const back = TAP_D[2] > 0, z = back ? REAR_Z : SCREEN_Z;
      let t = (z - TAP_P[2]) / TAP_D[2];
      if (curved) for (let i = 0; i < 3; i++) t = (z + curveOffset(TAP_P[0] + TAP_D[0] * t, true) - TAP_P[2]) / TAP_D[2];
      if (t < 0) return null;
      const lx = (back ? -1 : 1) * (TAP_P[0] + TAP_D[0] * t), ly = TAP_P[1] + TAP_D[1] * t;
      // Anywhere on the cabinet face counts; the linear mapping lets rail
      // taps land outside the 0..BOARD range and regionize naturally. The
      // shared SCREEN_Z plane under-corrects rail parallax by a few board
      // pixels at steep angles — the rail zones are generous enough.
      if (Math.abs(lx) > OUTER_W / 2 + 0.05 || Math.abs(ly) > OUTER_H / 2 + 0.05) return null;
      const bx = (lx / (SW * FX) + 0.5) * BOARD_W;
      const by = (0.5 - ly / (SH * FY)) * BOARD_H;
      TAP_HIT.bx = bx; TAP_HIT.by = by; TAP_HIT.lx = lx; TAP_HIT.ly = ly; TAP_HIT.t = t; TAP_HIT.rear = back;
      return TAP_HIT;
    };

    // The slide's name for a caption: the view and, for a repository or a leaderboard, whose.
    const captionOf = (v) => {
      if (v.name === "recent") return v.params?.repo ? `${v.params.repo} · recent`
        : v.params?.scope === "multi" ? "Multi · recent" : "Recent";
      if (v.name === "totals") return v.params?.scope === "multi" ? "Multi totals" : "Org totals";
      if (v.name === "repo") return `${v.params.name} totals`;
      return `${v.params.repo || (v.params.scope === "multi" ? "multi" : "org")} · ${v.params.type}`;
    };
    const viewParams = (params) => {
      if (!params) return params;
      const normalized = { ...params };
      if (typeof normalized.name === "string") normalized.name = BL.activityRepos.nameOf(normalized.name);
      if (typeof normalized.repo === "string") normalized.repo = BL.activityRepos.nameOf(normalized.repo);
      return normalized;
    };
    const repoFilters = (values) => values === null ? null : [...new Set(values.map(BL.activityRepos.nameOf))];
    const userFilters = (values) => values === null ? null : [...new Set(values.map(BL.contributorIdentities.ownerOf))];
    const indexOfView = (selected, pages = cycle()) => {
      const params = viewParams(selected.params);
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        if (page.name === selected.name && page.params?.name === params?.name
          && page.params?.repo === params?.repo && page.params?.type === params?.type
          && page.params?.scope === params?.scope) return i;
      }
      return 0;
    };
    let liveApplied = false;
    const applyData = (json) => {
      let next;
      try {
        next = parseStats(json);
      } catch (e) {
        return false;
      }
      model = next;
      cycleViews = buildCycle(model);
      // A repo view whose repo vanished falls back inside renderRepo.
      dirty = true;
      return true;
    };
    const api = {
      node,
      canvas,
      rear,
      behind(eye) {
        const w = node.world;
        return (eye.x - w[12]) * w[8] + (eye.z - w[14]) * w[10] < 0;
      },
      get view() { return view; },
      get version() { return version; },
      get index() { return cycleIndex % cycle().length; },
      get count() { return cycle().length; },
      get caption() { return captionOf(view); },
      get paused() { return paused; },
      get cycleSeconds() { return rotateEvery; },
      // Popup readers share the parsed feed, but own only a small bitmap and
      // their page/cycling state. They never build another cabinet or GPU mesh.
      createReader(state = null) {
        if (state?.screen?.name === "merge") return rear.createReader(state);
        const canvas = document.createElement("canvas");
        canvas.width = BOARD_W; canvas.height = BOARD_H;
        const context = readerContext(canvas);
        let filters = { repos: repoFilters(state?.filters?.repos ?? null), users: userFilters(state?.filters?.users ?? null), types: state?.filters?.types ?? null };
        let rollup = state?.rollup === true;
        let source = filteredModel(model, filters), pages = buildCycle(source, source !== model, filters.repos);
        const recentParams = { rows: [], repo: null, multi: false };
        const refreshRecent = () => {
          recentParams.rows = source ? (rollup ? rollupRecent(source.recent) : source.recent) : [];
          recentParams.repo = filters.repos !== null && source?.repos.length === 1 ? source.repos[0].name : null;
          recentParams.multi = filters.repos !== null && source?.repos.length > 1;
        };
        refreshRecent();
        let index = indexOfView(state ? state.screen : view, pages), selected = pages[index], seenModel = model;
        let filterVersion = 0;
        let paused = state?.paused ?? false, dirty = true, version = 0, switchAt = lastElapsed;
        let shownRecentNow = -1, readerWidth = BOARD_W;
        const reader = {
          title: "Team Ooga Booga", floating: true, help: "", note: "", canvas,
          get count() { return pages.length; },
          get index() { return index; },
          get view() { return selected; },
          get caption() { return captionOf(selected); },
          pageCaption(i) { return captionOf(pages[i]); },
          // Widen the drawing grid, keeping the rows and glyphs at their original height.
          setAspect(factor) {
            const next = Math.round(BOARD_W * factor);
            if (readerWidth === next) return false;
            readerWidth = next;
            dirty = true;
            return true;
          },
          get version() { return version; },
          get paused() { return paused; },
          get filters() { return filters; },
          get rollup() { return rollup; },
          get filterVersion() { return filterVersion; },
          get repos() { return model ? model.repos : []; },
          get users() { return model ? model.contributors : []; },
          get types() { return RECENT_TYPES; },
          setFilter(kind, values) {
            filters = { ...filters, [kind]: kind === "repos" ? repoFilters(values) : kind === "users" ? userFilters(values) : values };
            source = filteredModel(model, filters);
            refreshRecent();
            pages = buildCycle(source, source !== model, filters.repos);
            index = indexOfView(selected, pages); selected = pages[index];
            filterVersion++; switchAt = lastElapsed; dirty = true;
          },
          setRollup(value) {
            rollup = value === true;
            refreshRecent();
            switchAt = lastElapsed; dirty = true;
          },
          setPaused(value) { paused = value; switchAt = lastElapsed; },
          go(next) {
            if (!Number.isInteger(next) || next < 0 || next >= pages.length) return;
            index = next; selected = pages[index];
            switchAt = lastElapsed; dirty = true;
          },
          update(elapsed = lastElapsed) {
            if (seenModel !== model) {
              seenModel = model;
              source = filteredModel(model, filters);
              refreshRecent();
              pages = buildCycle(source, source !== model, filters.repos);
              index = indexOfView(selected, pages);
              selected = pages[index];
              filterVersion++;
              dirty = true;
            }
            if (!paused && rotateEvery > 0 && elapsed - switchAt >= rotateEvery) reader.go((index + 1) % pages.length);
            if (selected.name === "recent" && shownRecentNow !== recentNow) dirty = true;
            if (!dirty) return;
            if (source) (VIEWS[selected.name] || VIEWS.totals)(context, source, selected.name === "recent" ? recentParams : selected.params, recentNow, readerWidth);
            else {
              clearBoard(context, 1, readerWidth);
              emptyBoard(context, "AWAITING DATA", readerWidth);
            }
            dirty = false;
            shownRecentNow = recentNow;
            version++;
          },
          dispose() { canvas.width = canvas.height = 0; }
        };
        return reader;
      },
      setPaused(value) {
        paused = value;
        resetRotation = true;
      },
      setNotice(paint) {
        notice = paint;
        dirty = true;
      },
      setView(name, params) {
        if (!VIEWS[name]) return;
        view = { name, params: viewParams(params) };
        resetRotation = dirty = true;
      },
      nextView() {
        const c = cycle();
        cycleIndex = (cycleIndex + 1) % c.length;
        view = c[cycleIndex];
        resetRotation = dirty = true;
      },
      prevView() {
        const c = cycle();
        cycleIndex = (cycleIndex - 1 + c.length) % c.length;
        view = c[cycleIndex];
        resetRotation = dirty = true;
      },
      goToView(index) {
        const c = cycle();
        if (!Number.isInteger(index) || index < 0 || index >= c.length) return;
        cycleIndex = index;
        view = c[cycleIndex];
        resetRotation = dirty = true;
      },
      boardToWorld(bx, by) {
        const out = [0, 0, 0];
        mat4.transformPoint(
          out, node.world,
          (bx / BOARD_W - 0.5) * SW * FX,
          (0.5 - by / BOARD_H) * SH * FY,
          SCREEN_Z + curveOffset((bx / BOARD_W - 0.5) * SW * FX, curved)
        );
        return { x: out[0], y: out[1], z: out[2] };
      },
      pickRay(ray) {
        const hit = boardAt(ray);
        return hit ? hit.t : Infinity;
      },
      // A tap resolved onto the cabinet: the side-rail arrows page, the bottom-rail dots jump to
      // their slide, the top rail or a miss into thin air advances, and the screen itself is left
      // to the caller to open the matching close-up.
      tapAt(ray) {
        const hit = boardAt(ray);
        if (!hit) {
          api.nextView();
          return "next";
        }
        const face = hit.rear ? rear : api;
        let index, action;
        if (hit.bx < 0) {
          index = (face.index + face.count - 1) % face.count;
          action = "prev";
        } else if (hit.bx > BOARD_W || hit.by < 0) {
          index = (face.index + 1) % face.count;
          action = "next";
        } else if (hit.by > BOARD_H) {
          const { pitch, x0 } = dotLayout(face.count);
          index = Math.max(0, Math.min(face.count - 1, Math.round((hit.lx - x0) / pitch)));
          action = `dot:${index}`;
        } else return hit.rear ? "rear" : "screen";
        if (hit.rear) rear.go(index);
        else api.goToView(index);
        return action;
      },
      autoRotate(seconds) {
        rotateEvery = seconds > 0 ? seconds : 0;
      },
      // A fresh /v2/stats payload from the live poller; invalid data is
      // ignored so a worker hiccup can never blank the board.
      refreshData(json) {
        if (!applyData(json)) return false;
        liveApplied = true;
        return true;
      },
      update(elapsed, renderer) {
        lastElapsed = elapsed;
        const stamp = Date.now(), now = Math.floor(stamp / 60000) * 60000;
        if (now !== recentNow) {
          recentNow = now;
          if (view.name === "recent") dirty = true;
        }
        // Any manual slide change restarts the auto-rotate countdown.
        if (resetRotation) {
          lastSwitchAt = elapsed;
          resetRotation = false;
        }
        if (!paused && rotateEvery > 0 && elapsed - lastSwitchAt >= rotateEvery) {
          lastSwitchAt = elapsed;
          api.nextView();
          resetRotation = false;
        }
        if (dirty) refresh();
        frontChrome.refresh(renderer, cycle().length, cycleIndex % cycle().length);
        rear.tick(renderer, elapsed, rotateEvery, stamp, now);
      },
      dispose(renderer) {
        if (renderer && renderer.releaseGeometry) {
          if (screenNode.geometry) renderer.releaseGeometry(screenNode.geometry);
          if (node.geometry) renderer.releaseGeometry(node.geometry);
        }
        frontChrome.release(renderer);
        rear.dispose(renderer);
        picture.dispose();
        screenNode.geometry = null;
        node.geometry = null;
      }
    };
    if (BL.jumbotronRecentUrl && data === BL.jumbotronData && (!data.recent || !data.recent.length) && typeof fetch === "function") {
      const url = BL.jumbotronRecentUrl;
      (BL._jumbotronRecentPromise ||= fetch(url, { credentials: "same-origin", headers: { accept: "application/json" } })
        .then((r) => r.ok ? r.json() : null)
        .then((rows) => { if (Array.isArray(rows) && BL.jumbotronData) BL.jumbotronData.recent = rows; return rows; })
        .catch(() => null))
        .then((rows) => { if (Array.isArray(rows) && rows.length && node.geometry && data === BL.jumbotronData && !liveApplied) applyData(data); });
    }
    return api;
  };

  // The 5x7 bitmap font and its helpers are the island's only readable type; the Mempool cave
  // carves its wall panels with the same glyphs so both boards read alike.
  BL.jumbotron = { create, parseStats, PALETTE, DROP, TOP, FACE, text: BL.jumbotronFont };
})();
