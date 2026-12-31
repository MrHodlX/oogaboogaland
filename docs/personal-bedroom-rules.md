# Personal bedroom customization rules

Your bedroom is yours to decorate, just as your Ooga is yours to design.
The island supplies the room, its boundaries and its shared rules. You supply
the look inside it. These rules apply to bedrooms in HQ and B1, regardless of
who owns them.

## What you can do today

- Claim an eligible bedroom in the game. Follow the [room guide](character-repos.md#main-room)
  to claim it, publish supported room settings from your own `ooga` repository
  or use the in-game editor. No OBL pull request or maintainer approval is
  needed for a valid change to your own room using existing options.
- Change the decor, supported furnishings, their placement, lighting and
  architectural appearance using the options the game already provides.
  Preview the design before confirming it.
- Keep your room designs in your own account's library. A design follows your
  account when you move or swap bedrooms. It does not create another room or
  give you the right to claim someone's door.

On a Worker with personal artwork enabled, you can publish validated custom
interior data for up to two variations from your own Ooga repository and
choose one in My Room, including in the former fixed bedrooms. Use the [interior format and checker](personal-room-format.md).
Once supported on the island, every custom room can include a
[resting spot for its owner's walking pet](personal-room-format.md#pet-resting-spot)
without asking permission.
Your builder stays in your repository; only the validated data is read.
Do not add the artwork reference on an older or disabled Worker.

## Keep the existing footprint

**A custom interior must fit entirely inside the bedroom assigned to its
owner. It cannot make the room bigger.** The standard HQ bedroom shell is
7.5 m wide, 9 m deep and 4.25 m high. The actual island-provided room
boundary takes priority, including differences in entrances and partitions.

- Keep all room geometry inside that boundary. Check the actual transformed
  mesh, not just the dimensions written in its file. Collision shapes,
  furniture, decoration and every animated position must also stay inside.
  Rock hidden behind a wall is no exception; trim it to the room.
- Keep the original floor level, ceiling, room walls, entrance, window and
  passage boundaries. No excavating a deeper pool, raising the ceiling,
  extending the corridor, adding a hidden chamber or intruding into a
  neighboring bedroom. A private preview can use **View height** to look
  underneath a custom ceiling. The cutaway changes only how you look at
  the room; the complete roof and other geometry must still pass validation.
  For offline previews, put `--cutaway-height 3.25` before the normal
  `scripts/interior-preview.mjs` arguments to capture a view beneath the
  ceiling. Omit it to draw the complete artwork.
  A pool can sit within the room without changing the floor or shared terrain.
- Leave the doorway, passage, window controls and safe walking and exit paths
  clear. Do not put custom objects or collision shapes in the passage or
  outside the assigned bedroom. OBL alone controls the shared entrance,
  door, locks, windows and partitions; supported appearance settings remain
  available.
- A design that fits one room may need adjustment to fit another. Check the
  actual destination before activation or a move. Do not resize the room,
  silently stretch the design or move the owner to make it fit.

The visual design must never enlarge the area a player can walk in, enter
from, interact with or see into. OBL validates and owns collision, access,
player movement, seating and bed behavior.

## Publish the design, not a private game engine

The goal is to let people publish their own custom bedrooms as data, just as
they publish [their own Oogas](character-repos.md). A shared reader must be
reviewed and deployed before it can accept a new kind of room data.

- Keep room art, source and optional builders in the owner's own repository.
  The game reads only explicitly supported, validated data. No executable
  personal code, remote asset URLs, embedded web pages or other external
  requests. Builders run on the owner's side, not in visitors' games.
- Use bounded geometry and self-contained images. File size, decoded mesh
  and image sizes, performance and behavior budgets belong to the shared
  format. A small room manifest can refer to a separately bounded asset
  when supported. Prototype limits are not publishing limits.
- Use existing interactions where possible. A purely decorative motion or
  local-only effect, such as feeding a fish on your own screen, is appropriate
  once the shared format explicitly supports it. Respect reduced motion.
  Do not invent new shared actions, network messages, storage, movement
  abilities, combat behavior, rewards, media sharing or payment flows
  inside a room asset. Those need a separate OBL proposal.
- The shared game decides who may enter, see, hear and interact in a room.
  Custom geometry cannot grant access, let a player bypass a lock, expose
  private information, move another player or affect people in another room.
  Follow the [contribution](../CONTRIBUTING.md) and [privacy](privacy.md)
  rules for content, artwork, attribution and promotion.

## Preserve the owner's choices

A published layout belongs to the verified owner, not to its door. Keep its
name and source separate from the live room assignment. Publishing a new
layout must not overwrite an existing private layout, change the active
choice without confirmation or replace protected originals. The current
library allows three designs. Private copies stay until the owner frees a
slot. When Home and two custom designs fill the library, an inactive
protected original returns under its saved name as soon as a slot opens.

If a design fails validation, cannot fit or cannot be loaded, preserve the
last valid design and give the owner a clear repair path. Use the ordinary
bedroom fallback if no valid custom design is available. Validate all
assets and placements against the same room boundary in the reader, preview
and live game.

## When to ask first

Personal design updates within a deployed, supported format need no approval.
Try new formats or interactions [in your own fork](../CONTRIBUTING.md#build-in-your-own-fork)
and keep experiments out of the live room manifest. For new shared capabilities
or island features, describe what other rooms could use and get a maintainer's
written agreement on an issue before submitting the change to OBL.
