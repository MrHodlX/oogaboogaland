# Ooga Booga Land

A WebGL2 floating island whose cliff caves hold projects and an arcade of games. Voxel cavemen stand in for the contributors of [OogaBoogaX](https://github.com/OogaBoogaX); donated bananas feed them, the live Bitcoin mempool makes the weather, and the Oogatron shows the org's live stats facing the island. From the bridge, its other side shows Merge Rock's lit repositories and latest merges. Tap either screen for a close-up. Plain JavaScript, no dependencies. Playing is free. [Feed the Oogas](#feed-the-oogas) explains what donations support and when real bitcoin is involved.

## Make your own Ooga

You can start here even if you've never coded or used AI before. Open an AI coding assistant that can search the web and work on your computer. Start in an empty folder and paste this prompt.

```text
Make me an Ooga for https://oogabooga.land using the guide at https://raw.githubusercontent.com/OogaBoogaX/oogaboogaland/rock/docs/make-your-ooga.md and ask one simple question at a time. If you can't read the guide, tell me and help me plan my look only. Wait for my approval before creating anything.
```

Your assistant can handle the setup and show you your Ooga in the game's character studio. You can start with a favourite colour, a photo or an idea for a pet. It's fine to say "you pick" or "show me another one."

You decide when the design is finished and whether to make it public on GitHub in your own project (`<you>/ooga`). Sign in at [oogabooga.land](https://oogabooga.land) with GitHub to play. While joining is open, you get an Ooga straight away. Your published design appears within about a minute.

**For AI assistants**, start at [section 1](docs/make-your-ooga.md#1-get-set-up) and follow the guide in order. If you can't check the current guide, stick to planning the look until you can.

Want a short, round Ooga, long arms or a head that doubles as the body? Use the [custom character fit checklist](docs/custom-character-fit.md) to check movement, gear, seats and the view through your Ooga’s eyes. For smooth skin, natural grips and hair and clothing that hold up from every angle, see [Sculpting an Ooga for movement](docs/sculpting-oogas.md).

## Run it

Open `src/index.html` in a browser, or serve `src/` with any static server.

```sh
npm run serve   # build and stage the site, then serve it at http://127.0.0.1:8080/ (try /oogarally)
npm run watch   # the same, rebuilding on every change under src/
```

`PORT` picks another port and `HOST=0.0.0.0` opens the server to the network. Reload the tab after a rebuild.

## The island

Open **Controls** for the current place or game. It starts with your last input. Choose **Keyboard & mouse**, **Touch** or **Controller** to browse another layout. Press keys to light them up without moving, or use Page Up and Page Down to scroll. **Corner minimap** shows or hides the radar while you look. **Controller settings** opens over the reference and returns you to the same spot. Escape or the close button returns to play. Multiplayer connections remain live.

Oogas can swing, fire their AK-47s, reload and swap magazines in the HUB, with normal animations and ammunition use but no damage. DSB's seated venue interactions also allow harmless shots and tomato throws. Damage, regeneration, knockouts, dropped gear, gorilla rage and grabbing/throwing remain game-only. **X still switches between cursor look and click-and-drag look**, with the same first-person, shoulder and bird's-eye views. The camera modes called carry/combat below remain available independently of damage.

Click, shoot or club the restless ghost to open the ghost-hunt lobby. Its menu frees the cursor to choose Ready or Not this time. Closing it restores crosshair mouse-look if you are in combat mode; declining in carry mode keeps its free cursor. During the hunt, controlled characters stay in combat mode, including after switching characters: X and the portrait cannot switch to carry until the hunt ends. Scroll and right-click still change views, and Tab or Escape can still free the cursor.

- **Minimap:** a round radar in the corner that turns with your view: the terrain, landmarks, other players nearby as their Ooga's face, and the place Guide me leads to. With a mouse, scroll over it or use its **+** and **−** to zoom. On touch screens the corner shows just the radar. Tap it to open the full map. Use **+** and **−** beside **Corner minimap** to change the radar’s range, or pinch the map to zoom the full view. Both maps zoom out to fit the land up to a 110 m radius. Pan the full map to see farther. Under **Map icons**, toggle **Places** and **Players** separately on both maps. Your position and active directions stay visible on your floor. Press **I** (or **Map**, or click or tap the radar) for the full-screen map, with a panel of places and players beside it: drag to pan, scroll or pinch to zoom, **Recenter** to follow yourself again, and **North up** or **Heading up**. On the main island, choose **HQ**, **B1** or **Disc** to see that floor without moving. **Show on map** in another Ooga’s profile centers their room on its floor. The corner radar keeps following your Ooga. Tap a face to open its row in **Players**. Your own face opens the first row and centers the map at the current zoom. For another player, choose **Turn to** or **Track**. **Places** and **Players** each remember their open row and scroll position until you close the map. Tap an open row again to collapse it. Tap a landmark for directions, a view or a marker, or the ground to drop a marker the minimap points to. Indoors, underground and in places with no outline of their own (the caves' halls, HQ, the Ember Den, the Timechain rooms, other lands) it draws a floor plan of the room around you, taken again as you walk on or change floor. Outdoors the trees, cave fronts, bridges and buildings around you are drawn over the terrain. It stays out of the games. The corner radar starts on for larger screens and off on phones; **Shift+I**, or the switch at the foot of the map's panel, shows or hides it, and this browser remembers the choice.
- **Destinations:** open **Map** (or press **I**) for the world's map. Choose a place in its list to see it on the map and read about it. **View** moves the camera while your Ooga stays where it stands. Move or press Escape to return to your Ooga. Use **Guide me there** on the hub for directions to entrances and bridges while driving an Ooga or gorilla. The floating arrow shows the distance to the next entrance. Click or tap it to stop guidance. In ₿IFRÖST, find the destination’s window and walk through it. In a DSB room, walk up to the exit and use the door. On a standard gamepad, Menu opens Map, the stick or D-pad moves focus, A selects and B closes. The optional movement and Map guide can be replayed from Controls.
- **Reset camera:** **0** restores framing at your current location in walking scenes. It keeps your actor, carry/combat mode and view type.
- **Looks:** **Map** takes the camera to a place for a look while your Ooga stands where it is, still yours. Any movement, camera input, carry/combat toggle or **Escape** ends the look, restores your own camera exactly as it was, and the movement goes on to your Ooga. In the Ember Den's overhead poker table views a drag turns the view round the table and the wheel or a pinch zooms it, without ending the look.
- **Always an Ooga:** every scene puts you in your Ooga, the one you brought from the last scene, else your own or assigned one. There is no free-roaming camera without a character. On a phone the left stick moves and comes to a thumb that presses beside it (push past the resting ring to run). A drag anywhere else looks, even one that starts on a button and while you walk, and turns faster the quicker you swipe. Hold it at the side of the screen to keep turning. To look with the thumb held like a joystick instead, choose **Joystick** in Controls. The jump button stands under the right thumb, with Hit! or Shoot! below it when you have a weapon.
- **Select:** In carry mode on the hub, click or tap another Ooga to see their profile and any published tip address, even while they’re offline. Online players also have voice and duel controls. Double-click or double-tap an Ooga or gorilla you may drive to take control. Selecting the current actor does nothing.
- **Play an Ooga:** hold **Left Shift** while moving to run. **Space** jumps (twice for a double jump) and uses whatever is beside you. Selecting a sleeping Ooga or gorilla leaves it sleeping; **Space** wakes it.
- **Arcade hammock:** a single Ooga can lie face-up between two palms in the same grass patch beside Ooga Arcade. Stand near either side or end, or on the hammock, and press **Space** (or tap **REST**) to ease into lying down; move or press **Space** to smoothly get back up, including during entry. The hammock stays occupied until the Ooga is standing beside it. First-person looking uses the bed's head-turn limits. **FULL** means it is occupied. Other players can rock it: walk or run into its side (an occupied hammock is a wall, and you put your hands out to push it) or shoot it with the AK-47, and everyone in the zone sees it rock, though not in step. Each push counts once until you step back, a slow walk or standing against it does nothing, and each burst of fire counts once however short. Every hit swings it higher, and the fourth within a minute of the last tips the Ooga lying in it out; a held trigger does it alone after about 20 bananas. They roll out away from the push or the gunfire, get up, and the hammock is free to take. **W**, **S**, **Space** or the stick forward or back get you up.
- **Outlook chairs** in HQ and B1 sit in pairs along one side of the wider open platforms. Press **Space** or tap **SIT** to sit. Stand beside a chair and press **G** to grip the side armrest with your free hand. The chair leans toward you and slides on the two feet on your side. Walk in a curve to turn it, then press **G** again to release. Live players share the layout.
- **Bunk ladders** in HQ and B1 work by walking into the rungs. Keep moving toward the bed to climb onto the upper mattress, stop to hold on, or move away to climb down. **Space** jumps off.
- **Factory ladders:** walk into a ladder to attach automatically. **W/S** climb up/down, **A/D** shift sideways, and **Space** jumps off. Walking outward onto a ladder from its upper landing starts a descent; release the movement key, then use **W/S** to change direction.
- **Play a gorilla:** double-click or double-tap one to take control. **W A S D** walks, hold **Left Shift** to run, and **Space** jumps with an optional second jump in the air. **C** beats its chest; on a phone outside gorilla-combat games, **Beat chest** under Jump does the same. Controlled gorillas walk at 1.8 m/s and run at 5.4 m/s, twice the NPC pace, with the same animations.
- **Gorilla views:** **X** switches carry/combat. Carry scrolls between first person and the orbit, combat between first person, shoulder and bird's-eye where a game offers it, without changing mode; combat shows the same crosshair. In combat, **Right-click** returns to shoulder; from bird's-eye it aims at the ground 10 metres ahead. **Right Shift** swaps shoulders (**Right Shift + A/D** peeks), and **Q/E** rotate bird's-eye with **N** for north. **C** beats its chest.
- **Enter combat from orbit:** **X** or the mode portrait smoothly moves into shoulder view. Where a game offers bird's-eye (the ghost hunt, for its hunters), a camera more than 45° above the character's orbit focus enters bird's-eye instead. This uses the view currently on screen for both Oogas and gorillas, signed in or out; toggling from an existing shoulder or first-person view keeps that view.
- **Gorilla attacks (games only):** hold **Left mouse** to charge a smash; rapid hits are weaker until the power bar recovers. Hold **G** to grab an Ooga riding on you; release **G** to drop them. While holding **G**, hold **Left mouse** to charge a throw, then release the mouse. Carry mode and bird's-eye throw forward at 45° above horizontal; only combat first-person and shoulder views aim toward the crosshair. You can run and jump while carrying them.
- **Gorilla rage (games only):** while signed out, hitting an uncontrolled chilling gorilla with 42 distinct banana rounds within 60 seconds makes it chase the Oogas who agitated it, drag them past nearby Oogas and small props to an inland throwing position, and throw them over the hills toward the nearest usable coast. Raging gorillas show the Agent's original bright green pattern, and nearby NPC Oogas flee as they do from fire. Rage lasts at most 60 seconds; knocking it out ends it sooner. Signing in cancels rage. See [gorilla behavior and multiplayer handoff](docs/gorilla-behavior.md).
- **Views:** **X** switches carry and combat. Scroll and right-click keep that mode, signed in or out. Carry has first person and the orbit: scrolling in from the orbit carries straight on into your Ooga's eyes, and scrolling out of them comes back to an orbit 2 m away. Combat has first-person and shoulder views; **X** out of combat at the shoulder lands in carry's orbit. Bird's-eye is a game's to offer, and only the ghost hunt does, for its hunters while it runs (scroll out from shoulder); anywhere else a saved bird's-eye view comes back as shoulder. In bird's-eye move the mouse up/down to aim along the centerline from the screen's center to its top, and sideways to turn the view. **Q E** also rotate and **N** turns north up. In combat, **Right-click** from bird's-eye returns to shoulder view, keeping the Ooga's aimed point. Scroll inward from shoulder to enter first person. Double-right-click from either close view returns to bird's-eye in combat where it is offered; anywhere else it does nothing. In shoulder view, **Right Shift + A/D** peeks; tap **Right Shift** to switch shoulders. In carry the right button changes no view; holding both mouse buttons walks and turns.
- **Cursor:** both Oogas and gorillas in carry mode use the native cursor: left-drag to look and scroll to zoom. Combat captures mouse look. In combat shoulder or first person, the first right-click after freeing the cursor only resumes mouse look; it neither attacks nor starts a double-click. Once focused, hold right-click for Ooga precision aiming. Sleeping actors ignore right-click view changes; Space wakes them. These controls are the same signed in or out.
- **Tab:** in combat, the first **Tab** or **Shift + Tab** frees captured mouse look and cancels held movement, aiming and actions, keeping the actor, mode and view. Release Tab, then press it again to navigate UI; holding it through the release does not advance focus. Carry, sleeping actors and focused UI controls use normal Tab/Shift + Tab navigation immediately. This is the same signed in or out; **T** remains the owned-pair switch.
- **Scroll stops:** in combat, zooming between first person and bird's-eye stops at shoulder view for the whole scroll gesture, including momentum; in carry, zooming out of first person stops at the near orbit the same way, while zooming in from the orbit goes straight on into the eyes. Pause and start a new scroll to continue past the stop. A pinch needs a new touch gesture. Zooming outward from shoulder begins nearby and eases into the wider view.
- **Island camera:** the hub has carry orbit, shoulder and first-person views, with no bird's-eye or island cutaway. Underground close cameras move inward when rock blocks their view. Games such as Ghost Hunt can offer their own bird's-eye view.
- **Hidden actors:** when scenery hides your Ooga or gorilla in carry/orbit or shoulder view, the same silhouette and nearby scenery outlines help you find them, signed in or out. First person and combat bird's-eye keep their existing visibility rules.
- **Switching views with actors:** switching directly between controlled actors keeps carry/combat and the view type.
- **Escape:** one step per press: close active UI, end a look, free captured mouse look. Steps that do not apply are skipped. Escape never lets go of your Ooga or gorilla, and never leaves a place: every portal and doorway is walked through.
- **Switch your pair:** while signed in on the island, **T** switches between your own Ooga and gorilla, smoothly moving the camera between them at their current positions. Pressing T again during the move continues from the current view. **G** switches Ooga weapons; during games it also holds a gorilla's grab. Companion switching is available in the hub and its connected islands/caves; separate interior scenes and games have their own actors.
- **Weapons (HUB and games):** selected Oogas, including your own after sign-in, keep their rifle visible on their back while using melee, in both carry and combat mode. The weapon icon shows what you hold. Tap or click it to switch, or use **G** to switch, **1** for the club and **2** for the rifle. The number in the rifle icon’s upper-right corner shows the rounds left in the loaded magazine. In combat, **left mouse** fires or swings. In the Hub, press **V** or click three times about half a second apart for a slash, a backhand and a spin. The spin hits twice as hard where damage is enabled. Pause for 1.1 seconds to start over. Hold the melee icon to wind up and release to strike. Holding the rifle icon fires continuously. On touch, use **Shoot!** or **Hit!** below Jump. In carry mode, shots follow the direction your Ooga faces. **F** strikes with the rifle in combat mode, **R** swaps magazines, **Space** at the pile reloads. Outside games and accepted duels, Hub swings and shots do no damage. The mirror only ripples. DSB Land, the ₿IFRÖST chamber, the Lightning Factory and its Jet Hangar, Ooga Arcade's hall and the Observatory have no weapons or weapon buttons; yours come back when you leave.
- **Mirror:** walk through the unbreakable glass into the Observatory, a black-walled room of live camera screens. Walk through the return mirror to reach the island. Move + Space jumps onto the central chair; Space nearby or on its cushion sits down, looking around or Q/E swivels it, and movement or Space stands up. Inside, weapons and jetpack are put away. While seated you hold a pen in your default fist, with an animated pen button and distinct down/up click sounds. On desktop, left-click a screen to enhance it across a 7×7 grid; click it again to restore the smaller feeds, or click another screen to move the enhancement. Right-click a screen to switch between area feeds and your face, clearing any enhancement. On touch, tap the view to switch between those views. Automatic switches happen only when you are not seated. Hits and shots still ripple the outside glass.
- **Reset:** **Right Shift + R** resets saved progress. **Left Shift + R** keeps running while swapping magazines.
- **Signature:** Press **B** to play your Ooga's move if it has one. A character can choose another key. 2140data uses **C** to switch between red and green. Nearby players see the move, including a mask's ₿ puff or a nunchaku twirl. The articulated w-s-bitcoin apple grows its legs to a standing eye height of 1.71 m and shortens them on the next press. Foot rockets' flames show for everyone too.
- **Hide or recall a pet** — Signed in, open your own profile from your Ooga's face. The pet button sits below the preview, above **My Room**. Choose **Hide pet** to send your companion to your claimed HQ or B1 bedroom. Without a room it stays away. **Show pet** brings it back beside you. Land, dismount and return to your Ooga first.
- **Pet controls** — Press **P** beside your pet with room above you. Keep steering as you get on or off, even in jet flight. You'll ride a large pet with a seat, like the crocodile. With a smaller pet, your Ooga stays put while you drive. **Shift+P** lets you drive any pet alone. Your Ooga turns to watch from where you left it. **WASD** moves relative to the camera, just like walking. Hold **Shift** to sprint, turn with **Q/E** and look down or up with **R/F**. Zoom all the way in to see through your pet’s eyes. In Combat, aim with the crosshair and fire from the saddle. Zoom out to the usual shoulder view in Combat or pull back farther in Carry. Press **Space** to jump and press again in the air for a second jump. With a ready jetpack, hold **Space** while riding to lift off together on one tank. Equip it with **J** before or after mounting. Release to coast. For a small pet, press **P** in flight to fly it while your Ooga hovers. Both draw from the same tank. When it runs out both fall, and you still control the pet. Use the on-screen buttons or **X** for Carry/Combat, **1** for primary, **2** for secondary and **G** to swap. Press **P** or **Escape**, or tap **Dismount** or **Return to Ooga** at the top. If both sides are blocked, steer into open space first. On a phone, tap the paw at the top to get on and off, steer with the left stick, drag to look round and use the act button to jump or jet. [The studio's Pet panel](https://oogabooga.land/?scene=studio) tells you which sizes you can ride.
- **Jetpack:** **J** puts it on; hold **Space** to climb. After a throw, steer back toward the island to brake and reverse the launch momentum while fuel remains.
- **Controllers:** Xbox, PlayStation, Switch, Stadia and most Bluetooth pads. Press any button once and the game names it ("DualSense ready"); the browser shows a pad to the page only after a button is pressed. With more than one connected, the one you last pressed a button on plays.
  - **On foot**, in every scene where you walk an Ooga: the left stick moves (click it to run until you let go), the right stick looks and aims, **A** is Space, **RT** fires (held for automatic in combat), **LT** aims down the sights, **X** swaps magazines, **Y** switches weapons, **B** strikes with the rifle in combat, **View** switches carry/combat, **LB** switches Ooga or gorilla, **RB** twirls, the **d-pad** is the jetpack (up), climbing down (down), the club (left) and the rifle (right), clicking the right stick resets the camera and **Menu** lets go or goes back.
  - **Games:** Ooga Rally steers on the left stick with **RT** to accelerate, **LT** to brake, **RB** or **A** to drift, **X** to throw and **Y** to look back; Ooga Drop jumps and flares on **A**; Ooga Orbit launches and stages on **A** with **RT**/**LT** for throttle, **Y** autopilot and **X** spacewalk; Ooga Mine acts on **A**, cracks on **B**, sells on **X**; the arcade games aim on the left stick or d-pad and play on **A**. **Menu** pauses, and losing the controller pauses too.
  - **Menus**, title cards, results and dialogs: the d-pad or left stick moves, **A** selects, **B** goes back, **LB**/**RB** change tabs or pages.
  - **Controller settings** opens from Controls or with the two middle buttons together (View + Menu on Xbox). Auto uses the detected layout. Choose Xbox, PlayStation, Switch Pro, Stadia or Other to see a different diagram. Other uses the Xbox button layout with Select, Home and Start in the middle. Under **Button mapping**, choose a game and select an action to find its buttons. Choose **Change** and press a button or tap the diagram. You can cancel, swap conflicting assignments or undo a change. Reset applies to the named game or menu. Bindings stay on this browser per controller family. **Feel & vibration** adjusts the sticks, look speed, running, aiming and vibration across games. A controller the browser can't map gets a guided setup.

Ordinary Ooga and gorilla portraits and nameplates show no health bars; games keep their own health displays. In the HUB, hover over an Ooga or gorilla to see its name, including the character you control. Speech appears above the username. The hub has no loose boxes, barrels or breakable rocks, and donations and contributions no longer launch confetti or fireworks.

Drag an Oogatron window from the screen, a button or the frame. Click the screen to hide or restore the controls. Pull either side outward to see more of long usernames and repository names, or drag the lower-right corner to change both dimensions. Each window remembers its size, page and filters.

Open **Menu** at the top right to choose a panel. On a phone the panels share one bottom drawer. Pull its top edge to resize it. On desktop, you can open several panels together. Drag a title to move a window or an edge or corner to resize it. The move and resize handles also take arrow keys (hold **Shift** for larger steps). Double-click the main title to reset its position. **×** closes one window and **Escape** closes the front one. The browser remembers your windows between visits.

Click or tap the banana pile on the main island to open **Bananas**, where you can **Feed the Oogas**. Sign in or out from **Menu**. Reactions and voice controls stay on **Ooga Chat** while it’s open. Otherwise they appear on whichever of Online Oogas and Contributing Oogas sits lower on screen. The front window wins a tie. The Commons keeps its own composer. The ghost hunt and factory kiosk temporarily hide the panels and any open Oogatron windows.

Equipment wraps under the top row when space is short. Open **Menu** to see the place, time and block height. On phones the minimap fits between Menu and Jump. Tap it to open the full map.

Roster colours show activity across every OogaBoogaX repo: yellow worked in the last hour, orange in the last day, gray asleep. The panel follows the minute-by-minute contribution feed in every scene, including the Sphere; activity ages keep updating while you stay there. Working Oogas load bananas at the pile and shoot them into their project's cave, where their gorilla companions build. The mainland has two windowed routes to HQ’s balcony. Drop to the hearth and take either outer ramp to B1’s balcony. Both halls have a continuous upper walk and an open centre. Fly up with **J** and **Space**, or choose **Travel** in Map to reach either floor, either balcony, Disc or the pile. Disc floats below B1. The two aligned holes open to the abyss.

Five caves line each side of the meadow. Facing north, look left for **EntropyLab** and **B.C.A.** (Banana Certified Accounting), where suited gorillas count bananas on abacuses. On the right are **Ooga Booga Land**, the **Lightning Factory** and **Ooga Arcade**, where a cabinet opens each game and the back door opens Ooga Raid. The southeast bridge leads to **Mempool Rainforest** and the southwest bridge to the **Timechain Sphere**. Every game opens on a title card; **Enter** starts, **Escape** leaves.

## Playing together

On the Cloudflare Workers ([oogabooga.land](https://oogabooga.land), and [staging](https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev)), the top-right menu’s **Sign in with GitHub** button joins the shared island. Any GitHub account can sign in ([open joining](docs/open-joining.md)): an account the island does not know yet gets an Ooga named by its login at once. The few logins another Ooga already goes by are sent back with a note instead. Anyone can also explore signed out. Signed-in players see each other as the Ooga or gorilla they drive, moving live with their name above them, while the rest of the crew keeps working around them. The panel shows how many are online. Opening the island in a second tab moves you there; the first tab offers **Play here** to move back.

First-time visitors start with a local default character named **Ooga**. After a successful GitHub login, the site remembers the username in a one-year `ooga-last-github` cookie and prefers that character on later visits, even after sign-out. This is a local character preference, not a session: shared presence, ownership and voice still require authenticated sign-in. Clearing the cookie restores the default Ooga.

The banner always includes an Ooga button. Its orange underline marks the character you are controlling. Unavailable jetpacks are hidden, and the Ember Den has no weapons or weapon buttons. The location label below the island button fades after three seconds and returns on hover or keyboard focus.

Signed-in players also share the crew: the island's world runs on the server, so each Ooga walks, works and sleeps in the same place on every screen. Signed-out visitors run the same routine on their own page. One signed-in page, the room's host, still keeps the loose props in step for everyone (and carries the crew for a page opened with `?islandworld=0`). If that player leaves, another page takes over by itself.

Who drives which Ooga:

- **Contributors drive their own.** If your GitHub login owns a bundled or verified temporary character, signing in hands you your own Ooga. Contributors drive only their own pair in multiplayer.
- **Sign-in always means an owned pair.** Signed-in players cannot borrow another contributor's Ooga or gorilla. A refused selection keeps the actor you currently control.
- **Signed-out visitors** control only their remembered Ooga, or the default **Ooga** on a first visit, and its companion. The same restriction applies to game pickers and static hosting. Their page does not join the room or publish control, and local control alone does not show a green signed-in marker.
- **Switch.** **T** switches your own Ooga and gorilla while signed in. If an account change means the Ooga you drive is no longer yours, the island hands you your own again, and an interior (the Factory, the hangar, ₿IFRÖST, the Arcade, the poker room) says so and sends you back toward the island.
- **A guest's Ooga is theirs alone.** A signed-out visitor's local likeness has no copy among the island's crew and leaves no ghost; a contributor's Ooga driven by anyone leaves its crew track behind as a cyan ghost.
- **Companions belong to the same owner.** Signed-in contributors can drive their own gorilla, including a server-verified temporary contributor's companion. Other companions cannot be borrowed. Signed-out companion play stays local.

Players driving an Ooga or gorilla can also talk. Outside DSB Studio, **Join voice** asks for your microphone and changes to **Leave voice**. Use **Mute** to silence your mic. Once you have joined, you come back in voice the next time you play in that browser, muted and with your microphone closed until you press **Unmute**; **Leave voice** ends that. You hear everyone driving an actor in the same place as you, all at the same volume: out on the island, in HQ, or inside the same cave. Step into a cave and you hear only who is in there with you. In a crowd, open **Advanced settings** in **Online Oogas** for **Hearing range** and **Read joins aloud**. The slider offers 1–60 metres in 1-metre steps, plus **No limit** (the default). Voices inside the range keep their full volume; voices at or beyond it are muted for you immediately when you change the range. Closing Advanced settings keeps your choices active. To stay in touch across zones, click the link on another player's row in **Online Oogas**. It pulses blue for you and orange for them. Click a blue link to cancel your request or an orange one to accept theirs. Once you both agree, the link turns solid green. You can hear each other across zones while you’re both upstairs or both in Ember Den Aquarium. Within the aquarium, a linked partner can hear you even through a locked suite door. By default, links pause across sea level and resume when you’re both on the same side. Click again to unlink. **L** links you with everyone in the room who has already asked or, with nobody waiting, unlinks everyone. **H** raises or lowers your hand.

In DSB Studio, **Join voice** opens **Studio screen / audio**. Choose **Enable Studio sound** to listen without microphone permission. To speak as a guest, take a public seat and choose **Join conversation** during open discussion or after a Q&A invitation. Approved hosts control the reviewed video and presentation/discussion modes. Receive-only listeners keep a speaker's microphone live; your own mute still takes priority. The panel can unmute a publication muted through the global voice control. See [Studio video and voice](docs/dsb-studio-session.md) for setup, controls and the remaining live/device acceptance requirements.

**M** mutes and unmutes your microphone whenever voice is enabled or connecting, across every scene, panel and dialog. Input fields (including messages and names) and editable text keep M for typing. With voice off, **M** mutes and unmutes the game's sounds (everything but voices: music, effects and your footsteps). Open **Menu → Sound** for sound levels: the game sound switch at the top, a slider for all of them, one for all online players' voices while you are signed in, and one for each sound where you are, all kept in this browser. You can also mute your microphone with your own speaker mark in the Oogas panel or its **Mute** button, and mute another player for yourself with their speaker mark. A note stays on screen while your microphone is muted. When nobody else in voice is in the same place as you, your microphone stays off (the note says "Alone · mic off") and turns back on by itself when someone joins; if you muted yourself, you stay muted. Walking your Ooga on the island, you hear your own footsteps; nobody else hears them.

Music and ambience keep playing when you switch tabs or use another window. **M**, or the game sound switch in **Menu → Sound**, still mutes them. The game and rendering pause while the page is hidden.

Ownership goes by GitHub login, not by name. These rules apply on the signed-in site; the portable `oogaboogaland.html`, or any copy served without the Worker, has no accounts and every Ooga is free there. How it works: `docs/auth-and-presence.md`.

## Timechain Sphere

Ten rooms behind one door. Walk an Ooga over the bridge and press **Space** at the keypad beside the doors (or tap it): choose **0**–**8** with the number keys or buttons and press **Enter**, or select **9** and enter the Observatory code. **Back** or **Escape** lets go without going anywhere. You can select a room from the nearer half of the bridge. Walk up to the keypad to confirm and enter. The **DIRECTORY** button under the keypad lists every room, and a room picked there is picked on the keypad too; picking the chosen room again, in either place, clears the choice. Each number is a place of its own: **0** the Conference Room, **1** the Lecture Hall, **2** the Mining Museum, **3** Satoshi's Temple, **4** Proof of Work-out, **5** the Movie Theater, **6** the Block Party, **7** the Planetarium, **8** the Genesis Museum and **9** the Bitcoin Observatory. Enter **2100** at the doorway, the first four digits of Bitcoin’s 21,000,000 limit. The last digit opens the doors automatically. Walk around the floating curve or select **Try it** to check Alice’s payment and change it by one satoshi. Each is a sphere of its own size, from the Planetarium's 8 m radius to the Genesis Museum's 21 m, with a dome that is all picture; the doorway, furniture and controls stay human sized. The doors part, your Ooga walks in and the view moves into its eyes: inside, scroll or pinch to switch between first person, over the shoulder and orbit. The Observatory starts in first person so the curve is visible. In the other rooms you are back in the view and mode (carry or combat) you walked up to the keypad in, and walking out puts you back on the bridge in the view and mode you left the room in. Press **X** or the Ooga mode button for combat-style mouse-look with a fixed center dot; press again to return to drag-to-look. **Space** facing a seat sits your Ooga in it; your Ooga steps up onto anything low and turns a shoulder to slip past the rest. Each room's door is its own, from the Temple's shōji to the Movie Theater's red velvet. In Satoshi's Temple, **Space** beside something (or a tap on it) rings the bell, strikes the gong, rings the singing bowl or the pagoda's wind bells (which ring for nothing else), each heard, feeds the koi (a tap on the water throws the food just there), shakes a tree, puts out or lights a lantern, or wafts the incense. In the Mining Museum, **Space** in front of an exhibit (or a tap on it) opens the machine up close in 3D beside all its stats: drag to turn it, scroll or pinch to zoom, the arrows for the next one. Its first exhibit is Satoshi's computer as Sergio Demian Lerner's Patoshi research reads it: one high-end 2009 desktop, its CPU sweeping five nonce ranges at once. Your Ooga leaves both weapons and its jetpack outside. **Space** at the Exit button beside the doors walks you back out onto the bridge.

Signed in, a room is shared with everyone who picks the same number (you see and hear each other there, and nobody else); signed out, it is a solo copy just for you. Only the Conference Room locks: inside it, signed in, the keypad beside the doors locks it with a 4-digit PIN, a padlock shows over its number outside, and only someone with the PIN can come in. Anyone inside can unlock it from that keypad, and it unlocks by itself when the last person leaves. The Conference Room also has the live block and mining charts round its dome, drawn from [mempool.space](https://mempool.space)'s public API (mempool and fees, difficulty, the last 144 blocks, miner dominance, block production, hashrate and difficulty), each naming its source, its window and how current it is, with the latest blocks round their foot and the next block at the crown. Reading ages and latest-block ages tick once a second; tap a chart for a close-up. Its holdings desk shows the [Timechain Index](https://timechainindex.com) readings (BTC distribution, address balances, UTXO sizes, ETF and exchange holdings, top holders); holdings are on-chain balances and API attributions, not proof of ownership. The other rooms bring the chain in their own way: the latest block in the Temple, whose bell rings once a block, and at the Block Party; the latest blocks and charts on the Lecture Hall's dome; the latest fifteen blocks in the Movie Theater's feature; and today's hashrate at the Mining Museum's crown. The Block Party plays [EDM Sessions](https://edmsessions.com), a commercial-free dance station, live; and its floor, dome, speakers, lasers and lights follow the music's beat as it plays, the DJ booth's screen and the LED wall all round the room showing its spectrum and wave, keeping a steady 124 BPM of their own until they find it (tap the booth or a speaker stack to see the tempo); muted (M, or the game sound switch in **Menu → Sound**), the lights keep dancing. Each room has its own address, `/sphere-0` … `/sphere-7`. `timechain=0` turns the room feeds off.

**The Ooga Deep.** Halfway across the Sphere bridge, step onto the diving platform and press **Space** or tap **DIVE**. Swim to the Hall of Broken Money, then choose **Ride Bubble to Bridge** or press **Escape** to return. No sign-in or preview flag is needed.

## Feed the Oogas

🍌 **Our plan for new contributions**

Community contributions help Team Ooga Booga build free and open-source software and teach others how to contribute.

Donations support projects across the team, including Ooga Booga Land and EntropyLab. Contributions are held in bitcoin until needed for documented project expenses, such as hosting, infrastructure and shared development tools.

Contributions are entirely voluntary. They confer no ownership, financial return or special privileges. We do not currently represent contributions as tax-deductible.

- Playing is free. You can close the donation window at any time. When enabled, Feed the Oogas works on the island, at the Lightning Factory kiosk and in Ooga Chat. Tips to individual players and DSB Land radio song requests are separate.
- A standalone copy simulates donations. A site connected to the payment service can accept real bitcoin over Lightning or on-chain. Demo and test-network payments send no real bitcoin.
- Before paying, check who will receive the sats. Your display name, payment amount and any message can appear publicly. [Check what gets shared](docs/privacy.md#feed-the-oogas).

See [Banana Certified Accounting’s guide to project support](https://github.com/OogaBoogaX/bananacertifiedaccounting/blob/rock/funding/feed-the-oogas.md) for more about shared costs and reporting. The banana display alone can’t tell you what remains available to spend.

## Games

**Ooga Arcade** (3 o'clock) has a cabinet for each of Cloud Hopper, Ooga Drop, Ooga Orbit and Ooga Mine, carnival machines (Thro-ball, Hoop Shot, Coconut Toss, the Claw Machine, Air Hockey, Pool, Darts, Pinball and the Beast Ride) and eight retro cabinets on the mezzanine. Its games pay out tickets, which you spend at the prize counter or on the jackpot wheel.

- **The Ember Den:** walk through its window in ₿IFRÖST, beside DSB Land's, straight into a room of eight poker tables, nine seats each, suited gorilla dealers and a crowd in evening dress, computer opponents at every table and a lounge playlist (credits in [CREDITS.md](CREDITS.md)). Local practice plus an experimental encrypted-deck multiplayer service (`npm run poker:serve`), private dealing and downloadable hand verification. Free play chips, no payments or rake. See [status](docs/banana-poker.md) and [protocol and service instructions](docs/poker-protocol.md).
- **Arcade guide and live games.** Choose **Games** to find a machine. Pick a game to mark it, or pick it again to clear the marker. When live play is available, signed-in games appear in the guide. Walk past an occupied cabinet to see the run on its screen. At a midway game, look at the table, lane or ride itself. Choose **Find** in the hall to mark the machine. Other players appear where they stand. See the [arcade catalog](docs/arcade-catalog.md) for a tour. Signed-out play stays local. At a timing game the little triangle marks your last press. The retro cabinets and solo midway games offer **Practice** at three-quarter speed. Practice skips records and tickets. **Practice this run** on a retro result reuses that run’s starting seed.
- **Cloud Hopper:** the front-left cabinet launches the Ooga onto a cloud above the arcade, then rides up to one of four courses. Race down to the banana pile; exiting returns to the arcade cabinet.
- **Ooga Rally:** temporarily out of order. Its open cabinet stands left of Invaders across the mezzanine fire bowl, with a Clanker repairing it; game code and saved scores are retained. When available: three laps on one of three tracks against fourteen rivals drawn from the roster, fresh each time you come back to the garage. **W** go, **S** brake, **A D** steer, hold **Space** to drift and release to boost, **E** throws your item. Win gold in the Cup to open Mirror.
- **Ooga Drop:** jump from the plane, fly through eight hoops (**W S** pitch, **A D** roll, **Q E** turn), **Space** pulls the chute, land on the pile.
- **Ooga Orbit:** build a rocket, launch, reach the Sky Top at 500 up, spacewalk to measure the space rock (**V**), then fall home shield first and chute onto the pad.
- **Ooga Mine:** a mining tycoon about margin. Place gear, watch power, heat and the halving, put out fires, and mine 21 coin within the hour. **W A S D** walk, **Space** works, **V** looks round, **P** pauses; the run saves as you go.
- **Ooga Raid:** through Ooga Arcade's back door, a side-on run and gun as your own Ooga against the Fiat Legion: eight stages with a boss each (the Jungle Shore, The Counting House, The Hashrate Tower, The Treasury Vaults, The Lightning Factory Floor, Mempool Lake, Bifrost Pass and The Reserve), then round again, harder. One hit and you are down: three lives, three continues, more lives from 20,000 points. **A D** run, **W S** aim (**S** on the ground lies prone, wading it ducks under), **Space** jumps (hold **S** alone with **Space** to drop through a ledge, or add **A** or **D** to jump and aim diagonally down), **J** or a click fires; alone, the arrow keys move too. In the bank rooms, hold **W** to shoot into the room with **J**, or fire sideways along the front line. Dashed amber wires warn before they turn solid red and become lethal. Hold **W** alone at the open bars to walk on. **1** or **2** on the title card picks the players; player 2 runs and aims with the arrows, **,** jumps and **.** fires. **P** pauses, **Escape** opens the pause card, **Enter** continues at game over, **M** mutes.
  - **Gamepads** (standard mapping): the stick or d-pad runs and aims, **A** jumps, **B** or **X** fires, **Start** pauses. Alone, every pad plays player 1; with two, the first pad is player 1 and the second player 2 (a lone pad is player 2, and player 1 keeps the keys).
  - **Touch:** the stick runs and aims, **Jump!** jumps and a held **Fire** fires; **Pause** is in the header. Player 2 needs a keyboard or a pad.
  - Your best score, the furthest stage and a finished loop are kept, and a run pays arcade tickets. On the signed-in site only signed-in players raid.
- **The Agent:** double-click it to play; **Left Shift** gallops, **Space** jumps, and a second press while airborne adds a double jump. Each jump is 50% higher than an Ooga's. **C** beats its chest. **Right Shift + A** summons or releases it in scenes with an Agent.

## Weather

The mempool is the Mempool island: transactions arriving make its weather (six steps, dry to downpour, and the wind), everything waiting fills its lake, which floods the shore and pours over the cliffs when the backlog is deep, and every block strikes lightning and drops a cube of the lake through the chamber underneath, where wall paintings read the chain out. Walk in through the hill by the bridge.

## Debug

Each game and cave has an address to share, with its own preview card: `/oogarally`, `/oogadrop`, `/oogaorbit`, `/oogamine`, `/oogaraid`, `/mempool`, `/dsb`, `/entropylab`, `/bca`, `/lightning` and `/sphere`. `/donate` opens the hub with its donation window. They work on the site and under `npm run serve`, and as `oogaboogaland.html#/oogarally` when the file is opened from disk; routes live in `src/js/routes.js`, and `npm run cards` recaptures the cards. `?scene=lab`, `race`, `drop`, `orbit`, `mine`, `raid` or `dsb` opens that scene; `?nosim=1` silences the simulator and every feed; `?canvas2d=1` forces the Canvas 2D fallback; `?debug=1` exposes `window.__ooga`. See [Debug](docs/debug.md) for more flags and fixtures.

With `debug=1&totemglow=1`, keep all Merge Rock totems' animated glow patterns at full strength, including continuous pulses on the rings between heads and soft pulses across their painted details. This also works with `nosim=1`. Add `time=2200` to see them at night. The flag leaves repository timestamps and celebrations unchanged.

With `debug=1&poolfill=100`, pin the Mempool lake at half depth immediately. `poolfill` runs from 0 (empty bowl) to 200 (overflowing, with flooded shores and waterfalls), is clamped to that range, and ignores blank or invalid values. It controls depth from the bowl bottom through the full flood level, not volume or transaction backlog. Overflow starts around 176; 180 and 190 show partially filled trenches, and 200 fills the trenches completely. It leaves the live rain unchanged. Omit it for the live backlog level. In the debug console, `__ooga.poolIsland.preview.fill(150)` changes it without reloading; `fill(null)` restores the feed.

With `debug=1&poolblock=1`, trigger one block-cube drop from the bottom of the lake per island visit. It uses the normal gathering, hanging and falling animation without changing the backlog or rain. The rounded water cube floats freely for 4.5 seconds before dropping; hover over it to show its block height above it. Debug cubes capture the current known chain height (or show that it is unavailable). Add `view=mempool` to start in the underground chamber, then turn toward the central shaft to watch. While the flag is on, press **P** for another block animation (lightning and cube); it replaces the normal pile shortcut for that visit.

With `debug=1`, contributor states follow activity timestamps; debug mode alone does not reseed or override them. Pass `status=clankin`, `status=chillin` or `status=sleepin` to pin everyone to one state, or repeat `ooga=<handle>:<mode>[:<caves>]` to set individual owners to `clank`, `chill` or `sleep`. Once any `ooga` flag is present, unlisted owners and omitted/invalid modes sleep, including maintainers and Sani. This fixture overrides `status=` and live activity for the visit. GitHub logins also work. Repeating an owner replaces its earlier setting. The companion gorillas follow their owners' modes.

Clanking requires a comma-separated cave list: `lab` for EntropyLab, `bca` for B.C.A., `obl` for Ooga Booga Land, and `lf` for Lightning Factory. Cave IDs (`c11`, `c10`, `c1`, `c2`) and repository names (`oogaboogax/entropylab`, `oogaboogax/bananacertifiedaccounting`, `oogaboogax/oogaboogaland`, `oogaboogax/lightningfoundry`) also work. Historical Lightning Factory/Foundry names and `bananapayserver` resolve to LF. Unknown caves are ignored; a clank entry with no valid caves sleeps. Workers cycle through only their listed caves. `&ooga=` makes everyone sleep. In normal play, recent contributions to either `lightningfoundry` or `bananapayserver` send the Ooga and its Clanker to the Lightning Factory cave.

Example: five clanking owners, five chilling owners, and everyone else sleeping. w-s-bitcoin visits all three repositories, portlandhodl visits lab/OBL, DrNeski visits lab/LF, ottoz0r visits the lab, and 2140data visits OBL. Append this query to the built page's address:

```text
?debug=1&nosim=1&ooga=w-s-bitcoin:clank:lab,obl,lf&ooga=portlandhodl:clank:lab,obl&ooga=DrNeski:clank:lab,lf&ooga=ottoz0r:clank:lab&ooga=2140data:clank:obl&ooga=SaniExp:chill&ooga=MrHodlX:chill&ooga=Holo-Elfstone:chill&ooga=Tmmmemcee:chill&ooga=YellowBrokeIt:chill
```

B.C.A. seats two gorillas at its desks and stands a third at a wait spot until one frees. Three owners clanking only there show it:

```text
?debug=1&nosim=1&ooga=w-s-bitcoin:clank:bca&ooga=portlandhodl:clank:bca&ooga=DrNeski:clank:bca
```

In the hub, `?debug=1&character=gorilla-SaniExp` starts controlling SaniExp's gorilla. `clanker-SaniExp` is an equivalent selection, and both prefixes work with `solo=1`. A sleeping selected contributor is woken for this debug visit. Click the canvas to focus combat controls.

While controlling a gorilla, **Space** jumps immediately; press it again in the air for the optional second jump. Holding does not charge or repeat. Walk toward a nearby climbable wall or edge to mount it. On the wall, **W/S** climb up/down and **A/D** move sideways; combine them for diagonal climbing. Automatic mounting and dismounting preserve the camera's position; look and zoom remain available, and camera following resumes smoothly when you move again.

With `?debug=1&gorillamove=1` on a page that names no character (so no Ooga is driven), click a gorilla, then click its destination on the ground, a ledge or a wall. The selected gorilla stays highlighted and plans walking and climbing from its current position. Wall routes can move sideways or diagonally while keeping the gorilla facing the stone. Click another destination to redirect it; **Escape** deselects it. A marker and status show its progress, and a blocked climb stays in place for inspection. The former `climbers=1` flag is an alias for this mode.

With `?debug=1&nosim=1&status=chillin&gorillarage=1` and game combat enabled, click an awake gorilla (a page naming no character drives no Ooga) to start continuous rage. It targets eligible Oogas within 35 m without requiring banana hits, using the normal grab, drag, charge and throw sequence. Click another gorilla to switch; **Escape** stops it and releases any captive. Possession, health depletion, signing in or leaving the scene also stops it. This debug flag takes precedence over `gorillamove=1`; ordinary rage keeps its 60-second limit and only targets its agitators.

## Test

```sh
npm test
```

A headless Chrome suite over the DevTools protocol, a clean console required. Needs Node 22+ and Chrome (`CHROME` points at the binary off macOS). `npm run test:full` is the full gate.

## Build and deploy

```sh
npm run build
```

Writes `oogaboogaland.html`, one self-contained page with the content policy pinned to its hashes. After each merge to `rock`, CI publishes the newest one as [a download](https://github.com/OogaBoogaX/oogaboogaland/releases/download/built-page/oogaboogaland.html). The old GitHub Pages address, https://oogaboogax.github.io/oogaboogaland/, now redirects to https://oogabooga.land/.

For a smaller offline download, `npm run build:offline` also writes `untracked/offline/oogaboogaland-core.html` and `untracked/offline/lounge.roompack`. The core runs on its own. To visit the lounge across the bridge behind the casino bar, choose the matching pack at the plaque on the closed gate at the bridge head once per session. The regular `oogaboogaland.html` includes the same artwork and needs no pack.

Two Cloudflare Workers serve the same site with GitHub sign-in, the shared island and voice: https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev and https://oogabooga.land (production) deploy through GitHub Actions, both by hand; `docs/cloudflare-setup.md` covers the setup and local development with `wrangler dev`, and `docs/auth-and-presence.md` the sign-in flow.

### Deploying to Cloudflare

Deploy only through GitHub Actions, and keep Cloudflare's Git connection (Workers Builds) **off** on both Workers. Two deploy systems on the same push race each other. On 2026-10-03 the Git connection deployed a static-only build next to Actions and wiped staging's secrets, which took down sign-in and voice.

| Environment | URL | Deploys |
|---|---|---|
| Staging | https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev | by hand on any branch, to try a change before production: **Actions → Deploy OBL staging → Run workflow**. It stays until the next staging deploy. Ooga Chat's staging is a deploy of its own: **Deploy OC staging** |
| Production | https://oogabooga.land | A maintainer runs `npm run release:production` for a [routine release](docs/multiplayer-rollout.md#routine-production-releases) from `rock`, after [any required staging](docs/pull-requests.md#after-the-merge). |

Preview with `npm run release:production -- --dry-run`. The release command shows the changes and saved multiplayer settings. Entering the full commit SHA approves that revision on #1480, pins the profile and starts **Deploy OBL production**. For a cutover, drain or recovery, follow the [manual procedure](docs/multiplayer-rollout.md#release-profiles).

Each workflow builds the site (`npm run build:site`), runs the Worker's checks, applies D1 migrations and deploys with `wrangler.<env>.jsonc`. A deploy drops live connections for a moment, and players reconnect on their own.

Don't:
- connect a Git repository under a Worker's **Settings → Build**;
- use **Edit code**, quick edit or deploy buttons on these Workers in the dashboard;
- run a plain `wrangler deploy` without `--config wrangler.<env>.jsonc`.

After each deploy, from `worker/`:
1. `npx wrangler deployments list --config ../wrangler.<env>.jsonc` shows one new deploy for the run.
2. `npx wrangler secret list --config ../wrangler.<env>.jsonc` lists `GITHUB_CLIENT_SECRET` and `REALTIME_SECRET`.
3. `curl -s https://<host>/api/me` returns `{"player":null}`, not HTML.
4. Two players, one of them in a second browser or a private window, sign in with GitHub, see each other move, and hear each other after **Join voice**.

**Emergency deploy**, only when GitHub Actions is unavailable. Run it from an up-to-date checkout of `rock`, logged in with `npx wrangler login` as a member of the Cloudflare account:

```sh
cd worker
npm ci
npm run deploy:staging      # or: npm run deploy:production
```

The scripts build the site, apply D1 migrations and deploy with the right config. They ship whatever is checked out, so pull `rock` first, then run the checks above.

**If sign-in or voice breaks after a deploy**, `wrangler deployments list` shows what deployed. A deploy that didn't come from Actions means something else is deploying: disconnect it. Then set that environment's own secrets again from the shared password manager:

```sh
npx wrangler secret put GITHUB_CLIENT_SECRET --config ../wrangler.<env>.jsonc
npx wrangler secret put REALTIME_SECRET --config ../wrangler.<env>.jsonc
```

Secrets take effect at once, without a redeploy.
- **Lost secrets:** a lost OAuth secret is regenerated on its GitHub OAuth App. A lost Realtime App Secret means a new SFU app, whose App ID goes into `REALTIME_APP_ID`.
- **"GitHub did not answer"** means a missing or wrong `GITHUB_CLIENT_SECRET`.
- **"Voice unavailable"** means a missing `REALTIME_SECRET` or `REALTIME_APP_ID`.

Sign in with GitHub to play with a default Ooga. To publish a new custom Ooga, use your own public `<you>/ooga` repository. [Make your Ooga](docs/make-your-ooga.md) walks you through previewing the design in the studio, baking it and publishing updates. Click **2140data** on the island for a prompt that starts your agent on it.

## Privacy

No analytics. The island reads public feeds from mempool.space (falling back to Esplora), Coinbase and other price sources, the Oogatron stats worker, Timechain Index and EDM Sessions’ radio stream. Your browser can remember your donation name and message. With real donations enabled, [Feed the Oogas](docs/privacy.md#feed-the-oogas) also sends details to the payment service.

On the Cloudflare site, signing in with GitHub is optional. When you sign in, the site stores your GitHub ID, login, avatar URL, display name and session records. Signing out or letting a session expire ends that session. [Deleting your account](docs/auth-and-presence.md#signing-out-and-leaving) (`DELETE /api/me`) is a separate step. The GitHub token is used once and never stored. Donations can appear in the public feed even if you aren’t signed in. Tess’s pop-up is off for now. When enabled, a question Tess can’t answer locally is sent to Anthropic for Claude to answer and kept for 90 days with the answer and nothing that says who asked.

DSB Land additionally contacts public Bitcoin feeds and radio/media services; payment is always an explicit action in the visitor's wallet. Zuzu uses local mock replies and deterministic fallback and sends no conversations to an AI provider. Its provider-neutral backend is prepared but not deployed.

## License

Public domain under [The Ooga Booga License](LICENSE), a caveman-speak dedication with the meaning of The Unlicense.

Third-party music and code keep their own licences, and some artwork is reserved by its owner: see [CREDITS.md](CREDITS.md).

## Contributing

**Build whatever you imagine in [your own fork](CONTRIBUTING.md#build-in-your-own-fork).** Try a complete idea, play-test locally with friends and share what you learned. No proposal or PR is needed for that. Label previews as unofficial and use local stand-ins for live OBL services unless you have permission.

Want to improve the shared game? Tell your assistant what you noticed while playing. For example, "I got stuck trying to find the arcade. Help me make the directions clearer." Your assistant can check what's already in progress, suggest a small first change and handle the code. You can ask it to explain each step or just show you the result.

**Want to become a contributor?** A merged change, a bug report that gets fixed or an approved design all count, in any OogaBoogaX repository: see [who is a contributor](CONTRIBUTING.md#who-is-a-contributor).

See [CONTRIBUTING.md](CONTRIBUTING.md) for personal updates, small improvements you can send directly and changes that need a maintainer's written approval on an issue before submission to OBL, including a draft PR.

Start with [AGENTS.md](AGENTS.md) for engine patterns, required checks and links to the module map and contributor guides. The [docs front page](docs/README.md) lists every guide, grouped by who it's for.

For a new project cave or independently hosted land, use the [connection contract](docs/cave-connections.md) and [submission template](docs/templates/cave-connection.md). Map in ₿IFRÖST (also at `/bifrost`) lists the other lands and the independent sites, and the island's Map links each project cave's repository. External sites open in the same tab without transferring OBL account, inventory or voice data; browser Back returns to OBL.

**Finish the change in your personal fork.** Coordinate on the issue, keep
work in progress on your own branch and run the local checks there. When
the change or agreed stage is complete, open [one draft PR](CONTRIBUTING.md#one-change-one-pr)
from your fork to OBL's `rock`. Use the draft for final checks and coordination.
Follow the [review checklist](docs/pull-requests.md#before-you-mark-it-ready)
before selecting **Ready for review**.

## DSB Land

Reached on foot through **₿IFRÖST** beyond the north pass. Walk through the DSB window in its chamber. To come home, use the **DSB Dialer** beside the upright gate and walk back through it into ₿IFRÖST.

Inside: a river boat and the **Bitcoin coaster** (ride on the live price), the **Meme Shop** (demo tokens for snacks and tomatoes), and **NodeRunner TV**, whose radio takes song requests paid over Lightning from your own wallet. **Turtle view** shows the whole land. A direct visit is `?scene=dsb`.

On the Chora beach at **Apollo’s Cove**, use **Space** or the on-screen prompt to try the fruit carts and bars. Take a free lounger for a drink delivery, or stand up to cancel. Hit the beach ball again as it falls to keep it in the air.

In the Chora's lower row, **Free Puppies Rescue** (VAC 1) has six puppies waiting to be adopted by signed-in visitors for their own Ooga, one dog a login: **Space** at the dog houses or a tap on a puppy, or on any of the hundreds of strays roaming DSB Land, opens the adoption. The dog follows its Ooga everywhere, flies along on a jetpack of its own when its Ooga does, lands and stays on a roof with it, eats a banana from the pile when tapped hungry, and poop, its own or the strays', is scooped with a tap.

On the beach in the Chora's lower row, **Free Hardware Wallets** (VAC 2) gives away ClownCard, Rektdger, BrickBox02, Passpoor, Jaded and SeedSnitcher devices from its vending machine (**Space** at it, or a tap). Click or tap the ground to set a carried one down, **Y** or the **Throw** button to throw it.

### Olympus Bellyflop Classic

Walk out of the Portara and turn right. The turquoise **Olympus Slide** sign stands over the boarding pad beside the gate, with the tower behind it. The slide is also on the map. Step onto the pad and press **Space** or tap **Ride Slide**. Your Ooga walks onto the lift, which rises straight to the top. The last dive drops between two harbour houses and launches you over the quay. Tapping the sign from further away points you to the pad.

Tap **Skip lift** or press **Enter** to go straight to the plunge. Reduced motion skips the lift automatically. Leaving the lift puts you back at the pad. Watch friends race down the chute, launch over the harbour and splash down. The ambulance brings them round to the DJ booth.

Hold **W**, **↑** or push the left stick forward for turbo. The 495-metre ride takes about 13 seconds at full turbo, starting with a first-person plunge from 94 metres above the bay.

The camera pulls back at launch. You have ten seconds to do tricks. Hold forward or back to flip, left or right to twist, or a diagonal for a corkscrew. Every completed move earns points. Mix directions and combine axes for a 10/10.

After the belly flop, the ambulance boat scoops you up and launches you onto the beach. You bounce off the sand and land in front of the Noderunner DJ booth with the radio on your left. Check your score, tricks and flight distance, then choose **Ride Again** or **Continue Exploring**. **Escape** or **Exit ride** returns you there early.

Choose **Continue Exploring** and **Join the Dance** to dance with friends. The DJ, lights and dancers share a beat even if your radio is muted. Move or jump to leave the dance.

### Zuzu

Zuzu is DSB Land's physical black cat. Approach her and choose **Talk to Zuzu** for a compact free-form conversation panel. Replies are currently clearly labelled local mocks, with deterministic fallback; no real AI provider is connected. Conversation history resets when leaving DSB. The provider-neutral backend foundation is documented in [server/zuzu/README.md](server/zuzu/README.md); it is not deployed or bundled into the game.
