# Hosted chats

Hosts and co-hosts in Ooga Chat (OC, `ooga.chat`) and in Ooga Booga Land's (OBL, the island's) Ooga Chat panel: who
starts a conversation, who may speak in it, and how a listener asks. Agreed with the maintainer on 2026-11-22 before any
code; this file is the design both PRs build to. Roles follow X Spaces and Clubhouse: host, co-host, speaker, listener.

## The model

A hosted chat stays with its participants while they play in their existing worlds. Hosts choose **Voice Only**
or a gameplay broadcast (**OBL Live Stream** in the app, **Go Live** on the island). Neither creates a world
or moves a character. Restored rooms with older mode tags keep their voice and text as Voice Only.
Unknown creation modes are refused.

## Host access

Active OogaBoogaX members, including private members, can start Voice Only and Go Live chats with GitHub.
The island checks the session’s numeric GitHub ID against its private [roster](ooga-chat-operations.md#chat-hosting)
at every start. Joins and departures take effect on the next successful refresh. Pending invitations and public
team cards confer no access. Migration 0038’s `public-team-2026-12-20` seed remains for audit only.
A missing or expired roster returns a retryable error for membership checks. Existing unmetered chats continue.

Explicit decisions take precedence over membership. For an approved exception, append a row through a
reviewed island D1 migration. Keep private membership data out of the repository. Use the verified numeric GitHub ID,
`allowed` 0 to revoke or 1 to grant, and a unique change reference for the decision, such as the approved PR number.
Reuse the same reference for retries. Keep past decisions. The highest decision number wins, even within one second.
The next start sees the change. Existing unmetered chats stay connected. The pilots also check at renewal.

```sql
INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (?1, ?2, ?3)
ON CONFLICT (github_id, change_ref) DO NOTHING;
SELECT decision, allowed, change_ref, decided_at FROM chat_host_access WHERE github_id = ?1 ORDER BY decision DESC;
```

### Voice Only pilot

The [private pilot](../worker/src/ooga-plus-voice.js) is off by default. The island
needs both `OOGA_PLUS_CHAT=1` and an enforcing sender. Only local fixtures provide
one. Existing starts still follow the roster when the pilot is absent. A GitHub
principal verified by the Chat bridge who has no island player also keeps that path.

For island accounts in the pilot, the directory checks the numeric GitHub ID and
[hosting allowance](ooga-plus.md#reserving-hosting). A suspension or explicit denial
wins. Active coverage, a manual grant or a current roster match can independently
qualify the host. A missing roster cannot erase a verified grant. An unreadable denial
check blocks admission. The directory still enforces one chat and the starter cooldown.

On either page, choose **Start a chat → Voice Only**. The first **Start chat**
shows the remaining time and data, low allowance warning and reset in UTC. It opens
no chat and starts no microphone. **Confirm start** requests a fresh decision.
An empty allowance prevents starting and leaves joining available. Earlier pages
cannot confirm a pilot quote. Both apps need the new reader before activation.

The confirmation warns that the chat ends after about a minute without voice
reaching anyone. This includes waiting muted for the first listener. A quiet
window uses no allowance. The sender counts only delivered voice. Free listeners keep their existing request,
invitation, microphone and co-host controls. Handing over the chat changes its host
while the same account continues to fund it. The original starter cannot open
a second chat. Reconnecting as host and handing over recheck the responsible account.
The chat alarm settles delivery and renews while listed and eligible. A lost grant,
failed renewal or exhausted limit ends the chat through normal teardown. The sender
must stop independently at the reserved deadline. With only the voice pilot enabled,
Go Live keeps its existing authorization. A stream without a voice reservation has
**End chat** in place of the switch back to voice. A stop from an older page ends
that chat for everyone.

### Go Live pilot

This separate pilot is off by default. It requires the Voice Only pilot, a second
[enforcing sender](ooga-chat-operations.md#before-any-go-live-pilot) and a connected
game in the island tab. Ooga Chat still hands the camera controls to the island.
There is no desktop capture, recording or charge to viewers.

Choose **Go Live**, frame the shot from your Ooga or fly the drone, then press
**Start stream**. The preview stays private while you review the remaining time,
data and reset time for gameplay and voice. **Confirm stream** checks both again
before opening the room. A changed period needs a new confirmation. To add video
to a metered voice chat, choose **Go live** in that chat. Only the original
starter can upgrade it while hosting. They confirm their gameplay allowance. The original
voice reservation stays in place. A full or exhausted stream leaves voice available.

The same camera rules apply to metered hosts. A confirmed outdoor drone can keep
broadcasting in a background tab. Leaving its area switches to **My View** on
the same stream. Viewers can see admitted private rooms and the host's cards.
The page hides gameplay and mutes game sound during travel and pending admission.
Hiding **My View** pauses it. Resume on the island before the next renewal.
If the page is still hidden then, choose **Go live** again to restart video.

The server checks the host's island connection and eligibility at publication and
renewal. While a scene loads or a transfer leaves neither Room in charge, the chat retries
within the current allowance window. It cannot extend the deadline or admit
another viewer until a Room confirms the host. Viewers choose **Watch gameplay**
and can reconnect without paying. Pending and playing viewers share the same ceiling.

A handover ends the outgoing camera and its link choices. The new host keeps
voice controls and cannot spend the starter's gameplay allowance. Hand back the
chat to let the starter request video again. **Stop stream**, an unsuccessful
video renewal or about a minute without delivered gameplay also releases the
video slot. The same chat continues within its voice limits. Delivered gameplay
or playback since the last check keeps a muted chat active without using voice
time, even if the viewer has left. A pending viewer does not count. Losing voice coverage or
running out of voice allowance ends the whole chat.

## Roles

| Role | Who | May |
|---|---|---|
| Host | the member who started the chat; one a chat | everything a co-host may, plus make and remove co-hosts, hand the chat over to a co-host, end the chat |
| Co-host | up to 3, made by the host from the chat's speakers or listeners | approve and decline requests, invite a listener, mute a speaker, move a speaker to listening, remove a listener or speaker from the chat; never touch the host or another co-host, never end the chat |
| Speaker | approved by a host or co-host, and remembered for the chat (below) | speak, mute and unmute themselves, raise the hand, go back to listening and return with Join voice |
| Listener | anyone signed in who joined (GitHub or X) | listen, react, choose a microphone, request to speak |

**Mic** lets a listener choose the input for their next join without requesting the stage. If the browser hides
device names, **Allow mic access** briefly opens and immediately releases a local stream to reveal them.
No audio is published. The listener stays muted and can change the choice while waiting for an invitation.

- **The host starts muted on stage.** The press that opens the chat (**Confirm start** in the Voice Only pilot)
  requests the microphone. If refused, they stay host and **Join voice** asks again. A co-host joins the stage only by
  pressing Join voice. A host's tile is labelled **Host** and a co-host's **Co-host** in place of Speaker or Listener,
  with no separate badge; the microphone mark still shows whether one on stage is speaking or muted.
- **Co-hosting is offered.** Make co-host sends the person an offer, which holds one of the three slots (co-hosts and
  open offers together; the host cannot offer more while all three are held). Accepting makes them a co-host and puts
  them on stage at once (their Accept is the press the microphone is asked for on); Not now frees the slot. A co-host
  who leaves voice is a listener again with the offer back, their slot kept; one who drops and does not return within
  the stage's hold gets the same if still in the chat, and frees the slot if gone. The host may withdraw an offer, or
  make a co-host a plain speaker who stays on stage. Leaving the chat frees an offer's slot. A row with an offer has
  `request: "cohost"`.
- OogaBoogaX members and explicitly approved GitHub accounts can host one chat each. The disabled [Voice Only](#voice-only-pilot) and [Go Live](#go-live-pilot) pilots also accept active Ooga+ coverage. See [host access](#host-access). Joining and requesting to speak are unchanged.
- **Speakers** count the host and co-hosts: at most 32 a chat (`CHAT_SPEAKERS`, a setting that may lower it, never raise it: a copy holds 32 Oogas; every listener
  receives one voice per speaker, about 32 kb/s each while they talk, much less while muted, and the media server sends
  speakers × listeners streams, about 16,000 at 32 to 500), at most 500 listeners
  (`AUDIENCE_LISTENERS`). Roles are an identity's (`gh:<id>`, `x:<id>`), never a tab's: every tab of an account shows
  the same role, and one account holds one voice lease across every chat (joining another chat's stage leaves the
  first's).
- **Once approved, remembered.** Anyone a host or co-host let on the stage (an approved request, an invite, an open
  stage, co-hosting) may take it again with Join voice for the rest of the chat, after going back to listening or a drop
  of any length, with no new approval. Only **Move to listener** or **Remove from chat** takes that away: then they
  request again (`cleared` in chat-roles.js; the speaker cap still holds).
- **A short drop shows nobody anything.** When a speaker's, co-host's or host's last connection to the chat drops,
  everyone keeps seeing their tile exactly as it was for 5 s (`QUIET_MS`). Past that it stays in its place, dimmed, with
  **Reconnecting…** for its role and no microphone mark, for as long as their place is held: a minute on the stage
  (`STAGE_HOLD_MS`, a co-host's rank too), the host's 1-minute hold for the host, or until a host or co-host moves them
  to listener or removes them. Their place counts against the speaker cap all the while, so the stage never reshuffles.
  Back and speaking again (Ooga Chat does it by itself), their tile carries on where it stood; still gone when the hold
  ends, the roster shows them gone. A microphone that only publishes again after a failed connection (`publish/close`
  with `recover`) keeps the place, rank and tile the same way. Listen only is the speaker’s own choice and gives the place
  (and a co-host's rank) up.
- **Mute:** a host or co-host can mute a speaker; only the speaker can unmute themselves (X Spaces' rule). Move to
  listener ends their lease. Remove from chat closes every connection of that account to the chat and keeps it out of
  that chat until a host or co-host allows them back or it ends. **Allow back** (from the Removed list in the
  Requests pop-up) lets them join again as a listener only: no request, invite, rank or place on the stage returns.

## Requests

- Both pages offer **React**, **Ask to speak** and **Leave chat** to a listener. A pending request changes the middle
  action to **Cancel request**. An invitation has its own Start speaking button. An eligible listener can use Join voice.
  A speaker gets Mute or Unmute and **Listen only** between React and Leave chat. The input picker is in Menu.
  A requester's tile carries a small microphone badge. Only speakers can raise a persistent hand.
- The host and co-hosts see a hand on the **Requests** button with a count in the chat's bar. It opens the queue over
  the top of the live view (never pushing the view or the roster, and scrolling itself past what the panel has room
  for), oldest first, each row with Approve and Decline, and under it everyone removed from the chat with Allow back. A tile's menu (press a tile, or Enter on the focused tile) offers what the viewer's role allows:
  Invite to speak (Approve request to speak and Decline request for someone who asked), Mute, Move to listener, Make co-host (dimmed with "All 3 co-host slots are taken" while every slot is
  held), Withdraw co-host invitation, Remove co-host privileges, Make host, Remove from chat.
  Removing co-host privileges keeps a speaker on stage and a listener in the audience.
  **Make host** asks for confirmation and names the co-host who will take over. Cancel gets focus first.
  Confirming swaps the two roles and keeps both people in the chat.
  A tile holding an offer carries an outlined star on a purple badge and reads "invited to co-host" (one asking an amber microphone badge, one invited to speak a green one). The person offered gets a card, **Become a co-host?** (**You left the stage. Rejoin as co-host?** when it came back), with Accept and Not now.
- **Approve, or invite** a listener directly: the listener gets an invite card, **A host invited you to speak**, with
  Start speaking and Not now. Start speaking asks for the microphone (inside the press, as Safari needs) and puts them
  on stage muted. Nobody is put on stage without their own press. An invite lapses after 60 s, and the person goes back
  to listening with no request. On phones in OC, both the speaker and co-host invitations follow the visitor into
  Messages and back to the stage. An invitation leaves the cursor in an active message field.
- **Decline:** the request goes; the person may ask again after 60 s. Cancel takes a request back at any time.
- One request an identity a chat; the queue holds at most 50 a chat (a full queue refuses, retryable).
- **Open mic** is off by default. Only the host can enable it in **Start a chat** or change it in
  **Room settings** or **Requests to speak**. It takes effect immediately in a running chat, including
  for people waiting to speak. **Open stage** appears beside the speaker and listener counts, shown
  with microphone and headphone icons in narrow headers. **Ask to speak** becomes **Speak now**. Each listener still decides whether to speak. The speaker limit and removals still apply.
  Switching it off restores approval for new requests. Existing speakers keep their places.
- **Preview and joining as either**: a chat in the Chats list opens a preview pop-up of its stage (the host, co-hosts
  and speakers, as the chat orders them), how many listen and wait, and whether its stage is open, with **Join as
  listener** and **Ask to speak** (**Join as speaker** on an open stage). Asking joins and asks at once; on an open stage that press goes
  straight on to Start speaking (it is the person's own press), and otherwise they wait in the queue as any asker.

## The host leaving

The host role is held 1 minute after the host's last connection to the chat goes, for a reconnect. After that the
longest-serving co-host becomes host; with no co-host, the chat ends.

A connection can go without a word: a phone put in airplane mode sends no close, and the runtime may take minutes to
notice. So every page pings its chat's socket every 10 s (and once more as it is shown again), and while anyone holds
the stage (a lease or a rank) the chat's alarm wakes every 15 s and takes a connection silent for 45 s, not even a ping,
for gone (`audience.js` `SILENT_MS`, `SWEEP_MS`, `sweepSilent`; closed 4408). A drop noticed late, by the sweep or by the
runtime, counts from when the connection was last heard (`LATE_MS`): the reconnecting mark, a speaker's held place and
the host's minute runs from the last ping, not from the moment it was seen, so a host who drops silently is handed
over about a minute after they went quiet. The 45 s allows for pages from before the 10 s ping, still pinging every
30 s; it can come down to 25 s once those are gone. While nobody holds the stage the alarm does not wake for this. The host may hand over to a co-host or End chat
at any time. When a chat ends, everyone in it sees **The chat ended**, its voice closes, and it leaves the list.

## Where each control lives

**Start a chat** offers Voice Only first. Both pages use the same icons as Browse chats. A waveform marks
**Voice Only** and a screen with a play symbol marks **OBL Live Stream** (**Go Live** on the island).
Choosing it and pressing **Open Ooga Booga Land** opens the island’s **Go Live** setup with the chat name,
Open mic and voice link choices filled in. They travel in the address fragment, which no server receives, and wait in the tab’s
sessionStorage through a sign-in. The island creates the chat on **Start stream** or, in the pilot, **Confirm stream**. The directory
admits two simultaneous Go Live chats. Both modes keep the same roster, Open mic setting, requests, moderation, Share,
Leave and End chat controls.

**Going live during a chat.** The host can choose **Go live** from Voice Only. In Ooga Chat, **Open island**
opens another tab for the camera. The original tab keeps room audio and the microphone. The island checks
the signed-in account, room and host role before showing the camera controls. Its playback starts held to
avoid echo. Choose **Go live** on the island, check the shot and press **Start stream**. **Stop stream** on
either host page returns the same chat to Voice Only when available. The room code, roster, text, moderation and lob rules
stay with the room. A busy stream slot leaves voice available.

**Voice links during this stream.** Both setup paths default to **Invite linked players**. When the
stream goes on air, mutual partners in island voice see a private invitation. Joining voice later
also shows it while the stream is current. A muted mic counts. Passive overhearing, a signed-in
directory or being in another chat do not trigger a banner.

The compact banner shows one host at a time. It leads with the newest eligible chat by its
original opening time, including for a late voice join. A camera restart, roster update
or switch from Voice Only keeps that time. A newer chat takes the first position. Other updates
preserve the invitation you are reading while it remains available.

Press the host’s name for the chat title and **Not now**. Press again to minimize. While a host
name is loading the chat title stands in. With multiple invitations, swipe the name or use the
arrows in either view. Next goes to older chats and wraps to the newest. With keyboard focus
in the banner, Left and Right cycle, Home and End go to the newest and oldest, and Escape folds
the details. **Not now** dismisses only this broadcast on this page. The newest remaining chat
takes its place.

**Join** pauses island voice and opens only the displayed chat as a listener with the mic off.
Speaker capacity has no bearing on this choice. No stage place or request to speak follows from
the link. Listeners can use the usual **Ask to speak** action.

Preview with `?debug=1&chats=fixture&linked=12&voice=joined`. Change `linked` to the number of
sample hosts, up to the voice link limit, or omit `&voice=joined` for the idle case. Samples
can exceed the live directory’s admission limits.

Hosts can choose **Pause all links** during setup. Once on air, **Links** on either host page shows
each mutual partner's GitHub username and their display name if it differs. Offline players use
their latest island account details. The account number remains available if the lookup fails.
**Pause** and **Resume** affect one link. **Pause all** and **Resume all** also set
the default for new links and clear individual host choices. Both take effect without waiting for
the list. If some Rooms cannot reply, the panel marks the list as incomplete and the host can
still manage partners who appear. Personal pauses and moderation still apply.
**Refresh** looks up the current list, including partners who paused their own links. If the island
cannot verify a partner’s pause, the panel shows **Link status unknown**. While voice spans homes,
a roster outage withholds remote invitations. Travel or a private room can omit a voice route
from a working roster without interrupting invitations. Personal pauses still apply in both places.
With local voice on numbered homes, **Links** combines mutual partners from occupied homes,
venues and the island. The casino and aquarium share the island’s links. Each partner appears
once. Individual choices survive a move or a home emptying. A remote host leaving the roster
withdraws invitations until the host returns unpaused. With local voice and a single island
the two Rooms check host pauses directly.
Removed players
receive no invitations until a moderator allows them back. A pause withdraws invitations, keeps current participants in the
chat and permits manual joining. Only **Remove** blocks rejoining. Saved links stay intact. A camera
pause keeps the same broadcast. Stopping the stream or changing host ends the temporary choices.
A new host starts with invitations enabled. Chat removals stay in effect across a handover.

A live broadcast already playing during an upgrade gets its stream controls when the chat wakes.
A tab loaded before live switching became available can keep playing voice when the host starts
streaming. If **Watch gameplay** is missing, reload that tab to get the updated controls.

**Back to chats keeps the chat.** It shows the list over the chat, which goes on playing, its voice and the visitor's
place in it untouched: the chat leads the list in Ooga Chat's purple, "You're in this chat · hosting / co-hosting / speaking /
listening", and pressing it goes back in. Another chat pressed meanwhile opens its preview with one short line saying
what joining does to the one the visitor is in, by their role there ("Joining leaves <title>.", "You're on stage in
<title>. Joining leaves it.", "You co-host <title>. Joining ends that."); Join as listener or Ask to speak leaves it and
joins, Stay changes nothing. Its host instead ("You host <title>. Hand it to a co-host or end it first.") gets "Make
<name> host and join" for each co-host (one reconnecting dimmed) and "End chat and join", and no way in without
stepping down. Focus starts on Stay for a host and on Join as listener for a visitor choosing a role.
Only Leave chat, End chat or choosing another chat leaves one.

A host steps down only by handing the chat over or ending it. While hosting they stay on the stage.
Both pages hide Listen only. The island's own Join voice, which otherwise
leaves a chat for the island's voice, only says so in a toast. Leave chat opens **Choose who hosts
the chat after you leave** with a "Make <name> host and leave" button for each co-host and a Cancel button.
Connected co-hosts come first. The longest-serving connected co-host's button is purple in the standalone app
and amber on the island. The host hands over the chat (`handover`) before leaving. A co-host whose
connection dropped stays listed but dimmed, "Reconnecting…" under it, since handed the chat they would leave it with no
host there; the picker follows them as they drop or come back, and with every co-host reconnecting it says to wait for
them or end the chat. With no co-host, both pages hide Leave chat. End chat remains available. A host's dropped connection
still waits a minute and passes to a co-host, as below.

**OBL** (`src/js/cloud-panel.js`): the same Chats list and chat view in the sheet's cloud tab, through the same shared
modules, so the two apps never drift. Joining a chat by voice there is like taking a call: the island's proximity voice
pauses until the visitor leaves the chat, with no mark over their Ooga (the room's `call-v1`, which keeps their island
voice quiet and their nameplate's voice mark off: the page sends `{ t: "call", on }`, every page hears `call { id, on }`
and finds `call: true` on such a player in `welcome` and `join`). Online Oogas groups players by zone, then lists
app participants under **Ooga Chat**. The island also lists the live rooms under **Active chats** with their speaker and listener counts.
The same holds across devices: a chat tells the island room when a GitHub account takes or leaves its stage
(`chatVoice`, kept in the room's storage as `chatVoices`). The room ends that account's island voice (`voice-moved`,
whose toast says Ooga Chat took it), marks its Ooga in a call on every page, and tells its island page its voice is
elsewhere (`voice-elsewhere`, unless that page is itself in the chat), whose Switch here takes it back: island voice
going live while a chat holds the stage ends the lease there (`yieldVoice`), so one account has one voice either way.

Joining on the island opens **Stage**, the roster. Switch to **Room chat** for messages. Its button
counts unread messages while on Stage. While reading, the map stops drawing and asking for walkers' places. Both views keep the voice controls and the smiley that opens a single
scrolling row of reactions with the hand at the right. The Commons remains a separate island panel with its own
draft and private conversations. Leaving a hosted chat clears its messages and draft. A server without room text
leaves the room composer disabled.

The island shares one footer across the people lists and Ooga Chat. Its smile opens island reactions
until a chat is joined. While in a chat, the smile uses that chat’s socket (`#cloud-chat-reactions`),
and the voice and host actions follow the chat wherever the footer appears. Composers keep their own
emoji buttons. The account lives in the top-right menu. Sign out asks a host first (`signOutFrom`).
If they sign out, a co-host takes the chat over in about a minute, or with none it ends then,
unless they sign back in. A speaker who signs out (or reloads) and rejoins the same chat as the same account within that
minute speaks again by themselves, muted or live as they were: the tab keeps the chat, the account and the microphone's
mute in sessionStorage (`ooga-chat-voice-back`), stamped as the page signs out or goes, and Listen only, Leave chat, End
chat, being moved to listener or removed, or the chat ending forget it.

**Who the island sees in chats.** Each chat tells the island room its title and counts as they change (the Room's RPC
`chatMembers(chat, title, speakers, listeners, ids, people, publisher?, stream?)`, from `reportMembers` in `audience.js`, `summaryOf`): how many of
its rows, a quiet hold's included, speak (its host and co-hosts always, on the stage or not, as its preview and the
Chats list count them; `tally`) and how many listen, and which accounts are there through Ooga Chat's app by id
(`ids`, every one the chat's limits let in: a row whose connections are none of them the island page's own `ob_` principal, `via` "app"),
and by name (`people`: `{ id, login, display, speaking }`, speakers first, at most `PEOPLE_MAX`, 200), so Online Oogas
can list them (the maintainer's ask, 2026-11-25, in place of the earlier rule that no page gets a name). Ordinary reports are at least 2 s apart. A one-shot timer sends the last change in a burst.
Explicit stream link changes join the same ordered queue immediately. Unchanged ordinary reports stay local.
A failed report leaves a pending flag in storage. The next change, alarm or wake sends the current state,
including stream choices, even if everyone is quiet. A successful reply clears the flag. As the chat ends it
sends zeros, kept in its storage (`membersGone`) and sent again from its alarm until the room takes them. The room
(`room-chat-members.js`) keeps each chat's title, counts, app ids and their names, the active gameplay publisher id for pose authorization and the temporary stream link choices in memory and in storage (`chatMembers`,
so a hibernation wake keeps them; an entry stored with names by an earlier version keeps only its counts), replaces
them on each report and drops the chat when nobody is in it, and at the sweep it already runs while players are
connected drops any chat the directory no longer lists, adding no timer. With players on numbered homes, `island` hears
each chat and passes it to every occupied home and venue. The aquarium also receives these reports
when players share one island Room. Each copy applies the temporary choices
to voice permissions and private invitations. The public counts never include the link choices
([One of each shared thing](auth-and-presence.md#one-of-each-shared-thing)). Pages hear it only where the welcome lists
`chat-summary-v1` (on with the `chats` switch, beside `call-v1`): the welcome carries every chat's (`chatSummaries`)
and each change goes to every page as `{ t: "chat-summary", chat, title, speakers, listeners }`, all zero when it
ends. The room also works out one number, how many are in chats through the app and not on the
island, each account once however many chats it is in, again whenever a chat reports or a player joins or leaves, and
sends it when it moves (`{ t: "chat-online", n }`, the welcome's `chatOnline`; relayed to an Ooga Chat member with `mine`, the welcome's `chatMine`, whether its own account is among the number), and the names behind it: every account in
chats through the app and not on the island, each once, speaking if it speaks in any chat, by name, at most 200
(`{ t: "chat-people", people: [{ id, login, display, speaking }] }`, the welcome's `chatPeople`, relayed to Ooga Chat's
members too), sent when the list changes. In both apps the online count in The Commons opens Online Oogas.
The **Ooga Chat** group shows each app participant's name and role across all hosted chats. A player on the island
keeps just their island row. If the count exceeds the names available, the group shows how many more are online.
Press the purple waveform beside an island player to preview their chat. This works for a speaker on
another device and for someone listening on the island. If both apply, the stage wins. Between island
listener connections the most recent join wins. The lookup checks the live directory and current sockets
only on a press. A stale mark cannot join a chat. Your own waveform or a chat you're already in brings
the panel back. A waveform leading to a chat you host elsewhere offers **Back to your chat** before
taking the stage. The app-only group still shows roles across rooms.

The island page (`net.js` `state.chatMembers`,
chat id to a frozen `{ title, speakers, listeners }`, and `state.chatOnline`, emptied with the socket) lists in Active chats one button a chat (`players.js`): its title, whole and wrapping, and its counts under
it ("3 speaking · 12 listening", a count of nobody left out: "1 speaking" while nobody listens; a chat always has its
host as a speaker), "You're in
this chat" on the one the visitor is in, busiest first and then by title. For "N online", `cloud-panel.js` adds the count of app participants
outside the site roster when synchronized. Otherwise `inChats` uses the room's count. A chat pressed
(`cloud-panel.js` `preview`) asks the live list (`/api/chats`), says **That chat has ended** if it is no longer listed,
and otherwise opens the chat's preview, the same pop-up the Chats list opens (`chat-hosts.js` `preview`, standing in
the page's body while the Ooga Chat tab is hidden): its stage, its counts, the Open stage tag, **Join as listener** and
**Ask to speak** (**Join as speaker** on an open stage), either of which shows the Ooga Chat tab and opens the chat there. The chat the visitor is in
already only shows the tab. A host is never asked to join their own chat: it leads the list as **Hosted by you** (amber, with
no Start a chat beside it while it lasts), and pressing it, there or in Online Oogas, goes straight back onto the stage
as host, with no preview; a co-host on its stage sees one button, **Rejoin as co-host**, and no Join as listener. A visitor already in another chat is asked first, **Change chats?** (a modal dialog:
"You're in <title>. Leave it and join <title>?"), **Switch chats** leaving that chat and opening this one, **Stay**
changing nothing and giving the chat's row the focus back. Its host is told instead to hand the chat over with Leave
chat, or end it, first, and offered only Stay.

Chat-only speakers remain in the panel with normal stage audio. The cloud seating helpers are retained with spawning disabled in this pilot.

## Poop throws

In a hosted chat, select another host, co-host or speaker from the stage or Room chat. Choose **💩 Lob poop**
to throw and dismiss the menu, **Volume for you** to adjust a speaker's level, or **View profile** for their Ooga. The same menu shows
your cooldown and their meter. By default anyone in the room can throw once every 10 seconds across their
tabs and devices. Throws are free and silent. Several listeners can hit the same speaker at once. The sender's
portrait is the launch point when visible. Offscreen throws enter at the bottom of the visible roster in the
sender's column. Flights take 0.55 to 1 second based on visible distance and follow the target as the roster
scrolls. Each volley lands at random spots inside the portrait, spaced apart and clear of the countdown.
After five hits, throws reuse those spots with slight variation. Reduced motion skips the arc.
With the stage hidden, throws travel between visible Room chat bylines, or show a short notice if either is missing. There is no personal switch.

Only the host sees **Room settings** beside Requests. Throws start enabled. Set **Poops to mute** to Off for
cosmetic throws or choose a threshold from 3 to 100 (default 5). Choose a lob cooldown, how often a hit
clears, mute duration and recovery time. **Defaults** resets the throw draft. **Apply lob rules** updates throws.
Closing without applying discards throw edits. Open mic works independently. Turning off throws hides the action. A change announces the new rule
and clears unfinished meters. Existing cooldowns, mutes and recovery keep their original deadlines.
The participant menu still shows an active mute or recovery countdown when throws are off.

The server counts a hit when it accepts the throw. The portrait and menu show each hit on landing, with
the mute countdown appearing on the threshold hit. The countdown shows the time left on the server,
so the flight never extends a mute. If there is no animation, the meter updates immediately.
With the defaults, each hit adds one second to the remaining queue. The portrait shows the actual count and the five newest
splats. Older hits drain from the count first, one per second. Once five or fewer remain, each visible
splat fades over its last second, oldest first.
At threshold, the speaker’s voice stops reaching the room for the selected duration (default 10 seconds). Their own microphone setting and
the host's mute are independent. Recovery also defaults to 10 seconds. During both intervals, throws still
fly and cost the sender a cooldown, but cannot add to the meter or extend the silence.

The hosted socket accepts `throw` with `item: "poop"` and `to`, or `throwSettings` with `enabled` and
`threshold` (0 for cosmetic). Optional `gap`, `fade`, `duration` and `recovery` use milliseconds from the shared
policy’s choices. Omitted timings keep their current values. Both use the ordinary request id. The server batches live `throws` frames for
up to 40 ms or 64 hits. A snapshot contains the latest serial, clock, sender deadline and target timers only.
Try `fixture.html?state=contributor&chats=on&throws=demo` and lob one at Sample Oak to see a volley.
Add `&roster=crowd` to have all the sample listeners throw at your target at the same instant.

## Notifications

| Event | Who | What |
|---|---|---|
| a request arrives | host and co-hosts | the Requests count, the cloud tab's unread badge (`sheet.setBadge`) while the panel is not watched, a toast "bea asked to speak" (at most one every 5 s, joined into "bea and 2 others asked to speak"), a soft chime once a burst |
| approved or invited | the requester | the invite card and a toast; a chime |
| declined | the requester | the footer goes back to Ask to speak; a quiet note "Your request wasn't accepted" |
| muted by a host | the speaker | a toast "A host muted you" |
| moved to listening | the speaker | a toast "A host moved you to listening" |
| offered co-hosting | that person | the co-host card, focused |
| accepted or turned down co-hosting | hosts and co-hosts; the host | "bea is co-host now"; "bea said not now to co-hosting" |
| offer withdrawn, or co-host taken back | that person | "The host withdrew the co-host invitation"; "You're no longer a co-host" |
| host handed over | everyone | the badge moves; a toast for the new host |
| removed from the chat | that person | "A host removed you from this chat", back to the list |
| the chat ended | everyone in it | "The chat ended", back to the list |

Screen readers hear every one of these through one polite live region a panel; nothing is announced twice across the
toast and the region.

## Accessibility and phones

- The Chats list is a list of buttons. The roster has one tab stop and supports arrow keys. Enter or Space on a
  tile opens the same profile or participant menu as a press on its portrait or name. Escape dismisses the menu
  and returns focus to the tile or message author. On the island, the room panel stays open while Escape leaves
  the message editor or dismisses a confirmation, the reaction tray or the emoji picker.
- The queue is a list whose rows each have two named buttons ("Approve bea", "Decline bea").
- The invite card takes focus when it opens (it is the one thing waiting on the person) and closes on Not now or
  Escape.
- On both the island and in Ooga Chat, the stage and Room chat use the same participant menu for throws
  and moderation. The current roster and ranks determine the actions, even on earlier messages. The menu opens
  beside the tile or author on desktop and in a bottom sheet at 680 px and below. Make host uses the same placement.
  Every other speaker's menu has a personal volume slider, even when throws are off. Its arrow keys change
  the same level as the slider in their profile. When no actions are available, a press opens the profile
  directly. The Commons always opens profiles directly.
- Each pop-up uses the [shared glass](hud-layout.md#the-look) and joins `pad-focus.js`. Primary actions are
  purple in the standalone app and amber on the island. Destructive actions stay red.

## Server

- **One Durable Object a chat.** The `Audience` class, today one object named `audience` for both zones, becomes one
  object a chat, named `chat:<id>` (`<id>` a random 16-character token). It keeps its sockets, roster model, leases,
  media broker, reactions and limits, and gains the roles, the queue and invites. The `audience` singleton goes unused.
- **One directory.** A new class `ChatDirectory` (`worker/src/chat-directory.js`, migration `v6`, binding `CHATS`),
  one object named `chats`: the live chats (id, title, zone, host, counts). The shared chat policy sets
  `CHATS_MAX` for the directory and sizes room snapshots to cover it. `STREAMS_MAX` in the directory
  controls simultaneous gameplay streams. The directory allows one chat a
  host, a start a host every 5 minutes (`START_GAP_MS`). A chat tells it its counts and host whenever they change
  (`update`) and when it ends (`end`). It also keeps which chat each account last took the stage in (`claim`,
  `release`): taking the stage in another chat ends the lease in that one (`yieldVoice`), so one account has one
  voice. It runs no timer.
- **Switches.** The island's `OOGA_CHAT_FEATURES` names `chats` (`bridgeFeatures(env).chats`): by itself it turns on
  the island's own routes, and with `bridge` the bridge's. The edge's `FEATURES` names `chats` too
  (`effective(...).chats`, which also needs `listen`); its bootstrap then lists `features.chats`, `paths.chats`
  (`/api/chat/chats`) and audience protocol 2 in `protocols.audience`.

### Routes

| | Ooga Chat (edge, `worker/chat/src/chats.js`) | The island (`worker/src/chats.js`) |
|---|---|---|
| live chats | `GET /api/chat/chats` → `{ chats }` | `GET /api/chats` → `{ chats }` |
| modes | `none` for Voice Only | `none` or `live` |
| a chat's preview | `GET /api/chat/chats?chat=<id>` | `GET /api/chats/<id>` |
| start one | `POST /api/chat/chats` `{ title, zone, open }` → `201 { chat }` | `POST /api/chats` `{ title, zone, open }` → `201 { chat }` |
| player waveform | — | `POST /api/chats/player` with `{ player }` returns `{ chat }`, one public list entry or null |
| a chat's socket | `GET /api/chat/audience?chat=<id>` | `GET /api/chats/<id>/live` |
| its media | `POST /api/chat/media/<op>?chat=<id>` | `POST /api/chats/<id>/media/<op>` |

In the [pilot](#voice-only-pilot), a Voice Only POST may first return a private,
uncached `200 { allowance: { ms, bytes, resetAt, low } }`. Repeat the same POST with
`voiceReset` set to that reset time. This only acknowledges the displayed period.
The server controls the payer, limits, reservation and delivery reports. A changed
period returns a new quote. Exhaustion returns `voice_exhausted` (403).

In the [Go Live pilot](#go-live-pilot), `allowance` describes gameplay. A new
island chat also gets `allowance.voice` in the same format. Confirm with
`streamReset` and, for a new chat only, `voiceReset`. For an upgrade use the
authenticated `gameplay` action `start` on the same island connection for both
requests. The quote reserves nothing. `stream_exhausted` and `gameplay_required`
return 403. The response never includes the grant source.

Both need a session. Only `open: true` enables Open mic at creation. Omitting it keeps approval on.
A list entry is `{ id, title, zone, host: { login, display, character }, startedAt, speakers,
listeners, open }`, never an account id, busiest first then newest; a preview is `{ chat, stage, listeners, requests }`,
`stage` the host, co-hosts and speakers as rows (no request or `self`); the island's is read through a 2 s edge cache. Starting
one requires an allowed GitHub ID. An unreadable list returns `unavailable` (503). Possible refusals include
`bad_title` (the island's chat policy, at most 60 characters), `zone_unavailable`, `already_hosting` (409),
`rate_limited` and `chats_full` (with `retryAfter`), `capability_required` (403). A chat id is 16 characters of
base64url. A socket or media call for a chat the directory doesn't list never reaches an object: the edge closes the
socket with 4404 and the island answers 404. The island hands a chat its own principal, `ob_<GitHub id>`, with the
account's Ooga, and no avatar (an Ooga Chat avatar is that origin's alone; the island draws the Ooga's face).

### The chat's socket (audience protocol 2)

Everything audience protocol 1 has (docs/ooga-chat-app.md), with these differences.

- **Join** is `{ "type": "join", "protocol": 2 }`. A chat with no land (`chat.zone` `none`) keeps its roster in the
  `main` zone, which is the zone its frames name. The zone is the chat's own; a `zone` naming another is refused
  (`error`, `zone_unavailable`). Protocol 1 on a chat closes it with 4426.
- **Snapshot** carries `chat: { id, title, zone, startedAt, host, cohosts, offers, open }` (`offers`: who holds an
  open co-host offer) (the host's and co-hosts' participant
  ids, and whether the stage is open); `{ type: "chat", chat }` sends it again to everyone whenever the host, co-hosts or
  the open stage change. An `invited` notice from an open stage carries `open: true`.
- **Rows** carry `rank` (`host` or `cohost`, absent for everyone else) with `rankSince` (ms, when a co-host was made
  one) and, while one is open, `request` (`asked` or `invited`) with `askedAt` (ms; the queue's order, oldest first).
  `since` (ms) is when a speaker took the stage, or when a listener's earliest connection joined; `via` is `island` or
  `app`, the app they listen or speak from (an island page's `ob_` principal, else Ooga Chat).
- **Order** in a chat, in both apps: the host first, then co-hosts, the longest-serving first (`rankSince`), then
  speakers, the longest on stage first (`since`), then listeners with an open request, the longest-lived request first
  (`askedAt`; an invited listener at the head of the rest), then the other listeners, the longest here first (`since`);
  ties by name, then id. A host or co-host is a
  speaker: `role` is still `speaker` only under an active lease.
- **You** adds `rank` (`host`, `cohost` or `""`), `request` (`asked`, `invited` or `""`) and, while invited,
  `inviteUntil` (ms). `speak` is `eligible` exactly when the visitor may take a lease now (a rank, a live invite, or a
  place on the stage), so the app's Join voice flow is unchanged: Start speaking on the invite card is Join voice.
- **Requests**, each `{ type, requestId, ... }` answered by `{ type: "result", requestId, ok, error?: { code,
  retryable, retryAfter? }, you }`:

  | type | fields | who |
  |---|---|---|
  | `ask` | | a listener choosing Ask to speak |
  | `cancel` | | the asker: Cancel |
  | `decline` | | the invited: Not now |
  | `invite` | `id` | a host or co-host, to anyone they outrank who isn't on the stage |
  | `answer` | `id`, `approve` (boolean) | a host or co-host, to an open request: approve is an invite |
  | `mute` | `id` | a host or co-host, to a speaker they outrank |
  | `demote` | `id` | Move to listener, the same |
  | `cohost` | `id`, `on` (boolean) | the host alone: on offers co-hosting; off withdraws an offer, or makes a co-host a plain speaker |
  | `cohostAnswer` | `accept` (boolean) | the person offered co-hosting: Accept (a co-host, on stage at once) or Not now |
  | `handover` | `id` (a co-host) | the host alone |
  | `remove` | `id` | a host or co-host, to anyone they outrank |
  | `allow` | `id` | a host or co-host, to someone removed: Allow back |
  | `open` | `on` (boolean) | the host alone: an open stage |
  | `end` | | the host alone |

  `setRole`, `setMic`, `reaction` and `hand` are protocol 1's. Refusal codes: `not_host`, `not_allowed`,
  `already_allowed`, `not_asked`, `not_speaking`, `cooldown`, `rate_limited`, `queue_full`, `cohosts_full`, `removed`,
  `ended`, `malformed`; `setRole` speaker without leave is `not_allowed`. A speaker a host muted may unmute themselves
  with `setMic`; until then their voice is not pulled by anyone.
- **Notices**, `{ type: "notice", kind, id?, by?, until?, reason? }`, to whom they concern:

  | kind | to | means |
  |---|---|---|
  | `asked` | hosts and co-hosts | `id` asked to speak |
  | `not_now` | hosts and co-hosts | `id` turned an invite down |
  | `invited` | the invited | `by` invited them; good `until` |
  | `declined` | the asker | `by` declined their request |
  | `expired` | the invited | their invite lapsed |
  | `muted` | the speaker | `by` muted them: the page mutes its microphone |
  | `demoted` | the speaker | `by` moved them to listening (their lease has ended) |
  | `cohost_offer` | that person | `by` offered them co-hosting (`again` when it came back as they left the stage) |
  | `cohost_retracted` | that person | `by` withdrew the offer |
  | `cohost` | hosts and co-hosts | `id` accepted and is a co-host |
  | `cohost_declined` | the host | `id` turned the offer down |
  | `uncohost` | that person | `by` made them a plain speaker |
  | `host` | everyone | `id` is the host now (`by` the old host on a handover) |
  | `removed` | that person | `by` removed them; the socket then closes with 4403 |
  | `ended` | everyone | the chat ended (`reason` `ended` or `host_left`); every socket then closes with 4404 |

- **Removed list**, `{ type: "removed", list: [{ id, at, login, display }] }`, earliest first, to hosts and co-hosts
  alone: after their snapshot, whenever it changes, and to anyone who becomes host or co-host. Refusal `not_removed`.
- **Close codes** add 4403 (removed: don't reconnect, back to the list) and 4404 (ended or unknown: back to the list).

- **Pure model.** The rules live in `worker/src/chat-roles.js`, pure and allocation-light
  (`worker/test/chat-roles.test.mjs`), and the objects are checked through a fake host
  (`worker/test/ooga-chat-hosts.test.mjs`): every rule in this file (who may do what to whom, the caps, the queue, invites,
  cooldowns, the host hold and succession, removal, one lease an identity).
- **No idle timers.** A chat's alarm is set only for the earliest of a held host's minute, a held place on the stage,
  a quiet hold's 5 s and its end, an invite's 60 s, a pending lease, a re-authentication, or a word the island room has yet to take
  (kept and retried even after the chat ends, the one thing an ended chat keeps until it is delivered); an empty chat with nothing pending sets none and hibernates. Roles, queue,
  invites and removals are stored (they are small), and the sockets' attachments carry each connection, so a woken
  chat carries on at the same revision.
- **Limits.** Control actions share the socket's existing bucket (10 a second, burst 20); a request at most once every
  10 s an identity, 60 s after a decline; one chat started an account every 5 minutes; a title through the island's
  `chat-policy.js`.

### Broadcast camera

In island setup, **Stream camera** appears below **Go Live**. **My View** follows the host’s gameplay
and starts selected. **Fly the drone** opens a private preview. After **Done**, the check moves to
**Drone view**. Select it again to adjust the shot or choose **My View** to return to the player.
Confirm the warning to start the stream. On the broadcasting island, tap the **LIVE** badge
to reopen the same camera choices. **Fly the drone** moves the picture viewers see immediately.
**Done** leaves **Drone view** selected. Tap it to adjust the live shot, or choose **My View** to
follow the player again. While the stream connects, drone flight waits for confirmation.

In the public Mainland and DSB exteriors, **Fly the drone** moves the camera away from the player. Fly with WASD and Q/E, drag or use arrows to aim and use +/− for zoom. On a controller use the sticks, bumpers for height and triggers for zoom. **Done**, Escape, A or B leaves the drone hovering exactly where it is. Reopening the drone controls resumes from there. There is no mount to choose. The dashed crop guides are for composition only. **Preview fit** shows the entire frame in the chosen screen shape. All watchers receive the same frame.

Before the broadcast the flight is private, and a tap toward a shot also moves the drone. On air it moves the published lens itself. While **Start stream** is pending the dialog keeps the shot and blocks dismissal. If it becomes unsafe before the room connects, gameplay stays paused until an explicit resume. **My View** in the camera controls returns to the player and releases them while the shot catches up.

Start **My View** in any gameplay zone. It follows you into caves, HQ, DSB buildings, the Sphere, the Deep, Valhodl and the arcade games. Retro cabinets show their game screen. The character editor is separate from gameplay.

The drone can fly throughout its public exterior. The distance readout tells you how far it is from you. Once you park it, you can move anywhere in that zone without moving the shot. Entering another zone switches to **My View**. Viewers stay connected while a destination loads.

**Your stream follows you into private rooms.** Viewers can see your gameplay in personal bedrooms, the locked Conference Room and private poker suites once you have access. They see your own cards as they land at poker and blackjack, including split hands. Use **Stop stream** before entering or sitting down if you want privacy.

Room PINs, bedroom screen shares, chat and menus stay off camera. While a room checks access, the game picture and sound wait. Longer waits show **Gameplay hidden**. The first admitted frame restores **My View** and your previous game sound setting. Voice chat continues separately.

A live drone keeps broadcasting if you switch tabs or windows. The browser can still slow or suspend a hidden tab. **My View** pauses when hidden. Use **Stop stream** to end the broadcast before leaving the tab.

The drone passes through ordinary walls, trees and ground during preview, live flight and return, and can be left inside scenery. When the lens touches Mainland rock, the preview and feed show the stone texture until the lens clears it. Flight and Soundscape continue. At a protected boundary the drone holds its last public position. Mainland reserves the underground levels for HQ. Soundscape always stays with the player.

During live publication other players see a blinking tally on the camera. In first person a hovering drone stands behind the host while the feed stays at the host’s eyes. While the host flies it, the planted Ooga turns to watch the drone while holding the twin-stick remote. Directly overhead the head tilts up and the body keeps its last heading. Other players in the same public scene see the pose and tally even if they join mid-flight without opening the stream. Leaving it or returning clears the remote and gaze immediately. The private candidate and its controls are never reported in the avatar pose.

### Gameplay signaling

The authenticated `gameplay` action `start` reserves a stream slot for an existing Voice Only room after any required confirmation. The directory rechecks host access and the stream limit. The other actions require a Go Live room. The island host publishes one picture and one game-audio track. Each viewer negotiates a separate receive session after Watch gameplay. The server binds each negotiation to the current socket. The room reserves at most 25 seats or a lower sender limit including in-flight negotiations, expires incomplete negotiations after 30 seconds and releases them on close. A paused or stopped publication drains all of its viewers. The stage, voice leases and room text continue. Stop stream converts the chat to Voice Only and releases the directory reservation.

### Share and Watch

Both production Share buttons and clipboard fallback use `https://ooga.chat/<chat-code>`. The two staging sites share links to the corresponding standalone staging app, whose room directory is separate. The edge serves the standalone app in place for a 16-character room code. The normal sign-in and room preview still apply. Opening the address never opens the island or subscribes to video.

A listener can press **Open Ooga Booga Land**. A new tab restores that visitor’s own last valid position or uses the normal spawn. Both tabs must have the same signed-in GitHub identity. The new tab opens the room panel with playback held and the microphone off. **Move audio here** prepares audio under the click. Only when that succeeds does the original tab close any video receiver and leave before the destination plays. Cancel or a failed check leaves the original tab listening. Video needs another **Watch gameplay**. A mobile browser may suspend a background tab independently of the handoff.

Watch gameplay creates a receive peer. The viewing area then keeps its size until the viewer closes it. When the host drops or pauses, the peer and its last frame are destroyed, words take the picture's place, and a new peer opens by itself once gameplay is live again. A viewer's own reconnect to the same chat does the same. After three failed tries the area offers **Try again**. Controls under the picture adapt to the available width and include state, game sound, volume, fullscreen and close. Closing it discards the picture and Soundscape together. All stage audio remains independent. A single game video track targets 720p at 30 fps, capped at source resolution, with a 360p fallback. Playback preserves the source shape across rotation.

**My View follows the host into private rooms after admission and shows the host's own poker and blackjack cards.** Choose **Stop stream** before a private visit or hand to keep it off camera. During travel viewers stay connected with gameplay hidden and game sound muted. Leaving an outdoor drone area switches to My View. A live drone can keep streaming in a hidden tab. Hidden My View pauses until the host resumes. Hosts who take over the chat or reconnect must confirm the privacy warning before publishing on that connection.
