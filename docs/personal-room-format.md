# Personal bedroom interior data

You can keep Home and two custom designs in a claimed HQ or B1 bedroom.
Publish them for free in your own public Ooga repository. You can switch
designs in **My Room** without pushing another commit or opening an OBL PR.
Local tools only check and preview files.

The separate [saved version pilot](ooga-plus.md#saved-room-versions) is off.
It lets an owner save an edition of either file in **My Room**, then switch
between that edition and later publications. Keep the same two filenames.
Wait for the matching client and Worker before using the new controls.

## Publication pilot

Use a Worker with bedroom editing, access, privacy, interiors and
`PERSONAL_ROOM_ART=1`. Wait for a Worker that supports both filenames
before adding a second reference. An older reader rejects the new manifest
and keeps the previous publication. After an upgrade, use **Check now** if
a push still shows an old error. Reload older tabs to see the current room.

1. Claim your permanent bedroom with the existing standard 2 `mainRoom`
   setting first. Keep your current door and Home. Each variation uses
   one of three saved slots. If a private copy occupies a slot you need,
   choose what to free in **Manage**. The Worker preserves private copies.
   If your protected original is active, select Home or your first custom
   design before adding the second. The original keeps its name and
   returns to the list when a slot opens.
2. Export one design to `main-room/room-data.json` and optionally another
   to `main-room/room-data-2.json`. Run
   `node scripts/room-format.mjs --portable /path/to/room-data.json`
   and the destination preview below for **each** file. The full boundary,
   shortest eligible entry, clearances and all picture, motion and interaction
   checks apply separately. Each submitted and normalized file must fit
   128 KiB. Each design can place 48 parts using up to 24 meshes and three
   lights. Every placement counts toward the 8,000-triangle limit.
3. Keep `main-room/room.json` within 2 KiB. Add each reference once, with
   its own unique name and no other settings. For example, an existing
   claim with an empty Home could use this file.

   ```json
   {
     "format": 1,
     "room": "HQ-13",
     "layouts": [
       { "name": "Cabin", "interior": "room-data.json" },
       { "name": "Fireplace", "interior": "room-data-2.json" }
     ]
   }
   ```

4. Push the manifest and referenced files together. The Worker reads
   only these fixed siblings at the same verified commit. Each interior
   starts with the standard shell and bed, independent of Home's furnishings,
   desk, media, architecture and placements. In your profile open **My Room**,
   preview a design by name, choose **Use layout** and confirm. Everyone
   in the room returns to the hall when you switch.
5. Keep each variation's repository name and filename paired, even after renaming
   a layout in the game. Order does not matter. Replace either file to
   update it. A missing, invalid or oversized artwork file leaves its
   last accepted design in place while the other file can update.
   An invalid shared manifest stops the entire room update. Remove a
   reference from `layouts` to withdraw just that design. The other file
   can remain on its own, including `room-data-2.json`. Withdrawing the
   active design returns the room to Home or the primary preset if Home
   is unavailable. Changing repositories removes both old artwork links
   and keeps private layouts until you choose one again.

The WebGL visitor loads only nearby art for the visible revision. The
standard room remains while loading or when the bytes fail validation.
Static meshes, picture surfaces, day and night brightness and decorative
sway use the shared preview code. Reduced motion disables sway. An admitted
visitor can use Space or the existing touch action button near a seat, turn
or feed anchor. Turning and feeding stay on that visitor’s device. The room lock
governs admission. No artwork can install a collision mesh, send messages,
start media or change another player’s state.
Selected artwork is public, just like the owner’s public source repository.

For release review, check an inactive variation, selection, a push during
a visit, an invalid replacement, local hide and restore, quarantine with
and without rollback, and withdrawal while a download is in flight.
Confirm access and walking at both kinds of doors, then check rendering
cost on a phone. Keep real player rooms unchanged until that review.

### Rehearse a publication locally

With the Worker dependencies installed, build the island and use a portable
file with at least one node. The following commands need no GitHub login
or hosted bedroom.

```sh
npm run build:worker-data
npm run build
node --test worker/test/character-repos.test.mjs worker/test/open-joining.test.mjs worker/test/revision-moderators.test.mjs
node test/room-art-pilot.mjs /path/to/room-data.json
node test/room-seat-pilot.mjs
node test/room-variations.mjs
```

The variations rehearsal uses a disposable repository feed and authenticated
local Worker routes. It previews and confirms both designs and Home through
the profile at HQ 13 and B1-10, and checks a guest cannot select them.

The Worker checks use isolated accounts and storage. They exercise private
selection, a changed push, invalid replacement, moderation and withdrawal.
The browser check uses a separate local room feed. It loads the real visitor
at HQ 13 and B1-10, changes the first node’s daylight brightness in memory,
reverts to the earlier revision, hides and restores the owner, then withdraws
the design during a delayed download. Neither door needs to be vacant online.
If the file has a pet spot, the rehearsal checks that only the owner's
companion gets it and that replacing the layout releases it.

For a file with a feed anchor, the rehearsal also checks the bedroom prompt,
the two-second response, cooldown and rejection of stale actions after an
update. Run `node --test worker/test/room-format.test.mjs worker/test/bedroom-interiors.test.mjs`
to check blocked turns, lost admission, competing visitors and late grants.

The seat rehearsal starts two offline Chrome sessions with a disposable
database and a single low bench. It relays page poses and chair requests
to the Worker handlers at HQ 13 and B1-10. It checks exclusive occupancy,
deletion of an earlier saved layout, standing, transfer and withdrawal.
It compares each sitter’s hip height and leg pose on both pages while
seated and again after standing or withdrawal. The second page uses
a phone viewport and reduced motion. The rehearsal
supplies admission and relays messages locally. Hosted access, socket
timing and physical touch still need the checks below.

The editor compares one camera and canvas with the artwork hidden and
shown. Each measurement omits five warm-up draws and reports the median
and 95th percentile CPU submission times in milliseconds for 30 draws.
B1-10 uses an emulated 390 × 640 viewport. A fast result cannot certify
GPU time, frame rate or physical phone performance.

### Hosted acceptance

The switch applies to all eligible owners on that Worker. Before enabling
it, confirm an isolated staging window and a disposable signed-in pilot with
its own linked repository and eligible door. Keep real owners’ rooms and
private slots unchanged. Use only the disposable publisher for the sequence
above. Confirm another visitor sees each accepted revision without reloading,
a rejected push leaves the last good view intact and quarantine hides the
art before trying rollback. Check a physical phone while approaching the
door, entering, walking to the bed and exiting with reduced motion on and off.
Compare the actual floor with the intended artwork. Check the owner's
SLEEP and wake with the bed available; verify that visitors follow the
shared bed rules (only the owner's Ooga may sleep in their claimed room).
For a pet spot, watch from both pages as the owner enters, crosses the
room and leaves. Try **Hide pet** and **Show pet** with the owner inside
and outside. Check for one companion and that a guest's pet keeps following.
Have two admitted players try SIT on the same low seat. Only one should
sit. Check the pose from both pages, delete an earlier saved layout and
confirm the sitter stays. Stand, switch places and check that replacing
the art or losing admission releases the chair. Try SIT, TURN and FEED
with Space and touch. Check that another visitor sees
neither local effect, a person in the swept area blocks a turn, a revoked visit
offers no further actions and existing room controls still work.

Switch between both designs. Withdraw the inactive one and check the active
one stays visible. Withdraw the last one, confirm the old artwork is unavailable, release the
test claim, and restore the staging switch to its previous setting. Record
the staging revision and device results separately from local checks.

Before rolling back to a Worker that understands only one artwork file,
check how many private libraries contain a pair.

```sql
SELECT count(*) FROM bedroom_layouts
WHERE (SELECT count(*) FROM json_each(designs, '$.slots')
       WHERE json_extract(value, '$.art') IS NOT NULL) > 1;
```

If any do, keep the two-file reader and its repository cleanup in place.
The older reader removes only one artwork slot on a repository change.
Use the artwork switch to suspend serving if needed and fix forward.
After restoring the reader, recheck the repository head.

## Approved follow-up design rules

The [HQ 4 pilot feedback and maintainer direction](https://github.com/OogaBoogaX/oogaboogaland/pull/1822#issuecomment-8071261387)
establish the following requirements for future versions of the shared
format. They apply to all personal bedrooms, not just the first pilots.
The checker uses the selected OBL layout for switches and accepts flat
floor art and grouped turns. The picture limit is unchanged.
These checks grant no live activation.

- **Light switches:** reserve clear access to the switches actually installed
  by OBL, using their positions in the selected layout, including any
  partition offsets. A personal asset cannot declare away or obstruct a
  shared switch. When the installed layout is not known, keep the
  conservative clearance checks.
- **Floor art:** allow thin, flat, visual-only rugs and painted floor
  decorations in walking areas. They must stay within the actual bedroom
  boundary and leave the shared floor level, collision and safe walking and
  exit paths unchanged. They cannot act as platforms or extensions of the
  floor.
- **Grouped turns:** allow related parts, such as a picture and its frame,
  to turn together about one shared pivot. Check every part over the full
  motion, including intermediate angles, against the actual room boundary,
  shared fixtures, protected paths, seats and other obstructions. A
  successful check of the start and end positions alone is insufficient.
- **Pictures:** keep the existing per-picture and total pixel budgets
  below until real phone performance measurements justify a change.
  A clear static preview is not a performance test.

The current schema and clearance checks remain the contract for submitted
data until these capabilities are implemented and reviewed. Use the
existing checks to prepare a detached preview. Do not weaken a check or
publish a new asset just to make a prototype pass. A successful preview in
a different shell is not proof of fit in your assigned room or permission
to claim someone else's door. Check the
actual destination and test walking and occupancy separately from render
success.

## Try a design

Keep the design, artwork and optional builder in your own repository.
Only its author runs the builder. From an OBL checkout, inspect the
resulting UTF-8 JSON locally.

```sh
node scripts/room-format.mjs /path/to/room-data.json
```

A successful report lists the cost and proposed interactions. An error
names the first field to fix. Every report says `activation: false`.
This checks structure and preliminary budgets only. It cannot certify
that a design fits a door or is safe to render. No personal script, URL,
HTML, permission, door identifier or network action is part of this format.

## Check a destination and preview the room

Build the game and Worker data as for the [room editor preview](character-repos.md#preparing-a-room-change).
With Chrome available, choose an ordinary bedroom key and a new directory.

```sh
node scripts/interior-preview.mjs HQ-13 /path/to/room-data.json untracked/study
```

The tool reads the door from the built island and checks it against the
Worker's eligible bedrooms. It uses the plain shell and default bed. It
does not look up who owns the room or load anyone's live furnishings.

The editor and local interior previews use the island’s dark rock floor
under custom artwork, including at the doorway. A regular preset preview
keeps its wooden boards. For a different look, use the flat, visual-only
floor art described below. Keep the shared floor level, collision and
walking area unchanged.
Check the actual in-game appearance separately from the editor.

- `scripts/room-geometry.mjs` checks all transformed vertices, even those
  hidden or unused, against the room. It limits the sum of vertex and
  index counts across instances to 400,000. It checks each face and the
  full arc of each proposed turn against the entry, walking path, switches,
  window, bed and exits. At most one turn per node is allowed.
- Look in `review.json` for the part or anchor and the space it touches.
  The checks use conservative boxes. One part can raise several flags.
  For a design with clearance flags, the tool exits with status 1 and
  does not render. Change the source and check again at the intended door.
- On a clear result, `scripts/room-canvas.mjs` draws the design in the
  same detached editor as the existing layout preview. Compare
  `day.png` and `night.png` for the two part brightness settings under
  fixed editor lighting with any room lights at full strength. Water stays still. For a turning part, check
  `turn-half.png` and `turn.png`. Each `seat-<id>.png` shows a generic
  Ooga on one anchor. `feed.png` shows the local response after one second.
  `motion.png` samples the first decoration at a quarter of its period.

If a ceiling hides the interior, put `--cutaway-height 3.25` before the
normal options to draw only below that height in metres. Use the ordinary
command for the complete view. Both commands validate the complete design;
cutting the view cannot clear a geometry flag or reduce the checked cost.

For a short silent clip, use `--animate` to record just the detached
editor canvas to `actions.webm` in Chrome. It shows the first seat, all
turns, local feeding, decorative movement and flickering lights together. No microphone,
camera or screen capture is requested. For reduced motion use
`--reduced-motion` instead. This omits the clip, intermediate angle and
decorative sway and flicker. The final turned view and a static feed response remain.

```sh
node scripts/interior-preview.mjs --animate HQ-13 /path/to/room-data.json untracked/actions
node scripts/interior-preview.mjs --reduced-motion HQ-13 /path/to/room-data.json untracked/still
```

These views cannot certify playability. Actions are sampled from within
reach. They do not simulate multiplayer occupancy, collisions between
furnishings, partitions or custom bed positions. The preview never grants
access or activates a room.

## The document

Use `format` equal to `"obl-interior-1"`, a plain `name` (1–64 UTF-16
units), `frame`, `pictures`, `geometries`, `nodes` and `interactions`.
The optional fields are `bed`, `pet`, `motions` and `lights`. Unknown fields fail. Use empty lists for absent
pictures and interactions. These limits are for prototype review, not
production entitlements.

- The frame is `{"width":7.5,"depth":9,"height":4.25}` in metres. Origin
  is floor centre. Positive x points to the bed, y up and z toward the
  window. The actual assigned boundary always takes precedence. Passage,
  floor level, door, window and partitions belong to OBL.
- Maximum 2 MiB of JSON, 96 geometries, 1–96 nodes, 40,000 stored vertices,
  30,000 stored faces and 60,000 triangles after instancing. Count even
  hidden nodes and the bed decoration. Each polygon costs its size minus two.
- Use up to 16 pictures with integer `width` and `height` of 1–256,
  65,536 pixels total. `channels` is 3 (RGB) or 4 (RGBA). `pixels` is
  the matching byte array, row major, top first.
- Arrays below and pixel bytes use canonical padded base64, little-endian.
  All indices start at zero. Numbers must be finite.

### Optional lossless packing

Keep the editable `obl-interior-1` file. To make a smaller publication
copy, give the packer a new output path. It never overwrites a file.

```sh
node scripts/room-format.mjs --pack study.json room-data.json
node scripts/room-format.mjs --portable room-data.json
```

Use the resulting file for both preview and publication. Compare the
reported sizes. Plain JSON can be smaller for a tiny room. The packed
format is `obl-interior-pack-1`. Its `geometries` field is canonical base64
of the Ooga packer's output for an object containing just the geometry
list. Everything else stays readable, including the seat anchors.

Both publication size checks apply to the complete JSON, including base64.
The digest names its normalized bytes. The reader bounds mesh counts
before allocating arrays, caps the expanded document at 2 MiB, and checks
the same geometry, instances and swept clearances as for plain rooms.
Packing never rounds coordinates or changes the triangle budget.
A tab opened before support for packed rooms or new materials and lights
may show the standard shell instead. Reload the page after the update.

### Meshes

Use the existing Ooga mesh representation. No personal shaders or textures
from another site.

| Required field | Element type | Contents |
| --- | --- | --- |
| verts | Float32 | xyz triples in mesh space, each coordinate within ±16 m |
| sizes | Uint8 | One vertex count per face, 3–64 |
| index | Uint32 | Vertex indices in face order, exactly the sum of sizes |
| colors | Uint8 | One RGB triple per face |
| emissive | Float64 | One value per face, −1 for ordinary shading or 0–1 |

Optional material hints are boolean `smooth`, `castShadow`, `water`,
`glass` from 0 to 1, `beam` from 0 to 8, and `picture`. A picture has
an `image` index, a `rect` array of x, y, positive width and positive
height (each within ±16), and optional `add` from 0 to 1.

### Surface finishes and lights

A mesh may include `materials`, a base64 Uint8 array with one ID per
face in the same order as `sizes`. Omit it to keep the original shading.
The WebGL shader adds a pattern in mesh space over the face colour.
The grain follows a moving part. No external textures or shaders are read.

| ID | Surface |
| --- | --- |
| 0 | Original shading |
| 1 | Wood |
| 2 | Stone |
| 3 | Brushed iron |
| 4 | Rust |
| 5 | Cloth |
| 6 | Leather |
| 7 | Fur |

The room can have up to three stationary point lights. For a warm
flickering lamp beside a hearth, add this field to the document.

```json
"lights": [
  {"position":[-2.6,0.9,1.2],"color":"#ff993e","reach":2.8,"strength":1.4,"flicker":true}
]
```

Positions use room coordinates inside the frame. Use six hexadecimal
digits after `#`, a reach of 0.1–4.4 metres and strength of 0.01–2.
Only `flicker` is optional. The game supplies the timing. With reduced
motion the light stays steady. The live room shares the hub's existing
light budget while nearby and visible, in list order. Put the most
important source first. Visible artwork keeps its lighting when signed out
or reconnecting. The private editor shows steady light. Use the
animated preview to check flicker. These lights add no switches, sockets,
collision or saved state.

### Parts

Each node has a unique `name`, `place` equal to `"room"` or `"floor"`, a `geometry`
index, `position`, `rotation` and `scale` triples, and `day` and `night`
brightnesses in 0–1. Optional `visible` is boolean. Use local scale
(positive, up to 16), rotation as x, y, z angles in radians (within ±8, applied in the
engine’s Z, X, Y order), then
translation (within ±16 m). There is no parent graph. Optional `bed`
takes a decoration geometry index and `mattress` equal to `"plain"`.
Its frame is the existing OBL bed. The island defines sleep and wake.

For a rug or painted floor detail use `"place": "floor"`. Every mesh
vertex must have local y equal to zero. Set the node height to 0.001–0.005 m
above the floor to avoid flicker and rotate only about y. Flat art may
cross an aisle. It cannot move, turn, participate in feeding, add collision
or extend outside the room. The shared walking surface stays unchanged.

OBL supplies the master and lamp switch positions from the architecture
it installs, including partition offsets. A standalone interior has no
inherited switches. With an unknown layout, clearance checks reserve
all four standard positions. The artwork cannot supply a switch list.

### Pet resting spot

Anyone with a custom HQ or B1 interior can choose where their walking pet
lies down. No separate permission or OBL pull request is needed. Wait for
the Worker and page to support this field before publishing it. Older
readers reject unknown fields.

Add one optional top-level field to either artwork file. For example,
this puts the pet on a cushion 27 cm above the floor.

```json
"pet": { "at": [2.5, 0.27, -2.68], "yaw": -2.5 }
```

`at` is the centre of the spot in room metres, with the cushion top
0–0.45 m above the floor. Set `yaw` in radians from −π to π. Zero faces
the window and a positive quarter turn faces the bed. Supply your own
cushion art or use zero height for a rug. The checker reserves 0.3 m
on each side and 0.5 m above the spot, clear of the room boundary,
protected paths, fixtures, seats and moving parts. Leave enough space
for the size of your pet. The shared floor and player bed stay unchanged.

While you're inside, your four-legged walking pet settles there and
admitted visitors can see it. It follows you again when you leave.
Direct control takes priority. **Hide pet** uses the same spot for a
companion sent home, even when you're out. Visitors' pets keep following
their own Oogas. Leave out `pet` to keep the usual behavior.

### Decorative motion

Optionally add up to 16 entries to `motions`. Each names a different
part. For example, this makes a decoration float 8 cm above and below
its resting point every six seconds.

```json
{"kind":"sway","node":"float","move":[0,0.08,0],"period":6}
```

Use a period of 2–60 seconds and three offsets of at most 0.5 m each
in room coordinates. The clearance check covers the full travel in
both directions, including every angle of a simultaneous turn, even
with reduced motion. Seat reservations may not overlap one another
or intersect moving parts.

### Interactions

Up to 16 anchors, each with a unique `id`, a `kind` and an `at` xyz
point in the nominal frame. IDs and node names are 1–40 lowercase ASCII
letters, digits or hyphens starting with a letter. These are requests for
shared behavior. They confer no ability to move or occupy anything.

| Kind | Other fields | Meaning |
| --- | --- | --- |
| seat | yaw | One proposed seat facing an absolute heading |
| turn | node, yaw, optional hint | Turn a named part about its local vertical axis by this angle |
| turn | nodes, pivot, yaw, optional hint | Turn several parts together around one vertical axis |
| feed | reach, eaters, treats, label, hint, seenBy | Local visual response only |

Room owners should be able to choose names, labels and other safe
presentation details in their own Ooga repositories without an OBL PR.
Set layout names in `main-room/room.json`. In `main-room/room-data.json`
or `main-room/room-data-2.json`, give each turn its own `hint` to tell
visitors what will move.

```json
{"kind":"turn","id":"tv","at":[-1.15,2.2,2],"node":"television","yaw":-0.7,"hint":"Turn the TV"}
```

Omit `hint` for “Turn decoration”. Both kinds of turn use the same hint
rule as `feed`. Use nonblank plain text of 1–80 UTF-16 units without control
characters, line breaks, bidirectional embeddings, overrides or isolates.
Markup appears literally. Leave the key or button out of your text.
An invalid hint rejects that design's update. Only the active design supplies
prompts to the owner and admitted guests. OBL supplies the input cue and
the action button label (`TURN`, `SIT` or `FEED`) and controls what happens.

Wait for the Worker and page with turn hint support to be deployed before
publishing this field. Older readers reject it. An older Worker keeps the
last accepted design, and an older open page can show the standard room
instead of the new art. Reload the page after the release.

For a picture and its frame, keep the interaction point separate from
the hinge. Give two or more distinct names in `nodes` and one `pivot`
in room coordinates. Omit `node`.

```json
{"kind":"turn","id":"picture","at":[2,1,-2],"nodes":["panel","frame"],"pivot":[2,1,-1],"yaw":1.5}
```

Each part keeps its offset and orientation relative to the others.
Group members cannot sway or belong to another turn. Clearance includes
every intermediate angle. Each member's swept box must also clear the
swept faces of unrelated parts, including hidden ones. Conservative boxes
can reject a close fit. Reduced motion jumps to the same final pose after
the same clearance checks. Before a turn starts or reverses, OBL checks the
same swept boxes against the local player and nearby visitors. If someone
steps into the swept area during a turn, the whole group pauses until they
leave. The turn then continues from the last visible angle. This applies to
the decoration only. Players can still walk freely through the room.

Yaw is in radians from −π to π. Feeding has reach 0.1–2 m, one to
16 distinct node names in each disjoint group, label `FEED`, a plain
hint of 1–80 UTF-16 units and `seenBy` equal to `"self"`. No media,
persistent state, rewards or player messages.

Start eaters visible and treats hidden. Each target belongs to only one
feeding request. The treat appears and the eater brightens for two
seconds before both reset. Another feed waits for that response to end.
Seats and turns use a local 1.5 m reach. A second turn reverses from the
current angle. The nearest eligible anchor supplies the bedroom prompt.
The visitor checks admission, current artwork, visibility, floor and
distance again when acting. Replacing or hiding the art drops its state.

The detached preview toggles a seat off on a second use. In a local
offline rehearsal, seats 0.35–0.75 m high use the ordinary bench and
stand controls. OBL checks occupancy, remembers the approach for standing
and releases the seat on withdrawal.

Online, the first four seats in that height range use the four existing
chair reservations in document order. Additional seats are decorative.
The island checks admission, distance, the active slot and the exact
published artwork before granting a seat. The visitor checks the route
against the island’s current obstacles and keeps the approach for standing.
Walking away or blocking the route while waiting cancels the request.
Standing, leaving, losing access or replacing the layout releases the
reservation. A disconnected visitor cannot sit offline.
When another visitor sits, OBL uses the reserved chair and the sitter’s
body proportions to draw the hips at the same height on both pages.
The public movement position stays at or above the floor.
The ordinary bed, door and walking paths keep their existing clearances.
Artwork never supplies a solid mesh.

## Check a migration offline

Start with the door shown in My Room. A move can leave a previous key in
the owner's file. Check the same document at both doors if they differ.

```sh
npm run build
node scripts/interior-preview.mjs --review "$door" "$art" untracked/interior-check
```

To check a second door using the same file, give its key after `--also`.
Keep the current door in the usual position.

```sh
node scripts/interior-preview.mjs --review --also "$previous" "$door" "$art" untracked/both
```

In `review.json`, `comparison` separates flags at both doors (`shared`)
from `primaryOnly` and `otherOnly`. Each door has its own `examples` and
`reserved` flag. Only the primary door controls preview images and exit
status. Swap the two keys and use a new directory to see the other door.
The same option works with `--pilot` for draft 0 diagnostics.

Read `review.json` even when the command reports a clearance failure.
It identifies the input by SHA-256, lists affected parts and shows how
far the design exceeds each publication limit. For polygon conflicts,
`examples` identifies the first affected mesh and face, both numbered from
zero. Bounds are room coordinates in metres, minimum x, y, z followed by
maximum x, y, z across the full motion. The boxes are conservative.
Anchors and unused vertices need no corresponding face. A clear destination may
still exceed the portable budget. `portable` means that the file passed the
shared artwork reader, including the shortest entrance. It says nothing
about the owner's assignment or whether publication is enabled.
All personal door keys, including HQ 4 (`0,-7,23.25`), use the same
reader and preview. Passing a check grants no claim or activation.
For an older draft 0 file, use `--pilot` for diagnostics only.

Keep the owner's source intact. Correct the export with the owner and
repeat the check. Check the window opening out to both edges and above
reach, including the 20 cm between the glass and the rear wall. Look
down into the editor too. Ceiling top faces can hide the entire room.
Review the interactions separately in the gated pilot before rollout.

With a valid portable file and an existing Home, stage one proposal
outside the personal checkout. The command uses the first unreferenced
filename and preserves existing artwork. To add another, use the first
proposal as the checkout and choose a fresh output directory.

```sh
node scripts/personal-ooga.mjs room-interior "$checkout" Gallery "$art" untracked/proposal
node scripts/room-preview.mjs "$login" untracked/proposal untracked/compare --compare "$checkout" --door="$door"
```

Open `untracked/compare/index.html`. Compare Home and every named design.
The comparison uses the same validated artwork as the editor and records
content hashes in the diff. The overlay keeps the original artwork bytes.
It never changes the checkout. Leave existing variations, the owner's
builder and the published room alone until the owner approves the result.

## Pilot handoff

- [Cenote](https://github.com/OogaBoogaX/oogaboogaland/issues/1834).
  Inspect the original draft 0 with
  `node scripts/room-format.mjs --pilot /path/to/room-data.json`.
  To check a current door against the proposed HQ 13, use
  `node scripts/interior-preview.mjs --pilot --also HQ-13 "$door" /path/to/room-data.json untracked/cenote`.
  This always produces diagnostics only. The report flags passage parts, the proposed standing mesh, suggested
  motions and excess brightness. It ignores the contents of the draft's
  stand and motion proposals. It never converts or clips the design.
  Keep the level floor and shared entrance. Review the side walls, pool,
  wildlife and every moving extremity with the owner.
- [HQ 4](https://github.com/OogaBoogaX/oogaboogaland/pull/1822).
  The owner offered the [lake cabin revision](https://github.com/MrHodlX/ooga/tree/74aac6fc69a36ab5b8fa614aee25d1d5802ff0a0/drafts/hq4-room/small)
  for the personal-room pilot. It exercises seating, grouped turns,
  decorative motion and flat floor art. Keep it offline until the hosted
  acceptance checks pass, including the owner's bed, two-player seating
  and physical phone. A painted picture supplies no media capability.
  The existing HQ 4 owner uses the same permanent claim and private
  library after the ownership migration. Publish only the approved format
  and select it through My Room when publication is enabled.

Before any publication, follow the [bedroom rules](personal-bedroom-rules.md).
Validate every transformed vertex, swept motion, occupancy and collision
shape, bed and exit path against each actual destination in the reader,
preview and game. Recheck on moves and swaps. Require explicit owner choice
for a slot and preserve private designs, protected originals and the last
good layout. A rejected file must never replace it. Review live rendering,
moderation, withdrawal, accessibility and sync separately on an enabled
pilot account before opening publication to players.
