# Open joining

People with a GitHub account can play: they sign in and have an Ooga at once, with no pull request, no invite and no
wait. A custom look comes from a repository of their own ([character-repos.md](character-repos.md)), with no pull
request either. This page is the design, its limits, and how it is turned on.

Status: on behind `OPEN_JOINING` (Wrangler config), `"1"` on staging and in production since 2026-12-17. The island holds 32
players at once for now ([A full island](#a-full-island)).

## Who is who

- **The cast** (`src/characters/`, `src/characters-baked/`) is the crew that lives on the island whether or not its
  owners are here. It ships in the page, so it stays bounded (`MAX_CHARACTERS`, 128). Joining no longer adds to it.
- **Everyone else** is a player whose Ooga exists while they are here. It is named by their GitHub login in lower case.
  Its default look is hashed from that name, and a published one is fetched by the pages that meet it.
  They are in no Contributing Oogas list and have no bed, cave or clanker at work: those mean contributing.
- **Contributing turns a player into crew.** Once Oogatron counts a commit of theirs in an OogaBoogaX repository
  (`contributorRows`; issues and comments alone do not), the job that follows each merge into `rock`
  (`scripts/sync-characters.mjs`) gives them a place in the cast, which the next deploy brings to the island. From then on any activity there counts: they clank within an hour of
  it, chill for a day, sleep for 30 and are away after that, here or not, as everyone in the cast does. Their
  published look comes with them. The cast holds 128; past it, a newer contributor stays a player.
- **Ooga Chat** keeps its own rule: speaking there by a GitHub account alone still takes a contributor
  (`chat-capability.js`).

An account is decided by `accountDecision` (`worker/src/open-joining.js`): the cast's owner, else a contributor Oogatron
vouches for, else open joining. Known automated accounts cannot receive an Ooga by any of these paths. An Oogatron outage cannot stop a newcomer. Display names are free
to match; only the GitHub login tells two accounts apart. Every Ooga in the cast is named for its owner's login
too (`scripts/character-rename.mjs` follows a rename), so a clash needs an owner who renamed their GitHub account and a
stranger who then took the old login before the cast followed. That stranger gets no Ooga until it has
(`?signin=name-taken`), since the island would take the two for one.

## What grows with the players, and what does not

| | Cost |
|---|---|
| The page | Nothing. It ships the cast alone. |
| `GET /api/characters/published` | The cast's rows alone. Revision-aware reads bypass the legacy 30-second edge list. |
| `GET /api/characters/published?handles=a,b` | What a page asks for the players it meets, one request for those of a moment, 40 handles at most. A second indexed lookup resolves moderation decisions for the batch. Rebuilding a player reuses the lookup while connected. Notices, reconnects, changes to the shared moderation stamp and temporary rollbacks prompt fresh decisions. |
| A character's file | In R2 (`CHARACTERS`) by its digest, revalidated by digest ETag. D1 checks permission before an edge hit or a 304 response. Replacement deletes the old object. D1 can hold one prior version for seven days. |
| A page's memory | The players met, with those gone forgotten past 96 (`character-live.js` `MET_KEEP`). |
| GitHub's limit (5,000 requests an hour on one token) | One request a sign-in, then free conditional reads. Once GitHub says the limit is spent, nothing asks again until it lifts. |
| `GET /api/profiles/sayings` | The cast's alone. |

## Limits

| Limit | Value | Where |
|---|---|---|
| Sign-in attempts | 10 a minute an address | `AUTH_LIMITER` |
| Changed bodies or changes to active motion or pets | 20 per account per UTC day, counted once per changed handle | `PUBLISH_PER_DAY` |
| File validation passes | 100 per account per UTC day, including rejected files, room edits and forced rechecks of declared files. Unchanged conditional reads and withdrawal-only manifests are free. | `CHECKS_PER_DAY` |
| Detail of a character outside the cast | 40,000 vertices, 30,000 faces drawn (a mesh used twice counts twice, each node at the heaviest mesh it can show: its poses, colourway twin, heads, weapons), 1 MiB | `characterBaked.JOIN_LIMITS` |
| How far any published character reaches from its root | 12 units, every scale counted, each part at the largest scale and heaviest mesh the page can give it, a pet at the 150% the wardrobe allows, with its jetpack, and the stock rifle where the page swaps it in; turns are restored at unit length (the cast's reach 3.2 at most) | `characterBaked.LIMITS.extent` |
| What places a part (grip, sling, hip, a hanging charm's drop) | 3 units, a laid charm 0.5 | `characterBaked.LIMITS.measure`, `drop` |
| Its name | The account's login; the file may name no other | `checkCharacter` |
| Revision lists, moderation stamps, handle and room lookups, and public file reads including edge hits and conditional requests | 120 a minute an address | `CHARACTER_READ_LIMITER` |
| Reports from older pages | 20 a day a player, one kept for each Ooga | `REPORTS_PER_DAY` |

There is no account age limit and no daily cap on joining, on purpose: many players make their GitHub account to play.

## Moderation

Open another player's profile and find **On this device**.
Choose **Hide custom look & actions** to see that player's default Ooga with its usual movements.
Their profile preview and portraits change too, including those in earlier chat messages.
Voice, message text and other players' views stay the same. Choose **Restore** there or on your own
profile, even after the player leaves. The current look and actions return immediately when the
game still has an approved copy. Otherwise the game loads the allowed look as it becomes available.
A host's recording or stream includes their local view.

Only [synced OBL admins and maintainers](#revision-moderator-sync) can manage account bans.
Find **Moderation** at the bottom of the Ooga preview column, below any room and collection details.

1. Open the player's profile and choose **Ban account**. You can also ban a
   verified GitHub App publisher before their first island sign-in.
   Check the GitHub login and account ID before confirming. OBL signs them
   out, withdraws their publications and refuses sign-in indefinitely.
   The account stays on file, even if the login changes. Team members and
   current admins and maintainers are protected from bans.
2. Open your own profile from your face button and choose **Banned players**.
   Search all active bans by part of a GitHub login or a full numeric ID.
   **Show all** clears the search. **Next page** continues the current list,
   including earlier bans and accounts with no published character. Each entry
   shows the date and time in your time zone and who issued the ban when known.
3. Select a login to inspect the current Ooga from that account’s public
   repository. Drag to turn it or pinch to zoom. The Ooga can change after
   a ban. If the repository is private, missing or has no valid character,
   the preview explains that it’s unavailable. Close it to return to your search.
4. Choose **Reinstate** in the preview or beside the player in the list.
   Cancel to stay where you are. Confirm to remove the ban and return to
   the updated list. The player can sign in again with a new session.
   Any separate character removal stays in force.

The manual team (`TEAM_IDS`) can choose **Remove character** to stop a player
publishing while they continue playing. They use the default Ooga or the
island's built-in copy for a member of the cast. A removal survives account
deletion. Team membership alone grants no access to account bans.

Profiles no longer offer player or room reports. Older pages can still send
them. A report alone hides nothing.

Team members and [synced revision moderators](#revision-moderator-sync)
can quarantine just the reported revision. This works on
team appearances too. A new revision, sibling Oogas and other doors remain
independent. A report from an older page may lack a verified revision.
Inspect first. Use the observed revision, never silently substitute a newer one.
For décor pass `{ room: key }` instead of `{ handle }`.

If a recheck fails, a known character rollback falls back to stock.
An offline page cannot learn a new decision or erase a file already
downloaded. A known hold keeps the stock fallback across reconnects.
Older pages with earlier cache rules may need reloading.

Use `/api/characters/moderation` from the browser console on the island while signed in.
A synced reviewer's overview shows verified revision reports (excluding behaviour)
and holds. The manual team's overview includes account reports, character blocks
and pauses. The separate `bans` action pages through active bans by account ID.
The `banPreview` action checks the account ID, ban time and reviewer’s grant
before the repository read and again before returning the model. It leaves
the ban and the public character list unchanged.

```js
const moderate = (body) => fetch("/api/characters/moderation", body && { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const { reports, quarantine } = await moderate();
const subject = { handle: "someone" };
const { current, previous } = await moderate({ ...subject, action: "inspect" });
const target = { ...subject, revision: current.revision };  // verify against the report
await moderate({ ...target, action: "quarantine" });
```

A reviewed prior version with `previous.available` can be shown temporarily
with `await moderate({ ...target, action: "rollback", previous: previous.revision })`.
Its original expiry still applies. Expiry, removal or a hold on the replacement
ends the rollback. The target stays quarantined, even on republication.
Use `await moderate({ ...target, action: "release" })` to lift that decision.
A 409 means check again. None of these actions edit the player's repository.

Only a member of `TEAM_IDS` can take these additional actions.

```js
await moderate({ action: "pause", what: "joining" });       // everyone who has joined still plays
await moderate({ action: "pause", what: "publishing" });    // no new characters or changes
await moderate({ action: "resume", what: "joining" });
await moderate({ action: "unblock", handle: "someone" });   // also block, dismiss
```

### Revision moderator sync

1. Apply island D1 migration 0043 before deploying the Worker. Start on staging.
   Give each island Worker its own `REVISION_MODERATORS_TOKEN` secret for
   [listing OBL collaborators](https://docs.github.com/en/rest/collaborators/collaborators#list-repository-collaborators).
   Use a dedicated fine-grained GitHub token with access to OogaBoogaX/oogaboogaland
   only, read-only Metadata and an owner who can list all collaborators. Rotate before expiry.
   Keep chat credentials and `TEAM_IDS` separate.
2. Every ten minutes the Worker reads effective roles, including inherited access.
   A GitHub user with Maintain or Admin access can manage account bans and
   inspect, quarantine, release and roll back revisions. Poker hosting, character
   blocks and global pauses keep their own rules. Organization membership,
   chat hosting, triage and write access alone do not qualify.
3. Check freshness privately with
   `SELECT unixepoch() - checked_at AS age_s, json_array_length(github_ids) AS eligible FROM revision_moderators`.
   Compare the count with GitHub. Never post the list. A missing row or an age of
   1,800 seconds or more denies synced access. Check the token's approval, expiry and
   repository access, the schedule and the 2,000-collaborator limit if refresh fails.
   The next complete read restores access. Failed reads never renew it.
4. Demote in GitHub to revoke on the next successful refresh. To disable all synced
   grants immediately, remove the secret from that environment. Clear the snapshot
   with `DELETE FROM revision_moderators` after disabling and before re-enabling
   if a fresh start is required. Manual team access continues.
5. On staging, use separate team, synced and ordinary accounts. Check the two
   signed-in overviews and a 404 for the ordinary account. Verify a disposable
   revision can be held and released by the synced account. With disposable accounts
   verify ban, sign-in refusal and reinstatement. Check that a team-only account
   cannot read or change bans, the synced account cannot pause joining or host poker,
   and demotion takes effect in the same session after the next refresh.

## Turning it on

1. Make the buckets once, private, before the first deploy that names them (a deploy fails without): from `worker/`,
   `npx wrangler r2 bucket create oogaboogaland-production-characters`. Staging's, `oogaboogaland-staging-characters`,
   has existed since November with a few old files nothing reads; it is used as it is. Characters already in D1 stay there and are
   served from there until their next revision.
2. Deploy staging (migrations `0028_open_joining.sql` and `0029_match_ooga_names.sql`). Sign in with an account that has never contributed, publish a
   repository for it, and meet it from a second account.
3. Production: set `OPEN_JOINING` to `"1"` and deploy.
4. Set the repository variable `CHARACTER_OPEN_JOINING` to `true` to turn away joining
   files. Custom designs and changes to them always come from personal repositories, for the
   [cast](character-bundles.md#which-designs-can-be-hosted-here) as well.

With `OPEN_JOINING` set to `"0"`, newcomers who depend on open joining appear
signed out. Their data stays intact. For a closed island accepting
[joining files](make-your-ooga.md#8-send-it-the-repository-and-the-joining-pr),
keep the repository variable `CHARACTER_OPEN_JOINING` set to `false` as well.
A temporary moderation pause is separate.

## A full island

One Durable Object holds the island and takes 32 players at once (`MAX_PLAYERS`). The next is told it is full, can look
around alone, and joins by itself within about 20 s of somebody leaving (`net.js` `FULL_MS`).

The maintainer's decision of 2026-11-15 is one plaza shared by everyone, 150 at once, and not several islands side by
side. The room's own work allows it: 150 players all walking took about 5% of a processor core in the plaza and 24% in
the Ember Den, where every listener has a snapshot of its own, sending each page some 50 KB and 22 KB a second (the Room class run in Node on a
laptop against stand-in sockets, 2026-12-17, so without the network's own cost). Before `MAX_PLAYERS` is raised:

- **The page.** Nobody has measured a browser drawing 150 players, a phone above all. The NPC crowd has to thin as
  players arrive, and names, bubbles and far players need less detail.
- **Voice.** Each listener hears the 24 nearest people, plus everyone they have a voice link with (`VOICE_NEAREST`,
  the maintainers' decision of 2026-12-28, in place of everyone staying audible, 2026-12-22). Everyone is still seen.
  The room lets a page receive at most 64 voices at once (`worker/src/room.js`, the `pull` operation), more with
  `VOICE_WIDE`. The cost of a real crowd is still to be measured (#1489).
- **Movement in the plaza.** It should go by distance as the Ember Den's does (`TIERED_GROUPS`).
- **A load test on staging** with real connections, a step at a time.

Draft pull request #645 plans the larger re-architecture and has work of its own under way.
