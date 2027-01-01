# Ooga+ membership contract

[Implementation plan, P01–P13](https://github.com/OogaBoogaX/oogaboogaland/issues/2155).
This is the design for a self-service membership across the island, Studio and Ooga Chat.
The [offline examples](../worker/test/ooga-plus-fixture.mjs) exercise private coverage
and benefit decisions. The account view and public date are off by default.
Checkout, access and collections are unchanged.

## What a player can do

Membership belongs to the signed-in account's verified numeric GitHub ID. A rename keeps
it. Taking another player's old handle, signing in with a matching X name or using the
same device does not transfer it. Keep one identity, active Ooga, bedroom claim, active
interior and at most one active pet. The extra slots hold choices for that same account.

| Capability | Free after the transition | Ooga+ or eligible Team member | Where to check |
|---|---|---|---|
| `library.oogas` | 1 | 3 | Studio, body selection and repository sync |
| `library.rooms` | 1 | 3 | My Room, layout selection and repository sync |
| `library.pets` | 1 | 3 | Studio, pet selection and repository sync |
| `library.outfits` | 1 | 5 | Studio, wardrobe and repository sync |
| `chat.host` | Existing grants | Start Voice Only | Start a chat in either app |
| `stream.host` | Existing grants | Broadcast gameplay in admitted zones | Go Live on creation or in an existing chat |
| `suite.host` | Existing grants | Open a private poker game | Suite table |
| `screen.host` | Existing study pilot | Share a screen as an eligible room owner | Room controls |

The library counts are proposed selectable custom slots. Built-in Home stays available
outside the room count at both tiers. Keep ordinary editing, replacement,
export, shared equipment, built-in choices and No pet available to everyone. Use the same
geometry, content, admission and gameplay rules at every tier. Guests can still join, watch,
request the microphone, accept a co-host invitation and play under the existing rules.
No benefit requires a person to activate it for the member.

### Switches and decisions

Start with sales, each new benefit, the public date and free-limit enforcement off.
A missing or unknown plan or disabled feature leaves its current behavior in place.
Closing sales must still allow settlement of issued invoices and existing paid coverage.

1. The server authenticates the account and checks the operation's existing ownership,
   location, admission and moderation rules. A suspension or deletion cannot be overcome
   with a subscription. Reject unknown capabilities.
2. Preserve [chat decisions](ooga-chat-hosts.md#host-access) for both chat starts and Go Live.
   An explicit denial wins over paid or Team access. A chat exception grants only those
   chat rights. An unresolved denial lookup must return a retryable error.
3. For enabled benefits accept current coverage or verified Team eligibility. Preserve
   independent legacy grants, including the [study pilot](bedroom-laptop.md). The private
   chat roster currently serves chat only. Agree its broader use and privacy terms before
   relying on it for other benefits. Never add subscribers to `TEAM_IDS`, which also
   affects moderator access. Keep the source of eligibility private.
4. Check capacity and reserve usage before starting. Recheck on reconnect, transfer,
   upgrade to video, selection and publication. A co-host taking over the same chat
   cannot reset its budget or acquire the right to start another. If a required check
   is unavailable, withhold the new grant and allow retry. Preserve free paths, current
   selections and stored data. An outage cannot start a downgrade.

Count delivered voice, game video and bedroom media separately in seconds and outbound
bytes per responsible account. Reserve concurrency separately. Stop idle reservations
and release on timeout or disconnect. The trial budgets of 40, 6 and 12 host-hours per
month respectively need capacity and cost measurements before publication. Show warnings,
remaining use and reset date. Apply the same safety ceilings to Team. No overage charges.
Enforce existing limits, including one hosted chat per account, until separately reviewed.

### Reserving hosting

The [server meter](../worker/src/ooga-plus-hosting.js) has disabled
[Voice Only](ooga-chat-hosts.md#voice-only-pilot) and [Go Live](ooga-chat-hosts.md#go-live-pilot)
pilots. Only offline fixtures supply their senders. The [poker pilot](#private-poker-suites)
checks admission. P10 isolates [bedroom media](#bedroom-media-isolation). P11 covers
hosting access and limits for those rooms. Keep existing paths unchanged until each
controller has an approved budget, trusted delivery counts and a tested stop mechanism.
Configure version 1 separately for each action. Supply platform slots and, for media,
the audience ceiling, monthly milliseconds and outbound bytes, and a per-window byte
ceiling. The directory and media services must still apply their own limits, including
load outside this meter. Poker reserves admission capacity only. An existing game
keeps its settlement rules.

1. Authenticate the responsible account, verify context and check the live service's
   capacity. Use a fresh opaque server session for each new start. Keep the account and
   session through reconnects and handovers. After a disconnect obtain a fresh
   preview and reservation. Retry an admission with its original private ticket. Only a renewal
   retries with its preceding lease. Neither can pick up a reconnect. Use the same session for voice and its
   gameplay stream. Never accept these inputs from a page. Chat accounts without an
   island player retain their current roster path through the authenticated bridge.
2. Call `preview` for remaining use, warnings and reset time before starting. Keep
   the ticket private. Only `reserved` from `reserve` can admit a host. One database
   write checks the expected window, last available slot and competing publications.
   Each account has one row per action. A screen and a gameplay stream exclude each other.
3. Enforce the reserved audience, byte and time limits at the sender. Use `deliver`
   with cumulative milliseconds of delivery to at least one recipient and total
   outgoing bytes across all recipients in the current window. Count overlapping
   viewers once for time. Serialize delivery and renewal in the host service. Stop on a
   refused or uncertain write. Retry the same totals without counting them twice.
   Mark a final report with `final = true` to close delivery. It has a short arrival grace
   on the same window only. Nothing delivered beyond the stop time is allowed.
   The platform slot frees at the stop time. A new start on the same account and
   action waits until the sender closes that window or the reporting grace ends.
4. Use the current reservation to renew. The meter rechecks eligibility and space.
   Refresh before the stop time and whenever the audience reservation changes.
   A host that cannot verify a replacement must stop at the current deadline or byte
   ceiling, whichever comes first. On stop or disconnect call `close` with the current
   lease. A missing close frees capacity at the deadline without a cleanup job.
   An empty room spends no allowance. Repeated idle renewals have a short cutoff.

The [offline cases](../worker/test/ooga-plus-hosting.test.mjs) use synthetic limits.
Independent grants without paid coverage reset at UTC month boundaries. A change of
grant carries recorded usage across overlapping periods, even after the old reset date.
Both the private summary and new starts use the first new monthly boundary at
or after the carried reset. Taking another reservation cannot move it earlier.
Reservations end by the next monthly boundary. Show an exhaustion warning when either allowance runs low. There are no
automatic overage purchases.

Rehearse additive migration 0061 after 0060 on staging before enabling any reader.
Disable `OOGA_PLUS_USAGE` to hide totals independently of the account panel. Stop
new admissions before a writer rollback, drain outstanding windows and keep the
table. A previous Worker can ignore it. Drain metered chats before a rollback to
a Worker that cannot enforce their limits. No deployment settings change here.

### Gameplay hosting

Starting Go Live needs both `chat.host` and `stream.host`. Confirming an upgrade
reserves only `stream.host` against the same hosting session. Only the current host who
started the chat may upgrade. Video has its own budget and hard stop. Use the [same camera and room
rules](ooga-chat-hosts.md#go-live-pilot) for all hosts. Stop video on handover,
loss of the publisher or revoked access. Keep the original voice payer and close the room when
voice can no longer renew. Delivered video or playback on a live lease since
the last voice check keeps muted voice active without a voice debit. An empty stream cannot keep an
empty chat open.

### Private poker suites

The [suite pilot](../worker/src/ooga-plus-suites.js) is off by default. Only local
fixtures set `OOGA_PLUS_POKER=1`. With it off, the original `TEAM_IDS` grant
applies. With it on, a current member or an eligible Team player can open a game.
Neither can bypass a suspension, a locked door or a full table. Membership grants
no moderation rights, chips, better odds or priority at a chair.

In the Ember Den, enter an unlocked suite, press **Space** at an empty chair and
choose the table rules. The aquarium and table send a private hint. The table checks
presence and the authenticated account again before seating the first player and
before accepting the first rules. A player hosting another suite cannot open a second
one. If a hint is unavailable, press **Space** to check again. A temporary failure
during setup reopens the first rules with the chosen game and start time intact.
A reservation waiting for its deadline can take up to 30 seconds to clear. Losing eligibility before
confirmation gives up the chair. A refused chair returns the visitor to the aisle
with the reason. An eligible guest returning to a held seat after the host gave up
the initial setup can choose the first rules. The same admission check applies.
Other players can still join by the usual rules.

Only the initial rules reserve a `suite.host` slot. The number of concurrent admissions
is capped at the number of suites. Release the reservation after the decision. A lost
close expires at its deadline. There is no running charge. A host who reconnects,
hands over a running game or changes its rules needs no new reservation. Expiry cannot
interrupt play or settlement. The next game requires a fresh decision.

Before activation, rehearse migrations through 0061 and verify the Worker, Room and
page together on staging. An older page can miss a refusal notice. To roll back,
disable new pilot admissions and let pending reservations drain. Leave running
games and balances alone.

### Bedroom media isolation

The [study relay](bedroom-laptop.md#session-boundaries) separates simultaneous
sessions and checks each active design independently. Only offline fixtures
grant multiple desks. The existing HQ 2 switch remains independent of membership.

### Screen hosting

The [screen pilot](bedroom-laptop.md#ooga-screen-pilot) is off by default. Only
offline fixtures supply `OOGA_PLUS_SCREEN=1` and a server-side `SCREEN_HOSTING`
with version 1, `limits` for `screen.host` and, where applicable, an independent
trusted `team` check. Require metered Go Live and its voice prerequisite on the
same database (`OOGA_PLUS_LIVE`, `OOGA_PLUS_CHAT` and both hosting senders).
Drain earlier broadcasts before enabling the pilot. A roster-only broadcast
holds no reservation to exclude a competing screen share.
Limit slots to two and viewers to four or fewer. Bedroom
access, privacy, editing and interiors must all be available. The public room
feed identifies compatible studies equally for every tier.

**Room controls → Share screen** checks the owner's admission and publication
and returns a private allowance. **Choose screen** opens the picker. Only a
confirmed capture can reserve a window. Go Live and screen sharing compete
for the same account's broadcast right. Each renewal rechecks eligibility.
The server charges successful outbound copies, counts simultaneous delivery
once for time and stops at the byte or time bound. Guests spend nothing.

Before enabling this path, approve budgets, the Team source and retention,
rehearse the hosting migration on staging and check both broadcast services
together. Drain shares before changing switches or rolling back. Ship the page,
Worker and worklet together. No live settings or payment flow change here.

## Plan and payment boundary

Start with $9 USD per month. The later $90 annual option saves two monthly payments.
Use immutable offer versions. Store integer USD cents and a calendar term on the order.
Each price change needs a new version. A wallet payment prepays the quoted term.

| Offer | USD cents | Term | First eligible stage |
|---|---:|---|---|
| `monthly-v1` | 900 | 1 month | P26 after launch approval |
| `annual-v1` | 9000 | 12 months | P28 after two measured billing cycles and separate approval |

Both reset allowances monthly, anchored to the start of coverage. Preserve the UTC day
and time, clamping short months to their last day and returning to the anchor when possible.
Remind the owner privately seven days and one day before expiry. Early renewal extends
the paid term. Stopping reminders or choosing not to renew leaves paid time intact.

Proposed private contract for [BananaPayServer](https://github.com/OogaBoogaX/bananapayserver/blob/rock/docs/protocol.md)
review before P19. P01 makes no calls and authorizes no billing.

| Operation | Request | Result |
|---|---|---|
| Create or resume | Opaque order ID, offer version, USD cents and network | Same invoice reference on retry, payment request, integer sat quote and expiry |
| Check | Order and invoice references | Pending, expired, verified settled or unresolved, with settlement time for a verified payment |
| Reconcile | Bounded cursor for the dedicated store and network | Recoverable page of payment decisions and next cursor |

OBL owns the account mapping. Keep invoices, credentials and storage separate from the
public donation flow. Never credit the pile or publish membership payments. Verify the
store, network, order, product, amount and genuine settlement against the provider.
Webhooks and browser returns may trigger a check. Neither grants access. Bind each
verified invoice to one credit atomically and recover missed deliveries in settlement
order. Pending, mismatched, manually marked and disputed payments cannot create coverage.
Agree late-payment, refund and retention terms before live use.

## Private coverage

The [term store](../worker/src/ooga-plus.js) uses one private row per payment or
gift redemption. Only the issuer calls `bindTerm`, before a settlement or redemption.
Use a unique opaque origin and save the returned binding with the order. A retry with
the same account, origin, source and offer returns that binding. Binding grants no time.

Deliver verified events to `recordTermEvent` with that original binding and UTC event
time in milliseconds. Never rebind on delivery or reconstruct a binding from a login.
The grant and reversal times are each set once. Either can arrive first. Identical retries
succeed, conflicting facts fail. Account deletion removes the terms, and the binding ID
is never reused. Before payments go live, separately verify and deduplicate actual invoices
and agree retention and reconciliation rules, including deletion during checkout.

`readCoverage` uses one database snapshot. It counts grants effective at the requested time
in settlement order, excluding any already reversed. A renewal at or before expiry extends
the original calendar anchor. A gap starts a new one. The end is exclusive. After expiry
only the last paid-through time remains, with no continuous start. Treat a failed lookup
or overflow of the bounded history as unavailable. Never downgrade on that result.
This answers only whether a term covers the account. Eligibility and access checks are separate.

Migration 0059 is additive. Older Workers ignore the new table. Stage the migration
before production and leave the table in place on a Worker rollback. The private
account view needs this table. Missing data must never appear as expired coverage.

## My Ooga+

With `OOGA_PLUS_ACCOUNT=1` on the island Worker, signed-in players can open
**Menu → Ooga+** on the island or in Studio. The [panel](../src/js/ooga-plus.js)
shows prepaid coverage and the renewal deadline in UTC. The planned slots and
hosting options do not confer access. The panel does not set primary designs.
With `OOGA_PLUS_USAGE=1`, the private panel can also show current meter totals
and deadlines. An absent row promises no allowance. There is no checkout or automatic charge.

The island advertises availability on `/api/me`. Only a current session matching
the page’s account can read `GET /api/me/ooga-plus`. Version 1 returns the numeric
account ID, check time, active state, continuous start and exclusive end. The panel
clears private data on close, account change, offline or tab hide. When two windows
stay visible, a same-origin `BroadcastChannel` refresh signal clears the other
view on account discovery or sign-out. The panel rechecks on return to a hidden
tab and discards aged or expired results. An old Worker, a failed read or
an unknown response never supplies a membership decision.

[Ooga Chat](ooga-chat-app.md#the-bootstrap-contract-v1) can open the island view
in a new tab. The island authenticates its own session. Older peers ignore the new
fields and omit the link. Disable the switch to stop new reads without changing
any stored terms. Test the migration on staging before enabling the view.

## Checking a benefit on the server

The [private access policy](../worker/src/ooga-plus-access.js) takes a trusted version
and a list of enabled capabilities. Only version 1 recognizes the actions above. No
benefits are enabled by default. Sales and free-limit enforcement are separate decisions.

Authenticate each operation first. Use the numeric GitHub ID from the current island
session or the verified Ooga Chat bridge after its identity checks. Only the bridge may
set `bridge` for an account with no island player. That path preserves existing chat
rights. An X principal keeps its listener permissions. Never accept an ID, policy,
Team status or eligibility flags from a request body, repository or profile.

Build the context from the operation's own checks. Set `eligible` only after location,
admission and moderation pass. Supply the current owner ID for a library or screen,
the actual door key for a screen, and the capacity result for a host. Guest actions
stay on their own paths. Recheck and reserve before starting a session. A decision
does not reserve space or spend quota.

| Result | What the caller does |
|---|---|
| `existing` | Run the current rules. A missing plan or disabled action grants nothing extra. |
| `allow` | Continue this operation only. A library limit counts selectable custom designs. |
| `deny` | Refuse this operation, including any unknown action. |
| `retry` | Withhold the new benefit and offer retry. Preserve free access, selections and data. |

The private chat roster serves only Voice Only and Go Live. A stale roster does not
invalidate an independent grant when the explicit denial check succeeded. A failed
denial check always blocks a new chat start. Existing poker and study permissions
remain specific to those actions. The optional Team reader must answer for the
verified ID at the requested time, returning true or false for a fresh decision and
unknown or an error otherwise. Only tests supply it. Approve a source and its privacy
terms before connecting it. Keep all grant sources out of client responses.

## What visitors see

Earned badges and their dates remain public and progress stays private in both apps
([achievements](auth-and-presence.md#achievements)). A subscription cannot earn a badge.
In **My Ooga+**, preview the exact line, such as **Ooga+ member since March 2027**.
Check **Show Ooga+ membership on my profile** and choose **Save preference** to share
it with anyone, even signed-out visitors. Clear the checkbox and save to hide it.
The choice starts off and stays with the account across renewals, lapses and renames.

Rehearse additive migration 0060 after 0059 on staging. The island needs both
`OOGA_PLUS_ACCOUNT=1` and `OOGA_PLUS_PROFILE=1` to offer sharing. Disable the
profile switch to stop public dates without affecting the private view. Older
Workers can ignore the table. Keep it through rollback. The [private preference](privacy.md)
is independent of the editable profile and its revision.

Compute the continuous start from verified paid or redeemed gift intervals, including
the start and excluding the end. Adjacent or overlapping intervals keep the start.
Use the actual settlement time even if a notification arrived late. A gap starts a new
period. Recompute after reversals. Only disclose `memberSince` as a UTC year and month
while covered and opted in. Omit it on expiry, opt-out, unverified state or Team access
alone. Hide the date whenever the owner lacks the current character needed to
withdraw consent. Both profile reads advertise `profileDates: true` outside the profile when
enabled, including for players without a date. The shared dialog clears the line
before a fresh read each minute and on tab hide. A failed or late response cannot
keep an old date visible. Older readers ignore the extra fields. The editor,
repository and client clock cannot supply the date.

| Data | Readers | On expiry or deletion |
|---|---|---|
| Public month | Anyone viewing the profile while enabled | Clear stale copies and omit the field |
| Full dates, order history, remaining allowances | Owner through private account controls | End coverage at expiry. Remove account links on deletion under approved retention terms |
| Grant and reversal references, counters, Team source | Authorizing services only | Expire reservations, keep only approved reconciliation records and prevent replay after deletion |
| Saved designs and preferred choices | Owner, with only the current published selections shown to visitors | Preserve export and existing ownership, remove service copies on account deletion |

Update [privacy](privacy.md) alongside the first change that handles each kind of data.
No payment identifiers, Team roster, private activity or viewer history in public replies.

## Creation inventory

The [inventory](../worker/src/ooga-plus-inventory.js) reads one verified
owner at a time. It never syncs a repository, repairs a fit or changes a selection.
Only the private library can request the underlying validated sources. Use
disposable fixtures until a separate measurement is approved. Keep names,
identifiers and selections private and report totals only.

- **Studio.** Follow the account's owned handles and visible publications, including
  moderation decisions. A bundled or default body stays distinct from a repository
  body. Inspect the verified bake for an embedded pet, even when put away. Shared
  species and saved sizes do not add custom pets. A repository collection controls
  the pet before the account choice. A missing bake or a bundled custom look
  without a verified pet description leaves that fact unresolved.
- **My Room.** Follow the permanent owner's library. Keep Home and the protected
  original separate from both room files, preset alternatives and private copies.
  A retained library can still display a protected original without a selected slot. Preserve
  unavailable entries without exposing art or treating them as permission to use it.
- **Outfits.** Keep the current equipment separate from every named preset.
  Studio still lists saved outfits when moderation hides a published body.
  Matching choices do not establish which preset the player intended.

Keys are local to the numeric owner and source. They survive display renames and
room moves. The existing formats lack permanent IDs for private copies and
identical presets. Their order distinguishes them within a snapshot. Reconcile
again after deletions or source changes before assigning durable library IDs.
These totals describe existing sources. They cannot authorize a switch or downgrade.

## Private design library

The [Worker pilot](../worker/src/ooga-design-library.js) is disabled. Only
disposable fixtures provide `OOGA_PLUS_LIBRARY=1`, `CHARACTER_REPOS=1` and a
server-side `DESIGN_LIBRARY` with `version: 1`, a positive per-account `bytes`
budget and an optional trusted `team` check. An absent or unsupported configuration
returns 404. The Studio and My Room pilots use the owner's library. Visitors
never call this route. Choosing a private primary does not publish a design.

Use same-origin `/api/me/designs` with the island session and `x-obl-player`
matching that session. GET returns the version (initially `null`), source
receipts and private item summaries. Send the exact version on each POST.

| Action | Additional fields | Result |
|---|---|---|
| `import` | `source` from a current receipt, optional `replace` item ID of the same kind | Save a new private ID. Replacing a primary keeps the choice on the replacement. |
| `preview` | `id` | Read the validated choice privately. |
| `select` | `id` | Make this copy the only private primary of its kind. |
| `export` | `id` | Download an unblocked private copy as JSON, even after lapse or withdrawal. |
| `delete` | `id` | Remove the copy, its parts and its primary choice, leaving the repository and active design alone. |

The [catalog](../worker/src/ooga-design-sources.js) uses existing publications.
It accepts no uploads, arbitrary paths or client ownership claims. Keep Home,
protected originals, private room copies and shared companions outside imports.
The two art files use the publication validator. Presets keep the room settings
without a permanent door. An embedded pet uses the parent bake and its moderation
decision and counts its bytes separately. A previous bake needs the same linked
repository, a current source for that handle and fresh validation. Room copies
need matching sources. Match an outfit by repository, unique name and validated
look. Removing or reordering another outfit with the same look preserves the
saved choice and its slot. Removed sources cannot be selected.
Held revisions cannot be previewed, selected or exported.

The access policy checks per-kind slots for imports and primary choices. The
byte budget covers all saved payloads. One D1 batch compares the session, source,
moderation and library state and commits the version, metadata, primary and
private file parts together. Refresh after a conflict. A failed replacement
leaves the old copy intact. Nothing enforces these pilot limits on existing
repository sync, Studio saves or room choices.

Before any activation, review capacity, retention and the Team source,
rehearse migration 0062 on staging and verify account deletion, withdrawal
and old readers. For rollback disable the route and retain the additive tables.
No public reader or configuration change ships with this pilot.

## Saved room versions

This separate pilot is off. Use disposable fixtures with the [private design
library](#private-design-library), the [personal art pilot](personal-room-format.md)
and `OOGA_PLUS_ROOMS=1`. Keep real accounts on the existing room rules until
the transition is approved. No third filename or repository write is needed.

1. In **My Room**, preview either linked interior and confirm **Save version**.
   This imports the validated bytes privately. A matching file appears once.
2. Publish a different design at the same path. Open **My Room** again to
   compare the linked edition and the saved one, identified by its short digest.
   Preview leaves the public room and everyone in it alone.
3. Choose **Use layout** and confirm. The room authority rechecks the current
   owner, door, repository, moderation decisions, versions and room allowance.
   An eligible member or Team account can switch among three custom choices.
   A free fixture has one. An active choice takes priority, then an available
   primary, including a matching repository preset. A held or damaged saved
   edition cannot claim priority. Owners can always revert a pinned edition
   to its own linked file after expiry, even in a room without Home.
   Home and protected originals stay outside the allowance. An unavailable
   membership check cannot authorize a new custom selection.
4. A successful switch ends old seats and media and returns occupants to the
   hall. Failed checks leave the last valid layout in place. Refresh a stale tab.
   A private primary by itself never changes the public room.

The Worker rechecks the saved bytes and the portable publication envelope,
including the shortest entrance, the walking path, seats and the pet spot.
Furniture placements use the destination door. Only a linked file in the
current repository can supply an earlier edition. The active edition occupies
that file's physical slot, keeping the latest validated file behind it for
switching back. Later pushes update the linked choice. Removing the reference
withdraws the artwork. Removing a private version leaves its displayed copy
until the owner switches away. Visitors receive only the active publication
through the existing visibility and moderation checks.

Exercise both clients and a move before enabling this separately. For rollback
switch saved editions back to Home or a linked file before disabling the pilot.
Refresh open editors. Older clients can still read the selected artwork, but
need the matching release to manage saved versions. Leave migration 0062 in place.

## Saved Ooga bodies

This pilot stays off. Apply migration 0063 after 0062 before enabling
`OOGA_PLUS_BODIES=1` with the private library in a disposable environment.
In [Studio](character-repos.md#saved-oogas), **My Oogas** lists the signed-in
owner's primary handle only. A saved body is a revision of that Ooga.
It creates no account, cast member, NPC, profile or progression record.

* Use `import` with the primary source receipt and an optional private `label`
  of 1–32 characters. Start with a letter or number. Spaces, letters, marks,
  numbers, dots, apostrophes, underscores and hyphens are supported.
* Read `bodies` on the private GET. Send its `receipt`, the library `version`
  and `id` (null for the linked file) with `tryBody` for a detached preview
  or `wearBody` to publish. Recheck the signed-in owner, current repository,
  allowed revisions, equipment, original pet, matching identity, build and
  allowance at each switch. Studio fits the candidate's own hooks, actual
  wardrobe and hat before offering **Wear this Ooga**. A stale tab must refresh.
  Only a successful switch spends a publication, including a return to the
  linked file. Respect publishing pauses and daily limits at commit. All
  uncached cast lists use the existing read limiter. On reconnect, observe
  pet changes only on a new repository publication, never on a saved switch.
  The linked file remembers a Studio switch even after a change to movements
  or withdrawal of a collection. A live upload of a changed pet still restores Original even on
  first publication. A fitting with a weapon builds its own wardrobe and
  bare head without reading or changing the installed Ooga's cached copies.
  While a publication replaces a dressed model, remove the hat using the
  head still on screen. The incoming file's hook names are data only.
* The linked body counts once. Free has one choice and Ooga+ or Team has
  three, including the active body. After expiry a player can revert to
  the repository. Private extras stay stored. A newer publication of the
  body, movements or pet book supersedes the saved selection, with the
  exception for an existing pet collection below.

The public appearance reader serves only the equipped edition or the existing
moderation fallback. Studio must read that decision before displaying a
private selection. Use the same decision for an encountered handle, the
cast list, files, reports and land travel. The repository source remains
separate. A selected bake and its predecessor must each fit the existing
1,900,000-byte compressed snapshot budget. Keep the current publication
when checking a model fails. Verify the profile, gear, companion, visitor
refresh, reports, withdrawal and reconnect on staging before activation.
Refresh older tabs before activation. Confirm all owners can return to
their linked version before any publishing pause or rollback. Allow time
for daily limits to reset and verify that `ooga_body_worn` is empty
before disabling the pilot.
Leave the additive schema and compatible publication history in place.

## Saved custom pets

Keep this pilot off. In a disposable environment only, start with the
[body pilot](#saved-ooga-bodies) and migration 0064. Return any older
worn editions to the linked file first. Then enable `OOGA_PLUS_PETS=1`.
Refresh old tabs. Before disabling either switcher, return all selections
to the repository and verify that `ooga_body_worn` is empty.

* [My pets](character-repos.md#saved-pets) uses the existing private
  `primary/original` source, optional name and independent pet allowance.
  Free can select one custom pet, Ooga+ and Team three, counting the
  linked pet once. Shared species and No pet do not use a slot.
* Use `tryPet` and `wearPet` with the `pets` menu receipt, library version
  and pet ID. Null selects the linked Original. This changes only Original.
  Changing bodies keeps the selected pet. The pilot needs a verified
  original in both files. A model without a pet can still wear another
  petless body. The existing selector controls species, size and visibility.
  With an existing collection, changing only species or sizes keeps the
  fitted pair. Removing the collection, changing the linked model or
  movements, or updating a restricted character clears the selection.
  Restore both before changing the repository body in Studio.
* Only the parented companion nodes and their meshes cross between bakes.
  Recheck both sources, account, limits, rig, combined geometry and moderation
  before publishing one model. An incompatible, held or stale choice leaves
  the current appearance alone. The same daily budget and publishing pauses
  apply to both switches. No changes to files, travel or the active room's
  resting spot. If a component disappears or a combination is held, use the
  explicit return option in `bodies` with null ID and `reset: true` for both
  preview and wear. It reads the unmodified linked file.

## Saved outfits

The disabled Studio pilot needs the library, body and pet pilots and
`OOGA_PLUS_OUTFITS=1`. Only a matching Worker advertises `savedOutfits`
on the owner's repository status. Older pages keep their repository picker.
This is a private library limit. The [public wardrobe](character-repos.md#personal-wardrobe)
still accepts twelve names. No legacy writes or syncs are gated here.

* **Saved designs** lists private copies and validated repository choices
  across the four categories. **Make primary** records a preference only.
  The eligible active body, pet and room take precedence during transition.
  Equipped gear alone cannot identify a named outfit. Free gets the eligible
  primary outfit or a stable available fallback. Ooga+ and Team can choose
  five. An unknown allowance suspends outfit previews and leaves exports open.
* On the library read, `presets` contains the linked head and selectable
  limit. Items include a private label and outfits have a `selectable` flag.
  Sources mark exact saved copies. Post `tryOutfit` with the library version,
  item ID, head and account equipment revision before preview and again before
  saving an unchanged preset. Reject stale choices and check pinned catalog
  versions. An edit or a successful repository write ends that preview's
  revision check so the owner's next save uses the updated look. The existing
  fit and save paths still apply. Preserve the independently selected pet.
* Incoming files still pass the whole wardrobe reader. If equipment from a
  cached set is withdrawn, omit that choice from new imports and previews.
  Export the last accepted wardrobe or an unblocked private copy. Disabling
  the pilot restores the previous picker without removing private copies.

## Design slot preview

Disabled by default. The rehearsal uses `OOGA_PLUS_TRANSITIONS=report`
and the [private library](#private-design-library). It works with the
selection pilots off. The only new write is an optional acknowledgement.
No enforcement date, deletion job, automatic publication or billing action
is part of this switch.

* Studio follows `transitionReport` on the owner's repository response.
  The panel requests `/api/me/designs` with `x-obl-transition: 1` alongside
  the usual signed-in owner checks. An older page omits the header. A page
  with an older Worker keeps the existing picker. In either case the
  original wardrobe and room formats still work.
* A GET is an idempotent dry run. It projects the latest accepted state
  after repository pushes, sync, Studio saves, direct requests, imports
  and selections. Repository file counts never grant extra slots. Existing
  limits on import and selection are checked separately at the action.
  Keep the eligible active version first, including a worn Original.
  My Room uses its own order before the linked-file recovery exception.
  Home and protected originals stay outside the count. Named outfits use
  the saved primary, other eligible private choices and then the remaining
  repository names in file order. A match counts once. A slot is still
  subject to the usual moderation, fit and publication checks.
* On POST use the library version and `acknowledge` with the displayed
  `transition.receipt`. A stale report needs a refresh. Retry the same
  receipt if the response was lost. Republishing identical room choices
  keeps the acknowledgement. While a conflicting furniture update awaits
  repair, the preview uses the accepted layout. A held layout is unavailable.
  Its place in My Room's order cannot unlock a later design outside the
  allowance. The [one private record](privacy.md)
  is independent of the library version. `exportSource` takes a current
  source key in `source`. It returns validated JSON. A current original
  can remain available for export when a matching historical copy is
  held. The hold still applies to that private copy. Use `export` for an
  unblocked private version, including after lapse. Eligible stored choices
  return automatically on renewal without changing the active selection.
  A null report calls for a retry. An outage never starts a retention clock.

Rehearse additive migration 0065 after 0064 on separately approved staging.
Use disposable owners with multiple choices and a second tab. Check legacy
and matching clients, interrupted acknowledgement, renewal, account deletion
and peak Worker and D1 costs with both art files and a full private library.
Turn off the report flag to roll back and keep the table. A future change
to live limits requires a separate release decision, adequate notice and
verified exports and restoration first.

## Transition and checks

Keep [Home and both room files](personal-room-format.md) and the
[existing wardrobe](character-repos.md#personal-wardrobe) working while limits are off.
Inventory in read-only mode first. Give affected owners notice, a primary choice per
category and export before enforcing any limit. Without a choice keep the current eligible
selection, then the last valid primary. Extra designs become inactive. Never edit the
owner's repository to make it fit. Preserve private originals, allow eligible restores
on renewal and require published retention terms and notice before any cloud cleanup.

The offline cases pair fixed account facts with expected future outcomes. The tests
exercise today's profile, badge and hosting boundaries with no plan enabled. The
[coverage checks](../worker/test/ooga-plus-coverage.test.mjs) use the same accounts.
The [access checks](../worker/test/ooga-plus-access.test.mjs) cover the same accounts
with benefits enabled in isolation. The [chat route checks](../worker/test/ooga-chat-hosts.test.mjs)
exercise both signed-in starts while benefits are off.
Use an injected clock for exact expiry, early renewal, delayed settlement and a gap.
Later check both profile viewers, both chat entry points, Studio saves and My Room
selection with an admitted visitor. Exercise each new reader with an older peer before
enabling writes. Roll back by closing new starts and writes independently of reads and
reconciliation. P01 itself has no switches to operate.
