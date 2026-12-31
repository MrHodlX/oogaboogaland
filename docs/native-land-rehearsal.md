# Rehearsing a native land move

[Source export and save transfer](https://github.com/OogaBoogaX/oogaboogaland/issues/2140#issuecomment-8246671049)
and [code releases](https://github.com/OogaBoogaX/oogaboogaland/issues/2145#issuecomment-8247295584) run offline
on a developer machine. Leave remotes, owner repositories, routes, deployments and live saves alone.
Never publish the local copies or attach them to a PR.

## Prepare private game Workers

[Private hosting approval](https://github.com/OogaBoogaX/oogaboogaland/issues/2152#issuecomment-8258699372)
covers local simulation only. The existing page, routes, Ooga Chat, movement and voice stay in Core.
Use a reviewed OBL checkout with the Worker's locked development tools installed. The generator reads
this checkout, including local edits. It never loads an owner repository or executes a staged archive.

```sh
mkdir -p untracked
npm run build:worker-data
node scripts/native-land-host.mjs valhodl untracked/local-valhodl
node scripts/native-land-host.mjs dsb untracked/local-dsb
node --test worker/test/native-land-host.test.mjs worker/test/native-land-host.local.mjs
```

Each game build needs a fresh output directory. One template runs Wrangler in dry-run mode and writes a
local-only service configuration, a frozen module and a separate Core binding and pin in `core.json`.
Keep these private. Check the module digest against the reviewed release before reuse. Service names and
object names stay stable across builds, so changing code need not move a save. Each game has its own
storage, CPU budget and seat ceiling within the original game's limits. Message limits stay with the game.
The simulator checks the CPU configuration only. It cannot measure Cloudflare billing or enforce a spend cap.

The fixture supplies synthetic identities. Only the optional Core entry exposes the private account
methods. There is no public control endpoint. With no pin a game stays in Core. With a pin it fails
closed on a missing service or wrong bundle. The private object starts closed. Read `operate` with
`{ land, release, action: "status" }` over the private object binding. Supply its current revision
with `start` or `stop`. Stop invalidates pending admission and persists the closed state before kicking
players and checkpointing the game. A failed checkpoint leaves admission closed after restart.
Test the other game before reopening. A new bundle requires a fresh start decision.

To rehearse rollback, stop the game and restore the whole previous verified build directory, including
`bundle/service.js`, `wrangler.json` and the matching Core binding and pin in `core.json`. Keep the current
storage, verify its compatibility, read status and start the game again.
Never recover a failed service by dropping the pin or restoring a stale save. A real cutover still needs
a reviewed transfer of single-writer ownership, staging checks, operator access controls, monitoring and
separate approval. No deployment profile is changed by this rehearsal.

## Review the source boundary

Use a complete local checkout on a branch at the revision under review. Check the source SHA against
the agreed revision. Use Node 22.13 or newer and Git with `fast-export --signed-commits=strip`.
Choose a fresh private destination for each land outside served, shared or synced directories.
For example, in an unserved checkout, run

```sh
mkdir -p untracked
node scripts/native-land-source.mjs valhodl untracked/valhodl-review
node scripts/native-land-source.mjs dsb untracked/dsb-review
```

Each directory contains a new repository named for the land and a separate `export.json`.
Read the receipt for the source and rewritten revisions, commit count and path list. Review the list
against the committed page. The script selects the scene's deferred styles and scripts in page order,
then includes its game module and land-specific simulation files. Shared dependencies such as math,
the page shell, account progress storage and the game host stay in OBL. These are source snapshots
with history and still depend on OBL to run.

The command checks every changed path in the rewritten history, compares the tracked tip and checked-out
bytes, and requires a single local branch with no remote. Only revisions under the selected path names
are retained. Earlier names before a rename need separate review. Filtering rewrites commit IDs and strips
signatures. Names, emails, commit messages and earlier file contents can remain. Review attribution,
asset rights and [privacy](privacy.md#native-land-rehearsal) with each owner before considering a handoff.
Discard each private directory after review, including partial output on error. Always retry in a fresh directory.

## Rehearse a code release

Use a trusted, fixed OBL checkout and a separate private directory for the rehearsal. The tool reads
the OBL baseline from committed `HEAD`. It takes the land files from the source revision you specify,
ignoring uncommitted edits. The example starts with the local Valhodl export above. For DSB Land
use `dsb` and its own export. Keep the review directory outside any served or synced tree.

```sh
tool=scripts/native-land-release.mjs
desk=untracked/release-review
mkdir -m 700 "$desk"
land=valhodl
repo=untracked/valhodl-review/valhodl
commit=$(git -C "$repo" rev-parse HEAD)
node "$tool" pack "$land" "$desk" "$repo" "$commit"
node "$tool" stage "$land" "$desk" "$repo" "$commit" "$desk/$land-$commit.json.gz"
```

Choose the full commit from the separately reviewed local repository. Never take it from an incoming
package. The SDK's gzip archive contains the land, commit and ordered file contents. Staging compares
the entire uncompressed payload with the expected package and keeps the exact compressed bytes.
It never runs package code. The first release must match OBL byte for byte. Later changes to shared
progress, Studio catalogue or stage, Rescue contracts or route data need a coordinated Core review.

Read the returned `changes` relative to OBL, review the full source diff and compare the archive checksum.
Only then use the returned `id` as `reviewed_id`. It identifies one package for the land, OBL baseline
and current selection. Matching bytes do not establish that the code is safe or compatible.

```sh
node "$tool" select "$land" "$desk" "$reviewed_id"
node "$tool" status "$land" "$desk"
node "$tool" copy "$land" "$desk"
```

Each land has its own SQLite store. Selection only changes the local record. `copy` verifies the selected
package and writes a new archive named for its ID. No command loads the code into a game. Keep each
output path fresh. For a second version, repeat the review with another local commit. If a switch
stops partway, check `status`. The previous selection remains until the transaction commits.
Selecting the active ID again leaves the rollback copy intact.

To return to the previous local package, use the current `revision` from `status` as `current_revision`.

```sh
node "$tool" rollback "$land" "$desk" "$current_revision"
node "$tool" status "$land" "$desk"
node --test worker/test/native-land-release.test.mjs
```

Rollback verifies the saved bytes before switching and consumes the rollback slot. Stage a fresh review
after a switch invalidates a pending ID. If the committed OBL sources for that land change, start a
fresh rehearsal. The test uses temporary Git fixtures and interrupts a selection inside its transaction.
Discard the entire private directory after review. A code rollback never opens the save stores.

## Rehearse a save transfer

Build the local character data imported by the Worker before loading either game.

```sh
npm run build:worker-data
node --test worker/test/native-land-rehearsal.test.mjs
```

The test creates two synthetic players using the games in this checkout. It never reads the exports.
Valhodl saves ships and sea raiders under `keep:keep:v1`. Its D1 progress and leaderboards stay outside
the exercise. DSB Rescue saves the shared world and each player's private adoption record under
`dsb-rescue:dsb:v1`. The test loads copies with the games' restore logic and checks returning players.

One operator steps through a move between two fresh temporary SQLite stores. Each operation reopens
storage. The test interrupts the move at durable boundaries and checks which side can accept writes.

1. Freeze the source and write a backup. Its SHA-256 receipt covers the run, game, direction, unique move
   and saved rows. Reject changed bytes and stale receipts. The checksum assumes a trusted local operator.
2. Prepare and read back the destination while both sides are closed. Before sealing, cancellation discards
   the prepared copy and reopens the original. A damaged backup stops the move before sealing.
3. Seal the verified copy, retire the source, then open the destination. After sealing, finish with the
   same receipt, even if the backup disappears. A repeated completion must leave later writes intact.
4. To reverse a completed move, start a fresh move from the current writer. Check that a removed ship or
   deleted adoption stays gone. Recovering an older backup into a detached copy must never replace the writer.

The fixture removes its temporary directory on teardown. There is no connection to a Worker binding or
existing database. Live traffic draining, concurrent writers, protected off-site backups, account deletion
during a move, staging parity and any change in ownership or hosting all need separate review.
