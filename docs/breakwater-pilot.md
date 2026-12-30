# Breakwater staging pilot

[Scope and approval](https://github.com/OogaBoogaX/oogaboogaland/issues/2107) cover one reviewed SDK destination. [The staging decision](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8237599134) keeps a second seat closed. Use two synthetic accounts locally. The existing Cloudflare account limits apply. There is no separate spend cap, public listing, voice, livestreaming, duels or payment service in this pilot.

## Release boundary

[The multiplayer prerelease](https://github.com/w-s-bitcoin/breakwater/releases/tag/v0.2.0-pilot.1) contains the builder package and a separate, preassembled frame. The frame uses the [pinned SDK](https://github.com/w-s-bitcoin/oogaboogaland/commit/943f5542d8ba2c2ac65d122f6ce4ce4c575e91db), Three.js 0.188.0 with its MIT notice and [credited CC0 assets](https://github.com/w-s-bitcoin/breakwater/blob/91e754a6082e4ae3f9035f7e62608ed24fce6fd6/README.md). The SDK connects the land through a message port. Replacing either release file on GitHub cannot update a deployed version.

Review changes to the builder, SDK, dependency advisories, licenses, frame policy and assets before changing the pin. For the current release the builder source is `91e754a6082e4ae3f9035f7e62608ed24fce6fd6` and the SHA-256 of `obl-land.json.gz` is `1ce99488d175eeaa16701ce614fe78cc54dd51926c0b07067f4daa6f179e5d84`. Verify the package with the pinned SDK's `unpackLand`. Its `installLands` takes the selected combat adapter after the verified Three.js runtime and the two exact origins in `worker/src/land/release.js`, with `workerLand` set to `breakwater`. The checked-in hashes there cover the compressed staging file and its complete uncompressed contents.

The workflow downloads only the staging frame. It treats the file as data, checks both hashes and the expanded length, and splits it into immutable static assets in a fresh directory. They deploy together with the isolated Worker, outside the island site. Every request runs the Worker first, including requests for individual parts. Only an invited iframe can receive the assembled response. The Worker streams parts in sequence to keep memory bounded.

## Deploy and close

The chamber enables **Visit as my Ooga** once the local appearance matches the one selected by Core.
If the current body never arrives, stay in ₿IFRÖST or reload. While visiting, the host counts recent
browser input, active controller use and changed movement or actions toward the island idle timer.
Room heartbeats alone do not count. The frame response enforces the release's own content policy in
addition to the sandbox. Successful joins reset the reconnect budget.

1. Check the [shared staging procedure](pull-requests.md#after-the-merge) and the [current multiplayer profile](multiplayer-rollout.md). Confirm the reviewed revision, origin pair and account. Dispatch **Deploy OBL staging** on the reviewed `rock` with both optional inputs off. This applies the additive grant migration and publishes the private `LandSessions` entrypoint before the isolated Worker needs it. Verify ordinary play and a closed pilot first.
2. For an approved visit, w-s-bitcoin dispatches the same workflow on that same `rock` with only **breakwater** selected. The workflow requires the normal multiplayer configuration, the initiating owner and the same triggering account. It adds only that account's GitHub ID to the generated invitation. Verify the release and UTC expiry in the run log. The isolated Worker gets its own assets, one room class and a narrow session lookup. All account storage and sign-in stay on the island. No new secret is needed.
3. Open [the visit](https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev/x/breakwater). Verify decline, solo entry and opt-in shared entry, one occupant, appearance, movement, bell, return, re-entry and the ordinary island. Check desktop and phone layouts. A missing deployment, changed body or lost room should bring the visitor back. Check closure with an active shared visit. Keep production and the existing native lands unchanged.
4. To stop early, dispatch the ordinary staging workflow at the reviewed revision with the pilot off. This removes admission and disables room refresh. A shared session ends at its next failed refresh. An already issued frame pass lasts at most 30 seconds. A loaded solo frame can run locally until return or the original window ends. The default visit window is one hour. To roll back the land, keep it off until an earlier reviewed pin is approved and reinstalled. Retain the additive table and all player saves.

Record the workflow URLs, revision, frame digest, checks and any gaps on the pilot issue before requesting a wider release. See [privacy](privacy.md#breakwater-staging) for the exact data flow.
