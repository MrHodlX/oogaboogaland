# Rehearsing a native land move

[Source export and save transfer](https://github.com/OogaBoogaX/oogaboogaland/issues/2140#issuecomment-8246671049)
and [code releases](https://github.com/OogaBoogaX/oogaboogaland/issues/2145#issuecomment-8247295584) run offline
on a developer machine. Leave remotes, owner repositories, routes, deployments and live saves alone.
Never publish the local copies or attach them to a PR.

## Prepare private game Workers

[Private hosting approval](https://github.com/OogaBoogaX/oogaboogaland/issues/2152#issuecomment-8258699372)
covers local simulation only. The existing page, routes, Ooga Chat, movement and voice stay in Core.
Use a reviewed OBL checkout with the Worker's locked development tools installed. Running the host
script directly includes local edits. The local integration test below uses the [reviewed plan](#prepare-a-reviewed-worker-plan)
with committed game sources. Neither loads an owner repository or executes a staged archive.

```sh
mkdir -p untracked
npm run build:worker-data
node scripts/native-land-host.mjs valhodl untracked/local-valhodl
node scripts/native-land-host.mjs dsb untracked/local-dsb
node --test worker/test/native-land-host.test.mjs worker/test/native-land-host.local.mjs
```

Each game build needs a fresh output directory. One template runs Wrangler in dry-run mode and writes a
local-only service configuration, a frozen module and a separate Core binding and pin in `core.json`.
This standalone Worker has no paired page. Use the [plan settings](#prepare-a-reviewed-worker-plan)
for browser visits.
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

## Prepare an owner repository for review

The [owner tooling approval](https://github.com/OogaBoogaX/oogaboogaland/issues/2188#issuecomment-8266147307)
covers offline rehearsals. Keep the exports private. Contacting owners, transferring history,
enabling the App and publishing a release each need a separate decision.

Use this command in place of the plain export above to include the owner tools. Choose a fresh
private directory per land. Run from the trusted OBL checkout.

```sh
node scripts/native-land-owner.mjs valhodl untracked/valhodl-owner
node scripts/native-land-owner.mjs dsb untracked/dsb-owner
node untracked/valhodl-owner/valhodl/package.mjs check
node untracked/dsb-owner/dsb/package.mjs check
```

Review the same source and history receipts as above. The new repository has no remote.
The manifest, packager, release workflow, README, license and credits are uncommitted for
review. Keep this history private. For a new owner repository use the starter below.

## Prepare and verify an owner starter

Use a trusted OBL checkout at the agreed commit. Get its full SHA from the maintainer's decision,
independently of any copy you receive. Set `approved` to that SHA, `land` to `valhodl` for Rules
or `dsb` for Yellow, and `starter` to a fresh private path outside any repository, site or synced
folder. The parent directory must exist. Run from the OBL root with Node 22.13 or newer and Git.

```sh
node scripts/native-land-handoff.mjs prepare "$land" "$approved" "$starter"
```

This writes the selected game files, license, credits, packager, workflow, manifest and README.
It reads committed inputs, ignores working changes and checks the result. It creates no Git history
or remote. Keep the printed receipt separately. The [approval for this tooling](https://github.com/OogaBoogaX/oogaboogaland/issues/2192#issuecomment-8266837895)
covers offline preparation only. Review attribution, rights and the workflow before approving a handoff.

To check a copy, set `starter` to the received directory. From your own trusted OBL checkout at
the same commit, run this before executing anything in the starter or initializing a repository.

```sh
node scripts/native-land-handoff.mjs verify "$land" "$approved" "$starter"
```

Verification rebuilds the expected paths and bytes from OBL. Extra entries (including `.git`),
missing files, links, executable files and changed bytes fail the check. Compare the land, commit,
file count and SHA-256 with the separately agreed receipt. On failure, discard the copy and
start fresh. After verification, run `node package.mjs check` in the starter. The scene still
needs OBL to play. Once authorized, start an empty repository with only these files. Make
one initial commit, including the hidden workflow directory. Do not initialize the remote
with a README, license or other history. Wait for OBL to verify that commit before tagging it.

After onboarding, a stable tag such as `v1.0.0` in the owner's repository would trigger
the workflow. Its read-only job checks JavaScript syntax and packages the declared files.
A separate job publishes `obl-native.json.gz` to that tag using the owner's repository token.
The owner needs no OBL credentials. To reproduce packaging locally on a clean owner commit,
run `node package.mjs pack` with no existing archive. Keep the archive out of Git.

## Check owner releases

For the offline rehearsal use `node --test worker/test/native-land-release.test.mjs worker/test/land-release.test.mjs`.
It exercises private exports, history-free starters, packaging, App replies and rollback with temporary repositories.

The following operator setup is for a separately authorized connection. Keep a trusted OBL
checkout at the baseline for the life of the review directory. Use a fresh owner-only directory
outside the site (`chmod 700`). For each invited land confirm the public repository and numeric
IDs independently. Install the read-only OBL Lands App on the selected repository only.
Store the pins in `valhodl.owner.json` for `rules-without-rulers` or `dsb.owner.json` for
`YellowBrokeIt`. This example uses placeholder IDs and a fictional repository.

```json
{"repository":"YellowBrokeIt/example","ownerId":20,"repositoryId":40,"appId":10,"installationId":30}
```

Set `desk` to the private directory and `land` to `valhodl` or `dsb`. Keep the App key outside
both repositories in an owner-only file and set `OBL_LANDS_KEY_FILE` to its path.
A missing invitation disables release scans for that land.

### Before the first tag

After the owner pushes the starter, the operator runs the following command from a trusted
OBL checkout. Use the same independently approved full OBL commit as for the starter.
The [tooling decision](https://github.com/OogaBoogaX/oogaboogaland/issues/2196#issuecomment-8267302738)
covers simulated GitHub replies only. A real connection needs separate approval.

```sh
node scripts/native-land-intake.mjs "$desk" "$land" preflight "$approved"
```

Preflight checks the invited account, repository and read-only installation. It requires
the default branch to point to a single commit with no parents. It compares the entire
Git tree with the approved starter, including directories, file modes and the workflow.
If the branch moves during inspection or the invitation changes, retry after checking why.
OBL runs no owner code. A `verified` result records the invitation and both commit IDs
in that land's private store. Compare the returned `commit` with the owner's local commit.
Repeating the same check is safe. A new invitation or baseline needs a separate reviewed
directory. Keep the existing directory for recovery.

Once authorized, the owner tags exactly that commit. Wait for review and selection of
the first release before publishing updates. Keep the verified directory and original OBL
checkout for later scans. Preflight checks the initial commit only.

### Scan published releases

Run one pass manually or from an approved operator job. Omit the land to check both.
A blocked release sets a failing exit status after checking the other owner.

```sh
node scripts/native-land-intake.mjs "$desk" "$land"
node scripts/native-land-release.mjs preview "$land" "$desk" "$id"
```

The first command verifies the latest stable release, rechecks the tag and asset and compares
the package with the tagged Git tree. The first release must match OBL and point to the
verified owner commit, even if another commit packages identical game files. A moved tag, older
version or changed shared file stops intake. Never reuse a tag for a correction.
For a `pending` result, set `id` to its ID for the second command. It writes only the known land paths
to a fresh private directory. Compare those files with the trusted checkout and the previous
approved release. Treat the preview as untrusted text. Never run it or serve the directory.
Review the entire diff, including compatibility with older clients and saves.

Repeated scans return the same ID. A selected release is `current`. A release whose selection
is stale, including one rolled back, stays `held` until a new version arrives.
Scanning never selects, deploys or changes game data. Starting a fresh review directory
requires checking the baseline and invitations again.

### Review an owner update

Keep the intake checkout at its approved revision. From there, use the latest pending ID
for that land. This command leaves the checkout and selection alone.

```sh
tool=scripts/native-land-release.mjs
node "$tool" patch "$land" "$desk" "$id"
```

Check the returned owner commit and baseline against the release and your own records.
Each patch compares the complete candidate to the original OBL baseline. Compare the preview
to the active version too, especially for reversions. A null `patch` means the candidate
matches the baseline. For that case, including the first release, use the baseline itself
as `approved_core` after review.

Otherwise inspect the private patch as untrusted text. Set `patch` to its absolute path and
check its SHA-256 against the result. Use a clean, separate local worktree of the same OBL
repository at the returned baseline. Set `review` to that worktree's path.

```sh
git -C "$review" apply --check --index "$patch"
git -C "$review" apply --index "$patch"
git -C "$review" diff --cached --no-ext-diff --no-textconv
```

Never execute unreviewed code. After approval, make one local commit directly on the baseline
with just the reviewed changes. Keep that branch private and available for verification and
rollback. Use the full commit SHA as `approved_core`. From the intake checkout, select explicitly.

```sh
node "$tool" select "$land" "$desk" "$id" "$approved_core"
```

Selection checks the committed bytes against the package and rejects changes outside the
land, a different parent or a superseded candidate. A failed check leaves the prior selection
intact. Keep both IDs for the Worker plan. To reverse a selection, use the [rollback command](#rehearse-a-code-release)
with the current revision. A review directory from before this check has no recorded approval
for its old owner selections. Keep it for reference and repeat onboarding in a fresh directory.

## Rehearse a code release

This local Git rehearsal uses a separate directory without owner intake. Its shorter
`select` command applies only there. For App releases use [owner review](#review-an-owner-update).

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
Keep the private directory through the plan rehearsal below, then discard it. A code rollback never
opens the save stores.

## Prepare a reviewed Worker plan

The [offline plan](https://github.com/OogaBoogaX/oogaboogaland/issues/2154#issuecomment-8259615442)
connects one selected source package to the private Worker template. Keep the release desk's OBL
checkout at its original baseline. Use trusted local tooling and the locked Worker development tools.
Choose the full OBL commit separately from the land owner's commit. For owner releases, use the
exact `approved_core` recorded at selection, including when verifying the previous plan. For the
local rehearsal, supply the matching trusted OBL commit without switching the desk's checkout.

After selecting the package, use its `active` ID from `status` as `reviewed_id`.
Repeat with the other land and its own IDs.

```sh
plan=scripts/native-land-plan.mjs
node "$plan" prepare "$land" "$desk" "$reviewed_id" "$approved_core"
```

Preparation compares the whole selected source with the approved OBL files in page order, including
styles and server code. Keep the Core gateway identical to the version the template uses. The tool
runs the approved OBL commit's character generator and bundles its committed modules in a temporary
directory. Only use an OBL commit trusted to run locally. The archive stays inert.

The [paired plan](https://github.com/OogaBoogaX/oogaboogaland/issues/2204#issuecomment-8268464429) also
builds `client/scene.js` and `client/scene.css` from that commit's deferred scene group. It uses the
site's module order, loading guard and minifier with media embedded, as in a local site build with
only `--page-assets`. The server's extra source files stay out of the browser bundle. Keep the files
private. The plan neither serves them nor changes the page. The live site's separate media assets,
Core dependencies and loading routes stay as they are.

Inspect the returned source and commit IDs, script and style hashes, compiled seat limit,
private service, CPU limit, frozen module and Core pin. Retain the returned
plan `id` independently as `plan_id` with the review decision. Only trust IDs from your own reviewed run.

```sh
node "$plan" verify "$land" "$desk" "$plan_id"
node "$plan" settings "$land" "$desk" "$plan_id"
```

The [settings command](https://github.com/OogaBoogaX/oogaboogaland/issues/2226#issuecomment-8271938130)
verifies the selected plan and prints the private Core binding, Worker pin and page version together.
Keep the output private. Use the whole result for that land. Repeat after an update or rollback.
The browser receives only the public version label.

New plans save this result in `core.json`. The receipt covers the Worker binding before the page
label is added, since the label itself depends on the receipt ID. Verification reconstructs the
complete file and checks every byte. Earlier paired plans (version 2) keep the original Worker-only
file. The command and rehearsal derive the missing page setting from the verified plan in memory.
Do not edit retained plans.

Verify before using the returned directory in the local simulator. The plan ID covers the browser
files, Worker and configuration together. Verification requires the selected package, its matching
OBL commit and the complete, unchanged file set. A missing stylesheet or a script from another
build blocks verification and rollback even when the Worker is unchanged.

Plans made before the browser files were included cannot establish that pairing. Keep those
directories for reference and prepare a fresh plan for the active selection before updating.
Retain its ID and directory when selecting the next release. If preparation
stops, check `status` and repeat preparation for the selected package. Ignore incomplete `.pending-`
directories. The tool only renames a complete plan into place. It never switches a running Worker.

Before relying on a pair of plans, [check both directions](#check-save-compatibility) with synthetic saves.
To recover, use the prior plan ID and the **current** selection revision from `status`. The plan tool
checks the previous plan, including both browser files, before consuming the desk's rollback slot.
Use the returned directory as a unit. Never copy individual files between plans.

```sh
node "$plan" rollback "$land" "$desk" "$previous_plan_id" "$current_revision"
node "$plan" verify "$land" "$desk" "$previous_plan_id"
node "$plan" settings "$land" "$desk" "$previous_plan_id"
```

Check the other land with its own plan ID. Follow the stop and restart procedure above for a running
simulation. The plan commands leave saves, routes and admission alone. They require no Cloudflare
credentials and cannot provision a live service.

## Check a closed game on staging

The [closed staging check](https://github.com/OogaBoogaX/oogaboogaland/issues/2235#issuecomment-8274266341)
uses the optional `native_land` input to **Deploy OBL staging** for one game without moving players.
It only accepts the land as committed to the selected OBL `rock` revision. Owner releases,
private review directories and local builds are never deployment inputs. Core still serves the
normal site, authenticates players, owns both games and handles DSB account deletion.
The staging check never opens a seat, switches a save store or changes voice or player URLs.

For the offline check, start from a clean committed checkout with the locked Worker development
dependencies and run `npm run build:worker-data`, then
`node --test worker/test/native-land-staging.local.mjs`. The test uses disposable directories,
Wrangler dry runs and local Workers. The separate [browser rehearsal](#rehearse-browser-connections)
exercises playable versions locally. It does not connect to this closed Worker.

**A live staging run needs separate permission.** Coordinate use of the shared site as in
[After the merge](pull-requests.md#after-the-merge). Review the whole staging deployment,
including pending migrations, equipment retention and the current multiplayer profile.

1. Agree on a land and the full current `rock` SHA. Start from ordinary staging with any other
   pilot closed. Confirm that the saved staging multiplayer profile is present and still applies.
2. As `w-s-bitcoin`, dispatch **Deploy OBL staging** on official `rock` with `native_land` set to
   `valhodl@<full SHA>` or `dsb@<full SHA>`. Leave Breakwater off and the multiplayer tree blank.
   Use a fresh dispatch. A different revision or a rerun is refused before migrations.
3. Verify the chosen land, revision, public page version and expiry in the preparation step.
   The runner compares the source to the checked-out commit, builds a fresh paired plan and
   dry-runs both configs. It publishes the private game first. Its only store belongs to the
   check Worker, with no public route, Core callback or shared database. Its two scene files
   are accessible to the game through its own asset binding. Even a start command is refused.
4. Confirm the island deploy succeeded. Only the staging entry has the private `NATIVE_CHECK`
   binding. It uses the existing ten-minute maintenance tick for one hour from preparation.
   Look for scheduled invocations on the island and corresponding calls to
   `obl-valhodl-check-staging` or `obl-dsb-check-staging` in Worker metrics. Require a completed
   tick without exceptions. Wrong releases, missing or changed files, a different page version
   or an open game fail the check. A green deploy alone cannot prove the private binding works.
   Record the revision, workflow run, version, observed checks and any gaps.

**Stop and recovery.** If the private publish fails, the island step must not run. If the island
publish fails, a closed candidate may remain. An older check of the same land may now report
a mismatch. Leave it closed. After confirming the approved revision and staging profile again,
deploy ordinary staging with the optional inputs empty. Confirm that Core uses its normal entry
and no longer checks the candidate. This removes the binding, leaving the private Worker dormant.
It neither deletes storage nor reverses any ordinary staging migrations. Expiry stops the checks
only. Replacing a candidate, giving it players or transferring saves requires a separate decision.

## Preview the browser files

Use the [local preview](https://github.com/OogaBoogaX/oogaboogaland/issues/2211#issuecomment-8269105212) on a private machine.
It runs the local site's build tools and the selected scene code runs in your browser.
Use a clean, trusted OBL checkout. Compare `git rev-parse HEAD` with the desk's baseline before
starting. The reviewed commit for an owner update may be a child of that baseline.
Use a fresh, disposable browser profile, stay signed out and keep the port private.

```sh
node scripts/native-land-preview.mjs "$desk" valhodl "$valhodl_plan_id" dsb "$dsb_plan_id"
```

Open the printed loopback address with `/valhodl?debug=1&net=0&nosim=1&pos=0` or
`/dsb?debug=1&net=0&nosim=1&pos=0` to keep live feeds off. You can omit either land and its ID to use the normal local
build for that land. The preview builds the surrounding Worker page with the usual separate audio,
image and page assets. The site loader uses the selected scene's reviewed bundle, including its
embedded media. A selected Valhodl builds its terrain from the scene code, since the checkout's
baked terrain could describe a different map.
This is an offline visual check. The preview blocks external connections, starts no game Worker
and changes no release selection.

After selecting and preparing a new release in another terminal, type the land and its verified
plan ID into the running preview, for example `dsb` followed by a space and the ID. Reload that
land to see the change. For rollback, run the plan rollback above first, then enter the restored
plan ID in the same way. A rejected plan leaves the preview unchanged.

Each page keeps its original script and stylesheet paths together. The server retains the current
and previous pair for each land so a load can finish across a switch. If an older page requests
files that have expired, reload the page. The server never substitutes a newer file at an old
address. Type `quit` to stop.

## Rehearse browser connections

The [browser rehearsal](https://github.com/OogaBoogaX/oogaboogaland/issues/2217#issuecomment-8270528538)
needs Chrome and the locked Worker development tools. Use
a clean local checkout. It builds the site from the checkout and packages the committed
game sources at `HEAD`. It uses temporary releases and synthetic sessions only.

```sh
npm run build:worker-data
node --test worker/test/native-land-browser.local.mjs
```

Opening a second tab can start Valhodl's music. The test supplies silent audio for the
scene's listed tracks locally and checks decoding. It never contacts the music bucket.

Each synthetic player has a loopback origin and can open multiple tabs on it. The fixture
simulates the account and game offer in the browser. The scene opens its usual game socket
and the local handler uses Core's session checks and the private game binding.

The [version check](https://github.com/OogaBoogaX/oogaboogaland/issues/2220#issuecomment-8271007058)
uses a public label derived from each verified plan. The preview pins that label in the
page's main script, even when the Worker alone changes and the scene files keep their
addresses. The local runner uses the same binding and pins as the settings command, verified
alongside the Worker and the scene. It keeps the private settings out of the browser.
The rehearsal changes no deployed configuration.

For each land the rehearsal changes the seat limit and switches back on the same disposable
store. It checks the two players' initial state and a reconnect after a dropped socket.
On update and rollback it sends the game link its idle notification, keeps the old tab
open and wakes it after a new tab for the same account has joined. The old tab's retry
must get a final refusal without contacting the game or displacing the new tab.
The [reload check](https://github.com/OogaBoogaX/oogaboogaland/issues/2229#issuecomment-8272304255)
uses the existing notice in the old tab to reload the active version. An ordinary
reconnect leaves the notice hidden. On the emulated phone the test also dismisses the
DSB notice and tries the rescue desk again. An extra connection in the other game
checks that it stays open. Live login, island presence, voice and enabling the settings
on a hosted site still need separate review.

## Check save compatibility

Use the [approved offline check](https://github.com/OogaBoogaX/oogaboogaland/issues/2164#issuecomment-8261679027)
after preparing the second release and before consuming the rollback slot. Use the two plan IDs
retained from your own trusted builds, previous first and currently selected second. Install the
Worker's locked development tools for local simulation. Run the check separately for each game.

```sh
node "$plan" compatibility "$land" "$desk" "$previous_plan_id" "$plan_id"
```

The command verifies both plans and runs their frozen Workers with admission closed in a disposable
local store. The previous Worker saves a populated world. The selected Worker loads it, removes one
player's ship or adoption and adds another player's. The previous Worker must load those changes,
save them and still show them after another restart. The check compares Valhodl ships and raiders
or DSB stray availability and returning players' private adoptions. Core progress and leaderboards
remain outside the exercise.

Keep a successful result with the two plan IDs and the selection revision. If a check fails, stop
and review the game changes before relying on either direction. Repeat the check if the selection
changes. The command leaves the local selection, rollback slot and running games alone. It exercises
synthetic examples only. Real saves and a live switch require separate review.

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

## Move saves between local Workers

Use this [offline rehearsal](https://github.com/OogaBoogaX/oogaboogaland/issues/2168#issuecomment-8262330069) to check
a move to a separate store. The compatibility check above changes code on a single store.
Keep the selected plan ID from preparation. Set `transfer_core` separately to the full trusted
OBL commit representing the Core game that would hand off and take back these saves. The command runs that commit's
character generator and builds its GameHost and game registry locally. Never take this commit
from an incoming package. Use the locked Worker tools and repeat for each land.

```sh
node "$plan" transfer "$land" "$desk" "$plan_id" "$transfer_core"
```

The operator uses the same backup and transfer steps above, with a separate disposable local
Worker store on each side. The [drain rehearsal](https://github.com/OogaBoogaX/oogaboogaland/issues/2174#issuecomment-8263366532)
and [reconnect checks](https://github.com/OogaBoogaX/oogaboogaland/issues/2180#issuecomment-8264495599)
use synthetic players with background ticks disabled. Before each move, including the return
to Core, check that the source can stop admitting players without disconnecting anyone.

1. Start a drain while a DSB session check is pending or ShipWars is in the lobby. Neither an
   empty socket list nor a successful late session check clears the drain. An active battle also
   blocks completion. Restart the Worker while waiting. It must refuse arrivals and require
   cancellation before a fresh attempt because the restart lost the in-memory activity.
2. Connect two local players and start again. Refuse another arrival. Let the last player move a
   ship or release a dog after the other leaves. Wait for sockets, joins and writes to finish.
   Stop private admission, save the game and mark the source ready. Only then may it freeze.
3. Reopen the stores for each transfer step. Saves and account deletions must fail on closed
   stores. A damaged backup before sealing exercises cancellation. A fresh move must restore the
   last player's action on the destination before sealing and finish after losing the backup.
4. While the source is frozen and the destination sealed, try both routes through Core with
   [synthetic sessions](https://github.com/OogaBoogaX/oogaboogaland/issues/2184#issuecomment-8265710555).
   Neither may admit players or confirm DSB cleanup. After the handoff, verify both
   stores name the same transfer before admitting players. Keep the private service bound and
   change only the local release pin. Reject expired sessions and cross-site requests.
   Reconnect at `/game/keep/keep` or `/game/dsb-rescue/dsb` and check each player's
   welcome and first game state for the last ship position or rescue command. The old route,
   a missing private service and a wrong release pin must refuse entry.
5. Try `DELETE /api/me` during the sealed pause with a separate DSB account. After reconnecting,
   also try deleting a returning player's account through the retired owner. In each case expect
   a 503 with retry instructions. The session must still allow a retry while Rescue refuses entry.
   Retry on the current owner. The old cookie must fail, the retired store must stay empty and
   the other player's adoption must survive. Add a new player and repeat the transfer in reverse.
   Check the latest changes and deletions again after restarting Core.

The local transfer fixture refuses DSB account deletion as soon as draining begins, even while
existing players can still play. A drain can wait indefinitely. If it cannot finish, cancel
before sealing and retry cleanup on the original owner. After sealing, complete the transfer
and retry on the new owner. Stopping private admission alone still allows deletion.
The rehearsal creates sessions in memory and calls the local Worker handlers directly.
It supplies the retry requests itself and leaves browser sign-in and OAuth out of the exercise.

The same command [rehearses operator recovery](https://github.com/OogaBoogaX/oogaboogaland/issues/2171#issuecomment-8262909878).
The parent retains the verified builds and a checksum for each move's private recovery record.
Each operator runs in a fresh process. It compares that record with the requested game, direction,
Core commit, builds, selected plan, revision and checkpoint. The Worker stores say which step
committed. A missing reply alone never authorizes a second copy or an earlier save.

The test interrupts the operator after preparation, sealing, retirement and opening, before the
caller receives confirmation. It also stops cancellation after discarding the prepared copy.
Before sealing, cancellation can reopen the original even with a damaged backup. After sealing,
only completion is safe. Repeating completion must leave newer writes intact. An old command
must fail after reversal.

Keep the result with the Core commit, selected plan ID and revision. If the check fails, the
selection changes or the parent command itself stops, start a fresh rehearsal. The parent runs
one operator at a time and discards the temporary files on exit. Neither the release selection
nor its rollback slot changes. This offline check cannot drain traffic or migrate a live game.
