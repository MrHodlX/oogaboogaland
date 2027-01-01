# The banner's bell and review notices

Every notification for a signed-in visitor sits under one bell in the banner, beside Menu. It
holds two kinds:

- **On the island**: what the panels count while the visitor is not looking at them. Players signing in and out
  (`players.js`), runs of new lines in The Commons (`chat.js`) and requests to speak in a hosted chat (`cloud-panel.js`).
  `sheet.js` keeps these lines for the page (`notices`, `subscribeNotices`).
- **Your updates**: reviews and merges of the visitor’s pull requests, plus **Character updated** when a new baked
  character revision (including a pet model edit) is accepted from their own repository, the mainland expansion notice for custom-room owners and private bedroom grants.
  A grant links to the owner's current room on the map. Removing access deletes the link silently.
  Dismissing a notice never changes access.
  Switching companions in a [pet collection](character-repos.md#personal-pets) alone sends no receipt. The Worker keeps these for a week
  and delivers them privately to the owner. Character receipts link to the accepted commit and confirm publication,
  not on-screen rendering. An unchanged, invalid or withdrawn revision produces no receipt.

A live knock appears in the same bell with Give Room Access and Decline.
It expires after a minute. Turning on Do Not Disturb at the door or in
My Room clears pending requests from the bell, including when the owner
is outside HQ. Only a successful grant produces a receipt.
Unlike saved updates, knocks never accumulate for offline owners.

Menu shows the unread count for each panel.

## Room guidance

With personal bedrooms enabled, **Your updates** can also show one current
room task. Select a row with a door to find it on the map. The bell checks
when signing in, reconnecting, opening the list and after room actions.
Reading it clears the count for that task this visit. No pop-up or receipt
is sent. A reservation hint expires with the hold.

| Your situation | Next step |
| --- | --- |
| A door reserved for you | Copy the claim prompt in Room controls, publish and check before expiry |
| First in line | Wait for the reservation to end |
| Missing file or invalid design | Restore the room file or validate and preview the proposed correction |
| A door conflict or change during publication | Recheck the current assignment before trying again |
| A repository update or a move leaves furniture blocked | Review the highlighted item at your door |
| Private layouts kept after relinking | Preview in My Room and confirm a selection to show it |

The migration card handles a room sync problem when it already offers a
repair. When **Check now** clears that problem the bell checks for the
next room step. A temporary read failure keeps the original reservation
deadline and read status. Players without a pending step see no room task. Leaving a room
unfurnished is a complete choice.

## Moving your Ooga (`src/js/character-move.js`)

The signed-in owner sees one card for the work still to do. It counts once. On desktop, × puts
away the pop-up for this visit. On a phone a toast points to the same card.

When only editable source or optional backups are missing, **Dismiss backup reminders** or
**Clear all** turns off these reminders for this account in this browser. Other open tabs
follow the choice. Dismissal stops automatic rechecks after copying the message and makes
no change to the repository. If the browser blocks storage, dismissal lasts for this visit.

Publication, renames, folder upgrades, retries, sync errors and holds stay pinned even when
backup reminders are off. If a check finds a publishing problem after dismissal, it still
appears in the bell.

| What the island sees | What the card offers |
| --- | --- |
| A custom cast look without a personal publication | Start a public `ooga` repository or use the linked one. Download the current look for review |
| A linked `ooga-characters` repository | Rename in place, preserving the numeric ID and history |
| Standard 1 | Move the declared folders and manifest together to standard 2, preserving character data |
| A published cast design without the usual editable file | An optional check for alternate sources and a [local comparison](character-repos.md). A missing conventional path alone cannot prove the source is absent |
| A published design with missing backup files | Expand the missing backup paths for the current portrait, original builder, individual fit or historical Chat tile. Pinned offline copies use their reviewed files, including the original shell |
| The current revision is held, with or without a rollback | “Your Ooga update is on hold” asks the owner to check again later. It makes no claim about which look is visible |
| A sync problem | Resolve that first. A pause or daily limit calls for waiting. A room problem calls for checking the room |
| A current layout with no known steps | No migration card |

**Copy message for my clanker** combines the known steps. The agent checks ownership and asks before
publishing or renaming. Only an unpublished cast look downloads `<handle>-ooga.json`, baked as worn.
Existing published designs stay in place, including those under a former name. An editable builder
is optional. The island never requires a pet, outfit, movement or bedroom for migration.

The copied message asks owners with a standard 1 checkout to
[plan and verify the move](character-repos.md#upgrade-a-standard-1-checkout)
before adding backups. For missing source it preserves the published body
even when an older rig needs authoring help. The message includes a local
source check for a missing editable file. For older bodies without a stamp,
only the owner can supply a new export for comparison. Owners can compare the
[individual files](character-repos.md#check-a-published-migration) locally.

The [completion tool](character-repos.md#finish-a-partial-migration) prepares additions outside
the checkout. A generic Chat portrait never becomes a player task.
When the last step clears, the card goes away. After a handoff or recheck,
the island can confirm a visible publication and the presence of backup
files. A held or rolled-back revision cannot trigger this confirmation.
When a player wears a [saved Ooga](ooga-plus.md#saved-ooga-bodies), the
repository check still uses the linked file. The live confirmation uses
the edition other players can see.
A reviewed offline copy is mentioned only when the account and linked
repository IDs match OBL's approval. The current design may have changed.

GitHub file headers cannot verify file contents. The copied backup instructions
include a [private comparison](character-repos.md#check-your-progress-privately)
that checks your files and original archive independently. A previous report
can show how the remaining work changed. Keep both reports local.

The private [repository status](character-repos.md) is read on sign-in and when the player's
character changes. **Check now** also finds a rename, layout change or file-only commit.
If metadata is temporarily unavailable during an update, the card offers a retry.
After a handoff the visible page checks every 20 seconds for up to 20 minutes. When only
optional files or a metadata retry remain, automatic checks read the synced commit without
using the owner's daily file checks. **Check now** still requests a fresh sync. The account's
copy time in localStorage lets a reload resume checks for up to two days. Successful completion
clears it. A timeout on reload resumes the retry card only for a recent handoff.
A publishing hold stops polling.

Folded under it, for a player with no agent, where the Worker can save to repositories:

1. **Make your repository** opens GitHub's new repository page with the name, description and public already filled in.
   Add a README, then create `ooga.json` containing `{"standard":2,"characters":[]}` to opt in.
2. **Let the island save to it** opens the GitHub App's install page, for that one repository.
3. **Move my Ooga** looks for the repository at once, says what is missing if it cannot be used yet, and otherwise
   opens the studio on their Ooga, where **Save my look** bakes it and writes it there.

## The bell (`src/js/notification-bell.js`)

- **When it shows.** The bell shows in every scene but the character studio, signed in or out. Its badge is the number of
  everything unread: unseen reviews plus the panels' counts (`sheet.notices().unread`), written "99+" past 99.
- **Signed out**, which has none of them, its list holds only a line on what signing in brings and Sign in with GitHub
  (`net.login`), or, on a page with no backend, a line saying this copy can't sign in; no rows, Clear all or foot.
- **Opening it reads everything.** Pressing the bell opens the list under it. Unseen reviews are marked seen on the
  page, and each one gets an orange dot while the list stays open. Each counted panel hears `sheetview`
  (`sheet.acknowledge`), just as opening the panel would, so `players.js`, `chat.js` and `cloud-panel.js` clear their own
  counts. The island lines that were read move into the list's snapshot, newest first, at most 12, with an "N earlier"
  line for the rest. The snapshot clears when the bell closes or the owner presses **Clear all**.
- **Island rows** are buttons. Each shows how long ago its line was heard (a run of messages, its latest), as a review
  row does; the "N earlier" line and the pop-up cards show none. Pressing one closes the list and opens that panel
  (`sheet.selectTab`).
- **Review rows** link to the review on GitHub, in a new tab with `noopener noreferrer`. Each shows:
  - the reviewer's picture from this origin (`/api/avatar/<id>`), or their initial if it does not load.
    Hiding their custom look shows their default Ooga here too. Watchtower gets a drawn lookout tower.
  - who reviewed and how long ago
  - the pull request's number and title
  - a chip, coloured by tone:

    | Review | Chip | Tone |
    |---|---|---|
    | Approved | Approved | green |
    | Changes requested | Changes requested | amber |
    | Commented | Commented | plain |
    | Watchtower, no required fixes | its verdict line as written | green |
    | Watchtower, N required fixes | its verdict line as written | amber |
    | Watchtower, anything that mentions malicious code | Possible malicious code | red |

  - a × button that removes that review.
- **Clear all** removes every review, clears read island lines and dismisses an optional
  backup reminder if shown. With no reviews in the list it sends no deletion request.
- **A new review** rings the bell (no animation under reduced motion) and plays a soft two-note chime. The chime plays only
  after the page has had a gesture, at the game sounds' level, and never while muted. An `aria-live` line says it
  politely, for example "New review on #1125: 10 required fixes". Island notices do not ring, because they already toast.
- **Pop-ups.** On a desktop (`popsUp`: wider than 720px, a fine pointer) each new review
  and each island line the panels add (`sheet.subscribeNotices` hands the bell the line it added or grew) also pops up
  under the rail as a card made from its list row (`#notification-pops`): at most three, newest on top, each gone after
  six seconds unless the pointer rests on them, a run of messages in The Commons growing in its one card. A click does
  what the row would (a review opened there is marked seen), × puts the card away and leaves it unread, and opening the
  list puts every card away. An island line is said on the `aria-live` line too, and `players.js` leaves its "… is
  online" toast to the card there.
- **Other tabs** of the same browser follow reviews arriving, being seen, removed and cleared over the `ooga-reviews`
  BroadcastChannel.
- **When reviews are read.** There is no timer. The page reads them on sign-in, on each room welcome (a page back from a
  dropped socket picks up what it missed), and when a tab that is shown again has not read them for a minute.
- **Placement.** The list opens under the bell beside Menu and stays inside the window. Sign out lives in Menu.
- **Controller.** A pad drives the list through `pad-focus.js` (`#notifications` is one of its layers).
- **Moving your Ooga.** See below; `&move=1` beside the fixture shows it.
- **Fixture.** `?debug=1&reviews=fixture` shows five samples (four reviews and a merge), signed in or not, and reads none.

## The Worker (`worker/src/review-notices.js`)

### Mainland room update

After the wider rooms go live, the release sends one bell entry per affected account.
The entry links to [the layout change](https://github.com/OogaBoogaX/oogaboogaland/issues/1764).
The page reads it on the usual bell refresh, including on the next sign-in. The Worker
uses a reserved negative ID for this account-scoped entry. It shares the bell's retention,
seen and dismissal rules.

### Character receipts

The character publisher stores one receipt transactionally with an accepted revision, deduped by player, handle,
commit and digest. Its signed-in owner can read, mark seen and dismiss it through the same bell endpoints; other
accounts cannot. The numeric API ID is negative to keep it distinct from GitHub IDs. The most recent 30 total notices per account (reviews,
merges, room and character updates together) stay for up to one week. Account deletion removes them.

### Webhook: `POST /api/github/webhook`

GitHub's `pull_request_review` and `pull_request` webhooks, signed with the `GITHUB_WEBHOOK_SECRET` secret.

| Condition | Status |
|---|---|
| Not a POST | 405 |
| No secret set, or no database | 503 |
| Body larger than 1 MiB | 413 |
| Bad `x-hub-signature-256` (HMAC-SHA256 of the raw body, checked in constant time) | 401 |
| `ping` event | 200 |
| Any event other than `pull_request_review` or `pull_request` | 202 |
| Malformed JSON | 400 |
| Not a review or merge worth telling anyone about | 202 |
| The author has no island account | 202 |
| Stored | 201 |

A review is worth a notice only when all of these hold:

- The action is `submitted`.
- The repository's owner is `OogaBoogaX`.
- The ids are whole numbers.
- The review links to `https://github.com/`.
- Its state is approved, changes requested or commented. A Watchtower review is the exception to that rule; it carries
  the hidden `<!-- watchtower:reviewed=<head> -->` mark (or a supplemental review's
  `<!-- watchtower-supplement:reviewed=<head> -->`, which another maintainer's Watchtower posts under their own
  account), and its chip is its `**Verdict:**` line.

Who gets one:

- Watchtower reviews count even on the author's own pull requests.
- Anyone else reviewing their own pull request is no news.
- Watchtower's ` (N required fixes)` suffix is taken off the title, since the verdict already says it.

A merge (`mergedFrom`) is worth a notice when the action is `closed` with `merged` true, in an `OogaBoogaX` repository,
with whole-number ids and a `https://github.com/` link, and someone other than the author merged it. Its state is
`merged`, its reviewer whoever merged it, its `verdict` the branch it went into (the chip reads "Merged into rock"), and
its id `MERGED_BASE` (2^52) plus GitHub's pull request id, so it never meets a review's. A redelivery keeps one.

After storing a notice, the webhook pushes it to the author's page through the island room's binding-only RPC
`notifyReview(id, notice)`. That RPC sends `{ t: "review", notice }` to the page when the account has a live,
unheld connection. Push errors are swallowed: the notice is already stored, and the page reads it at its next look.

### Storage

D1 `review_notices` (migration `0024_review_notices.sql`; `0025_review_notices_merged.sql` lets `state` be `merged`). A row is one review or merge:

- GitHub's review id
- the author's numeric account id, as `player_id` (`ON DELETE CASCADE`)
- when it arrived and whether it has been seen
- the repository's name, the pull request's number and title
- the reviewer's login and numeric id
- the state and the verdict
- the review's URL

Rules:

- **Who is kept.** Only an account that has signed in on the island (`last_login_at > 0`) and is not banned. An Ooga
  Chat-only contributor record never gets one.
- **One per thread.** A newer review by the same reviewer on the same pull request replaces one not yet seen.
  Watchtower's reviews and a human's are kept apart, so a run of replies to review threads is one notice.
- **Retention.** At most 30 a player (`CAP`), kept 7 days (`RETAIN`). Every webhook prunes, and the daily `scheduled`
  run prunes too.
- **Deleting an account** (`DELETE /api/me`) deletes its notices.

### Page API

These routes need a signed-in island account with an Ooga. Anything but GET must come from the site's own origin.

- `GET /api/reviews`: `{ reviews: [...] }`, newest first. Each review has `id`, `repo`, `number`, `title`, `reviewer`,
  `reviewerId`, `state`, `verdict`, `url`, `at` and `seen`.
- `POST /api/reviews/seen` with `{ ids }`: at most 30 ids; marks the account's own reviews seen.
- `DELETE /api/reviews/<id>`: removes one review. `DELETE /api/reviews`: removes them all.

`/api/me` says `reviews: true` when the Worker has its database. The page reads none without that flag.

## Setup

1. Apply the migration. The deploy workflows run D1 migrations.
2. Make a random secret and set it on each Worker:

   ```bash
   npx wrangler secret put GITHUB_WEBHOOK_SECRET --config wrangler.production.jsonc
   ```

3. In the OogaBoogaX organisation's settings, add a webhook:
   - **Payload URL:** the site's `/api/github/webhook`
   - **Content type:** `application/json`
   - **Secret:** the same secret
   - **Events:** "Pull request reviews" and "Pull requests" (only a merge makes a notice)

   GitHub's ping should come back 200. Staging can have a webhook of its own, pointed at the staging Worker.

Without the secret the webhook answers 503 and the bell shows only the island's notices.
