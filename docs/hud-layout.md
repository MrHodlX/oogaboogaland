# HUD layout

The character studio uses the shared rail even on old links. Its picker sits beside Menu, so the
equipment row wraps around both. Menu offers Sound, Controls and Return to pad, plus account
actions when the studio is served with sign-in. Pose, Test scene, Camera & play and Appearance scroll on the left. Narrow screens open just Pose by default.

The game, the studio and browser regression checks use the same layout.

The shared Menu offers [Ooga+](ooga-plus.md#my-ooga) above the account row when
the island enables it for a signed-in player. The [dialog layout](../src/ooga-plus.css)
keeps the close button above the scrolling details in short windows. Closing the
dialog clears private dates.
When profile dates are available, the owner previews the line in this dialog,
checks or clears **Show Ooga+ membership on my profile** and selects **Save preference**.
The public line sits below the name, separate from the bio and earned badges.
Optional private hosting details use the same scrolling panel. A stop or reset
deadline clears old usage without interrupting a change to profile visibility.

At startup the jungle curtain covers restored windows, notices and account prompts.
The donation link and sign-in or X linking results open their dialogs once the curtain has lifted.
If loading fails, the visitor can still retry or reload.
The bridge preparation screen also hides panels during an island rebuild.

A linked player in island voice sees the newest eligible stream invitation. Arrows cycle through
other invitations in place. Select the host to see the title and **Not now**, or **Join** to listen.

## What goes where

- **Top left**: the equipment row (the driven Ooga's face first, a square with the face in its middle, which
  opens its Character Profile (signed out: the visitor's own read-only, or a first visit's welcome with the default
  Ooga; `profile-island.js`); on a touch screen the carry/combat target; then the jetpack and one square weapon button).
  The button shows the Ooga's own melee item or the rifle. The tiny magazine shows the same bananas as the held AK.
  The number in the upper-right corner gives the exact rounds left. Tap or click to switch. Holding the mouse on the
  icon fires the rifle or winds up a swing. In the Hub, release to strike and repeat to chain three cuts. The matching square beside the rifle shows one or two spare magazines, fullest
  first, with a round count for each. Tap it to swap in the fullest spare.
  The row sits beside the rail when it fits and under it when it doesn't (all of it where not even its first two buttons fit). Where the place has its own strip of buttons (its
  views, a game's buttons), the strip follows it on the same row, or goes under it. The title, the zone line, the clock
  and the block height are gone from the screen; the menu says where the visitor is and when. No shade runs behind
  the buttons: the view goes up to the screen's top edge. The buttons stand one small gap (6px, style.css `--ui-gap`)
  in from the screen's top and sides. They are as tall as the
  rail's buttons on every screen (hud.js `fitControls`). The face and the
  touch screen's target, which switches between carry and combat, show only where the player can switch: not in a game with no Ooga to walk (Drop, Orbit, Mine, the hall's
  machines and cabinets), while a game keeps the Ooga in combat (the ghost hunt), or at a card table; Cloud Hopper keeps
  it.
- **Character Profile** opens on narrow screens with your name, GitHub handle and **Edit Profile**
  under your 3D Ooga. Pet controls, My Room, badges and moderation follow when available.
  **Edit Profile** opens the editor in the same panel. Save returns to the overview. Back or Escape
  asks before discarding edits. On wider screens the editor stays beside your Ooga.
  The editor shows display name and bio first. Sayings, Accounts & links and Bitcoin tips
  expand independently. Once you edit a field, the actions stay
  in reach as you scroll the form. **Review errors** opens the first section that needs attention and
  focuses the field.
- **Another player's profile** links to GitHub beside their name. **Their room** shows their
  public room number when they have one. On the main island, **Show on map** opens the room's
  HQ or B1 floor plan and highlights the room without moving you or granting entry. Below the bio, the action to give or revoke access to
  your own room sits with voice and duel controls. Each appears when available. Links, Bitcoin
  tips and Sayings expand independently. Links and tips start open on wider screens. Copy and QR
  are separate actions. The local appearance setting follows the player's collection, before moderation.
