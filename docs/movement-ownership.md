# Movement ownership

[Issue #1485](https://github.com/OogaBoogaX/oogaboogaland/issues/1485) starts with two movement owners serving the same
`outside` coordinate frame. The logical zone stays the same when a player changes owner. One SQLite authority
decides which owner can write for each account. The partitioned multiplayer profile enables this path.

## Independent land rooms

The [approved local experiment](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8244156582)
shares directory transitions, writer leases, checkpoints and distance ranking with the island.
The trusted Worker class selects the zone, object names and position limits. A land uses the SDK's
coordinate rules at input and handoff. The island keeps its outside rules and protocol.

Give each local land its own coordinator and private SQLite namespaces for `LAND_HOMES`,
`LAND_DIRECTORY` and `MOVEMENT_OWNERS`. Their object names repeat across lands, so sharing a
namespace would mix worlds. The operator selects `LAND_MULTIPLAYER=elastic-v1` and a bounded
`LAND_SEATS` limit. Only the trusted caller of `HostedRoom.join` can supply a verified visitor.
The coordinator checks access on entry and periodically thereafter. Pending joins reserve capacity.
Breakwater's deployed room has no path to select this profile. Its [shared release](breakwater-pilot.md#shared-release)
fills bounded groups in the existing room object and keeps each group's poses, actions and voice separate.
A reconnect replaces an active seat or briefly prefers the previous group if a seat is free.

Socket homes hold connections for their lifetime. Movement owners can change independently.
Placement opens capacity as the population grows. After sustained quiet, the directory can move a
sparse owner's writers onto another owner. Each listener can request batches with `{"poses":1}`
when advertised in the roster. Older listeners keep receiving individual poses. Nearby players get
priority, and a distant player who stops still sends a final update.

Only a current writer's acknowledged pose reaches other players. A move resubmits the newest input
under the new generation. A reconnect needs fresh admission and fences the previous writer before
retiring the old socket. Losing a home removes its occupants together. Losing the coordinator closes
the links and requires a fresh visit. There is no fallback to another land or to the island's Room.
See [data kept during a visit](privacy.md#breakwater-staging).

## Outside movement and aiming

The local combined profile sets `MOVEMENT_AUTHORITY=1` on the island and directory together. This
requires #1487's collision surface and attack hooks. The numbered Room starts from its spawn point,
or from the player's signed note of their last spot (below), and keeps a private outside anchor across body changes, hibernation and venue visits. A pose requests
a move and turn. Allowances refill by server time at 12 m/s horizontally, 7 m/s climbing, 64 m/s
falling and two turns per second. At most 2.4 m, 2.4 m, 9 m and a quarter turn can be saved.
When several ordinary Ooga poses arrive together, the Room can spread a short interval
of elapsed time over the queued steps. Travel and fuel use the same clock. A pilot
taking off after a rest still gets the ground recharge. Each step keeps its own
limits. Duels use the original receipt times and movement checks.
The 30 cm radius swept body checks static cover. A downward sweep finds support at a heel on the
edge of a tread. A grounded step of at most 60 cm can try a second route
over a riser, with separate clearance for lift, traverse and settling. One pose at a walk or run
spans several treads, so a move that still fails is retraced a quarter metre at a time, lifting over at
most 60 cm in each stride. Anything taller stops it. The page rests a body's centre on an HQ ramp, so
the uphill edge of its upright cylinder dips into the slope. Such a body, on a pose or in a place note, is
checked from 12 cm higher, and only where it stands clear there. Walking up a flight spends the horizontal
allowance only. Jumps and flight spend the climbing one.

The mainland (`outside`) and its bridges and open air (`between`) share one movement anchor.
Every pose in either zone spends the same allowances. A flight back over the rim continues
from the last accepted step. When the pilot slides around a cliff corner between samples,
the Room can sweep both legs of the slide and charge their full horizontal length.
When a jet slides out from under the rim and rises, the Room can check those moves
in that order. If the pilot skims a cell, the public body can stay up to one radius
lower for that sample, with both legs clear, while the pilot continues flying.
The Room checks gravity on bridge and open-air poses and on its existing alarm for idle players.
Both zones finish turns at rest. Only `outside` gets position corrections, landmark travel and combat authority.

An islet visit pauses reports to the movement authority. Even an immediate turnaround
leaves a gap because the page waits for a zone change to hold in each direction.
For the first return pose, the last accepted position and the new one must be near
the same islet to spend elapsed travel time across the gap, including ascent and descent.
When the Sphere has its own socket, the private seat supplies the departure time.
A delayed first pose can be farther along the Sphere's deck or on its mainland approach.
The Room sweeps the whole move and charges the pack for thrust needed to reach the
accepted height even if the pilot has already released thrust. Even a brief visit can
include a stop at the islet's public arrival. The Room checks both legs and charges any
climb to the landing against the incoming fuel. Only time left after both legs can
recharge the pack. The usual limits on saved allowances still apply. An islet pose
never sets the anchor.

Menu travel to an islet happens on the page alone, so the anchor may still be where it
began. When a player comes off an islet their anchor is not near, the Room moves the
anchor to that islet's public arrival and checks the first pose from there. It never
uses the page's coordinates, and never does this for a player in a fight. Naming an islet
therefore grants what the menu does. The separate Sphere's return does the same. Until the
player's own accepted steps have taken them off the islet they cannot fire or fight, and
get no note of the place for a reconnect. A trip to a shared venue does not lift this: its
return seat keeps the position alone, so one on an islet counts as a landing again.

Going into any other place charges the pack for the thrust up to that moment, stops
the burn and holds what is left of the coast for the return. Time indoors costs no fuel
and drops nobody who comes back out in the air. Map travel off an islet charges the thrust
up to the moment the player reached it.

The pose's jet bits request thrust and steering. The server ignores client-reported fuel.
The standard pack permits eight seconds of sustained thrust or sixteen seconds of steering,
spending both together. It recharges on solid ground over four seconds. A three-metre reserve
allows a double jump or upward coast. The Room measures that reserve above the accepted
height at the end of each powered interval. Releasing and immediately requesting thrust cannot compound
that reserve. In free flight the Room accounts for the upward momentum a short burn
restores as well as the height it gains. A gorilla needs solid geometry within the
1.2 m wall approach to keep climbing.
After a 2.2 s allowance for a double jump, the movement pass lowers the maximum unsupported
height under gravity, sweeping down to the first floor. Powered time extends the allowance.
When the pilot hovers to fly a pet, idle power spends fuel to hold height without
adding lift. A quiet socket can hold only until that fuel runs out and the coast expires.
A weapon request triggers the same check before firing. A silent client gets the correction on
the existing renewal pass. The server applies shorter tanks from the trusted cast, requires
more than 20% charge to restart a depleted pack on the ground and publishes corrected power
and fuel. The home decodes the physics writer's absolute poses with the same quaternion codec
and oriented support rays as a browser. A stale frame expires after nine seconds. Losing
support resumes gravity, including for an idle player. Collision uses a common body envelope
and does not model every limb or cosmetic accessory.

Successful hub navigation can name the pile, gate, five cave approaches or the main island
return from HQ, Merge Rock, the Sphere, ₿IFRÖST or the rainforest in a pose.
The surface chooses the landing. A camera look, a remembered personal coordinate, a locked door
or an active duel never grants that move. After travel there is a 500 ms weapon delay and 1.5 s
between landmarks. Non-public transfers keep their own admission rules.

Before releasing a traveller, the numbered Room saves its accepted position, heading, fuel,
recharge lock and landmark cooldown under the
current account, seat token and travel revision. A lost reply keeps the original connection in place.
The directory returns that position only when committing a move to the numbered home, including a retry
after a lost welcome. A page that gets no welcome within 12 seconds closes that socket and retries
with its usual backoff, preserving the arrival or resume key. An HQ exit keeps the last
public pose, including a stop on the upper ramp or a flight past the window. For a
flight out of either HQ level the seat carries the last pose time alongside the save
time. Only the first mainland pose can use the time spent switching sockets, up to
the double jump allowance. The Room checks the whole path from the public opening
and charges the pack for the climb. A private pose selects only the nearer public
doorway, whose landing and heading replace it. Fuel
and travel limits stay with the seat. Expiry removes the anchor.

A page keeps its Ooga's spot across a reload (`src/js/visit-spot.js`), but the server cannot take a page's word
for it. So as the Room saves a pose, once a second at most and once more when the player stops, it also
sends that player a note (`{ t: "place", note }`, `worker/src/place-note.js`): the accepted position, heading, fuel,
recharge lock, landmark cooldown and time, signed for that account. Off the mainland the Room
issues notes only on fixed support, so flying off a bridge keeps the deck note. The page hands it back when
it next connects to the island (`/room?place=`), and the Room starts the player there. That covers a reload, a
deploy and a return within 24 hours. An older note, an altered one, another account's, or one for a spot that is
now inside something solid is ignored. The live player record and a landing in progress take
precedence. Once home, a later valid note supersedes the saved departure on reload. With
neither position available the player starts at the spawn point.
A note proves the player stood there within the day, not that it was the last place, so a changed client can use an
older one to return to an earlier spot, with the fuel and the travel pause it had then. The directory makes the
signing key once and gives it to the homes privately (`socketPlaceKey`). A home asks for it once. After a failed
answer it gives no notes for 5 seconds, while a returning player's note still asks. Deleting its `place_key` row and restarting the homes ends every note.

Rejected displacement stays at the last safe position. The hub applies the newest position
correction for the current socket, body and zone before reporting its next pose. When only
the turn is limited (`turnOnly`), the Room advances the accepted heading and the page sends
its current heading again at the normal pose rate. A quick reversal keeps its local facing
and leaves any pending position correction in place.
On a bridge the Room also finishes a pending turn with the same allowance on its
next snapshots, so pages opened before bridge retries still face the right way.

The weapon bucket admits each action once. The new browser sends `{ t: "shot", aim: [yaw, pitch] }`
with angles only. Yaw shares the body's turn budget. Pitch is limited to ±1.4 radians and two turns
per second. An older client's absolute segment supplies only an elevation request.
The server supplies the muzzle one metre above the anchor, azimuth,
range and first static obstruction. The last complete physics frame then clips the segment
to the first loose piece. Direct prop shot and blow messages cannot bypass that path.
Moving scenery, personal browser saves and scripted transfers outside the public landmark list may
still disagree with the server. Check those, body takeovers and predicted camera/weapon alignment
before considering deployment.

## Boundary

`wrangler.movement.staging.jsonc` describes an isolated Worker with public routes disabled. Its HTTP handler
returns 404. Only the named `MovementControl` service entrypoint can forward trusted commands to the singleton
`outside-v1` through its private binding. The entrypoint and object both require staging and `MOVEMENT_PILOT=1`.
The checked-in values for this and `DENSITY_BALANCE` are both zero. The island has no binding to this service. A setting alone cannot route players.

The island caller must verify the authenticated account, character ownership, current sign-in and access to the
place before admission and again before commit. Never pass a player-supplied command to this service. The
`session` field is an opaque server-assigned connection ID of 16–64 URL-safe characters. It cannot be a cookie,
resume key, provider credential or login token. Names of objects and the pool size come from server configuration.
The directory accepts only the public `outside` label. Private venues, games and locked rooms keep
their existing admission paths. A directory row grants no voice, pose visibility or permission to enter a venue.

### The lands

Players in a land stay on their numbered homes and keep the one membership they had outdoors, so walking into
Valhodl moves nobody between servers. `linkedZone` in `worker/src/linked-zones.js` decides which zones the link
carries: every land a numbered home serves. The destinations with a Room of their own, bedrooms and suites are never
carried. In every message between the services the label stays `outside`; the player's real zone leads the appearance
beside their pose (`outside-look.js`).

- **Who is sent whom** is `seenTogether` in `protocol.js`, the same rule as inside one Room. Lands reuse each other's
  coordinates, so both the motion node (`motion-interest.js`) and the receiving home (`outside-peers.js`) apply it.
- **A crossing between levels** (Disc, HQ's ramps, the rainforest's tunnel) goes in the appearance too, sent again when
  its step changes on a player who stands still. Pages need it for the volume of that player's voice.
- **A changed land** clears the walker's own view. Homes that showed them are told once that they are elsewhere. They
  appear in the new land with their first pose there, never at the coordinates they left.
- **Distances** in a land reported in areas (Valhodl) are measured after `zone-map.js` puts the areas side by side.
- **HQ's fence** is a volume of the island scene. `fenced` skips it for lands with coordinates of their own.
- **Being linked is not being outdoors.** Corrections, landmark travel, duels and loose props ask for the zone
  `outside` themselves.
- `UNLINKED_LANDS`, from the release profile's `unlinkedLands`, leaves named lands out. Their players then see only
  those on their own home.

Voice follows [the same lands](voice-coordinator.md#voice-across-island-partitions-and-public-floors), and so do actions:

- **Reactions, chat bubbles, shots and swings** go from home to home once (`outside-events.js`), marked with the zone
  they were made in. Only pages that have the player in view in that place are sent them.
  With `SITE_COMMONS=1` island chat goes to everyone through the shared chat instead, and carries no zone.
- **Health, a raised hand and the revision of a saved hat and wardrobe** ride in the appearance text, sent again when
  one changes on a player who stands still. A late arrival, a lost message or a restarted home needs nothing more.
- **The hat and wardrobe themselves** are read from D1 by each home that shows the player, once a revision
  (`outside-gear.js`), in one query for everyone it lacks, and sent as `outside-equipment`. A page from before
  that message ignores it: it keeps only 32 hats, for its own home's players. A failed read is tried again after five seconds.

## Island socket lifecycle

The staging Room has an optional adapter in `worker/src/island-motion.js`. Keep
`MOVEMENT_HOST` off for normal play. The original island Room uses shadow or live mode. The
private service bindings must be present alongside the pilot switches above.

| Island binding | Staging service | Entrypoint |
| --- | --- | --- |
| `MOVEMENT_CONTROL` | `oogaboogaland-movement-staging` | `MovementControl` |
| `MOTION_CONTROL` | `oogaboogaland-motion-staging` | `MotionControl` |

With #1496 streams enabled, `shadow` follows real claims, validated movement,
zone changes, close, resume, replacement and wake. A spectator has no assignment.
Keep an opaque movement session in the attachment through a socket hold.
A replacement record or new claim gets a different session. Never expose the
session to the page or use its connection token for this purpose.

The private motion counters identify the last failed operation as
`reconcile`, `renew`, `topology`, `input`, `view` or `resync`. A new Room
reports `none` until a pass fails. Recovery retains the code for inspection.
The first failed stage, a fixed reason code and the time of that failure survive later recovery failures alongside the latest stage.
The counters carry the time the adapter started. They reset on wake, so a later start means earlier failures were forgotten.
No exception text or session identifiers are included.

The existing Room alarm renews active groups every three seconds. One background
pass coalesces concurrent changes, sends at most one pose per changed member
per owner and reads ranked views in groups. New topology, transfer and expiry
require a fresh graph. An uncertain reply invalidates the cached views. Read
the original session, recover the committed owner, rebuild the graph and send
current poses again with increasing sequences. A lost renewal, or an owner
that answers without taking every pose, leaves that owner's members uncertain.
A refused view read leaves every listener in the home uncertain. Only
uncertain members lose the voice and action adapters, until each is read
back. A pose write, view read or topology read with no answer changes no
assignment: the pass counts as failed and waits. A listener's remote view
survives one failed pass and replays from its acknowledged cursor. A second
failure in a row clears it. A directory refusal delays only that member's next
attempt. When a renewal names only some members, install those leases and
read back only the missing members. Even repeated refusals leave the other
listeners' views and renewals intact. Individual private calls have a
two-second deadline. Retry delays range from half a second to five seconds.
Hold, exit and revocation invalidate the voice and action adapters immediately.
The optional interaction subclass can supply a receipt service and its expiry
deadline to the same directory. Disabling commands preserves drain alarms.

The `live` setting additionally permits the existing state frame to take
coordinates from the recipient's authorized stream cache. Only a wholly
admitted outside audience qualifies. Superseded samples fall back to the
Room's current coordinates. The original frame shape, admission ceiling,
special effects, private audiences and Room authority remain unchanged.
This is a staged integration path. It still pays for the Room, directory
control, view reads and duplicate pose work. Capacity-based admission works
without telemetry. Numbered homes also request occupancy checks during
renewal. If no fresh resource reading exists the directory can split or
divert on sustained reserved seats alone. It marks this as `occupancyOnly`
and cannot use such a window for merging. Concurrent occupancy splits
can fill up to eight places on one newly opened owner within five seconds.
The first pressure sample or a mismatched arrival count closes that opening.
Otherwise an occupied target needs a current resource reading.
Resource thresholds require a trusted calibrated `motionPressure(owner)` source.

## Partitioned island sockets

From a combined checkout, `node scripts/partition-config.mjs island partitioned`
prints the proposed staging configuration without writing or uploading it.
Use `movement` and `motion` in place of `island` for the private services.
The island keeps provider ownership. The independent voice experiment remains
disabled to prevent two writers. Use `drain` for the island to stop accepting
new accounts while current connections and their return routes remain live.
The combined renderer sets `VOICE_TRANSFER=1` for partitioned mode and
`VOICE_TRANSFER=drain` during rollback. This stops offering new voice
handoffs while retaining cleanup for interrupted transfers.
Keep the service bindings and site directory during drain. Do not deploy from
an isolated branch or treat the generated configuration as rollout approval.

With all companion drafts integrated, staging can select `partitioned`. The
authenticated edge reserves a socket seat before upgrading. It strips caller
headers and sends a private key to the selected Room. Two numbered Rooms
initially share the load. Additional Rooms open at 28 seats per active Room.
Admission stops at 32 per numbered home, 32 homes or 1,000 accounts.
An optional third argument on the island command sets staging destination
capacity, for example `node scripts/partition-config.mjs island partitioned 200`.
Use the same capacity during drain. Omission keeps the 32-person default.
This changes neither the global account budget nor game or table seat limits.
Each venue renews due leases in batches of at most 32, four in flight. A
failed batch retries independently. Moving or replacing a seat invalidates
outstanding replies, even if the same player object remains connected.
Reservations
expire after 15 seconds. A confirmed account renews in a batch about every
20 seconds, with a 45-second lease. An account holds one home through
reconnects and travel, including its return seat while in a destination.
The alarm and every incoming action enforce expiry. Directory failure
closes admission. A seat that lapses closes its socket with `stale`,
which the page retries, whether the directory gave no answer or the home itself was
held up. A seat the directory refuses before its end, or whose account has another seat by
then, closes with `replaced`. Switching to `drain` allows existing reservations to
return but stops new accounts. Wait for zero socket and movement counts
before changing between numbered and single Room operation. Drain also
blocks new venue entries. A reconnect to the same place or a return to
the numbered home is allowed. For selective drain keep the venue enabled
and set `DESTINATION_DRAIN` to the comma-separated physical Room names.
Remove a route only after its active, held and pending counts reach zero.

With hosted bedrooms enabled, the split profile gives the upstairs hall and
basement to one Room called `island-hq`. Its capacity matches the site limit
of 64 or 128, so everyone can visit without splitting bedroom authority.
It keeps door and window state, guest
grants, departure grace, furniture and voice decisions together. The original
`island` still enforces these rules for existing players during a drain.
Numbered homes send closed gates, reject both HQ zones and keep bodies,
pets and broadcast cameras outside HQ. The movement owner never accepts a
private return point. The Disc below the shaft remains a public zone.

The page crosses from a numbered home to HQ with the usual single-use
arrival and seat revision. It keeps the same connection between HQ floors.
Voice starts fresh at the public boundary in either direction. The browser
can prepare empty connections during travel and start listening and publishing
in parallel after welcome. Admission, resumption and the first accepted pose
precede linked audio in HQ. The roster still publishes one account and its
public zone. It never contains a door key, a guest list or a private
position. Bedroom edits and revocations reach the same Room. During a drain
the original island also refreshes its
doors for surviving connections. Live lock changes reach both Rooms after the
writer releases its local gate. A move or accepted swap clears both doors
in both Rooms before the editor reports success. Both Rooms clear replaced designs
and relocate occupants affected by a placement. Knocks from a legacy socket use
its original door authority when the directory confirms it has no numbered seat. A reloading page with a
current HQ seat stays there until the first scene reports its actual zone. A knock checks the visitor there and delivers the
private request to the owner's current socket.

Enable density placement and the shared motion graph together. A numbered
home uses the Room alarm to check for remote changes every 800 ms while
idle, including the arrival of a second home. New poses start a 1,250 ms
burst of reads 75 ms apart. The regular three-second lease renewal stays
independent. With `PROBE_TIMER=1` on the island Worker, a timer in the Room makes
that check and the alarm only runs the renewals, since each alarm is a billed
write and request. The timer is set as a pass ends. One lost with the Room is set
again by the next renewal. To go back, unset it. New nodes never call back to a home. The receiving method
remains available for older nodes during a rolling upgrade.

`HOME_TIMER=1` on the island Worker does the same for everything a numbered home has due while it has
players: its renewals, its report to the directory, its sweeps. A timer starts each pass, and the alarm is a
backup up to 20 seconds ahead. A home that loses its memory wakes by that alarm, well inside every
45-second lease. One pass runs at a time. A wake that comes meanwhile is made up for as it ends, and a pass still
running after a whole lease is given up. What another object's call makes due still goes by the alarm, so no
chain of calls grows. An empty home has the alarm alone. To go back, unset it: the backup alarm runs the
next pass and registers the usual one. Set it with `PROBE_TIMER`, or every probe is a whole pass.
The combined profile includes destination admission,
the casino, Sphere, Studio and Arcade switches and site private messaging.
The numbered home serializes travel. The directory holds the current physical
Room and one revision per seat. A successful transfer compares the seat key,
source and revision and advances the revision even for a replacement in place.
The next admission reads the committed Room after a lost reply. A previous
revision cannot renew or admit a new outside body. Voice cleanup requests use
the issuing Room prefix and still require a full matching token.
The composed profile enables participant duels on both sides of the private
binding. Group action recovery for the duration of one movement pass so
renewal of a crowded home can share a single directory command.
The socket home remains stable while movement ownership changes. Remote
updates carry public membership, position, heading and the visible parts
of a pose. Those can include jetpack fuel, weapon and aim, effects, a public
pet, resting posture or a gorilla's stance. These are drawing samples. They
grant no equipment, hits, seats or access to private rooms.
Local players win over delayed remote membership. A missing graph
clears the remote view. Repeated resync requests back off. Three in a row on
the same membership fail the pass. A newer membership revision restarts that
count, and more than eight in a row with no view served fail it whatever the
cause. A new generation
replaces the previous interpolation history. The home acknowledges a listener
cursor after queuing each state change on the page socket. A failed send
clears that listener's membership and requests the latest poses again.

The directory coordinates leases and snapshot revisions. It never receives
each pose. This does not distribute all legacy Room features. In particular
private zones and hosted chat stages need their own audience rules. Missing
CPU telemetry cannot justify merging owners. Other measured congestion can
still cause splits or diversion.

Each active island socket home nominates one eligible hub page. The directory
leases the incumbent for nine seconds and returns follower totals and eligible
homes on each three-second renewal. It never receives simulation frames.
The elected page's Room relays NPC and legacy loose prop frames directly to subscribed
homes, retaining at most one newer frame per kind per busy link. Prop inputs
take the reverse route. A lost lease, replacement or wake
invalidates the old stream. This preserves the page-hosted simulation's trust
model and best-effort updates. It cannot certify hits or award items.

### Shared loose pieces

The generated combined staging profile sets `SERVER_PROPS=1`. With the
#1487 terrain installed, a private Room named `island-props` owns all ten
loose pieces. No browser connects to it. The NPC election is independent.
The server runs the same fixed-step solver and binary encoder as the page.
After a hub layout or collision change, build and run `node scripts/prop-catalog.mjs`.
Use `--check` to compare a fresh offline capture with both committed catalogs.
The loose pieces need the same order, starting transforms and solver signature as the page.
The scenery catalog records the islet approaches and upward faces from the mainland and bridge walking meshes,
including the sag in the vine bridge, the steps onto ₿IFRÖST, Merge Rock's lip, leaf tips
and open spaces under crowns, plus the permanent part of the
pile platform. The server checks these under the player's footprint both on a pose
and when gravity settles a silent player. They add no projectile cover and do not
affect landmark arrivals or the loose prop solver. The catalog uses the empty
pile layout. The movement home does not track the expanding platform edge or
changes to meadow palms and lantern positions as the ring grows.

Numbered homes coalesce inputs over 35 ms. A current movement assignment
and socket seat are required to affect a piece. A batch holds at most 64
actions and 64 nearby walkers, a home's most players. The writer checks the piece, distance,
cooldown and static clearance for a poke. It selects the force and tests
the first ray intersection for a shot. A blow uses the accepted heading
and ordinary strength. The server ignores browser resets and physics
frames. At most 48 nearby walkers enter each solver pass, rotating under
contention. These transient physical effects cannot grant a score or an entitlement.

Each interested home renews a nine-second subscription with the hub
report. Each home requests the latest absolute frame with its subscription
token and last received sequence. Only one read may wait at the writer
per home, for at most one second or until expiry. Changes answer the read
immediately. A slow reader skips to the newest frame. An interrupted read
resumes on the next update. The writer never calls a home to deliver a frame.
A home with an open relay socket is sent each frame instead (below).
An arrival or restart gets a fresh baseline. A restart of
the writer returns the pieces to their starting points. Lost impulses
are never retried. With no further inputs the pieces return after 15
seconds and the solver stops. Full terrain voxels and permanent cave
masonry are available, including the baked window and ramp fragments in #1498.
As in the browser's projectile hook, the first loose body stops the shot. The home
offers the writer the original segment and the struck body index. If the writer's
current ray no longer hits that piece first, the impulse is discarded. Movement
renewals refresh the frame even without a prop subscriber. A missing or expired
physics frame prevents a duel shot until a baseline returns.
Disable the experiment only after drain so pages agree on one writer.

The live World Map registers all numbered homes on the first watch. Polls
use the occupied list. A login in two transfer samples counts once, while
Inspector keeps the original Room's physical count separate. Character and
score changes reach occupied homes and the public floors. A score notification
stays pending if a Room RPC fails. Private review receipts and active wardrobe
saves target the current physical Room. A wardrobe-only visit reserves no socket.

The composed staging profile sets `SITE_COMMONS=1` to keep one public chat
ring across numbered homes and ordinary venues. The original Commons
authority accepts public text, deduplicates client retries and batches
lines for occupied Rooms. A Room catches up from the last 100 lines on
first use or a delivery gap. A woken Room fills its ring silently and shows its
players what came after the writer's previous batch. Lines held back by an outage
go out with the next one. A full ring can lose lines. Private suites keep their existing boundaries.
This replaces the outside pilot's direct chat delivery only. Reactions,
combat and movement do not depend on the Commons writer.

## Admission and liveness

`worker/src/movement-receipts.js` remembers the first result of a private
control request, including a refusal. Only its time fence survives a restart.
A retry that might repeat an earlier write then gets a refusal.

* `admit` takes the verified `id`, `session`, `body`, `zone` and `replace` (zero for a new arrival, exact prior generation
  for a replacement). The account and the case-insensitive character claim are unique. A gorilla and its Ooga
  share one claim. Retrying for the same session reads the existing assignment.
  A `stale` refusal names the existing generation when the home sends the account's verified seat on the
  account's latest connection, which the directory counts. A restarted home can then replace the membership
  its lost connection left, instead of waiting for that lease to end. A replaced copy of that home knows only
  an older connection: it is told nothing, and a replacement it asks for is refused.
* `counts` reports active, held, returning and pending slots per owner. Each owner has 32 seats. A destination
  reservation already costs one seat. A held player or a returning traveller also occupies one seat.
* The trusted pool prefers a party member's owner, then a previous healthy owner and a nearby owner within a fill
  band. It balances the rest by occupancy. The soft fill of 28 is a provisional comparison point. Full owners,
  drains and the source of a transfer are excluded. When every eligible seat is taken, the directory returns
  `full`. The current owner keeps its assignment.
* Active leases last 45 seconds. An owner sends a bounded `renew` batch for its current members before expiry.
  Each heartbeat checks every generation at the directory and owner and samples pressure as before.
  A lease with over 30 seconds remaining keeps its stored deadline. At 30 seconds or less the directory
  renews it to 45 seconds and the owner persists the matching deadline. Only accepted IDs may use the
  returned `expiresAt`, the earliest deadline in the batch. A writer must stop before its local safe deadline, allowing
  for clock uncertainty. Never infer renewal from sending a request. `hold` keeps a disconnected seat for ten
  seconds and `travel` keeps a return seat for a minute. Both cancel pending transfers. `resume` fences the
  prior generation. Sign-out and revocation use `release` on the exact assignment.
* `LEASE_AHEAD_MS` on the movement Worker stores renewed deadlines ahead of the true ones, up to 300000. Unset
  or 0 writes every renewal, as above. When set, memberships and connection seats keep their true 45-second deadline
  in memory (`worker/src/lease-clock.js`). A renewal is written only when its answer would promise more than
  the row holds, and then that many milliseconds ahead: with 120000, about once in 75 seconds, and with 300000,
  about once in 255. Holds, returns, new seats and transfers still store the exact deadline.
  * The directory goes by the deadline in memory, so the players of a home that dies are freed after 45 seconds,
    however far ahead their leases were just stored.
  * A new directory object knows only the stored deadline. It gives an active lease until then or
    50 seconds from its start, whichever is sooner. That is never earlier than a player was told.
    A vanished player's seat can stay taken that much longer, and until the stored deadline if the directory keeps
    restarting. The account itself can still return at once, by replacing the membership its lost
    connection left (above).
  * Eight seconds after the last call the directory stores the true deadlines once, because an idle object
    loses its memory after ten. An abandoned directory therefore still empties on time.
  * Each owner keeps its renewed deadlines beside the poses in its frame row. It never stores one the
    directory did not give. A crowd at rest has a save made for it while 30 seconds are left.
  * Each owner's load reading stays in memory too, since every heartbeat replaces it. After a restart the directory
    has none, so an advised move waits out ten seconds of pressure, or three minutes of quiet, from the start.
    When an owner last changed is still stored.
  * So does the page in each home that could run the crew (`hub_home`), which every home reports again within three
    seconds. The first report after a restart elects a host under a new epoch.
  * To go back to code without this, set it to 0, wait two leases or the old setting, whichever is longer,
    then deploy. Older owner code ignores the deadlines in the frame and would drop those poses.
* The service sweeps expired records on each command and schedules the earliest outstanding expiry. An alarm
  can still clean up after disable. No idle polling or pose traffic reaches the directory.
* `counts` also carries `health`: when the object started, how many commands it has run, the slowest one in
  milliseconds, and how often scheduling after a command, the encounter sweep or the alarm failed. Such a failure is
  counted and never leaves the directory's exclusive block. An alarm failure is raised after the block, so the
  platform retries it. No account, session or owner name is recorded.

## Transferring a player

All mutating steps after admission use the verified account ID, session, numeric owner and generation.
Use a new random transfer ID for each attempt. Keep all grant fields between trusted services.

| Step | Caller obligation and authoritative result |
| --- | --- |
| Reserve | Choose a healthy numeric destination. `reserve` binds it to the source, transfer ID and a single-use ticket. Retries share the slot. It expires after five seconds or at the source lease deadline, whichever comes first. |
| Prepare | Check destination admission and buffer eligible state without publishing it. `prepare` consumes the ticket once and returns the private readiness value. If this reply is lost, cancel or let the reservation expire. |
| Commit | The source must freeze input at a known sequence before sending `commit` with readiness, final absolute motion, last accepted input sequence and action watermark. SQLite atomically changes the owner, advances generation, removes the reservation and saves the handoff checkpoint. |
| Recover | If the reply is lost, retry the same commit or issue a session-scoped `read`. Only the matching committed receipt authorizes the destination to recover. On uncertainty, keep the source frozen until authoritative confirmation. A failed prepare can be cancelled while the source continues normally. |
| Confirm | After the destination durably accepts its state, `confirm` clears the temporary pose. A retry remains safe. A destination that never confirms cannot renew, hold or transfer the seat. The lease expires. |

## Coordination and limits

With the private `MOVEMENT_OWNERS` binding, use `MovementControl.command` for admission and lifecycle requests.
The directory makes these changes in order of arrival and one at a time, with one exception: it admits different
players side by side, so in a crowd that arrives at once no home waits for the owners of the others. One player's
admissions keep their order. Any other change waits for the admissions before it, and later ones wait for that change.
While a change waits for its owner, the directory still answers `revision` and every seat call that cannot end a
membership. A `socketRevoke`, a `socketMove` to a venue and any seat call that finds a lapsed seat take their turn
instead, and later seat calls stay behind them. A change without an end resets the directory after 30 seconds.
`input(owner, moves)` goes directly to the assigned object. Its
batch of up to 32 validated outside inputs returns only the most recent accepted pose for each changed account.
Sequence numbers start above zero. One SQLite row per owner holds the latest accepted
poses by generation. The owner keeps that frame in memory, answers every read from it and
saves the row at most once every five seconds (`SAVE_MS`) while poses arrive, with an alarm
for the last one. A freeze, a departure and an expiry save it at once, so a transfer
always starts from the exact pose. A restart can lose up to five seconds of accepted
poses. The next input replaces a moving player's. A home sends a resting player's last
pose once more, a second after the save was due, so nobody stays behind. With `POSE_RESEND=1`
on the movement Worker, no pose is saved at all. A restarted owner leaves the poses it lost
out of its baseline, refuses to transfer them, and names them in its answer to the next renewal
(`lost`). The home then sends them again, within three seconds of the restart. An installation
still stores where a transferred player arrived, and the frame row holds only the deadlines
of `LEASE_AHEAD_MS`. Deploy the island Worker that understands `lost` before turning it on.
To go back, set it to 0 and then deploy the island Worker, so every home sends its players'
poses to be saved. Stale batches
write nothing. For partitioned homes, an input still pending after one second may send one
identical copy inside the original two-second deadline. Both calls spend batch credit.
Only the live generation and session with exactly the same sequence and coordinates
can recover a frame receipt without another write. One outstanding pair per owner
per home is allowed. A refusal or error that arrives first still fails the pass.
Lease rows still govern admission, freeze and expiry. A cold baseline overlays
the current frame on the transfer checkpoints. Expiry, replacement and retirement remove
the matching entries. The private home counters `inputBatches` and `frameWrites`
count acknowledged nonempty batches and the owner's SQLite frame saves, even on a
relay resync. A receipt names every save since the one before it, including an alarm's,
so `frameWrites` is normally far below `inputBatches`. An exact copy can confirm a
saved frame while making zero new writes. Only the winning receipt reaches the
counters. Each save alarm is billed as one more row, which neither counter includes. They reset on wake
and omit lost receipts, lease writes and
cleanup. Compare them with provider totals before estimating spend.
Drain before reverting to code that only reads checkpoints.
Measure write cost and batching before any live use. Do not forward private session fields to the page.

### Links for repeated calls

A partitioned home repeats four calls while poses flow: input and publication for each owner, one
directory revision and one view per owner. Each is billed as a request. When the topology's answer
carries `links: true` (`MOTION_LINKS=1` on the motion Worker, #1496), the home opens a private WebSocket to
the directory and to each of its nodes, and sends those calls as messages, billed at a twentieth of a request
each way (`worker/src/motion-links.js`, `worker/crowd/link.js`). Everything else stays an RPC. Without the
offer nothing opens.

- The answering object runs the same method an RPC would, so sessions, generations, epochs and
  revisions are checked as before. The owner accepts only `input` on a link and the directory only `revision`.
- A home sends its input to the node, and the node asks the owner itself. It publishes what the owner accepted,
  never what the home sent.
- The first pass of a burst uses RPC while links open. A link that closes under a call repeats it by RPC.
  An answer a second late does the same and drops the link. Only the home repeats, under the rules above for a
  second send, so a call is sent twice at most and never again once membership has changed. A node that loses
  its owner's link closes the home's. A lost link is not opened again within five seconds.
- `stats()` counts `linkOpens` (requests to open one), `linkCalls` and `linkRepeats` (calls sent again because
  their link was lost). A late call's copy counts in `inputHedges` or `viewHedges` as before, never in both.
- Links close 1.25 seconds after the last pose, so a resting home, owner or node can sleep. Its probes use RPC.
- Links hold no player data and are never reachable from a page.

- When the topology's answer also carries `nodes` (`MOTION_GROUPS`, #1496), several owners share a node. A home
  then opens one link to it, and one view read covers its players on all of them.
- When it carries `passes: true` (`MOTION_PASS=1` on the motion Worker), a home sends each node one message per
  pass, with its owners' new poses and its listeners, and one comes back with the receipts and the view (`worker/crowd/view.js`). The node
  asks the owners and the directory's revision (`x-node` opens that link). A pass that is lost, or a second late,
  gives up its links and is sent once more by RPC, under the same rules. `linkCalls` and `linkRepeats` count it once.

### One relay between homes

With `HOME_RELAY=1` beside `SERVER_PROPS=1`, off by default, each numbered home keeps one private WebSocket to
the `island-props` Room while a player there follows the pieces (`worker/crowd/island-relay.js`). It replaces two
kinds of call, each billed as a request:

- Loose pieces. A home sends its updates over the socket and is sent every new frame, with no read waiting.
- Public events between homes (#1487), whose calls grow with the square of the number of homes. A home sends one
  message with each home's own batch, and the props Room passes them on.

The props Room forwards what a home sent and decides nothing. The receiving home checks an event's actor, recipient
and age exactly as for a call. The props Room calls a home that has no open socket, and a home that cannot send makes
the calls itself. When a socket is lost the home reads frames by RPC at once and tries another after five seconds.
An update left unanswered for two seconds drops the socket at the next report. The socket keeps a home awake no
longer than the waiting read did. No page can reach it. Remove the setting to return everything to RPC.

Send `move` with the source identity, a fresh transfer ID and destination. The directory performs the table above,
freezes the source before reading its final pose, installs an inactive copy, confirms, then activates the destination.
It ignores caller-supplied poses and action counters. A `recover` response requires a session-scoped `recover` command.
This cancels a pending reservation, or reinstalls the committed owner after an uncertain reply. It never promotes
an unverified destination. If the source has yet to send a pose, the move returns `no-pose` in place.

The private `snapshot` operation returns an epoch and active, confirmed assignments for the #1486 relay.
Held assignments appear separately in `held`. A successful `read` and a `snapshot` both include the
directory's positive numeric `revision`. Bind each delivery plan to that revision. Reject the plan
and refresh the snapshot when a current read fails or the revision differs. The revision advances
atomically on membership changes, including stop intent before a remote freeze, a generation
change, confirmation and expiry. Successive snapshots allocate separate epochs but leave the
revision unchanged. A lease extension alone keeps the revision stable. Still enforce the original
subscription deadline and independent voice and visibility policy checks.

`outsideMembership(identity)` projects one private committed
lookup for voice and a session-free roster view for the aggregate outside source. Feed it a trusted lookup
by account and connection. Use a stable join time for that connection. On a newer snapshot, `replace`
returns the IDs to notify via voice `changed`. Invalidate the roster source once per swap. Null means the
snapshot was rejected. Revoke grants immediately on local policy changes and sweep leases on schedule.
No polling or automatic live binding is installed.
Replace the entire subscription after an assignment or membership change. Expire it at the earliest lease.
Seed senders with `MovementControl.baseline(owner)` after each new snapshot. This restores stationary players
from confirmed, unexpired positions even after a restart. The sender still checks the generation and session.
Colocated #1487 actions use `current` and `advance` synchronously in the receipt transaction, preserving the
action watermark across moves. These interfaces still require a trusted host to link the independent pilots.

The control adapter must install the new generation in the roster, movement subscriptions and voice membership
together. Keep the authenticated session stable. Invalidate the previous stream epoch. A stale source must lose
write permission even if its socket remains connected. The sequence and action watermarks are recovery inputs.
Exactly-once grabs, damage and other shared actions still need the authorities in #1487.

## Automatic density balancing

With both switches enabled, the directory uses a configurable pool of movement owners in the same
outside coordinate frame. It reserves at most 1,000 seats including holds, returns and pending
arrivals when evaluating new admissions. Each owner keeps its own hard limit of 32. Start with
two owners. When all eligible open owners reach 28 seats, place the next arrival on an unused
owner if available. Divert arrivals away from sustained overload. Later admissions can fill
remaining hard seats when no spare owners exist. These are trial limits, with no measured
capacity guarantee. Disabling only `DENSITY_BALANCE` keeps existing assignments beyond owner
two readable and renewable while draining. New placements and transfer destinations then
use the original two owners.

A claim that carries a socket seat goes to its home's two owners first, because every pair of a
socket home and an owner is an input stream of its own. The first is the owner numbered as the
home. The second is an overflow owner above the homes that three homes share: 33 for homes 1
to 3, up to 43 for homes 31 and 32. Each takes at most 25 seats, one under the split band, so
occupancy alone moves nobody afterwards. Pairing all 32 homes needs 43 owners, and staging has 48. A
pool that ends below a home's overflow owner sends the rest of that home to the shared pool as
before. So does a claim that names a party or a prior owner, or one whose two owners are full
or diverted. Only a seat this directory issued names a home. The two-owner result is for
admission and steady renewal as measured. Churn, a full pair, resource pressure, a party or a
prior owner can add a stream.

Leave `HOME_SEATS` unset for the 64- and 128-player [release profiles](multiplayer-rollout.md#release-profiles).
Both use multiple homes of up to 32 players. Before enabling larger homes, size the roster and world transfer
buffers for the larger admission limit and update Inspector to accept and report more than 32 seats per home.
Check full-home departures, returns and seat counts together.

In the offline experiment with `HOME_SEATS=64`, a socket home holds 64 players and a thousand players fill 16
homes instead of 32. A home is billed for every second one of its players moves, and most of what homes send grows with
their number. An owner still holds 32, so home n claims owners n, n + 16 and n + 32, all three its own. That
needs `MOVEMENT_OWNER_LIMIT` at 48 or more. A new home opens once every open one has 56. The movement
and motion Workers must agree on the home size. Set it on the island Worker too, where it only sets the seats
`/inspect` and `/topology` show for a home. The directory controls new admissions and the home
retains room for returning players after a limit change. On
one Mac, offline, sending 64 players their share of a crowd of 1,000 took a home about 7% of a core. Measure it on staging
before relying on it.

The combined profile sets `MOVEMENT_OWNER_LIMIT=48`. To choose a value from
32 to 64, set this environment variable for all invocations of the renderer
and keep it unchanged during the corresponding drain. An omitted binding on an
older deployment retains 32 owners. The socket layer stays at 32 homes. At
1,000 accounts, ordinary packed admission opens 36 movement owners, leaving
12 idle slots for density splits with the combined default. Each slot creates
an object only on use. Saturation, cooldown and telemetry can still limit
transfers. Expansion requires the companion motion transport first.

Lowering the limit stops new placements and transfers to the retired range.
The directory keeps any existing higher owner through its final departure,
including in-flight arrivals. Drain before downgrading the transport.

The pressure helper expects measured CPU, tick lateness, ingress, egress, transfer backlog and snapshot age as
fractions of their respective budgets. It rejects missing, stale or out-of-order samples. A gap over five seconds
resets continuity. The trial bands are 70% to prepare, 80% to split and 90% to divert after ten sustained seconds.
Supply `sample` on an owner renewal with `at` in epoch milliseconds plus `cpu`, `tickLate`, `incoming`,
`outgoing`, `backlog` and `snapshotAge`. The directory takes seat counts from its own ledger.
The trial thresholds need calibrated budgets and the #1481 adapter.

Only an accepted member marked `movable: true` can move automatically. The host must exclude
players in protected actions or venues. One sample can move at most one eligible player. A
split prefers an available lower-load destination or unused capacity. A split tries its
mover's home's own two owners before the rest, under the same rules: an occupied one needs a
current resource reading, an empty one may open. A merge moves a player
from an overflow owner to a lower-numbered occupied owner after both stay below 25% for three
minutes. A successful move clears the two histories and starts a 30-second cooldown. Use
`moved` in the reply to replace the prior assignment. On `recover` or an uncertain reply,
read the directory again before routing. Never assume all submitted members renewed.

`counts.balancing` includes aggregate owner pressure and advice, cumulative successful automatic
moves and overflow admissions, and the current number of pending repairs. Use before/after
deltas for the two cumulative totals. Report outstanding repairs at drain. An empty owner
needs no further samples or polling.

## Failed handoffs and revocation

Before a remote freeze or install, persist a repair job in the same SQLite directory. The
alarm attempts up to four due jobs at once, starting after one second and backing off to
eight seconds between attempts. A failed move is recovered against the committed assignment.
An uncommitted reservation is cancelled. A committed destination is reinstalled and confirmed.
Repairs can't extend a lost lease indefinitely.

A pending `hold`, `travel` or `release` immediately fences that generation from renewal,
ordinary reads, snapshots, replacement, movement and colocated encounter actions. Capacity
stays occupied until completion or expiry. Only a matching stop retry or escalation to
`release` can use the internal assignment to finish. Disabling the pilot retains this fence
until expiry. A freeze request lost before it reaches an isolated owner can leave the old
local input lease usable until the retry or its 45-second deadline. Stop forwarding input,
invalidate stale subscriptions and revoke local voice permissions immediately when sign-out
or access loss is known. Never infer membership from an owner baseline alone.

Before wider use, validate the source freeze and destination recovery under sustained movement. Validate
roster continuity, voice grants and cross-owner interactions. A drain must refuse new placements, move or expire
remaining assignments, and verify every seat and pending slot released before restoring ordinary routing.
Never start a second authority to recover a failed directory.

## Inexpensive checks

Run `node --test worker/test/partition-policy.test.mjs worker/test/movement-directory.test.mjs worker/test/place-note.test.mjs worker/test/lease-ahead.test.mjs worker/test/pose-resend.test.mjs worker/test/directory-memory.test.mjs worker/test/island-motion-partitioned.test.mjs` with Node 22.
The offline host runs the actual SQL in memory. It covers the final seat, held and returning players, tab replacement,
single-use grants, interrupted commits, missed freezes, lost replies, alarm recovery, disabled
environments, sustained overload and quiet consolidation. `lease-ahead.test.mjs` covers restarts, rollbacks and
an abandoned directory with `LEASE_AHEAD_MS` set, and `pose-resend.test.mjs` owner restarts with `POSE_RESEND` set. `directory-memory.test.mjs`
covers the member counts, load readings and crew candidates the directory keeps between heartbeats. `place-note.test.mjs` runs the real Room and page client through reloads, deploys and forged notes. The same book was exercised with
200 accounts across seven owners, 500 across 16 and 1,000 across 32. These are allocation checks. They establish
no capacity, latency, audio or rendering guarantee for real users.

### Private placement drills

Only the isolated crowd subclass on staging can restrict placement to two socket homes or two movement owners. Each drill limits one pool and keeps the other dynamic. The hard seat limit, diversion under pressure, cleanup and authoritative admission are unchanged. In ordinary operation 64 arrivals can open a third home and a third owner when the first two reach their soft limits.
