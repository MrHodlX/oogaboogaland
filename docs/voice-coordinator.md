# Cross-Room voice coordinator

This is the internal #1484 checkpoint in the [presence plan](https://github.com/OogaBoogaX/oogaboogaland/issues/1480). The public Worker and browser extend [the existing voice protocol](auth-and-presence.md) with optional fields for pending requests and negotiated receiver features. The [staging configuration](../wrangler.voice.staging.jsonc) declares a dedicated SQLite object and a private service binding to the movement directory. It has no public route, preview URL, production binding or automatic deployment. The pilot is off by default.

## Voice across island partitions and public floors

During a hosted stream, cross-room voice and transfers check the current link permissions
including [temporary host pauses](ooga-chat-hosts.md). A pause leaves the saved requests
and the sound of the shared place intact. The existing shared chat updates carry these choices
to numbered homes and venues.

The ordinary game keeps each Room's voice local. The optional bridge requires the site roster from #1492. Transfers also need destination admission from #1500. This branch alone does not enable either integration. The [private outside pilot](#private-outside-pilot) runs separately.

With a synchronized public profile reference, Online Oogas and Contributing Oogas
can both open a remote account's volume, mute and voice link controls. Each action
rechecks the account and current capability. A request still needs the other
player's consent and a profile never grants a publication or a duel. The controls
disable on loss of the public row unless the account is present locally. The
production release must opt in with `MULTIPLAYER_RELEASE=partitioned-v1` and
the matching feature flags before cross-room controls are enabled.

