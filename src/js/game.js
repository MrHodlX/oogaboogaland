(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { HANDLE_MAX, MESSAGE_MAX } = BL.donations;
  const STORAGE_KEY = "oogaboogaland.v1";
  const SATS_PER_BANANA = 400;
  const bananasFor = (sats) => Math.max(1, Math.min(12, Math.round(sats / SATS_PER_BANANA)));
  // The donations board's tally keeps the sats and bananas of each of the last TIP_DAYS local days, by day number.
  const TIP_DAYS = 7, DAY_MS = 864e5, DONOR_MAX = 256, RECENT_HANDLES = 12;
  const dayOf = (at) => Math.floor((at - new Date(at).getTimezoneOffset() * 6e4) / DAY_MS);
  const { UNITS: LARGE_UNITS, formatLarge } = BL.largeNumbers;
  const formatThree = (n, compact = false) => {
    if (!Number.isFinite(n)) return "-";
    const rounded = Number(n.toPrecision(3));
    const unit = compact ? LARGE_UNITS.find(([size]) => Math.abs(rounded) >= size) : null;
    const value = unit ? rounded / unit[0] : rounded;
    const places = value === 0 ? 2 : Math.max(0, 2 - Math.floor(Math.log10(Math.abs(value))));
    return `${value.toFixed(places)}${unit ? unit[1] : ""}`;
  };
  const formatFeeRate = (n) => {
    if (!(n > 0 && n < 1)) return formatThree(n);
    const rounded = Number(n.toPrecision(2));
    return rounded.toFixed(Math.max(0, 1 - Math.floor(Math.log10(rounded))));
  };
  const isString = (v, max) => typeof v === "string" && v.length <= max;
  const addRecentHandle = (list, raw) => {
    const handle = BL.donations.sanitize(raw, HANDLE_MAX).replace(/^@+/, "").trim();
    if (!handle || handle.toLowerCase() === "anon") return;
    const at = list.findIndex((entry) => entry.toLowerCase() === handle.toLowerCase());
    if (at >= 0) list.splice(at, 1);
    list.unshift(handle);
    if (list.length > RECENT_HANDLES) list.length = RECENT_HANDLES;
  };
  // A club night runs until six local time, including across a daylight-saving change.
  const denMorning = now => {
    const d=new Date(now); d.setHours(6,0,0,0);
    if(d.getTime()>now)d.setDate(d.getDate()-1);
    return d.getTime();
  };
  const validWin = (w,morning,now) => w && Number.isSafeInteger(w.at) && w.at>=morning && w.at<=now &&
    Number.isSafeInteger(w.amount) && w.amount>=100 && Number.isInteger(w.table) && w.table>=0 && (w.game==="blackjack" ? w.table<7 : w.table<12) &&
    typeof w.name==="string" && w.name.length>0 && w.name.length<=32;
  // The terrace keeps two anonymous showdowns. The rules load with the room, so keep only
  // the public cards here and derive hand names and scores from them when needed.
  const denPoker = (p,morning) => {
    if(!p || p.morning!==morning || ![p.hands,p.showdowns,p.splits,p.largest].every(n=>Number.isSafeInteger(n) && n>=0) ||
        p.hands>1e7 || p.showdowns>p.hands || p.splits>p.showdowns)return null;
    const five=a=>Array.isArray(a) && a.length===5 && a.every(c=>Number.isInteger(c) && c>=0 && c<52) && new Set(a).size===5;
    const hand=(h,beat)=>{
      if(!h || !Number.isInteger(h.table) || h.table<0 || h.table>=12 || !Number.isSafeInteger(h.pot) || h.pot<1 ||
          h.pot>p.largest || !five(h.cards) || beat && !five(h.against))return null;
      return {table:h.table,pot:h.pot,cards:h.cards,against:beat?h.against:null,river:beat && h.river===true};
    };
    return {morning,hands:p.hands,showdowns:p.showdowns,splits:p.splits,largest:p.largest,best:hand(p.best,false),beat:hand(p.beat,true)};
  };
  const defaults = () => ({ emberDen: { visits: 0, lounge: false, pass: false, bigWin: false, wins: [], poker: null }, handle: "", message: "", recentHandles: [], recentDonations: [], handFed: 0, totalSats: 0, donations: 0, bananas: 0, lastTip: 0, tipDays: [], donors: [], race: { best: {}, cup: null }, drop: { best: null, jumps: 0 }, orbit: { best: null, build: null }, mine: { best: null }, raid: { best: null, cheats: [], start: 0 }, cloudHopper: { unlocked: 1, last: 0, players: [] }, block: { wins: 0, games: 0, best: 0, mined: 0, home: 0, splats: 0, splatted: 0, mvps: 0 }, arcade: { skee: 0, hoops: 0, shy: 0, claw: 0, hockey: 0, billiards: 0, darts: 0, pinball: 0, ride: 0, invaders: 0, snake: 0, pong: 0, stampede: 0, flap: 0, breaker: 0, dash: 0, stacker: 0, machines: {}, tickets: 0, prizes: [] } });
  // Ooga Arcade's carnival bests, each capped past the most its game can score (nine doubled 100s; the round games
  // run on), the retro cabinets' bests (`retro-games.js`, capped past any run), the ticket balance, and the prizes
  // (`ARCADE_PRIZES` ids) redeemed at the counter.
  const ARCADE_MAX = { skee: 1800, hoops: 9999, shy: 999, claw: 400, hockey: 0, billiards: 200, darts: 540, pinball: 9999999, ride: 9999,
    invaders: 50000, snake: 120000, pong: 99999, stampede: 75000, flap: 20000, breaker: 50000, dash: 99999, stacker: 999999 }, TICKETS_MAX = 1e7;
  const ARCADE_PRIZES = ["banana-plush", "coconut-cup", "bone-kazoo", "gold-sticker", "gorilla-plush", "crown"];
  // A drop best is a landing on your feet: a crash keeps its ring points on the card but is never a best.
  const LANDINGS = ["stand", "stumble"];
  const ORBIT_LANDINGS = ["pad", "islet", "island", "land", "sea", "overpressure", "stuck", "heat", "breakup", "burnup", "splat", "crash", "wreck", "debris"];
  const CUP_MEDALS = ["gold", "silver", "bronze"];
  const MINE_ENDINGS = ["goal", "time", "broke", "wrecked", "seized", "left"];
  // Cloud Hopper's levels unlocked in this browser, the level played last (0 for none; the dock plays its score), and
  // each player's best per level in whole milliseconds (0 for none), keyed by login or a migrated GitHub ID ("" signed out), the most
  // recently played first, at most CLOUD_PLAYERS of them.
  const CLOUD_LEVELS = 8, CLOUD_PLAYERS = 8, CLOUD_LOGIN = /^(?:github:[1-9][0-9]{0,15}|[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)?$/i;
  const isTime = (v) => Number.isFinite(v) && v > 0 && v < 36e5;
  // An Ooga Raid record: the best score, under RAID_SCORE_MAX (far past any run), the furthest stage reached, by its
  // index into the run's RAID_STAGES, and whether a run completed the loop; anything else is none. A save from before
  // the loop was kept has no `looped` and loads as false. Read when a save loads, after every script has.
  // The run's stage count (`raid-stages.js`'s STAGES, which loads with the raid's own code, not here; a unit check holds
  // the two equal).
  const RAID_SCORE_MAX = 1e7, RAID_STAGES = 8;
  const raidBest = (b) => b && typeof b === "object" && Number.isFinite(b.score) && b.score >= 0 && b.score < RAID_SCORE_MAX
    && Number.isInteger(b.stage) && b.stage >= 0 && b.stage < RAID_STAGES && (b.looped === undefined || typeof b.looped === "boolean")
    ? { score: Math.floor(b.score), stage: b.stage, looped: b.looped === true } : null;
  // Ooga Raid's secrets (the title card's tablet, "Shaman's Secrets"), by the ids the save keeps, in the tablet's order:
  // six change the rules (raid-sim's CHEAT bits), three the view, and the stage select starts a run at `start`. The stage
  // select is earned by clearing stage 4 (the record's furthest stage reached is the fifth, index RAID_STAGES_AT, or
  // past it) and mirror mode by completing the loop; the rest are open from the start. A run with any that changes the
  // rules on (every one but RAID_LOOKS, the three that only change how the run looks: big heads, banana peels and mirror
  // mode; and the stage select only when the run starts past stage 1, `start` its index, as a run from stage 1 is a fair
  // one) saves no record and pays no tickets (`settleRaid`, `raidCheated`). A saved secret that is no known id, or one
  // not yet earned, loads off.
  const RAID_CHEATS = Object.freeze(["lives", "continues", "spread", "rapid", "slow", "barrier", "heads", "peels", "stages", "mirror"]), RAID_STAGES_AT = 4;
  const RAID_LOOKS = Object.freeze(["heads", "peels", "mirror"]);
  const raidCheated = (cheats, start) => cheats.some((id) => id === "stages" ? start > 0 : !RAID_LOOKS.includes(id));
  const raidEarned = (id, best) => id === "stages" ? !!best && best.stage >= RAID_STAGES_AT : id === "mirror" ? !!best && best.looped : RAID_CHEATS.includes(id);
  // A save from before the loot crates were removed carries an inventory and who wore what; neither is read, and the
  // next save leaves them out.
  const load = (raw) => {
    const state = defaults();
    try {
      if (!raw) return state;
      const parsed = JSON.parse(raw);
      const den = parsed.emberDen;
      if (den && typeof den === "object") {
        const now=Date.now(), morning=denMorning(now);
        state.emberDen.poker=denPoker(den.poker,morning);
        if(Array.isArray(den.wins)){
          state.emberDen.wins=den.wins.slice(0,3).filter(w=>validWin(w,morning,now)).sort((a,b)=>b.amount-a.amount);
        }
        if (Number.isSafeInteger(den.visits)) state.emberDen.visits = Math.min(21, Math.max(0, den.visits));
        for (const key of ["lounge", "pass", "bigWin"]) state.emberDen[key] = den[key] === true;
      }
      if (isString(parsed.handle, HANDLE_MAX)) state.handle = parsed.handle;
      if (isString(parsed.message, MESSAGE_MAX)) state.message = parsed.message;
      for (const key of ["handFed", "totalSats", "donations", "lastTip"]) {
        if (Number.isFinite(parsed[key]) && parsed[key] >= 0) state[key] = Math.floor(parsed[key]);
      }
      if (Number.isFinite(parsed.bananas) && parsed.bananas >= 0) state.bananas = parsed.bananas;
      if (Array.isArray(parsed.donors)) {
        for (const d of parsed.donors.slice(0, DONOR_MAX)) {
          if (!d || !isString(d.handle, HANDLE_MAX) || !Number.isSafeInteger(d.sats) || d.sats < 0
            || !Number.isFinite(d.bananas) || d.bananas < 0) continue;
          const handle = BL.donations.sanitize(d.handle, HANDLE_MAX);
          if (!state.donors.some((entry) => entry.handle.toLowerCase() === handle.toLowerCase())) state.donors.push({ handle, sats: d.sats, bananas: d.bananas });
        }
      }
      if (Array.isArray(parsed.recentHandles)) {
        for (const handle of parsed.recentHandles.slice(0, RECENT_HANDLES).reverse()) if (isString(handle, HANDLE_MAX)) addRecentHandle(state.recentHandles, handle);
      } else for (const donor of state.donors.slice(-RECENT_HANDLES)) addRecentHandle(state.recentHandles, donor.handle);
      if (Array.isArray(parsed.recentDonations)) for (const d of parsed.recentDonations.slice(0, BL.donations.RECENT_KEEP)) {
        if (!d || !isString(d.id, 64) || !d.id || !Number.isSafeInteger(d.sats) || !isString(d.handle, HANDLE_MAX)
          || !isString(d.message, MESSAGE_MAX) || !Number.isFinite(d.at) || d.at < 0 || !Number.isFinite(d.bananas) || d.bananas < 0) continue;
        state.recentDonations.push({ id: d.id, sats: d.sats, handle: BL.donations.sanitize(d.handle, HANDLE_MAX),
          message: BL.donations.carried(d.sats, d.message), at: d.at, bananas: d.bananas });
      }
      // Each day's tally is [day, sats, bananas], the days rising; a malformed one is dropped alone.
      if (Array.isArray(parsed.tipDays)) {
        for (const d of parsed.tipDays.slice(-TIP_DAYS)) {
          const last = state.tipDays[state.tipDays.length - 1];
          if (Array.isArray(d) && d.length === 3 && Number.isInteger(d[0]) && d[0] >= 0 && Number.isInteger(d[1]) && d[1] >= 0 && Number.isFinite(d[2]) && d[2] >= 0 && (!last || d[0] > last[0])) state.tipDays.push(d.slice());
        }
      }
      if (parsed.race && parsed.race.best && typeof parsed.race.best === "object") {
        for (const [track, b] of Object.entries(parsed.race.best)) {
          if (isString(track, 16) && b && isTime(b.lap) && isTime(b.race)) state.race.best[track] = { lap: Math.floor(b.lap), race: Math.floor(b.race), medal: CUP_MEDALS.includes(b.medal) ? b.medal : null };
        }
      }
      if (parsed.race && parsed.race.cup && CUP_MEDALS.includes(parsed.race.cup.medal) && Number.isFinite(parsed.race.cup.points) && parsed.race.cup.points >= 0) {
        state.race.cup = { medal: parsed.race.cup.medal, points: Math.floor(parsed.race.cup.points) };
      }
      const jumps = parsed.drop && parsed.drop.jumps;
      if (Number.isFinite(jumps) && jumps >= 0 && jumps < 1e7) state.drop.jumps = Math.floor(jumps);
      const d = parsed.drop && parsed.drop.best;
      if (d && Number.isFinite(d.score) && d.score >= 0 && d.score < 1e6 && Number.isFinite(d.rings) && d.rings >= 0 && Number.isFinite(d.ringTotal) && d.ringTotal >= d.rings && d.ringTotal <= 99 && LANDINGS.includes(d.landing)) {
        state.drop.best = { score: Math.floor(d.score), rings: Math.floor(d.rings), ringTotal: Math.floor(d.ringTotal), landing: d.landing };
      }
      // Block Frenzy: rounds played and won, the fastest win in milliseconds (0 until one is won), and the visitor's own
      // running tally over every finished round: blocks mined, blocks brought home, splats landed, times splatted and
      // rounds as the most valuable Ooga. A save from before the tally keeps its rounds and best and starts the rest at 0;
      // a count that isn't a sane number starts at 0 by itself.
      const b = parsed.block;
      if (b && Number.isFinite(b.games) && b.games >= 0 && b.games < 1e7 && Number.isFinite(b.wins) && b.wins >= 0 && b.wins <= b.games && Number.isFinite(b.best) && b.best >= 0 && b.best < 864e5) {
        const count = (v) => Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.floor(v) : 0;
        state.block = { wins: Math.floor(b.wins), games: Math.floor(b.games), best: Math.floor(b.best), mined: count(b.mined), home: count(b.home), splats: count(b.splats), splatted: count(b.splatted), mvps: Math.min(count(b.mvps), Math.floor(b.games)) };
      }
      const o = parsed.orbit;
      if (o && o.best && Number.isFinite(o.best.score) && o.best.score >= 0 && o.best.score < 1e6 && typeof o.best.orbit === "boolean" && ORBIT_LANDINGS.includes(o.best.landing)) {
        state.orbit.best = { score: Math.floor(o.best.score), orbit: o.best.orbit, landing: o.best.landing };
      }
      const build = o && BL.rocketParts.sanitize(o.build);
      if (build && build.length) state.orbit.build = build;
      const m = parsed.mine && parsed.mine.best;
      if (m && Number.isFinite(m.sats) && m.sats >= 0 && m.sats < 1e15 && Number.isFinite(m.seconds) && m.seconds > 0 && m.seconds <= BL.mineRigs.RUN_SECONDS
        && MINE_ENDINGS.includes(m.ending) && typeof m.won === "boolean" && Number.isFinite(m.score) && m.score >= 0 && m.score < 1e7) {
        state.mine.best = { sats: Math.floor(m.sats), seconds: Math.floor(m.seconds), ending: m.ending, won: m.won, score: Math.floor(m.score), continued: m.continued === true };
      }
      if (parsed.raid) state.raid.best = raidBest(parsed.raid.best);
      if (parsed.raid && Array.isArray(parsed.raid.cheats)) state.raid.cheats = RAID_CHEATS.filter((id) => parsed.raid.cheats.includes(id) && raidEarned(id, state.raid.best));
      const start = parsed.raid && parsed.raid.start;
      if (Number.isInteger(start) && start >= 0 && start < RAID_STAGES) state.raid.start = start;
      const c = parsed.cloudHopper, playableLevels = BL.cloudHopperLevels.LEVELS.length;
      // Keep future personal bests, but never select an unavailable level or its dock music.
      if (c && Number.isSafeInteger(c.unlocked) && c.unlocked >= 1 && c.unlocked <= CLOUD_LEVELS) state.cloudHopper.unlocked = Math.min(c.unlocked, playableLevels);
      if (c && Number.isSafeInteger(c.last) && c.last >= 1 && c.last <= CLOUD_LEVELS) state.cloudHopper.last = Math.min(c.last, playableLevels);
      if (c && Array.isArray(c.players)) for (const p of c.players.slice(0, CLOUD_PLAYERS)) {
        if (!p || !isString(p.login, 39) || !CLOUD_LOGIN.test(p.login) || !Array.isArray(p.best) || p.best.length > CLOUD_LEVELS
          || state.cloudHopper.players.some((q) => q.login === p.login)) continue;
        state.cloudHopper.players.push({ login: p.login, best: p.best.map((ms) => (isTime(ms) ? Math.floor(ms) : 0)) });
      }
      // A finish of the highest open level opens the next, so a save from before the next level was made, its last
      // level finished, opens it now. A save whose `unlocked` was refused stays at Level 1.
      const top = state.cloudHopper.unlocked;
      if (c && c.unlocked === top && top < playableLevels && state.cloudHopper.players.some((p) => p.best[top - 1] > 0)) state.cloudHopper.unlocked = top + 1;
      const a = parsed.arcade;
      if (a && typeof a === "object") for (const kind in ARCADE_MAX) {
        if (kind !== "hockey" && Number.isFinite(a[kind]) && a[kind] >= 0 && a[kind] <= ARCADE_MAX[kind]) state.arcade[kind] = Math.floor(a[kind]);
      }
      // Old saves grouped all copies of a game together. They cannot identify the machine that earned a score.
      if (a && a.machines && typeof a.machines === "object") for (const kind in ARCADE_MAX) {
        for (const id of BL.highscoreRules.games[kind]?.machines || []) {
          const score = a.machines[id];
          if (Number.isSafeInteger(score) && score > 0 && score <= ARCADE_MAX[kind]) state.arcade.machines[id] = score;
        }
      }
      if (a && Number.isFinite(a.tickets) && a.tickets >= 0 && a.tickets <= TICKETS_MAX) state.arcade.tickets = Math.floor(a.tickets);
      if (a && Array.isArray(a.prizes)) state.arcade.prizes = ARCADE_PRIZES.filter((id) => a.prizes.includes(id));
    } catch {
      return defaults();
    }
    return state;
  };
  const create = () => {
    // The save's text as this tab last read or wrote it.
    let known = null;
    try { known = localStorage.getItem(STORAGE_KEY); } catch { /* Storage may be unavailable; keep going in memory. */ }
    const state = load(known);
    const save = (state) => {
      try {
        const text = JSON.stringify(state);
        localStorage.setItem(STORAGE_KEY, text);
        known = text;
      } catch {
        // Storage may be unavailable; keep going in memory.
      }
    };
    // Every tab of the island shares one save, so a change starts from what another tab has written since. The state and
    // its sections stay the same objects, as scenes hold on to them.
    const catchUp = () => {
      let raw;
      try { raw = localStorage.getItem(STORAGE_KEY); } catch { return; }
      if (raw === known) return;
      known = raw;
      const fresh = load(raw);
      for (const key in fresh) {
        const section = state[key];
        if (section && typeof section === "object" && !Array.isArray(section)) Object.assign(section, fresh[key]);
        else state[key] = fresh[key];
      }
    };
    // A donation, wherever it lands: the totals, and the donations board's tally of bananas made, the last tip and
    // its day's sats and bananas. `counted` is the API's exact count in real mode; without it the game's own.
    // A day already rolled out of the tally (a late replay) counts in the totals only.
    const recordDonation = (donation, counted = null) => {
      const bananas = counted === null ? bananasFor(donation.sats) : counted, day = dayOf(donation.at), days = state.tipDays;
      state.totalSats += donation.sats;
      state.donations += 1;
      state.bananas += bananas;
      state.lastTip = donation.sats;
      // Local demo donors stay separate from the API's authoritative board. Older saves have no donor history.
      if (counted === null) {
        addRecentHandle(state.recentHandles, donation.handle);
        // A message rides only a tip at or above the bar, whichever path handed the tip in.
        state.recentDonations.unshift({ id: donation.id, sats: donation.sats, handle: BL.donations.sanitize(donation.handle, HANDLE_MAX),
          message: BL.donations.carried(donation.sats, donation.message), at: donation.at, bananas });
        BL.donations.keepRecent(state.recentDonations);
        const handle = BL.donations.sanitize(donation.handle, HANDLE_MAX);
        let donor = state.donors.find((entry) => entry.handle.toLowerCase() === handle.toLowerCase());
        if (!donor && state.donors.length < DONOR_MAX) {
          donor = { handle, sats: 0, bananas: 0 };
          state.donors.push(donor);
        }
        if (donor) { donor.handle = handle; donor.sats += donation.sats; donor.bananas += bananas; }
      }
      let i = days.length - 1;
      while (i >= 0 && days[i][0] > day) i--;
      if (i >= 0 && days[i][0] === day) {
        days[i][1] += donation.sats;
        days[i][2] += bananas;
      } else if (i >= 0 || days.length < TIP_DAYS) {
        days.splice(i + 1, 0, [day, donation.sats, bananas]);
        if (days.length > TIP_DAYS) days.shift();
      }
      save(state);
    };
    const rememberHandle = (handle) => { addRecentHandle(state.recentHandles, handle); save(state); };
    // This browser's tips over the last `days` local days, today included, as [sats, bananas].
    const tipsWithin = (days, now = Date.now()) => {
      const from = dayOf(now) - days + 1;
      let sats = 0, bananas = 0;
      for (const [day, s, b] of state.tipDays) if (day >= from) { sats += s; bananas += b; }
      return [sats, bananas];
    };
    const recordHandFed = () => {
      state.handFed += 1;
      save(state);
    };
    const forget = () => {
      try {
        localStorage.removeItem("oogaboogaland.mine"); // Ooga Mine's own save (mine-sim.js, whose code may not be here yet).
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem("oogaboogaland.rescue.v1.shared");
        localStorage.removeItem("oogaboogaland.rescue.v1"); // Free Puppies Rescue's own save (rescue-dsb.js).
      } catch {
        // Storage unavailable, but the reload still resets.
      }
    };
    // The page that asked saves once more as it closes (a mining run, a raid's tickets), so the saves go again after that.
    const resetAll = () => {
      forget();
      window.addEventListener("pagehide", forget);
    };
    // A track's best keeps its best medal too: the medal is earned by place as well as time, so it is
    // not something the times alone can say.
    const recordRace = (track, lap, race, medal = null) => {
      const b = state.race.best[track], rank = (m) => CUP_MEDALS.indexOf(m);
      const bestMedal = b && b.medal && (!medal || rank(b.medal) < rank(medal)) ? b.medal : medal || (b && b.medal) || null;
      const entry = { lap: Math.floor(b && b.lap < lap ? b.lap : lap), race: Math.floor(b && b.race < race ? b.race : race), medal: bestMedal };
      const improved = !b || entry.race < b.race || entry.lap < b.lap || (!!medal && (!b.medal || rank(medal) < rank(b.medal)));
      state.race.best[track] = entry;
      save(state);
      return improved;
    };
    // Best cup finish = a higher medal, or the same medal with more points.
    const recordCup = (place, points) => {
      const medal = CUP_MEDALS[place - 1];
      if (!medal) return false;
      const c = state.race.cup;
      const better = !c || CUP_MEDALS.indexOf(medal) < CUP_MEDALS.indexOf(c.medal) || (medal === c.medal && points > c.points);
      if (better) {
        state.race.cup = { medal, points: Math.floor(points) };
        save(state);
      }
      return better;
    };
    // Every flight counts as a jump; the count seeds the course's shape and numbers the results.
    const recordJump = () => {
      state.drop.jumps = (state.drop.jumps | 0) + 1;
      save(state);
      return state.drop.jumps;
    };
    const recordDrop = ({ score, rings, ringTotal, landing }) => {
      const b = state.drop.best;
      // A lost first jump is not a best.
      if (score <= 0 || !LANDINGS.includes(landing) || (b && b.score >= score)) return false;
      state.drop.best = { score: Math.floor(score), rings, ringTotal, landing };
      save(state);
      return true;
    };
    // A finished Block Frenzy round: every one counts, a win counts as a win, the fastest win is the best, and the
    // visitor's own counts in it join their running tally. This browser's only: nothing is sent anywhere.
    const recordBlock = ({ won, ms, mined = 0, home = 0, splats = 0, splatted = 0, mvp = false }) => {
      const b = state.block, add = (v) => Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
      b.games++;
      b.mined += add(mined); b.home += add(home); b.splats += add(splats); b.splatted += add(splatted);
      if (mvp) b.mvps++;
      const best = won && ms > 0 && (b.best === 0 || ms < b.best);
      if (won) b.wins++;
      if (best) b.best = Math.floor(ms);
      save(state);
      return best;
    };
    const recordOrbit = ({ score, orbit, landing }) => {
      const b = state.orbit.best;
      if (b && b.score >= score) return false;
      state.orbit.best = { score: Math.floor(score), orbit, landing };
      save(state);
      return true;
    };
    // A mine run is best by its score: coin mined plus the speed bonus a finished run earns, so a
    // faster win beats a slower one and any win beats a run that ran out of hour. `continued` marks a
    // run that came back from a loss: it can be the best, but it wears no medal.
    const recordMine = ({ sats, seconds, ending, won, score, continued }) => {
      const b = state.mine.best;
      if (b && score <= b.score) return false;
      state.mine.best = { sats: Math.floor(sats), seconds: Math.floor(seconds), ending, won: !!won, score: Math.floor(score), continued: !!continued };
      save(state);
      return true;
    };
    // An Ooga Raid run's record, each part kept on its own: a higher score replaces the best, a further stage the
    // furthest (whatever the run scored), and a completed loop marks the loop done for good. A score at or over
    // RAID_SCORE_MAX (the campaign loops without end) is kept just under it rather than refused, as a loaded one is not.
    // A run that is no sane score on a known stage, or improves nothing, changes nothing. True only for a new best score.
    const recordRaid = ({ score, stage, looped }) => {
      const capped = Number.isFinite(score) ? Math.min(score, RAID_SCORE_MAX - 1) : score;
      const entry = raidBest({ score: capped, stage, looped }), b = state.raid.best;
      if (!entry) return false;
      const better = entry.score > (b ? b.score : 0), further = entry.stage > (b ? b.stage : 0), loop = entry.looped && !(b && b.looped);
      if (!better && !further && !loop) return false;
      state.raid.best = { score: better || !b ? entry.score : b.score, stage: further || !b ? entry.stage : b.stage, looped: entry.looped || !!(b && b.looped) };
      save(state);
      return better;
    };
    // A raid secret earned (open from the start, or won by the record), and one turned on or off: false, and nothing
    // saved, for an unknown id or one not yet earned. The stage a run with the stage select begins on, by its index into
    // STAGES: false for none.
    const raidUnlocked = (id) => raidEarned(id, state.raid.best);
    const setRaidCheat = (id, on) => {
      if (!raidUnlocked(id)) return false;
      state.raid.cheats = RAID_CHEATS.filter((c) => c === id ? on : state.raid.cheats.includes(c));
      save(state);
      return true;
    };
    const setRaidStart = (i) => {
      if (!Number.isInteger(i) || i < 0 || i >= RAID_STAGES) return false;
      state.raid.start = i;
      save(state);
      return true;
    };
    // A raid run's end, settled once: its record (`recordRaid`) and its `tickets`, paid through the game's own
    // `addTickets`, unless it ran with a secret on that changes the rules (`cheats`, the ids it ran under, and `start`,
    // the stage index it began on; see `raidCheated`), when nothing is saved and nothing paid. `{ best, paid, cheated }`:
    // best true for a new best score, paid the tickets paid.
    const settleRaid = ({ score, stage, looped, tickets, cheats, start }) => {
      if (raidCheated(cheats, start)) return { best: false, paid: 0, cheated: true };
      const best = api.recordRaid({ score, stage, looped }), paid = Math.max(0, Math.floor(tickets));
      api.addTickets(paid);
      return { best, paid, cheated: false };
    };
    // A clean Cloud Hopper finish, signed in or out, online or not: the player's best for the level and, when
    // it was the highest level unlocked, the next one of `levels`. Says whether either changed.
    const recordCloudHopper = (login, level, ms, levels) => {
      const players = state.cloudHopper.players, at = players.findIndex((p) => p.login === login);
      const player = at < 0 ? { login, best: [] } : players.splice(at, 1)[0];
      players.unshift(player);
      if (players.length > CLOUD_PLAYERS) players.length = CLOUD_PLAYERS;
      const prior = player.best[level - 1] || 0, best = !prior || ms < prior;
      if (best) {
        while (player.best.length < level) player.best.push(0);
        player.best[level - 1] = Math.floor(ms);
      }
      const unlocked = level < levels && state.cloudHopper.unlocked === level;
      if (unlocked) state.cloudHopper.unlocked = level + 1;
      save(state);
      return { best, unlocked };
    };
    const playCloudHopper = (level) => {
      if (state.cloudHopper.last === level) return;
      state.cloudHopper.last = level;
      save(state);
    };
    const cloudHopperPlayer = (account) => {
      if (!account || !Number.isSafeInteger(account.id) || account.id <= 0) return "";
      const binding = BL.accountIdentities.accountForId(account.id);
      const reserved = BL.accountIdentities.accountForHandle(account.login);
      if (!binding && !reserved) return String(account.login).toLowerCase();
      const key = `github:${account.id}`, players = state.cloudHopper.players;
      if (players.some(p => p.login === key)) return key;
      const legacy = binding ? binding.legacyLogin : null;
      // A pinned old login is never imported by its next claimant. Login-only saves
      // are unverified browser preferences; they are never uploaded as shared scores.
      const current = String(account.login).toLowerCase();
      const names = [key, ...(legacy ? [legacy] : []), ...(!reserved || reserved.id === account.id ? [current] : [])];
      const rows = players.filter(p => names.includes(p.login.toLowerCase()));
      if (!rows.length) return key;
      const best = [];
      for (const row of rows) for (let i = 0; i < row.best.length; i++) {
        const ms = row.best[i];
        best[i] = ms && (!best[i] || ms < best[i]) ? ms : best[i] || 0;
      }
      state.cloudHopper.players = [{ login: key, best }, ...players.filter(p => !rows.includes(p))].slice(0, CLOUD_PLAYERS);
      save(state);
      return key;
    };
    const cloudHopperBest = (login, level) => state.cloudHopper.players.find((p) => p.login === login)?.best[level - 1] || 0;
    const arcadeBest = (machine) => machine?.startsWith("hockey-") ? 0 : state.arcade.machines[machine] || 0;
    const recordArcade = (kind, score, machine = null) => {
      if (kind === "hockey" || !Object.hasOwn(ARCADE_MAX, kind) || !Number.isFinite(score) || score <= 0) return false;
      if (machine !== null && !BL.highscoreRules.games[kind].machines.includes(machine)) return false;
      const value = Math.min(ARCADE_MAX[kind], Math.floor(score));
      if (value <= (machine === null ? state.arcade[kind] : arcadeBest(machine))) return false;
      if (machine !== null) state.arcade.machines[machine] = value;
      // Retain the legacy aggregate for old callers; new machine records never inherit it.
      state.arcade[kind] = Math.max(state.arcade[kind], value);
      save(state);
      return true;
    };
    const addTickets = (n) => {
      state.arcade.tickets = Math.min(TICKETS_MAX, state.arcade.tickets + Math.max(0, Math.floor(n)));
      save(state);
      return state.arcade.tickets;
    };
    // Tickets spent at a machine (the jackpot wheel's spin): false, and nothing spent, when the tickets fall short or
    // the cost is not a whole number above nothing.
    const spendTickets = (n) => {
      if (!Number.isInteger(n) || n <= 0 || state.arcade.tickets < n) return false;
      state.arcade.tickets -= n;
      save(state);
      return true;
    };
    // A prize at the counter: false when it is already won or the tickets fall short.
    const redeem = (id, cost) => {
      if (!ARCADE_PRIZES.includes(id) || state.arcade.prizes.includes(id) || state.arcade.tickets < cost) return false;
      state.arcade.tickets -= cost;
      state.arcade.prizes.push(id);
      save(state);
      return true;
    };
    const setOrbitBuild = (stack) => {
      state.orbit.build = stack.slice();
      save(state);
    };
    const setIdentity = ({ handle, message }) => {
      state.handle = handle;
      state.message = message;
      save(state);
    };
    const forecast = (level, workers, eatRatePerWorker) => {
      const rate = workers * eatRatePerWorker;
      if (rate <= 0) return Infinity;
      return level / rate;
    };
    const formatDuration = (seconds) => {
      if (!Number.isFinite(seconds)) return "stable";
      if (seconds < 90) return `${Math.max(1, Math.round(seconds))}s`;
      if (seconds < 5400) return `${Math.round(seconds / 60)}m`;
      return `${(seconds / 3600).toFixed(1)}h`;
    };
    const expireDenWins = (now=Date.now()) => {
      const den=state.emberDen, morning=denMorning(now);
      const expired=den.poker && den.poker.morning!==morning;
      if(!expired && !den.wins.some(w=>w.at<morning))return false;
      if(expired)den.poker=null;
      den.wins=den.wins.filter(w=>w.at>=morning);save(state);return true;
    };
    const recordDenPoker = (table,snapshot) => {
      const den=state.emberDen, morning=denMorning(Date.now());
      const previous=den.poker?.morning===morning?den.poker:null;
      den.poker=BL.pokerClub.pokerNight(previous,morning,table,snapshot);
      save(state);
    };
    const recordDenWin = (name,amount,table,game) => {
      const at=Date.now(), win={name:String(name||"").trim().slice(0,32),amount,table,at};
      if(game==="blackjack")win.game=game;
      if(!validWin(win,denMorning(at),at))return false;
      expireDenWins(at);
      const wins=state.emberDen.wins;
      if(wins.length===3 && wins[2].amount>=amount)return false;
      state.emberDen.wins=[...wins,win].sort((a,b)=>b.amount-a.amount).slice(0,3);
      save(state);return true;
    };
    const recordDen = key => {
      const den = state.emberDen;
      if (key === "visit") { if (den.visits === 21) return; den.visits++; }
      else if (key === "lounge" || key === "pass" || key === "bigWin") { if (den[key]) return; den[key] = true; }
      else return;
      save(state);
    };
    const coldStorageOpen = () => { const den = state.emberDen; return den.pass || den.bigWin || den.visits >= 21; };
    const api = { state, recordDen, coldStorageOpen, recordDenWin, recordDenPoker, expireDenWins, resetAll, recordDonation, rememberHandle, tipsWithin, recordHandFed, recordRace, recordCup, recordJump, recordDrop, recordOrbit, recordBlock, recordMine, recordRaid, raidUnlocked, setRaidCheat, setRaidStart, settleRaid, recordCloudHopper, playCloudHopper, cloudHopperBest, cloudHopperPlayer, recordArcade, arcadeBest, addTickets, spendTickets, redeem, setOrbitBuild, setIdentity, forecast, formatDuration };
    // Whatever may save catches up first; these only read, some of them every frame.
    const READS = ["coldStorageOpen", "tipsWithin", "raidUnlocked", "cloudHopperBest", "arcadeBest", "forecast", "formatDuration"];
    for (const [name, call] of Object.entries(api)) {
      if (typeof call === "function" && !READS.includes(name)) api[name] = (...args) => { catchUp(); return call(...args); };
    }
    return api;
  };
  // An unsaved room edit can cancel a reload. Do not clear progress or arm the exit cleanup in that case.
  const requestReset = (game, hud) => {
    if (BL.roomEditor?.hasUnsavedEdits?.()) { hud.toast("Save or discard the room edits before resetting"); return false; }
    game.resetAll();
    location.reload();
    return true;
  };
  BL.game = { create, requestReset, RAID_CHEATS, RAID_LOOKS, RAID_STAGES, raidCheated, ARCADE_KINDS: Object.keys(ARCADE_MAX), SATS_PER_BANANA, bananasFor, formatLarge, formatThree, formatFeeRate };
})();
