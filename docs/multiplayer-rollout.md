# Multiplayer rollout record

Keep the decision log on [#1480](https://github.com/OogaBoogaX/oogaboogaland/issues/1480).
[#1491](https://github.com/OogaBoogaX/oogaboogaland/issues/1491) defines the staging sequence.
**All gates start on hold.** This is a local review aid. It cannot launch traffic, enable a feature,
grant permissions, change a deployment, publish a claim or verify the contents of a linked artifact.

## Review the combined implementation

Four changes (#1492, #1493, #1497 and #1501) have landed on `rock`.
The remaining seven target the same branch. The combined checkout is needed to exercise
the island, private placement and private motion Workers together. Start with
[the master issue](https://github.com/OogaBoogaX/oogaboogaland/issues/1480).
Read the pull requests in groups so the caller and its authority can be checked together.

**Merge #1502 last.** Keep its hold until the other six changes are on `rock`.
Both deployment workflows run the release checks even for a default deployment.
Those checks use the partition renderer from #1495, venue motion from #1496 and
the crowd renderer from #1498. Merging the workflow first would block deployments.
On the prospective merge with all six changes, run `npm run build:worker-data` and
`node --test scripts/multiplayer-release.test.mjs` before removing the hold.

| Review | Pull requests | Look for |
|---|---|---|
| Telemetry and workload | [Inspector #1493](https://github.com/OogaBoogaX/oogaboogaland/pull/1493), [crowd #1494](https://github.com/OogaBoogaX/oogaboogaland/pull/1494) | Separate live sockets, reservations and role counts. Verify private fixture isolation, per-run fencing and teardown. |
| Membership and travel | [roster #1492](https://github.com/OogaBoogaX/oogaboogaland/pull/1492), [destinations #1500](https://github.com/OogaBoogaX/oogaboogaland/pull/1500) | One account across the waterline, fresh visibility after a door change, lost welcome recovery, no private grant from a roster entry. |
| Movement and gameplay | [placement #1495](https://github.com/OogaBoogaX/oogaboogaland/pull/1495), [delivery #1496](https://github.com/OogaBoogaX/oogaboogaland/pull/1496), [interactions #1498](https://github.com/OogaBoogaX/oogaboogaland/pull/1498) | A stable socket survives changes of movement owner. The server checks the walk, muzzle, terrain, hit and replay. NPC and prop authority are separate. |
| Voice | [consent #1497](https://github.com/OogaBoogaX/oogaboogaland/pull/1497), [egress #1499](https://github.com/OogaBoogaX/oogaboogaland/pull/1499) | Confirm link revocation, one publication, stage takeover and session cleanup. Count each delivered audio stream separately from signaling. |
| Operation | [costs #1501](https://github.com/OogaBoogaX/oogaboogaland/pull/1501), [rollout #1502](https://github.com/OogaBoogaX/oogaboogaland/pull/1502) | Reconcile the provider counters, rehearse recovery, preserve rollback evidence and record each gate decision independently. |

### Local rehearsal

Run `node scripts/multiplayer-review.mjs` from the motion draft with current
remote-tracking refs. It prints a temporary source directory. Keep the
adjacent `heads.json` with the results. It records all input commits and the
merged tree, so a later push cannot silently change which build was measured.
The [offline checks](https://github.com/OogaBoogaX/oogaboogaland/blob/codex/1486-motion/docs/net-inventory.md#reproduce-the-combined-review)
run from that source directory. Extra drills use the same tree.

| Command | What it can establish |
|---|---|
| `node scripts/partition-flow.mjs --combined` | Two owners, contested interaction, hit acknowledgement loss, migration, replay and drain. |
| `node scripts/island-campaign.mjs` | Isolated generator, dynamic assignment, terrain-checked poses and simulated expiry. |
| `node scripts/partition-journey.mjs` | Local workerd with ephemeral storage. Checks session handles through four transfers and rejects wrong or replayed match tickets. Requires the existing Worker dependencies in the export. |
| `node scripts/partition-journey.mjs 200` | Actual local WebSockets, a transfer under sustained simulated CPU pressure, complete observer sets, rejected teleport, lost final pose and cleanup. Optional 500 and 1000 sizes grow from 200. |
| `node scripts/island-supervision.mjs .` | Local budget trip, automatic drain and cleanup. The release decision stays on hold. |

The combined profile defaults to 48 movement owners and accepts 32 through
64. Each has 32 seats. There are still 32 socket homes and a 1,000-account
ceiling. At 28 seats per owner a 32-owner configuration reaches its normal
placement threshold at 896. Leave spare owners for transfers and record
saturation separately. A roster of N people costs at least N
identities per fresh observer. N simultaneous microphones audible to all
others still require N × (N − 1) delivered audio streams in this SFU model.

### Release profiles

The manual Cloudflare workflows consume a reviewed repository variable
`MULTIPLAYER_STAGING_PROFILE` or `MULTIPLAYER_PRODUCTION_PROFILE`. An unset
variable leaves the original workflow unchanged. The profile changes
only game switches, the roster migration and private service wiring. Keep
the variable set on all later releases once the migration has landed.
Do not run the single-Worker package deploy scripts on an active split site.

| Profile example | Expected result |
|---|---|
| `{"mode":"roster"}` | Current island and aquarium with cross-room public presence, messaging and eligible voice. No private placement services. |
| `{"mode":"partitioned","owners":48,"siteLimit":64,"capacity":64,"venues":["casino","arcade","studio","sphere","hq"]}` | Smaller split profile with bedrooms. Up to 64 accounts across all homes and destinations, including up to 64 together at a destination. |
| `{"mode":"partitioned","owners":48,"siteLimit":128,"capacity":128,"venues":["casino","arcade","studio","sphere","hq"]}` | Larger candidate with bedrooms. One HQ authority serves both floors even if everyone enters. |
| `{"mode":"drain","owners":48,"siteLimit":128,"capacity":128,"venues":["casino","arcade","studio","sphere","hq"]}` | Retain private services. Stop new admissions and new voice handoffs. Preserve existing routes while they empty. |
| `{"mode":"legacy"}` | After verified drain, disable the split while retaining v7 and its binding. |

In production add the full approved `sha`. While `PERSONAL_BEDROOMS` is on,
a new split requires both limits set to the same value (64 or 128), character repositories, destination
admission and an explicitly open `hq` route. Both floors use `island-hq`.
[Partitioned island sockets](movement-ownership.md#partitioned-island-sockets)
describes admission, door ownership and voice restarts. A drain remains
available for rollback. Keep the same routes and limits while draining.
Check the original `island` Room for surviving connections as well.

For the first production switch from roster to partitioned, choose
`from_roster` in the production workflow with the approved split profile.
The workflow runs `scripts/roster-cutover.mjs` to check the live source before
publishing the private services and again before interrupting play. The
temporary island (`worker/src/paused-island.js` and `worker/src/roster-pause.js`) pauses admissions
and new voice sessions while keeping cleanup available. It disconnects
players with the ordinary retry signal. Only this deployment accepts the
job's private check for empty island and aquarium Rooms, including reconnect
holds and Room media cleanup. Two consecutive passes open the way to the
split. A timeout restores roster and fails the run. Check the live version
and correct the pinned profile before retrying. If interrupted or the final
publish is uncertain, inspect the live services first. If the temporary
island is still serving and split admissions never opened, set
`MULTIPLAYER_PRODUCTION_PROFILE` to `{"mode":"roster","sha":"<approved rock SHA>"}`
and run the manual production workflow with `from_roster` off. Once split,
use drain. Leave `from_roster` off for subsequent deployments.

`siteLimit` defaults to 32. The directory checks `SITE_PLAYER_LIMIT` in the
same transaction as the seat reservation. Pending arrivals, reconnect
holds and travellers each take one seat. A return or replacement reuses
it. Lowering the limit blocks new accounts until enough have left. Missing
or invalid production limits refuse new accounts. Unprofiled staging
campaigns retain their previous 1,000-account limit. Leave `HOME_SEATS`
unset. The per-owner limit stays at 32. HQ takes at most 128 players.
A drain retains HQ and keeps room for 128 returning players even if the
rollback profile omits the route or names the smaller size. This grants no
new admissions.

The optional `venues` list selects among `casino`, `arcade`, `studio`,
`sphere` and `hq`. The optional `unlinkedLands` list names lands whose
players stay unseen from other numbered homes (`LANDS` in
`worker/src/linked-zones.js`, for example `["byzantine-keep"]` for Valhodl).
It undoes the link for one land without changing where anyone is placed. The
aquarium retains its original presence boundary. Never shrink
the pool or withdraw a route with live, held or returning accounts. To turn
off the handoff optimization alone set `transfer` to false. To return to
local voice set `voice` to false with suppression and transfer off.
The alternate voice provider, synthetic campaign and separate Hunt pilot
remain outside the production profile.

Run these checks from a combined tree. The production rehearsal uses
temporary local bindings, synthetic sessions and disabled
outbound traffic. Each bedroom run (64 or 128) keeps bedrooms enabled, creates a
temporary D1 database from the migrations and checks a locked door while
the other players follow the travelling account in their rosters. All players then
travel to HQ together. Check each roster, the owner's access and the
visitor's refusal, return to the original homes and let the reservations
expire. The other sizes exercise public areas only. The final two commands
check a valid staging configuration and rejection of an incomplete one.

```sh
node --test scripts/multiplayer-release.test.mjs scripts/multiplayer-rollout.test.mjs \
  scripts/campaign-browser.test.mjs scripts/phase-b-startup.test.mjs \
  scripts/operator-clock.test.mjs
node scripts/partition-journey.mjs --production-profile
node scripts/partition-journey.mjs --production-profile 64
node scripts/partition-journey.mjs --production-profile 128
node --test worker/test/hq-destination.test.mjs
MULTIPLAYER_PROFILE='{"mode":"partitioned","owners":48,"siteLimit":128,"capacity":128,"venues":["casino","arcade","studio","sphere","hq"]}' node scripts/multiplayer-release.mjs staging island
# Negative check with bedrooms on. This must reject the missing HQ route and limits.
! MULTIPLAYER_PROFILE='{"mode":"partitioned","owners":48}' node scripts/multiplayer-release.mjs staging island
```

### Staging handoff

For a consolidated PR, select its branch in the manual staging workflow and
leave `multiplayer_tree` empty. Check the workflow run's head against the
reviewed commit. Leave `sha` out of the staging variable. The separate
`multiplayer_tree` input is for rehearsing multiple unmerged branches with
`scripts/multiplayer-tree.mjs` and the reviewed tree from `heads.json`.
Production has no unmerged preview path.

### Routine production releases

For an unchanged multiplayer configuration, one maintainer at a time runs
`npm run release:production` from a trusted copy of OBL with Git, Node 22 and
`gh` signed in to GitHub.com. Use an account with Maintain or Admin access
that can comment on [#1480](https://github.com/OogaBoogaX/oogaboogaland/issues/1480),
update the repository variable and dispatch and watch Actions. Complete
[any required staging](pull-requests.md#after-the-merge) first.

1. Review the commits since the last successful OBL production run, the
   comparison link and the saved profile. Check mode, limits, routes and
   voice settings. The command fetches official `rock` into a temporary
   checkout and runs its preflight with the proposed SHA. For just this
   preview, use `npm run release:production -- --dry-run`. It reads GitHub
   without posting, changing the variable or dispatching.
2. Enter the full SHA to approve and release that commit. Any other answer
   cancels. The command records the decision on #1480, updates only `sha`
   in `MULTIPLAYER_PRODUCTION_PROFILE`, reads it back and repeats preflight.
   It checks production, the profile and `rock` again before dispatching
   **Deploy OBL production** and watches the returned run. Actions verifies
   the commit and profile together before building and again before publishing.
3. Follow the [post-deploy checks](../README.md#deploying-to-cloudflare).
   If interrupted, inspect the issue, variable and Actions run before retrying.
   These are separate GitHub writes. A recorded approval or updated variable
   can remain even if no run started. Never overwrite another maintainer's
   change or reuse approval for a later merge.

### Manual production dispatch

Use the [release profiles](#release-profiles) procedure for changes to settings,
cutovers, drains and recovery. Each needs separate review. Confirm the exact
`rock` commit on #1480 and set the profile's full `sha` to that approved commit.
Do not clear the variable or refresh approval automatically to pass a failed run.
In **Actions → Deploy OBL production → Run workflow**, select `rock` and leave
`profile_digest` blank. The guided command supplies it for routine releases.
Leave `breakwater` empty except for a separately approved
[owner visit](breakwater-pilot.md#one-production-visit) or
[shared release](breakwater-pilot.md#shared-release). Never combine either with a
roster switch or a drain. Stopping the land alone does not repin the island profile.

Before dispatching, from the exact approved checkout, a maintainer can
validate the saved profile without writing any configs or deploying:

```sh
test "$(git rev-parse HEAD)" = "$(git ls-remote https://github.com/OogaBoogaX/oogaboogaland.git refs/heads/rock | cut -f1)" && \
  MULTIPLAYER_PROFILE="$(gh variable get MULTIPLAYER_PRODUCTION_PROFILE -R OogaBoogaX/oogaboogaland)" \
  RELEASE_SHA="$(git rev-parse HEAD)" node scripts/multiplayer-release.mjs production preflight
```

The production workflow repeats that check before build and check, and its
deploy job still renders and validates the pinned profile again before D1
migrations or private service publication. If Rock moves between approval
and dispatch, stop and obtain approval for the new revision. Only the manual
production workflow on `rock` may prepare it. The renderer uses the
target environment throughout and sets `MULTIPLAYER_RELEASE=partitioned-v1`
only on the opted-in production game services. No production activation
or provider permissions follow from a local pass.

The three Worker publishes are sequential. Inspect the previous private
versions and keep them compatible with the running island. A failure before
island publication can leave a private service updated. Restore that service
to its recorded compatible revision or resume the same reviewed release.
The drain profile only updates the island. Verify zero seats, sessions,
pending repairs and private links before switching to legacy.

A pose names its player's land in the drawing sample (`outside-look.js`), and
their step on a crossing between levels. A
movement or motion Worker from before either refuses such a sample and the whole
batch with it, outdoor players included. Release all three with `partitioned`
first. Never `drain` onto an island that sends lands while either private
service is older. To go back, restore the island first, then motion, then
movement.

Use `node scripts/partition-config.mjs island partitioned` and the corresponding
`movement` and `motion` commands to **inspect** the three service definitions.
Use the same commands with `drain` to prepare the reverse path. The renderer
writes JSON to stdout. Keep relative entry and asset paths rooted beside the
original configs. Do not replace the checked-in defaults. Start with the
existing venue limit. A larger island-profile capacity requires the matching
page and drained legacy clients. Leave private match allocation off until
the separate Arcade exercise. The isolated campaign has its own six roles
and no shared staging player namespace.

The local runs use synthetic identities. They establish neither an audio
quality target nor a live concurrency limit. Real SFU and device evidence,
the casino active-hand exercise and Ooga Chat handback remain independent
gates. Production needs reviewed bindings, migrations and an explicit
activation change after acceptance. Never impersonate staging with a
production environment variable.

## Prepare a record

Use a fresh private working directory outside the repository. The example creates a blank record.
Keep completed records in the approved evidence store. Post only reviewed aggregate summaries and
references on #1480.

```sh
records=$(mktemp -d)
node scripts/multiplayer-rollout.mjs --template 0 > "$records/0.json"
node scripts/multiplayer-rollout.mjs "$records/0.json"
```

The blank record returns `hold`. Generate each subsequent template with its gate number (0 through 5).
After recording the first two reviews, check both together with
`node scripts/multiplayer-rollout.mjs "$records/0.json" "$records/1.json"`.
Always supply the complete chain from zero in order, one local JSON file per gate, up to 1 MiB each.
Run the local contract checks with `node --test scripts/multiplayer-rollout.test.mjs`.

| Exit when checking records | Decision | Operator action |
| --- | --- | --- |
| 0 | advance | The submitted chain supports a reviewed technical step. Obtain permissions for the next one independently. |
| 1 | hold | Leave the existing proven path in place. Check missing or inconsistent fields, file format, links, prerequisites and review decisions. |
| 2 | revert | Stop the attempt and follow the recorded recovery procedure. Preserve the failure timeline. |

The output lists fields under `missing` and `breaches`. A reported failure takes precedence over incomplete
fields in a readable chain. A misplaced record fails the order check and is inspected for breaches in
both the expected and declared gate. The accounting projection and sum of reported charges are checked
against their limits even if the summary is missing. Either the connected or occupied peak can prove
a venue exceeded capacity. Malformed files or an invalid number of files stop assessment. Respond to live
incidents immediately even if the record is incomplete. Never erase a failed run. Archive it, link its
remediation, then submit a fresh attempt and repeat dependent reviews when assumptions change.

## Import settled costs

Version 3 records require the aggregate `accounting` block from a version 2 cost report. Use the blank template
to plan a gate. After collecting the results, import a #1490 `--settle` report into a
**new** held record, preserving the original approved plan for comparison. Older records
without these checks stay on hold. This local example needs the three corresponding
draft tools available and the Worker data generated for #1482.

```sh
node scripts/island-crowd.mjs --metered --seed 1482 --players 16 > "$records/usage.json"
node scripts/island-costs.mjs --settle "$records/usage.json" > "$records/costs.json"
node scripts/multiplayer-rollout.mjs --import 0 "$records/costs.json" > "$records/imported.json"
node scripts/multiplayer-rollout.mjs "$records/imported.json"
```

The last command must return `hold` (exit 1). Local evidence remains `offline` even if
the rest of the record is completed. A staged report requires a private controller result
and separate provider observations. For gates 3 and 4 supply the distributed case first.
The importer copies aggregate fields and hashes the original file bytes into `rawUnits`
and `monthlyProjection`. Preserve those exact bytes in the approved evidence store.
Check the digest and contents manually before review. No signature verification is performed.

Reapply the approved limits and record the actual environment and gate interval. The check
matches each controller run to its case, enforces the seed and ordered windows within the gate,
and rejects more signed-in players than allocated slots. It matches actual spend to the sum of
the cases and checks each controller ceiling separately. Keep full numerical precision in the
record. A cheaper layout cannot offset a ceiling breach in another. Imported counts never
populate achieved concurrency, listening results, hardware performance or approvals.

## Check cleanup and failover for each layout

- Exercise `controllerLoss` in the isolated test environment. Remove coordination, verify the
  independent guard fences the run, test a lost reply and prove the next run cannot enter early.
  Archive interrupted drills separately from the fully drained runs submitted for pricing.
- Each submitted run needs a positive cleanup receipt at or after its end, before the next
  layout starts and within the gate review window. The adapter must report zero outstanding
  resources. Check the actual provider state independently. Simulated evidence deliberately
  lacks a receipt and transport metrics. Changing its source label alone cannot clear the gate.
- For a transport canary or any activity on the new link, interrupt delivery and verify a
  successful reconnect, fresh baseline, receiver traffic and replies in **each** layout.
  Record `recovery.linkMs` from interruption to restored usable delivery. Use the approved
  `linkResetMs` limit. Link the per-case timeline in `recovery.ref`, including failed writes,
  fallback RPC, retries, missing batches, baseline sequence and confirmation on both ends.
  An aggregate counter alone cannot establish ordering or that no clients missed recovery.
  A transport canary needs both physical data counts (`messages`, `receivedMessages`) and
  logical counts (`batches`, `receivedBatches`). One through eight logical updates fit in each
  message. Count each received envelope and reply once on the bill. Report losses across
  the same fully drained interval. Historical uncombined reports cannot clear this canary.
- For automatic placement, create a hotspot and verify a real automatic move or new overflow
  owner. Check the serving owner and prior generation after injected failures and during drain.
  Record `recovery.placementMs` from overload to stable ownership and cleared repair work.
  Agree `limits.placementMs` before the attempt. There is no default stability target.
  The timeline must show bounded retries and exactly one committed owner per participant.
- A remaining repair, a committed automatic placement with placement off or in shadow mode,
  or a recovery over budget calls for reversion. Missing observations hold the case.
  Unused features on the current proven path can retain zero counters. They receive no
  credit for a successful canary.

### Check the island connection lifecycle

With the routing and ownership drafts available, run a separate offline rehearsal. Use
280, 500 or 1,000 fixtures. Gate 0 here is a single-case file format check only.

```sh
node scripts/island-routing.mjs --combined --players 1000 > "$records/dense.json"
node scripts/island-costs.mjs --settle "$records/dense.json" > "$records/dense-cost.json"
node scripts/multiplayer-rollout.mjs --import 0 "$records/dense-cost.json" > "$records/held.json"
node scripts/multiplayer-rollout.mjs "$records/held.json"
```

Expect exit 1 and a hold. The import keeps selected counts in `rehearsal` for inspection.
It cannot supply a cleanup receipt or populate staged network measurements. Inspect the
#1490 sensitivity table independently. A local simulated failure does not measure provider
latency or prove a monthly rate, device performance, voice behavior or an admission limit.

For combined placement and transport canaries in gates 4 and 5, include a separate
10–64 owner drill within the configured `movementOwnerLimit` in each layout's
approved window. Supply `network.lifecycle` in the
matching cost report. When included earlier the same checks apply from two owners.
Capture the window from fresh link establishment through teardown.

- Place a known, mutually authorized outside group (`outside`) together. Check one
  observer on each active owner. Record distinct observer owners (`observers`), the
  smallest number of other group members delivered (`minOthers`) and the owner count
  (`owners`). Each observer must receive all other eligible poses. Keep private, distant
  and filtered visitors out of this comparison. Preserve the sampled group and actual
  peak region as separate evidence.
- Record `peakLinks` across the graph and per-owner `maxIncoming` and `maxOutgoing`.
  The current two-hop implementation allows at most eight each way. Break a link, send
  new motion and check every other owner received it (`restoredObservers`). Include
  `linkRecoveryMs` in the worst per-case `recovery.linkMs`.
- Resume a held connection and replace a tab. Count `resumes`, `replacements` and both
  old generation refusals (`staleRejected`). Lose a release, cold-wake the directory
  and count completed repairs (`repaired`). Set `limits.repairMs` before the run.
  Measure `repairMs` from failed delivery until successful cleanup, including retries.
- A remaining seat or link (`seatsLeft`, `linksLeft`) or exceeded recovery budget calls
  for reversion even if a separate receipt is missing. Check the failure timeline for
  ordering and unauthorized deliveries. Aggregate counts cannot prove either.

### Match the cost observer and the physical drain

Every staged layout needs the controller's cost `monitor` from the #1490 settlement.
Review the cumulative account usage, maximum interval between readings, the tail reserve
and the cause and time of drain. Include the final interval to shutdown. A 15-second
gap loses supervision and calls for reversion, as does an observation plus reserve over
the grant ceiling. A missing or inconsistent summary holds the review. A cost-triggered
drain or uncovered final charge also holds it. Reconcile the provider bill and revisit
the reserve before repeating. A successful drain by itself cannot establish the full
approved duration and workload. Compare those with the original plan even for deadline
or operator drains. A local rehearsal has no monitor credit.

When both placement and transport are canaries, require `islandDrain` for each layout.
Capture #1494's two-pass adapter receipt under the same run ID after independent resource
cleanup. All 32 physical homes and motion peers must participate, including homes with
no reported occupants. The two scans must span one to ten seconds and finish inside
the gate before the next run starts. Missing or stale evidence holds the gate. Leave
admissions fenced and investigate blocked links, held seats or a nonresponding node.
Never infer that a receipt authenticated itself or that the island will remain empty.

## Operator runbook for a staging drill

Begin from a trusted integrated build containing #1493, #1494, #1501 and
#1502. Before provisioning anything, run the following **local** command.

```sh
node scripts/island-supervision.mjs .
```

During development, replace the dot with three trusted checkout paths for
#1494, #1501 and #1493 in that order. The process uses mock storage, clocks,
inventory and usage with the real controller, guard, CPU delivery, pricing,
supervisor and review code. It must report three windows, automatic drain,
cleanup and a held review. It cannot issue tickets, contact a network service
or create an admissible staging report.

### Prepare the operating environment

Do not install an issuer in either island deployment. There are four distinct
trust boundaries. Give each host only its listed capabilities. The binaries
do not supply environments, accounts, tokens, provider APIs or billing approval.

| Host | What the operator must supply |
| --- | --- |
| Dedicated campaign | Follow #1494 `docs/island-crowd.md`. Use the pinned crowd origin and separate storage. Name the controller object `campaign` and guard `guard`. Bind independent cleanup, a run-specific secret grant, a private isolated Room namespace and only test data. Separate the controller, Room, generator and cleanup binding sets exactly as listed in their source. Never give test code island namespace access. |
| Resource owners | Independent, expiring machine and media resources, private signaling broker and authenticated per-run inventory. Machine and media services must implement idempotent `fence(run)` and fresh `status(run)` for the five-resource cleanup check. Enforce run expiry even when the generator, operator or controller disappears. Confirm a blocked provider cannot trigger a broad cleanup. |
| Staging island | A server-enforced participant allowlist, disposable game data, approved staging switches, room and directory reads, optional motion and pressure feeds, independent rollback owner and device clients. Fixed-home fixtures omit dynamic routing. The separate partitioned profile below exercises real placement in isolated namespaces. Neither profile reaches a live island Room or qualifies as a live site test. Never forward their tickets or player headers. |
| Private operations | Trusted command, cost observer, guard and independent hazard signals. For placement drills supply restricted Inspector CPU submission and drain reads under a separate staging proxy. Use synchronized clocks, dated prices, remaining allowances, cumulative measured counters, owner-level usage deltas and worst-case remaining charges. Restrict access to the evidence store. |

For the deployment under review, check the staging flags, deadlines and rollback
commands with the service owners. Test refusal of an expired ticket, wrong
origin, production environment, unavailable cost feed and a missing delivery
receipt before adding load. Never try a synthetic credential on a public
deployment. A local refusal test is available in
`worker/test/crowd-controller.test.mjs`. Keep these checks separate from any
provider test. If account metrics arrive too late for these windows, use a
trusted local usage meter with an independently reviewed upper-bound reserve
or leave that test blocked. Never use a cost-model CPU estimate as provider
evidence.

### Choose the isolated protocol profile when no media is authorized

For the first private placement drill, run `node scripts/island-campaign.mjs`
in the combined checkout before considering any provisioning. The local
exercise uses the actual Room, movement and transport services with 33
fixtures and checks inventory after expiry. Follow #1494's six-role
`scripts/crowd-config.mjs` procedure. Review both bootstrap and complete
outputs. The generated configuration intentionally omits grants and public
routes. It requires a separate reviewed private operations host. Keep the
controller run ID and generator count identical across roles, grant and
supervisor. Do not bind external media or VMs to this profile.

The generated `GeneratorControl` service owns protocol-only machines.
Use its private `start(config)` and `pulse(run, machine)` and submit the
returned per-machine stats to the observer. All publishers must be zero.
The machine inventory and guard check the dedicated generator objects and
the absence of media authority. Include the measured generator requests,
duration and cleanup tail in the #1501 reconciliation. The last independent
cleanup retry accommodates the socket reservation expiry. Use the #1493
synthetic plot with the assigned run ID to compare current movement owners
and physical socket homes. Keep real media and device trials separate.

### Start and observe one authorized run

1. Record the approvals below, approved plan, generator profile and forecast
   in the private store. Include terrain projection and movement bounds,
   expected media access, machine ranges, granted headroom, maximum delay
   and phase durations. Run the #1501 cost forecast first. Keep the operator
   bearer out of URLs, logs and artifacts. Keep ticket issuance disabled
   unless that additional scope has been expressly granted.
2. The approved operator starts the single grant through the dedicated
   controller's authenticated bodyless POST. Read `status` and match the exact
   plan. Use its `started` epoch milliseconds for `startMs`. Record the
   independent guard's deadline. The operator alone sends `heartbeat` while
   monitoring is healthy, well inside 30 seconds. A successful status read
   does not refresh the watchdog.
3. Instantiate the following in the trusted operations host. Here `limits`
   contains `environment: "crowd-staging"`, `runId`, `startMs`, `machines`,
   `maxLagMs`, `arrivalMs`, the grant's `capMicros`, a positive approved
   `drainMicros` no greater than that cap and optional `venue` limits.
   Keep this host separate from both public Workers.

```js
import { operationsFeed, reportCost } from "./scripts/island-costs.mjs";
import { watchCampaign } from "./scripts/multiplayer-rollout.mjs";

const { runId, startMs } = limits;
const deliver = partitioned
  ? operationsFeed(controller, inspector, { runId, startMs, prior, rates, storage })
  : async window => ({ reading: await reportCost(controller, {
      runId, startMs, prior, rates, at: window.end, counters: window.counters, tail: window.tail
    }) });
const observe = watchCampaign(controller, guard, limits, deliver);
const result = await observe({ usage, generators, hazards, venue });
```

4. Supply contiguous one-to-five second `usage` windows with `run`, `start`,
   `end`, `counters` and `tail` per #1501 `docs/island-costs.md`. Use a
   single baseline through cleanup. For the partitioned path also supply
   `owners` and `rows` with genuine per-home measurements. If the first
   interval has no physical owner traffic, use the cost-only path for that
   isolated run or postpone the placement drill. For cost-only windows include
   storage charges once in `otherUsd`. For a venue, take a private
   `venueWindow` sample before closing each matched provider interval. Start
   with the venue empty. Set every hazard in the template from actual
   independent observers. Do not fill missing fields with zeros.
5. Pass `generators: []` for the first window, before reserving anything.
   Only a `watch` result permits continuing under the existing approval.
   Start one private #1494 generator per approved range. Advance each
   `pulse()` at 100 ms and report `stats()` once per observation, including
   during quiet phases. Use one result per assigned machine. Missing, repeated,
   stopped or saturated machines invalidate the run. Never overlap reads.
   The supervisor accepts a future scheduled arrival only until its start
   time. Include the initial observation when planning ramp time.
6. Record elapsed time, intended and actual populations, welcome count, input
   lag and loss, forecast versus measured spend and reserve. Collect device
   measurements with #1493 `scripts/island-diagnostics.mjs` on opt-in debug
   clients. Use short-lived private canvas views only for synthetic positions.
   Collect actual audio identity, unauthorized-signal checks and decode gaps
   separately. No recording is required. Hold phases through adoption by
   every machine. Keep operator commands, timestamps and phase changes with
   the report. A one-minute trace cannot establish a sustained pass.

### Stop, reconcile and review

- A lost heartbeat, missing observation, hazardous event or rejected generator
  ends the attempt. On `stop`, freeze new work immediately and call every
  host's local `stop()`. If unconfirmed, repeat the emergency stop through the
  independent operator path, fence resources and inspect the guard. Do not
  treat a client disconnect as cleanup. Keep the first failing evidence.
- For a planned or automatic `drain`, stop new admissions, finish each
  outstanding lease via the next exchange and retire all media. Switch from
  population monitoring to direct `deliver(usage)` during teardown while the
  controller is still active. Continue independent hazard monitoring and
  prohibit renewals. Inspect terminal `controller.result(runId)` and
  `guard.alerts(runId)`. Require a matching drained settlement, no reservations,
  confirmed cleanup and independent provider inventory. Follow the blocked
  cleanup procedure in #1494 after six unsuccessful attempts.
- For island drills apply the admission fence, reconcile games, leases,
  payments, locks and remote subscriptions and collect the two-pass drain
  below. Charge all remaining machine, relay, storage and cleanup usage to the
  same run. Preserve final independent provider totals even after supervision
  stops. A teardown cost larger than its reserved tail blocks advancement.
- Submit the ordered cases to #1501 `--settle`. Keep incomplete, stopped and
  cost-limited runs as separate failed evidence. Use `--compare-links` only for
  separately approved, quality-matched RPC, stream and hybrid cases. Import
  using the local commands above and review against the preapproved record.
  The cost report cannot establish identities, audible quality, lifelike
  collisions, completed gameplay or any public capacity claim.

## Before any traffic

1. Identify the exact page and Worker revisions, staging region list, topology, per-owner seat cap,
   unsigned 32-bit seed, update strategy, rollback owner (an on-call role), flags, stop conditions
   and resource ceilings. Set `environment` to `staging`. Document how the operator can stop admissions
   and end machines, grants and media if the controller disappears. Hold if any required control is absent.
2. Get separate dated references for the operator's test scope, authorized spend, data handling and
   maintainer-approved thresholds. Include the exact case targets, device list, sampling window, failure
   criteria and budgets in the approved plan. Confirm authorization for real media and account quotas.
   A zero-cost estimate still needs a spending decision. Verify the approvals against the submitted
   values and actual build before relying on them. A syntactically valid reference proves no authority.
3. Use UTC seconds such as `2026-12-01T10:00:00Z`. Approval times must precede `startedAt`. Record the
   end of cleanup in `finishedAt` and review afterwards. Copy the preceding review reference into
   `previousReview` (null at gate 0). Start after that review. Gate 5 needs a separate `thousandRun`
   approval after the gate 4 review, distinct from that review and the operator approval.
4. Use an HTTPS artifact path without credentials or a `sha256:` digest followed by 64 lowercase hex
   digits. Maintain an access-controlled digest index. Use distinct review links and a unique #1482
   `runId` per case. Never include secrets, signed URLs, account or session identifiers, pair histories,
   IP addresses, raw audio or packet captures. Follow [privacy.md](privacy.md).

## What to prove

The table describes future exercises. Keep every untested capability disabled or on its last proven
path. Each drill needs an explicit result and evidence. For controls outside the active scope, show
the disabled or existing path under the corresponding fault. Hold if evidence is unavailable.

| Gate and cases | Workload and evidence |
| --- | --- |
| 0 · `baseline` | Confirm #1481 counters, #1482 isolation, expiry, independent stop and cleanup, and #1490 budgets. Exercise ordinary movement, a crowded pile, reconnect holds, a full room and a drain to empty. Compare simulated signaling against actual media with controlled synthetic speech. |
| 1 · `twoRooms` | Move once across sea level and back. Check #1483 roster counts above and below, #1484 mutual links, revocation and private isolation, and #1489 audio under present limits. Get OC and casino owner sign-off. This step can proceed before movement sharding. |
| 2 · `twoOwners` | Keep 32 hard seats per owner. Use two observers and one driver. Fill to one free seat and race reservations. Exercise #1485 transfer and #1486 delivery through host loss, cold wake, a stale snapshot, failure before commit and a lost acknowledgement afterwards. Verify one live driver, accessible travel and restored voice. |
| 3 · `distributed`, `pile` | Match the seed, target and actual signed-in counts, and accounting player counts across layouts. Pack at least 200 into the pile region. Exercise moving boundaries, overlapping owners, #1487 prop contention and duel consent, #1488 destinations and hearing across owners. Verify table continuity under #1025 and live-hand recovery under #962. |
| 4 · `distributed`, `hubConcentration` | Sustain at least 500 live signed-in sessions in each layout. Include bursts, crossings, a reconnect surge, a busy venue, directory and relay outages, a realtime deploy and a quiet drain. Measure degradation and remaining device, backend and spend headroom. |
| 5 · `thousand` | Independently run at least 1,000 live sessions. Verify directory and relay, current account quotas, real SFU traffic, budget, largest hot region and admission above the supported load. An orderly refusal must preserve admitted sessions. |

For gates 3 and 4 the crowded case must have a larger hot region in both the plan and the result.
Use a meaningful difference pre-approved with maintainers. Site totals alone cannot establish a dense
gathering, and a 500-session result cannot support a 1,000-session statement.

## Measure the same thing twice

Set `target` before each attempt and record `actual` for the same sustained observation interval.
Each actual count must reach its target. Use one observing phone in the selected region at a time,
and report the conservative supported counts across the required phone matrix. Preserve per-device
results and simultaneous observations in case evidence. Combining unrelated peaks invalidates the case.
Quiet, isolated, empty and failure intervals belong in the drill evidence alongside that loaded interval.

| Field | Count during the observation |
| --- | --- |
| `signedIn` | Concurrent distinct admitted signed-in players, excluding duplicate tabs and reconnect holds. |
| `hotRegion` | Players in the busiest defined physical region across all its owners, including the observing phone. Record the boundary in the topology. |
| `voiceSessions` | Distinct signed-in players connected to voice across the site, including the listening phone. |
| `talkers` | Concurrent active speech publishers among those sessions. |
| `receivedStreams` | Distinct authorized remote players whose microphone media actually arrives at that phone. Count a player once even across overlapping subscriptions. Linked players can be elsewhere and quiet tracks can still arrive. |
| `visible` | Distinct remote live players from this region drawn on that phone, including recognizable reduced-detail models. Exclude self, ghosts, NPCs, hidden and culled bodies. |
| `interactive` | Visible remote players with verified targeting and permitted interactions on that phone. Exclude purely visual representations. |

The observation needs at least one remote interactive player, an incoming stream and active speech.
These are consistency checks. Set product targets explicitly. For example, seeing 199 others at the
pile requires a target of 199 visible and independent phone results. Report missing, culled, reduced
detail and fully interactive bodies separately. Measure eligibility, subscriptions, arrival, intelligible
playback, mute, first syllables and overlapping speech independently. A low stream count cannot establish
that everyone heard everyone. Reject any optimization that changes who can hear whom or degrades quality.

Record milliseconds as ordered `p95`, `p99`, `worst` values. Include sample sizes, network, browser,
physical phone models, power state, quality tier and controlled speech conditions in `phoneMatrix`.
The template seeds discussion values from #645. Maintainers must confirm all limits before testing.

| Measurement | Comparison |
| --- | --- |
| Server tick lateness, mirrored movement age, explicit Join to controls | p95 strictly below the confirmed limits (initial suggestions 50, 400, 2,000 ms). Set `joinOffered` false and leave `joinMs` null when Join is absent. |
| Local input to response and frame time on each named phone | p95 at or below the approved limits. No defaults. |
| In-range audio interruption | Worst gap at or below the approved limit. Any ordinary transfer that restarts audio fails independently. |
| Forced realtime reset | Worst restoration time for each of the two observed links and voice separately, at or below the agreed bounds (initial suggestions 30 s for each link and 90 s for voice). |
| Cost | Total gate spend `runUsd` and projected `monthlyUsd` each at or below their own ceiling. |

Attach #1490's dated price assumptions, allowance allocation, scenario mix, marginal spend and
monthly forecast in `monthlyProjection`. Link `rawUnits` to the reconciliation by case and `runId`
with `playerHours`, `objectRequests`, `durationGBs`, `workerRequests`, `cpuMs`, `voiceGB`, `vmHours`,
`transferUsd` and `otherUsd`. Include setup, retries, drain and cleanup. Check budgets continuously
during a run. The local record is retrospective.

## Rehearse recovery before promotion

Record actual switch states as `off`, `current`, `shadow` or `canary`. These fields describe the
implementation under test. They do not create switches. In `canaryScope` document the server-side
allowlist, expiry and excluded destinations without private membership details. In `rollbackProcedure`
record the role authorized for each switch, exact control and last proven value, verification query,
expected convergence time and escalation route. Rehearse each rollback separately.

| Switch | Contain failure and verify recovery |
| --- | --- |
| roster | Stop the new feed, remove stale entries and request a fresh permitted snapshot from the proven source. Check one row per session and private visibility. |
| voice | Stop new grants, expire uncertain permissions, revoke stale generations and reconcile subscriptions before restoring the proven path. Verify a single publication and no unauthorized playback. |
| transfers | Stop reservations. Release uncommitted destinations. Query the committed owner after an uncertain acknowledgement and resume there. Never replay a settlement to infer success. |
| transport | Negotiate the last common protocol, drop stale motion and resnapshot. Preserve ordered control receipts, cap queues and disconnect slow consumers safely. |
| placement | Freeze new assignments to failing destinations. Retain safe existing owners, capacity and reconnect holds while draining. Reopen admission only after reconciliation. |

- Shadow comparisons must have no authority to mutate, reserve, claim, notify or publish. Reconcile
  divergence before widening a canary. On a failed room, backlog, storage loss or control outage during
  travel, bound retries with backoff and jitter. Check replacement tabs, stale grants and revoked accounts.
- The current [staging](../.github/workflows/cloudflare-staging.yml) and
  [production](../.github/workflows/cloudflare-production.yml) workflows are manual. A normal Worker
  release can carry page assets and realtime code together. Record the exact strategy and isolate asset
  publishes where possible. Test old pages against the new server and new pages against rollback.
  Negotiate features explicitly and preserve existing permission checks on older servers. In
  `resetTimeline` identify affected socket classes, counts, reset times and recovery by build.
- Drain with active games, locked rooms and private sessions. Keep old capacity or stop admissions
  while owners settle or migrate. Never route hundreds back into one 32-seat room. Reconcile seats,
  holds, NPC claims, hands, pending payments, receipts and subscriptions before retiring owners.
- Observe a cold reopen and an extended soak. Verify removal of test identities, sensitive logs, audio,
  temporary grants, machines, orphan leases and idle relays. Stop on any recorded hazard. For repository
  checks follow the [failure ledger rules](testing.md).

## Private supervision

The CLI remains offline. An isolated operator host can instantiate
`superviseRun(controller, guard, {environment: "crowd-staging", runId, capMicros, drainMicros})`
for one already approved run. Preapprove the hard ceiling matching the controller
and an earlier reserve point. After each #1490 provider window, call the returned
function once with `{runId, at, hazards}` using that exact observation time and
all hazard counters. Serialize calls with cost observations.
The observer compares controller spend, outstanding reservations, tail reserve
and independent guard peak. It can request a drain or stop. Any hazard, gap,
missing measurement, inconsistent reading or failed drain triggers a latched stop.
If confirmation fails, halt the generators, withhold operator heartbeats, page
the owner and verify the independent cleanup. Persist the result in the failure
timeline. The observer cannot authorize grants, maintain a heartbeat, change
flags, restart a run or advance a rollout.

### Managed browser machines

Use the [supervised matrix](island-crowd.md#start-and-stop-a-supervised-matrix)
in the combined checkout. The five private media roles own the provider,
controller, supervisor, room and cleanup. After their bootstrap, generate
the sixth service with `node scripts/campaign-host-config.mjs "$RUN"`
using the same 32 lowercase hex digits. It exposes no public route.
Provision private TLS ingress with WebSocket upgrades and disabled request
logging. Restrict it to dedicated managed machines. Keep the separate
operator and observer bindings and all provider credentials off those hosts.

Generate one independent 32-byte random token per machine, encoded as
unpadded base64url. Give the gateway only the comma-separated lowercase
SHA-256 hex digests of those strings in zero-based machine order as the
`HOST_DIGESTS` secret. Their count must equal the approved plan. The first
claim fixes the roster. Assign one token to each host via its private
`CROWD_MACHINE_TOKEN` environment variable. Do not pass tokens on the
command line. Set `CHROME` to the local executable. Run one process per
machine inside a supervised process group with independent deadline and
resource limits that also terminate Chrome children if Node dies.

After controller start and the first accepted cost reading, launch all
hosts in parallel. Use an HTTPS origin without a path or trailing slash.

```sh
node scripts/campaign-browser.mjs "$PRIVATE_ORIGIN" "$RUN" "$MACHINE" "$MAX_PAGES"
```

Set the local browser ceiling to the approved allocation. Machine `m` of
`n` owns slots from `floor(m * 200 / n)` up to, excluding,
`floor((m + 1) * 200 / n)`. Each slot gets a fresh browser, a user gesture
and two loopback connections, each on a port of its own. The WebSocket
protocol lets a browser open only one connection at a time to an address and
port. Both reach the voice supervisor on the same slot with a different
`x-lane`, and the gateway admits each once.
A machine starts all its browsers before its claim and none after it. macOS can hold a program's start while it scans the
application, which took 11.0 s when it ended a case on 20 December 2026. The
driver allows a start ten seconds.
The private page focuses Join when ready. Once the page records its first
paint, one native Space press must produce a trusted activation. The machine
opens its next page as soon as that press has gone out, while the page before
it connects over the network. Eight pages in turn took 3.4 of the 30 seconds of
a preparation. Machine clients
can record the synthetic slot and fixed setup stages with `progress(slot, stage)`.
Keep browser errors, local URLs and credentials out of that record.
With `step(slot, way)` they can also note when each of a slot's first 24
chunks passed the tunnel, `sent` by the page or `received` by it. That shows
where a voice start waited, which otherwise has only one total. A chunk can
hold part of a message or several, so it never proves that one arrived. Only
the first connection is noted. The record carries no content, size or
provider name.
When a connection ends, `progress` notes it as `wire-0-` or `wire-1-` with
`closed` or `reset` for the far end, `page` for the page and `refused` when it
never opened. The page opens or goes on with the other one. Losing that too
ends the machine.
Microphone and camera access are disabled.
Keep observations and heartbeats current throughout attachment and renewal.
Attach within 60 seconds of the first connection. Begin the provider session
only once all hosts are ready. The first negotiation must fit its 10-second
lease. A miss stops the run.

The first terminal report seals admission. A host reports only after Chrome
exits. All assigned hosts must report before the independent readback can
confirm zero machines. Missing reports and unknown provider allocations
keep the gate on hold. Inspect the process manager and provider inventory
independently, settle costs, revoke credentials, remove ingress and retire
the gateway with the other roles. Use a new run for a retry.

`node scripts/campaign-browser-check.mjs` exercises one browser entirely
on loopback. With `--refused` that browser's first connection never opens.
Neither form requires credentials or opens a provider session.

### Island drain

Before fencing the island, record all enabled public venues in `drainVenues`.
Enter an explicit empty list only when no venues were enabled. The full island
receipt must name exactly those venues on every required pass. A selective
receipt cannot substitute for the 32-home drain. Keep venue flags enabled
until both observations finish.

## Verify a high-occupancy venue

Keep `destinationCapacity` at 32 unless the private staging placement explicitly
enables a larger value. All five named venues retain one physical authority each.
Numbered island homes remain at 32. For each elevated gate declare a concentration
in at least one case's `venue`. Record the exact Room `name`, `targetConnected`
above 32, approved cumulative limits `maxDeferred`, `maxSends` and `maxSentBytes`,
and evidence references `gameplay`, `lastSeatRace` and `roster`. Demonstrate contested actions at the single
game or door owner and simultaneous admissions from different island homes.
Measure outside routing and venue concentration in distinct phases of the run.
Keep the site population within its approved limit.

Start the #1494 window on the empty venue before admission. Capture the complete
`wire` counters through departure. Require at least one welcome and one roster
delivery per connected peak seat. The counts alone cannot prove who saw whom.
Use `roster` to show a new observer and an incumbent converging after joins, body
changes, private transitions and departures, with no private coordinates leaked.
When voice control ran, attach `voice` evidence of baseline, withdrawal, republish
and unchanged updates for all permitted listeners. Keep audio quality evidence
separate. Count all socket recipients, including those sharing an encoded frame.
Use the payload size before compression, excluding WebSocket headers and media.
Choose both positive delivery budgets for the approved workload and duration.
The offline comparison in #1501 can inform those decisions but cannot clear a gate.

Pass the same `venue` limits with `capacity` to the private supervisor. Include
each new #1494 venue receipt alongside that interval's provider reading. A replay,
missing sample, capacity violation, unexpected reset, send or motion failure,
or exceeded delivery budget stops the run. For settlement import the final receipt via #1490 and match the Room to its
full island drain. Empty counters or insufficient actual population leave the
gate on hold. Crossing occupancy, deferral or delivery limits, losing motion or failing
a send requires reversion. The largest measured peak remains a separate fact from the configured
limit and requires independent approval before any capacity claim.

## Record the decision

Link the largest passing and first failing workloads, failure timeline and any untested boundaries.
If a failure boundary was never reached within budget, state that explicitly. Keep independent
[Ooga Chat evidence](https://github.com/OogaBoogaX/oogaboogaland/issues/669) and
[poker recovery evidence](https://github.com/OogaBoogaX/oogaboogaland/issues/962) in `chatDecision`
and `pokerDecision`. Record owner decisions even when an integration stays disabled.

Set `review.decision` to `advance`, `hold` or `revert` with a dated review link. Keep `review.capacity`
and `review.release` individually `deferred` until their own decisions have evidence. A link can
document refusal. Publish only an independently approved statement on #1480 listing the builds,
duration, concurrent site population, largest region, visible and interactive limits by phone,
simultaneous talkers and incoming streams, failures, exclusions and next decision. Keep the visitor
pilot in #1284 independent of every synthetic result.

### Paired Phase B operation

`worker/src/phase-loopback.js` keeps the operator and generator channels
separate on the local machine. The private media bridge lives in
`worker/src/campaign-hosts.js`. `worker/src/phase-control.js` separates observation
from control. It uses `worker/src/fresh-call.js` for requests that can safely
receive the same call more than once. See `scripts/phase-b.test.mjs` for the
deadlines and the stop conditions.

The trusted operator can call `runCase(id, ledgerFile, host)` from `scripts/phase-b.mjs` in the combined checkout. Use the 19 cases from `phaseCases()` in order. A single ledger covers prior spending, protocol, media and teardown. Stop on the first reservation failure, unconfirmed fence or missing evidence. Keep the outstanding reservation until reconciled. A local wiring rehearsal cannot release that reservation.

Supply distinct private protocol and media bindings with separate run-specific plans, controllers and guards. The protocol generator owns the signed movement fixtures. The browser supervisor controls the smaller continuous two-publisher audio cohort. Bind `host.attach` to authenticated machines, `host.window` to independent per-owner billing deltas, hazards and fresh observed placement, and `host.close` and `host.reconcile` to idempotent shutdown and separate inventory readback. The final usage must include both deployments through cleanup. The operator passes its verified evidence references and enforced budget bounds. Presence of a reference alone cannot verify its contents.

A hazard takes precedence over a lost layout or stalled movement in the same window. Preserve the whole failed placement record even when a hazard ends the run. A campaign stop records the failing observation, generator, hazard, cost delivery or supervision check. For overloads, retain the movement stage and failure and repair counts. The stop line names the earliest fault with its home and age. A window is refused when a home or the directory restarted during the hold, since a new object reports clean counters. A refused inspection carries a fixed label for the cross-check that refused it. Keep the full reservation and verify shutdown even when the last accepted window looked healthy. The Phase B cost worksheet requires the matching directory and owner build with per-member expiry checks and 15-second minimum spacing between durable lease extensions. Keep the three-second occupancy and pressure checks.

The runner checks browser assignment, cost and guard receipts, pulses private generators, rotates speakers, checks quiet intervals and drains both controllers. The first sample follows at least 1.6 seconds of playback after the first rotation. Metering and renewal continue on schedule. A lost sample receipt, a decoder failure, a byte counter violation and a changed inventory each stop the case with distinct diagnostics. On uncertainty the controller and guard expiries still apply. Do not provision a grant if any preflight item is missing. Independently validate the wire-rate ceilings and prior spend, including idle objects and storage. The media cohort tests private delivery. Public account sign-in, zone permissions and physical device coverage remain separate.

Before starting the hold, leave time on both plans for its full length,
the last observation, generator shutdown and the controller's drain margin.
After one minute of observations for a home, project each counter from
its own average rate through the rest of the hold. Include units already
spent during approach. Stop if either projection exceeds that home's
allowance, retaining its number, the counter, usage, forecast and limit.
Never pool capacity across homes or shorten the hold.

#### Connect the private Phase B host

Generate the private operations Worker with `phaseBindings` in
`scripts/phase-bindings.mjs`. Pin both run IDs and the SHA-256 hex digest
of a fresh 32-byte base64url reader key. Omit the operator digest for
inspection. No grant, secret key or public route belongs in this file.
Generate `loopbackBindings` locally and run Wrangler dev on 127.0.0.1
with the two remote service bindings. Keep all bearer keys outside the
checkout. Supply `connect({ port, protocol, media, reader, machines })`
from `scripts/phase-live.mjs` with one distinct key per media host.
Call `probe()` to check each assignment, both controllers, both guards
and empty inventories. A successful probe establishes access only.

A rejected protocol inspection can still supply timing evidence. The local
bridge remembers the last two sets of numeric home timings in memory. A
one-time key scoped to the original reader retrieves the failed inspection
after the stop. Times record dispatch, the home's own snapshot and the
arrival of its reply. The snapshot also records the longest confirmation
wait and message gap, the current pending wait, and the duration and end
time of the last slow confirmation. A stall after sampling may only show
up on a later read. A delayed response can expire before retrieval, and
a bridge restart loses both records. Missing evidence stays unknown.
The client still stops at 3.5 seconds. A receipt can never satisfy a window.

Each occupied home in a live observation reports confirmation and socket
message gap timings in `gauges`. For each, record the maximum, the count
of intervals reaching one second, and the duration and end time of the
most recent such interval. Durations and epoch times are in milliseconds.
`confirmPending` measures the age of an outstanding confirmation at the
snapshot. Compare `outbound.propsReads` and `outbound.propsSends` with
the separate inbound counters when attributing calls to the props room.

After a stop, read the local receipt at the end of shutdown. A miss while
the original request is still in flight leaves the local key available.
For the final protocol probe use the private reader's `finalTimings`
operation with the last occupied home numbers (at most four in Phase B).
It reads only their fenced fixture counts. Compare `gauges.since` with
the live observation before comparing timings or totals, since a restart
resets these values. Keep a missing response unknown. This diagnostic
does not replace the two independent cleanup receipts.

For delayed provider reports, collect a reviewed profile containing the
combined tree, operator, protocol and media plans and config, their
`crowd-staging` environment, budget bounds and maximum, and preflight
evidence. Check the binding inventory for write paths to shared data
before setting `isolated` and `shadowWriteBindings`. Freeze deployment
changes for the run. Pin the origin of the movement exercise to (0, 0)
and set arrivalMs to zero. Record prior charges in the same ledger.
The independent reviewer checks the full ceiling through cleanup and
returns the digest from `reviewDigest(spec, profile, ledgerFile)` and
their identity. Authenticate that record independently. A digest only
binds the inputs and cannot authenticate a reviewer.

After approval, open one browser per receiver with `prepareBrowsers`. On
macOS the disposable test profiles skip Chrome's background key cleanup.
Sixteen concurrent scans held up the system sound check for 17.6 seconds.
Each blank page must resume a silent 48 kHz context, show its clock advancing
and close it within the two-second probe. The probes run together. They
create no track or connection. The private page still needs its own trusted
gesture after navigation. If preparation fails, all browsers close before
provisioning.

Once every browser passes, provision the dedicated pair and operator digest.
Series 49 lost sound three minutes after the browsers had started, so call
`browsersReady(browsers)` again before taking the launch lock. Add the
separate operator key to the connection and pass
`liveHost(link, profile, review, warn, browsers)` to `runCase`. After both
grants are visible it repeats the probe before reserving anything. Every
browser must still be on its blank page with working audio.
Close them all in an outer `finally`. The host samples
both guards, placement, browser inventory, received RTP bytes, generator
frames and upgrades and operator requests. These cumulative counters are
lower bounds. The prepaid meter retains the entire unused reserve and
charges the full maximum after both fresh cleanup challenges succeed.

On the trusted Join gesture each page starts a silent 48 kHz audio context
while its local socket connects. Attachment requires both the open socket
and the completed audio resume. The context can report running before
that promise settles. Closing the socket releases an unused context.
The page reuses that context after the broker accepts the slot. No
oscillator, track or peer is created by the gesture.

Once every browser attaches, `begin` claims all slots and connects the
two publishers. At each following preparation observation renew the
leases, then issue one numbered `join`. Two more listeners request tracks.
After all listeners have joined, any further `join` checks for missing
payload without opening more connections. Record `joined` and `late`
from every reply. Reject a skipped pair or an impossible count. This
exercises sustained voice after staggered joins. Simultaneous voice
startup from one address remains unproven.

Before `begin` both inventories must be empty. During preparation require
no protocol players, no generator reports, no unknown sessions and
exactly two publisher sessions plus the joined listeners. Require two
tracks before the first pair, then twice the joined count. Check the full
inventory again in the observation after every receiver has reported
payload. Only then request the movement phase and start the generators,
alongside one final preparation renewal.

The whole preparation has 30 seconds. Each step must finish within five
seconds of its inspection. Count each preparation renewal from two seconds
after the previous dispatch of `begin` or `renew`. Keep the three-second
lag limit. Charge every observation and require both cost readings and
heartbeats throughout. A refusal stops the case immediately. No generator
starts or ticks after a stop. When the
supervisor reports a failed driver, the operator records a known renewal
stage such as `media` or `room-refused`, or `browser-closed` when a page left
before a driver could name one. An absent reply or an unknown label still
stops the case without copying remote error text. When a window finds the
controller stopped, the message ends with the supervisor's first cause, such
as `by page` ([their meanings](island-crowd.md)).

Every voice reply counts the page connections lost so far. A count that is
absent or falls stops the case. A page that loses both ends it at once, so
every page of a pass had a connection throughout. A pass is reported with its
count. Three or more need an explanation before the case counts.

The first
live renewal is due two seconds after the final preparation renewal
was dispatched. Preparation contributes no hold time or samples. The previous
observation still expires after five seconds. Require the first full batch
of generator rows before reading the live layout, inside that same window.
A fast renewal can finish before the machines return their first tick.
Run the first speaker change
alongside the first live inspection. Wait for both. Then send the first
renewal, and beside it the same cost reading to the two controllers in
parallel. Require both acknowledgments before checking the guards and
sending heartbeats. During any of the first six tones, take the next
observation if it falls due before the tone settles. Send its renewal at
once if at least 700 ms of the tone are left, otherwise after the sample and
the speaker change. Use that result once. The renewal is still due two
seconds after the previous window, and the voice supervisor never has two
calls in flight. Each renewal keeps its own sample and original five-second
window. Wait at least 1,600 ms from the last receiver's payload confirmation
for the first sample and from each speaker change thereafter. That includes
the [Phase B buffer target and loss checks](voice-egress.md). Bytes received
after an observation appear in the next cumulative reading. Each case records the worst and final
per-observation packet loss in `loss.worst` and `loss.final`. Review every entry in `loss.review`
(one-based sample number and increase of at least nine packets). If `loss.requiresReorderingProof`
is true, require evidence that reordering alone explains the final reading before accepting the case.
Never extend the run for a further reading.

During the hold, when no observation was taken during the preceding tone,
send the renewal alongside the two cost reports as on the first live
window. A complete inspection, valid generator reports, zero hazards and
a successful local meter reading must precede dispatch. Waiting for each
remote reply in sequence delayed one renewal by 3,524 ms in series 46.
Count lateness from two seconds after the previous observation ended.
Keep the three-second limit. Wait for the renewal, cost receipts, guard
checks, layout and both heartbeats before continuing to the sample.
A refusal on either path stops the case.

For observation and cleanup replies the host can wait up to 250 ms for the
local clock to reach the unchanged remote timestamp. It checks the clock
again after an early timer wake. A backwards jump during the wait, an
excessive lead or exceeding the five-second window stops the run.

Take the operator's time from the private services, not from the Mac. Its
time daemon can set the clock 200 ms late and step it during a case. Before
the start gate take at least six readings of a service's time, each between
two values of `counter()` in `scripts/operator-clock.mjs`. Pass them to
`calibrate` and install the result with `follow` in every process that
stamps or compares a time: the gate, the case and the cold checks after it.
That clock never leads the services and trails them by at most the quickest
reply. `new Date()` still reads the Mac, so write `new Date(Date.now())`.
Use one set of readings per case and never replace the clock during one.
Readings that contradict each other or are over an hour old are refused.
The start gate judges this clock on readings of its own.

Stop on an ambiguous read. Keep failed reservations outstanding. Use a
fresh pair and review for each subsequent case.

#### One review for an ordered series

Bind the 19 ordered profiles and their projected cumulative charges, prior
usage, operator, build and permitted billing window with `seriesDigest`.
Keep the authenticated reviewer decision, digest and count of approved
cases (`through`) together. A hold or an omitted decision authorizes
nothing. Each plan fixes both run IDs and uses millisecond offsets from
zero for the opening window and hard deadline. Call `authorizeCase` before
installing a grant. It substitutes only the absolute start time and checks
every preceding reservation and full settlement against the ledger.
Use its returned profile and per-case record with `liveHost`. Verify the
actual private deployment against the approved profile before issuing
authority. Stop at the first unapproved case, configuration mismatch,
budget gate or uncertain cleanup. One ingress counter now covers control
requests, all browser machine calls and attempted tunnels. The last 256
requests are held for shutdown and readback.

Before any reservation, the operator challenges both controllers and both
guards. Each must see the reviewed grant, prove its operator scope and
report no saved state or alarm. The generator and browser registries must
also be unused. Only a missing or early grant can be polled again within
the start window. An installed secret alone cannot confirm admission.
After a failed attempt preserve the ledger and lock, remove the grants
and read the same private state again after expiry. No diagnostic read
authorizes a retry or releases a reservation.

Install both grants with future opening times while the private bridge
is disconnected. Leave the controllers and guards idle during propagation.
Open a fresh bridge and wait for the reviewed start time before verifying
the plan. Repeated subsecond reads can keep returning the prior bindings.
A missing grant gets a quiet interval. Never treat a delay as proof.

Use the same named policy on the reviewed series, every budget and the
single ledger. The optional `reviewed48` policy requires $48 controller
caps and grouped generator ticks. A new independent review can authorize
`reviewed60` with $60 caps for the final duration block. Both require
starting below $40. If a second duration block is reserved before
the last case, `reviewed60-two-blocks` permits reviewed starts below $54
with the same $56 drain and $60 stop. The separate `prepaid200` policy
requires explicit approval of a cumulative $200 ceiling and the full
reservation for every case including its shutdown. Both controllers
must carry that ceiling. The entire projected peak must stay below it.
Prior attempts and the diagnostic allowance carry forward unchanged.
A change of policy invalidates approval. One private tick advances up to seven
generators in parallel and returns each response in machine order. Partial
batches stop the run. Record a lost generator by machine number and fixed
code. During operator drain the controller retires a final lease without
issuing a new one. Only a stopped generator with no sockets and a
`drained` or `reserve-refused` result can finish this step. Both controllers
must confirm the drain. A restarted machine always fails the case.

A packed group can reach its target before the first view. Wait for
positive `served` as well as the layout before starting a timed hold.
Keep every approach sample and the original approach deadline.

Each grouped tick has a consecutive ordinal. During the timed hold only,
a group still waiting after one second can send the same ordinal once more.
The whole group shares the original 3.5-second deadline. A machine joins
the outstanding operation or returns its saved reply for that ordinal.
An older request cannot fence the machine or apply movement again.
An explicit failure on either path before the deadline stops the run.
A late stale reply is expected only after the group has a valid answer.

Reserve one extra group per hold minute. Charge each extra ingress and
every machine in the group before dispatch. Stop if another copy would
exceed this allowance. Record `tickCopies` with the ordinal, group size,
send time, delay before copying, both latencies and the winning path.
`began` is when each machine started that ordinal, in milliseconds after
the operator's first send, comparing two clocks. Allow for clock offset.
A value near zero suggests a slow operation or reply. A value near the
copy delay suggests the first request was slow to arrive.
A null latency means no answer arrived before the deadline. Report the
number of copies for each machine, including zero. Individual drain calls,
startup and observation windows never use this mechanism.

The operator's own `status`, `alerts`, `inspect`, `observe` and `heartbeat`
calls follow the same rule during the timed hold. One still unanswered after
one second is sent once more, unchanged, inside its original 3.5 seconds.
So are the voice steps `renew`, `sample`, `rotate` and `quiet`, inside their
9.5 seconds, and each browser machine's `watch`, inside its two. A renewal
waits two seconds before its copy, because the calls inside it are repeated
after one. The first answer decides. Each heartbeat names the cost reading it follows, so the
controller renews nothing twice. The operator numbers every voice step, and
the voice supervisor runs each number once. The run supervisor's tighter
bounds on its own `status` and `alerts` calls still apply. `begin`, `join`, `prime`,
`drain` and every call outside the timed hold go out once.

Allow one copy of each operation per hold minute, both lanes together, and
stop at the next. Every copy takes a request from the case's ceiling.
`callCopies` lists each one with its lane, send time, delay before copying,
both latencies and the winning path, and with the `ordinal` of a voice step
or the `machine` of a watch.

The slower send is followed to the same deadline and must be sound too: a
refusal, a stopped run or a wrong receipt stops the case. A voice step's
second answer must equal its first, and a machine's lease must meet the
machine's own limits. Only lateness excuses two answers, recorded under
`late`. `superseded` is a cost reading, heartbeat or voice step refused
after a newer one was sent. `aged` is a protocol inspection refused because
a home's view was over three seconds old, and for no other reason.
A copied inspection of a crossing hides how long the first one waited.
Treat it as a wait of over one second.

A call can also spend seconds between the operations service and an object
while a later one gets through at once. During the timed hold `status`,
`alerts`, `inspect`, `observe`, `heartbeat` and the grouped tick therefore
carry the operator's deadline, the same in both sends. The service asks a
silent object again on a fresh stub every half second, a machine every
second, and sends nothing in the last half second. The first answer decides.
After an error, or an answer that ends the run, nobody else is asked again.

The service adds at most ten calls to one request. The operator charges all
ten before the request leaves and takes back what its answer did without.
A lost answer gives nothing back. Prepay ten for each hold minute and sixty
more. With fewer than ten left a request carries no deadline and asks each
object once. `callRepeats` lists every request that needed a repeat or got no
answer, with its lane, send time, latency and the repeats for each kind of
object. In the media lane `home` is the registry. The timing receipt of an
inspection carries the same counts.

The private services repeat their own calls in the same way, once, after one
second and inside the first deadline. Each home in `used` counts its second
sends since it started: `hedges` for inputs, `viewHedges` for views,
`controlHedges` for calls to the directory and the shared graph.
`topologyCopies` counts the calls repeated inside the graph rounds that home
took part in. Homes that share a round all count it, so compare each home's
own figure with its ceiling and use the sum only as an upper bound.
`directoryCopies` counts the directory's repeated calls to movement owners.

Each window also says when the two controllers and the two guards started,
in `controllerStarted` and `guardStarted`, the protocol side first. Their
state survives a restart in storage. A changed time is evidence and stops
nothing.

If the requested layout fails during a hold,
record aggregate population, outdoor, moving, inner and outer counts,
owner count and streaming state. Compare the directory's active memberships
with the number of entries tracked by the socket homes. These two reads
are sequential and cannot replace a live assignment. The last failed
operation from each home is summarized as a fixed stage code, `mixed`
for different failures or `none` when no home reported a failure. Keep
the failed sample. The separate pulse counter charges every machine
before dispatch, including individual drain calls and lost replies. Exhaustion
stops the run. Keep the original tick cadence and per-machine limits.
The prepaid plan charges each observation before dispatch, including browser
attachment, approach and hold. The allowance covers the signed interval at
one observation every two seconds. Cleanup has a separate polling allowance
and cannot extend the observation budget.

Keep the cumulative `used` counters for every occupied home in each
window. Each entry includes only its home number, input batches and
selection units (picks). A missing or duplicate home invalidates the
reading. Lost replies and credit discarded on wake remain charged.
