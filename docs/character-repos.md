# Characters from contributors' own repositories

With [open joining](open-joining.md), sign in with GitHub to play. To share a
custom look, publish it in your own public `ooga` repository. If you already
use `ooga-characters` or a linked repository you renamed, keep its history
and existing layout. The island reads the default branch. Only when joining
is closed does a newcomer without a cast entry need a joining PR.

Staging and production both read personal repositories (`CHARACTER_REPOS`).
Each has its own GitHub App for [saving from Studio](#saving-from-the-island).
[Make your Ooga](make-your-ooga.md#10-your-own-character-repository) covers
setup, baking and publication.

## When a change appears

The island ships its [built-in cast](character-bundles.md) with each game release.
Ooga Chat bundles the cast for profile previews and ships its own [face sheet](ooga-chat-app.md#artwork).
Both clients install verified personal revisions without a game release. The island receives socket hints.
Chat asks for the Oogas its portraits and profiles need through its public bridge. Both check an opaque
change stamp while visible and on return. Apply migration `0054_appearance_publication.sql` before rollout
so the stamp includes first publications and changes to bodies, pets and movements as well as withdrawals
and moderation decisions. A changed stamp prompts a fresh authorized read. It never grants access.
A failed download or digest check leaves the last good look in place.

Older tabs receive a 404 for the retired catalog and keep their bundled cast.
The Worker leaves historical catalog files and portraits in storage.

## What exists now

- `src/js/character-baked.js`, shared unchanged by the page and the Worker: `validate` (the whole check),
  `restore` (a baked file back into the template `models.templateFor` returns), `bake`, `entry`, and the
  [packed copy](#the-packed-copy)'s `pack`, `unpack` and `read`.
- `npm run character:bake -- <handle> [out.json]`: builds a character from `src/characters/` in the suite's Chrome and
  writes it baked, checked by the same validator.
- `node scripts/character-repo.mjs <owner>/<repository>`: reads a repository at its head commit, checks the manifest,
  each file and that every character belongs to the repository's owner, and writes `src/characters-baked/<handle>.json`
  with its provenance in `src/characters-baked/sources.json` (repository and owner by numeric id, and the commit).
- The build joins `src/characters-baked/` into the cast beside `src/characters/`. A baked file beside a code file for
  the same handle is that character's published revision, worn over its code (`characters.publish`); one alone is the
  character. Each code file's SHA-256 rides with it (`characters.setSource`), and the identity check counts baked owners.
- All 70 characters of the cast bake, pass the validator and restore to the same nodes, meshes, heads and pixels as
  their builders make (vertices are kept at 32 bits, the precision the renderer draws). Sizes: median 282 KB, the
  largest (Bitclank-Bill) 1.45 MB; 24 to 88 KB over the wire with brotli.
- `worker/src/character-repos.js` (migration `0022_character_repos.sql`), on while `CHARACTER_REPOS` is "1":
  - Nothing is linked by hand: the repository is `<login>/ooga`, public, on the player's own account, found
    by that name and a valid manifest, with a fallback to `ooga-characters`, then followed by GitHub's numeric id (a rename keeps it; a transfer, deletion or turning private
    withdraws everything it published). `GET /api/characters/repo` says what was read for the signed-in account;
    `POST /api/characters/repo/sync` is Check now.
    The [migration notice](review-notices.md#moving-your-ooga-srcjscharacter-movejs) adds `?migration=1` to either
    request. Only this private reply includes the account ID and a layout hint from the synced head.
    After a successful sync the Worker can read one bounded manifest and check up to five conventional
    paths by HEAD under one deadline, subject to the character read limiter per owner. These are the
    editable source, portrait, original builder and, where applicable, fittings and a historical Chat
    tile or pinned shell. The reviewed cast determines the list. These checks do not change publication.
    A 404 indicates a missing path. A failed request is inconclusive. Presence alone cannot verify contents.
  - Reading: on sign-in; at once on a push, from the island App's webhook or the repository's own
    (`POST /api/characters/push`, unsigned, limited per address and used only as a nudge: it names a repository the
    Worker already reads, by id, and the Worker reads it from GitHub as always, at most once every 10 s an account; an
    installation number can request verified discovery as described below); about once a minute from the island room's
    existing sweep for connected players with a repository (at most four a sweep, the longest unread first, after the
    sweep's evictions); and from `/api/me` at most every five minutes. A known repository costs one conditional request for its
    head commit by id (a 304 while nothing was pushed, which GitHub does not count against the token's limit); who owns
    it and whether it is public is checked again when that moves and at least daily. An account with no such
    repository is looked for again on sign-in or once a day, one lookup per candidate name. An unchanged
    repository costs one conditional request (a 304). Each character must pass the validator, belong to the owner's
    login, be in the island's cast as that login's or, with open joining, be named by that login (otherwise a new Ooga
    joins with one small plain-data pull request, a joining file, section 8 of make-your-ooga.md), and not be published by another account. A file that fails keeps its last good revision and the reason
    is shown in `error`; a character the manifest stops naming is withdrawn.
  - Storage: the canonical JSON gzipped by its SHA-256 in R2 (`CHARACTERS`), its row in D1; without the bucket, and
    for a revision from before it, the bytes are in the row. Deleting the account deletes the link and everything it published.
  - Public: `GET /api/characters/published` (the cast's, at the edge for 30 s; `?handles=` answers for the players a page names) and
    `/api/characters/published/pack/<digest>` (the same file [packed](#the-packed-copy), which current clients fetch
    first) and `/api/characters/published/json/<digest>` (the immutable JSON, where there is no packed copy or a browser
    cannot open one). For the JSON the Worker decompresses the stored gzip and sends it plain, leaving transport
    compression to the edge. The older
    `/api/characters/published/<digest>` path stays for tabs that were already open. The room's
    `charactersPublished` tells every live page of a change.
- `src/js/character-live.js`: when the Worker reads repositories, the page reads the cast list at startup and listens
  for changes from the room. It fetches missing revisions by digest. If a list or revision read fails, the page
  tries again after each delay in `RETRY_MS`. A newer revision or a withdrawal stops retries for the old file.
  The page checks each file with the same validator as the Worker and puts it in the registry if it passes.
  A failed character check ends the attempt without a retry. A portable
  single-file build embeds its baked looks. A hosted build starts with the coded look and loads the baked copy from
  its own `/art/` directory; its digest is recorded only when applied. An already shown Ooga takes the new look even
  if no live service has started. The visitor's own Ooga and every other player's are rebuilt in place on a scheduled
  equipment pass when the new build has the same shape (new
  meshes, colours or proportions, including an existing pet's mesh even while it follows its Ooga separately);
  a revision that adds or removes parts (a hat drawn on, a pet) is built anew where
  each body stands, the visitor's own Ooga, its NPC copies and other players' copies alike. Copies may update over several frames. The brief sparkle is omitted under reduced motion.
- A baked revision records what it was made from (`made`: the SHA-256 of the cast's code file and the wardrobe it
  wore). Where a page has that same code (`reproducible`), the revision is that code wearing that look, so the wardrobe
  works on it as on any Ooga: a change is built from the code with the new look. A revision made from other code is
  shown as baked, and only what goes on over it can change: shared hats (measured on its head, never the per-handle
  fittings reviewed on its code), a mask, either shared reptile and the companion's size.

## Saving from the island

Both ways, with the repository the one place the look is kept:

- **The repository to the island.** A push (by hand, or a contributor's agent baking anew) reaches every page through
  the webhook, the sweep and `/api/me`, as above.
- **The island to the repository.** Studio waits for a pending body before saving. If the published revision is held
  or cannot be built, the owner can still save account equipment without publishing the fallback body.
  For a first publication or a change to a look the page can reproduce, Studio bakes the Ooga as dressed from the cast's own code
  (`characterWardrobe.bake`, which records `made`), and sends it to `POST /api/characters/repo/save` with the digest it
  was editing. The Worker checks it as it checks a file read from the repository, reads the repository first if it has
  moved since (so a push not yet read is never written over), refuses with 409 when the character is no longer at that
  digest (the studio then shows the newest). For a body-only save it commits at the manifest’s path as the player (their no-reply
  address as author) and adds the handle to `ooga.json` if it is missing, then reads the repository at once. The
  room's notice brings the new revision to every page round them. At most one save every 10 s an account.
- **What is kept where.** The look (body, height, colours, head pieces and paint) is the repository's. The hat, mask and weapon stay with the account. The account pet applies unless the repository declares [personal pets](#personal-pets) (`characterWardrobe.EQUIPPED`):
  a published Ooga's own look slots saved with the account are not worn.
- **Publishing a pet while signed in without a pet collection.** When the owner's connected island page receives a live publication that
  adds a pet or changes its meshes, it saves **Original look** over an older species selection. The room shares
  that equipment change as usual. A size-only adjustment stays, as do all other slots. The save uses the equipment
  revision at the time of the notice so a newer wardrobe choice wins.
- **Catching up after time offline.** Without a collection, while a species is selected, the owner's browser remembers one publication
  in `ooga-pet-publication` (the publication time and digest, a pet fingerprint and a hash of the account, character,
  equipment revision and pet choice). On reload or reconnect it checks the owner's uncached repository status.
  Only a newer publication with a changed pet and the same saved choice can clear that choice. On another device,
  after clearing site data or when the order is unknown, the save stays. To follow the published pet immediately,
  choose **Pet → Original look → Save my look**.
- **Writing needs the island's GitHub App.** The Worker reads public repositories with its own token, which writes
  nothing. To save from the studio a player installs the App once on `ooga` alone (GitHub asks which
  repositories; nothing else is touched). Each save asks GitHub for a token good for an hour, limited to that one
  repository and its contents, and lets it go; no token is stored. Without the App the studio says where to install it,
  and the repository still takes pushes by hand.

Setting up the App (once, by the maintainer):

1. github.com → Settings → Developer settings → GitHub Apps → New GitHub App. Name it (its slug is the
   `CHARACTER_APP_SLUG`), homepage the site, no callback URL, webhook active with URL
   `<site>/api/characters/push` (use the [delivery secret](#when-the-island-reads-it)), and Repository permissions **Contents: Read and
   write** (Metadata read-only comes with it); subscribe to **Push** events; installable on **Any account**.
2. Generate a private key and put it in the Worker: `wrangler secret put CHARACTER_APP_KEY` (the .pem as GitHub gives
   it, PKCS#1 or PKCS#8). The App's id and slug are not secret: they are vars in the environment's Wrangler config
   (`CHARACTER_APP_ID`, `CHARACTER_APP_SLUG`). Each environment has its own App, since an App has one webhook URL:
   staging's is [obl-characters-staging](https://github.com/apps/obl-characters-staging) and production's
   [obl-characters](https://github.com/apps/obl-characters), both under the OogaBoogaX organization. The App's own webhook means a player who
   installs it needs no repository webhook of their own.


## Who hosts the design

New custom Oogas live in the player's own public repository. Signing in and playing with
a default Ooga needs no character repository where joining is open. Players already in the
cast keep the Ooga they have here, and change it from their own repository too. Only
maintainers change the island's copies, by [character PR](character-bundles.md).

**Future possibility.** We may offer hosting on our servers to premium members under
terms and conditions that have yet to be written. This option is unavailable today.

## Moving a cast character into a personal repository

### Preview your own migration

Start with your current Ooga repository, including unpublished work. Check
for an older `ooga-characters` or renamed repository too. The command uses
your GitHub login to find the reviewed character and its exact spelling.
It never signs in, runs personal code, edits the checkout or publishes.
The Worker verifies account and repository ownership when you publish.

In a clean OBL checkout with Node 22+ and Chrome, run the following.
Replace `your-login` and the path with yours. Set `CHROME` to the Chrome
executable if it isn't at the default Mac location.

```sh
npm ci --prefix worker --ignore-scripts
npm run build:worker-data
npm run build
mkdir -p untracked
node scripts/personal-ooga.mjs migrate your-login /path/to/ooga untracked/my-review
```

Only if you have no repository or saved work, use `--new` in place of
`/path/to/ooga`. Pick a new output directory outside the personal checkout
each time. Open `untracked/my-review/README.md` and compare the two rows
of each PNG. The top row is the island version. Look at these results
before deciding whether to share anything.

| What you have | What you get |
| --- | --- |
| No repository | A complete standard 2 proposal in `publish/` if the samples match |
| Standard 2 with no character | Only the proposed manifest and new character in `publish/`. Keep the other files. See the movement requirement below |
| A declared body in either layout, including a former handle | A second comparison against your checked-out JSON and the island builder and portrait in `reference/` for inspection. No replacement, even on an exact match |
| A roster entry without an appearance, or an existing approved offline bake | No new migration. Keep your personal version |

A different body digest can reflect edits the poses don't show. Preserve
them. A difference in any sampled image, pose or behaviour exits nonzero.
Review the named differences with the owner. Don't replace their builder
or settings to force a match. The comparison covers the body only. Check
personal outfits, movement clips, pets and special actions separately.

### Upgrade a standard 1 checkout

Use the clean OBL build above. Verify the linked repository, owner and default
branch first. A repository rename is a separate choice. Keep the original
branch and all unpublished work. Start with a fresh plan outside the checkout.

```sh
node scripts/personal-ooga.mjs upgrade your-login /path/to/ooga untracked/my-move
```

Review the proposed `ooga.json`. With the owner's approval, move the **whole**
declared folder from `characters/` to `character/` with its exact spelling
and replace the manifest in the same change. An empty list stays empty.
Leave other folders alone. Keep `move.json` local. Before committing, run

```sh
node scripts/personal-ooga.mjs verify-upgrade your-login /path/to/ooga untracked/my-move
```

The check reads the moved files as data and compares their names, bytes
and executable bits to the local plan. Check scripts and workflow paths
outside the moved folder separately. Resolve conflicting paths, links,
multiple declarations or oversized folders with the owner. Run completion
only after verification so that new backups never mask a changed file.
Neither command writes to the checkout or publishes.

### Finish a partial migration

If your manifest already names your character, keep the original checkout intact.
Use a clean OBL build and a new output directory outside your repository.

```sh
node scripts/personal-ooga.mjs complete your-login /path/to/ooga untracked/my-files
```

Read `README.md` and compare both sheets. Keep the report and `reference/` local.
Only `additions/` contains proposed files. Check for alternate locations first.
Review the current portrait rendered from your own checked-out body separately
from the historical tile in `legacy/`. Generic Chat tiles stay shared. A missing
editable builder can be proposed only for an identical fresh bake under its
original name. Otherwise locate your own source and review any differences.

If the editable file is missing and you have a copy from your own history,
check the candidate against the source stamp of your published body. Use
a verified standard 2 checkout, a fresh [publication list](#check-a-published-migration)
and a new directory outside the checkout.

```sh
node scripts/personal-ooga.mjs recover-source your-login /path/to/ooga untracked/published.json /path/to/your-builder.js untracked/recovered
```

The command checks shared references against your own reviewed fallback.
Only a match stages the original bytes under the declared name, including a
former name. It never executes the file. A stamp is supplied by the author.
Review the source independently and only copy trusted work into a missing
path. Recheck with `verify-migration`.

If the published body lacks a stamp, append the path to a separate fresh
JSON bake supplied by the original author. The candidate must be unequipped
and its entire validated body must match the publication after removing only
the new `made` metadata. A fresh stamp cannot override an existing one or
prove authorship. The published file stays unchanged and verification still
reports the original source as unverified. If anything differs, compare the
[two bakes](#compare-two-bakes-before-replacing-one) with the owner.

The `complete` command leaves existing files in place, even in a partial archive. A
different personal design can still produce a nonzero comparison result.
Stop and review it with the owner. Never replace the live design to force
a match. Use the declared spelling and folder, including standard 1 or a
former name. If the layout or checkout changes, regenerate before copying.
Compare the [archive](#legacy-archive) with `verify-legacy` and the live body
with `verify` separately. A [pinned offline copy](#reviewed-offline-copies)
uses its original reviewed files and separate importer instead.

### Publish only when you choose

Keep the report, previews and reference local. Save the prior commit and
review the proposed files. Regenerate if the checkout has changed. Copy
only the **contents** of `publish/` to the root of your own repository.
Review the diff and preserve unrelated files and flags. Use the existing
default branch or `rock` for a new public `<login>/ooga`. A push to the
default branch can go live automatically. Assistants need separate owner
approval for publishing.

After sync, save the [public character list](https://oogabooga.land/api/characters/published)
as `untracked/published.json`. Compare it with your published checkout.

```sh
node scripts/personal-ooga.mjs verify your-login /path/to/ooga untracked/published.json
```

This checks only the validated body against that snapshot. If it differs,
refresh the list after the cache expires and check your signed-in
`/api/characters/repo` status before trying another change. Check your
outfits and movement on the island too. To undo an addition, revert just
the migration on the default branch. For a first body you can instead
remove that handle from the manifest, keeping the file and other settings.
Confirm the earlier digest or withdrawal after sync.

### Check a published migration

For one read-only check of the published body and optional backups, build
the game and Worker data first. Use a fresh public list as above and the
same Chrome setup as for the migration preview.

```sh
node scripts/personal-ooga.mjs verify-migration your-login /path/to/ooga untracked/published.json
```

The body must match the list before the tool checks local files. It follows
the declared folder, including a former name. It resolves shared OBL helper
references and compares the editable source with the bake's source stamp
without running it. A matching stamp alone cannot prove what a builder makes.
The portrait is compared byte for byte with a fresh rendering of the owner's
body. The legacy files use the original cast. For a reviewed offline copy
the portrait and archive use the island's existing file pins instead.

Each file shows `match`, `missing` or `review`. An unresolved helper marks
the source for review and leaves the other checks running. Missing or differing files
give a nonzero result. A custom portrait, a different PNG encoding or a
builder saved elsewhere may be intentional. Preserve these and check with
the owner. Only use [complete](#finish-a-partial-migration) for missing files.
The check does not publish, verify ownership, change permissions or replace
the [offline importer](#reviewed-offline-copies).

### Check your progress privately

Give the same command a new directory outside the personal checkout
to include your own before-and-after comparison.

```sh
node scripts/personal-ooga.mjs verify-migration your-login /path/to/ooga untracked/published.json untracked/my-check
```

Open `README.md` and `comparison.png` locally. The bundled Ooga is above
the version that matched your publication list. Keep the directory private.
The command checks the checkout again after rendering and never loads
your builder. Use a fresh list after a new push.

To track progress after an edit, give a new output directory followed by
your previous local report. Use the same declared name, even after a
standard 1 folder move. Refresh the publication list first.

```sh
node scripts/personal-ooga.mjs verify-migration your-login /path/to/ooga untracked/published.json untracked/next untracked/my-check/report.json
```

The guide counts matching files, lists changes since the previous check
and suggests the next command. Set `checkout` to your own repository path
before running a suggestion. Only fresh checks decide completion.

In `report.json`, `publication` and `fallback` identify the two bodies.
`backup` means all required historical files match their own references.
`complete` also requires standard 2, matching editable source stamp and
portrait. A different published design can be intentional. The tool lists
sample differences separately and never replaces your edits. It exits 1
if a layout or file still needs attention. This report does not prove
the remote repository name or ownership, or grant offline approval.

### Compare two bakes before replacing one

Keep your published JSON as the reference. Run your own trusted builder
separately and save the new JSON to another file. After the same builds
as above, use a new output directory.

```sh
node scripts/compare-bakes.mjs your-login reference.json fresh.json untracked/comparison
```

Both files must validate for the same cast member. The tool reads only
data. Open `comparison.png` to compare the reference (top) with the new
body (bottom). The columns show portrait, standing, walking, seated,
aiming, reloading, bare head, axe, stride and the right and left sides of
the Block Party disco point. A hand without a pointing mesh keeps its
fist. Check hands, props, feet and head alignment in both rows.

In `report.json`, `sameFile` compares the original bytes. The two digests
identify the validated bodies. Review changed top-level `sections` and
`rig` fields even when `differences` is empty. Compare `stance` for the
standing root height, hip and head offset. Use `grip` to locate changed
arm, forearm, hand, club or snack meshes and local transforms. For
example, `fingersR.pointing` identifies a change to the right hand's
pointing mesh, even if another part hides it. A difference in the sampled
views or poses sets exit status 1 and leaves the evidence for review.
Matching samples cannot prove every animation or that the second file
came from a fresh build. Nothing is installed or published.

### Audit the whole custom cast

After both builds, run this in the same clean OBL checkout.

```sh
node scripts/personal-ooga.mjs audit untracked/cast-review
```

Use a new directory each time. The report includes every custom appearance,
including reviewed offline bodies. It checks that expanding shared references
reproduces each builder exactly. It compares fresh bodies through the game
reader. For an offline body, it checks the built digest and legacy source,
withdraws the body and restores it. The legacy builder can differ from the
source used to make that body.

Optionally add a directory as the last argument. Save the full public
list there as `published.json` and each listed custom body from
`/api/characters/published/<digest>` as `<digest>.json`. The audit checks
the owner, handle (including a known rename) and body digest before
rendering. A missing file or invalid input stops the audit. With no
snapshot, publication status is unchecked. Unlisted only means absent
from the supplied list. Check the owner's repository before migrating.

To include local files, supply a third directory containing complete
checkouts named by the GitHub logins in the cast, with the correct case.
Keep the output outside that directory.

```sh
node scripts/personal-ooga.mjs audit untracked/cast-review untracked/public untracked/owners
```

Only listed bodies with a matching local declaration get file checks.
The summary below the table groups owners by the next check, including
unlisted characters and checkouts that were never supplied. A missing
listing alone cannot establish that someone needs a new repository.
Each owner guide separates the layout move, missing optional backups and
existing files to review. If the body differs, reconcile it first. An
absent checkout says nothing about missing files. Use full checkouts
because a sparse copy can make existing files appear missing. The tool
never fetches a repository, runs a builder or writes to those directories.

Open `README.md` for comparison sheets. Select a character's name for
their local review guide. It shows the relevant files and next check,
including former names and pinned copies. Without a checkout the guide lists only
applicable files. In `audit.json`, check the candidate
and publication separately. Compare the `samples` hashes before and after
a fitting change using the same browser and machine. The hash covers the
sampled images, transforms and behaviour, including the cleanroom suit and
signature key. A candidate mismatch exits nonzero. Publication
differences call for owner review and leave the export check independent.
Preserve the owner's edits even if the samples match. The report stages
nothing for publication. Keep the output local. The offline Chat column
links to a historical tile where one exists. A generic face stays shared,
and a pinned portrait keeps its separate approval.

Review the shared helper names, fit and wardrobe evidence, and matching
quoted names in top-level JS files under `src/js`, `src/ooga-chat` and
`worker/src` (excluding `.gen.js`). These references can include roles,
credits or artwork and miss indirect dependencies. No result authorizes
removing a fallback, transferring permissions or changing the Chat atlas.

### Prepare private owner packages

Use the current public snapshot and complete checkouts from the same review.
Keep the output separate from the checkouts.

```sh
node scripts/personal-ooga.mjs audit untracked/review untracked/public untracked/owners --packages
```

After the whole cast passes, open `packages/<handle>/README.md` for a
listed owner whose checkout matches the publication and needs attention.
Each folder contains only that owner's guide and two comparisons. Existing
differences in checked files or a pinned fallback allow guidance only.
Otherwise `move/` holds the standard 1 upgrade plan when needed. Verify
the complete folder move before considering anything under `additions/`.
Only missing portraits and historical backups can appear there. Keep
original source recovery separate. No body or editable source is staged.

Confirm the linked repository and current revision with the owner. Check
for alternate paths and unpublished edits. Regenerate after changes, never
overwrite files and rerun `verify-migration` before considering publication.
Keep the audit private and share only an individual package on request.

### Compare two cast audits

Keep both local directories, including their PNGs. Use the same machine,
browser and public snapshot to check an island change. Use a newer public
snapshot to see which owners have updated their personal designs.

```sh
node scripts/compare-cast-audits.mjs untracked/before untracked/after
```

The command reads the current custom roster and prints a local JSON report.
Keep it private with the audit directories.

- `review` lists roster gaps, changes to the island candidate or historical
  Chat artwork, and different evidence for an unchanged published body.
  Any entry sets a failing exit status. Missing files and invalid or
  incomplete comparisons also stop the command.
- `images` counts the directly comparable sheets, portraits and Chat crops.
- `publications` lists new body digests and changes in listing coverage.
  When both bodies exist it names the changed images. An unlisted body
  may just be absent from this snapshot. Preserve owner changes.
- `maintenance` flags changed helper lists, source stamps, reference lists,
  offline status and checkout results to inspect separately.

A match covers the recorded samples only. The report cannot certify
ownership or authorize publication, removal or an archive pin.

### Follow up with cast owners

Use the two local audits above with each snapshot’s matching checkouts.
For a first inventory, pass the same complete audit twice. To see progress,
keep the earlier directory and compare it with a new audit.

```sh
node scripts/compare-cast-audits.mjs untracked/before untracked/after --follow-up > untracked/follow-up.json
```

Open `followUp.groups` and use each `guide` relative to the newer audit.
A group gives the next step. For example, upgrade an older layout before
offering optional files. Check for the original source in other locations
before filling gaps. Keep a former folder name. Review appearance differences
with the owner even when the checked files match.

- `listed` counts published cast members. `unchecked` counts members without
  a supplied public snapshot. Confirm intent before acting on an absent listing.
- `changed` counts each owner once across changes of step, published body,
  listing, folder or flagged files. File transitions compare the same folder
  only. `clear` means the path has no missing or review flag in that audit.
  Check the owner’s current files before drawing conclusions.
- If the comparison needs island review, resolve it first. The command
  withholds the follow-up list and keeps its failing exit status.

Keep both audits and the follow-up list private. Share only the individual
guidance the owner requests. The command sends no reminders and changes
no repositories, permissions or offline copies.

### Individual checks and exports

Start with the owner’s approval and the current reviewed cast file. Use the
exact cast spelling for `$handle` and the owner’s GitHub login for `$login`.
Run these in a clean island checkout. The baker and the comparison run
the reviewed island code in local Chrome. Neither loads personal scripts.

```sh
npm run build
npm run build:worker-data
node scripts/personal-ooga.mjs check "$handle"
node scripts/personal-ooga.mjs export "$login" "$handle" --fresh "untracked/$handle"
```

Use `check --all` for the whole custom cast, or list several handles after
`check`. The survey skips identity-only entries and existing offline
bakes. A difference exits nonzero and names what needs review. The check
loads a fresh bake through the game's publication reader and compares
portraits at both game and Chat sizes, standing, walking, running and seated images and poses, each
current shared hat and its fit, axe swings, rifle aim, reloads and swaps,
wardrobe slots, a height change and reset where supported, signature action
selection and voice with the reviewed cast. A head must take a
shared hat unless the reviewed original and its copy both keep a one-piece
gas mask with no removable hat and both refuse shared hats. The ordinary
character baker still requires a compatible head for new designs.
A match covers these samples only. Check other poses, actions
and worn items with the owner and compare any existing personal revision
separately before adopting the copy.

Both `export` and `add` repeat the comparison. Use `--fresh` to stage
the exact data just compared, preserving the builder's vertex precision.
A bake file supplied in its place must match a fresh bake in the same
encoding and pass the same image and pose checks.
Deploy readers with coordinate table support before publishing a fresh
migration. Older readers reject unknown mesh fields.
The output directory must be new. It contains a standard 2 manifest, the
Worker-validated body, an 80 by 80 `character/<handle>/portrait.png` and
the personal builder in `character/<handle>/src/`. The [legacy archive](#legacy-archive)
also travels with the character. This portrait is a local
candidate for offline review. Publishing it does not change Chat’s atlas.
The tool rejects a mismatched owner, stale source stamp or equipped bake.
Shared models, animation, collision, item rules and validation stay in OBL.
The reviewed offline fallback stays in place until a separate review.
Publishing is a separate owner decision.

For an existing standard 2 checkout, use this in place of the export command.

```sh
node scripts/personal-ooga.mjs add "$login" "$handle" --fresh "$checkout" "untracked/$handle"
```

Review the proposed manifest and new character together. Keep every other
file in the checkout. The new directory must be outside it. The tool
preserves the other entries and flags. If movements are enabled, prepare
the new handle's valid movement file in the checkout first. An existing
entry or character folder under the current or former name stops the
addition. Compare the owner's version separately and keep their changes.
Identity-only roster entries have no appearance to export.

Where reviewed builders share identical routines or constants, the export can leave a
`// OBL helper` line in their place. Keep these lines in the personal source.
The [local author command](#local-authoring-with-a-reviewed-fallback) expands
each name and hash from that handle's reviewed island file before baking.
Some island files use the same references for repeated declarations and
individual `dress` properties in `scripts/character-parts.js`. For example,
two characters can share gear, club, tint and accessories while keeping
their own faces and colours. The head shell helper builds the blank shape
before the owner adds markings and facial details. The suit helper shares
cuffs, hands, trousers and shoes while each builder keeps its sleeve length
and palette. The separate sole helper shares just the bottom layer and
toe cells. Each design keeps its own colours and the order in which it
draws the upper. Existing `legacy/voxel.js` backups with the exact earlier
inline shell, suit or sole remain valid.
Keep those backups in place. The build restores shared blocks before computing
source hashes, exporting builders or fitting equipment. A cast edit using a
reference requires manual review. Personal builders still have access only
to the helpers in their own reviewed fallback.
The unchanged source must round-trip exactly to preserve equipment fits.
If a helper changes, use the matching OBL revision and review the upgrade.
Keep the reviewed fallback available until those references have been
migrated. The live reader still takes only validated data.

### Preparing a room change

For a first claim or a small change, start from a current standard 2
checkout. Copy the exact door key from Room controls into `door`.
Run these commands from OBL after `npm run build:worker-data`.

```sh
mkdir -p untracked
node scripts/personal-ooga.mjs room-design "$checkout" "$door" untracked/room-update palette=lagoon rug=stripe "welcome=Come in!"
node scripts/personal-ooga.mjs room-design untracked/room-update "$door" untracked/with-study layout=Reading study=true
```

For a claim alone, omit all settings. Use `--new` in place of the checkout
only for a new room-only repository. Never replace an existing manifest
with a room-only one. A different door stops the edit. After a move or swap,
check My Room and reconcile the key in a separate local copy first.

Choose `palette`, `lighting`, `furniture`, `art`, `rug`, `welcome`,
`shelf=books,plant,none` or `study=true` / `study=false` using the
[room rules](#main-room). The first decoration of an empty room starts
with cedar, amber, a writing desk, no art, a diamond rug, empty shelves
and “Welcome”. Otherwise only the settings you name change. Omit `layout`
for Home. A named layout edits that exact variation or adds one of the two
allowed variations. Check all previews because variations inherit from Home.
The tool validates the whole proposal and writes only to a new directory.
It cannot check a reservation, see private placements or switch a live room.

For standalone artwork variations, follow the
[offline interior review](personal-room-format.md#check-a-migration-offline).
A preset edit keeps both referenced artwork files intact.
When staging a complete room file, put its artwork beside the input file.

For architecture changes or a complete file from your own local builder,
stage the validated file directly.

```sh
node scripts/personal-ooga.mjs room "$checkout" "$layout" untracked/room-update
```

Use a new output directory outside the personal checkout. Review the
proposed `ooga.json` and `main-room/room.json` together with
any referenced `main-room/room-data.json` and `main-room/room-data-2.json`.
Keep all other files in the checkout. The input is a
complete room file. When editing one design, start with the current file and
preserve the other variations. Named [layouts](#bedroom-editor) keep just
their overrides so they can inherit later changes to Home. The hosted
editor's [architecture](bedroom-architecture.md) and all variations share
the 2 KiB limit. The tool preserves the validated room file's formatting.

Check either the proposed directory or an existing standard 2 checkout
without writing anything.

```sh
node scripts/personal-ooga.mjs room untracked/room-update
node scripts/personal-ooga.mjs room "$checkout"
```

Both forms report the file's door key and design names. For a local picture
of each design, build the game and use Chrome as for character previews.

```sh
node scripts/room-preview.mjs "$login" untracked/room-update untracked/room-pictures
```

Choose a new directory outside the checkout. The private editor draws
`room-0.png` for Home and then one numbered PNG per named variation in
file order. The login supplies the sign. Only validated JSON reaches the
preview. Run your own trusted builder separately. The preview uses the
repository defaults at the file's door. It has no live occupants, saved
placements, private designs or account-specific pilot features.

To review an update against an existing room, give the proposed folder
first and the current checkout after `--compare`. Both need a declared room.

```sh
node scripts/room-preview.mjs "$login" untracked/room-update untracked/review --compare "$checkout" --door="$door"
```

Open `untracked/review/index.html` locally to see the two versions side
by side. Select either picture to enlarge it. Keep the report folder
together and outside the personal repository. **From Home** means that
a variation inherits that setting. An explicit override can match Home
today and still appear in the table because it will stay fixed if Home
changes later.

The preview draws both sets at the same door. The `current-` pictures
follow the original file order and the `room-` pictures follow the proposal.
`comparison.json` pairs them by exact layout name and lists settings that
changed, including those inherited from Home. A rename appears as a removal
and an addition. Removing a name from a file does not delete a saved design.

An earlier door key can remain after a move. Check the current assignment
and active layout on the island. Use `--door` for a local preview at
that key without editing either file. It is required when the file keys
differ. Otherwise the preview defaults to the file key. Editor settings,
saved copies and guest lists stay with OBL.
The command never reserves a room or checks live availability. The Worker
decides eligibility and assignment at publication. Until the owner wants a
room, leave `mainRoom` absent. A personal builder stays local. New objects,
effects or interactions need a reviewed OBL capability before any personal
settings can select them.

## What personal repositories can publish

**Live sync accepts data only.** It accepts *baked* characters and choices from the equipment catalog,
plain data that the game's own code draws and animates. A contributor may write as
much code as they like to make their Ooga, in their own repository, with our kit,
on their own machine or in their own GitHub Actions. What reaches us is the output:
meshes, colours, look fields, voice lines and switches from a fixed list.

The Worker reads declared paths at one commit and checks ownership and each
file before publication. The browser checks the body again before restoring it.
Keep executable builders, install steps and workflow files out of this path.
A source hash links a recipe to a local version. It cannot establish authorship,
prove that the recipe made a given mesh or grant permission to run it.

For standard 1, `hero-1`, the reader copies known visual fields into the
registry. Older files can retain extra fields in their verified JSON. Those
fields stay inert even if the engine later adds a trait with the same name.
Only the island's reviewed character definitions can supply work roles,
fuel settings or special weapon and movement rules.

### Gameplay measurements

An Ooga moves in the same cylinder whatever the design, 1.6 m high and
0.3 m in radius, measured from the feet. Walking, jumping under a roof,
collecting gear and reloading use that body. Personal clubs have 1.6 m
of reach. A weapon issued by the Keep uses its own reach. The island
tests the line of fire from 1.2 m above the feet and draws the round
from the rifle. Duel hits use the same cylinder and head boundary for
everyone. Ghost Hunt places the monkeys' shots independently of the
height in a player's pose.

The camera, portraits, seated poses, equipment, effects and nameplates
still fit the drawing. Players can stand on the visible tops of other
players' heads. Animals ridden as mounts keep their own clearance.
In jetpack flight the visible body adjusts so the top of the posed head
meets the roof, including when the legs change length. The flight path
and reach stay the same. On foot an oversized hat can still pass through
a low ceiling and a shot through its brim alone misses.

### Reviewing extensions

- Keep each new setting in a versioned data format. Check allowed fields, types,
  ranges and relationships between parts before a pose uses them. Let island code
  choose all actions. Keep scripts, HTML, shader source and external URLs out of
  player settings. Render text as text.
- Budget both the file and the work it can trigger, including decoded arrays,
  alternate skins, cached animation frames and many copies in one scene.
  Check both an ordinary phone and a busy room before raising limits.
- A valid model or greeting can still impersonate someone, obscure a scene or
  contain abusive imagery. Keep account identity visible, preserve reporting
  and moderator withdrawal, and check the fallback after blocking a revision.
  A new type of unrestricted artwork warrants a moderation plan of its own.
- Treat [offline copies](#reviewed-offline-copies) separately. The legacy builder
  becomes executable island code when included in a build. Review its full diff
  and the exact bytes before updating any pin. Keep pin changes and trusted
  builds out of workflows that run personal code or accept player-supplied
  approvals. Never bake another person's source with deployment credentials.

## The repository standard

A contributor keeps one public repository, `<login>/ooga`, on their own GitHub account.
Start a new repository on `rock`. After the first push, verify that GitHub lists `rock` as its default branch.
The reader and studio follow the actual default branch, so existing repositories can keep their branch names.

Its layout:

```
ooga.json                      the manifest
character/<handle>/
  character.json               the baked character
  src/                         optional: whatever the contributor builds it from
wardrobe/outfits.json          optional named outfits for standard 2
pets/pets.json                optional companion choices for standard 2
movements/<handle>.json        optional personal movements for standard 2
main-room/room.json            optional bedroom claim and decor for standard 2
.github/workflows/ooga.yml     optional: our template that bakes and checks on push
```

`ooga.json`:

```json
{
  "standard": 2,
  "characters": ["satoshi-ooga"]
}
```

- **Finding it.** New players use `<login>/ooga` on their own account. A valid
  `ooga.json` opts in. For a first Studio save, start with an empty `characters` list.
  An unrelated repository of that name without a manifest is left alone.
  Discovery also accepts `<login>/ooga-characters`. Once linked, the Worker follows
  the numeric repository id and checks the owner's numeric
  account id, so a rename keeps it and a transfer cannot hand a character to someone else.
- **Migration.** Rename the existing repository in place only if the owner agrees and
  the name is available. The version in `ooga.json` selects the layout independently of
  the name. Standard 1 keeps `characters/<handle>/character.json`. Standard 2 reads
  `character/<handle>/character.json`. To switch layouts, move the directory and bump
  the manifest in the same commit after the new reader is deployed. Keep the baked
  character format itself unchanged. The optional wardrobe is described below.
  Players can also [claim a room](#main-room) with or without a custom character. Undeclared folders are ignored.
- **One character.** An account publishes exactly one character, its own Ooga, under the
  handle the island's cast keys to its login (Body versions and lands, rule 1).
  An empty `characters` list takes it off the island at the next read; naming it again brings it back.
- **Public and pinned.** The island reads the repository at an exact commit SHA. A
  published revision is that commit's `character.json`, stored by its digest.

## Personal pets

To control the pet from your repository, add `"pets": true` to the standard 2
manifest and commit `pets/pets.json` alongside it. For example, this keeps a
crocodile ready to bring back and shows no pet.

```json
{
  "format": 1,
  "active": null,
  "sizes": { "original": 100, "crocodile": 110, "bearded-dragon": 80 }
}
```

Set `active` to a key in `sizes` to bring that companion back. Each size is a
whole percentage from 50 to 150. Keep any subset of the three keys. The
`original` key uses the custom pet built into your character, if it has one.
Setting `active` to `null` hides even that pet. The inactive sizes stay in the
file. These choices never hide an NPC ghost. To withdraw your custom character
and keep its files for later, set `characters` to `[]` in `ooga.json`. The
island falls back to its own Ooga. Restore the handle to publish again.

The Worker reads up to 512 bytes at the same commit as the character. A bad
file leaves the last good publication in place. Remove the `pets` flag to
return control to the account. A pet change counts towards the publication
limit and reaches other players even when the character file is unchanged.

In Studio, **Pet → No pet → Save my look** puts every companion away.
**Original look** restores the character's own pet at its original size.
Choosing a shared pet brings back its saved size. Studio writes only your
choice and size to the collection. Other sizes stay available. While the
collection controls pets, outfit previews leave the pet alone and new outfits
omit it. Without the GitHub App, edit the file directly.

You can preview clothes while Studio checks your repository. Saving waits for
the first reply so an account pet cannot replace a hidden companion. A pet-only
save leaves a character under its former handle in place.

A pet save checks the repository head you previewed. The GitHub App commits
the collection and any simultaneous body change together. If the body still
uses a former handle, that same commit updates `ooga.json` to name the new
path. An existing file outside the manifest stays protected. A newer push
requires a refresh. An account-only change such as a hat stays separate.

## Articulated shells

A modelled frame 2 body with a rigid head and torso can include `look.shell`
in its source. Bake it with the rest of the character. The viewer reads the
baked measurements on first load and on a live change. Omitting the profile
returns to the ordinary rig. The island supplies a compatibility copy only
for the original published apple, matched by its exact digest.

Version 1 requires both jointed legs and gloves with open, closed and fist
skins. See `shellFit` in `src/js/character-baked.js` for the full set of required
fields and bounds. The profile gives the eye line in cells above the head
pivot, whether legs extend, seat and pack offsets, palm rotation, portrait
framing, rifle and axe positions, sleeping posture and hand gestures. The
`stance` settings fit the arms to the stride. Free arms swing loosely at a
walk. Gloves use `open` while walking or reclining, `closed` while running
and `fist` to grip an item. `handling` fits reloading and snacks.
`controls` sets reach at the wheel, exercise machines and camera.
`table` sets reach and neutral finger angles. The three angles per digit
are base curl, tip curl and spread, with the thumb last. Three-component
positions are ordered x, y, z. Sling offsets are for an empty back and a
backpack, in that order. Rotations are radians.

`legs` sets the thigh share, seated cap, knee and calf stretch intervals and
long stride. Each shoe and toe mesh has at most 1,024 vertices. The standing
leg, thigh and calf together have at most 4,096 per side. The solver caches
24 lengths. `perch` selects the left or right side of a crown for a small
reptile (−1 or 1 along the local x axis).

The open and table skins share one mesh. `glove.starts` gives four vertex
indices in increasing order, outer finger through thumb. Each digit occupies
`rings` rings of an even number of `sides` vertices, tip first. Runs cannot
overlap and the thumb ends at the last vertex. The open mesh has at most
2,048 vertices and 4,096 faces. `hinge` selects the joint ring. The two weights
blend the rotations next to the palm and at the hinge. `cup`, `riffle` and
`signal` supply the angular offsets in the order the corresponding poses in
`poker-tells.js`, `poker-chip-shuffle.js` and `blackjack-dealer.js` apply them.
Each digit lists base terms first, then tip and spread terms.

In the Hub, a shell's first-person eye stays on the aiming side during
the personal primary combo. The stone axe takes a shorter arc in that
view. Mirrors, shadows and other players still show the full swing and turn.

The island owns animation, timing, contact rules, shared gear and the
standing eye target. Published measurements cannot select a local portrait,
authorize wardrobe rebuilding or lower the minimum helmet size.

### Legacy archive

New cast exports include a `legacy/` folder beside the editable source.
Keep the original `voxel.js` there, including any OBL helper references.
Where the character has individual fit settings, `fit.json` records them.
Where standalone Chat has an individual atlas cell, `legacy/portrait.png`
preserves it separately from the newly rendered `portrait.png`. The
generic tile stays in OBL. Keep the archive unchanged as you edit your
current character.

For an existing repository that already declares a body, use the same
OBL checkout and Chrome as for migration. With the owner's consent, stage
only a missing archive into a new directory outside that repository.

```sh
node scripts/personal-ooga.mjs legacy "$login" "$checkout" untracked/legacy-review
```

Compare the proposed folder to the original cast. It follows the declared
name and layout, including a former handle. If accepted, copy only that
folder to its matching location in the checkout. Never replace an existing
folder. Check it from the same build before committing.

```sh
node scripts/personal-ooga.mjs verify-legacy "$login" "$checkout"
```

The check compares exact file bytes, including PNG encoding. Review any
differences before proceeding. Neither command runs player code or changes
the checkout, manifest, current art or body. The archive records the island
fallback even when the live body has changed. It cannot grant permissions
or install a replacement on the island. Pinned offline characters, including
Apple, keep the separate importer below.

## Reviewed offline copies

An owner's standard 2 checkout can also supply the art for the first frame,
withdrawal and standalone Chat. The owner edits `character/<handle>/portrait.png`
(80 by 80), `legacy/voxel.js` and `legacy/fit.json` there. The fit gives the
fallback portrait framing, crown dimensions, hat lifts, hood treatment and
helmet pose and hidden piece. `legacy/shell.json` preserves the pose data
for the old published body independently of the latest bake.

For an offline update, review the exact assets and the baked shell first.
`src/character-fallbacks.json` records the island's approvals, owner and
repository IDs, minimum helmet size, wardrobe permission and the digest
of the old body that needs the compatibility fit. The asset pins cover the
raw file bytes of each reviewed file, including `legacy/shell.json`.
The module pin covers the exact generated `character-fits.js` bytes.
The `legacy` entries in that policy hold existing cast fittings until a
separate review of the owner's files. They keep hat lifts, visor treatments,
grip and sling positions, icon framing and historic key defaults out of
the shared routines. The island alone grants `reviewedHead` and
`reviewedBody`. A live body cannot add or replace these settings.
An explicit signature key still takes precedence.
Every build checks the island's builder, Chat portrait, generated module and
ownership records before bundling. Review any pin changes independently
from the submitted assets. The importer reads local files, checks the manifest, ownership, bake, source
hash and all pins before writing anything. It never evaluates personal code.

```sh
node scripts/character-fallbacks.mjs --write /path/to/ooga
node scripts/character-fallbacks.mjs /path/to/ooga
```

Supply all reviewed checkouts in one invocation. Without `--write` this
checks the three offline copies. The legacy builder and Chat PNG are
byte-for-byte mirrors in `src/characters/` and `src/ooga-chat/art/`.
`src/js/character-fits.js` is generated. Normal builds use these local
copies and require no other checkout. The shell pin freezes the fit of
the old body. A new live bake supplies its own measurements independently.
Deploy readers that understand new settings before publishing a body using them.
Do not advance the compatibility pin for routine changes to a live body.

### Import an original cast archive

An original cast builder can be reproduced from one owner's standard 2
`legacy/` files. This path preserves the historical Chat tile and any
individual fittings. The live design, current portrait and editable source
can differ. Keep the separate shell importer above for Apple and any
character with a reviewed offline bake.

1. With the owner's agreement, identify the linked public repository and
   the exact commit being reviewed. Independently check the owner and
   repository numeric IDs against GitHub and the island link. Check the
   manifest, body and historical files against that commit's regular file
   blobs. A local checkout or a typed login alone cannot prove ownership.
2. Put the verified GitHub metadata in a **maintainer-supplied** local
   `origin.json` outside the personal checkout. Use the same four fields
   as a record in `src/characters-baked/sources.json`. These are
   `repository` (owner/name), positive numeric `ownerId` and
   `repositoryId`, and the 40-character lowercase `commit` SHA.
   The offline tool checks consistency, not GitHub authenticity.
3. Run the normal Worker data and island builds. Use Chrome as for the
   [migration preview](#preview-your-own-migration). Stage into a new
   directory outside the owner's checkout.

```sh
node scripts/personal-ooga.mjs archive "$login" "$checkout" untracked/review untracked/origin.json
```

The command verifies the existing cast against its fresh bake and compares
the owner's historical files to the original export. It reconstructs the
offline builder from those files and the shared declarations in
`scripts/character-parts.js`. Recovery reads no other character's builder.
Changed or missing files stop the import. Preserve owner edits and use
the migration tools to review any missing backups. No owner code runs.

Review the resulting `characters/<handle>.js`, optional `fit.json` and
historical `portrait.png` against OBL. The PNG belongs to the original
atlas cell, never the current portrait. Generic cells have no archive PNG.
Only after review, propose the entry from `archive.json` under
`archives` in `src/character-fallbacks.json` in a separate OBL PR.
Use the existing approved builder as a reproducible mirror. Keep the
existing `legacy` entry, including its OBL-only permissions. The archive
does not authorize new code, artwork, measurements or account transfers.

Builds check the compact and expanded builder, personal helper references,
historical fit and the pixels in the named Chat cell without contacting
GitHub. An atlas reorder preserving those pixels is safe. Before changing
a helper or renaming an account, repeat the recovery check and review any
changed identity or pin. Keep the last approved mirror if recovery fails.

To recover one approved builder without the old local file, use a checkout
of the recorded commit. The command below needs no generated roster,
Chrome or running site. It reads only the declared historical folder after
checking the manifest. It stages a new review directory and never installs
the result. Compare it with the approved revision before restoring any
files. Then rebuild and check the cast, equipment and withdrawal behavior.

```sh
node scripts/character-archive.mjs "$handle" "$checkout" untracked/restored
```

Compare the restored file in `untracked/restored/characters/` against
the recorded builder digest before replacing a missing local mirror.
Keep the mirrors in normal builds for offline play and withdrawal.
When adding a new shared declaration, put its exact text in the OBL
library before exporting a reference to it. The personal export checks
reconstruct every cast file from its archive and that library alone.

### Local authoring with a reviewed fallback

Keep the reviewed builder in place. In a separate local island checkout,
run `npm run build`, then `node scripts/characters.mjs --author <handle> <own-source.js>`.
This replaces that character in the ignored source preview bundle and omits
its previous bake. Only use your own trusted JavaScript. Run the usual
`npm run character:bake -- <handle> <out.json>` and finish with `npm run build`
to restore the normal preview. CI cannot use the author command.

### Rebuild an older custom rig

In your own local builder, use `BL.characterAuthoringHelpers` only for
parts your old design needs. In `dress.model(k, wear)`, call `wear()`
first. Apply `roundedThreeDigitHands(k, body)` to that body with
`Object.assign` to keep its grip and give each hand a pointing pose.
The can and cigarette hooks go on `dress.club` and `dress.gear` respectively.

If the model already stands lower, return `hipOverride` on the body.
It must be finite, between 0.05 and the standard hip height, and match
the standing root after the leg adjustment. It tells seated poses where
the hip is. It leaves the joints and head offset alone. Omit it for
the usual stance. [Compare a fresh bake with the saved one](#compare-two-bakes-before-replacing-one)
before replacing anything.

## Personal movements

Add `"movements": true` to the standard 2 manifest and commit one
`movements/<handle>.json` per listed character. Use the same spelling as
the manifest. For example, `movements/satoshi-ooga.json` could contain

```json
{
  "format": 2,
  "idleSeconds": 5,
  "idle": [
    [0,2,0,2, 1,0,1, -1,0,-1, 0,0,0, 0,0,0],
    [-2,4,2,1, 2,2,0, -1,2,0, 0,0,0, 0,0,0],
    [0,2,0,2, 1,0,-1, -1,0,1, 0,0,0, 0,0,0],
    [2,1,-2,4, 0,-2,0, 0,-2,0, 0,0,0, 0,0,0]
  ],
  "walk": [
    [0,4,0,4, 3,0,2, -2,0,-1, 4,6,0, 4,6,0],
    [-4,8,4,1, 2,4,0, -1,-3,0, 5,8,2, 3,4,-2],
    [0,4,0,4, 3,0,-2, -2,0,1, 4,6,0, 4,6,0],
    [4,1,-4,8, 2,-4,0, -1,3,0, 3,4,-2, 5,8,2]
  ],
  "run": [
    [0,6,0,6, 6,0,3, -4,0,-2, 6,9,0, 6,9,0],
    [4,9,-4,4, 5,6,0, -3,-4,0, 7,10,3, 4,7,-3],
    [0,6,0,6, 6,0,-3, -4,0,2, 6,9,0, 6,9,0],
    [-4,4,4,9, 5,-6,0, -3,4,0, 4,7,-3, 7,10,3]
  ]
}
```

Each key gives whole degrees relative to the normal pose, in this order.

| Positions | Joint controls | Range in degrees |
| --- | --- | --- |
| 1–2, 3–4 | Right arm, then left. Shoulder pitch and extra elbow bend | ±10, 0 to 16 |
| 5–7 | Torso pitch, yaw and roll about the hips | ±8, ±10, ±6 |
| 8–10 | Head pitch, yaw and roll relative to the torso | ±8, ±10, ±6 |
| 11–13, 14–16 | Right leg, then left. Thigh lift, knee flexion and foot pitch | ±10, ±14, ±10 |

Negative shoulder angles swing forward. Format 1 still takes only the
first four values per key. Each loop contains 4–12
equally spaced keys. The last eases back to the first. Each angle may
change by at most 64 divided by the key count per interval, including the
wrap. Idle lasts 3–12 seconds. Walk and run follow the actual stride and
blend at intermediate speeds. Each file can use up to 2 KiB. Only the
fields above are accepted.

Write the keys directly or keep a generator beside them in your repo.
Run the generator yourself and commit the JSON. OBL only reads the data.
On an articulated Ooga, the torso turns with the shoulders and carried
gear. An axe leaves the other arm free. Two-handed grips, aiming, climbing,
seats and sleep take priority. Leg curves affect only the swinging leg
during a stride. Both feet stay planted at rest. The game fits the knee,
shoe and cloth to the stride. Extended legs can limit that range. Older
one-piece legs swing at the hip and ignore knee and foot angles.

These offsets apply only during drawing. The game keeps its normal
movement speed, collision, aim, weapon contacts and network pose. A
player cannot move the root or change action timing through this file.

A push uses the same verified commit and publishing limits as your character.
A missing or invalid loop keeps the previous valid publication and reports
the problem in the repository status. Removing the flag restores the usual
poses even when another file in the same push is invalid. When Studio
saves under a renamed handle, it checks for the new movement filename
before writing. Keep the old file until the manifest uses the new name.
A movement-only change leaves the baked digest, wardrobe and character
receipt unchanged. Pages ask for `?movements=1` on the public character
list, validate each loop again and refresh a handle on room notices even
when its digest stays the same. The same baked revision shares its movement
across the player, other viewers and the ghost.

## Main room

Read the [personal bedroom customization rules](personal-bedroom-rules.md)
for what you can publish yourself, the fixed room footprint and the boundary
between personal designs and new shared game capabilities.

Walk up to an open bedroom in HQ or B1. The map updates open doors and owners while you stay on the same floor. With a
custom Ooga, choose **Reserve for 1 hour** to get exclusive time to publish.
Your GitHub login and the time remaining appear above the original sign.
With a default Ooga you can claim directly through GitHub without reserving.

In HQ and B1, open **Room controls** at the top of the screen for available room actions.
Use **Menu → Sound** for game audio and voices.
Guests in a [screen sharing room](bedroom-laptop.md) can adjust their own volume and go fullscreen
directly from the bar. The room button appears when they have a room or a door action.
If you own a room, the card follows you throughout HQ and B1. At another
door, choose **Nearby room** to see its actions and **My room** to return.
Closing the card also returns it to your room. Holding the door open and
rearranging furniture require being inside your room.
Close the card with × or Escape. Only the holder sees
**Release reservation**. Choosing it ends the hold immediately.

On your room card, **Copy design prompt** (called **Copy prompt** in the study toolbar) gives your assistant your
current door key and the [local setup and preview steps](#preparing-a-room-change).
Choose your furniture and check the proposed changes before publishing.
If a saved placement needs repair, choose **Review room update** first.
The bell lists the [next room step](review-notices.md#room-guidance) privately.

Choose **Copy clanker prompt** at the door and paste it into your assistant.
Publish to your linked public repository’s default branch and select **Check
now** before time runs out, especially for a new repository. The first valid
publication OBL processes for an open door wins. During a hold only its owner
can win. The first valid competing file waits privately. That backup gets the
room when an unused hold expires or the holder gives it up. If the room is
still available, anyone eligible can reserve it for a fresh hour, including
the previous holder. Repeat clicks during a hold keep its original deadline.
Each player can have one room, hold or backup.

Keep your existing character and wardrobe. Add `"mainRoom": true` to the
standard 2 manifest. For a room alone use
`{"standard":2,"characters":[],"mainRoom":true}`. Use your door’s exact
`room` key from the prompt in `main-room/room.json`. A claim needs only
`format` and `room`, leaving the interior empty with one bed. The blanket and
pillow keep the room’s LifeHash pattern. To decorate later, use your own
door key in place of the placeholder and add all the settings together.

```json
{
  "format": 1,
  "room": "YOUR_DOOR_KEY",
  "palette": "lagoon",
  "lighting": "amber",
  "furniture": "writing-desk",
  "art": "orchard",
  "rug": "diamond",
  "shelf": ["books", "apple", "plant"],
  "welcome": "Welcome home"
}
```

Choose cedar, lagoon or midnight for the palette and amber, ice or off for
decorative glow. Furniture accepts writing-desk or console, art accepts orchard
or mountains, and the rug accepts diamond or stripe. Each of those three can
also be none. Fill the three shelf positions with books, apple, plant or none.
The greeting takes 1–32 ASCII letters, digits, spaces, periods, hyphens, straight
apostrophes or exclamation marks. No leading or trailing spaces. Maximum 2 KiB.

With the bedroom editor enabled, add `"study": true` to a furnished design
to choose the [study](bedroom-laptop.md). Use a writing desk, three empty
shelf positions (`"none"`), no partition and no window cover. Keep the
projector wall clear. Use only `entry` and `window` switches (including
the master) and keep wall lights off `side`. The two beanbags
face a projector showing the laptop's idle picture. The owner can sleep on
the rust bag. Choose a rug for the owner's companion to rest on. The study
hides the greeting and wall art. Keep both fields for the ordinary layout.
Named layouts inherit the choice. Set `"study": false` to use ordinary
furniture in one of them. Omitting the field preserves the existing default.
This choice grants no playback, capture or sharing permissions.

The Worker checks this file at the same commit as the character and wardrobe.
Bad decor keeps the last good publication and reports the file in repository
status. Remove the flag to withdraw decor or a waiting backup. This keeps an existing permanent claim.
Losing a repository detaches its ID and clears decor. The same numeric
player keeps the door and can publish it from a newly verified replacement.
While detached, the door hides the owner's name and accepts no knocks. The owner
keeps private access and the guest list. If the inactivity rule opens the door
for replacement, eligible visitors can still reserve it.
The room remains usable without a publication. Active reads can catch a missed
push while the owner is away. The active hub reads
`/api/characters/published?rooms=1` every 20 seconds underground, or takes the
island room's own copy (`ROOM_FEEDS`, [auth-and-presence.md](auth-and-presence.md)).
The page checks your private claim underground when rooms change, after
you act or every five minutes. While you are at home it checks for private
offers with each room refresh. A nameplate above the door shows the owner. Reservations keep the swinging hash board and
show a countdown. Claims hide the board. Both switch the bunk to a single bed
for the owner's sleeping Ooga. Other sleepers beam to free beds with their
gear, using the existing outdoor overflow when needed. An unused reservation
on an open door restores the bunk and ladder.

HQ 21 has a built-in fireside interior on WebGL for an active permanent claim
without a preset. The bay window looks across the Stone Arch Bridge toward
downtown Minneapolis. The computer types excerpts from the code that builds the
furnishings, sliding door and arched window. As each excerpt begins, the label,
floor plan and green Matrix glyphs on the surfaces move to the next part
together. Reduced motion keeps the glyphs still. The computer stops updating
at the doorway and jumps to the current line on return.
From the aisle, face a chair and press Space (tap SIT) to sit, or face
the computer and press Space (tap WATCH) for a closer look over your shoulder.
Move or press Space again (tap BACK) to return without interrupting the
typing. Your weapons stay visible as you walk or stand in the room.
They tuck away while you sit, sleep or watch the computer up close.
The assigned Ooga sleeps on the flat pillow on the right side of the bed.
Canvas and failed loads keep the ordinary room.

HQ 33 also has a built-in interior on WebGL for its owner's active permanent
claim without a preset: a black stone hall with torches, the owner's pictures
and a night sky behind the back window. It changes no bed, seat or solid.
Canvas and failed loads keep the ordinary room here too.

Only when every eligible bedroom has a permanent claim can an inactive room
reopen. More than 30 days must have passed since both the last signed-in visit
and the latest activity across OogaBoogaX projects. OBL checks a fresh
Oogatron snapshot before granting access. If it cannot verify activity it
keeps the door closed. An eligible door shows the hash under the current
owner's name and whole days away. A new reservation protects the next hour.
The existing decor stays until a replacement claim succeeds. Without a
successful claim or backup, the incumbent keeps the room.

A permanent bedroom owner can add or remove
guests and enable or silence knocks under My Room in the island profile.
Guest lists follow the owner through moves and swaps. Losing a claim
deletes the list. A one-hour reservation grants no guest controls.
A visitor can knock or view the owner from the corridor. An eligible
owner can request a swap there without guest access. Do Not Disturb
suppresses both kinds of requests. Use **Room controls** or **My Room**
to turn Do Not Disturb on or off. Turning
it off restores the owner's choice about knocks. Removing a guest while
the door is secured returns them to the hall.

### Move or swap bedrooms

Sign in as the permanent owner of an HQ or B1 bedroom and walk into another
eligible bedroom. Nothing changes just by walking in.

- **Move here** appears only for an unclaimed bedroom. A room reopened
  because its owner is inactive still has a claim, even if the owner's name
  is hidden. Review both doors. **Confirm move** gives you the open room
  immediately and makes your previous room available to everyone. If someone
  else gets there first, you keep your room.
- **Request room swap** shows both owners and rooms. Choose **Send offer**
  to give the owner 24 hours to decide. You can have one outgoing offer at
  a time. Wait a minute between requests.
- In your own room, open the room card to withdraw an offer or review
  incoming requests. Use **Next** if there are several. You can visit the
  other room before deciding. **Decline** closes an offer. **Accept** asks
  you to review both rooms before **Confirm swap**. The sender can be offline.
  If the offer changes while you review it, the card cancels the confirmation
  and moves keyboard focus from the actions to the close button.

A successful move or swap cancels other offers involving either room. You
must wait 24 hours before moving or swapping again. Both owners wait after a
swap. The card shows the time left. Failed, withdrawn, declined and expired
requests leave your room and cooldown unchanged. Temporary holds, backups
and rooms open for inactive-owner replacement keep their existing rules.

Your decor, saved layouts and any built-in design assigned to your account
follow you. In your new room, choose **Edit room** to adjust the layout
or **Review room update** to resolve a pending change. You can keep the
previous door key in `main-room/room.json`. The island leaves your repository
untouched and applies updates to the door you currently own.

### Bedroom editor

The [hosted bedroom service](auth-and-presence.md#personal-bedroom-access)
includes the editor. For a local preview use a loopback Worker with
`BEDROOM_EDITOR=1` and migrations `0052` and `0053`. The signed-in
owner opens **Edit room** on their permanent room card. The private 3D
view stays open while choosing a layout, managing designs and positioning
furniture. Click or tap a movable item in the room or choose it in the
Furniture dropdown. The desk moves with its chair and drawers, the cabinet
with its shelves and books, and the hearth with its candle. The bed, rug,
sofa and rocking chair have separate positions. Fixed wall fittings stay
in place. Keep the cabinet and the desk monitor clear of the power and
light switches. The desktop can sit below a switch if the screen leaves
it accessible. The sofa, rocker and hearth use the interactive interiors module.
Drag to move a furnishing. Drag any gold corner around its
centre to turn it, or type the angle in **Turn (°)**. Both controls show
the same angle. You can also enter a position in metres. Grid snapping is
optional. Move or turn as many furnishings as you like in the private
preview. You can move another item out of the way even while the first
one is blocked. **Undo** and **Redo** follow individual edits across
items during this session. **Reset item** affects only the selected piece.

**Save layout** publishes the whole arrangement at once. Check the named
item if a path is blocked or a seat is occupied. A rejected save leaves
your preview open. **Cancel** returns every item to the last save. If
you close the editor or press Escape with unsaved changes, choose **Keep
editing** or **Discard changes**. Reviewing a conflicting repository
update still handles the indicated item separately.

Drag empty space to orbit and tilt the camera. A right-button drag also
works over furniture. Scroll or pinch to zoom where you're pointing, or
use the rotation arrows and zoom buttons below the room. Above 100% zoom,
turn on **Pan** and drag anywhere, including over furniture. Turn **Pan**
off to move items again. You can also Shift-drag, drag with the middle
mouse button or slide two fingers to pan. The arrow keys pan when the
active **Pan** button has focus. Zooming back to 100% recentres the room.
**Reset view** also restores the starting angle. Looking around leaves
your placement, active layout and undo history alone.

With bedroom access enabled, open **My Room** in your profile to see your
saved layouts and which one is active. Choose a layout by name in the **Preview** row to look around.
**Use layout** asks for confirmation before it changes the room. Viewing
other designs leaves the selection alone. Visit your room to move furniture.

**Manage** organizes three named designs. Duplicate a layout under a new name,
preview an inactive design or confirm a switch. Switch away before deleting a
design. The original Home design follows verified repository updates. A duplicate keeps
a snapshot. A conflicting update keeps the last valid design until the owner
reviews the new position. With lighting and interiors enabled, a duplicate
starts with the same switch and furnishing settings. They then change
independently. Restoring the active layout returns it to the repository
design and resets its settings to defaults, leaving other layouts alone.
A move preview shows only your own decor at the new door. If the active
layout would block the new entrance or another furnishing, adjust it or
switch layouts before moving. A saved copy can travel with you even when
it needs adjustments. Choose **Review room update** to reposition the
highlighted item or **Reset item** to try its starting position at this
door. Confirming a repair keeps the copy private until you choose **Use
layout**. This also works for designs kept after losing a claim.

The repository key starts a claim. Updates follow the current assignment,
even when the file still names an old door. Linking a replacement repository
keeps existing designs private until you select one. New named variations
can fill free slots while the saved designs stay private. If your backup
wins an expired hold, an earlier unchanged response cannot prevent the
next sync from importing variations. If your own sync settles the hold,
it can publish the current file or withdraw decor immediately.

An owner cannot edit a quarantined design in the game. If a saved copy
is quarantined, a corrected repository publication switches back to Home
and keeps the copy private. If Home was deleted or needs a repair, the
room shows the corrected preset while all saved designs stay private.

Migration `0053` records existing built-in interiors once. The fireside room
follows the permanent holder of HQ 21 with a plain layout at migration time.
The stone room follows its original contributor if they hold HQ 33 with a
plain layout then. Later claims at those doors grant neither build. On the
island the account's build appears on any active standard door with
a plain layout. A preset takes its place until the owner removes the preset.

The original Den, Office and HQ4 bedroom are private fixed designs in
their respective owners' ordinary room libraries. Migration 0057 moves
existing legacy owner/door pairs to normal claims, keeps existing ordinary
claims (including a moved Den owner), and preserves account access, guest
grants and locks. An account that has not yet signed in has a protected
migration reservation, not a fabricated login or linked repository; it
becomes the ordinary claim at sign-in. The original door is not a second
home. Once no longer claimed, it becomes an ordinary open bedroom.

The original design and repository Home are separate choices. Owners can
rename and select the protected original but cannot delete it. To keep two
custom interiors, switch away from the original first. The inactive original
keeps its name and reappears as soon as a slot is free. **Manage** lets the
owner free a slot without overwriting a private copy. These builds follow the owner and fit the
destination; the next owner of a door does not inherit them.

On WebGL, **Edit room** and **Preview my room here** show the selected
built-in design, on the same room card as every other owner. Orbit, zoom
and pan work as usual. The built-in furniture stays fixed. The preview does
not run the desk, seats or door. If WebGL or artwork is unavailable, the
caption identifies the standard room shown instead. Switching designs or
restoring a layout sends everyone in the room back to the hall.

On a Worker with [personal interior publication](personal-room-format.md#publication-pilot)
enabled, either or both variations can reference separate validated artwork
files. Existing single-file designs keep working. Publish the files together
in your own Ooga repo and select one in **My Room**. Only the active design
appears in the room feed. Updates need no upstream pull request. Check the
Worker supports the second file before adding it. The disabled [saved version
pilot](ooga-plus.md#saved-room-versions) keeps both paths and can also show an
earlier edition of either file. The following rules describe the standard preset variations.

With the editor enabled, a format 1 preset can add a `layouts` array of
up to two named variations in the same 2 KiB file. Each entry supplies a
unique `name` and the settings it changes. It inherits the main preset and
cannot set its own door or format. For example, add this field to a furnished
preset.

```json
"layouts": [
  { "name": "Moonlit library", "palette": "midnight", "lighting": "ice" },
  { "name": "Cedar cabin", "palette": "cedar", "furniture": "console" }
]
```

Use the same repository name to update a variation. An in-game rename changes
its display name. A duplicate is independent. Imports fill available slots
without replacing local snapshots. Each preset can include a validated
[`architecture` object](bedroom-architecture.md) for its window, lights,
door and partition. The shelf light moves with the cabinet and shares
the master switch with the fixed lanterns.
Only the active design goes into the claim. Copying or deleting a slot keeps
its lighting and interactive state aligned.

The desk or console has the stable ID `worktop`. Its local metres and yaw in
degrees also position the chair, drawer travel, interaction targets and
standing point. In the combined build the interiors controller replaces the
static drawer fronts, updates the seat and handles with the worktop and
refuses a move while the chair is occupied. The detached preview passes
`privatePreview` so it cannot open a live interaction session. It uses the
architecture builder for the saved window and lighting, cuts away the
near partition, and shows the visible mesh and active light counts. Keep shared editing disabled
until occupancy, relocation and access checks cover the same changes.

## Saved Oogas

In the [disabled Studio pilot](ooga-plus.md#saved-ooga-bodies), open **My
Oogas** while viewing your own character. Enter an optional private name
and choose **Save repository Ooga**. After you publish a new
look, choose the saved version to turn it around and check the fit. Only
**Wear this Ooga** changes what other players see. Your handle, profile
and achievements stay with you.

Choose **Repository** to go back before publishing edits from Studio.
If you delete the private copy you are wearing, your public look stays
in place. You can still choose **Repository** and wear that version.
Switching leaves your GitHub files and saved pet choice alone. It counts
toward your daily publication limit in both directions. You can still
preview while publishing is paused. A new publication of your body,
movements or pets brings the linked version back, except for the collection
settings described under [Saved pets](#saved-pets). If the outfit or original
pet doesn't fit, change your equipment or choose another version.
If your selected version is held for review, Studio shows the same
approved appearance other players see. The selection may be unavailable.

## Saved pets

In the [disabled pet pilot](ooga-plus.md#saved-custom-pets), open **My pets**
in Studio and choose **Save repository pet**. Give it a private name if
you like. Once your linked Ooga has a different pet, choose a saved
version to turn it around in a private preview. **Use as Original** changes
the custom companion on your published Ooga. It counts as a publication.

Your [pet settings](#personal-pets) still decide whether you see Original,
a shared species or No pet. Hide pet and each saved size still work.
Switching Oogas keeps your chosen Original. If two versions cannot fit
together, the current pair stays in place. When you already have a
repository pet collection, saving only a species or size keeps the fitted
pair. Return to the repository before editing the body or a restricted look.
In **My Oogas**, choose
**Repository · Restore Ooga and pet** when offered to return both to
the linked version, including after deleting a private copy.

## Personal wardrobe

For a standard 2 repository, add `"wardrobe": true` beside `"characters"` in
`ooga.json`. Commit it together with `wardrobe/outfits.json` on the default
branch. This opts in to public presets and shows the currently worn equipment
on your island ghost even while you are away. Start with an empty list or try

```json
{
  "format": 1,
  "outfits": [
    { "name": "Original", "selection": null, "size": 100, "wardrobe": null },
    { "name": "No hat", "selection": { "item": "none", "version": null }, "size": 100, "wardrobe": null }
  ]
}
```

In the [hosted Studio](https://oogabooga.land/?scene=studio), **My outfits**
previews a preset. **Save my look** wears the preview. **Save as a new outfit**
adds a named copy to the public repository through the GitHub App. This writes
only the wardrobe file and leaves the equipped look alone. Rename or remove
outfits on GitHub. Remove the manifest flag to stop using the wardrobe.
Removing a preset leaves the equipped choices intact.

In the optional [saved outfit pilot](ooga-plus.md#saved-outfits), open
**Saved designs → Outfits** to try an outfit. Pick a repository
name and **Save private copy**. Free has one slot, Ooga+ and Team have five.
Choose **Try outfit** and check the fit before **Save my look**. The pet
you selected separately stays with you. **Make primary** marks your first
choice if you return to Free. You can do this for each category here.
**Export wardrobe** downloads all the last accepted repository presets.
**Export saved copy** downloads the selected private design, even if it
is inactive. In any category, **Remove saved copy** frees the slot and
clears that copy's primary choice. GitHub and the current look stay as they are.

In the separate [preview of future limits](ooga-plus.md#design-slot-preview),
open **Design slot preview** in Studio, or **Saved designs** if you already
have that panel. Choose a category to see which designs would have a slot.
**Export repository design** downloads the validated version of a linked
original as JSON. **Mark preview read** records that you saw the preview.
It leaves all your choices and repository files alone.

Use up to 12 unique names, each 1–32 characters, starting with a letter or
number. Spaces, periods, hyphens and straight apostrophes are allowed inside.
The file can be up to 48 KiB. Each outfit contains a name and the
[existing equipment choices](character-equipment.md#studio-and-live-state).
`selection` is the original hat (null), no hat, or an item and its exact
version. `size` is 80–120 percent, subject to the safe fit for that head.
`wardrobe` is null or a map of supported slots to pinned items or allowed
custom values such as a colour or pet. Existing character fitting rules apply.
A custom baked body without matching editable code has fewer changeable slots.

The Worker checks the default branch at the same commit as the character,
and keeps the last good set on a bad edit. The open Studio checks for updates
every 20 seconds while visible. A save sends the head it was based on and
uses the existing file's blob SHA. Studio loads a new character when there
is no unsaved preview. A preview keeps the revision it showed, so a competing
character edit will conflict and load the newer look. If a character commit
succeeds but publication is delayed, Studio still saves the equipment.
Deleting a file still listed in the manifest is an error. Removing the flag,
withdrawing the character or losing ownership removes the cached outfits.

## When the island reads it

Installing the island’s GitHub App on your public personal `ooga` or
`ooga-characters` repository lets OBL read it even before you first sign in.
A valid manifest can publish a room alone. A valid claim follows the same
queue and reservation rules as every other claim. Installing the App
by itself grants no reservation, room or signed-in session.

The Worker accepts installation, installation repository and push events at
`/api/characters/push`. The only new hint it uses is an installation number.
GitHub independently confirms the App installation, repository selection,
public visibility and matching numeric user ID. Unknown installation hints
share a ten-second cooldown. Every two minutes the Worker checks the next
five installations and revisits an overdue link to recover missed events.
A complete pass can take several intervals. No open game or player login
is needed. A removed or suspended grant ends this watch. Before first
sign-in it also withdraws the App-only publications. After sign-in the
ordinary public repository link still works independently.

Discovery uses the island's sign-in eligibility rules, including reserved
logins and the joining pause. For an owner with no island login record,
an installation from before automatic discovery began needs a fresh install
or a first sign-in. An older grant alone cannot tell a first visit from a
deleted account. Deletion also blocks a grant the scanner has yet to reach, even if the
account still has a link to an older installation. Every publication checks
its authority again at write time.
Reinstalling keeps the current day's publishing count.

On sign-in, on a push (its webhook), about once a minute while the contributor is on the island, and on a "Check now" press, the Worker makes one conditional
request for the default branch's head commit (an ETag, so an unchanged repository
costs nothing against the rate limit). Unchanged: done. Changed: it fetches
`ooga.json` and each `character.json` at that commit, validates them, and stores each
valid one in R2 under its digest with a D1 row (account, handle, digest, body
version, commit). An invalid file changes nothing: the last good revision stays, and
the contributor sees the validator's message in the studio.

An OBL admin or maintainer can also select a name in [Banned players](open-joining.md#moderation).
This reads the current public repository on demand, verifies its owner by
numeric GitHub ID and validates the character at the default branch head.
The preview uses only the model from that commit. It creates no publication,
saved copy or repository link.

A plain repository webhook, which a contributor's agent adds with one `gh api` call, tells the Worker of a push at
once. It carries no secret and is never believed: it only says which repository to read.

For each environment separately, set a random webhook secret on the GitHub
App, then put the same value in that Worker’s `CHARACTER_APP_WEBHOOK_SECRET`.
Keep it separate from the App private key and repository hooks. With the
binding present, App events require GitHub’s SHA-256 signature on the exact
body. Signed repeats share a bounded one-day fingerprint record. Unsigned
pushes can only nudge known signed-in links. Without the binding, legacy App
hints still share the global discovery throttle. In either mode the Worker
checks ownership, repository selection and the current head independently.
A missed event is recovered by normal reads and installation sweeps.

A newer read supersedes an older one for the same account. While Studio
checks a save, background nudges yield to that check. A Studio edit requires
the verified current head and available file checks. Already committed
changes still reach the rooms when a later read takes over. Each successful
write records a change. A read sends one final update per affected handle,
even when it removes a pet and then the entire body. Withdrawing a
body, pet or movement invalidates the stored head immediately, so resetting
the branch to its earlier commit restores the declared files. Each changed
body commits with its validated motion and pet settings, receipt and count.
An extras-only change leaves the body receipt alone. A bad file keeps the last
good version of that handle. Other valid handles can still advance. Outfits and
room decor advance with the verified link after a clean pass. The door must
still be available. Removing a declaration withdraws that content even during
a pause or after a [daily limit](open-joining.md) is reached.

## Showing it to everyone

- **Players nearby.** The room already tells pages about bodies and equipment. It
  sends a digest as a hint. The page checks the server’s current decision before
  fetching by digest. Files revalidate on reuse. The page swaps the Ooga on
  its next frame, as the wardrobe already does. Nearby players might see the old look
  for a moment.
- **Everyone else, and offline Oogas.** The ghost keeps the player's saved look
  while the player is away. The page reads `/api/characters/published` on
  startup with `movements=1&revisions=1`. It follows notices and checks known
  handles on reconnect. While visible, a page checks an opaque moderation
  stamp every 30 seconds, shared through the room where available. A changed
  stamp prompts a fresh check, as do temporary rollbacks and missed connections.
  Rebuilding an already met player reuses the last lookup. A hold masks the
  bundled and downloaded copies, including deferred replies. A verified
  rollback may show the approved alternative while the hold remains.
  If an older revision is held, the approved current revision can still
  load. A failed replacement falls back to stock. A local hide keeps the validated body
  within the same memory budget. Hidden bodies are the first to go under pressure.
  Restore reuses a matching body and the current movements immediately, or starts
  loading a missing body. It waits for pending decisions and never extends a rollback.
  Neither button sends a list of hidden players or changes which handles the page checks.
  HQ checks room décor independently on its existing 20-second visit poll.
  The hub also reads the worn equipment
  for public wardrobes. See [ghost tracks](auth-and-presence.md).
- **Updates.** The island checks on sign-in and after a push. [Check now](#when-the-island-reads-it) requests another read.

## The baked format

`character.json` is canonical JSON, a few rules wide:

- `standard` and `body`: the repository standard and the **body version** it was
  baked against (see Body versions and lands).
- `handle`, `display`, `joined`: as today's character files.
- `look`: the documented look fields only (skin, hair, fur, height, build and the
  listed flags).
- `parts`: one mesh per named part of that body version (`head`, `headClosed`,
  `torso`, `upperArmL`, `foreArmL`, `handL`, ..., `club`, `hat`, and the attachment
  points the body version lists). Each mesh is vertices and faces with colours from
  a palette, in the part's own frame, the frame the game animates. No part may reach
  past its envelope in that body version (a torso cannot be a wall, a hat cannot be a
  tower).
- Visual choices such as `petRidesHat`, `skater`, `gasMask` and `stoneAxe`
  use animations supplied by the island. A drawing of a jetpack or nunchaku
  grants no equipment or special attacks. The island decides which Oogas
  have built-in packs, foot rockets and nunchaku moves.
- `voice`: the poke line and idle lines.

Nothing else. No functions, no URLs, no fields the standard does not list.

### Size and powers

The baker, publication service and game check a standing pose in metres. The
height in a look scales the builder, so changing that number alone cannot tell
you whether a design fits. A rejected publication keeps the last accepted look.

| Check | Height | Width | Depth | Horizontal radius | Width × depth |
| --- | --- | --- | --- | --- | --- |
| Bare head, torso and legs | 0.90–2.05 | 0.35–1.25 | 0.25–1.00 | | |
| With relaxed arms and accessories | 2.40 | 1.50 | 1.75 | 1.35 | 1.75 m² |
| With carried gear | 2.45 | 1.50 | 2.20 | 1.35 | 2.05 m² |
| Weapon in motion | 2.45 | 2.20 | 2.20 | 1.65 | |
| Temporary transformation | 3.00 | 2.00 | 2.00 | | |

Single values are upper limits. Measure the horizontal radius from the
centre between the feet. The standing check leaves out companions, weapons
and the stride of a moving Ooga. The check includes the drawn mesh and its
alternate skins, with seated legs pointing forward. A modelled weapon counts
at the scale it can reach in the hand or on the back.
Extended apple legs count the leaf in the
full silhouette. A ground sigil may reach one metre out and half a metre up.

An alternate form within the standing limits can stay on. A larger one
returns automatically after five seconds. Wait thirty seconds after it ends
before using it again. Only the original published Gigabrain revision has
an exception. Changing the file requires a design within the regular limits.

The game supplies and times the animations. A normal burst fits a two-metre
radius for up to three seconds. A mask mark fits a 1.50 m radius and fades
within seven seconds. Both stay within four metres of the floor below the
Ooga. Small foot sparks can travel up to 2.70 m from the body's position at
emission and last up to 2.2 seconds. A twirl lasts up to two seconds.
Repeating a gesture uses the same animation slot. See [crowd effects](auth-and-presence.md#crowd-effects).

### The packed copy

A mesh ordinarily stores its `verts` as base64 Float32 positions. In a
fresh cast migration, rounding a coordinate can move a portrait edge or
change which face is visible. For these meshes the baker writes a base64
Float64 `coordinates` table in first-use order. The same Float32 stream
then holds exact integer indices into that table. The table travels in
the packed header. Readers check the table, indices and decoded positions
before use. Vertex, reach, drawn size and file limits stay the same.
Existing files without the table keep their original interpretation.

`character.json` is what an owner publishes, what is checked and what a digest names. What a page downloads is that file
packed (`pack` in `character-baked.js`): the arrays as bytes instead of base64, each distinct coordinate once, corners as
differences, colours by number, and a mesh that starts like an earlier one (a closed head after its open one) only from
where they part. Then gzip. Nobody bakes or publishes anything differently.

It is exact: `unpack` gives back the same JSON to the byte, and `pack` checks that before it answers, so an Ooga cannot
look different packed. The page runs the same `validate` on it. A file that would not come back the same has no packed
copy, and the Worker answers its JSON at the packed address. The page asks for the JSON itself where the packed copy is
missing or damaged, and in a browser without `DecompressionStream`.

Hosted and live bodies share a bounded queue. Each handle has one current
request. A newer digest or withdrawal cancels older work, including a
pending JSON fallback. The local player and nearby visible players go
first when a slot opens. Decoding and building take separate frame turns.
The existing appearance stays on screen while a replacement waits.

The page budgets downloaded templates by count, UTF-8 bytes of the
verified JSON, vertices and faces. For both mesh counts it charges the
larger of stored detail and the validator's worst drawn pose. Replacing a
revision reuses its slot. On a tight budget the page can return a less
visible character to its local look, keeping the same player, name and
position. It can request their publication again on return. An update
that cannot fit or build leaves the prior body in place. Limits in
`character-loads.js` are smaller below 8 GiB of reported device memory
or, with no memory hint, on a coarse pointer. They bound the downloaded
cast. A template already shipped in the page, a copy still on screen
during a swap and GPU buffers awaiting housekeeping have separate lifetimes.

If a shown revision fails to restore, prepare for WebGL or draw in Canvas,
the page falls back to its local character or a stock body. The fallback
also works under reduced motion. A late failure from an older mesh cannot
remove a replacement. The page remembers a failed digest locally and can
accept a different revision. No failure report leaves the page.

Live and hosted readers cap streamed bytes before parsing, including both
sides of gzip. The decoder checks counts, shared mesh prefixes, indices,
palettes and the expanded JSON budget before accepting a complete pack.
The page verifies the handle and owner and computes SHA-256 over the
reconstructed `JSON.stringify` output, matching the Worker and site build.
Only the requested revision can replace a body. A failed check leaves the
current look in place. A live rename accepts a confirmed former handle with
the old or current owner login. A staged asset must match its exact handle.

- The Worker packs a published file when a page asks for it and keeps the answer at the edge for a day. Nothing more is
  stored, so a withdrawal has nothing more to delete.
- The site build writes `/art/baked-<handle>-<digest>.pack` beside the `.json`.

On 2026-12-22 the 17 Oogas then published came to 15–215 KB packed, where their JSON gzipped came to 34–511 KB. A
coordinate used twice costs little the second time, so a model on a coarse grid
(positions rounded to 1/8192 m) packs smaller than the same model unrounded.

### Checking a sculpted character after baking

[The baker](../src/js/character-baked.js) stores indexed faces, colours,
the `smooth` flag and explicit vertex normals. Give thin pieces their inner
faces in the geometry. A viewer’s two-sided material setting cannot travel
in their place. Budget for those faces, both eye shapes and extra poses.
Keep a usable shape for each supported pose. A custom update loop for
fingers or fabric stays in the game that implements it.

Compare the source and restored character at the same zoom in Studio.
If shading changes, check shared indices and normals first. If an underside
disappears, check the winding and the pose mesh being selected. See
[sculpting for movement](sculpting-oogas.md) and the
[fit checklist](custom-character-fit.md#share-what-you-checked).

### Framing the character button

A tall leaf or a wide hat can pull a face off centre in the character button. To frame
that button yourself, add a skin named `portraitFrame` to the head in your character’s
`dress.model(k)` hook. Give it two opposite corners in the same local coordinates as
the finished head. It needs no faces. This example centres a face at the origin.

```js
const frame = BL.models.geometry();
BL.models.pushVert(frame, -5 * k.u, -4 * k.u, 0);
BL.models.pushVert(frame,  5 * k.u,  4 * k.u, 0);
const head = k.parts.head;
head.skins = { ...head.skins, portraitFrame: frame };
```

The midpoint sets the centre. Move both corners together to pan, or spread them
apart to show more of the head. The game draws the full portrait in that frame,
so details outside the button can be clipped. Other portraits keep their usual
framing. Omit the skin to fit the button to the portrait again.

The [apple portrait](ooga-chat-app.md#artwork) for `w-s-bitcoin` fits the whole body in every icon and skips the head frame.

Preview the button in the studio, then bake and push the source and `character.json`
to your own repository as usual. The corners travel in the existing head skins.
Older clients ignore them. No game change is needed for each new crop.

## Airtight, cheap rules

One validator, shared unchanged by the Worker, the studio and a contributor's own
check, as `chat-policy.js` and `reaction-policy.js` are shared today. A contributor
who passes it locally passes on the server. It checks:

1. **Shape.** Exactly the listed fields and types; total size at most 2 MiB (`LIMITS` in
   `character-baked.js`).
2. **Geometry.** Finite numbers, every vertex within 6 m of its part's origin (per-part
   envelopes for each body version are still to come), faces only indexing real
   vertices. Per character: at most 120,000 vertices and 80,000 faces, so no Ooga costs
   much more to draw than the most detailed one today.
3. **Behaviours.** Only listed switches, with their documented parameters in range.
4. **Text.** `display` and voice lines pass the existing character text screen,
   lengths capped.
5. **Identity.** The handle is the account's own reserved handle; the body version
   is one the island supports.

All of it is a single linear pass. Nothing is run, rendered or judged by hand.

What the validator cannot catch (a crude shape, an offensive picture made of blocks)
is handled after the fact, as chat is: a report button, and maintainer tools to hide
a revision, roll a character back, or ban an account's publishing. Rollback is cheap
because every revision is kept by digest.

## Budgets and tiers

Every limit is a budget the validator checks, and budgets can differ by account: a free allowance, with paid
subscriptions given more. What a budget should measure is what a character costs everyone else, since every player near
it downloads it and every page draws it:

- **Detail** (vertices and faces), which is the cost on every viewer's GPU. This is the budget worth tiering. Today's
  median Ooga is a sensible free amount; the cap above, about Bitclank-Bill, is the most any tier should reach.
- **Bytes**, which follows detail closely and costs download and storage.
- **Revisions per day**, which cost storage and review attention. Characters per account are not a budget: every account has one.

Two things stay the same for every tier, so paying buys detail, not an advantage: the body's size and reach (its
envelope), and the switches it may turn on. A crowded place can still draw distant or numerous Oogas at lower detail
whatever their tier. The account's tier comes from the server, never from the file: the validator takes the budget as
an argument.


## Body versions and lands

This is the rule every character and every land follows. It is agreed; the parts marked *to build* are not code yet.

### Terms

- A **body version** is the contract a character is baked against: its parts, their frames and envelopes, its
  attachment points and the behaviours it offers. Versions are named `hero-1`, `hero-2`, ... and ordered by that
  number. `hero-1` is today's modelled body (`BODY` in `character-baked.js`).
- A **revision** is one published `character.json`, stored by its digest. It names exactly one body version.
- A **land** is anything that draws players' Oogas: each scene of the island, an integrated scene, and an independent
  land that chooses to draw OBL characters from the public published files.
- The **default Ooga** of a body version is the look hashed from the account's login at that version, as a new
  player's is today. It is never stored, so every land can make it.

### The rules

1. **One character per account.** `ooga.json` names exactly one character, the one the island's cast keys to that
   login. Pets, costumes and seasonal looks are the wardrobe's, not extra characters. The validator refuses a manifest
   that names more than one.
2. **The island keeps one revision per body version.** For each account it keeps the current revision and the last
   good revision at every older body version that account ever published (its **shelf**). Publishing at `hero-3`
   never deletes the `hero-2` revision; a newer `hero-2` push replaces the old `hero-2` one. Withdrawing the character
   (the manifest stops naming it, the repository goes private, is deleted or is transferred) withdraws the whole shelf.
3. **A land declares which body versions it can draw, and two choices.** Nothing else about versions is a land's to
   decide or to code:

   ```js
   bodies: {
     oldest: "hero-1",      // the oldest body version it draws
     newest: "hero-2",      // the newest
     older: "upgrade",      // a character older than "oldest": "upgrade" (default) or "default"
     newer: "previous",     // a character newer than "newest": "previous" (default) or "default"
   }
   ```

   An island scene sets it on its scene object (a scene without one draws what the island draws). An independent land
   that draws OBL characters puts it in its `cave-connection.json` and its directory entry.
4. **One shared function decides what is shown.** `resolve(shelf, land)` (*to build*, in a shared module both the page
   and the Worker load, as `character-baked.js` is) returns the revision to draw and why:

   | The account's current revision is... | The land draws... |
   |---|---|
   | within `oldest`..`newest` | the current revision |
   | newer than `newest`, `newer: "previous"` | the newest revision on the shelf within the range; if there is none, the default Ooga at `newest` |
   | newer than `newest`, `newer: "default"` | the default Ooga at `newest` |
   | older than `oldest`, `older: "upgrade"` | the current revision run through the upgrade steps up to the newest version within the range; if a step is missing, the default Ooga at `newest` |
   | older than `oldest`, `older: "default"` | the default Ooga at `newest` |

   No land writes its own fallback. Every land showing the same player the same way is the point: a player who walks
   from one land into another sees their Ooga change only where those lands' ranges differ.
5. **Whoever ships a new body version ships its upgrade step.** A new version `hero-N+1` comes with
   `upgrade["hero-N"]`, a pure function from a `hero-N` revision to a `hero-N+1` one (an extra joint moves with its
   parent, a moved attachment point is moved), or with an explicit `null` and the reason in its spec, in which case
   older characters fall to the default Ooga in lands that no longer draw `hero-N`. Steps chain. There are no downgrade
   steps; the shelf covers a land that is behind.
6. **The island's support window.** The main island draws a body version for at least six months after its successor
   ships, and the version's spec states the date it ends. The studio warns an owner from 60 days before, and offers
   Upgrade. Other lands set their own range, and say so in their declaration.
7. **A player is told.** Where a land draws a fallback, the player's own tooltip and the studio say which (shown as
   your `hero-1` Ooga here; shown as your default Ooga here, and why), so nobody wonders where their look went.

### What changes where (to build)

- **Shared module** (`character-versions.js`): `BODIES` in order, each with the date it shipped, its support end and
  its upgrade step; `resolve(shelf, land)`; the land declaration's validator.
- **Validator** (`character-baked.js`): accept any body version in `BODIES`, not only `hero-1`; refuse a manifest with
  more than one character.
- **Worker** (`character-repos.js`): keep one row per account and body version in `character_published`; the published
  list gives each handle its shelf (`{ handle, current, shelf: { "hero-1": digest, ... } }`); the room carries the
  shelf's digests rather than one.
- **Page** (`character-live.js`): resolve each Ooga against the active scene's declaration, and resolve again when the
  scene changes.
- **Checks:** a suite check that every scene's declaration (or the island's) is valid and that `resolve` is the only
  path from a shelf to a drawn Ooga; a check that each body version but the first has an upgrade step or a stated
  `null`; the directory's validator refuses an entry that draws OBL characters without a declaration.

## The kit and the studio

- The bake tool is ours, versioned with the body version: today's
  `models.buildCaveman`, `hero-body.js`, `dress` hooks and the build kit `k`, run
  once on the contributor's side to produce `character.json`. Their code runs only
  there.
- The studio is the friendly path: edit, preview and Save, which commits to the
  player's repository through the island's GitHub App (Saving from the island).
- [Make your Ooga](make-your-ooga.md) covers the local preview, approval and publication steps.

## Moving the current cast

Moving is optional. The built-in cast stays available, including existing
[reviewed offline copies](#reviewed-offline-copies). A contributor can
[preview a migration](#preview-your-own-migration), compare it with their
current design and publish when ready. Start with the owner's existing
repository and preserve any unpublished work. Use `rock` as the default
branch for a new or empty repository.

On the island, **Check now** in the move prompt rechecks the linked
repository. An invalid edit leaves the last good revision in place.
Later personal edits use the same repository. Changes to a hosted design
follow the [maintainer PR path](character-bundles.md).

## Costs and limits

- **GitHub.** One request a day for each signed-in account without a repository; one conditional request per read for one with it, a few more on a
  change, through the Worker's existing token.
- **Storage.** One D1 row per published character and its file in R2, gzipped (tens to a few hundred KB).
- **Room.** One digest per body record, sent only on a change.
- **Not covered:** a genuinely new kind of behaviour or movement still needs a game
  change from us. Looks, gear, colours, voice and existing behaviours never need a
  maintainer again.