- **Top centre** starts level with the rail, inside the safe area. Music or Room controls comes first.
  Selecting another Ooga shows their portrait, name and Profile above the microphone note, even when
  they're offline. Zap sats appears beside Profile when they publish a valid Bitcoin tip address.
  Live players also have a speaker button to mute them for yourself, a volume slider shared with
  their profile and Duel where available. On touch and narrow screens, the speaker, slider and
  percentage stay together below the actions. Pet control follows the microphone note. Duel invitations
  and fights without a selected Ooga stay below both. The QR dialog
  keeps the payment choices above the code and the address below it, even in short windows.
  On phones the labelled actions sit below the name and close button. Each line centres where it fits
  between equipment and rail or drops under the controls. On touch screens the optional corner map
  stays below the visible actions. The folded action leaves room for the drawer.
  Opening Room controls covers the muted reminder until the card folds again.
  The rail still shows the mic state. Other voice notices stay visible below the card.
  Inside a room with screen sharing, the personal volume slider stays visible in both views.
  Hosts and guests can use fullscreen from the bar without opening a room card.
- **Temporary messages** share a stack at the bottom centre. The newest message pushes older ones up. The stack
  fits ten lines of text or half the visible screen height, whichever is smaller. Wrapped lines count separately.
  Timed hints and dropout notices share this space with gameplay and Commons messages. If a new entry
  needs more room, the oldest entries leave first. Reload and character setup prompts stay separate.
  In Valhodl, where the menu runs along the foot of the view with a mouse, the stack stands over that menu and the
  boat's hull.
- **Top right**, the rail, left to right:
  - **End game** during an arcade game, for the player only. The confirmation uses the game’s carved
    name and artwork, explains the effect on other players, and focuses **Keep playing** in gold. The dark stone
    **End game** button confirms the exit.
  - Sign in, a primary button as tall as the others, shown only while signed out where the page has a backend;
    on a phone (720px or narrower) its icon alone
  - a live player's microphone: grey before voice, where a press joins it, then green while open, filling with their
    voice, and red and crossed while muted, where a press mutes or unmutes it. A desktop without touch also has the mic
    note in the middle of the top: Join voice, a button too (not over an arcade game), then whether the mic is muted
  - during pet control, Dismount or Return to Ooga below the microphone note, with the P shortcut on desktop
  - the bell, with every notification (`docs/review-notices.md`); signed out it shows too, and its list says what signing
    in brings, with Sign in where the page can
  - Menu, which includes Map where destinations are available
- **Map** lets you preview HQ, B1 or Disc on the main island. **Recenter** returns to your floor.
  The corner radar follows your Ooga regardless of the floor you preview.
- **Touch minimap** shows just the round radar, aligned with Menu’s right edge. It shrinks to fit above
  Jump when combat or the drawer lifts the controls. Tap it to open the full map. The controls beside
  the Corner minimap switch change the radar’s range independently of the full map.
