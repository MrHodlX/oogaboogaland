# External sources

These are the only hosts outside the page's own origin that a visitor's browser contacts. Each one is a deliberate, read-mostly exception to the rule of no external requests (AGENTS.md, Privacy). The list was written for #261, where Noderunners Radio's two hosts were approved on 2026-11-29. Adding a host, or sending one something new, needs a maintainer's yes and a line here in the same PR. That is not blanket permission for other services.

For [DSB timing](dsb-noderunner-milestone.md#live-timing), the Worker also opens
one independent connection to the same fixed Noderunners stream on demand.
It sends no visitor parameters, credentials or playback data. It returns only
timing estimates to browsers and neither saves nor rebroadcasts audio.
[Approval on #261](https://github.com/OogaBoogaX/oogaboogaland/issues/261#issuecomment-7981466577).

## Bedroom laptop exception for local development

The [approved pilot](https://github.com/OogaBoogaX/oogaboogaland/issues/1796#issuecomment-8012154711)
allows an iframe from `www.youtube-nocookie.com` only in an explicitly staged
preview. Starting a YouTube video loads it for the owner and eligible visitors
inside, including late arrivals. The browser sends the video ID, start time,
origin referrer and usual request metadata. YouTube controls the requests and
storage inside its frame. Screen sharing uses the existing island socket in local previews and the approved HQ 2 study. Production allows no external player.
No YouTube player script is added to the island.

## Native land release review

The [owner release tools](https://github.com/OogaBoogaX/oogaboogaland/issues/2188#issuecomment-8266147307)
reuse the operator-only GitHub App requests below for separately invited Valhodl and DSB Land
repositories. They read the tagged Git tree from `api.github.com` to compare every declared file.
The [owner preflight](https://github.com/OogaBoogaX/oogaboogaland/issues/2196#issuecomment-8267302738)
uses that same read-only access to read the invited repository, its default branch and the
recursive Git tree at the branch tip before the first release. It checks the branch again
after reading the tree. It makes no repository writes or release downloads.
The owner workflow template publishes an archive on a stable tag only in an owner's repository
after onboarding. The OBL operator command can stage a release for review. OBL installs no
scheduled job and adds no browser or game Worker requests.

## Breakwater staging

The [operator release check](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8245764410)
contacts `api.github.com` for App and repository identity, a single-repository read token, the release,
tag, source manifests and package. Only the token request uses POST. A package redirect may go once
to `release-assets.githubusercontent.com` without the App credentials. Only the operator runs this
command. It sends no visitor data and adds no browser or Worker requests.

With [approval](https://github.com/OogaBoogaX/oogaboogaland/issues/2107#issuecomment-8237200212),
a signed-in staging visitor who accepts the [pilot](breakwater-pilot.md) loads a sandboxed frame from
`breakwater-staging.wickedsmartbitcoin.workers.dev`. It receives the IP address, browser headers and a short-lived
frame pass, with no referrer or island credentials. The island sends the [agreed public look](privacy.md#breakwater-staging)
through a message port. Room traffic stays on the island socket dedicated to this visit.

Both [production modes](breakwater-pilot.md#shared-release) use `breakwater-production.wickedsmartbitcoin.workers.dev` for the
frame and one credential-free scenery download by the chamber. Each mode requires separate approval.
Nearby voice stays on the existing room socket. Only the chamber loads the same-origin audio worklet.
Local rehearsals use loopback.

## What ordinary island requests carry

- The visitor's IP address, user agent and request time, as any browser request does. No host here gets cookies or credentials from us: no call sends credentials to another origin, and many set `credentials: "omit"` explicitly.
- No page address. `src/index.html` sets `<meta name="referrer" content="no-referrer">`.
- Nothing else unless the table says so. None of these requests names the visitor, their account, their Ooga or where they are on the island.
- Voice and Go Live carry a person's own content (the last row). A visitor's microphone audio is sent only while they have voice on. The voices they hear can arrive without it, since a signed-in visitor overhears some places and Ooga Chat listens on its own. Go Live sends gameplay video and game audio independently of the microphone, including the host's view inside private rooms and their own cards at the table.

The content policy in `src/index.html` lets fetches and sockets reach any `https:` or `wss:` host, an owner decision so the feeds can be polled. Audio is limited to the two radio streams below, and images to the page itself and `data:` URLs. Scripts, styles and fonts never come from another origin.

## Hosts

| Host | Used by | What for | When | Sends beyond the basics |
| --- | --- | --- | --- | --- |
| `mempool.space` | `chain.js`, `mempool.js` | Blocks, fees and the transaction backlog (REST and the `/api/v1/ws` socket); a last-resort BTC/USD price | Whole page life | Nothing |
| `blockstream.info` | `chain.js` | Esplora fallback for the same chain snapshot, used when mempool.space keeps failing or `?chain=esplora` asks for it | Only on fallback | Nothing |
| `api.exchange.coinbase.com`, `ws-feed.exchange.coinbase.com`, `api.coinbase.com` | `chain.js`, `dsb-data.js` | BTC/USD price: the ticker socket, then REST stats, candles and spot fallbacks | Whole page life; DSB's candles during a DSB visit | Nothing |
| `api.kraken.com` | `chain.js`, `poker-market.js` | Price fallback; the Ember Den's market record (OHLC) | Fallback; every five minutes during an Ember Den visit | Nothing |
| `api.timechainindex.com` | `timechain-data.js` | The Timechain Sphere's distribution and UTXO boards | During a Timechain Sphere visit | Nothing |
| `oogatron.wickedsmartbitcoin.workers.dev` | `oogatron-live.js` | The jumbotron's stats | Every minute | Nothing |
| `api.github.com` | `jet-feed.js`, `totem-feed.js` | The Lightning Jet Hangar's boards read their repository once a page life. Merge Rock's older totem feed reads public pull requests only when the site's Worker can't answer (a static host or a file page) | Once; fallback only | Nothing |
| `stream.noderunnersradio.com` | `dsb-radio.js`, `dsb-audio.js` | Noderunners Radio's audio stream, outdoors in DSB Land when music is on, respecting mute and the browser's play rules, with a Play button when the browser asks for one | While it plays | A cache-busting timestamp |
| `noderunnersradio.com` | `dsb-tv.js` | DSB TV: now playing and history, polled at most every 15 s and only while the TV screen is in view or the TV is open; song search; a song request's Lightning invoice and its payment status | Polling while watched; the rest only on the visitor's action | The text typed into search; the chosen song (artist, title, source, track id) when requesting it; the invoice's payment hash while its status is checked, until queued or 15 minutes |
| `s2.radio.co`, `public.radio.co` | `timechain-party-radio.js` | The Block Party's EDM Sessions stream and its now-playing status | While the Block Party radio plays | Nothing |
| `stun.cloudflare.com`, `turn.cloudflare.com`, Cloudflare Realtime SFU | `voice.js`, `src/ooga-chat/ooga-chat-media.js`, `chat-gameplay.js` | Voice chat on the island and in Ooga Chat: STUN finds a route, a TURN relay over TLS on port 443 is offered when a direct path is blocked, and the SFU carries the media. Every SFU session and the relay's short-lived credentials are set up through the site's Worker (`/api/voice/*`, `worker/src/sfu.js`), so the page never holds Cloudflare credentials | While a signed-in player has voice on. Without voice, a receive-only session with no microphone (`overhear`, `voice.js`) opens after the player's first click or key press while they stand outdoors on the main island or watch an Ember Den table. Ooga Chat's receive-only listener runs on every signed-in page with a live audience feed | The visitor's microphone audio, only while voice is on and unmuted. Every session, including a receive-only one, makes STUN and SFU connections, and the voices heard come back over them. Go Live also sends the host’s gameplay canvas and Soundscape to the SFU. A viewer receives them only after choosing Watch gameplay. The page and Worker do not record these streams |

Plain links (citations, shop and project pages) open only when a visitor follows them, so they aren't listed. Neither are images credited to another site, such as Stackchain Magazine's art or Without Rulers' products, which ship as `data:` images.

The island Worker reads the [chat hosting roster](ooga-chat-operations.md#chat-hosting)
from `api.github.com` on a schedule. It sends the App's signed assertion and installation ID
to verify the installation and request a read-only token. It uses that token to read the member
list and check the public count, sending the organization name and page parameters. Until cutover,
the personal token checks its owner's membership and reads the list by cursor. No player request
triggers this lookup.

Every ten minutes, when configured, the island Worker reads effective
[revision moderator roles](open-joining.md#revision-moderator-sync) from
`api.github.com`. It sends a separate read-only credential, the repository
`OogaBoogaX/oogaboogaland`, `affiliation=all`, page size (`per_page`) and
page number (`page`). The lookup sends no player or report information.

When an admin or maintainer opens a [banned player’s Ooga](open-joining.md#moderation),
the Worker requests public repository metadata and the default branch head
from `api.github.com` by repository ID or owner and repository name. Without
a usable link it asks GitHub for the current login by numeric user ID first. It reads
the manifest and character file at that commit from `raw.githubusercontent.com`.
The ban record and the reviewer's identity stay on the island.

The island Worker asks `api.github.com` for its authenticated App installations
and checks selection for a matching public Ooga repository, including before
the owner's first visit. Installation IDs, public repository names and IDs
go to GitHub. On island account deletion, the Worker resolves
the numeric user ID and asks GitHub for that login's installation to prevent
automatic restoration. No private contents or unrelated repository lists are fetched.

For the [migration notice](review-notices.md) the Worker can request the public `ooga.json` and
the headers alone for `src/<handle>.js`, `portrait.png` and the applicable files under `legacy/`
(`voxel.js`, `fit.json`, `portrait.png` or `shell.json`) in the character's directory.
These requests to `raw.githubusercontent.com` use the synced public repository name and commit,
without credentials or browser details.

The island Worker also uses GitHub on behalf of players who opt into a
[personal wardrobe](character-repos.md#personal-wardrobe). It reads the
public outfit file and any declared [main room](character-repos.md#main-room) at a specific commit.
For an existing claim this can include the two referenced artwork files
`room-data.json` and `room-data-2.json` from the same directory and commit
on `raw.githubusercontent.com` ([approval](https://github.com/OogaBoogaX/oogaboogaland/issues/2148#issuecomment-8256139046)).
Only the verified owner of the repository can submit a room. At capacity the room service checks team activity through Oogatron before reopening an inactive claim. On an explicit Studio save the
GitHub App writes the outfit name, equipment choices and no-reply commit
author to that repository. The browser talks only to the island for this.

For [personal pets](character-repos.md#personal-pets) the Worker reads the public collection at the verified commit. On a Studio pet save it sends the collection, any simultaneous character edit and the expected branch head to the GitHub GraphQL API in one GitHub App commit.

For an opted-in [Ooga+ profile](ooga-plus.md#what-visitors-see), even a signed-out
read may refresh the island Worker's shared Oogatron contributor snapshot to check
the owner's character. The request carries no player, viewer or membership details.

## Not in use

- The in-game DSB Spaces archive stays off. #261 approves restoring it after the integration and security review, as a published playlist and audio files played by our own code, with no third-party scripts on our origin. It gets its row here when it returns.

## Farmer Bill’s Provisions

The demo uses local sample data and keeps checkout inside OBL. Live activation requires maintainer approval. The browser calls the same-origin merchant API. In live mode the Worker queries the configured merchant’s myshopify.com Storefront endpoint, forwarding buyer IP, and proxies approved Shopify product photos. Product links and checkout open the merchant site only on a visitor action. See the [merchant guide](merchant-platform.md).