`SITE_VOICE=1` on staging requires the private #1483 site roster. It keeps the existing Room
as the only provider writer for that Room's users. Peer lists combine locally authorized sources
with active players from other partitions in the same place, outdoors or in a [linked land](movement-ownership.md#the-lands),
and mutually linked partners in other public Rooms. The island keeps the existing durable link graph. Link changes notify affected Rooms.
The directory carries a publication generation, eligibility, the places a player is heard in and routing hints only.

For a visible player on another partition, the nameplate and Online Oogas
take mic, mute and call status from the matching public roster row. Movement
updates carry no audio status. Losing the row or changing zones clears those
marks. Players on the same home keep their Room's own voice status.

During an island pull the receiving Room asks each relevant source Room for its own publications.
The request says where the listener stands now, and the answer where the speaker does, because the directory hears
of both late at every doorway. The source verifies the listener's Room, checks reciprocal consent on the island when needed, and
checks the current publisher before answering. A paused account's links carry nothing either way (see
[bedroom admission](auth-and-presence.md#bedroom-admission)): the private route says that they rest, and the
source asks its own copy first. The sound of a place itself stays public. After allocation the receiver repeats the checks and
retires rejected MIDs. A speaker whose source refuses the listener leaves the listener's list for two seconds and
is named in the pull's reply (`refused`), so the page keeps every other voice. The pause is short because the refusal
may itself come from a late directory row. A source Room that does not answer at all takes only its own speakers off
the list, for eight seconds, since each try holds up the listener's other voices. A five-second check of active remote subscriptions groups liveness by source
Room, including recovery from a lost revocation signal. The browser still owns one receive session.

The receiver records the current source Room and generation in memory for each remote MID.
A replacement or loss of that proof on wake forces the old MID through cleanup before
reauthorization. Account deletion asks the roster to refresh all occupied Rooms without forwarding
partner IDs. This also works when the canonical island holds no player sockets.

After a crossing, a numbered home can receive an unlink before its roster arrives.
It asks the seat directory which Room should refresh the other player's links.
Withdrawing all requests or losing the directory lookup triggers a refresh in
occupied Rooms. The roster receives no partner IDs. An empty canonical island can read the
directory’s current pause flags for a host’s private Links panel. Only the island matches
those flags to saved links. A roster outage withholds remote invitations until the roster
returns. A private pause flag stays with the account during a crossing or a visit to a private
room even though neither has a public audio route. Numbered homes also carry those flags
with local-only voice. A remote host needs a verified status before an invitation can appear.
Adding or removing that host’s roster row updates invitations even without an audio route.
With local audio the host panel reads mutual partners from the island and each occupied home
and configured venue that owns its own links. Each partner has one setting across Rooms.
A failed Room read leaves the other results usable. Setting the default for everyone takes
effect before those reads and supersedes individual edits still waiting for a reply.
Without numbered homes or the site voice bridge, the island and aquarium check each other’s
current stream host pauses directly. The island resends current
link state to its restored players after loading its chat records. An aquarium, home or other
venue resends it after its first successful chat sync. A list with no invitations clears old cards.

A link can change while neither player is in a Room that somebody else keeps running (#1996). So every
admission to a numbered home or a venue, a resumed connection's included, compares the island's link
revision with the copy held and reads the links again if it moved, before the welcome. It waits two seconds
at most. Without an answer that player's own links stay closed there until the next good read.

A Room that cannot read the links tries again after 1, 2, 4 and then every 8 seconds while anyone is there.
A routine check that fails keeps the last links for 20 seconds. After news of a change, a notice or a new
revision, the Room closes every link at once, because it may be a withdrawal.

The registered public destinations include the casino, Sphere, Studio and Arcade. A linked Studio
partner can listen remotely. A Studio publication requires current host authorization and the
same speaking permission used inside the venue. Private suites, locked rooms, hosted copies,
and Ooga Chat retain their existing local
policies. A player on a crossing is heard in both of its places, as in one Room (`voicePlaces` in `protocol.js`). Their
step along it reaches pages on other partitions with their [appearance](movement-ownership.md#the-lands), and sets
the volume there. The bridge does not interpolate positions or extend hearing range. Browser reconnection
and provider timing through a whole socket change still need end-to-end acceptance.

## Packed destinations

With site voice and partitioned movement enabled on staging, the canonical island supports 2,048
accounts with outstanding asks. Each account keeps the existing 64 explicit asks. Ordinary venue
voice is independent of these asks. The graph uses up to 32 pages of 64 accounts, with a manifest
and changed pages written together. A deletion repacks the pages and clears unused values.
A missing or unreadable page stops Room startup so a later request cannot overwrite the stored graph.
Leave the reader in place during rollback so existing requests survive a drain.

Receiver operations can compute authorization for one listener without building all 1,000 lists.
Indoor remote checks follow that listener's explicit links. Liveness polls compare a volatile
island revision before fetching the graph. A cold island uses a fresh revision.

Venues configured above 32 seats combine peer announcements over 100 milliseconds.
The timer builds the latest list for each listener. Pulls and answers still check current
permission, and an existing track that loses permission goes to cleanup immediately.

The Room builds one publication map per distinct listening policy using the ordinary local
planner. The group key includes the exact zone and crossing, body eligibility, passive status,
poker table and followed tables, plus suite index and generation. Reciprocal links and
individual counts are applied separately. A receiver can request `delta: true` at session
creation. It gets a `voice-shared` reset,
then changed publication generations and withdrawals on its ordered socket. Its own publication
is filtered before playback. Private grants and reopened tracks are recalculated per listener.
Older clients receive ordinary peer lists. The next update sends a fresh base after a failed
send, wake, replacement or change of listening group. Calls, stale seats, outdoor grants,
incomplete admissions and more than 64 distinct profiles use the individual planner. This
threshold limits cached groups only. An initial all-speaker snapshot still sends
quadratic bytes and the SFU still has to deliver every eligible stream.

## Hosted-chat takeover

With hosted chats and split staging voice enabled, the canonical island keeps the chat's
stage record. The lease directory selects a single socket owner to invalidate. Only a
verified current seat can read the private on-stage bit. The Room rechecks at admission,
resume and active session creation. A stage takeover releases the island sessions and
the existing Switch here flow requires the chat to yield before creating another microphone.
Lost invalidations use the existing Audience retry alarm. A failed verification temporarily
blocks voice without removing the player from the venue. No public chat broadcast, outdoor
grant or screen-share permission results from a hosted-chat stage.

## Reuse during public destination transfers

Add `VOICE_TRANSFER=1` to staging with `SITE_VOICE=1`, the site roster, partitioned
movement, destination admission and the #1500 arrival protocol. A compatible page sends
`carry: true` when opening its receiver. Ordinary movement between owners keeps the same
Room socket. For a new venue socket the authenticated source checks its arrival nonce,
detaches settled receiver and publisher sessions and closes nonlinked tracks. The next
seat revision with the same private lease key can claim them once. Each retained MID
requires its publisher's generation and fresh canonical mutual consent. Before adopting
a linked receiver, the destination waits up to 1.2 seconds for its own roster route and
link snapshot. If either is missing, the page reconnects voice. The destination client
must call `BL.voice.crossing` at departure to silence
nonlinked tracks and resume its peer connections only on confirmed adoption.
The welcome confirms whether the microphone travelled and lists the receiver's
retained MIDs. A missing microphone goes through normal recovery. The page
requests closed tracks again when the destination authorizes them, even if
the speaker crossed with the same publication generation. A page whose voice was
turned off during the move sends `leave` again after the welcome, since its first
one went to the Room it had left.

In the Ember Den lift, the listener staying on either floor can keep an
already playing mutual link during the move. The Room tracks the receiver,
MID and publication generation until the new owner takes over or the
handoff expires. The old Room also keeps the traveller's existing linked
tracks while it holds their seat for the transfer. A listen-only traveller
still counts as a listener so the other microphone stays on. A new pull
needs a live source. Pauses, unlinking and a replacement publication
end continuity. The travelling page keeps linked volume through the gap
between rosters. Nearby floor audio stops on departure.

The old floor can report the travel hold before the new socket arrives.
The directory passes the deadline privately to the other floor in the
same update that withdraws the old route, including its first snapshot
after waking with no previous rows. A liveness check that runs first can
carry the same notice. The receiving floor matches its own old route and
publication before removing them from the plan for new pulls.
An ordinary disconnect gives no such notice. During admission both forms
of voice announcement wait for welcome so a temporary empty list cannot
silence transferred tracks. A speaker whose partners only listen can
keep an untouched receiver alongside the connected microphone. With no
receive tracks, the floors wait for a listener count only if the Commons
snapshot shows a mutual link.

The HQ boundary still requires fresh media sessions. The browser can gather
connection candidates during admission without attaching a microphone.
After welcome the new receiver starts alongside microphone negotiation.
HQ checks the first accepted pose before allowing linked audio.

A live microphone can travel once publication succeeds. A receiver awaiting an answer stays in its Room until the provider accepts the answer, even if the Room sleeps in the meantime.

After six seconds the reservation expires. A timeout, loss of proof, outstanding
negotiation, Studio transition, passive listening or a stage conflict takes the existing
recovery path. In-flight cleanup keeps a recovery reference across wake. Set
`VOICE_TRANSFER=drain` on rollback until outstanding references are retired. The public
Worker still authenticates every operation with the new socket token. No screen-share,
outdoor grant or microphone request travels with these sessions.

Use the offline `voice-transfer.test.mjs` fixture to exercise the handshake, failed
acknowledgements and cleanup. A preserved session alone cannot prove uninterrupted
speech. Real travel timing, browser and provider tests remain release gates.

## Private outside pilot

This experiment stays off on the game release path. Its `owner` is a movement
owner (1 through 64), independent of the 32 socket homes. A value in range
still requires confirmation from MovementControl for this session and generation.
Cross-zone game voice and the public roster use the Room bridge above.

Run `node --test worker/test/voice-service.test.mjs worker/test/voice-coordinator.test.mjs` locally after `npm run build:worker-data`. The tests intercept every provider call, exercise the real Worker entrypoints and use in-memory SQLite. They need no deployment or credentials.

The named service `oogaboogaland-voice-staging` accepts private RPC only when `ENVIRONMENT` is `staging`, `VOICE_PILOT` is `1` and a separate staging Realtime app is configured. The pilot uses a single object named `outside-voice-v1`. Its `MOVEMENT_CONTROL` binding expects the #1485 service. This dependency matters only for an eventual deployment. No public Worker has either voice binding.

1. Give only the trusted opt-in host the `VoiceControl` entrypoint. Read `command({ op: "epoch" })`. A cold wake changes this nonce, invalidating all previous grants. The epoch never grants permission on its own.
2. Supply `command({ op: "refresh", epoch, key, grant })`. The key contains the authenticated movement identity described below. The host must decide the boolean permissions `local`, `links` and `canPublish`. Include them with a positive `serial` that increases within a generation and an absolute millisecond `until` at most ten seconds ahead. The service reads the directory independently and accepts only an active, confirmed outside owner. A timeout cannot extend the previous grant. Renew before expiry and notify immediately on a policy change. Revoke before a private threshold. General casino, suite, stage and OC grants are outside this service.
3. After explicit opt-in use `bind` with the same epoch and key, a fresh confirmed receiver and optionally a confirmed publication plus version. The trusted host must release any resources refused before binding. The service retains a successful binding across an ordinary committed movement transfer. Refresh the new generation only after confirmation. An outdated key cannot pull, close or renew the successor's tracks.
4. `view` and `link` use the same identity. Put the existing link operation in `message`. Use `revoke` on withdrawal from voice, even during the first directory lookup, and `forget` with epoch and numeric ID after account invalidation. The isolated pilot has its own empty consent store. Never copy production links into a test.
5. Give the demand reconciler only the `VoiceReceiver` entrypoint. Requests include the same epoch and key and one of `delivery`, `pull`, `answer` or `drop`. Each response wraps the coordinator result in `{ ok: true, value }`. A stale or disabled service requires a fresh authority check. Recover uncertain mutations by reconciling the actual subscriptions.

The canonical island Room forwards account deletion to `VoiceControl` when the private staging binding
exists. The idempotent `deleteAccount` call also works with new admission disabled. Keep the staging service
and its cleanup credentials available until deletion and cleanup finish. An unreachable service gets one
retry. The existing account API treats Room cleanup as best effort, so operators must reconcile outages.

The trusted host can report confirmed provider session loss with `providerEnded`, the current epoch,
movement key and opaque resource reference. Only an exact match retires an isolated binding and closes
downstream MIDs. A delayed event cannot retire a replacement session. No public webhook is installed.
In Room verification mode the source Room includes the outside movement grant with the authorized
publication for the receiving Room. Neither field goes to the browser.

## Ownership

One trusted owner constructs `createVoiceCoordinator` in `worker/src/voice-coordinator.js`. Its synchronous `committed(id)` lookup must read the last committed, authenticated membership. The key consists of a positive numeric account ID, private session identifier, positive owner and generation, and zone. A caller derives it from authenticated state. The browser cannot supply ownership, provider session references, a speaker grant or its own expiry.

Membership includes an absolute `expiresAt` in milliseconds, explicit `eligible` and `canPublish` decisions, and the server-side player fields for the existing voice rules. A held player, a missing record, an expired lease and stage takeover all fail closed. The host supplies current Studio policy, a synchronous `canHear` decision including private admission and hearing restrictions, and a separate `canLink` decision for the pair. Account visibility alone is insufficient. Mutual links carry the two accounts' own microphones through private thresholds. They never propagate another guest's tracks or grant publication rights.

Give the coordinator only confirmed receiver and optional microphone sessions through `bind` after opt-in. The coordinator owns at most one binding per account, 2,048 at a time in this implementation. This is a memory guard, not a measured capacity target. A move within the same session can change owner, zone and generation while keeping both SFU sessions. Notify `changed(id)` on commit or policy change. A prepared move or a failed move leaves the previous membership intact. Each notification checks the affected receiver and its listeners. A second device must retire the previous binding before reuse.

## Consent and cleanup

`worker/src/voice-consent.js` reuses the island's existing `voiceLinks` format, caps, token bucket and reciprocal consent policy. Before activation, the island must hand over exclusive write authority. Running both writers risks lost changes. Link-all accepts eligible incoming asks or withdraws the caller's asks when none are waiting. A withdrawal begins closing unauthorized subscriptions before storage acknowledges it. A write failure disables link grants pending recovery. For deletion, invalidate the directory entry first, then await `forget(id)` to remove both directions. Revocation alone retires the binding.

## Receiver and provider boundary

Construct `voiceMedia(sfu)` from `worker/src/voice-media.js` with the existing server SFU interface. Pass it as `media` to the coordinator. The host still owns opt-in and session creation. The #1489 planner can read `delivery(key)` for an explicit receiver sync. It gets all authorized IDs and publication generations, current subscriptions and busy or cleanup state. A snapshot checks each bound account once. Avoid triggering this scan on pose updates. Grants and subscription demand stay separate.

1. Use `pull(key, id, version)` to reserve one of 64 receiver slots. Only the server resolves the provider identity. The response must confirm exactly that publication. A pending offer blocks further pulls and voluntary closes.
2. If the result includes an offer, send its SDP to that receiver and return the answer through `answer(key, ticket, sdp)`. The one-use ticket expires after ten seconds. Revocation, missed deadlines and failed confirmation retire the binding. Keep SDP and tickets in memory only.
3. Use `drop(key, id, version)` for a voluntary close. Failed closes occupy their slots until confirmed. `changed(id)` and `revoke(id)` remain independent of the listener's preferences. Recheck current membership before playback.

## Cleanup and cold wake

The private object arms an alarm before admitting a lease or binding. It sweeps expired grants, stalled directory reads and outstanding offers even after the controller disappears. A disable blocks new work while preserving alarm cleanup. Keep provider credentials available until cleanup completes. A null deadline means idle. An uncertain pull triggers inspection of both abandoned sessions for at least twenty seconds to catch a late allocation. A failed inspection or missing confirmation remains pending.

The SQLite store journals only provider receiver and optional publisher references in `voice_cleanup`. Local tests use an in-memory database. On a cold wake the owner has lost the authenticated assignments. It drains all orphan references through bounded cleanup passes before accepting any binding. An outage can therefore delay all new bindings on that owner. References remain until confirmed retirement. There are at most 2,048 rows, with no SDP, account ID, peer graph, mute choices or audio. Review retention and handling of permanent failures before enabling persistent use.

## Island membership pilot

The island hook requires staging, `VOICE_ROOM_PILOT=1`, a private `VOICE_CONTROL` binding and confirmed assignments from #1485. The public configuration supplies none of these by default. A confirmed receiver or live microphone earns a renewable grant for the current outside assignment. Passive sessions, calls, copies and unconfirmed publications do not. A clear, transfer, call or disconnect invalidates local state synchronously. A serial fences delayed retirements and refreshes. Renewals recover after a failed call or authority restart.

This mode leaves the island as sole owner of its provider sessions, voice links and consent plan. The receiver binding can verify the listener and current source generations for a pull under #1489. It cannot bind, pull or change a Room-owned microphone through the isolated service. Keep separate pilot accounts for the two modes.

## Before activation

Confirm service bindings, provider event delivery and rollback. Keep screen-share permissions independent. Exercise disabled cleanup, directory loss and provider deadlines with the actual platform before any release. Test both directions of travel, private venues, concurrent devices, reconnects and stage transitions with encoded audio under #1482. No audio continuity, device capacity or billing result has been established.
