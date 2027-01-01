# Privacy

<!-- Moved out of AGENTS.md word for word so agents load it only when they need it. Each file's own header comment is the first source; this is the map. -->

The island Worker periodically reads all active OogaBoogaX members from GitHub, including private members
and people who have never played. Its private D1 database holds only the latest complete list of numeric
GitHub IDs and the time of that check, replacing it at the next successful sync. After an hour without a
successful sync the saved list stops granting access. The apps never receive the list. The Worker uses it
only for chat hosting decisions, including renewals in the disabled voice and gameplay pilots. D1 separately keeps manual
decisions and the historical public team seed indefinitely for audit (ID, decision, reference and time).
To limit database reads, the directory keeps at most 60 recent lookup attempts (numeric account ID and time), including refusals. It drops entries aged a minute or more at the next attempted lookup.
On upgrade, the island discards retired travel reservations. Each old chat discards its saved appearances and travel state and asks its obsolete isolated Room to clear its own storage. A failed cleanup retains the chat code for retry.

A hosted room sends accepted poop throws (sender and target roster IDs and time) to the people currently
in the room. It keeps no throw history. The room stores the host's settings and short-lived deadlines by
account for sender cooldowns, partial meters, voice mutes and recovery. Expired deadlines are removed on
the room alarm. Ending the room clears them and the settings. Joining restores timers without replaying throws.

In a hosted Ooga Chat, Room chat sends the message, time, message id, room id and sender's roster id to people
connected to that room. The page shows the sender from the roster and holds up to 100 messages and a draft in
memory until the visitor leaves. The room keeps the last 100 accepted texts with sender and retry ids in memory
to recognize retries, clearing them when the room ends. It never saves a transcript or replays messages to
new arrivals. The Commons has a separate audience and draft.

A signed-in player's Character Profile, whatever of it they chose to publish (display name, bio, sayings, Nostr npub, links and Bitcoin tip details: an LNURL or Lightning Address, an on-chain address, a Silent Payments address), is kept in D1 (`player_profiles`, by account id, with its Ooga's handle and a revision) and shown to anyone who opens that Ooga's profile, signed in or not, with the account's island display name (which elsewhere only signed-in players see). It is read through the account that owns the Ooga now, never by a handle it once held, so a GitHub login given up and taken by someone else shows nothing of the old owner's; it is removed with the account. When you select another Ooga on the island, the card checks their public profile for a tip address, even when the owner is offline. Zap sats shows their published Lightning, on-chain or Silent Payments address as a QR code generated in your browser. You can copy the address or scan it with your own wallet. The island sends no profile details to a payment service and makes no payment.

