# Destination routing and ownership before migration

[Workstream #1488](https://github.com/OogaBoogaX/oogaboogaland/issues/1488) in
[the scaling plan](https://github.com/OogaBoogaX/oogaboogaland/issues/1480).
This is a review baseline for `rock` at `441eee128`. It changes no live mapping.

The staging implementation uses `worker/src/venue-roster.js` for batched,
audience-specific roster delivery above 32 seats. `worker/src/hunt-matches.js`
owns optional Arcade reservations. On a cross-room arrival or a held reconnect,
refresh the account's Ooga Chat stage status before the first voice welcome.

The combined site directory publishes a public profile handle and an outfit
revision. An equipment change dirties the owning Room's roster. Only an open
profile watching that account reloads its public look. A revision change
during a read queues a single fresh read. A different handle, seat generation,
hidden profile or closed panel discards a delayed response. No inventory,
session credential or outfit data rides a directory update.

Run `node scripts/partition-journey.mjs` from the combined review tree after
`npm run build:worker-data`, with the Worker's existing Wrangler installation
available. It starts local workerd via Wrangler's Miniflare dependency, uses
ephemeral storage and rejects outbound requests. Four upgrades exercise the
island, casino and Aquarium in both directions. The script checks that both
provider handles stay with the new owner. It also opens two distinct private
hunts with a read-only spectator, then checks wrong-match and replay refusal.
The local fixture in `worker/test/partition-journey.js` supplies synthetic
account headers and session handles. It has no account database or live media.
Never include the test entrypoint in a deployment.

An optional argument of `200`, `500` or `1000` runs a local socket ramp
instead. It admits 200 players first and requires a density transfer before
growing the crowd. Each observer checks every other identity appears on
exactly one path. The whole crowd then walks outdoors, in Valhodl and spread over
the lands. Everyone must be sent the other homes' players of their own place and
nobody else, and `lands` in the result compares the traffic. The rehearsal also forces an invalid step, drops one real
motion frame and requires recovery and a clean drain. Socket homes remain
separate from movement owners. The combined expanded policy defaults to
48 movement owners and can use up to 64. Record the configured count and
spare capacity with every run. A successful ramp cannot establish spare headroom or
prove sustained movement, device frame rate or simultaneous media capacity.

Start with the existing casino and aquarium boundary. Keep continuous surfaces
and shared activities with their current owners until the checks below pass.

### Enlarged venue join traffic

Enable capacities above 32 only with the matching staging client after draining
older sockets. The personal welcome opens the session immediately with an empty
peer list. A single 80 ms timer combines arrivals, departures, body changes and
zone announcements. The first `venue-roster` frame on a new or resumed socket
contains a full baseline. Subsequent frames replace only the named rows and
remove the IDs in `gone`. A failed send closes that socket for a fresh baseline.
The server resolves the current account record and suite generation at flush.
Private outsiders get only the public identity and zone. Equipment snapshots
are shared within a zone and suite generation and never carry owner preferences.

All sockets in one audience share the encoding, including the receiver's own
row, which the client ignores. One burst of N arrivals needs N baseline sends
and one pass over public records. Sending N distinct names to N screens still
requires quadratic aggregate bytes. Spaced arrivals create separate batches.
An enlarged Room tracks pending arrivals without a current player record
separately. Concurrent upgrades use constant-time counts while there are no
away reservations. A replacement keeps its seat between records. Overlapping
return reservations use the explicit account union.
Game decisions, voice permissions and immediate suite withdrawals do not wait
for this timer.

### Crossings with the companion authority and voice drafts

The numbered home saves its return position before accepting a departure.
Recheck the same player, connection, offer, deadline and capacity after the
write. A canceled offer cannot detach a microphone. The verified source and
destination exchange the one-use arrival key. Only after the seat move and
equipment checks can the new socket adopt a pending voice session. Its welcome
confirms adoption. A missing handoff follows the ordinary voice restart path.
The game and door grants are never transferred with a voice session.

## Which decision belongs where

| Decision | Current authority | Preserve on a split |
| --- | --- | --- |
| Address, arrival and camera guidance | [Page routes](../src/js/routes.js), [zone map](../src/js/zone-map.js) and the scene's entrance | A deep link picks a landing. An address alone grants no seat, PIN pass or private view. Headings and aliases may share a route. |
| Identity and movement | [Worker](../worker/src/index.js) checks origin, session and limits, then strips caller identity headers. [Room](../worker/src/room.js) checks the character and owns body, pose, zone and attachments. | One active authority per signed-in player. Reserve first, commit one new generation, fence the old one and reconcile an uncertain reply before acting again. |
| Roster, motion and sound | [Room rules](../worker/src/protocol.js), [voice blend](../src/js/voice-blend.js) and the scene's visibility rules | Roster presence may cross a boundary without sending coordinates. Apply private membership before sending motion or media. Never infer permission from a voice link, distance, camera target or roster label. |
| Game admission, rules and settlement | [Game registry](../worker/src/games.js), [GameHost](../worker/src/game-host.js) and each kind's own rules, or a Room-owned game listed below | Route by stable game and venue ID across movement owners. Keep the original host, version, turn, receipts, deadlines, chair and account record. |
| Voice signaling and cleanup | `POST /api/voice/<op>` routes by the issuing Room token. The `aquarium:` prefix selects the aquarium. The Room checks the full token and account. | Old cleanup must reach the issuer even after travel. Reconcile publishers and eligible receivers before releasing the old media session. A late close must never cancel a replacement. |

Every ordinary upgrade, including `/room?zone=emberden-aquarium`, enters the
`island` Room first. It orders upgrades per account and forwards the aquarium
socket to `emberden-aquarium`. Other zone strings cannot select an arbitrary
object. Today the old seat can be released before the destination accepts the new
one. A migration needs a reservation and failure recovery before using this pattern
at more doors. [#1483](https://github.com/OogaBoogaX/oogaboogaland/issues/1483)
through [#1486](https://github.com/OogaBoogaX/oogaboogaland/issues/1486)
cover the shared roster, voice, owner and motion contracts.

### Capacity check for the existing crossing

The [Room upgrade path](../worker/src/room.js) has a staging pilot behind
`ENVIRONMENT=staging` and `DESTINATION_ADMISSION=1`. Neither deployment enables
it. The island still orders upgrades per account. Before forwarding a descent
it checks that the aquarium supports reservation. Both directions check identity,
character ownership and flood limits before the destination counts seats.

The destination reserves a place in memory before asking the source to release
the account. It counts active players, reconnect holds and
pending arrivals once each. A traveller can use their own reserved place. Two
concurrent upgrades cannot both take the last place while the first awaits its
peer. A full destination sends the usual `full` refusal to the incoming socket
and leaves any existing source connection alone. Success, refusal and thrown
errors all release the temporary reservation.

Once capacity is reserved, the destination asks the source for a departure
ticket. An absent player needs no eviction. An occupied seat issues one
single-use ticket for that exact connection, valid for three seconds. A resume
rotates the connection token and a Room restart discards all outstanding
tickets. An in-flight arrival or retirement blocks a conflicting offer.

If the release reply is lost, the destination asks a fresh source stub to
confirm the departure. Confirmation cancels any unconsumed ticket and waits
for an in-progress retirement. Only a confirmed absence permits admission.
Each admission RPC has a three-second deadline. A failed confirmation leaves
the destination closed and frees its reservation. No blind eviction retry.

At a verified release the source keeps the last World Map heading, login
and display name in memory for up to three seconds. One timer per Room
expires these entries even when the destination never opens. The combined
map prefers a present player over a heading in transit, counts the account
once and gives signed-out viewers only counts. The heading grants no seat,
gameplay or voice rights. For the same three seconds the destination keeps
the login and new seat revision so an immediate logout cannot restore an
older heading. A normal disconnect starts no crossing.

The source offers the signed-in page a fresh `nextArrival` UUID in its welcome.
On a crossing the page requests the existing short reconnect hold and sends
the new value as `arrival` on the destination upgrade. The source records
this value with its socket so a stale attempt cannot retire a new tab even
after a wake. The island limits the forwarded upgrade to twelve seconds so a
lost response cannot strand that account's queue. The page never carries the
source resume key across. The destination uses this value for its first resume
key. The normal socket attachment therefore supports a retry after a lost
upgrade response or wake. A retry matching the existing record reclaims it.
A conflicting key leaves the other tab alone. No surviving record means a new
admission under the current identity, capacity and venue rules.

The browser keeps the key until welcome. If even a responsive socket sends
no welcome within twelve seconds, it closes and uses the ordinary reconnect
backoff. A welcome clears the timer, confirms carried media or starts fresh
destination voice signaling and supplies the next crossing key. A normal
resume rotates the key as before.
Deployments without the pilot keep their current behavior.
This retries admission at the chosen destination. It cannot guarantee a seat
after a crash with no surviving socket, or automatically restore the old scene.
No seat here grants a suite invitation, a game chair, a body or voice access.

### Separate public casino on staging

With the admission pilot and `DESTINATION_CASINO=1`, a welcome advertises
`splitCasino`. The browser connects to `/room?room=emberden-casino` for the
public floor, to the existing aquarium endpoint below it and to the normal
island endpoint on exit. Each is a signed-in presence socket. A zone message
cannot enter or leave the casino. A suite still needs the aquarium's check.
The casino accepts the public venue messages only. The aquarium runs the two
gallery lifts and relays changes to the casino. Table sockets, seat leases
and game host names are unchanged. The island still owns public chat and links.
The lobby and GameHost ask that same public floor for High Rollers access,
including a fresh check on each attempt to sit. A sleeping public table
checks both casino and aquarium presence. A private suite's check stays
with the aquarium. Use the casino pilot alongside partitioned island routing
before admitting casino visitors on that staging configuration. A numbered
island with either venue flag missing refuses both destination upgrades
and ignores attempts to relabel an island body as a casino guest.

The combined #1485 Worker routes `casino:` signaling to its issuing Room.
In partitioned or drain mode the source island name comes only from the edge
seat verified on the incoming request. A missing, invalid or expired seat
blocks admission. The island forwards both trusted headers intact. The
verified source identifies the only previous seat. Without numbered homes
the casino pilot checks both candidates for conflicting ownership. A full
destination requests no releases. This keeps the old Room's private grants
and the new seat separate. The default maximum remains 32 per Room.

Keep both flags off until the combined edge route, roster, chat and voice
pilots have passed acceptance. Drain casino connections before reverting
the flag. Rollback with an occupied casino, rejoining a live hand and
physical-device crossings still require validation. The local checks fake
the verified home and run the page connection logic without browser media.
To turn the pilot off, stop new transfers, let pending upgrades finish and
remove the admission switch from both peers.

### Single-owner venues in the composed staging pilot

Under `DESTINATION_ADMISSION=1` on numbered staging, each of these switches
adds one server-selected destination to the welcome and the page's travel options.

| Switch | Physical Room | Zones and authority |
| --- | --- | --- |
| `DESTINATION_SPHERE` | `timechain-sphere` | Exterior and all ten interiors. Shared queue, PINs, attempt limits, passes and occupants. |
| `DESTINATION_STUDIO` | `dsb-studio` | Studio only. The host allowlist, seat, discussion and presentation rules remain local. |
| `DESTINATION_ARCADE` | `arcade` | Hall, ghost hallway and arena, Block Frenzy. Preserves the crossing and keeps indoor cabinets, hockey and Block Frenzy roles together. Outdoor cabinets remain on the island. |

The edge selects the island home. That home serializes requests for an account
and stamps a private forward with the observed lease revision. The destination
checks the revision, capacity and drain before releasing the source. It commits
the new physical name against that same revision before opening the socket.
Stale forwards and competing moves fail. A lost reply goes through admission
again at the recorded owner. Drain old occupants,
games and grants before changing modes. Test actual scene handoff, browser
reconnects, voice, presentation and role revocation before enabling a venue.

### Destination seat limit

On partitioned staging with admission enabled, `DESTINATION_CAPACITY` accepts
a decimal string from `33` through `1000` without spaces or leading zeros.
Missing and invalid values keep the 32-seat limit. The switch applies to the
casino and aquarium together with `DESTINATION_CASINO=1` and to each other
enabled venue above. Drain mode keeps the same accounting. Island homes
stay at 32. An account still needs its original island lease.

One physical Room keeps the venue's games, permissions and door. Held accounts,
return seats and pending crossings each consume one place. The final check
excludes the caller's own reservation. If a lower limit takes effect after a
wake, current accounts may resume while the Room drains. Admission for new
accounts waits until occupancy falls below the limit. Inspector and World
Map report the configured maximum, even while occupancy exceeds it.

This changes movement admission only. Raising it does not add table chairs,
Studio seats, game sockets, simultaneous voice pulls or guaranteed throughput.
Measure fanout, attachment sizes and reconnection under load before deployment.

**Count capacity separately.** The island's 32 movement slots cover all rows
marked **I** together. **A** is the aquarium's separate 32, including suites.
A held connection or pending arrival can consume
capacity without a moving body. A GameHost socket, watcher, physical chair and
published microphone each have independent limits. None of these counts proves
usable capacity at load.

## Venue matrix

The last column gives the existing destination to restore for new arrivals. The
per-venue switch described below is proposed. No general migration switch exists
on this baseline. Preserve each venue's other authorities while draining movement.

| Address and crossing | Admission and movement | Visibility and sound | Candidate boundary and fallback |
| --- | --- | --- | --- |
| `/`, `/donate`, `/bca`, `/entropylab`, cave mouths | **I**, `outside`. The Room runs duels. `island` owns cabinet claims, the guide queue and the chalk for [every numbered home](auth-and-presence.md#one-of-each-shared-thing). | Continuous surface and surface voice. B.C.A. suits, desks and the lab cave stay in hub coordinates. | Keep together. If the pile becomes dense, overlap ownership on one surface and restore **I** without restarting the world. |
| `/hq` → `/basement`, `/rainforest` → `/mempool`, `/repos` across bridges | **I**, `hq`, `hq-basement`, `rainforest`, `rainforest-under`, `repos`. Bridges and air use `between`. | Shared world positions. Voice blends between adjacent levels. At a descent revoke outdoor eligibility immediately. | Keep together. Check ramps, jumping and flying across levels, bridge endpoints and return to the same ground. Fall back to **I**. |
| `/entropylab-lab` through the rear doors, `/lightning` → `/jet` | **I**, `lab.cleanroom`, `factory.hall`, `factory.hangar`. The separate lab scene uses `lab.hall`. | Separate interior positions. Dotted zones normally share their group's voice. Factory and hangar are one such pair. | Consider a transfer only at a real entrance. Restore **I**, retained body, suit, saved exit and sound on refusal. |
| `/bifrost-isle` → `/bifrost` → a window | **I**, `bifrost` → `bifrost.chamber`. Destination doors select the next place. | The chamber has separate coordinates. Although the group names match, the islet is in the world and its surface voice does not cross into the chamber. | Preserve the islet with the surface. A future chamber split returns to **I** and the correct window. |
| `/emberden`, public floor and terrace, staffed lift to High Rollers | **I**. The island owns rooftop qualification, deck grants, guards, shaft and lift. GameHosts own tables. | One casino scene. Table, floor and rail voice use the seated or watched venue. Private invitations and deck entry are separate. | First independent presence candidate after the aquarium pilot. Restore **I** with active table links intact. |
| `/emberden-aquarium`, both east lift cars and jetpack shafts to B1 and B2 | **A**. The aquarium serializes both cars' trips. B1 and B2 share this movement owner. | Crossing sea level changes the Room. Keep the shared clock and landing. Use the two-room roster and verified link path independently of motion. | Keep **A**. Revert only the pilot behavior. Never fork the lift schedule or route aquarium bodies to a new floor instance. |
| `/emberden-p1` … `/emberden-p6`, B1 doorways | **A**. Aquarium owns open doors. A locked game delegates its suite session to the table host. | Public location follows verified entry. Match suite index and generation before private poses, effects and overlays. Check explicit voice links separately. | Keep **A** and that suite's existing table. A denied deep link lands at its door. Preserve solo arrival separately. |
| `/oogaarcade`, haunted hallway, `/ghost-arena`, zipline to `/blockfrenzy` | **I**. Arcade and arena halves report `arcade.haunt` and `ghost-arena.haunt`. Hockey and Block Frenzy use Room controls. Ghost Hunt has its own host. The separate `arcade-live` host relays playfields across homes without granting a seat or moving a body. | Hallway voice blends between arcade and arena. Preserve the separate Block Frenzy crossing. Alias old arena names. A cabinet can retain a standing body in the hall during a game. | Keep **I** while measuring. Restore the hall, game seat and watch-door exit. Separate match instances only with approved tickets. |
| `/dsb` and `/dsb-*`, including `/dsb-studio` | **I**, arrival via `dsb-transit`, outdoors `dsb-outside`. Each venue has its own zone. The Room owns Studio moderation and shared playback. | Show the current venue. Keep Farmer Bill's shop and ranch distinct in space. Only the outdoors can request a DSB outdoor grant. | A window transfer is possible later. Restore **I** with one Studio authority, one program revision and no automatic host promotion. |
| `/sphere` → `/sphere-0` … `/sphere-9` | **I**. One keypad, door queue and lock authority. Only room 0 locks. | The exterior shares the surface. Each room has its own coordinates and voice group. Signed-out solo visits report no shared body. | Candidate per-room admission behind the same doorway. Restore **I** with the existing locks, passes and queue. |
| `/valhodl` → `/valhodl-keep` | **I**, yard and halls. The Keep GameHost owns simulation across both. | Add each area's origin before comparing positions. Keep yard frames together and halls together. They are distinct scenes. Check voice with the existing group rules. | Preserve **I** across frame changes. Only consider the actual portal. Keep `keep:keep:v1` and saved return. |

## Casino acceptance and game capacity

The original [#1025](https://github.com/OogaBoogaX/oogaboogaland/issues/1025)
goal is **72 seated public poker players plus a separately agreed spectator load**.
It remains open alongside [#962](https://github.com/OogaBoogaX/oogaboogaland/issues/962).
Eight tables can describe 72 chairs today. Their shared movement Room still caps
at 32 by default. The local 72-person staging admission fixture checks only
movement sockets. Adding private tables or spectator sockets does not meet that target.

The game socket is `/game/<kind>/<venue>`. Every active object name below is
`<kind>:<venue>:v1`. Socket figures are per object. Watchers are a subset of
the total. Eligible signed-in players can displace anonymous watchers at a full host.

| Kind and venues | Game capacity and owner | Gate and recovery |
| --- | --- | --- |
| `poker/table-1` … `table-8` | 8 × 9 chairs. Each host allows 48 sockets including up to 24 watchers. | Public tables. Keep account sitting, turn clock, stack and bank receipts through disconnect. |
| `poker/hr-p1` … `hr-p4`, `blackjack/hr-b1`, `hr-b2` | Four nine-seat poker and two seven-seat blackjack tables. Each host has the same 48/24 limits. | No anonymous entry. The island must confirm deck guest status. The 100,000-chip qualification counts available balance and owned spendable stacks once, excluding pots and wagers. Retry a changed wallet revision. |
| `poker/suite-p1` … `suite-p6` | Six separate nine-chair games, sharing **A**. Same host ceilings, no anonymous suite watchers. | Check Aquarium presence even when open. If locked, check membership, generation and host authority again after awaiting access. Preserve existing seats through settlement. |
| `blackjack/blackjack-1` … `blackjack-4` | Four public seven-seat tables, 48/24 per host. | Registry also accepts `blackjack-5` … `blackjack-7`. Exclude those extra names from public layout counts. Retired `hr-b3` and `hr-b4` are unavailable for new routing. Preserve old account cleanup. |
| `slots/aquarium` | One B2 host for 18 machine positions, 64 sockets including up to 32 watchers. | Keep shared reels, pull clock, free-round ownership and idempotent debit and payout receipts. |
| `island/crew` | Shared NPC simulation, 160 sockets. | Read-only page feed. Keep the existing donation source and Room-elected prop host separate from this simulation. |
| `ghost-hunt/arena` | One arena, 32 sockets, 16 simulation players. | The host decides hits and rounds. No second arena ID is registered. |
| `keep/keep` | One Keep host, 128 sockets. | Preserve ships, guns, enemies, party runs, ShipWars and progress. Never derive a game ID from a yard or hall suffix. |
| `dsb-rescue/dsb` | One conditional host, 64 sockets. | Requires `DSB_RESCUE=1` and a fresh server-side session check. Never create this game as a side effect of a Studio move. |

**Private reads.** [Game summaries](../worker/src/game-summaries.js) expose public
floor venues at `/api/games/poker` and `/api/games/blackjack`. Named seating requires
a session and a separate cache key. `?seating=high-rollers` checks deck access before
reading the private cache. Named responses are private and no-store. Suites must
never appear in these lists. Keep the dedicated `?rail=1` blackjack watcher path
separate from seat authority. Neither a directory response nor a pose buys a chair.

**Casino pilot.** Verify both cars, simultaneous calls from different Rooms, riding
through sea level, the two shafts, hibernation and reconnect at each landing. Preserve
the High Rollers lift separately. Exercise late join, a public hand, spectator → seat
→ standing, an active-hand disconnect and a staff or host revoke during a held socket.
Verify one settlement and no stale chair. For B1 check every signed-in deep link,
invite redemption, lock generation turnover, door exit, private overlay removal and
late packets after revoke. Keep the existing suite disconnect grace (60 seconds)
distinct from the Room's short resume window.

Use [the existing distance rules](auth-and-presence.md) as the comparison. Give the
followed or nearest table full state. Keep distant chair changes prompt without
relaying every animation. Preserve the 12 m walker tier and every-third-snapshot
fallback. The spectator voice selection follows up to three nearby tables with
14 m entry and 16 m exit, the selected table first. Test another floor, a rail
listener, turn changes and reciprocal links. Keep the live game and venue responsible
for seat validity across every movement owner.

## Decisions before any transfer

1. **Keep local authority intact.** The Room holds a dropped player for 10 seconds
   on an eligible loss. The matching resume key reclaims the body and voice. A
   held suite remains subject to revocation. Cabinet claims, hockey, Block Frenzy,
   duels, door transit, chalk, guide turns, Studio and outdoor grants can be released
   immediately. Never infer a live seat from an Online Oogas row. Recheck on return.
2. **Keep one source of each shared effect.** Verify bridge crossings, door queues,
   props and NPC succession, Tess, single-editor chalk and the pile clock. Confirm
   each donation effect and reward once. Keep ledger work with
   [#492](https://github.com/OogaBoogaX/oogaboogaland/issues/492) and
   [#493](https://github.com/OogaBoogaX/oogaboogaland/issues/493). Outdoor cabinets
   use their own seat IDs. Check exclusive claims, body return and duel cancellation.
3. **Pilot game overflow separately.** Review the game's rules first. Resolve an
   auto-filled party or private invite to one match before moving anyone. Require
   an expiring ticket bound to account, kind, venue, match, role and reservation.
   Consume it once, make retries return the same decision, and recheck membership
   and seat ownership on resume. Reject stale, wrong-game and wrong-role attempts.
   Run two hunts at once without moving the hall. Check spectator permissions,
   collision, result, leaderboard and reward replay.

   The optional staging pilot requires `HUNT_MATCHES=1`, partitioned movement,
   destination admission and the Arcade destination. Leave it off while any
   legacy hunt is active. The public URL and the game's rules stay unchanged.
   The Worker asks the Arcade for a five-second, single-use ticket after sign-in.
   It sends the ticket only to the selected GameHost. The host redeems it against
   its own object name, the game, current account, body, visit and connection.
   A retry gets a fresh ticket for that same seat. Public hunters fill groups
   of 16. A hall visitor can watch then enter on the same participant socket.

   For private drills use the internal Arcade binding's
   `reserveHuntParty(hunterIds, watcherIds)` once everyone has a body in the
   Arcade, before entering the haunted passage. Use only consenting participants.
   The full group must fit, with 1–16 hunters and up to 16 read-only spectators.
   The page cannot select a group or provide account IDs. A private reservation
   isolates game state and arena shots. Presence and voice still follow the
   shared physical hall and the existing voice rules. It creates no private
   voice channel. Leaving the passage and arena releases membership. Each
   occupied match checks all memberships together every five seconds to repair
   lost releases. Drain stops new groups and keeps existing seats resumable.
   Wait for all matches and reservations to end before disabling the switch.

4. **Measure Room games before extracting them.** Air hockey has three two-sided
   tables in `arcade.hall`. Its first seat simulates. Block Frenzy has one Room
   match with eight players and five viewing chairs, a visible player host and
   a Room-managed registry. Both require eligible bodies. Measure host loss,
   replay, idle expiry and message cost before proposing an independent GameHost.
5. **Protect stage and door privileges.** Studio's 39 seat anchors are geometry.
   Test allowlisted host transfer, suspension, invitation and revoke, presentation
   and screen permissions, discussion mode, wallets and separately opted-in listeners.
   Without the shared Sphere owner, numbered staging closes Conference Room entry.
   A second island home would otherwise see an empty lock map, permit entry and
   provide another PIN attempt budget. Drain visitors before changing modes.
   Reopening requires one authority for every occupant, PIN, attempt and pass.
   For the Sphere preserve the single door grant, transit and pass clocks (5, 12
   and 8 seconds), room 0's four-digit PIN, five wrong attempts and 60-second
   delay, and the separate 60-second PIN pass. Failed admission must leave the
   player in place. Coordinate [#719](https://github.com/OogaBoogaX/oogaboogaland/issues/719)
   and Bitclank-Bill's [draft #1001](https://github.com/OogaBoogaX/oogaboogaland/pull/1001).
   Revalidate presenter and subscribers against the new connection and membership
   before resuming a share. Never transfer media authority through a roster update.
6. **Check hosted chat.** A speaker on a chat stage pauses island voice.
   Check stage takeover across tabs, a single publication and isolation
   from other chats in the same zone. See [chat roles](ooga-chat-hosts.md).
7. **Preserve world and local play.** In Valhodl check area offsets, hysteresis,
   portal return, ships, enemies, account progress, pets and links. For every
   destination check direct entry, signed-out play, saved return, controls, touch,
   camera, sound, cleanup and scene leave, plus the older page and newer Worker
   combinations. Update navigation, routing, presence, privacy and scene checks
   together with each future move.

## Drain and rollback contract

Before moving a single venue, agree its owner, baseline and acceptance evidence.
Add an explicit per-destination routing mode to the future admission service.
Default absent or unsupported capability to the existing mapping in the matrix.
Keep existing participants on their authoritative sessions while traffic drains.

1. Halt new reservations for that destination. Let in-flight reservations resolve
   or expire. Retain old-version endpoints for resume, cleanup, game results and
   account deletion. Reconcile both sides of every uncertain transfer by ID.
2. Route fresh entry to the verified previous mapping when it has space. On full
   or unavailable admission keep the player at the source. Never bypass a lock,
   mint another owner, redirect a private session into public space or strand a
   party in an arbitrary overflow instance.
3. Keep live hands, matches, lift trips, locks and presenters pinned until
   their original authority finishes or a separately proven recovery takes over.
   Changing the GameHost version creates a fresh instance. It is unsafe as a way
   to roll back active play.
4. Confirm one body, roster row and permitted publication per account, no stale
   subscribers, no hidden position or media leaks, outstanding reservations at zero
   and an empty old owner before retiring it. Record workload, reconnects, tail
   latency, costs and stop reason for that venue. Leave the next migration off.

## Local evidence and limits

Run `npm run build:worker-data` and then
`node --test worker/test/destination-ownership.test.mjs worker/test/destination-admission.test.mjs`.
The admission contracts use two real Room instances on a local simulated host.
The routing checks use the
[page route list](../src/js/routes.js), real Worker dispatch with local recording
bindings, host registry, public and private directories, zone and voice rules,
Sphere and suite addresses, Studio gates, every Valhodl frame and the outdoor presence scopes.
A recorded upgrade proves routing only. No live venue was migrated, and player,
device, game, media and full-casino acceptance remain open.
