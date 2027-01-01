# Networking inventory

The opt-in [Breakwater pilot](breakwater-pilot.md) keeps the island connection, adds one sandboxed frame
request after consent and opens a separate same-origin room socket only after the player opts into sharing.
During loading and play, even solo, the host periodically posts to `/api/land-travel/check` on the
island. The page carries the current consent version through these checks and requests for frame and
room access. Each check finishes before the next is scheduled. A remote body missing locally can trigger
a download from the island with a bounded number of retries. The production visit
downloads scenery once from the isolated host after consent. On a shared release, joining voice loads
the island's audio worklet. Nearby participants exchange audio through the existing room socket.
The sandbox has no network
access. Return cancels pending requests, closes the socket and restores the island zone. The land
receives only [the agreed data](privacy.md#breakwater-staging).

The [independent room fixture](movement-ownership.md#independent-land-rooms) keeps a private socket
between the coordinator and each occupied socket home. Membership and movement use private Durable
Object calls. The last departure closes the link. The pilot opens none of these connections.

### Enlarged staging destinations

The opt-in venue capacity in the combined checkout selects `venue-motion.js`.
The venue still owns the games and admission. It groups poses by private
suite and generation. A public audience entirely within the near radius
with no table interests shares one rotating cursor and one encoding per
tick. A single failed socket gets a private roster repair. This path
uses the welcome baseline from #1500, excludes incomplete crossings and
falls back to independent delivery when the crowd spreads out. Each socket
receives at most one absolute state frame per snapshot with at most 96
changed bodies.
Up to 32 rows favor nearby walkers and table peers. Remaining slots rotate
through the audience, including a dense pile of walkers in the same spot.
Far casino walkers wait at least three ticks between steps. A seated player
at an unrelated table only sends a changed spot. A listener moving closer
can receive the latest animation even if that actor has since stopped.

The last successful send controls each cursor. A failed write gets one
scheduled retry, and an outstanding final step keeps the flush awake.
Disconnect releases slot state. Socket replacement, audience change and
Room wake rebuild from absolute poses. At 1,000 live sockets the delivery
arrays use about 12 MB in total. The Inspector counters count ticks,
successful recipient frames, pose rows, deferred row opportunities, wire
bytes and failed sends since wake. No new pose history goes to storage.
These budgets need calibration before enabling any larger venue.

What the OBL-Audio prototype (`rules-without-rulers/OBL-Audio`, branch `lab`) already proves, and what this repository has to change to host live players. Line numbers are from the prototype's `lab` branch as of 2026-09-26 and will drift; the file names will not.

## The prototype

A Worker (`obl-audio`, custom domain only) with static assets, one Durable Object room and the Realtime SFU for voice. Its milestones M0–M10 are mostly done; the two-person live checks and 3G throttling are still open, and a "ghost invasion" game has grown on top that this project does not port.

| File | Job |
|---|---|
| `wrangler.jsonc` | assets (`run_worker_first: ["/ws", "/api/*"]`), DO `ROOM` → `Room` (SQLite), vars `POLICY_AUD`, `REALTIME_APP_ID` |
| `src/worker/index.js` | resolves identity, forwards `/ws` and `/api/voice/*` to the room with `x-player-*` headers |
| `src/worker/identity.js` | the Cloudflare Access JWT check (`jose`), the only file that knows who is calling |
| `src/worker/room.js` | the room: presence, snapshots, the voice rules, the SFU calls, the game |
| `src/worker/sfu.js` | the Realtime SFU REST client |
| `public/js/protocol.js` | message catalogue and client-message validation (512 characters max) |
| `public/js/net.js`, `backoff.js` | the socket and its reconnect backoff |
| `public/js/voice.js`, `voicepeers.js` | the two peer connections and the hearing rule |
| `public/js/audio.js`, `fire.js` | the campfire loop, its gain and its shared playhead |

Bindings, vars and secrets: `ASSETS`, `ROOM`, `POLICY_AUD` (var), `REALTIME_APP_ID` (var), `TEAM_DOMAIN` (secret), `REALTIME_SECRET` (secret), and for local dev only `DEV_BYPASS` and `GAME_DEBUG`.

## Identity: the seam to replace

- `identity.js` verifies the Access JWT from `Cf-Access-Jwt-Assertion` or the `CF_Authorization` cookie against `${TEAM_DOMAIN}/cdn-cgi/access/certs`, checking issuer and audience. Missing config is 503, no token 401, a bad token 403.
- The player key is the token's **`sub`**; the name is the part of the email before `@`.
- `index.js` sets `x-player-id`, `x-player-name`, `x-player-avatar` on the upgrade and `x-player-id` on voice calls; the room trusts those headers (`room.js` ~1131) and uses the id as the socket tag and for voice ownership.

Here: identity comes from the D1 session (`getSessionFromRequest` in `worker/src/http.js`), the key is the GitHub numeric id, and the Worker strips any client-sent `x-player-*` before setting its own. Access, `TEAM_DOMAIN`, `POLICY_AUD` and `jose` do not come over.

## The room

- Hibernation API: `ctx.acceptWebSocket(server, [id])`, `setWebSocketAutoResponse` for ping/pong, `serializeAttachment` on every state change, roster rebuilt from attachments in the constructor.
- Persisted state: only `audioStartedAt`. Everything else is memory and is lost on hibernation or deploy.
- Positions: a **15 Hz `setInterval`** sends one `snapshot` of every player only when something moved. Moves are not validated for speed or bounds.
- An alarm every 5 s evicts sockets silent for 30 s (auto-responses count) and restarts the tick.
- Client → room: `move{x,y,facing,ts}`, `ping`, `avatar`, `mic{state}` (plus the game's messages).
- Room → client: `welcome{you,tickHz,serverTime,players,voice,fire{x,y,radius,fullRadius,audio{src,startedAt}}}`, `snapshot{seq,ts,players[{id,x,y,facing,f?}]}` (`f` = inside the fire circle), `join`, `leave{id,reason}`, `kick{reason}`, `voice{peers}`, `avatar`, `mic`.

## One connection per person

On upgrade, `ctx.getWebSockets(id)` finds the older socket and `evict` it: remove the player, broadcast `leave`, send `{ t: "kick", reason: "replaced" }`, then `close(4000)`. The explicit `kick` exists because a server close can leave the client stuck in CLOSING. The client, on `kick` `replaced`, **stops reconnecting** and offers to take over; on `kick` `stale` it restarts. Otherwise it reconnects with backoff (500 ms × 1.7, capped at 15 s, ±25% jitter). Without the stop, two tabs of one person replace each other forever.

Caveats noted there: `webSocketClose` must not call `ws.close()` on its compatibility date, and Chrome's intensive throttling sweeps a tab hidden for about five minutes.

## Voice (Realtime SFU)

- API base `https://rtc.live.cloudflare.com/v1/apps/{REALTIME_APP_ID}`, bearer `REALTIME_SECRET`; `POST sessions/new`, `POST sessions/{id}/tracks/new`, `PUT …/renegotiate`, `PUT …/tracks/close` with `force: true`.
- Browser → Worker → room: `/api/voice/{session,publish,pull,renegotiate,close,leave}`.
- Two peer connections: publish (browser offers a `mic` track, SFU answers) and receive (`pull` returns the SFU's offer, the browser answers through `renegotiate`).
- Who hears whom (`desiredPeers`): listener and speaker both inside the fire circle, the speaker publishing. The room recomputes it each tick and sends `voice{peers}` when a list changes, and **re-checks it on `pull`**, refusing anyone not allowed.
- The client diffs wanted against current peers through a serialized queue: stop and close dropped ones, pull new ones. `welcome` after a reconnect restarts voice.
- Gain per peer falls to silence at twice the fire radius.
- Gap: nothing closes SFU sessions when a player leaves or a socket closes.

Shared Tess adds bounded `tess-guide` messages on the existing room socket, with no new network endpoint; see [Shared Tess](shared-tess.md).

The island's optional TURN fallback adds one same-origin route, `POST /api/voice/ice`. The Worker calls `https://rtc.live.cloudflare.com/v1/turn/keys/{id}/credentials/generate-ice-servers` with its own bearer token. The browser can then reach `turn.cloudflare.com:443` over TLS for WebRTC media. See [Voice](auth-and-presence.md#voice) for the gates and lifecycle.

## The campfire loop

An `HTMLAudioElement` looping `audio/campfire.wav` (from `scripts/fetch-audio.sh`, licence unverified). Time-aligned: the room's persisted `audioStartedAt` goes out in `welcome`, clients play at `(serverNow − startedAt) mod duration` and re-seek past 250 ms of drift. Gain is 1 inside radius 120 and eases as (1−t)² to 0 at 461.

## Carried over, and changed

| Prototype | Here |
|---|---|
| Access JWT, `sub`, email name | D1 session, GitHub id, login or display name |
| 2D positions, no validation | 3D pose on the island, bounds from `terrain.js` `RADIUS` 30 (grid ±31), rate capped |
| campfire circle | the banana pile at the origin (its footprint grows: `pile.visualFootprintFor`) |
| `.wav` in an `<audio>` element | The loop is synthesized in Web Audio. `media-src` allows `'self'`, the two radio hosts and `blob:`. The Genesis Museum plays fetched clips from memory. Before user activation, unmuted Ember Den entry can preload a locally generated silent WAV via `blob:` without playing it or contacting a server. The context waits for activation. Load, error, audio initialization, mute or disposal releases the element and revokes the URL. |
| 15 Hz interval, 5 s stale alarm, kick then 4000 | kick then 4000 kept; the interval became a one-shot flush per pose burst and the alarm runs once a minute (90 s stale), so the room can hibernate |
| hearing rule inside the circle, checked on `pull` | kept, anchored on the pile |
| SFU sessions never closed | closed on leave, sign-out and socket close |

## What changes in `src/js/` for live players

- `crew.create` builds cavemen only from `contributors.roster` (`crew.js` ~431–443) and has no add API. Remote players are a separate pool, `remote-players.js`, rendering `models.caveman(contributors.traitsFor(login))` (any name works) and entering the crew's collision through the existing `ctx.outsideActors` (`crew.js` ~3184), so the NPC logic is untouched.
- A contributor signed in elsewhere would also run as an NPC here: the pool hides the roster caveman with that login while the player is live.
- Local possession goes through `pilot.possess` → `crew.control`, which refuses unless the Ooga is working, chilling or sleeping and built in the active roster (`crew.js` ~4734); a non-contributor needs its own body from the pool.
- The hub has no sound gate; only `weather.js` checks `navigator.userActivation`. The pile loop and voice need an "Enable sound" control.
- `net.js` is started by `director.js` behind `nosim` and `net=0`, as the other feeds are, so the suite stays offline.

## Cross-owner motion prototype (#1486)

`worker/src/motion-batches.js` and `worker/src/motion-interest.js` are isolated
Worker modules. The island still uses its current JSON snapshots. No new connection,
storage, deployment, client flag, identity or private data stream is enabled.

- A trusted control snapshot gives an authorized destination group a unique positive
  safe-integer epoch and at most 1,000 grants. Each actor has a positive safe-integer
  ID and generation, owner 1–64, private session string, zone, frame, explicit suite
  (null for public) and admission decision. Group only listeners with identical
  access and seat filters. Intersect those grants with `seenTogether`, matching
  frames and `pokerSuites.together` **before** assigning slots in ascending ID order.
  A different frame needs an explicit coordinate transform before admission.
- Close each old publisher and view, discard cached poses and rotate the epoch before
  changing ownership, session, audience, zone, frame, suite, seat or grant. Rebuild on
  wake or restart. Session strings stay private to the owner. The receiver can resolve
  aliases from the approved ID and generation map alone. Authenticate both directions
  and bind the epoch and owner out of band. Never reuse an epoch for a different map.
- Version 1 is little endian. Its 16-byte header holds version and owner (one byte each),
  row count (two), epoch (eight, exact integer in binary64) and serial (four, high bit
  marks a full baseline). Each 21-byte row holds slot (two), nonnegative sequence
  (eight, binary64), signed x/y/z millimetres (three each) and heading (signed two,
  ±32767 for ±π). Maximum error is 0.5 mm per axis and π/65534 radians. Reject wrong
  versions, invalid bounds, duplicate slots and stale revisions before committing rows.
- Version 3 carries the same position rows followed by a little-endian uint32 byte
  count. Each row has a one-byte length and that many bytes of ASCII from
  `outside-look.js`: the player's zone, a semicolon, then the numbers for their crossing between levels, health, raised hand, saved hat's revision and drawing. An empty sample clears the previous appearance. Retries preserve
  animation time. A batch without drawing samples uses v1. Malformed data or a
  changed sample at an unchanged sequence rejects the frame. The packed home
  view shares each actor's appearance across listeners. Install readers before
  switching homes on. Drain the memberships before rolling back to v1 readers.
- Queue only the newest pose per slot. Flush on the caller's schedule, test 50–100 ms
  first. The first batch and the first change after two seconds without a baseline
  carry all available poses. On a gap request a baseline. Return cumulative
  acknowledgements. Schedule `repairAt` even when motion stops so a lost last step
  recovers. Three unacknowledged repairs at 250 ms intervals close the publisher on
  the next timeout. Reauthorize with backoff on reconnect. Close idle transports.
- Call `pick` for listener or movement changes and at the returned view's `due` tick.
  The 30 Hz timebase expresses 15/10/5/2/1 Hz for the first 12, next 20, 40, 60
  and remaining bodies across **all** owners. Prioritize eligible targets and active
  table peers, slightly favor existing tiers, and preserve the Room's held chair
  filter and distant walker reduction. Serialize the borrowed rows immediately.
  A quiet stream has no repair or pending movement after acknowledgement and delivery.
- Keep admission, handoff, appearance, equipment, seats, grabs, damage, rest and other
  reliable actions on an ordered control path. No such action is carried by a
  supersedable motion row, only the state they left: health, the hand and the hat's revision. Unsupported versions stay on the established transport.

Local checks use `npm run build:worker-data` followed by
`node --test worker/test/{motion-batches,outside-motion,motion-transport}.test.mjs`.
They exercise an in-process stream and paired socket endpoints.
The combined profile exercises the connection lifecycle locally. Device
quality, live failure recovery, billing and deployed throughput remain open.

### Local comparison

`node scripts/motion-comparison.mjs` drives two seconds of synthetic motion at 10 Hz
for 16, 32, 48, 64, 80, 100 and 200 players with seed 1486. The packed audience
sees every owner. In the dispersed fixture each cell sees itself and immediate
neighbours. The harness sends and decodes each owner batch once per destination.
Listeners share decoded poses with separate delivery cursors. `streams` includes local
samples. `remote` counts only distinct source-to-destination movement batches.
The JSON comparison uses the position-only shape of `Room.stateOf` on the same
records. It excludes reliable state, authentication and transport headers.

`selectedRows` counts deliveries during movement. `finalRows` counts remaining
changes after stopping. `full15HzRows` is the theoretical full-rate delivery count.
`localCpuMs` covers the whole Node simulation, including ranking,
setup and validation. It cannot predict Durable Object CPU. The hop model assumes
one acknowledgement per batch, carried in the RPC response or as another incoming
stream message at the planning 20:1 ratio. The ideal relay figure assumes one
ingress and one aggregated egress per owner per tick when compatible audiences
permit it. The direct route uses a local link. The ideal relay remains a projection.

### Trusted outside delivery

`worker/src/outside-motion.js` takes the #1485 directory snapshot. Supply only authorized
outside neighbours to `outsideDestination`. A listener must match its current private
session and owner generation. Never return this control snapshot to a browser. Close all
old senders and views before installing a higher epoch on transfer, revocation, or any
membership change. A snapshot expires at its earliest member deadline. A missing grant,
private seat, suite or another zone cannot participate in a shared outside stream.

One `outsideSender` per required source and destination accepts the batch returned from
the source owner's private input handler. Its transport opens on the first changed pose.
Pump `tick(now)` with server milliseconds. Only a synchronous `enqueue(bytes)` result of
`true` accepts a batch. The adapter owns transport accounting. Page sockets still use
`Room.send`. On backpressure, drop the link, retain the newest poses and resend a baseline
with bounded backoff. Deliver acknowledgements separately to `reply`. After two quiet
seconds the next tick closes the link. The next update starts from a full baseline.
On repair exhaustion rebuild from a new directory snapshot and the latest source positions.

### Private WebSockets

`wrangler.motion.staging.jsonc` leaves `MOTION_STREAMS` disabled. The public handler
returns 404. Only a trusted staging service can use the named `MotionControl` entrypoint
with the #1485 movement pilot. The combined staging profile connects numbered
island Rooms over private bindings. Clients continue to use their Room socket.

1. Call `sync()` after a batch of admissions. The automatic outside graph supports
   up to 64 occupied movement owners, independently of the 32 socket homes.
   Up to nine use direct links. Above nine, each owner opens at most eight
   outgoing links and accepts at most eight incoming links. A shared edge can
   relay nine origins, split over two messages at the eight-record wire limit. For a narrower
   authorized graph use `sync([[source, destination], ...], retiredOwners)`.
   Supply vacated owners for immediate retirement. Oversized graphs fail explicitly.
   Do not use sparse edges to hide a member of the same crowd.
2. Install the returned epoch only after success. Every directed edge gets a fresh
   random grant. Partial installation aborts that epoch without closing newer ones.
   Seeding from the owner baselines schedules delivery asynchronously. A successful
   sync does not imply the first remote frame has arrived.
3. Submit authenticated poses via `input(owner, epoch, moves)`. Only movement owner
   acceptances feed the private links. A pending input and its identical copy
   share the same durable frame. Within the same live epoch a node confirms an
   exact repeat of its last published poses without another fanout. A changed
   session, generation, coordinate or sequence cannot use that receipt.
   Each source pumps at 50 ms while active.
   Four failed upgrades exhaust a link. A replacement socket needs a full frame
   and cannot roll back a slot sequence. On wake each node rebuilds quiet poses from
   private owner baselines. `stats(owner)` gives per-epoch, in-memory link counts.
4. Use `pickMany(epoch, [{key, position}, ...])` for up to 64 distinct listeners
   on one owner. One directory revision read fences the group. Check each session
   and generation against the installed plan before advancing any cursor.
   With `MOTION_LINKS=1`, off by default, `shared` offers links and a numbered home can
   send `input` and `pickMany` to a node over one private socket instead
   (`worker/crowd/link.js`). `MotionControl.fetch` opens it, or one to the directory for
   revision checks. The node still asks the owner before it publishes, over a link of its
   own that closes with the last home's. It never repeats a call: a lost link closes the
   home's, and the home may send the call once more. Remove the setting to return every call to RPC.
   With `MOTION_PASS=1` beside it, off by default, `shared` also returns `passes`. A home then sends each node one
   `pass` message per movement pass: the new poses of its owners there and its listeners. The node takes the poses
   as above, reads the directory's revision once if every pose was accepted, and answers with the receipts and the
   view, each pose once however many listeners get it (`worker/crowd/view.js`). Homes on a node share a revision
   read for 50 ms. That is one message each way instead of an input per owner, a revision check and a view.
   With `MOTION_GROUPS=1`, unset by default, one node runs a group of up to four owners: three homes'
   own owners and the overflow owner they share (`worker/motion/groups.js`). A node is billed for every second its
   players move and sends each neighbour up to twenty packets a second, so 43 owners need 11 nodes and 40 links
   instead of 43 and 294. Owners in one node reach each other without a socket. Each owner is still a separate stream
   with its own grant, sequence and repair. `2` to `4` put that many groups in a node. Every node ranks all poses for
   each of its own players on one thread, so measure its CPU before raising it. `shared` returns `nodes`, a map
   from owner to node, so a home can open one link to each. Explicit edges are refused while it is set.
   With `HOME_SEATS=64`, set as on the movement Worker (`docs/movement-ownership.md`), a group is one home's three owners.
   A changed setting takes effect with the next graph, which retires the nodes it no longer uses.
   `stats` answers for the whole node, so read one owner of each.
5. The dense pilot's `renew(heartbeat)` calls the balancer. A confirmed move also
   builds a new graph, even for stationary players. Retain the committed assignment
   on a network failure. Stop the old epoch, recover uncertain membership via the
   directory, then retry sync. Never repeat a committed move to repair transport.
   On release, replacement or other membership changes sync again. Refresh before
   `expiresAt` even when heartbeats have extended the underlying leases.

For dense groups above nine, sort the occupied owners and index them from zero.
With n owners, set d to the ceiling of the square root of n. Index i connects to
(di + j) modulo n for j from zero through d − 1, excluding itself. Two steps reach
d² consecutive indices modulo n. Prefer a direct edge, otherwise select one of
the two-hop paths. No extra relay service is required. Each link has an explicit
list of permitted origins. Explicit sparse routes never acquire indirect access.

The intermediate owner validates batches into its own view, then offers the latest
absolute poses to each authorized next hop. Acknowledgements, serials, coalescing
and recovery are independent per origin on the shared socket. A first-hop reply
proves receipt at the intermediate owner only. Closing a shared socket repairs all
its active streams. An exhausted link requests a new plan on the next read or write.
When several origins are ready on one link in the same 50 ms flush, send
one binary envelope and one reply array. A single batch stays in v1 or v3 format.
The v2 prefix is two bytes (version and count from 2 through 8) followed by
complete v1 or v3 frames. Validate each source, epoch and boundary before delivery.
Count `transport.messages`, `transport.replies` and `receivedMessages` on the
wire. The logical counts are `transport.batches` and `receivedBatches`.
Allow for a second flush interval, decoding and additional baseline reads on wake.

In the partitioned island mode, use `MotionControl.shared(failedEpoch, retired)`
instead of independent sync calls. Migration v2 adds one private MotionTopology
object for the outside graph. It coalesces simultaneous installations and reuses
the current graph while its revision and leases remain valid. Give a failed epoch
only after link exhaustion. A late report cannot replace a newer graph. Recovery
rotates the route ordering to vary the intermediate hops. The coordinator
collects simultaneous requests for 80 ms before reading the directory, so
several homes joining together share a snapshot. A membership change alone
does not rotate relays. Each read still checks
the current directory revision before sharing poses. For a numbered island
Room, `pickHome` reads the revision once for up to 32 listeners, then queries
each affected movement node in parallel. Each node validates local sessions,
generations and the shortest lease. A mismatch invalidates the home read.

An upgraded home echoes each listener's last delivered cursor on its next
read. If it loses a group reply or cannot queue the result for the page,
the movement node selects a fresh baseline of current permitted rows for
that listener. No history or extra acknowledgement RPC is required. Older
readers omit the cursor. A server-confirmed duel opponent can take a
priority slot among already visible bodies. It cannot widen membership.
Bodies served by the same numbered Room stay on its local path after
a movement transfer. The node skips ranking an unchanged view until a
delayed pose comes due, a listener moves, a target changes, or a cursor
requires repair. The membership and lease checks still run on every read.

Movement nodes never call a socket home. A callback can cause an overlapping
call from that home to inherit a deeper request chain. The combined profile
retains the private `ISLAND_ROOMS` binding for compatibility with older nodes.
Each occupied home checks for changes through its own alarm every 800 ms
while idle. Remote poses extend a 1,250 ms burst of reads 75 ms apart.
A relay queues only rows with advancing sequences, including during repair.
Duplicate baselines get acknowledged without triggering a new burst. `drained(owner)` reports
active plans and open or opening links separately. Never infer that a retired
population has drained simply because nobody is moving.

The host owns authenticated connection lifetimes and client delivery.
Keep the pilot off until admission, recovery and capacity are verified end to end.
The RPCs for input, view reads, cold baselines and control still count separately
from the socket traffic. No deployed performance or price follows from local counts.

### Reproduce the combined review

From a checkout of the motion draft (#1496) with the seven remaining remote-tracking
branches and `origin/rock` available, run the following locally. The export
uses Git's merge machinery in a temporary object directory. It refuses
conflicts, leaves the original checkout and refs alone, and records the base,
ordered heads and result tree in `heads.json` beside the exported source.
The command never fetches. Refresh the remote-tracking refs before using it
to assess newer commits.

```sh
review=$(node scripts/multiplayer-review.mjs) || exit 1
cd "$review" || exit 1
npm run build:worker-data
npm run build
node scripts/partition-flow.mjs --combined
node scripts/island-routing.mjs --combined --players 1000
node scripts/island-supervision.mjs .
node --test --test-concurrency=3 scripts/island-crowd.test.mjs scripts/island-costs.test.mjs scripts/multiplayer-rollout.test.mjs worker/test/*.test.mjs
```

With the existing Worker dependencies available in the export, run
`node scripts/partition-journey.mjs` for local workerd handoffs, session
continuity and match isolation. See `docs/destination-ownership.md`.
The source tree includes the staging profile renderer and the operator guide
in `docs/multiplayer-rollout.md`. Keep the generated profiles separate from the
default configs. Local checks provide no provider accounting, real microphone,
device or production evidence.
