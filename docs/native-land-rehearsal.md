# Rehearsing a native land move

[The approved rehearsal](https://github.com/OogaBoogaX/oogaboogaland/issues/2140#issuecomment-8246671049)
has two independent parts. Both run offline on a developer machine. Leave all remotes, owner repositories,
routes, deployment settings and live saves alone. Never publish these exports or attach them to a PR.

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
