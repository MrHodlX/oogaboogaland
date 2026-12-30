# Make your Ooga Booga Land character

Open an AI coding assistant that can search the web and work on your computer.
In an empty folder, paste this prompt.

```text
Make me an Ooga for https://oogabooga.land using the guide at https://raw.githubusercontent.com/OogaBoogaX/oogaboogaland/rock/docs/make-your-ooga.md and ask one simple question at a time. If you can't read the guide, tell me and help me plan my look only. Wait for my approval before creating anything.
```

You don't need to know how to code or have used an AI assistant before.
You choose how your Ooga looks, what it says and whether it has a pet. You can
use photos or just describe what you want. You'll see the result in the character
studio on your computer and can change it before deciding whether to share it.

Making an Ooga lets you play. To be listed as a contributor too, see
[who is a contributor](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/CONTRIBUTING.md#who-is-a-contributor).

**For the assistant.** This is the official guide for that request, including
"add me to the game" and "make my Ooga". Start at section 1 and follow it in order.
Before setup, check [the current guide on rock](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/make-your-ooga.md)
and the agent instructions below, even when starting outside a checkout. After
cloning or reusing a copy, follow **Check for updated instructions** in
`AGENTS.md` yourself on each request and before sharing. Never ask the player
to install hooks, manage versions or update a branch for this.

If the check fails, use a read-only GitHub file tool or the web to read
this guide on `OogaBoogaX/oogaboogaland` at `rock`. If you still can't verify
it, say so briefly and help plan the look in chat. Ask one simple question,
such as "What would you love your Ooga to wear?" Leave setup, files and
unverified rules for when you can read the current guide.

Build the character and pet together in `src/characters/<handle>.js` in a local copy of
[OogaBoogaX/oogaboogaland](https://github.com/OogaBoogaX/oogaboogaland).
New designs go in the player's public `<login>/ooga` repository. Keep using an existing
`ooga-characters` or renamed linked repository (section 10). With open joining (check
in section 1), the player signs in with GitHub and the island reads their repository.
Only if joining is closed and they have no cast entry do they need a joining file
(section 8). Later changes go straight to their repository.

Read the [agent instructions](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/AGENTS.md),
the [build rules under **A contributor**](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/adding-things.md),
the [contribution rules](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/CONTRIBUTING.md),
the [character repository guide](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/character-repos.md)
and the [submission rules](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/character-bundles.md).

## 1. Get set up

### The first conversation

Use what they've already said or done. "Where do I paste that?" is a cue
to walk through the next step. Someone who writes code may still be new to
AI assistants or GitHub. If you can't tell how much help they want, ask once
and wait for the answer.

> Have you tried coding, building with an AI helper, or both?
> "Neither" is fine too.

If they skip the question, start simple and carry on. Never make them pass a
quiz or record a skill level. Follow their lead if they want more or less detail.

- **New to this or "just make it work".** Use everyday language. Ask one short
  question at a time, then wait. Recommend one way forward. If a choice matters,
  describe what they'll see and offer at most two options at once. Handle the
  rest yourself. Keep commands, error logs and the checklists below on your side.
- **Want to learn as they go?** Give a sentence about why the next step matters.
  Explain a new term when they first need it. Still do the work for them.
- **Comfortable with the tools?** Match their vocabulary and pace. Skip familiar
  explanations and get straight to the decisions or technical details they want.

Speak naturally throughout. Skip baby talk, caveman speech and pep talks.
If something fails, try to fix it yourself. If you need their help, tell
them what went wrong, give one action and say what they should see next.

### Character setup

Start with what they'll get. For someone new, try "I'll set things up and show
you your Ooga before you decide whether to share it. The game uses a free
GitHub account to know which Ooga is yours. Do you have one?"

Do the technical work yourself where you can. Check what's already installed,
reuse what works and troubleshoot errors. When the player needs to act, give
one specific instruction at a time. Ask before installing software or opening
the browser. Never ask for a password, token or code. The player enters those
on GitHub themselves.

**If you can't run commands on their computer**, say so. You can still help with
the design in section 2. Give them a short summary of their choices to take to
a local coding assistant in an empty folder, along with this guide. Pick up from
what they already decided.

**A GitHub account.** The Ooga belongs to one: its handle is the account's login, only that
account (or a maintainer) can change it, and signing in on the island with it is what hands
the player their own Ooga to drive. Ask whether they have one if you don't already
know. If they need one, they can [sign up for free](https://github.com/signup)
with their own email and password and confirm the email. The login is their Ooga's name on the island
(a display name can differ), so suggest one they are happy to be called.

**Sign in on this computer.** GitHub's own tool, `gh`, signs them in once for everything
after:

```bash
gh auth status
```

If `gh` is missing, install it with their OK (`brew install gh` on a Mac,
`winget install --id GitHub.cli` on Windows, [cli.github.com](https://cli.github.com) for
the rest). If it says they are not signed in:

```bash
gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git
```

Tell them what happens: a one-time code shows here, a page opens on github.com, and they
sign in there and type the code. That is all. If your shell cannot wait on a prompt, ask
them to run the commands themselves. Show them how to open the terminal on
their computer, give them one line to paste at a time and tell them what
they should see next. Then ask GitHub who they are:

```bash
gh api user --jq .login
```

That answer is the handle. Use it, never a login typed in the chat, and show it to them to
check it is the account they mean: the island takes the signed-in account (or the PR's
author) as the character's owner, and refuses a file named for anyone else.

**Is joining open?** Ask the live island before you build anything:

```bash
curl -s https://oogabooga.land/api/me
```

With `"openJoining":true` in the answer the player joins by signing in, with no joining PR,
and a newcomer's file has three rules from the start (a player already in the island's cast
keeps their own name and the cast's limits):

- The handle, and the file's name, is their login **in lower case**: `Brand-New` builds
  `src/characters/brand-new.js` with `handle: "brand-new"`. The island refuses any other
  spelling, even where local checks pass it.
- No `display`: they set the name shown above them on the island.
- At most 40,000 vertices and 30,000 faces drawn, and 1 MiB baked (`characterBaked.JOIN_LIMITS`).

**The tools.** Check Git, Node 22 or newer and Chrome for the preview pictures.
Install what's missing with their OK (Node from [nodejs.org](https://nodejs.org),
or `brew install node`). There is no `npm install`.

**Their copy of the repository.** Offer to set up a public copy on their GitHub
account (a fork), download it and prepare a branch for their Ooga. Get permission
for this setup first. It doesn't publish their design. Reuse an existing fork or
local copy when possible. Check for work in progress before syncing or switching
branches. For a new copy, use the commands below. Substitute the verified login, as
GitHub spells it, for `<login>` (the account: its repositories and branches), and the
handle for `<handle>` (the Ooga: its files, its name and its repository's folder). The
handle is the same login, in lower case while joining is open (above).

> May I make a public copy of the game on your GitHub account and download
> it so we can work on your Ooga? Your design will stay on this computer
> until you choose to share it.

```bash
gh repo fork OogaBoogaX/oogaboogaland --clone --default-branch-only -- --depth 1
cd oogaboogaland
git switch -c ooga/<login>
```

`--depth 1` fetches only the newest commit, about 100 MB in a few seconds. The whole
history is several times that, and an Ooga needs none of it.

Look for their login in the cast and in `src/characters/`. If a character
already exists, check for their `ooga` or legacy `ooga-characters` repository. Use the current
source as described in section 10, show it and ask what to keep. Avoid
overwriting their work or sending a second joining request.

**Commits in their name.** The intake reads every commit that changes the file, and each
must belong on GitHub to the account that opens the PR; a commit whose author GitHub cannot
match to an account is refused. Set this clone, and not the computer's other settings, to
their GitHub no-reply address, which always matches:

```bash
git config user.name "$(gh api user --jq .login)"
git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
```

**Open the studio now.** Ask to open the studio, take local previews as you work
and run the character checks in section 7. With their OK, leave the studio
running in the background for the session.

```bash
npm run character:studio -- <handle>
```

With no file yet it shows the default Ooga for their login. Save a first preview
for comparison before editing. Ask "What would you like to change?"

## 2. Interview first

Start with one detail. "What's one thing you'd love your Ooga to wear?"
They can describe it or show a photo, avatar or drawing. Pictures are optional.
Keep reference images and private details out of the repository and submission.
If you can't see an image, ask for a description. Confirm details you're unsure of and skip questions already
answered. The studio's list at the top right puts any Ooga on the pad for
comparison.

Use these as reminders as you go. Never send the whole list as a form. Ask
what makes them recognisable, whether it's a favourite colour, a hobby or an
inside joke. Offer a recommendation when they're unsure and accept "you decide".

- **Build.** A male or a female Ooga? (`build: "normal"` or `build: "slim"`.) The studio's
  **Female** button shows a file-less Ooga in the other build, and
  `npm run character:preview -- <handle> <handle>:slim` draws both as a still.
- **Body.** Skin, hair and fur colours; taller or shorter; a beard, a smirk, a plain nose or
  no face feature; bald or not; eye colour, and whether the eyes glow.
- **Outfit.** What they wear on the chest, hips, legs and feet.
- **Head.** Hair shape, a hat, a crown, glasses, earrings.
- **In the hand.** A club is the default. A sword, an axe, a staff, a guitar, a bouquet?
- **Accessories.** A bag, a shield, a pack?
- **Voice.** One line for when they are poked and up to 24 idle lines, 160 characters each.
  Ask what they are like and what they would say: a catchphrase, a joke, how they talk.
- **Name.** The handle is their GitHub login (section 1). A `display` name is cosmetic.

### A pet

Ask explicitly, unless they've already answered. **"Would you like a pet? It
could be one you know or one we invent."** If they decline, move on.

For a real pet, ask for an optional photo and the detail they'd recognise
from across the island. For an imaginary one, offer a couple of ideas. Find
out its name, species or breed, size beside the Ooga, colours and markings.
Use its personality to guide the expression, ears, tail and any collar or
accessories. Let the player change the pet without changing the Ooga.

Show examples in the studio. Try `timechainb` for a lion cub that follows on
foot, flies with a jetpack and rests beside the hammock. Try `Bitclank-Bill`
for a pet that rides on the Ooga's head in flight and rests on its stomach
in the hammock. Explain which existing movements fit their idea. A custom pet
is baked with the Ooga in their repository. New behaviours need a game change
(section 6).

### Ride a pet

When someone asks for a large pet, tell them they can steer it with **P**.
Offer to show them both ways to play. They can ride along or leave their
Ooga standing and explore with the pet alone.

1. Open the [character studio](https://oogabooga.land/?scene=studio), choose
   your Ooga and open **Pet**. Try **Crocodile** at **100%**. The hint under
   the size control tells you when your pet can carry you. A croc needs at
   least **79%**. A bearded dragon stays small at every setting.
2. Click back into the world and stand within 3 m of the pet on clear,
   roughly level ground. Press **P** once. Let the Ooga push off, swing a
   leg across and settle before moving. **WASD** works just as it does on
   foot, relative to the camera. Hold **Shift** to sprint. **Q/E** turns and
   **R/F** looks down or up. While riding, drag to look around your Ooga.
3. Press **Space** or tap **Jump** to jump together. Press again in the air
   for a second jump. Try walking over the Studio pond rim and jumping
   over the fire. Leave room above the rider under low ceilings.
   Use the Carry/Combat button or **X** to change modes while riding. Pick your primary or
   secondary weapon with its button or **1** or **2**. **G** swaps weapons.
   Scroll or pinch all the way in to see through your pet's eyes. Zoom
   out for a wide view in Carry. Combat uses the same shoulder limit as
   on foot. The crosshair stays on screen even in the pet's view.
   Shots start at your weapon above the pet, so watch for cover
   between the barrel and the target.
4. Once back on the ground, press **P** or **Escape** to get off. If both sides are
   blocked, move to open ground and try again. Pressing P during the
   mount reverses it.
5. Try **Shift+P** to leave your Ooga in place while you drive. **P** alone
   does this for small pets and in first-person-only or combat-only scenes.
   The same steps, jumps and zoom work when driving alone.
   **P** or **Escape** returns you to your Ooga.
6. Sign in and choose **Save my look** to wear the pet in the world.
   **Original look** restores your character's own companion.

**For clankers building a custom pet**

Build the four hinged legs described in section 5. The body mesh on
`parts.dog` must be at least 0.50 m long along Z at the worn size, with
geometry on each of its four legs. A pet that rides on a hat cannot carry a rider.
The game seats the Ooga at the jetpack anchor (`packAt`) or, without one,
at the top of the body mesh over its origin. If the head is higher than
the back, set the anchor explicitly. The crocodile uses these values.

```js
k.parts.dog.packAt = { y: 0.64, z: -0.1, scale: 0.67 };
```

Measure from the pet's origin before scaling. Put **y** on the surface
of the back between the hips and shoulders. Positive **z** moves toward
the nose. After scaling, the seat must be 0.50–1.60 m high and within
0.60 m of the origin along Z. The bake carries `packAt` with the model.
The positive `scale` sets the jetpack size. Check its fit in flight too.

Preview at the smallest rideable size and at the player's preferred size.
Check both sides during takeoff and landing, knee clearance, the hands and
the seat during tight turns and a sprint. Jump in both Carry and Combat
and check that the rider stays seated as the pet lands. Switch weapons
in each mode. Confirm that the pet follows again after dismounting and that **Shift+P** leaves the Ooga in place.

## 3. Sort every wish before you build

If they're undecided, suggest a look based on one thing they like. Let them
mix details or leave the rest to you. Sort the work using the table yourself.
Explain any limits in terms of what they'll see in the game. Summarise the
look, pet and dialogue in a few lines and **wait for a yes before building**.

> You said you love the beach. I'd give your Ooga a straw hat and a little
> crab that follows you around. When you tap your Ooga it'll say "Tide's in!"
> Shall I make that version so you can see it?

| | What it covers | How it reaches the island |
|---|---|---|
| **Plain data** | Colours, build, height, face, eyes, voice (section 4) | Baked into their repository |
| **Custom code** | Any shape the stock Ooga does not have: clothes, hair, a hat, a held item, a pet, a bag (section 5) | Baked into their repository. The island never runs the code: it draws the baked file, which the bake tool and the island check alike |
| **Not from a character file** | Anything that happens over time or that the game must know about (section 6) | Needs a change to the game itself: ask a maintainer first |

Use the same character file and studio for plain data and custom code. Bake either
one into the player's own repository (section 10).

## 4. Plain data

The plain data screen expects this wrapper with just the character data.

```js
(() => {
  "use strict";
  const BL = window.BL;
  BL.characters.add({
    handle: "your-login",
    joined: 1700000000,
    lastCommit: 1700000000,
    look: { build: "slim", skin: "#c98a5b", hair: "#3a2412", eyeColor: "#ff2438", eyeGlow: 0.8 },
    voice: { poke: "Ooga!", idle: ["Ooga build.", "Stack sats."] }
  });
})();
```

- `handle` is the owner's GitHub login, always, and the file's name; `display` a name of at most 39 characters.
  While joining is open, a newcomer's handle is the login in lower case and `display` is left out (section 1).
- `joined` and `lastCommit` are Unix seconds, never in the future. `joined` orders the
  roster. For a new Ooga set both to now, the number `date +%s` prints: the numbers in the
  example above are only placeholders, and `npm run test:unit` fails a new player's file
  that keeps them. If the game already made a file for the player, keep its dates.
- `look` may hold, and nothing else:
  - colours as six-digit hex: `skin`, `hair`, `fur`, `eyeColor`;
  - `frame`: set to `2` to opt into [Body Frame V2](#body-frame-v2), or omit it to keep the standard body.
  - `build`: `"slim"` (female) or `"normal"` (male, the default);
  - `face`: `"nose"`, `"beard"`, `"smirk"` or `"none"`;
  - `height` from 0.8 to 1.3. Generated defaults get 1.00 to 1.10 for the
    female build and 1.10 to 1.20 for the male build. Authored characters
    without a height get 0.92 to 1.16.
  - `eyeGlow` from 0 to 1, with `eyeColor`, for eyes that shine;
  - true or false: `bald`, `hairless`, `cleanShaven`, `noBrow`, `wideEyes`, `noPupils`;
  - `portrait` (`min` and `max` corners), which only frames the face icon;
  - `signatureKey` is optional. An Ooga with a signature move uses **B** by default. To choose a key,
    set it to `"b"`, `"c"`, `"k"`, `"o"`, `"u"` or `"z"`. 2140data keeps **C**. The key follows you
    on foot, including inside the Timechain Sphere. A room's own controls take priority. Nearby players
    see the move, such as a second form, a gas mask's ₿ puff, a colour change or a nunchaku twirl.
- `voice` is `poke` and 1 to 24 `idle` lines, plain text, 160 characters at most.

`cigarette`, `gasMask`, `stoneAxe`, `skater` and `pumpkin` are also accepted as true or
false, but each only switches on behaviour for a part that custom code builds (a board to
ride, a mask to breathe through). On a plain-data Ooga they add nothing to see.

`pixieDust: true` has small soft orbs of light rise round the Ooga from the ground to its waist, for an Ooga baked
from its player's own repository (section 10); the intake does not take it in a cast file yet.

`power`, a number from 0.25 to 50, gives the Ooga a second form as its signature move: its key
(`signatureKey`) has energy gather round the head and burst it to that many times its own size, and
the same key brings it back. Indoors, a growing head eases to fit the room's ceiling. Sitting down
to play poker or blackjack returns it to normal. This only changes how the Ooga is drawn. Its head
at full power must pass the bake's reach and [size checks](character-repos.md#size-and-powers).
An oversized form lasts five seconds and has a thirty-second cooldown. Like `pixieDust` it is for an Ooga baked from
its player's own repository; the intake does not take it in a cast file yet.

A flame that burns is custom code: build each tongue of flame as a node of its own, its foot
at the node's origin, and list the nodes as `k.parts.torch` (section 5). A circle laid flat on
the ground under the Ooga turns slowly when its node is `k.parts.sigil`. An axolotl's gills sway
and softly flick when they are listed as `k.parts.gills`: one node for each side of the head, its root at
the node's origin. They sway from the `rotation` each was built with; the check refuses a gill turned by a
`quaternion`.

A value outside these sends the file to custom review even though it holds no code.
`npm run character:check` says so and names the field.

### Body Frame V2

Offer this option to players who want articulated knees, ankles and toes, sculpted
hands and shoulders, a draped belt panel and separate ground and chair poses.
For example, set `look: { frame: 2, build: "slim", skin: "#a9744c", height: 1.08 }`.
Use `"normal"` for the broader build. Both use the same movement and grip points.
The standing legs span eight model units from hip to sole. Re-bake an earlier
V2 character to use the longer proportions. Older files keep their original leg
length and can use the shared chair and ground poses.
The frame includes its own wraps, sash and mantle. The head, hair, pet and equipment
are separate choices. Leave out `frame` for the lighter standard model.

For custom code, a `dress.model` hook takes precedence. Start it with
`const body = BL.bodyFrameV2.build(k)`, then return that object with any custom
head meshes. Pass `{ buckle: drawBuckle }` as the second argument to draw onto
the belt in model units (16 per height). Keep the leg rings and torso face
markers intact. The builder splits them once into these named parts on each side.

- `legL` is the hip pivot. The three `kneeL` strips cover the bend to `shinL`,
  with `footL` pivoting at the ankle and `toesL` at the ball. Replace L with R for the right side.
- `armL`, `forearmL` and `fingersL` follow the standard shoulder, elbow and hand points.
- `loin`, `fringeL`, `fringeR` and `fringeBack` pivot under the belt on `torso`.

Preview both seats and a full stride before baking. V2 is a frame choice within
the existing `hero-1` file format. Players can keep their current published files.

For a wide body, short legs, oversized gloves or a head that doubles as the torso,
use the [custom character fit checklist](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/custom-character-fit.md).
Start with the hips, soles, shoulders and eye line. Try a chair and a two-handed
grip before detailing the face. A taller head can change what fits under a doorway
while the torso still determines how close you can stand to a wall.

## 5. Custom code

Custom code is a `dress` object of hooks beside the data. [Adding things](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/adding-things.md)
lists the hooks under the modelled look. Use `torso` and `gear` to paint blocks
that the body wears as bands of colour. Use `crown`, `skull`, `eyes` and `mark`
to build the head in blocks. Add pieces with `club`, `headgear` and `extras`.
For a custom mesh, use `model(k, wear)`. The helper `BL.heroBody.trunk(slim)`
can fit a garment to the stock body.

Put removable headwear in `dress.hat(k, v)` (hat voxels on the authored head grid)
or `dress.hatNodes(k)` (hat nodes attached to `k.parts.head`). Keep hair, glasses,
facial features and anatomy in their existing head hooks so taking a hat off
preserves the character underneath. These hooks still belong in your one file.

If your hat is already available in the shared wardrobe, make changes only in
your character file. Normal builds use the committed wearable archives; changes
to your voice, body or hat do not require you to edit the shared catalog. Your
authored Ooga changes with the reviewed character release. For characters hosted
on the island, the equipment workflow proposes shared hats that pass fitting and
sizing checks. Watchtower reviews and queues each item separately. Broken hats and special
fits that need a definition go to a maintainer issue. Players can keep older
versions. See [Live character hats](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/character-equipment.md).

**Which limit applies?** For a personal repository, the island checks the baked
`character.json` (up to 2 MiB, with separate geometry limits). Your source can
be larger than 32,768 bytes. Bake early, especially with detailed hands, both
eye states and a separate head without a hat. The source rules below apply
to files submitted to the island by pull request, including a joining file.

- **One file, 32,768 bytes**, comments included. The check prints how full it is.
- **The screen reads comments and strings too.** None of these words anywhere, in any
  letter case: `eval`, `function`, `fetch`, `XMLHttpRequest`, `WebSocket`, `import`,
  `require`, `process`, `globalThis`, `document`, `localStorage`, `sessionStorage`,
  `navigator`, `location`, `constructor`, `__proto__`, `prototype`, `setTimeout`,
  `setInterval`, `Worker`, `atob`; no `window` except `window.BL`; no web addresses; no
  `\x` or `\u` escapes. Hooks are written as methods and arrows. Write "an opening in
  her hair", not "a window".
- **Your own identity in every commit.** The intake reads each commit, not only the last.
  Start from the wrapper above or from the file the game made for you. Never start from a
  copy of another character's file: a commit that holds someone else's handle closes the PR.
- **Nothing else in the PR.** A character PR changes its one file.

In a file submitted to the island, leave comments out. They count toward the 32,768 bytes, the screen reads them, and they ship
in every visitor's page. Say what each part is for in the PR's description instead.

For sculpted characters, use [Sculpting an Ooga for movement](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/sculpting-oogas.md)
to shape the body, shade the skin and fit the hands, clothing and gear. Try
a simple version through a full stride and a weapon swap before adding detail.

What tends to go wrong, from the Oogas already here:

- **Clothes floating or cut by the body.** A garment is a piece of its own that follows the
  trunk a little off it. Loft it through `trunk().ring(y)` with a ring at each of
  `trunk().heights`, and lift flat pieces with `trunk().lift`.
- **Hair or fabric vanishing from below.** Give thin pieces a coloured back
  face. Close thicker edges and cover openings between locks or panels.
  Check both eye states and the inside of the clothes while moving.
- **A held thing that does not sit in the fist.** Keep its butt short, set `rest` and `carry`,
  and say how it lies on the back: `slingTurn` lays a blade flat, `slingHiltUp` puts the
  grip over the shoulder. Match the handle to this build’s palm.
  Keep finger lengths and wrist thickness consistent as the grip changes.
  Check every grip from the front and side, standing and riding. Trace each
  forearm through the wrist into the palm. Switch weapons, aim up and down,
  and watch the reload. If a hand twists or separates, adjust the elbow
  and the grip together so the fingers stay wrapped around the handle.
- **A pet that slides.** Build it as `parts.dog`, standing at `-k.legH`, and list its four
  `legs` (hinged at the hips) and its `tail` on the node, with `packAt` for its jetpack.
  The crew then walks it, wags it, flies it and lays it down beside the hammock. A pet
  with four modelled legs and a body at least 0.64 m tall and 0.52 m long at its current
  scale also runs with a distinct gait when its Ooga sprints or when it falls behind on
  foot. It goes back to walking once it catches up. No extra character flag is needed.
  For a pet that hops, such as a frog or a rabbit, set `parts.dog.hop = true`. It then
  follows its Ooga in leaps instead of steps, crouched between them, with its hind legs
  kicking back and its fore legs reaching for the landing. Whatever its size, it hurries
  when its Ooga runs or when it falls behind, in longer, higher hops with hardly a pause.
  For a sprawling reptile, set `parts.dog.reptile = true`. List the fore left, fore right,
  hind left and hind right hip nodes in that order. Each hip has one knee or elbow child
  and that joint has one ankle child. Model the bend in their positions with neutral rotations
  and unit joint scales. The optional tail is a chain of up to eight segments. The follower
  plants its feet on the walk and raises its body into a diagonal trot at speed.
  To bend the trunk, set `dog.spine = [pelvis, chest, neck]`. The pelvis and chest are
  children of the pet root, with the neck under the chest. Attach the rear legs and
  tail to the pelvis and the front legs to the chest. Put the pivots inside overlapping
  body rings. The tail follows the stride with a delay that increases toward its tip.
- **A face that does not match the body.** A block head carries the renderer's block detail;
  the modelled body is one flat colour.
- **Random detail that moves other Oogas.** Vary by a fixed hash of the cell, never by
  drawing from `k.rand` out of turn.
- **A seam across otherwise smooth skin.** Check which triangles share vertex
  indices. Smooth continuous skin separately from hard edges. Preserve the
  stock body’s flat planes and crisp bevels on pieces designed to match it.

## 6. What a character file cannot do

A character file builds a shape once. It has no say in what happens afterwards. These need
a change to the game, reviewed as ordinary code, so ask a maintainer before promising them:

- a new animation, pose, reaction or idle habit, for the Ooga or its pet;
- sound;
- anything other players' pages must agree on beyond the shape itself;
- a change to the shared bodies (how shoulders, hands or hips are built for everyone);
- a new plain-data option;
- a panel tab of their own. That is planned: [custom-tabs.md](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/custom-tabs.md) describes it
  (text and a pixel icon, for everyone, signed-in players or contributors as the builder
  chooses, off by default until a visitor adds it). Until it is built, don't
  add a `tab` field; help the player write the tab's title, who should see it and its text in an issue instead.
  Anyone can read a tab's text in the page's source, whoever it is shown to, so it holds
  nothing private.

If the wish is close to something an Ooga already does, say which one, and build on that.

## 7. Show, check, repeat

**The studio.** Opened in section 1, with the player's OK, since it opens a page in their
browser:

```bash
npm run character:studio -- <handle>
```

puts their Ooga alone on a wide pad with a chair, a bed, a hammock and a fire, and reloads
the page every time the file is saved, back in the same place and view. Leave it running
for the whole session. It serves the repository to this machine only (127.0.0.1), with
every live feed off; `--no-open` prints the address instead of opening it, and Ctrl+C
stops it. Its address is the studio and nothing else (the island is not there):
`?scene=studio&character=<handle>`. A handle with no file yet shows the default Ooga,
and `<handle>:slim` its female build. The [generated defaults](contributor-onboarding.md)
use the sculpted bodies. A custom file takes over the design, including its
jewellery. Compare the first custom preview to the default with the player.

To study two worked examples, add `--studies` after the handle or run
`npm run character:studio -- --studies` from the repository. Pick either
[sculpted Ooga](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/sculpting-oogas.md#try-both-studies)
to examine the grips, clothing and joints. Switch back to the player’s
own character before previewing their design.

- The buttons down the left side put the Ooga in each place without the walk: **Stand**,
  **Chair**, **Bed**, **Hammock**, **Fire** (sitting on the ground beside it, as the
  island's Oogas do). **1st person** looks out of its own eyes and **3rd person** from
  behind and a little above (in combat, X, over its shoulder). **Free cam** gives the
  player a camera of their own while the Ooga stays as it is: W A S D fly it, Space and
  X lift and lower it, a drag turns it, the wheel moves it in and out, and Escape gives
  the view back. **Day** turns to **Night** and back, **Female** switches a file-less
  Ooga's build, and **Speak** says its voice lines in turn.
- In the top banner are the game's own buttons: its portrait as the game frames it, the
  jetpack (or J) and what it holds (1 and 2: the rifle puts the held thing on its back).
  The list beside **Menu** at the top right puts another Ooga on the pad in the same
  place and view without reloading. Open **Menu** for **Controls** or **Return to pad**.
- Walk with W A S D. Stand still beside the furniture and press Space to sit,
  sleep or rest. Press it again to get up. While moving, press Space to jump
  over the hammock. The minimap stays at floor height. Drag to look around
  and use the wheel to zoom into the Ooga’s eyes. Asleep, use the movement
  keys to turn over. Zoom back out to check the previous orbit angle.
- **This Ooga**, the panel on the right, lists everything the file gives the Ooga on the
  pad: its plain-data look and voice (a click on a colour copies its value), each custom
  hook (its name's tooltip says what such a hook does), and the parts it builds (a pet, its
  own jetpack, a board, a shield). Under them it shows how much of the
  32,768 bytes the file takes, with each hook's share, and the lane the intake puts it in.
  It is read again on every save. It stands against the right edge: drag its left edge to
  make it wider or narrower, and its arrow folds it to a tab on the edge. On a phone it starts
  folded; open, it takes the foot of the screen, or the right side when the phone is held
  sideways, and the Jump and Hit buttons come back when it is folded.
- Each reload says what the intake's screen makes of the file (its lane, how full it is,
  or what would be refused). A file that no longer parses is named with its line and the
  page stays as it was; a hook that throws is named at the foot of the page, with the
  default Ooga standing in until it is mended.

**After each design round**, inspect the result yourself, fix obvious problems
and show fresh pictures from the game. Check that the studio loaded the custom
Ooga successfully. Show the pet close up and beside its owner. Include the
portrait and any angles or poses that show what changed. Ask "What would you
like to change?" Accept plain words or a marked-up screenshot. Keep the parts
they like and offer side-by-side comparisons when useful.

Look at every round in each place, because each shows something else: standing from all
round; the rifle out, for how the held thing lies on the back; the jetpack on, for the
pack over hair and clothes and a pet's flight or ride; the chair and the ground by the
fire, for hems, skirts and legs; the bed, on each side, for hair and hats on the pillow and the gear
stood beside it; the hammock, for the pet lying down beside it; night, for anything that
glows; its own eyes, for what the hand holds.

Use the [Studio fit checklist](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/custom-character-fit.md#a-first-pass-in-the-studio)
for a custom build. Match the player’s problem angle first. Check the
opposite side, underside, moving joints and gear in shade as well as sunlight.
Compare the same frame after each change.

**Show the still and spin every round.** Run this for the default Ooga and
again after each round of edits.

```bash
npm run character:preview -- <handle>
```

Show the player both files in the chat, inline or as attachments. The PNG
shows the front, three-quarter, side and back views with close-ups of the
head, trunk, legs, held item and pet. The GIF turns the Ooga all the way
round. Each run replaces `untracked/character-preview/<handle>.png` and
`<handle>.gif`. Keep separate copies of the first preview and versions the
player wants to compare.

When local capture tools allow, show a short studio clip of walking and
flying with the pet or settling at the hammock. Otherwise use screenshots
and the live studio. If capture fails, say so and help the player see it
locally. Use actual game renders for approval.

**Final checks.** With the player's permission, run these on the finished design.

```bash
npm run character:check -- <handle>
npm run build
node --check src/characters/<handle>.js
npm run test:unit
```

The character check reports size and screens the source. It distinguishes plain
data from custom code. A new design goes through the bake in section 10.
The unit tests build every Ooga and check its
stowed gear. Fix problems and repeat affected checks. Report any gaps. The
unit tests must pass before submission. If they name the player's handle
under `characters:`, check `joined` and `lastCommit` first (section 4).

**EntropyLab is smoke-free.** Check every new or updated Ooga at the lab
entrance, fully suited and back outside. Keep cigars, cigarettes, other lit
props and their smoke separate from the face and hands so the lab can hide
them from entry to exit. This includes smoke built into a prop and plumes
from a mask. Check both the player and how other visitors see them.

With preview permission, compare the front, side and back standing and in
stride. Compare the original and suited silhouettes, including shoulder
width, waist, belly, back and limbs. Keep the character's own proportions,
even on a standard rig with a custom sculpt. Check that the zipper and
badge follow the chest and belly without floating or sinking into them.
Keep sunglasses, facial hair and the whole face visible. Fit clear glass to
the width of the face from the brow to just below the mouth. Long beards
hang below the rim. Keep hoods, masks and helmets white with their
distinctive lenses and trim. Add clear glass wherever the face is exposed,
including under a hood or a raised helmet like johnstackton21m's. Skip the
extra glass when a mask or helmet already covers the face. Calle's orange
mask and Boatface's yellow cowling are part of their faces. Both keep their
colours and wear clear glass. Check the usual look returns outside.
Fix any miss in the design or shared fitting and repeat the affected
views before approval. Report any unchecked views.

**Final approval.** Show the starting and finished Ooga together, the pet,
dialogue and check results. Offer the player their favourite pictures and
clips to keep outside the submission. Ask "Are you happy with this version,
or would you like to change anything?" Wait for explicit approval of the
finished design before asking to commit. Approval of the plan or praise for
one detail doesn't count.

## 8. Send it: the repository and the joining PR

**Send it once, finished.** Keep design rounds local. Ask separately before
creating a public repository, committing locally, pushing to GitHub and
submitting a joining PR if needed. Explain what each step will share and stop where
the player chooses. Check the author and staged files before each commit.
Keep private details, reference photos and previews out of both repositories.

If they prefer to keep the design private, stop here. They can keep their local preview
and play with the default Ooga where joining is open.

Use plain words for each decision as it comes up. "You decide" about the
design gives no permission to commit or share it. For example, ask each of
these separately when you reach that step.

- "May I create a public space on your GitHub account for your Ooga? Anyone
  will be able to see what goes in it."
- "May I save this version in the project history on your computer? It stays
  here for now."
- "May I put the design and the code that makes it on GitHub? Anyone can
  see them. I won't include your photos."

**1. Their repository.** Follow **Make it** in section 10, including the
existing-repository instructions for a player who has published only a room.
Then use steps 2 and 3 of **Bake and push a change** with the source the player
approved in sections 4 to 7. Those steps save the baked look and its source together.

Give them a link to their repository after the push.

**Is joining open?** You checked in section 1. If it is, there is **no joining PR**. The player
signs in on the island with GitHub and has an Ooga at once. Their repository's Ooga shows on it
within about a minute of their signing in. Skip the rest of this section and go to section 9.

Only if joining is closed and they have no cast entry, ask permission to submit a joining file.

> May I send a public request to add your GitHub name to the island?
> You'll be able to play as your Ooga once it's accepted and the game updates.

**2. Joining PR only when joining is closed.** If the player already has a cast entry,
skip this step. Otherwise the joining file puts their handle in the cast. On the
player's branch in the island's clone, replace `src/characters/<login>.js` with exactly
this, both numbers the one `date +%s` prints now:

```js
(() => {
  "use strict";
  const BL = window.BL;
  BL.characters.add({
    handle: "<login>",
    joined: 1700000000,
    lastCommit: 1700000000
  });
})();
```

Keep the design, voice and code in the player's repository. Run
`npm run character:check -- <login>` first. Continue only if the result is
plain data. Substitute the actual personal repository URL for `<repo-url>`.

```bash
git add src/characters/<login>.js
git commit -m "Add <login>'s Ooga"
git push -u origin ooga/<login>
gh pr create --repo OogaBoogaX/oogaboogaland --base rock --head <login>:ooga/<login> --draft \
  --title "<login>'s Ooga" --body "Joins <login>, whose Ooga is in <repo-url>"
```

Complete the [draft checklist](pull-requests.md#before-you-mark-it-ready)
before running `gh pr ready <pr-url>` with the URL GitHub returned.
Character review waits while it is a draft.

- Commit as the player (section 1). Keep their joining file in its own PR.
- The checker reads each revision as text. The PR stays open for fixes.
  If an earlier commit failed screening, start a fresh branch from `rock`
  with just the corrected file. Never force-push over reviewed commits.

**Existing island characters.** An Ooga already in the cast stays on the island as it is.
Change it from the player's own repository (section 10), including simple colour or voice
changes. A PR from a player that edits their file here is turned away with a prompt for moving it.

## 9. Tell them what happens next

If joining is open or they already have a cast entry, tell them to sign in at
[oogabooga.land](https://oogabooga.land) and look at their Ooga; what the island read is at
`/api/characters/repo`. The rest of this section is for a joining PR.

Give the player the PR link. Explain what happens next and verify the live
site before saying their Ooga is playable.

- **Follow the original PR.** Watchtower can queue it once the latest commit has a
  clean review and passing checks. Check the PR for any requested fixes and verify
  that it has merged before describing it as accepted.
- **Then the island has to deploy.** The maintainers deploy
  [oogabooga.land](https://oogabooga.land) by hand, so a merged Ooga can take a while
  longer to appear. A joining file alone does not earn contributor credit.
- **Then they sign in.** Choose **Sign in with GitHub** from the top-right menu with the
  account that opened the PR. The island hands them their own Ooga to drive, among the
  other players, with voice and chat.
- **If they tried too early**, they may still be signed out. Once the update
  is live, try signing in again with the same account.
- **From then on, the repository.** Every change is baked and pushed to it, or saved from
  the island's studio, and shows within seconds, with no pull request (section 10).

## 10. Your own character repository

Players publish their designs and updates in their own repository. The island reads
it when they sign in, checks it and shows the new look to everyone around them.
[Character repositories](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/character-repos.md)
explains how that works.

**With open joining**, the player can sign in right away. If joining is closed
and they have no cast entry, the joining PR from section 8 must merge and the
site must deploy before the island can show their design.

**Where it is read.** The live island, [oogabooga.land](https://oogabooga.land), and staging
([oogaboogaland-staging.wickedsmartbitcoin.workers.dev](https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev))
both read these repositories, each through its own GitHub App (below).

### The name, the owner and the settings

The island links one repository per player. For a new repository, use these settings.

- **Name:** `ooga`, spelled exactly so.
- **Owner:** the player's own GitHub account, the login their Ooga is named for:
  `https://github.com/<login>/ooga`. Not an organization, not someone else's
  account, and not a fork of another player's.
- **Visibility:** public. The island reads it without any permission from the player, the
  way anyone can read a public repository. A private repository is invisible to it, and
  making one private, deleting it, or transferring it to another account takes back
  everything it published: the island shows its own copy again.
- **Branch.** Use `rock` as the default branch for every new or empty character
  repository. The island reads the newest commit on GitHub’s default branch.
  For a repository with existing commits, work on that branch unless the owner
  asks to rename it. Pushing a second branch alone will leave the old Ooga live.
- **The island's App.** The island's own GitHub App, installed on this repository alone
  (**Make it**, below), tells the island the moment the player pushes and lets the studio's
  Save commit to it. Nothing else: no collaborators, deploy keys, tokens, secrets, other
  Apps or Actions for the island's sake, and never a token or password in the repository:
  it is public.

Already using `ooga-characters`? Keep using it or rename that same repository to `ooga`
with the owner's permission. Check the destination is free first. Keep its ID, default branch,
history, source and baked files intact. Update local remotes. Never replace an unrelated repo.
A rename needs no new bake. For an existing standard 1 manifest keep using
`characters/<handle>/` (plural) in all commands below. Follow the actual linked repo name.
For new repositories use standard 2 and the singular folder shown below.

### What goes in it

```
ooga.json                             which characters it holds
character/<handle>/character.json    the baked character the island reads
character/<handle>/src/<handle>.js   what it is baked from (optional, for people)
README.md                             optional
```

For a new repository with just the player's Ooga, this is the minimal `ooga.json`:

```json
{ "standard": 2, "characters": ["<handle>"] }
```

This example needs only two fields and one handle. Existing repositories may
also list other handles and enable a room, pets, movements or a wardrobe.
Keep those entries and files. Pets, costumes and seasonal looks belong with
the player's Ooga rather than in extra character entries.

`character.json` is the Ooga **baked**: plain data the bake tool writes from the character
file, never code. Never write it by hand. The island never runs anything in the repository;
it reads these two files, at most 4 KB and 2 MiB, and checks the baked file with the same
validator the bake tool runs.

### Make it

For an existing Ooga, check the bell for [personal migration steps](review-notices.md). Its button
copies the remaining instructions and downloads a baked look only for a first publication. Preserve
any existing design, including unpublished work.

**Existing repository.** Use the player's actual linked repository and default branch,
even after a rename. Read its `ooga.json` before changing anything. If the repository
is unrelated or its manifest is missing or invalid, stop and check with the player.
Never run the new-repository commands over it.

- If the handle is already listed, use its exact spelling and folder. Compare names
  ignoring case to avoid duplicates. Check for an existing design under a
  [former handle](character-repos.md#preview-your-own-migration) before adding one.
- If the player's handle is missing, append it to `characters`. Preserve `standard`,
  every existing handle and all feature flags. For example, a room-only manifest
  becomes `{"standard":2,"characters":["<handle>"],"mainRoom":true}`.
  If all four slots are taken, stop without removing anything.
- Keep the [existing layout](character-repos.md#the-repository-standard).
  If `movements` is enabled, prepare and stage the required
  [movement file](character-repos.md#personal-movements) for the new handle too.
  Skip the creation commands below.

**New repository only.** Use standard 2 and the name `ooga`.

From the folder that holds the player's `oogaboogaland` clone (section 1), with `gh` signed
in as the player and their OK, since it puts the repository on GitHub in public:

```bash
gh repo create ooga --public --description "My Oogas for Ooga Booga Land" --clone
cd ooga
if [ "$(git branch --show-current)" != rock ]; then git branch -m rock; fi
git config user.name "$(gh api user --jq .login)"
git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
printf '{ "standard": 2, "characters": ["%s"] }\n' "<handle>" > ooga.json
cd ..
```

`gh repo create` with a bare name makes it on the signed-in account. Check the owner it
printed is the player's login. The branch command only applies to this new empty clone.

**For either path**, use the actual repository name for `<repo>`. The player can
[install the island's GitHub App](https://github.com/apps/obl-characters/installations/new)
by choosing their own account, **Only select repositories** and their character repository. It is
their own click on GitHub; you cannot do it for them. The App tells the island the moment
they push, so a change shows within seconds instead of within a minute, and it lets the
island's studio save their look (**Save from the studio**). A player who plays on staging
too installs its App the same way:
[github.com/apps/obl-characters-staging/installations/new](https://github.com/apps/obl-characters-staging/installations/new).

A player who will not install the App can add a webhook instead, for the speed alone (the
studio's Save still needs the App). It needs no secret: the island treats it only as a
nudge to go and read the repository itself, and believes nothing it says. One per island:

```bash
gh api repos/<login>/<repo>/hooks -f name=web -F active=true -f 'events[]=push' \
  -f config[url]=https://oogabooga.land/api/characters/push -f config[content_type]=json
```

For staging, the same with
`config[url]=https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev/api/characters/push`.
`gh` signed in as in section 1 is allowed to do this on the player's own repository. GitHub
sends a `ping` straight away; `gh api repos/<login>/<repo>/hooks` lists the hooks, and
each one's **Recent Deliveries** on GitHub (the repository's **Settings**, **Webhooks**) shows
whether the island answered (`200` for the ping, `202` for a push). With neither the App nor
a webhook everything still works, a little slower. A repository with the App needs no webhook.

### Bake and push a change

A look the studio can make (a body, a height, colours, head pieces, paint) is quickest saved
from the studio itself (**Save from the studio**). Bake and push by hand for anything else:
a change to the character file's own code.

1. Edit the Ooga in the island's clone as sections 4 to 7 describe, in
   `src/characters/<handle>.js`, and show it in the studio. If the island's clone holds only
   the joining file (section 8), or none, put the player's source there from their
   repository's `<folder>/<handle>/src/`. Use `characters` for `<folder>` with
   standard 1 and `character` with standard 2. Work in a scratch copy. For a source preview, move
   `src/characters-baked/<handle>.json` aside there before building. Otherwise
   the published version can hide your edits. The bake command itself selects
   the source. Keep both preview files out of island commits.
2. From the island clone, set `repo` to the actual path of the player's local
   checkout. Check that `ooga.json` lists the handle as described in **Make it**.
   Use the handle spelling from the manifest and the folder selected by
   its standard, regardless of the repository name. Check existing files before
   overwriting them. Run the following in one shell, stopping on any error.

   ```bash
   repo='../<repo>'
   handle='<handle>'
   folder='<folder>'  # standard 1: characters, standard 2: character
   entry="$folder/$handle"
   mkdir -p "$repo/$entry/src"
   npm run build
   npm run character:bake -- "$handle" "$repo/$entry/character.json"
   cp "src/characters/$handle.js" "$repo/$entry/src/$handle.js"
   ```

   The bake prints the file's size and `passes the check`. A failure names what is wrong;
   fix the character file and bake again. Nothing that fails here would pass on the island.
   It also checks that a shared hat still fits the head: a head no hat can be fitted to
   fails the bake.

   When the island has no matching source, it shows the revision exactly as baked.
   The studio can change the hat, mask, pet species and pet size over it. Bake other
   changes locally and push them to the player's repository.
3. In the same shell, stage these files. If adding a handle with movements enabled,
   also run `git -C "$repo" add -- "movements/$handle.json"` before checking the diff.

   ```bash
   git -C "$repo" add -- ooga.json "$entry/character.json" "$entry/src/$handle.js"
   git -C "$repo" diff --cached
   ```

   Check the staged changes, including any required movement file. Confirm
   the manifest lists the handle and keeps the existing entries and flags.
   Ask before committing locally, then ask separately before pushing.

   ```bash
   git -C "$repo" commit -m "Update <login>'s Ooga"
   git -C "$repo" push -u origin HEAD
   ```

   On the **first push** of a new repository, set and verify its default branch
   once `rock` exists on GitHub. Run these inside the character repository.

   ```bash
   gh repo edit <login>/<repo> --default-branch rock
   gh repo view <login>/<repo> --json defaultBranchRef --jq .defaultBranchRef.name
   git ls-remote --symref origin HEAD
   ```

   Expect `rock`, then `refs/heads/rock` and the commit from `git rev-parse HEAD`.
   On subsequent updates check that the local branch tracks the default branch.

### When the island shows it

- **With the App** (or a webhook), a push is read within seconds. Without either, the island reads the
  repository about once a minute while the player is on the island, and on every sign-in.
  An account it found no repository for is looked at again on sign-in or once a day, so a
  new repository shows first when the player signs in (or signs out and in) after pushing it;
  later pushes follow the App, webhook or periodic check described above.
- An accepted update refreshes Oogas already on screen, including a change that adds or
  removes parts such as a pet. To test it, keep your page and a nearby player's page open.
  Check that both see the change without reloading or leaving the room.
- **What the island read.** Signed in, the player can open `/api/characters/repo` on the
  island where they signed in (`https://oogabooga.land/api/characters/repo`, or the same path
  on staging) in their browser: it shows the repository found,
  the commit read, what is published, and in `error` anything refused and why. A refused
  file changes nothing: the last good version stays up.
- To go back to the island's own copy, remove only that handle from
  `characters` in `ooga.json` and push. Keep the other entries and flags.

### Body versions

Every baked file names the **body version** it was baked against (`hero-1` today). When the
island ships a new body, the player's file keeps working on the old one for at least six
months; the studio warns them 60 days before that ends and offers Upgrade, and an agent
re-bakes with the new kit and fixes what its migration guide lists.

Each place in the world says which body versions it draws. Tell the player what that means
for them, in these words:

- **A place behind them** (it does not draw their new body yet) shows their last Ooga from a
  body it does draw, kept by the island automatically; never delete old versions to "clean
  up", there is nothing to delete.
- **A place ahead of them** (it no longer draws their old body) upgrades their Ooga where the
  new body allows it, and otherwise shows their default Ooga until they upgrade.
- Wherever a fallback shows, their tooltip and the studio say so.

The whole rule is Body versions and lands in [character-repos.md](https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/character-repos.md). Never
work round it in a character file: no hook, data or file layout changes what a place draws.

### Save from the studio

With the repository made, the player can change their Ooga's look in the island's studio
(signed in, on an island where repositories are read) and press **Save my look**: the island
bakes the Ooga as it now looks and commits it to `ooga`, as the player, and
everyone around them sees it within seconds. Their hat, mask and weapon stay with their account.
The pet also stays there unless they publish a [personal pet collection](character-repos.md#personal-pets).
With a collection, **Pet → No pet → Save my look** hides the companion and keeps its settings for later. A push made meanwhile is never written over: the studio shows
the newest look and the player chooses again.

For now the studio changes a body, a height and colours only on an Ooga whose code is in the
island's cast. A player who joined with the joining file (section 8) has only the hat, the
mask, pet species and pet size there; every other change to their look is baked and pushed by hand
(**Bake and push a change**), from the source kept in their repository.

Writing needs the island's GitHub App, installed once. The studio links to its install page
the first time the player saves; you can also send them there. On GitHub's page they choose
**Only select repositories** and pick their character repository alone: the App can then write to that
repository's files and nothing else, and the island asks GitHub for a short-lived key each
time it saves, which it never keeps. Installing it is the player's own click on GitHub; you
cannot do it for them. With the App installed the repository needs no webhook of its own.
Uninstalling it (GitHub, **Settings**, **Applications**) stops saving from the studio; the
repository and its pushes keep working.
