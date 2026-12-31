// The current gates with Ooga+ off. A profile edit must never be able to turn the
// test cases in docs/ooga-plus.md into a membership, a hosting grant or a badge.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { membershipFixture } from "./ooga-plus-fixture.mjs";

const { readProfile, saveProfile, profileOps } = await import("../src/profiles.js");
const { award } = await import("../src/achievements.js");
const { hostAccess } = await import("../src/chat-host-roster.js");
const { mayHost, teamMember } = await import("../src/poker-hosting.js");
const { canHost } = await import("../src/bedroom-laptop.js");

test("contract: a profile claiming Ooga+ cannot change hosting rights or public awards in either app", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const { accounts, clock } = membershipFixture(), now = clock();
  const roster = accounts.filter(a => a.team).map(a => a.id);
  const snapshot = DB.raw.prepare("INSERT OR REPLACE INTO chat_host_roster (singleton, checked_at, github_ids) VALUES (1, ?, ?)");
  // Give one roster member a separate poker grant. The chat roster alone cannot confer it.
  const pokerHost = accounts.find(a => a.name === "team").id;
  const env = { DB, TEAM_IDS: String(pokerHost), ENVIRONMENT: "production",
    PERSONAL_BEDROOMS: "1", CHARACTER_REPOS: "1", BEDROOM_HQ2_MEDIA: "1" };
  const bridge = profileOps({ contributorForEnv: () => async () => null });
  for (const a of accounts) {
    const { id, login } = a;
    if (!a.deleted) DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at, banned_at) VALUES (?, ?, 1, 1, ?)")
      .run(id, login, a.suspended ? 1 : null);
    if (a.deleted || a.suspended) {
      assert.equal(await readProfile(env, login), null, a.name);
      continue;
    }
    if (a.chatDecision !== undefined) DB.raw.prepare("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (?, ?, 'fixture')")
      .run(id, a.chatDecision);
    if (a.unavailable) DB.raw.exec("DELETE FROM chat_host_roster");
    else snapshot.run(now, JSON.stringify(roster));
    const chat = await hostAccess(DB, id, now);
    assert.equal(mayHost(env, id), id === pokerHost, a.name);
    await award(DB, id, "lab-explorer", now);
    const saved = await saveProfile(env, { id, login, character: login }, {
      revision: 0, bio: "Hello", memberSince: a.expected.memberSince || "2027-01",
      grants: a.grants, moderator: true, collection: { badges: [] },
    });
    assert.equal(saved.status, 200, a.name);
    assert.deepEqual(JSON.parse(DB.raw.prepare("SELECT body FROM player_profiles WHERE player_id = ?").get(id).body),
      { bio: "Hello" }, a.name);
    const profile = await readProfile(env, login);
    assert.deepEqual((await bridge.profile.run(env, { payload: { handle: login } })).profile, profile, a.name);
    assert.deepEqual(profile.collection, { badges: [{ id: "lab-explorer", at: now }] }, a.name);
    for (const field of ["memberSince", "grants", "moderator"]) assert.ok(!Object.hasOwn(profile, field), a.name);
    assert.equal(teamMember(env, id), id === pokerHost, a.name);
    assert.equal(mayHost(env, id), id === pokerHost, a.name);
    assert.equal(canHost(env, id, "HQ-22"), false, a.name);
    assert.equal(await hostAccess(DB, id, now), chat, a.name);
  }
});
