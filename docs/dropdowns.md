# Dropdown inventory

[Contributing Oogas → Sort by](../src/js/roster-panel.js) is the reference. Both Ooga Booga Land (OBL)
and standalone Ooga Chat (OC) load [native.css](../src/native.css). A single-choice `select` gets
the shared field, triangle, keyboard focus and option styles automatically. Keep widths and
alignment with the panel. See [HUD layout](hud-layout.md#the-look) for colours and touch behaviour.

The 44 default player-facing fields include 7 shared by both apps, 10 elsewhere on the island, 9 in DSB Land
and 18 in Character Studio. A field counts once even if several panels can open it. The tables list
choices in display order. For device, account and live room lists, they describe which entries appear.
This source inventory records no player activity.

## In both OBL and OC

| Where | Field | Choices |
| --- | --- | --- |
| [Microphone](../src/js/microphone-picker.js) | Input device | Before joining, System default and available named inputs. While active, available inputs by label or Microphone N. A missing current input remains visible but disabled. |
| [Start a chat → Go live](../src/js/chat-hosts.js) | Voice links during this stream | Invite linked players · Pause all links |
| [Room settings](../src/js/chat-throws.js) | Lob cooldown | 3s · 5s · 10s · 15s · 20s · 30s · 60s |
| Room settings | Poops to mute | Off · 3 · 4 · 5 · 6 · 8 · 10 · 15 · 20 · 30 · 50 · 100 |
| Room settings | Clear one hit every | 1s · 2s · 3s · 5s |
| Room settings | Mute duration | 3s · 5s · 10s · 15s · 20s · 30s |
| Room settings | Recovery time | 5s · 10s · 15s · 20s · 30s · 60s |

[Throw policy](../src/js/chat-throw-policy.js) supplies the five sets of values. The controls keep
their disabled states when throws or timed mutes are off.

## On the island

| Where | Field | Choices |
| --- | --- | --- |
| [Contributing Oogas](../src/js/roster-panel.js) | Sort by | Most recent · Most contributions |
| [Online Oogas → Advanced settings](../src/js/players.js) | Ooga effects | Full · Reduced · Minimal |
| [The Commons → Private](../src/index.html#L689) | Pad size | 256 KB · 1 MB · 16 MB |
| [Broadcast camera](../src/js/broadcast-controls.js) | Crop guide or preview device | Full feed · Phone portrait · Phone landscape · Desktop |
| [Room editor](../src/js/room-editor.js) | Layout | Saved slot names, with · Active on the current layout when applicable |
| [Room editor](../src/js/room-placement.js) | Furniture | Writing desk, Console or Laptop table · Rug · Bed or Sleeping beanbag · Bookcase and cabinet · Fireplace · Sofa or Guest beanbag · Rocking chair. Only items in the layout appear. |
| [Blackjack → Invite a friend](../src/js/blackjack-table.js) | Friend to invite | Other online Oogas outside the table, by display name or login |
| [Ember Den → Fireside record](../src/js/poker-fireside-record.js) | Side and track | A1 · A greeting, A2 · Someone who gave me a chance, A3 · A question for you, B1 · Your answer, Pendleton |
| [Ember Den → Book of Blocks → Garden](../src/js/poker-lounge-heirlooms.js) | Memorial tree | [Shrine order](../src/js/poker-cathedral.js) — The White Paper · October 31, 2008, The Genesis Block · January 3, 2009, A Cypherpunk's Manifesto · 1993, Running Bitcoin · January 2009, Bitcoin’s Open Source Contributors, The Seed · Self-Custody, The First Halving · November 28, 2012, Bitcoin Pizza Day · May 22, 2010 |
| [Bitcoin Observatory](../src/index.html#L2805) | Learning path | Discover · 90 sec, Understand · 10 min, Master · 25 min. Discover is disabled while following a presentation. |

## DSB Land

| Where | Field | Choices |
| --- | --- | --- |
| [Studio → Personal sound and microphone setup](../src/js/studio-session.js) | Microphone | Default microphone, then device labels or Microphone |
| [Studio → Host controls](../src/js/studio-catalogue.js) | Reviewed program | Studio color study · 12 seconds, Quiet color study · 8 seconds |
| [Studio → Host controls](../src/js/studio-session.js) | Participant | Other Studio participants, raised hands first. Names can include queue position, invited and speaking revoked. |
| [Maxis](../src/js/maxis-show.js) | Practice film | Supplied practice reel names. Hidden when no reels are supplied. |
| [Maxis → Host desk](../src/js/maxis-events.js) | Break length | 1 minute · 5 minutes · 10 minutes |
| [Maxis → Playlist & captions](../src/js/maxis-playback.js) | Caption size | Medium · Large · Small |
| Maxis → Playlist & captions | Contrast | High · Soft · Yellow |
| Maxis → Connection rehearsal | Latency | 0 ms · 180 ms · 800 ms |
| Maxis → Connection rehearsal | Packet loss | 0% · 20% · 50% |

## Character Studio

[Studio](../src/js/scene-studio.js) builds the following lists. The catalogue entries below are a
snapshot of the bundled choices on 2026-12-31. The linked catalogues supply additions and revisions.

- **Show another Ooga** lists the [cast](../src/characters/) alphabetically by display name or handle.
  A character without a file appears first with “(no file)”.
- **My outfits** offers Try an outfit… followed by the owner's repository outfit names, or No outfits yet.
- **Saved designs** in the disabled [outfit pilot](ooga-plus.md#saved-outfits) replaces that picker
  with Outfits, Oogas, Rooms or Pets and a list of saved copies and remaining repository choices.
  Private names, primary status and availability appear only for the owner.
  In the [report-only rehearsal](ooga-plus.md#design-slot-preview) the same
  two fields appear in **Design slot preview** beside the existing picker.
- **My Oogas** in the disabled Studio pilot lists the repository body and saved versions with private names, current selection and availability.
  If the worn copy was removed, the menu starts at **Choose an Ooga…** so the owner can select even a single remaining version.
- **My pets** in the saved pet pilot lists private versions of Original.
  The body menu can also offer **Restore Ooga and pet** for the linked pair.

<details>
<summary>Show another Ooga — bundled names</summary>

100megasats · 2140data · amlozano1 · beeforbacon · Bitclank-Bill · bitcoinubuntu · Boatface · bortlesboat · breagoth · Bryan · Calle · cypherboxllc · dani69654 · Daniel Buchner · defenwycke · DickWhitmanBTC · Doggo · doggyballs · dplusplus1024 · DrNeski · fabu-rex · fnbip · fractalencrypt · genXbtc · getfoxy · Global-DSB · Hash Brown · hero-gamer · HodlDee · Holo-Elfstone · HomerHodl · hotpixelgroup · Humble Warrior · j25dunn · jdelg718 · Joe Carlasare · kaloudis · Kimi of giveabit.io · knorrium · korg1970 · l0n0 · LaptopsPlural · Liran · marc26z · max-radin · mhodl · Midy-Machete · miguelmedeiros · mikeinspace · mononaut · moonsettler · MrHodlX · natalievarty · NEEDcreations · NickDaGreek · Optimus Ooga · ottoz0r · payals · pdubl22 · portlandhodl · RandyMcMillan · Raybon · Rearden · Rijndael · Rob Hamilton · Sani · SatsMason · shitnobi · stacktoshi · tiffanyvarty · timechainb · Tmmmemcee · unclejim7 · w-s-bitcoin · YellowBrokeIt · yuri-svb · zmeyer44

</details>

### Wardrobe

Each visible [slot](../src/js/equipment-wardrobe.js) starts with **Original look**, except Hat,
which starts with **Original character look**. The remaining choices come from the
[hat catalogue](../src/equipment/hats/catalog.json) and the
[wardrobe catalogue](../src/equipment/wardrobe/catalog.json). Hat variants nest beneath their parent.
A saved revision outside the current choices adds its label with “· saved version”.
The list below excludes retired pieces, which can still appear as saved revisions.

| Field | Choices after the original |
| --- | --- |
| Body | Male · Female · Male, lean · Female, lean · Male, big-boned · Female, big-boned |
| Pet | Crocodile · Bearded dragon · No pet (when the owner has pet settings) |
| Hat | No hat · Straw hat · Spiked helmet · Green Bitcoin beanie · Green flame crown · Taproot cap · Gold space helmet · Ruby crown · Orange-band top hat · Gold crown · Navy hood · Black snapback · White snapback · Red plaid trapper hat · Black hood · Big Bitcoin snapback · Purple wizard hat · Mail helm |
| Hair | Bald · Black cap of hair (fnbip) · Black cap of hair (NEEDcreations) · Blonde long hair · Brown cap of hair · Chestnut cap of hair · Dark brown cap of hair · DrNeski's hair · Holo-Elfstone's hair · l0n0's hair · Light brown cap of hair · Silver long hair · White cap of hair |
| Eyes | Plain eyes · Blonde blank eyes · Brown eyes · Glowing cyan blank eyes · Glowing golden eyes · Glowing orange blank eyes · Glowing orange eyes · Teal eyes |
| Glasses | No glasses · Blue goggles · Dark glasses · Teal glasses |
| Mask | No mask · Boat cowling · Bryan's mask · Calle's mask · Daniel Buchner's mask · Dental mouthpiece · Gas mask (MrHodlX) · Joe Carlasare's mask · mononaut's mask · moonsettler's mask · Pig ears · Rearden's mask · Rob Hamilton's mask |
| Mouth | No mouth · Plain mouth · Smirk |
| Beard | Clean-shaven · Black beard (fnbip) · Black beard (NEEDcreations) · Blonde beard · Brown beard (dani69654) · Brown beard (Liran) · Chestnut beard · Dark brown beard (miguelmedeiros) · Dark brown beard (timechainb) · Dark brown beard (Holo-Elfstone) · Grey beard · Light brown beard · White beard |
| Shirt | No shirt · Fur strap · Leopard top · 2140data's shirt · Daniel Buchner's shirt · Doggo's shirt · Holo-Elfstone's shirt · l0n0's shirt · Liran's shirt · mononaut's shirt · MrHodlX's shirt · Optimus Ooga's shirt · RandyMcMillan's shirt · Raybon's shirt · Rijndael's shirt · Sani's shirt · stacktoshi's shirt |
| Gloves | Bare hands · 2140data's gloves · Doggo's gloves · mononaut's gloves |
| Belt | No belt · Hide belt with stone buckle · 2140data's belt · Doggo's belt · l0n0's belt · Liran's belt · Optimus Ooga's belt · SatsMason's belt |
| Pants | Leopard loincloth · 2140data's pants · Daniel Buchner's pants · Doggo's pants · Holo-Elfstone's pants · l0n0's pants · Liran's pants · mononaut's pants · MrHodlX's pants · Optimus Ooga's pants · Raybon's pants · Rijndael's pants · SatsMason's pants · stacktoshi's pants |
| Shoes | Barefoot · 2140data's shoes · Daniel Buchner's shoes · Doggo's shoes · l0n0's shoes · Liran's shoes · mononaut's shoes · MrHodlX's shoes · Rijndael's shoes · stacktoshi's shoes |
| Back | Nothing on the back · RandyMcMillan's back piece |
| Primary weapon | Wooden club · Slim wooden club · amlozano1's weapon · Bouquet · Calle's weapon · Daniel Buchner's weapon · Diamond club · Energy rod · Global-DSB's weapon · Gold key · Gold SVRN sword · Hash Brown's weapon · Hockey stick · hotpixelgroup's weapon (hotpixelgroup) · Hurley · Joe Carlasare's weapon · Longsword · Machete · Medkit · mononaut's weapon · moonsettler's weapon · Propeller club · Rearden's weapon · Rijndael's weapon · Rob Hamilton's weapon · Staff · Stone axe · Sword · Totem club · Wrapped can |

<details>
<summary>Saved revisions and hidden controls</summary>

Retired pieces can appear for a player who saved them. Some versions share a display name.

| Field | Retired labels |
| --- | --- |
| Hair | Auburn long hair · hotpixelgroup's hair |
| Eyes | White eyes · Wide green eyes |
| Mask | Gas mask |
| Beard | Black beard (hotpixelgroup) |
| Shirt | Global-DSB's shirt · hotpixelgroup's shirt · Red fur with hide vest · Red fur with hide vest (Global-DSB) |
| Belt | Global-DSB's belt · hotpixelgroup's belt |
| Pants | Global-DSB's pants · hotpixelgroup's pants · Red fur pants · Red fur pants (Global-DSB) |
| Back | hotpixelgroup's back piece |
| Primary weapon | Acoustic guitar · Acoustic guitar (Bitclank-Bill) · hotpixelgroup's weapon |

Four hidden selects back a slider and swatches. They each include Original look and Custom.
The Pet list also has a hidden Custom entry for sizing.

| Field | Presets |
| --- | --- |
| Height | Slider value |
| Skin | Fair · Light · Peach · Tan · Warm · Golden brown · Brown · Chestnut · Bronze · Deep brown · Dark |
| Hair color | Black · Dark brown · Brown · Light brown · Chestnut · Ginger · Blonde · Platinum · Grey · White · Blue · Green · Pink · Purple |
| Eye color | Brown · Hazel · Amber · Green · Blue · Ice · Grey · Violet · Red · Gold |

</details>

## Other controls with a triangle

- [Poker → Emote](../src/js/poker-emotes.js) is an action dropdown on desktop and a bottom sheet
  on phones. Nice hand · Good game · Wow · Phew · Laugh · Groan · Slow clap · Thinking · Shrug · Salute.
  Each press sends one reaction. There is no persistent selection.
- The microphone button follows its device dialog. Room controls gives way to the expanded card.
  The weapon shop's Levels button, the poker and blackjack player lists, the watched table and
  OC's Online Oogas list follow their expanded state. The island's online counts navigate to a
  panel or scroll to a location. Their arrows indicate the destination.
- Sections that reveal content use `details[open]`. The Commons' question mark opens help and has
  no triangle. Dialog launchers, navigation, sliders, tabs and step-through buttons keep their own controls.

| Area | Expandable sections |
| --- | --- |
| Shared profile | Links, Bitcoin tips, Sayings, Accounts & links |
| OBL profile and notifications | Room access, Guests, Backup paths after upgrading, Missing backup paths, No clanker? Do it yourself |
| Studio and Online Oogas | Pose, Test scene, Camera & play, Appearance, My Oogas, My pets, Saved designs or Design slot preview (pilots), Save as a new outfit, Advanced settings |
| World Map, Block Frenzy and Observatory | Durable Objects, All controls, Show the math or Technical notes and sources |
| DSB Land and Studio | World radio, Bitcoin sky & ride, Transcript and description, Personal sound and microphone setup |
| Maxis | Choose a seat, Book a show, Simulated audience, Playlist & captions, Connection rehearsal |
| Ember Den | Blackjack tables, How to play for each game, round recap, Recent hands, Connection options, Shuffle & hand verification, What could change for Bitcoin?, Inspect blocks |
| [Ember Den journey](../src/js/poker-journey.js) | Last six sightings, Shifts, network and tickets, Where is this from?, Read the evidence, Explore the station, Why might the deficit persist?, What does the sum leave out?, Look around, Seats and ticket, Night ledger, seats and ticket |
