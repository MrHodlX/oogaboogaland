# Breakwater pilot

[Scope and approval](https://github.com/OogaBoogaX/oogaboogaland/issues/2107) cover one reviewed SDK destination.
The [owner visit](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8237599134)
keeps the second seat and voice closed. The [shared release decision](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8285648122)
covers multiplayer and optional nearby voice for signed-in players.
Both use the existing Cloudflare account limits. Neither adds a directory listing, livestreaming, duels or payments.

The [shared backend decision](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8244156582)
covers a local [larger room](movement-ownership.md#independent-land-rooms). Breakwater reuses its membership
and session checks. Both deployment profiles use the direct room socket.
The hosted coordinator has no deployment bindings. Keep crowd and failure drills on local fixtures.

## Reviewed visits

The [visit decision](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8245087927)
covers the shared chamber flow. Only Breakwater has an entry in `worker/src/land/visits.js`.
Each entry names a trusted release selector, invitation and isolated room binding. A link such as
`/x/breakwater` can only select a reviewed entry. It cannot supply an origin, grant or service.
Adding a land requires a separate review and its own private bindings.

The island renders the reviewed description and asks before loading the frame. Sharing starts
unchecked. The visit and private room upgrade must agree on the release and access window. A private configuration
can narrow the offer to solo by setting `rooms: false` in `BREAKWATER_PILOT`. This removes the
choice and blocks room tickets, upgrades and refreshes. A change in either direction ends existing
visits on recheck so the player can read the new offer before choosing again.

Keep the pilot closed when updating the chamber and both Workers together. A page or grant from
before consent checks cannot be reused. Open the original direct link again for a fresh decision.
For rollback, close admission and restore the previous matched versions before any new invitation.

## Release boundary

[The multiplayer prerelease](https://github.com/w-s-bitcoin/breakwater/releases/tag/v0.2.0-pilot.1) contains the builder package and a separate, preassembled frame. The frame uses the [pinned SDK](https://github.com/w-s-bitcoin/oogaboogaland/commit/943f5542d8ba2c2ac65d122f6ce4ce4c575e91db), Three.js 0.188.0 with its MIT notice and [credited CC0 assets](https://github.com/w-s-bitcoin/breakwater/blob/91e754a6082e4ae3f9035f7e62608ed24fce6fd6/README.md). The SDK connects the land through a message port. Replacing either release file on GitHub cannot update a deployed version.

Review changes to the builder, SDK, dependency advisories, licenses, frame policy and assets before changing the pin. For the current release the builder source is `91e754a6082e4ae3f9035f7e62608ed24fce6fd6` and the SHA-256 of `obl-land.json.gz` is `1ce99488d175eeaa16701ce614fe78cc54dd51926c0b07067f4daa6f179e5d84`. Verify the package with the pinned SDK's `unpackLand`. Its `installLands` takes the selected combat adapter after the verified Three.js runtime and the two exact origins in `worker/src/land/release.js`, with `workerLand` set to `breakwater`. The checked-in hashes there cover the compressed staging file and its complete uncompressed contents.

The workflow downloads only the staging frame. It treats the file as data, checks both hashes and the expanded length, and splits it into immutable static assets in a fresh directory. They deploy together with the isolated Worker, outside the island site. Every request runs the Worker first, including requests for individual parts. Only an invited iframe can receive the assembled response. The Worker streams parts in sequence to keep memory bounded.

## Inspect a builder release

The [release intake decision](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8245764410)
covers a private operator command for `w-s-bitcoin/breakwater`. The command makes one check
when invoked. It cannot change a pin, approve a release, open admission or deploy a Worker.
Use the offline checks in `node --test worker/test/land-release.test.mjs` for rehearsal.
Obtain separate authorization before contacting GitHub with the live App.

On a trusted operator machine, use an owner-only directory outside the checkout and any web root
(`chmod 700`). Set `DESK` to that directory. Put the independently verified numeric App, owner,
installation and repository IDs in `$DESK/invitation.json`. Replace all sample IDs below.

```json
{"appId":10,"ownerId":20,"installationId":30,"repositoryId":40,"reviewed":[]}
```

Set `OBL_LANDS_KEY_FILE` to the owner-only PEM for the read-only OBL Lands App. Use a selected
repository installation. Keep this key separate from the character App and the Worker.

```sh
node scripts/land-release.mjs "$DESK" scan v0.2.0-pilot.1
```

Omit the tag to inspect GitHub's latest stable release. A prerelease needs its explicit tag.
The command checks the App and installation, limits the token to reading the invited repository
and compares the downloaded package to the published digest. It resolves the tag to a commit,
checks the package's commit, manifest and asset checksums against that revision and rechecks the
release, tag and invitation after download. The command saves `obl-land.json.gz` and `receipt.json`
in a directory named after the tag. Repeat scans verify those files without replacing them.
A changed release needs a new tag.

The full receipt ID identifies this exact package, its source and its GitHub identities. A matching
manifest and assets cannot prove how the generated game code was built. Inspect the code, markup,
styles and dependencies, follow the SDK checks above and record the maintainer's decision separately.
Only after review, add the exact receipt ID to `reviewed` in the private invitation. Remove it on
withdrawal. A clean scan alone never adds an ID.

To restore a previously reviewed candidate offline, set `TAG` and `ID` from that decision and run
`node scripts/land-release.mjs "$DESK" restore "$TAG" "$ID"`. The command checks the invitation,
receipt and archived bytes again before replacing `$DESK/candidate.json.gz`. It needs no key.
A rejected restore leaves the previous candidate intact. Keep the original receipts for rollback.
The candidate is a builder package for review. The deployment workflow still uses the separately
pinned frame described above.

## Deploy and close

The chamber enables **Visit as my Ooga** once the local appearance matches the one selected by Core.
If the current body never arrives, stay in ₿IFRÖST or reload. While visiting, the host counts recent
browser input, active controller use and changed movement or actions toward the island idle timer.
Room heartbeats alone do not count. The frame response enforces the release's own content policy in
addition to the sandbox. Successful joins reset the reconnect budget.

1. Check the [shared staging procedure](pull-requests.md#after-the-merge) and the [current multiplayer profile](multiplayer-rollout.md). Confirm the reviewed revision, origin pair and account. Dispatch **Deploy OBL staging** on the reviewed `rock` with both optional inputs off. This applies the additive grant migration and publishes the private `LandSessions` entrypoint before the isolated Worker needs it. Verify ordinary play and a closed pilot first.
2. For an approved visit, w-s-bitcoin dispatches the same workflow on that same `rock` with only **breakwater** selected. The workflow requires the normal multiplayer configuration, the initiating owner and the same triggering account. It adds only that account's GitHub ID to the generated invitation. Verify the release and UTC expiry in the run log. The isolated Worker gets its own assets, one room class and a narrow session lookup. All account storage and sign-in stay on the island. No new secret is needed.
3. Open [the visit](https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev/x/breakwater). Verify decline, solo entry and opt-in shared entry, one occupant, appearance, movement, bell, return, re-entry and the ordinary island. Check desktop and phone layouts. A missing deployment, changed body or lost room should bring the visitor back. Check closure with an active shared visit. Keep production and the existing native lands unchanged.
4. To stop early, dispatch the ordinary staging workflow at the reviewed revision with the pilot off. This removes admission and disables room refresh. A shared session ends at its next failed refresh. An already issued frame pass lasts at most 30 seconds. The chamber rechecks solo and shared visits, including during loading. Revocation returns the visitor on the next check. Two successive service failures also end the visit. The default visit window is one hour. To roll back the land, keep it off until an earlier reviewed pin is approved and reinstalled. Retain the additive table and all player saves.

Record the workflow URLs, revision, frame digest, checks and any gaps on the pilot issue before requesting a wider release. See [privacy](privacy.md#breakwater-staging) for the exact data flow.

## Production candidate

The [hosting decision](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8243838264)
covers preparing this candidate. The [production controls](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8284102893)
keep admission off by default. Deployment and authorization for each audience are separate decisions.

### Shared release

Public access means any signed-in player with an eligible Ooga can use `/x/breakwater`.
The chamber offers solo play and asks separately about multiplayer. Each group has eight
seats. A new group opens as the last fills, up to sixteen groups. Rejoining replaces
an existing connection. After a disconnect the room briefly remembers the group
and prefers it if space remains. These bounds limit fan-out. Measure
capacity with synthetic players locally before offering a wider release.

The chamber offers **Join voice** only after a shared connection. Listening does
not start the microphone. **Turn mic on** requests permission. **Mute mic** stops
capture. **Voice controls** lets a visitor mute an individual in both directions or leave voice.
Movement, interaction and local speech count as activity. The island's idle pause ends
the shared visit, releases the seat and stops capture. Returning requires fresh consent.
The land frame never gets microphone permission. The room relays live audio only
between participants within 12 metres using current reported positions and both
participants' choices. A shorter hearing preference applies. Walls do not block
sound. Proximity cannot guarantee a private conversation.

1. Review the public scope, release and staging plan. Deploy ordinary staging first.
   Select both `breakwater` and `shared_breakwater` on the same reviewed staging
   revision. Check two accounts, solo play, consent, movement, distance, muting,
   reconnect, shutdown and exit. Keep microphone capture and load testing separate
   from synthetic audio rehearsals. Restore ordinary staging after the visit.
2. For an approved public deployment, follow the same verified closed installation
   and profile procedure as the owner visit. Use `shared@SHA@closed-run-ID` for
   `breakwater`. Verify the signed-in audience, both Worker versions, signed-out
   login, consent and normal island health. This mode stays open until stopped.
3. After verifying the public release, with approval set the repository variable
   `BREAKWATER_PUBLIC_RELEASE` to the exact production frame digest. An ordinary
   guided partitioned release then carries the island binding without downloading,
   publishing or reopening the separate land. Leave the variable unset for a
   closed pilot. Clear it before changing the release digest or retiring the land.
4. **Close Breakwater production** stops the land independently, including during
   a partial release. Clear the variable and make an approved ordinary release
   to remove the island route. A restart requires fresh approval and a closed run.

### One production visit

1. Review the whole island release, staging results and current profile. Follow the
   [manual release procedure](multiplayer-rollout.md#manual-production-dispatch) for the exact
   approved revision and invitation. Confirm the existing island exports `LandSessions`.
   Use fresh dispatches as `w-s-bitcoin` on official `rock`. Stop if the revision changes.
2. Run **Close Breakwater production** with the full approved `revision`. It installs only the
   closed Worker, with the same room identity and immediate code updates. It needs no game
   download, database, island binding or multiplayer profile. Check the successful publish,
   denial of a direct visit and refusal of entry through the island. Record the run ID.
3. Run **Deploy OBL production** on the same revision. For `breakwater` enter the full SHA,
   an `@` and that numeric run ID. Leave `profile_digest` empty and `from_roster` off.
   The deploy job verifies the latest closed run and partitioned profile before migrations.
   An intervening production dispatch invalidates the closed run. Close again before retrying.
   It checks the pinned archive, prepares the paired files and dry-runs both configurations.
   Only after the isolated publish succeeds can the island grant the initiating account access.
   The hour starts at preparation. Record the UTC cutoff, release and both Worker versions.
4. Check [the direct link](https://oogabooga.land/x/breakwater) signed out and as the owner.
   Repeat the desktop and phone checks above, including re-entry and a return from a shared room.
   Complete the normal island checks. Record gaps without publishing visit passes or account data.
   An ordinary deployment with the option empty removes the invitation.

Use a fresh build directory for each mode. Start with the normal multiplayer preparation for the
reviewed revision and environment. Keep its existing island capacity, destinations and voice settings.
The generator checks the repository, branch, actor and triggering actor. It writes configuration and
immutable parts locally and never deploys them. The input is the same pinned archive as staging.

| Preparation | Result |
| --- | --- |
| `node scripts/stage-breakwater.mjs <archive>` | Existing staging visit for the initiating owner |
| `node scripts/stage-breakwater.mjs <archive> --production-closed` | Separate production service with admission off |
| `node scripts/stage-breakwater.mjs <archive> --production-invite` | Time-limited production candidate for the initiating owner only |
| `node scripts/stage-breakwater.mjs <archive> --staging-shared` | Signed-in multiplayer and optional voice on staging |
| `node scripts/stage-breakwater.mjs <archive> --production-shared` | Approved signed-in production release with matching room and island settings |
| `node scripts/stage-breakwater.mjs - --retain-shared` | Keep the pinned island binding on routine releases without publishing the land |

The island, land and emergency-stop configurations are `.breakwater-island.json`,
`.breakwater-land.json` and `.breakwater-stop.json`. Treat them as private operator artifacts.
For a local rehearsal use disposable account fixtures and run Wrangler with `--dry-run` for each
configuration. Confirm the target account, domain, service name, class, rate limiter, window and
release before considering deployment. Ordinary production keeps its current routes and bindings.

### Asset delivery

The packaging step verifies the archive and original frame before separating its scenery into
binary parts. Both payloads have reviewed digests in `worker/src/land/release.js`. The frame pins
the production parent, bootstrap, game code and styles. It still forbids outbound connections.
The chamber fetches the scenery with a separate single-use pass, without cookies or a referrer.
It forwards one chunk at a time over a private port. The bootstrap checks the size and digest of
each asset before launching the original game. A bad or missing asset cancels entry.

### Monitor, stop and recover

The chamber posts to `/api/land-travel/check` while the visit is open. The island checks the current
session, appearance and consent terms, then privately confirms the room's release and expiry. The response exposes
no roster. A closed window, expired session or withdrawn invitation returns the visitor to ₿IFRÖST.
Two consecutive failed service checks also end a visit. A room disconnect uses fresh admission on
reconnect. A failed remote body download shows the fallback and retries with backoff. Departure or
a changed revision cancels the pending download.

If publishing the island fails after publishing the land, close the land and check the earlier
island and private service versions before recovery. To stop early, run **Close Breakwater production**
at the approved current revision. It shares the production queue and waits for any running deployment.
It replaces only Breakwater, without game assets or session access. Expiry also ends admission.
Watch the admission, transfer and session checks, Worker errors and room disconnects. Keep request URL
logging disabled. The land and stop configurations request immediate updates for active room
objects. Expect open sockets to disconnect on update. A solo visitor returns after the failed service checks.
Verify failed admission and return to the chamber, then remove the island invitation. Keep the
reviewed pair of Worker versions and asset digests. For recovery, restore a known matching pair
closed, verify both payloads, then prepare a fresh window. A changed release pin requires a matching
island update. Keep grants, stale windows and player saves out of the rollback artifacts.