- **New notifications**, on a desktop (wider than 720px, with a mouse), pop up under the rail as cards in its glass,
  newest on top, at most three: whatever the bell would list (someone signing in or out, a run of new lines in The
  Commons, a review of the visitor's pull request). Each goes after six seconds, or stays while the pointer rests on
  the cards; a click opens it as its row under the bell would, × puts the card away and leaves it unread there, and
  opening the bell puts every card away. The bell stays the place for what was missed. The "… is online" line that
  would otherwise appear in the bottom stack stays off it when there is a card. Phones and tablets have no cards.
- **The menu**, under its button. Its header names the place, carved in the island's letters as the panels' titles
  are, and gives the time and block height. Below that it lists:
  - Map, which in ₿IFRÖST also lists the other lands and the independent sites
  - Controls
  - Sound
  - the panels (Bananas, Contributing Oogas, Online Oogas, The Commons, Ooga Chat), each with its pixel icon, its
    name, a line on what it holds and its unread count, the panels that are up lit and, signed out, the ones that need a
    sign-in greyed out. The Ember Den's own panel comes first among them, in the Ember Den. Choosing one opens it
    and puts the menu away. In the Ember Den's table view, where the panels lie under the table, they are left out.
  - Leave, where the place still has its banner Leave, pressing it, named for where it goes. Every portal and
    doorway is walked through, so there is none on the island and its lands, in ₿IFRÖST, DSB Land, the Ember Den or
    Ooga Arcade (each scene's `wayOut` returns null). A game keeps its Leave, back to where it was opened; a walked
    place that still has a banner Leave gives directions rather than moving the Ooga. The banner's own Leave is kept
    out of sight.
  - the account: who is signed in, with Sign out, or Sign in with GitHub

  Map, Controls and Sound share a shortcut row. Each opens directly from its button. Unavailable panel rows explain the sign-in requirement in place. Escape, × or a press outside closes it.
  The menu names a game with no zone line of its own (Ooga Drop, Orbit, Mine, Block Frenzy) by its title card.
- **Shared controls.** The footer stays on Ooga Chat whenever that panel is visible. Otherwise, Online Oogas
  and Contributing Oogas share it. The window with the lower visible bottom edge gets the footer, with the
  frontmost winning a tie. On phones, the expanded Ooga Chat drawer keeps the footer above the keyboard
  while you type in Room chat. The smile opens reactions for the active voice session. Public voice reserves
  space for Mute/Unmute, the microphone picker and Join/Leave voice.
  In a hosted chat, Menu’s Mic shortcut opens the same picker. Listeners can ask to speak or cancel, speakers can
  mute or switch to Listen only, and a host can end the chat or hand it to a co-host before leaving.
  If a profile fails to load, the selected handle stays visible alongside the player's voice controls.
  Unavailable actions stay disabled, including when signed out on a hosted island. The Commons and Room chat
  keep their own composer buttons. Sign in and Sign out live in Menu.
- **Panel windows** open from Menu. Choosing a panel clears its unread count. It opens in the
  drawer while the drawer is down, else in a window of its own a step down and left of the window in front, the same
  size, so several panels can be up at once; the menu opens the next. A row whose panel is
  up brings its window to the front, and a notification opens its panel the same way. Each panel keeps its carved
  title, with an × after it that closes its window alone, in place of a phone's lower button; a window stays up until
  then, or until Escape closes the window in front. A closed window keeps its place and size, and its panel opens there
  again; the windows are remembered in this browser. A window moves by its title row, anywhere on the screen but never
  past its edge or over the buttons at the top, and resizes from its edges and, diagonally, its corners, with no marks
  on any. Each lights orange on the mainland and green elsewhere when focused, pointed at or dragged.
  Only the × answers the pointer where a resize handle overlaps it. On a phone the panels share one bottom
  drawer, resized only from its top edge, which carries a small pull bar. A window or the drawer goes up no
  further than leaves the same gap under the buttons as above them, to the screen's top.
  On phones the default Online Oogas drawer makes room for your row and the first other player's link above
  the voice footer. On short screens the movement and action controls step aside while that drawer is open.
- **The poker seat's panel** (the players, the board and, on the visitor's turn, the betting panel under them) is a
  window too wherever the two stand as one (wider than 560px and taller than 520px, outside the Table view): its
  Players heading (or a watched table's name) or its bare glass moves both together, kept on the screen and under the
  buttons, remembered in this browser, and let go near where it stands by default it goes back there; its edges and
  corners resize it with the windows' green lines, the top and bottom the players list's height, the sides its width.
- **The Ember Den's table view** (the 2D table, seated or watching) covers the screen, the rail standing over it with
  only the bell and the menu (the panels lie under the table, so their button stands aside). The table's own buttons
  are in the menu instead, above Map, while the table view is up (the scene's `menuItems`, game-menu.js): seated, Hand
  history, Options, and the 3D view and the 2D table side by side in one row, the one shown marked; watching, Table
  tools, Emote (its emotes open under the rail) and Walk the floor. The table's title starts on the rail's row and
  leaves the rail its corner.
- **DSB Land's arrival card** stands in the middle under the rail's row, as wide as its lines, and the menu opens over
  it.
- **The bottom** keeps only what is pressed: the Space action, and on a touch screen the move stick. A drag
  looks, so where an Ooga is driven there is no look stick: the Space action (JUMP and the rest) stands centred in its
  place under the right thumb. Shoot! or Hit! stands under it in carry and combat, the pair centred on the same middle (dark
  glass, jump edged in amber and an attack in red, filled while pressed), the weapon in hand held to fire or wind up (the
  club taken out when nothing is in hand; Cloud Hopper's hook first while it holds one), shown only where the weapon
  button is. A driven gorilla has Beat chest in the same spot outside gorilla-combat games; in those games the touch button is hidden and C still works. Lifting another finger leaves the attack held. In the Hub, release Hit! for each cut. In Valhodl, Hit! uses the weapon selected in the yard
  or the halls. Both buttons rise with the stick over an open drawer. Ooga Orbit and
  Ooga Drop keep the right stick, which flies them. Where a drag looks, the move stick grows while it is held and comes to a
  thumb that lands on the view in its corner, the lower left, until the lift (`--stick-grow` in style.css is how much it
  grows). The resting ring sets the distance for walking and running. The larger ring gives visual feedback while held.
  The constants at the top of controls.js and interact.js tune walking and looking. The stick and view ask Safari to
  leave a press at the edge with the game. A ring (`#look-mark`) follows the thumb that
  turns the view, and a drag that starts on JUMP, Hit! or Shoot! turns it too, the button still held. Held at the screen's
  side, a looking thumb goes on turning the view that way, faster the nearer the side, until it slides back or lifts
  (`TURN_PX`, `TURN_FULL` in controls.js). **Look around by** in Controls keeps swiping as the default and the
  choice in this browser (localStorage `ooga-look-stick`). With Joystick,
  the thumb can come down anywhere it can swipe, buttons included. The ring stays there, its knob shows the push, and the
  view turns that way until the thumb is back at the middle or lifts (`STICK_PX` in controls.js, `PUSH_RATE` and
  `PUSH_TILT` in interact.js). Separated thumbs can start walking and looking together. To pinch across
  the move corner, start with two fingers close together. Away from that corner, start a pinch at any width.
  A lost button lift releases the drag and attack when the touch list shows that thumb has gone. If the lift went
  unheard entirely, the next press can take over. The other thumb can keep walking.

## Ooga Arcade

**Games** opens the floor guide. Each listing marks a destination, with a pointer to the
stairs for a game on the other level. With live play available the main menu also opens
the guide from other places. Live rows show the machine and the player's public name.
In the hall, **Find** marks that machine. Walk up to see its moving parts or the playfield
on the cabinet glass. The visitor keeps control of the camera. A wide retro view fits
the glass to the full height, with controls in the side margins. An upright phone fits
the board to the width. Nearby Oogas stay in their actual positions in the hall.
Immersive games keep their own camera. The midway HUD shows the next star and marks the previous release
on a timing meter. The practice switch slows solo games and leaves scores and tickets unchanged.

Most results reuse the game's title art. Midway and retro games replace the in-play counters with the final
score, stars and ticket balance. Air Hockey puts each score under its player and omits ticket awards in a duel.
The wheel shows its net payout in place while the player stays in the hall. Cloud Hopper shows level times
and Block Frenzy shows team standings. Ghost Hunt keeps its custom victory and defeat banners and shows
the hunters' podium only after a win.

## The look

The island and Ooga Chat share dark glass, a thin border and system lettering through the tokens in
`src/native.css`. Use those tokens for new controls. The placement of Menu, the equipment row and the
drawer lives in `src/style.css`. The panel titles and Feed the Oogas keep their carved lettering.

The island, World Map and standalone Ooga Chat share the SVG dropdown triangle in `src/native.css`.
[Single-choice dropdowns](dropdowns.md) use Contributing Oogas' **Sort by** field and keyboard focus.
Browsers that support customizable selects also share the option list, with 44px touch targets.
Other browsers use the system picker. The triangle points up while a section is expanded or the browser reports the picker
as `:open`. It points down again on dismissal, even if the selection stays the same. In forced
colors mode the browser supplies the select arrow.

On the mainland, the controls and controller guides, Tess's choices, map, donation and setup dialogs,
voice picker and interaction prompts use the same glass, text and button states as the rail. Lagoon teal identifies
selected tools, tabs, enabled settings and slider levels. Green still signals presence, a live microphone
or success. Primary buttons use the orange gradient from Feed the Oogas. Highlighted borders and focus rings
use its deeper orange. The Ember Den keeps gold for primary buttons and focus rings and green for selections.
The chalkboard keeps its wooden frame, tool ledge and lettering. The donation screen, board art and character
portraits keep their own artwork.

Standalone [Ooga Chat](ooga-chat-app.md) keeps its near-black page and the shared glass. Its waveform purple
(`#b18aff`) marks primary actions, keyboard focus, selections and slider levels. The island's Ooga Chat panel
keeps the island colours. The purple waveform sits directly on the glass in Menu, the panel heading
and Online Oogas. Press it beside an island player to preview their hosted chat, including when
they're listening. Your own waveform brings your chat back into view.

On small screens the chalkboard reserves room for tools before fitting its 8 by 5 canvas. In phone landscape
the tools sit beside it. The controller editor scrolls between its header and footer. On narrow portrait screens, both pages keep the live controller diagram. Button mapping also shows the layout picker.
On touch screens and in small windows the full map's compass turns inside the orientation button,
keeping the map clear as visitors pan and zoom. The corner radar keeps its own compass.
The map tabs stay in reach as the panel scrolls. A gold stripe marks the one expanded row in the visible list.
Details open below the row without resizing the map. If they would be cut off, the list scrolls just enough
to reveal them while keeping the row below the tabs. Selecting bare ground or a marker can expand the mainland phone sheet.
In short landscape windows the list sits beside the map
with the switches below the map.

Trying to take control of someone else's Ooga or gorilla leaves the visitor's own character in place.
The ownership refusal stays silent (`net.unsaid`). Every other refusal is still said.

## Menu reference

Use the live menus from the top-right menu button. They exercise the same markup that players use.
[Building a menu](adding-things.md#a-pop-up-or-menu) covers the shared classes.

| Open | Compare |
| --- | --- |
| Sound | Game sound switch, close button, labelled sliders, changing values and reset |
| Controls | Selected mode, the Touch tab's choice of Swiping or Joystick, keyboard focus and touch targets |
| Map | Selected tools, long labels and the narrow layout |
| HQ room card | Fold and reopen above a voice notice and without one. Switch doors and floors. Check personal screen volume as a guest and owner, and the owner's audience count and Stop sharing in both views. |

For an authorized play-test use the built page at 1280px wide, 390×844 and in short landscape.
Try an isolated action, a second action appearing and disappearing,
wrapped equipment, the drawer, long labels and a keyboard or touch dismissal. Check that only visible
actions take space and that focus and the last control stay reachable. Record unplayed cases in the PR.
The runner uses the same HUD for regular visits, the room banner, the shared footer and the studio.

## Files

- `src/js/game-menu.js` builds the panel list, routes scene actions and manages focus.
- `src/js/hud.js` places the equipment and scene controls with `fitControls` and measures their lower edge.
- `src/js/sheet.js` owns the windows, unread counts and saved layout. Opening a panel from Menu marks it viewed.
- `src/js/sound-panel.js` opens the mixer below Menu.
- a scene's optional `menuItems()` (game-menu.js): items of its own the menu lists above Map, each `{ label, pressed,
  pair, take }`; the Ember Den's table view (`scene-poker.js`) is the one so far

## Not yet done

- The games' own HUDs, title cards and dialogs keep their wood. Only what reads the shared tokens has turned to glass.
- Escape does not open the menu.