Only offline tests write synthetic [Ooga+ terms](ooga-plus.md#private-coverage).
The private D1 table links a numeric account ID to an opaque reference,
the source (payment or gift), offer version, calendar term and grant and reversal times.
The history stays until the account is deleted, including expired and reversed terms.
Deleting the account removes the rows. Only the database sequence survives to prevent ID reuse.
No payment details or public profile fields are stored here. Live retention terms need approval
before accepting real payments or gifts.

The [creation inventory](ooga-plus.md#creation-inventory) compares one owner's
visible designs, private layouts and equipment in memory. Any measurement of
real accounts needs separate approval and reports aggregate counts only.

The [private design library](ooga-plus.md#private-design-library) is off.
Only offline fixtures enable it. The owner can request a copy of a validated
repository design. D1 keeps its type, label, numeric owner and repository,
source key, private ID, applicable moderation revision, digest, byte length,
primary choice and the file in private parts. An embedded pet includes the
parent model. Only that signed-in account can read its copies. The responses
are uncached. No visitor feed or profile includes private library metadata.

In the disabled [Studio pilot](ooga-plus.md#saved-ooga-bodies), saved names
and previews stay private. **Wear this Ooga** publishes the chosen model
under the existing handle. D1 keeps one compressed public copy, its digest,
body format, handle and owner until the owner reverts, a new publication
replaces it, the link changes or the account or handle is removed. Deleting
a private copy leaves the public appearance and the usual seven-day
moderation history intact. A private flag on the linked file distinguishes
a return from a new pet upload, even after a movement or pet collection
is withdrawn. It clears when the file, handle or owner changes or the
publication is removed. Only the owner receives this distinction. Studio
also receives a hold indicator for the selected edition so an open menu
can refresh without receiving moderation history.

The [saved pet pilot](ooga-plus.md#saved-custom-pets) keeps two source
digests with the equipped model until that row is removed. One identifies
the body and one the original companion. The public file contains only
the combined appearance. Names of private copies, their IDs and inactive
alternatives stay private. Choosing Original never writes to GitHub or
changes the account's shared pet, hiding or travel preferences. Studio
tells the owner when editing a linked pet collection can keep the pair.
No new profile or activity log is created.

The optional [Saved designs panel](ooga-plus.md#saved-outfits) shows the
signed-in owner which copies and originals match, the outfit allowance,
and which choices are primary, available or inactive. A preview checks
the library version, account equipment revision and repository commit.
Picking a primary shares nothing with visitors. The usual public appearance
rules apply when the owner saves a look. Exports download to the owner's device.

The disabled [slot preview](ooga-plus.md#design-slot-preview) computes
the choices that would fit the owner's allowance on demand. Reading the
preview stores nothing. **Mark preview read** keeps one private D1 row
with the numeric owner, a fingerprint of the choices and limits, whether
the allowance was expanded, and the acknowledgement time. A new acknowledgement
replaces the old one. Deleting the account removes it. Visitors and public
profiles receive none of these details. The record has no effect on access,
payment, retention or publication.

In the disabled [saved room pilot](ooga-plus.md#saved-room-versions), confirming
**Use layout** publishes only the chosen decor at the owner's door. Its slot
keeps a copy of the selected art, its private reference and the latest linked
file while that version is active. Switching away releases the extra copy
subject to the usual moderation rollback. Deleting a private version does
not withdraw the displayed room. Visitors cannot read the private list,
identifiers, remaining allowance or inactive artwork.

Repository withdrawal or transfer disables selection and leaves the original
owner's unblocked copies available for export and deletion. The new repository
owner gets none of them. Removing or replacing a copy removes its parts.
The version survives an empty library to detect stale tabs. Account deletion
removes everything. There is no automatic purge on lapse. Review retention,
export and notice terms before any live use.

The optional [My Ooga+ panel](ooga-plus.md#my-ooga) reads the current island
account’s ID, check time, coverage status and dates in a private, uncached response.
When enabled, the response includes the sharing preference and private hosting summary.
It saves nothing in browser storage. Where supported, same-origin tabs send only
a refresh signal on account discovery, a visibility change or sign-out so another
window can clear old details. The Chat link carries no account or session information.

Sharing is off by default. If enabled by the owner, anyone who opens their public
profile on the island or in Ooga Chat, even signed out, can see the UTC month and
year of the current paid or redeemed gift period. No renewal deadline, billing
history or Team role is public. Rosters receive no membership fields. An open
profile clears or rechecks the line within a minute. Hiding it or losing coverage
removes it from new reads. Losing the character required to manage the choice
also hides the date until eligibility returns. A lapse keeps the choice for the next covered period.
D1 stores the account ID, choice and revision in `ooga_plus_visibility` until
account deletion. Keeping the revision after opt-out prevents an older window
from making it public again.

In the disabled [private poker pilot](ooga-plus.md#private-poker-suites), the aquarium
keeps a hosting hint in memory for the current suite visit. The table keeps the hint, including whether a check needs a retry,
with that player's socket until it closes. Only the visitor receives their own hint
and any declined start. No grant source or membership dates go to the table's guests.
The initial setup uses the same admission record described below, with no media usage.

The [hosting meter](ooga-plus.md#reserving-hosting) currently uses only synthetic
accounts. D1 keeps the current period, time and outbound byte totals and limits,
the latest reservation's opaque session, lease and retry references, deadlines, aggregate
audience size and delivery counters. The next window replaces the previous one.
Each account has at most one row per action. Deleting the account removes its rows.
Expired rows grant no capacity and expired periods disappear from the private view.
Only the owner can read remaining allowances and deadlines. No recipient identities,
listening history, room content or media are stored by the meter. Agree a retention
period for inactive accounts before live metering.

The disabled [Voice Only](ooga-chat-hosts.md#voice-only-pilot) and
[Go Live](ooga-chat-hosts.md#go-live-pilot) pilots return private quotes to the
authenticated host. The page acknowledges the reset times alongside the chat
settings. The directory keeps the original starter. The chat keeps the voice
payer and current window until it ends and the gameplay payer and window until
the stream ends. The same starter funds both. A change of host leaves the voice
payer in place and ends video.
To check a broadcast, the island Worker asks the player's Room by account ID
whether the host can start or continue gameplay. Without numbered homes it can
also ask the Aquarium and enabled venues. The reply omits the location,
room contents and cards. Metered streams use the same [camera rules](ooga-chat-hosts.md#go-live-pilot)
as other streams. Until the next voice check the chat keeps two yes or no flags
for delivery and playback, even if the viewer leaves. Neither identifies a viewer.
They can keep muted voice active. Only simulated senders
receive the opaque budget references and limits. Public listings, previews,
rosters and socket messages omit the quote, payer and reservation. If the directory
is unavailable when a chat ends, its listing can remain until the retry succeeds.
The chat keeps only its id for this retry and deletes it on acknowledgement.

A signed-in player's achievements are kept in D1 by account id: each one earned and when (`player_achievements`), and how far they are toward one, such as which lesson pages of the EntropyLab hall they have opened, whether they have started a sweep of it, and when each was last added to (`achievement_steps`). What they earned and the date show to anyone who opens their Ooga's profile, signed in or not; their progress is answered to them alone. Nothing is kept for a signed-out visitor, nothing is kept in the browser, and both go with the account.

A player who connects X to their profile signs in with X: the X account's id and username and when it was linked are kept in D1 (`player_x_links`, by account id), and the username is shown on the profile. The X token is used for that one read, revoked and never stored; the sign-in asks X for `tweet.read` and `users.read`, the two its account lookup needs, and only that lookup is made: no posts are read, and no email, posting or follow access is asked for. Disconnecting X removes the row at once, as does deleting the account, and the last player to sign in with an X account is the one who has it.

The hosted DSB rescue keeps its world checkpoint indefinitely, including stray routes and generations, simulation time, and outstanding piles. It contains no account ownership. Its private `account:<id>` record keeps the adopted dog (id, name and breed), scoop count, migration status, last drop time, and the last command, sequence and result for reconnects. It has no inactivity expiry. Account deletion closes rescue admission, evicts the socket and erases the record. Same-zone peers receive the dog, its current pose and its jetpack fuel percentage or unequipped state under a session identifier. The private body label includes a hash of the host epoch, session generation and lowercase login. Peers can match it to a player on the room roster to display the same fuel level. The label, poses and fuel readings live only in memory.

Large receivers are off by default on staging and production. When enabled, the socket
attachment holds an opaque key. Its Room checkpoints the provider session, track
identifiers, numeric speaker IDs and per-speaker reopen counts in private storage
to recover after sleep. Receiver retirement removes the record. Wake cleanup of
abandoned records requires `VOICE_WIDE` set to `1` or `drain`. The records
contain no recording, SDP or device preferences.
An enlarged staging venue writes outstanding provider cleanup jobs under separate opaque keys.
Each contains only the existing cleanup data and disappears when the job leaves the retry queue.

With staging receiver checks enabled the page echoes a one-use offer identifier with its answer.
The Room holds this identifier, current socket, opaque session references, movement grants where
required and the offered tracks in memory until the answer, withdrawal or a 15-second timeout.
The Room does not retain SDP in the offer record or write the identifier to storage.

The separate staging listener experiment can release subscriptions for voices explicitly muted
or set to volume zero. Only ordinary track requests and closes leave the page. Their timing and
membership can reveal changes in demand. The browser sends no mute list, volume value or reason.

No analytics, no personal data in the page, and no external requests beyond the read-mostly sources listed in `docs/external-sources.md` (a new host, or something new sent to one, needs a maintainer's yes and its line there). Exception: signed-in players may explicitly opt in to narrowly scoped dropout diagnostics (the choice is remembered per account in this browser, default off) under Online Oogas → Advanced settings. Only notable room drops/rapid peer returns trigger a same-origin report to private D1, linked to the reporter's numeric account ID; no peer IDs, positions, voice/chat content, names, credentials, URLs or arbitrary error text are uploaded. Reports have strict schema/size/rate/global caps and seven-day retention with daily cleanup, and are removed on account deletion. Opt-out clears unsent data and aborts pending requests. See `docs/auth-and-presence.md` and `worker/src/connection-reports.js`; do not broaden this into general analytics or generic error collection. The World Map at `/map` shows how many signed-in players stand in each place to anyone, and their display names and logins only to a signed-in viewer, as the live players tab already does; Durable Object names and socket counts only to an `INSPECTOR_IDS` account. Nothing is kept: `/api/world` and WorldWatch read the room's memory, and its shared edge copy lasts at most five seconds. Second exception: while the `INSPECTOR_IDS` secret names an account, the Durable Object inspector (`/inspect`, visible only to those accounts) keeps, in its own Durable Object for 24 hours and at most 500 lines, signed-in players' numeric ids and logins, their zones, the close codes and reasons of their sockets (including the reason their page gives on closing and after rejoining) and voice failures' SFU status codes; never positions, chat, voice content, addresses, tokens or session descriptions. Unset, nothing is reported or kept (`docs/auth-and-presence.md`, "The Durable Object inspector"). Visitor handle and message stay in localStorage. A visitor who signs in on the Cloudflare site has their GitHub id, login, avatar URL, chosen display name and session records (token hash, times, a truncated user agent) kept in D1, and can delete them with `DELETE /api/me`; the GitHub token is never stored. An Ooga Chat contributor who saves a Commons name without ever signing in on the island gets a player record holding their GitHub id, login and that name, which deleting their Ooga Chat account removes; once they sign in on the island it is their island account, deleted with `DELETE /api/me`. A hosted chat (docs/ooga-chat-hosts.md) keeps, in its own Durable Object while it lives, its title, its host's login and display name, and the account ids its roles name (co-hosts, requests, invites, the stage, and removed people with the login and display name they were removed under); the directory lists each live chat's title, zone, host's name and counts, and remembers which chat an account last spoke in; the island room keeps the GitHub ids of accounts on a chat's stage (`chatVoices`) until they leave it. All of it goes when the chat ends (but for its speakers' last word to the island room, a GitHub id and the chat's id, kept only until the room takes it), and an account's sign-out everywhere or deletion closes its chat sockets. The island room also keeps each live chat's title, two counts (how many speak and listen) and, for those there through Ooga Chat's app, their account ids (`gh:<n>`, `x:<n>`), GitHub or X logins and display names (at most 200 a chat; the maintainer's ask, 2026-11-25, so Online Oogas can name them), in its storage until the chat ends or the directory no longer lists it. Pages get the counts and one total, and the names, by id, login and display name with whether each speaks, as one list of everyone in chats through the app and not on the island (`chat-people`, the welcome's `chatPeople`), sent to every signed-in player's page and every Ooga Chat member of The Commons and kept by them only for the socket's life; nothing about which chat each is in; an ended chat keeps only its id, until the room has heard it ended. The pilot no longer creates separate chat worlds or seats for travelers. Apart from the opt-in App and Chat paths described here, nothing is kept for visitors who do not sign in, except an anonymous per-game, per-day tally of Arcade cabinets opened to a run (no identity; the address only counts against `HIGHSCORE_LIMITER`), and a question typed to Tess that the page can't answer (her pop-up is off for now, so the page sends none): the Worker sends it to Anthropic for Claude to answer and keeps it in D1, folded and with her answer, without anything that says who asked, for 90 days after it was last asked (the address only counts against `TESS_LIMITER`); her question box says so. The roster lists public contributor handles only. Every deliberate likeness lives in that person's own file in `src/characters/` or in their own public `<login>/ooga` (or legacy `<login>/ooga-characters`) repository, opt-in and removable; all other looks are hashed from the handle. For a repository the island reads (`docs/character-repos.md`), D1 keeps the account's numeric id with the repository's id and name, the commit last read, when it was read, checked and last saved to or checked by its owner, the last refusal's text (shown only to its owner), and each published character's baked file (`character_repos`, `character_published`); a published file is public by digest while permitted. Edge copies last a day and require a fresh permission check before use. Browsers revalidate new downloads. Taking a character out of `ooga.json`, deleting the repository, making it private or transferring it withdraws it at the next read, and `DELETE /api/me` deletes both tables' rows with the account (foreign-key cascade) and its files from the private bucket that holds them (`CHARACTERS`), with how many revisions it published that day. Team Ooga Booga sees the full report overview, including account and legacy reports. Synced OBL admins and maintainers can review [verified appearance report summaries, holds and account bans](#appearance-moderation). A moderator's removal keeps the account's numeric id, the reason, the moderator's id and the time (`character_blocks`), and outlives the account's deletion so that joining again does not undo it (`docs/open-joining.md`); the Worker requests local edge eviction. Previously downloaded browser copies can outlive the decision. Merge Rock's feed asks GitHub only about public repositories and keeps nothing about anyone. A signed-in player who sits at the Ember Den's tables has their free poker chips kept in D1 by account id (`poker_chips`), deleted with the account. Voice links keep only numeric account ids, in the room's storage, until taken back or the account is deleted. Only the sender and recipient see a pending request. The game sends the sender's account id to the recipient so they can accept. A request alone grants no audio access. ShipWars' leaderboard keeps, in D1 (`shipwars_captains`), the numeric account id of each player, captain or crew, who has won a ranked match they were in at least half of, with how many wins for which faction and when the last was, shown to anyone by display name and login with the count; deleting the account removes it, and the factions' win and loss totals name nobody. The Keep's object holds a match's players (ids and display names) in memory only while it runs, and by id what it owes each until their page has it or the next match ends; while a player is in Valhodl it may hold the levels and purchases of their saved progress, read as they join a match. A hunt the server hosts keeps its players' numeric account ids in its object's storage only while it runs, deleted when it ends or by an alarm 10 minutes after its last save (`docs/game-host.md`). Each Ember Den table the server hosts keeps, per account that has sat there, a chip record (`account:<numeric id>`: a free chip count and when it was last written or joined; no login, name or card), deleted with `DELETE /api/me` at every table or by the table's alarm 30 days after its stamp; and, while a person is seated, a game record holding its hand (cards included) and each seated signed-in player's numeric id and display name, deleted once nobody is seated or 10 minutes after its last save. At a High Rollers table that record also holds its NPCs' counts of how each seated player plays (`poker-mind.js`: how often they enter pots, raise, reraise, fold to bets, bet rather than call, and were caught bluffing), under their numeric id; a person's counts leave the record once they leave the seat, and `DELETE /api/me` erases them at once. A table's watchers and its public, edge-cached lobby summary (`/api/games/poker` or `/api/games/blackjack`) get seat labels ("Player 3") for people, never a display name or account id; signed-in pages see display names and logins, which a poker table’s record never keeps. The private blackjack seat directory and player sockets include logins and an opaque token unique to each sitting for adjacent-seat requests. A blackjack rail watcher gets public labels even when signed in. No page gets another person’s account id (`docs/game-host.md`). A review on, or a merge by someone else of, a signed-in island player's own pull request in the OogaBoogaX organisation is kept for them in D1 (`review_notices`: the public review's id, repository, number, title, reviewer's login and numeric id, state, verdict and URL, linked to their numeric account id; for a merge, who merged it, their login and numeric id, the branch it went into and the pull request's URL, all public on GitHub) for seven days, at most 30, removable by them one at a time or all at once and deleted with their account; nothing is kept for an author who has never signed in on the island, and GitHub's webhook is checked by its signature alone (`docs/review-notices.md`). The same private bell also keeps an accepted character repository revision receipt in D1 (`character_update_notices`: the account's numeric id, Ooga handle, accepted commit SHA, baked digest, public commit URL, time and seen flag). Only the owner can read or dismiss it, and account deletion removes it. These receipts share the seven-day and 30-per-account limits with reviews and merges. Shared game records contain only the GitHub usernames of signed-in players and their scores, plus private numeric ownership for renames and account deletion; unattributed machine records contain no player identity. The island Worker serves the public GitHub picture of an account by its numeric id (`/api/avatar/<id>`, for the Ooga Chat panel's speakers and listeners), fetched from GitHub by the Worker, cached a day, keeping nothing else; the page never asks GitHub for a picture. The Ember Den's chip leaderboard (`/api/poker-chips`, public and edge-cached) shows every signed-in player who has ever played, with their names, GitHub usernames and chip balances (chips less the free chips not yet paid back), and a player's row goes with their account. No other personal details about real people anywhere else. The Ember Den rose window may represent a birthday through its artwork only. Its daily lighting effect has a fixed, public gameplay schedule: the tree reaches peak brightness at 16:30 UTC for every visitor. Keep personal names, dates, locations and biographical explanations of the artwork or schedule out of source, tests and documentation. Test scripts must not embed absolute paths, user names or machine names.

For the mainland room expansion, D1 keeps a one-time update notice for each affected
custom-room owner. The notice stores the player ID, release notice ID, delivery time
and seen flag. It follows the [bell's deletion and one-week retention rules](review-notices.md).

Bedroom lighting stores current electrical switch
positions and an update version per numeric owner ID and saved design
slot. These follow the owner through moves and remain while
a design is retained, even after losing a room. Account deletion removes them.
Nearby subscribers receive positions, circuit version, changed switch and
their own controls. Slot names, library versions and the operator's identity
stay off the lighting socket messages. A subscription lives in island memory
and expires on disconnect or replacement. There is no switch history.
The offline architecture preview keeps changes in memory for one visit.

For a [main room](character-repos.md#main-room), OBL records the permanent
room key, numeric player and repository IDs and the last accepted decoration.
Reserving shows the login and deadline above the original sign for up to one
hour, ending early if a claim succeeds or the holder gives up the reservation.
The public list contains eligible room keys, the public login and either
the deadline and whether a backup exists, or the
accepted decor and greeting. The island uses this list to show another player's
room number on their profile and highlight its door on the map. This shows
ownership only. It reveals neither current location nor guest access.
OBL stores the first validated backup's player
and repository IDs and layout privately. The backup becomes the owner or
the door reopens immediately on release, or on the first room read or claim
after expiry. Settling a hold deletes its temporary records. Removing the
flag clears decor or a backup.
A lost repository clears its ID and decor. The player keeps the claim,
which follows their next verified link. Revoking the assignment or deleting
the account removes the claim and its data.
For personal bedrooms, D1 stores lock, Do Not Disturb, guest
suspension, visits while away and window preferences against the owner's
numeric account. A random revision marks the most recent lock or Do Not
Disturb activation. It stays on the server with the preferences, with no
time or history. They follow a move. Giving up an ordinary claim, replacement
or account deletion clears them. The island holds automatic openings,
a door held open, departure grace and current channel membership in memory.
It sends each player their own passage decisions and the physical openings.
Only the owner receives the preferences. Secured room text goes directly
to the current occupants. The Commons keeps a separate Room draft and
up to 40 messages in page memory until membership changes or ends.
The Worker records no bedroom text or visitor
history. The connection and its hibernation attachment keep the room key
for a pending return to the hall until the player reports an outside pose
or gives up the body. They also keep voice-link pauses. The signed-in page
keeps its own manual and automatic choices in memory until sign-out, an account
change or a page reload. When reconnecting or moving between Rooms, it requests
those restrictions during the WebSocket upgrade, before media resumes. The
choices are absent from URLs, local storage and D1. Only mutual partners receive the paused status.
Neither the reason nor a bedroom location is included. Ordinary movement
is still sent to draw other players.

Interactive furniture keeps the latest open, drawn and
lit settings and a change number in D1 by numeric owner and saved layout.
They follow that owner across room moves and remain until account deletion.
No history or identity of the person operating a furnishing is stored there.
The room holds a player's current seat, book or bed on their socket, including
its attachment across hibernation. Nearby players receive occupied positions
and the corresponding island player IDs. Only the requesting player gets their
own permission result. A study beanbag stays occupied while the connected
player switches tabs. Leaving releases the position. During a network dropout
only a confirmed study beanbag can follow the returning player. Its position
and player ID remain visible to nearby players during the 10-second socket
hold and briefly during revalidation, at most 12 seconds from the drop.
The room releases it on expiry, a new session or a failed seat or access
check. An ordinary room poll releases an unconfirmed seat.
Offline interaction changes last only for the local visit.

Only when all claimable bedrooms are claimed does the room service compare
existing sign-in and session activity with Oogatron's team activity. An
available inactive room shows whole days away after 30 days. Neither the
exact times nor the activity source appear on the public list. A hold on
that door keeps the previous owner's ID until the hold is settled.

**Bedroom guests.** The island Worker matches permanent room assignments (including the former built-in bedrooms) by numeric GitHub ID. An owner can search signed-in island accounts
by login or display name even when they are offline. The owner alone receives the
private roster with those names and account IDs. D1 keeps each pair of IDs until
removal or deletion of either account. Grants follow the owner across moves and
are deleted when the owner loses the assignment. Each new grant adds a private
bell receipt for the guest with the account IDs, creation time and seen status.
It shares the bell's retention and dismissal rules. Removal silently deletes
that receipt too. Opening the map from a receipt checks the live assignment again. Neither public profiles nor repository files
contain this list. Granting access has no effect on voice links.

**Knocking.** D1 keeps the owner's knock preference and a Do Not Disturb
flag by account. It retains a visitor and owner ID, room key, time and random
answer token for the five-minute cooldown. The token works for one minute.
Turning off knocks or enabling Do Not Disturb invalidates pending tokens.
During the cooldown the visitor can see that they have already knocked.
Expired rows are removed on another knock or daily cleanup. Account deletion
clears the related rows. Nearby players and occupants receive the visitor ID,
time and door key for the sound and gesture. Only a connected owner gets the
private request with the login and token. It is never replayed on sign-in.
The visitor learns nothing about the owner's presence.

**Bedroom moves and swaps.** D1 keeps a private offer with both account IDs,
door keys, a random offer token and a 24-hour deadline. Only the two owners
can read it. Closing the offer or changing either assignment removes it.
Expired offers stop working immediately and are removed on the next room
move or offer action. D1 also keeps each player's next allowed offer and
move times to limit repeat requests and enforce the shared 24-hour cooldown.
Expired limits are cleared with expired offers. Account deletion removes
that player's limits and offers. There is no public list or move history.

**HQ 2 screen sharing.** The [laptop](bedroom-laptop.md) sends the picture and optional audio from a tab,
window or display chosen by the owner in the browser. A share can reveal
navigation, notifications, other windows and sound from other apps. The
island receives no separate window title or display identifier.
Cropping the picture does not restrict what the browser captures.
Only admitted viewers past the entrance passage and any inner door receive
the picture. A vestibule gets audio only while the inner door passes sound.
Nearby visitors may
receive shared audio within eight metres of an open door or window on the
same floor. The entrance passage carries audio only. The owner sees counts for both
audiences. No microphone access, recording, saved media links or playback
history. The island holds each source, time, projector state and audience in memory.
The room tracks the verified owner and claim, active design revision and temporary
visit, command and media numbers to keep simultaneous shares separate. These
numbers expire with the connection or share. They are never saved to a profile.
Only an explicit local preview supports a video ID and start time and loads the [embedded player](external-sources.md). An active screen share defers the host’s ordinary ten-minute idle exit only while the room reports a viewer or listener. Voice keeps its own inactivity checks. Sharing continues when the owner walks away from the study within HQ or its basement. Stopping, leaving those zones, disconnecting or sleeping in any bedroom ends delivery.

During a short network interruption the page may keep the existing browser capture open locally for up to 12 seconds from the last room reply. Transmission pauses. Automatic resumption requires the same resumed player, confirmed seat if seated, fresh room ownership and a new publication grant. Stopping in the browser or on the room bar cancels recovery. No new capture starts automatically.

**Optional Ooga+ screen hosting.** The [disabled study pilot](bedroom-laptop.md#ooga-screen-pilot)
marks compatible rooms publicly regardless of membership. Only the signed-in
owner sees the allowance and can confirm capture. The room keeps the short-lived
offer in memory and uses the [hosting meter](ooga-plus.md#reserving-hosting)
for delivery totals. Only admitted players inside receive picture or sound,
even with an open door or window. An unlocked or open door or an open window
can admit anyone. Guests
can mute or leave. Leaving as host or disconnecting stops sharing and a new
capture needs fresh consent. No recording or audience history is kept.

**Saved bedrooms.** With the [bedroom editor](character-repos.md#bedroom-editor)
enabled, D1 stores a private library by numeric account ID. It includes layout
names, the repository design, furniture placements, unresolved updates, the
selection and a version used to reject stale edits. Only the signed-in owner
can read that library while they hold a permanent room. The room feed and
appearance moderation see the active decor and placement, never the library
or a pending preview. My Room returns saved names and the active choice only
to the owner viewing their own profile. The bell checks the signed-in
owner’s pending room step through the same private endpoint. It receives
only a task type and, where applicable, a door key and seconds remaining.
It keeps the read state in this page only, clears it on sign-out and
creates no notification record. The room feed exposes eligible and vacant doors; historical reservations are
protected until the owner signs in. The selected design does not grant access. Furniture edits stay on the device
until confirmed. Save layout submits the changed pieces together. The
island checks the final positions before committing the whole arrangement.
After a successful save the island sends a refresh notice with the room key
to admitted occupants. When a layout changes or moves, nearby clients with
interiors enabled can also receive a request to refresh that room's mechanisms.
The request identifies the door and carries no layout name, slot or account ID.
Undo history lasts only for the editing session.
Moving, swapping or losing a room keeps the library with its owner. Deleting
the account deletes the library. The editor writes nothing to GitHub.

When the [interior pilot](personal-room-format.md#publication-pilot) is enabled,
D1 keeps up to two validated artwork documents in the owner's private
library, each limited to 128 KiB of normalized JSON. Each keeps its fixed
source filename. An owner preview can request both. The active layout
holds only the selected artwork's content digest. The public room feed supplies a revision
for fetching that artwork on demand. The Worker serves only the currently
visible version, including an approved rollback. The previous version may
remain for seven days under the same room moderation rules. The private
library tracks the filename and content digest of that one rollback.
Removing a variation removes its stored artwork and any artwork rollback
unless it can be traced to the other file. Repository
replacement removes both artwork links. A protected original keeps its
private label while both custom designs are saved. Local
hiding uses the existing publisher preference. No new preference is stored.

Migration `0053` also records the account and kind of each qualifying built-in
room. This association survives loss of the door and ends on account deletion.
The room feed identifies the visible build by kind, without the account ID.
The private library also tells its owner which build they can preview, even
while a preset is active. A move preview uses only that owner's build and
the destination shell.

**Pet presence.** A signed-in owner can send their selected pet away or recall it. D1 keeps the latest signed equipment revision in `player_equipment.pet_trip` until replaced or the account is deleted. Its sign tells the game whether the pet follows. Players who can see the owner receive the same visual state, with no destination. Signed-in island clients also receive the roster handles whose followers are away, including offline owners. This list carries no wardrobe, address, account ID or room status. The public wardrobe feed is unchanged. The Room uses existing claims and accepted positions to show a resting pet only inside its owner's eligible bedroom. That message carries the owner login, character, pet choice and revisions, with no room key or travel history. Public profile and room lists carry no pet location.

Ooga Chat requests public Ooga appearances for displayed handles through its own origin. Its bridge sends
the requested handles or a file digest to the island without the viewer’s account or credentials. The shared
change stamp contains no names. A browser may keep a private copy of a public digest file. Before
reusing it, Chat checks that the island still permits the file. Appearance requests do not join the viewer to a game room.

The [personal wardrobe](character-repos.md#personal-wardrobe) is opt-in. Outfit names and catalog choices are public in the player's GitHub repository. The Worker caches the last valid set in the repository link’s `outfits` column until replaced, withdrawn or deleted with the account. Studio returns the presets only to their owner. The public hub feed shows the contributor handle and worn choices for opted-in characters, cached for 15 seconds. It omits account IDs, declined upgrades and preset names. Removing the manifest flag stops the feed entry after sync and cache expiry. Deleting an island account leaves the player's GitHub files alone.

The optional [personal pet collection](character-repos.md#personal-pets) is public on GitHub. The Worker keeps the validated choice and sizes with the published character in D1 and serves them with the public movement list. Removing the flag, withdrawing the character or deleting the account clears this copy. The previous account pet remains available if the owner opts out.

The optional [personal movement file](character-repos.md#personal-movements) contains public joint angles and timing. The island keeps the last validated loops with the published handle in `character_published`. The public character list includes them on request. Withdrawal, removing the flag or deleting the publication clears them. A player's generator stays in their own repository.

## Native land rehearsal

The offline [Valhodl and DSB Land rehearsal](native-land-rehearsal.md) uses synthetic saves only.
The test discards its private temporary stores and backups on teardown. A separate local source export
retains Git author and committer details, messages and earlier revisions of the selected files.
Keep each export private, never upload it and discard it after review, including partial exports.
The separate [owner starter](native-land-rehearsal.md#prepare-and-verify-an-owner-starter)
omits Git history, invitations and game saves. Source files and credits can identify contributors.
Keep it private until sharing is approved. Discard incomplete or rejected copies. The local receipt
contains only the land, OBL commit, file count and digest.
The [offline release rehearsal](native-land-rehearsal.md#rehearse-a-code-release) keeps source packages,
commit IDs and local selections in a private working directory until the operator discards it.
The packages omit Git history and game saves. Source text can still identify contributors.
The [owner release tools](native-land-rehearsal.md#check-owner-releases) use private invitations
with public repository names and numeric owner, repository, App and installation IDs.
Preflight reads the default branch, including commit metadata which can identify contributors,
and the Git tree. It retains only the land, invitation, OBL revision and verified owner commit
in the private review directory. It discards author details, commit messages and the Git tree.
The local release store retains the invitation with tag, commit, release and asset identifiers,
checksums, package bytes and the selected review and baseline commit IDs. It stores no App key
or token. Previews and [review patches](native-land-rehearsal.md#review-an-owner-update) contain
source text that may identify contributors. Keep them private and discard them with the review
directory, including any partial comparisons. Keep local review commits private and reachable
while needed for verification or rollback. There is no player data in the requests.
The [Worker plan](native-land-rehearsal.md#prepare-a-reviewed-worker-plan) keeps the frozen module,
scene script and stylesheet with embedded media, local service settings and review identifiers
alongside those packages. Keep the bundles private with the source. Discard them together after
review, including any incomplete builds. A temporary copy of committed OBL modules is removed on exit
from preparation. After a forced stop, discard any leftover private `obl-plan-` directory as well.
The [local browser preview](native-land-rehearsal.md#preview-the-browser-files) holds site files and
the current and previous scene files in memory on loopback. Anyone who can reach that local port
can read the browser files. It serves no review records, Worker code or credentials. It keeps no
request log. Use a disposable browser profile for local preferences and saves. Close the preview,
discard the profile and remove any leftover temporary `obl-preview-` build after a forced stop.
The [browser connection rehearsal](native-land-rehearsal.md#rehearse-browser-connections) uses
disposable Chrome profiles and synthetic in-memory accounts. The local fixture holds the session
cookies and release IDs. The browser receives the synthetic player number and game offer.
Each preview page sends a public version label in its local game socket query. The label
is the same for everyone on the same game plan. It contains no account or tab identifier
and the page keeps it in memory only.
Discard any leftover `obl-browser-` directory with its temporary plans and simulated game stores.
The [save compatibility check](native-land-rehearsal.md#check-save-compatibility) creates synthetic
players and game records in a separate temporary store. It removes that store on exit. Discard any
leftover `obl-compatibility-` directory after a forced stop. The result contains only the land,
plan identifiers, selection revision and outcome.
The [Worker transfer rehearsal](native-land-rehearsal.md#move-saves-between-local-workers) also
uses a temporary Core build, two disposable local stores and synthetic backups. The drain simulates
a delayed DSB admission. The reconnect checks use synthetic session cookies and an in-memory
database of test accounts and session hashes. Each store also records whether it is
waiting for players to finish or ready to freeze. Temporary recovery records contain release
and run identifiers, direction and checksums of the synthetic state. The fixture refuses DSB
account deletion from the start of a drain until cancellation or handoff. Waiting for players
has no deadline. A refusal leaves the record in place and requires a retry against the current
owner. The local account API marks the synthetic deletion pending and Rescue refuses reentry.
On success the game record, test account and sessions are removed. No real accounts are used.
The parent removes these files on exit. Discard leftover private `obl-transfer-` and `obl-native-`
directories after a forced stop.
The result identifies the land, reviewed Core commit, plan, selection revision and outcome.

The [private game rehearsal](native-land-rehearsal.md#prepare-private-game-workers) uses local test accounts
and disposable game storage. Core forwards the existing game identity and connection mode, with the
session hash only for DSB's second admission check. Cookies and browser credentials stay in Core.
Valhodl can ask for progress and read or record ShipWars results. The games receive no database binding.
Stopping play leaves account deletion available. The test discards its stores when it finishes.

## Breakwater staging

For [builder release review](breakwater-pilot.md#inspect-a-builder-release), the operator keeps a
private local invitation, packages and receipts. They identify the public repository and its owner,
the App and installation, the release, tag, commit and asset, and the checksums and reviewed IDs.
Keep them only while needed for review and rollback, then remove the local records and any restored
copy. The commands save no tokens or visitor data and send no records to the island.

The [owner visit](breakwater-pilot.md) admits only the invited account. The separately enabled
shared release admits signed-in players with an eligible Ooga. The island asks before loading the land.
Declining keeps the player in ₿IFRÖST. Accepting sends the sandbox a temporary ID, public handle and Ooga
body or default, active look and equipment, companion and movement choices, held item and view settings.
The frame sees its viewport and a one-use frame URL. It receives no island login, raw session, grant proof or
private account record. The [separate host](external-sources.md#breakwater-staging) sees ordinary request metadata.

Joining the shared room, when offered, is an additional opt-in. The island owns the socket.
The private room receives the account ID, session hash, handle, body digest and a hash of the
reviewed visit terms. It checks the terms and current look through an island service binding.
The terms hash describes the offer and invitation window. It contains no player identity and stays
out of the sandbox. A changed offer ends both solo and shared visits on recheck.
Other participants in the room can see a temporary room ID, handle, public appearance, movement and actions.
The room keeps the latest pose and look in memory while connected. Shared switches clear when the room empties.
After a disconnect the shared service can remember up to 128 account IDs and their groups
in memory for up to two minutes to help reconnecting players find one another. Reconnecting
clears this preference. It confers no admission rights and reserves no seat.
Logout, account removal, a ban, loss of the current appearance or closing admission ends room access on recheck.
Returning closes the port and socket and removes the frame. The chamber rechecks access during both solo and shared visits. Losing the session or withdrawing the invitation ends access on recheck. A sustained outage also ends the visit.

Only the shared release offers nearby voice. Other room participants can see who has
joined voice. The OBL chamber starts in listening mode and asks separately to use
the microphone. Each participant sends the room their hearing radius and the temporary
IDs of peers they allow for voice. Omitting a peer can reveal a mute, block or zero volume
to the room. It holds those choices in memory until leaving voice or the room and never
shows them to other players. Muting cuts audio both ways. The isolated room relays short audio packets to opted-in nearby
listeners over the existing visit socket. No audio goes to the game frame or into
storage. Distance uses reported positions. Anyone nearby could record what they hear.
Closing voice, disconnecting or leaving the visit ends capture. Local speech activity
counts as input for the island's idle timer. Going idle ends the shared visit. Reconnecting starts
with voice off.

The island D1 table `land_travel_grants` holds at most one pending proof challenge per session and land,
with hashes of the session and code, the terms hash and grant type, public appearance revision and expiry. It expires after
30 seconds. Exchange consumes it, replacement supersedes it, deleting the session cascades and scheduled
cleanup removes expired rows daily even after the invitation is turned off.
The isolated room briefly keeps hashed frame and scenery passes with release and expiry
until consumed or cleared by alarm. The pilot writes no movement history, chat, voice or land save.

Both production modes use the same retention rules. The isolated host also receives an
origin header and a second single-use pass for the scenery. Only the chamber holds this pass. No
credentials or referrer accompany that download. The sandbox receives the asset bytes through a
separate port before the game starts. Neither pass belongs in request logs.

The [larger room](movement-ownership.md#independent-land-rooms) runs only with local test accounts.
Its coordinator keeps the private session reference in memory for rechecks. Each land's private
SQLite directory and movement owners use a numeric account ID, synthetic body label, random connection
ID, lease and handoff records, and the latest position and facing. They discard expired membership
and poses on cleanup. The island session hash, public handle and appearance stay out of those records.
Other participants receive temporary room IDs with the same public details as the pilot.

## Appearance moderation

When [revision moderator sync](open-joining.md#revision-moderator-sync) is enabled,
the island Worker reads OBL repository collaborators and their effective roles
from GitHub every ten minutes, including people who have never played. Private
D1 keeps one snapshot of eligible numeric GitHub user IDs and the scheduled
check time. Each complete newer read replaces it. Grants expire after 30 minutes
and daily cleanup removes expired snapshots. The roster stays off the page and
out of logs. Reviewers see the subject, revision, aggregated reasons, count and
latest report time for verified appearance reports, excluding behaviour reports, plus revision holds.

Only synced OBL admins and maintainers can look up an account for a ban
or open the banned list. The lookup returns the login and numeric GitHub ID.
The list adds the ban time and, for in-game bans, the acting moderator’s
account ID and latest known login when available. Free-text reasons stay
private. Selecting a login asks the Worker to check the player’s current
public repository and return a validated model only to that reviewer.
If the link is missing or no longer valid, the Worker looks up the player's
current public login on GitHub by numeric account ID.
OBL saves no character snapshot for a ban. The viewer releases the model
when closed and the page clears the list when it closes.
A submitted login or ID filter goes to the island
Worker for that lookup and is not saved. D1 retains the player's account, ban time and reason
(including the acting account ID for in-game bans) until reinstatement.
Reinstatement clears the ban and any publishing block it created. Separate
character removals keep their own retention. The player and room report
forms have been removed. The retention rules below still apply to older pages.

An account with a published Ooga or room gets a random public key so a
viewer can recognise the same creator across a rename. It lasts until
account deletion. A revision identifies one handle’s body, movement and pet
selection, or one door’s layout. The public feed exposes neither numeric
account IDs nor reporters.

D1 keeps one previous version per handle and door for up to seven days of
review and rollback. A daily job removes expired copies. Withdrawal clears
the copy immediately. Reports keep the reason, the two accounts, the time,
the subject and its verified revision when available. The latest report
per reporter, owner and subject survives until dismissal, deletion of
either account or the 90-day cleanup. Older reports without a verified
observation stay unattributed to a particular revision. A quarantine stores
the account, subject, time, revision and optional replacement revision until
release or account deletion. It keeps no additional copy of the content.

The island and standalone Chat each use their own origin’s `ooga-local-looks`. It holds up to 256 hidden publishers (public
key and last known login, or login alone until identified) and up to 512
handles with known holds for offline fallback. Restore clears a preference.
A fresh decision with no outstanding hold on that handle clears the hint. Clearing site data removes
both. With storage unavailable the choices last for the visit. The browser
sends no list of hidden players and shares the setting across sign-ins here.

While an allowlisted operator watches, the private Inspector also marks a player row held during reconnect and reports aggregate traffic sizes by fixed message type, seat counts, snapshot timing, connection churn and sweep counts for each Room. The same Inspector retention applies. The added counters contain no message bodies, positions, voice content or new identifiers. The public map receives none of the added detail. Configured staging island socket homes also measure aggregate bytes, pose queues and flush delay between renewals without a viewer, with optional provider CPU ratios. The counters reset on wake and contain no identities or positions. The private Inspector can retain the latest sample under its existing retention policy. A private staging drain check reads counts only.

The Inspector also records which signed-in player moved from which Room to which, with their login and numeric account ID, the home server that seats them, how the move ended and how long the server took. While someone watches, each player's row adds that home server, the place their zone belongs to and how many other players they are being sent, as counts that name nobody. The page at `/topology` puts these together: which server and place each signed-in player is on now, who is not being sent everyone in their place, and one chosen player's joins, moves, zone changes and drops in order, found by their account ID. These follow the Inspector's rules: kept for 24 hours at most, shown only to the accounts `INSPECTOR_IDS` names, and recorded only while it names one. No positions, session identifiers, keys or tokens are included.

## Feed the Oogas

Check the display name before you send sats. The name may start as your GitHub login. You can change it and leave the message blank. The island and Ooga Chat can remember your name and message in this browser. They can also suggest names you used for earlier paid tips on this browser.

When connected to the payment service, the page sends the amount and any display name and message with the invoice request. The service receives your IP address for rate limits. If you’re signed in with GitHub, the site also passes your GitHub account ID and login when requesting an invoice. Entering `anon` changes the public name only.

When a payment settles, the [donation feed](https://github.com/OogaBoogaX/bananapayserver/blob/rock/docs/protocol.md) can show the amount, time, display name and message to other visitors. The leaderboard groups donations by display name, so different people using the same name share a total. The payment service keeps donation records even if you delete your OBL account. See [what donations support](../README.md#feed-the-oogas).

## Who is listed as a contributor

Three lists in `src/js/contributor-identities.js` are public, in the source and on the page: `PLAYERS` and `INVITED`, GitHub logins that have an Ooga and have not contributed, and `CREDITED`, logins that contributed without a commit, each with the day they were credited. A login joins `CREDITED` when a merged pull request closes their public issue, or when a maintainer adds it for a design approved in public or a merged co-author. Somebody who reported a security problem privately is added only when they ask for credit (`SECURITY.md`): the line would otherwise tell everyone who reported it.

Oogatron checks direct public personal forks of OBL and, when separately
enabled, other tracked projects for new commits pushed and authored by
their owners. It keeps the latest qualifying push time and scan position
per known account and project. Deferred checks keep the public GitHub IDs
of the upstream, fork and owner and the fork's last update time privately.
Each scan retains up to 1,000 private commit fingerprints per account and
project to recognize repeats. The next scan drops fingerprints older than
30 days and clears scan rows idle for 30 days.
Oogatron's public fork data, the game's baked snapshot and Ooga Chat carry only
the upstream project, existing login and latest time within the last 30 days.
A baked copy can remain in the build and its history.
The island keeps the latest activity time with the crew as usual. Browsers
send no additional requests. Fork names, branches, commit text and email
addresses are absent from this activity list.

## Outside interaction pilot

An active duel keeps each fighter’s current cut, last accepted cut time and timing allowance used with the health bars on both socket attachments. They expire with the duel. Other players see the current swing and its progress through the existing pose updates.

The separately gated staging duel service checks a pair of outside players'
current positions and movement leases through private Room calls. Nearby
outside observers can see visible pairs, flags, health and results. Invitations
and result acknowledgements stay private. Its staging SQLite records contain account
and session IDs, an outgoing challenge (30 seconds) or the accepted flag,
health, timing, current cut, rate counters and result revision (at most 183 seconds).
The result, participant IDs and pending acknowledgement session IDs expire
after 30 seconds. Each acknowledgement clears its session ID. The page keeps
up to 64 result IDs during a hub visit to prevent repeated effects. Individual position
samples and block lists are not written to the duel record. Each socket can keep
the last two poses, a distance allowance and a pending projectile claim or
melee windup in memory for the fight. Prior poses, shot claims and released
swings are usable for contact for up to 250 ms. Shot paths and strike timings
travel privately to the resolver along with the attacker's current heading.
With the movement pilot's authority enabled the Room ignores hit claims and
supplies its own shot path. The resolver keeps the last melee recovery time
with the duel's rate counters and discards the paths.

On numbered island homes the staging pilot can relay approved public chat, emoji and cosmetic
weapon animations directly to the homes of eligible observers outdoors or in the same public land. The private
batch includes account IDs, movement generations and the zone of the action for routing. Rooms queue up to 64 events in memory and
drop stale events after two seconds. Neither private messages nor block lists are sent on this
path. There is no additional history or browser storage.

The Room `island` keeps [one chalkboard, one Tess queue and one player a cabinet](auth-and-presence.md#one-of-each-shared-thing)
for every numbered home. The homes send it the account ID, and for the chalk and a cabinet the shown name, of a player who uses one, and it
passes these to the other occupied homes. It stores who sits at which outdoor cabinet (account ID, shown name and home) until they
leave it, or until `island`, which asks their home once a minute, hears they are gone. No history of seats is kept.
It also passes each hosted chat's title and counts to the occupied homes and venues, with the account IDs (GitHub or X) of everyone there
through Ooga Chat's app, the usernames and shown names of up to 200 of them, and the account ID of whoever is publishing gameplay. Pages get the counts
and those named people, never the publisher's ID. Those copies are in memory only. A home or venue stores just the chats' own ids. A free wallet's place and end time travel the same way and stay in memory.

The disabled [interaction pilot](partition-interactions.md) uses the private staging movement identity. The movement writer can keep a last action and receipt for that session, a prop hold for ten seconds, an encounter with participant IDs and health through its deadline, and up to 32 pending deliveries per session for 30 seconds. Its alarm retires expired state. On activation the Room sends the participant's results, current held slot and encounter health to their own browser with a one-use batch number. The practice marker's holder ID and version are visible to other outside participants. A practice request sends the Room's latest accepted position to the writer. The page clears its in-memory snapshot on disconnect or assignment loss. No new browser storage or external service.

## Moving an Ooga to its own repository

**Guide me there** keeps the selected map destination in this browser’s localStorage under `ooga-map-guide` so the arrow can resume after a reload. Dismissing the guide or using Travel clears it. The key contains no coordinates or identity and stays on this device.

For the signed-in owner's migration notice the Worker can recheck the public manifest and ask GitHub
whether the conventional editable file, portrait and applicable legacy assets exist at that commit.
It asks for headers only, never downloads these assets, and returns the layout and file status
only to the owner. The same private response checks whether that publication is visible
and whether the account and repository match a reviewed offline backup. It stores neither
the hint nor the file. No other player receives the checklist. The optional comparison
and file verification report remain on the computer that runs the local tool.

After **Copy message for my clanker**, this browser keeps the time it was copied under the account's id (localStorage `oogaboogaland.move-asked.<id>`), only to recheck migration progress on reload. It is removed on completion, dismissal or a publishing hold and ignored after two days.

**Dismiss backup reminders** and **Clear all** while an optional backup reminder is visible
save `off` under `oogaboogaland.move-backups.<id>` in localStorage. This preference lasts
until you clear site data in this browser. Neither the copy time nor the preference is sent.

**Online Oogas** lets a signed-in island player press a waveform to find one current public chat.
The same-origin request sends the selected player's numeric GitHub ID in its body. The Worker checks
live chat connections and returns only a public directory entry, preferring an active stage on either
device over the most recent island listener connection. A standalone app listener alone does not
match. No lookup history or player-to-chat index is saved, and the response is not cached.

When a host moves Go Live setup from Ooga Chat to the island, the name, link choice and Open mic
setting travel in the address fragment, which no server receives. The island tab holds them in
sessionStorage (`ooga-go-live-title`, `ooga-go-live-title-links`, `ooga-go-live-title-open`) through
sign-in and removes them when setup opens. Starting the chat sends the confirmed choices.

A poker seat held while its player is away from the Ember Den is kept in this browser under the account's id (localStorage `oogaboogaland.held-seat.<id>`: the table's name, when the hold ends and how long it was), only to show its card again after a reload. It is removed when the hold ends, is given up or the player is back in the den, and ignored once its time has passed. It is never sent. A poker or blackjack table keeps the chair of a signed-in player whose page went for ten minutes, showing the others their name, ghost and the time left, as when they walk off from it; until then their own `/api/me` names that table and the time left (`seat`), so the page can load them back into it. Nothing more is stored for it than the table's own game record (`docs/game-host.md`).

## Aquarium Lounge slots

The hosted slot floor uses the existing poker chip account. While a pull settles, including a timed free round, the game keeps the player id, a random sitting id and the pending debit or payout so a restart can retry it once safely. The private account record holds the spin’s end time and cabinet ID so the player can reconnect during the reveal. The record is removed on account deletion or after 30 days of inactivity. The shared floor retains each cabinet's last result and jackpot indefinitely, with no player identifier. The result includes the bet, time, serial number, selected line count and pattern or group, reel symbols or board draw, bonus route and stops, replay flag, any pending free round and deadline, payout and meter values. Spectators receive these public results. The Aquarium Room uses existing body positions to check B2 occupancy and free stools. It sends only the scheduled turn number to the slot host, which keeps the last credited turn to prevent duplicate contributions from regulars. A player's own socket also receives their available chips and settlement status. Standalone play uses the existing browser poker total. Recent plays shows up to five completed results in this browser’s memory for the slot visit. The list has no account identifier and is never saved or sent.

## Private outside movement streams

The disabled staging [motion service](net-inventory.md#trusted-outside-delivery)
stores a short-lived plan per participating owner. It includes numeric account IDs,
generations, owner numbers, the outside zone, local session IDs, server-generated
link grants and lease deadlines. The service deletes the plan on retirement or abort
and schedules deletion at the earliest included deadline (at most 45 seconds).
Expired plans cannot be used. Only the last numeric epoch survives cleanup.
Pose caches and delivery counters live in memory. Private WebSockets carry
slot numbers, sequences, coordinates, headings and acknowledgement metadata.
No movement plan or link grant goes to the browser.
The optional shared graph caches authorized outside IDs, public names, body,
owner, generation and socket home in memory until the earliest lease deadline.
Only the last list of occupied owner numbers persists at the graph coordinator.
Private wake notifications carry an epoch number and no account data.

## Ember Den Aquarium

When the staging site roster is enabled, signed-in players in registered Rooms can see the other Rooms' account IDs,
display names and group headings, including admitted suite numbers under the same rule as the World Map.
For public players the synchronized roster also carries their public profile handle and, when available,
the current outfit revision. Held seats, transfer markers, private suites, pending suite entries and locked
rooms omit both fields. The profile opens through the existing public endpoint. Neither the driven body,
wardrobe contents nor coordinates enter the directory. The same restrictions apply to an opted-in release.
For NPC ghosts the mainland keeps the match between an online account ID and its NPC in memory.
The match can continue when the profile is hidden during travel or a private visit. It ends when the
account leaves both lists or the viewer leaves the mainland. No new data travels over the network.
The directory compares join times internally to resolve transfers. A reconnect hold flag stays internal for
aggregate counts per owner in the private Inspector. It keeps player records in memory, including a
display-only grace period of up to three seconds during travel. A disconnected client discards its directory.
The only value written to directory storage is a revision counter. Hosted chat participation contributes an aggregate
count. The directory receives no chat text, invitations, grant lists, coordinates, audio descriptors or session keys.
The optional staging private conversation relay adds a random socket identifier to private directory samples.
The directory resolves the two account IDs on demand, keeping up to 32 blocked IDs per account in memory
for up to 2,560 accounts until eviction or sleep. The socket's existing blocks also apply. The two Rooms hold
invitation tickets for up to a minute and mutual consent until either leaves or after 15 idle minutes. They
exchange account logins to check pad files on acceptance. Only the two Rooms relay sealed messages. No tickets,
message frames or partner data from this relay enter the panel, Inspector, attachments or permanent storage.
The optional staging voice bridge adds link availability, voice, mute and call marks for public rows. The
source Room name, publication generation and listener eligibility stay internal to the registered Rooms.
No such marks or route are supplied for held sessions, transfer placeholders or poker suites.
The private roster carries link pauses separately even then, including on numbered homes with
local-only audio. Only the Rooms use them to enforce
consent. A roster update never puts the private pause list on the public player rows.

The two underwater floors share a separate room. By default, player positions and voice sessions stay in that room. The optional [cross-Room bridge](#voice-across-public-rooms) excludes private suites. In a private B1 suite, only other occupants of the same session receive your poses, reactions, voice and room chat, except that a player you have a mutual voice link with hears you, and you them, from anywhere in the aquarium. While a suite is unlocked the aquarium's room keeps who is in it (account ids, and for a minute anyone whose connection dropped). Suite chat is excluded from gallery history. A private game's guest list (account ids: whoever was in the room as it locked, and whoever its host allows or an invitation admits) is kept with the suite until its table empties; a page hears only whether its own player is on it. Its table also keeps the game's standings (the account id, name and login of up to 100 players who bought in, and the chips each brought and took away) until the next game is opened there: everyone in the room sees them while the game goes on, and afterwards only its players. Deleting an account removes it from both. The aquarium roster shows your name and suite number. The World Map includes each suite under the same visibility rules as the gallery. Public viewers see counts and signed-in viewers can also see names. The map receives no player coordinates. The aquarium stores the latest trip of each lift and shares it with the island room. Each record contains only the two stops, start time and travel duration.

## Voice across public Rooms

The game uses these features only on staging or in a production release that explicitly enables partitioned multiplayer and the relevant features. The [separate voice pilot](#isolated-staging-voice-service) is staging only.

With partitioned voice the same numeric link requests can span 32 pages of 64 accounts in the
canonical Room. The 64-ask limit per account and removal on withdrawal or deletion are unchanged.
An in-memory revision token lets another Room skip an unchanged read.

With receiver verification also enabled, an authorized outside pull can carry the publisher's current
movement key, grant epoch and expiration between the two Rooms in memory. These values never enter
the browser or directory. The canonical island sends the numeric account ID for deletion to a configured
staging voice service even during shutdown. A trusted provider loss report uses the matching opaque
resource and current movement key only to retire that binding and close affected subscriptions.

With the Room bridge enabled, a publishing Room can give another Room its current
provider publication session and track name in memory for an authorized pull. The other Room checks
the publication again after allocation. Neither value goes to the roster or to a player. The bridge
uses the existing island voice links. The private route also includes the places the player is heard in, both ends of a crossing included, and whether
the player paused those links, so both Rooms can silence them. The directory
keeps both in memory with the route and sends them to no page. When the island holds no sockets,
it can read the current pause flags from that same directory for the host’s Links panel. It sends
no partner list to the directory and shows the host only their own mutual links.
The two Rooms tell each other the current places
when a microphone is asked for. The bridge
does not persist a second graph or listening history.

In an enlarged public venue, the Room can reuse a list of currently audible account IDs
and publication generations. Each receiver removes itself from that list. Only the intended
listener receives additional linked voices or reopened publication counts. The shared list
and per-connection changes live in memory until replaced, disconnected or hibernated.

The optional public destination transfer passes existing receiver and microphone session references,
publication generations, mute status and mutually linked track references privately between
the two authorized Rooms. The source holds a one-use reservation for at most six seconds.
During an Ember Den lift trip either Room can match an existing linked track
to its receiver and publication generation in memory. Each hold expires within
six seconds. The directory can pass the account ID, floor names, publication
generation and hold deadline to the other floor as it removes a route.
The same notice can accompany a private liveness reply. It stays in
memory and never reaches a page. The roster gets no track or session identifiers.
During handoff each owner journals only opaque SFU session references under a random key
for crash cleanup. Acknowledgement removes the source entry. Adoption removes the target
entry. Abandoned references go through the existing retry queue. No device identifier,
audio, SDP, movement credential or listening history is saved by this journal.

With partitioned voice, the canonical island retains the existing hosted chat
stage record. It sends the current socket owner a private invalidation by account ID.
That owner verifies its seat and receives only a boolean stage status, kept in memory.
Other players still receive the ordinary in-call indicator. No chat identifier is relayed.

## Isolated staging voice service

Enabling the separate island staging hook would send the voice service the outside movement key, listener status, publication generation, expiry and ordering serial. It sends no island provider identifiers, audio, link lists or mute choices. The Room keeps the resulting lease only in memory for this connection. Clearing voice or losing membership invalidates it.

The [private voice pilot](voice-coordinator.md) is disabled by default. Its local checks use synthetic accounts and a fake provider. No public island or Ooga Chat binding sends it player data. If enabled for isolated staging, the host reads the current outside character, account, movement owner and connection generation from the staging directory. Voice grants last at most ten seconds per renewal. The service keeps the private connection key and permissions in memory until expiry and cleanup, with a ten-second revocation marker to reject delayed grants.

Only existing voice link requests (numeric account IDs until withdrawal or deletion) and opaque SFU session references (until confirmed cleanup) survive a cold wake. The isolated store has no production link data. The server passes signalling data through memory to the existing Cloudflare Realtime client. It does not store SDP, audio, device preferences or a listening history. Repeated provider failures can delay deletion of session references. Require separate retention review and account deletion integration before admitting visitors.

A room, game instance or Ooga Chat that puts an account out for sending far too many messages keeps its id, in memory only, to refuse it for a minute. The id goes at the next connection there after that minute, or when the instance sleeps, whichever is first.

The optional staging admission check between an island Room, the casino, aquarium,
Sphere, Studio and Arcade holds the
numeric account ID in the destination Room's memory while an upgrade is pending.
It releases the reservation on completion or failure. The source can associate
one random departure ticket with its existing connection for up to three seconds
of validity. A later offer replaces it. Removing the player record or restarting the
Room discards it. Only the participating Rooms exchange tickets. They write no reservation
or ticket to storage and send neither to players.
The numbered island coordinator uses the private seat's physical Room and revision
to fence the return position. When the voice handoff is enabled, the verified
source and destination use the same arrival key for a pending media transfer.
The browser learns whether adoption succeeded. The coordinator uses the lease
to locate one source and reject stale transfers. It does not forward PINs, passes
or game and stage grants. Only the enabled entrance names are public.

With this pilot enabled the signed-in page receives a separate random ID for
its next crossing. The source keeps that ID in its socket attachment to
reject an older crossing after a wake. The page keeps it in memory, includes it in the destination
upgrade URL and reuses it for retries until welcome. The destination retains
it as the first resume key on the player's socket attachment. A normal resume
rotates the key. Signing out or leaving clears the page's key. It grants no
permission by itself. The Inspector receives only aggregate retry counts.

## Ooga Arcade live play

When the server offers live arcade play, starting a signed-in run lists the game, machine,
player ID and public name in the arcade guide. Nearby bodies use Room presence.
A visitor sends the server the run numbers needed to draw nearby machines.
The player gets a count of these subscriptions. The guide shares no viewer list.

Only video cabinets send reduced images of their playfield and the current score.
Retro cabinets use the game's pixel surface. Stage cabinets draw the run's
pieces from game state. The scene canvas and the player's view stay local.
The page chooses machines by distance and direction. The relay checks
subscriptions but does not verify the visitor's position.
Physical machines send bounded counters and positions of selected game pieces
relative to the machine, or the wheel angle. They include a game action and its
age or the rider's joint angles so visitors see the playing Ooga move.
Air Hockey uses its Room match.
The page never captures the desktop, microphone, camera, audio, chat or menus.
The service relays updates on demand, stores no replay and releases subscriptions
on departure, disconnect or expiry. Signed-out play stays local.
This feature is separate from Ooga Chat's Go Live pilot.

## Staging Ghost Hunt allocation

When the staging match pilot is enabled, the Arcade Room keeps an opaque match
and seat identifier and the play or watch role in the existing player's socket
attachment during the visit. The matching GameHost keeps the seat key and role
on its socket. The signed-in account stays the identity. A one-use upgrade token
lasts five seconds in memory and travels only between Worker bindings. None of
these fields enters the public roster, a URL, or the game's saved rounds.
Leaving the hunt frees the seat. Existing game save expiry still applies.

## Farmer Bill’s Provisions

In connected mode the Worker sends Shopify the buyer IP for Storefront requests, including catalog refreshes and cart creation, and sends variant IDs and quantities for a cart. The merchant API does not forward OBL identities, game activity or browser cookies. OBL does not store orders or checkout links in D1. Demo mode makes no Shopify calls and collects no customer, address or payment information. The fictional delivery selection and receipt stay in memory.

## Movement ownership pilot

When movement authority is enabled, a numbered Room retains the last accepted position on the mainland,
on a bridge or in the air off the rim, the islet being left until the next movement check,
the islet whose landing the player was put on until an accepted step takes them off it,
any coasting time left when they went into another place until they come back out,
yaw and any unfinished turn, aim elevation, movement and fuel allowances, hover state,
jump peak and deadline, travel cooldown, correction counter and update times in the same
private socket attachment. Corrections go to that socket alone. The attachment expires with the player
record and its reconnect hold. When leaving a numbered island for a shared venue, the last accepted
position, heading, fuel fraction, recharge lock and travel cooldown also accompany the
private socket lease until its expiry or revocation. When a player flies out of HQ,
that lease includes the time HQ received the last pose, alongside the save time.
The returning home uses it for the first movement check. The next saved departure
replaces it, and it expires with the lease.
On the mainland and on fixed support between islands, the Room also sends that position, heading, fuel, recharge lock,
cooldown and the time to the player's own page as a signed note. The browser keeps the latest under the account's id
(localStorage `oogaboogaland.place.<id>`, written when the page
hides) and sends it in the address of its next island connection, so the player starts where they were. The server
stores no copy, only the key that signs them, and accepts one for 24 hours.
Only the returning numbered home receives that position. The browser keeps one pending public landmark
request for up to five seconds of play and sends the stop name on its next eligible pose. A shot sends
two aim angles. No input or travel history is recorded.

The [staging pilot](movement-ownership.md) is off. If explicitly enabled, the island Room keeps a
random private movement session in its socket attachment during an outside claim and in memory
through a short reconnect hold. It sends authorized IDs, body, session and absolute poses to the
private services. The Room discards listener caches on membership changes or failure.
The private directory
keeps the account ID, opaque connection ID, claimed character, owner, generation, lease status, transfer receipts
and input and action watermarks in SQLite. A reservation keeps a one-use ticket or readiness value for at most
five seconds. A committed handoff keeps its last outside position and heading until confirmation or lease expiry.
An unconfirmed handoff cannot renew its 45-second lease. Release removes the account row. An alarm removes
expired rows, including held and returning seats. The directory stores pending repairs by account
ID, due time and attempt count, with the operation and generation for a pending hold, travel or release.
A completed repair or lease expiry removes that job. Disabling the pilot keeps a pending revocation
fenced until expiry. After account rows expire, the numeric generation and membership revision counters can persist alongside
the latest per-owner pressure summary and cooldown time (up to 32 entries) and aggregate automatic
move and overflow counts. These summaries have no account, connection or character fields.

The two private movement owners (up to 32 with automatic placement) keep the last accepted position, heading and sequence for each assigned account
in separate SQLite databases alongside the account ID, opaque session, generation, freeze flag and lease deadline.
With `POSE_RESEND=1` they store only the position a transferred player arrived with, and keep later ones in memory.
Release, hold and completed transfers retire the source pose. A missed cleanup leaves it frozen until lease expiry.
A numbered home shares an accepted pose outdoors or in a public land, with its zone, step on a crossing between levels, public drawing details,
health, raised hand and the revision of the saved hat and wardrobe, only with the relevant movement services and observers. Owners keep the latest
appearance for each live generation in memory and request it again on recovery.
The pose path excludes private interiors, cameras, private pet positions, voice
data, messages and door permissions. The site roster reports the HQ floor without
identifying a bedroom. The private knock request follows its owner's active seat.
Only trusted services may read the outside membership snapshot, which includes session identifiers for fencing.
Never pass these identifiers to clients, Inspector or logs.

In the staging partition pilot the private socket directory also holds the
account ID, login, display name, numbered home, random lease key, expiry,
current physical Room and a revision to reject delayed handoffs. Changing
rooms replaces that location in place. There is no travel history.
An unconfirmed seat lasts 15 seconds. A confirmed seat normally lasts up to
45 seconds after renewal, including the return seat during travel. With
`LEASE_AHEAD_MS` enabled, stored seat and movement membership deadlines
can run up to five minutes ahead to reduce writes. A restart can extend a
lease beyond 45 seconds, and repeated restarts can repeat the extension.
An alarm removes expired seats. The key also travels in private upgrade headers and the
socket attachment. Only public identity, body and generation accompany
eligible outside poses to players on other island Rooms.

The same service keeps one hub candidate ID per numbered Room with its
catalog fingerprint, counts of interested pages, random election term and
deadline for up to nine seconds after a report. Only a matching catalog
receives the host's binary NPC or prop frames. Prop inputs carry no sender
identity to the elected page. Frames and inputs are never stored on disk.
With the staging server physics switch, numbered Rooms instead send
nearby positions, velocities and prop actions to a private Room without
account names or IDs. It keeps the current props in memory and receives
home numbers and random delivery keys for nine-second subscriptions.
Walker contacts expire after 160 ms. No prop data goes to disk.

The staging Commons relay shares the existing last 100 public lines
with numbered island Rooms and public venues in memory. A retry or a gap
uses the same ring. Private suites, hosted chat copies and sealed messages
do not enter the public ring. No new chat history goes to disk. In this
pilot the in-memory retry cache keeps up to 100 message keys and digests
times the configured player capacity (at most 100,000 on the public writer).
Rate limits retain up to twice the venue capacity in account buckets.

## The Ooga Deep

The Tribe’s Wall saves a mark only when the player taps it. It keeps up to 24 recent marks in this browser’s local storage: the Ooga name (a GitHub handle for named Oogas), the UTC day and the block height. Marks are not sent to the server or shared with other devices. Anyone using the same browser profile can see its wall. Entries have no automatic expiry; older marks are replaced as new ones arrive, and clearing the site’s local data removes them. The first-dive guide also remembers its dismissal or completion in this browser.

## Public Ooga installations

Installing the island App on a public personal Ooga repository with a valid
manifest opts into [automatic reads](character-repos.md#when-the-island-reads-it)
even before island sign-in. D1 keeps the installation number, check time
and a link to the numeric owner ID. A first publication can create an ID,
login and creation time with no login time, avatar or session. File-only
room owners count from creation until newer activity. Repository files and
publications follow the same limits as signed-in players. Unrelated
installations, webhook bodies and tokens are never stored. The repository
link has a random value replaced on each read and daily file-check and
publication counters. An interactive read takes priority over background
checks for up to two minutes. Temporary upload and removal reservations
use a digest, random token, operation and expiry. They end on completion or
expire after five minutes, with expired records cleared by the installation
sweep. For signed App deliveries D1 stores only a payload
fingerprint and receipt time, up to 4,096 entries. The installation sweep
clears entries at least a day old.

Removing access withdraws an App-only link and its publications on recheck.
A separately saved Commons name or profile survives until Chat deletion.
Chat deletion also clears Chat voice links for someone who never signed in.
A moderation block preserves the player record needed to lift the block.
An App-only disconnect retains the numeric ID and today's publication and file-check counts
until relink or the first scheduled cleanup after midnight UTC. A first island
sign-in converts the record to an ordinary island account. Account deletion
clears the link and publications. The installation number and check time
remain until uninstall to prevent that grant from silently restoring an
erased account. For every island account deletion, a temporary numeric
account ID, deletion time and retry time prevent restoration until a scheduled
GitHub check replaces them with the prior installation number or clears
them if there was none. No prior sign-in record and a grant predating
discovery require a fresh install or sign-in. The scan also stores a page
number, the rollout time and two global times.

### Go Live pilot

A confirmed drone continues to broadcast the public game view and the host's chosen game audio
while the tab is hidden. Leaving the drone's zone switches to My View
on a visible page. Hiding My View or losing the island session pauses publication.

My View shares gameplay in every zone, including personal bedrooms, the locked Conference
Room and private poker suites. Viewers may see other avatars in a room they could
not enter themselves. They also see the host's poker and blackjack cards. Go Live warns
hosts before they start. Stop streaming before a private visit or hand to keep it off camera.
The stream excludes bedroom screen shares, PIN pads in use, chat and menus. During travel
and pending admission the connection stays open with gameplay hidden and game sound off.
Sharing resumes on the first admitted frame. Voice chat keeps its own controls.

Camera setup and unconfirmed framing changes stay on the host device. During publication the chat includes the publisher account in its internal Room membership record until the next non-live report or removal. World poses carry a cosmetic camera location, direction, mount, operator facing and normalized controller actions for other players in the same public scene, including players who have not opened gameplay. These fields expire on silence and are not saved in socket attachments. No raw input is sent. Guides and controls never enter the picture. The host confirms the warning in the island panel before publishing the game picture and game audio through the existing Realtime SFU. A new host or a host on a new connection must confirm it again on Resume. Watching is opt-in. Stage voice stays on the existing voice path. Gameplay does not request a microphone, desktop, camera or system audio. The chat object keeps the active connections, negotiation identifiers and SFU session IDs for access control and cleanup. Failed negotiations expire after 30 seconds. On close the object drops the entry and retires its tracks through the existing media cleanup queue. No recording or playback archive is created.

Starting gameplay invites mutual links by default. Hosts can pause links during setup or while live.
Only linked players receive the room title, code, host ID and stream key through private island link
updates. Without numbered homes or the site voice bridge, the island and aquarium privately read the other Room’s
current stream host IDs and pause flags. These flags stay in memory for the active streams.
The island sorts invitations using the existing public chat start time in its internal
membership record. The invitation carries no timestamp. The page shows the banner only in island
voice and remembers dismissal in memory for this broadcast. An invitation never adds a roster
entry or starts microphone capture. **Join** opens
a listener connection. The chat and the island's internal membership
record keep the link choice, host, stream key, host overrides and temporary per-account pauses for this
broadcast. While streaming, the chat includes removed GitHub account IDs in the internal membership
report so the island and its occupied homes and venues can withhold invitations. The island replaces
this list on each update and drops it with the stream. The list stays out of public counts and link
packets. Only the host receives the private list of mutual partners' IDs, GitHub usernames,
display names and stream link status. When a username is missing from the live rosters, the
chat reads the existing island player record by account ID, even if the partner is offline.
Link records still store only IDs. For local voice on numbered homes the chat combines those mutual partners
across occupied homes, enabled venues and the island when the host uses the controls. The reply
does not identify the source Room. A host resume leaves players' own pauses in effect.
Stopping the stream, changing hosts or ending the chat clears the stream choices. Existing voice link asks are unchanged.
The host's tab passes the link choice with the title for new rooms or through the same origin-checked
tab exchange for an existing room. The camera tab starts silent.

For a listener who explicitly opens the island, the two tabs exchange the room code, participant ID and handoff status through origin-checked browser messages. Neither account credentials nor a position are shared between tabs. The island reads its existing saved visit locally. The original tab releases playback only after Move audio here and successful audio preparation. No gameplay subscription follows the listener.
