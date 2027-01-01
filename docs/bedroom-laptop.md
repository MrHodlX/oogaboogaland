# Bedroom laptop and projector

The [production approval](https://github.com/OogaBoogaX/oogaboogaland/issues/1796#issuecomment-8054765853) covers w-s-bitcoin’s HQ 2 study. From HQ or the basement, open **Room controls** and choose **Share screen**. Select a tab in the browser picker and include audio to let people hear it through the open door. Anyone admitted can watch. A door that’s unlocked or held open can admit anyone. Players nearby can hear shared audio through an open door or window. System audio may include other apps. **Turn projector on** moves the picture and sound to the wall. Control the content in the original tab. The audience counts and **Stop sharing** stay visible when you close the card. Stop sharing before opening the room editor.

Production allows screen sharing only. The island checks the owner’s numeric account, the exact door, the active study and the owner’s HQ or basement presence. It checks admission for players inside the study. A move never transfers access. Remove `BEDROOM_HQ2_MEDIA` from the production Worker to disable sharing. Other rooms and staging have no access.

The relay carries up to four video viewers plus four audio-only listeners in production. Eligible viewers and listeners keep their places. Moving between the room and the hall requires space in the new audience. A fifth admitted viewer sees a full notice. When a place opens, the next eligible subscriber receives the stream. The host sends no pictures without viewers and no audio without an audience. The island uses its existing socket, with no new service or recording. At ten pictures and about twelve audio packets a second, one continuous hour adds about 79,200 incoming packets before control traffic. [Cloudflare counts](https://developers.cloudflare.com/durable-objects/platform/pricing/) twenty incoming messages per billed request. An active relay also keeps the island awake and rechecks publication every five seconds.

## Session boundaries

The HQ 2 grant and explicit loopback preview keep their own policies. An Ooga+
membership alone cannot enable a desk. The relay has a small shared capacity for
pending and active grants. A full relay refuses a new start and leaves current shares alone.
Each share has its own projector, audience, frame limits and publication checks.

The island checks the live claim, owner, door and active design. Moving or swapping
the room, changing its active layout, losing the claim or going to sleep ends that owner's
share. Renaming or copying Home for the first time and deleting an earlier design
keep the same study and share. A closed window cuts off the listeners outside it. Other admitted viewers keep
their places. A player follows one desk at a time. The owner keeps their controls across
both HQ floors, and visitors follow their room or the nearest desk on their floor.
An HQ 2 owner visiting another owner's Ooga+ study follows that study until
they leave, unless they are still capturing from HQ 2, even with no viewers.

Release the Worker, page and audio worklet together. Drain sharing before a rollout
or rollback and reload older tabs. Older controls cannot open a new share on an
updated Worker. An updated page ignores replies without its visit number. Resume
requires a new publication check and a fresh generation for pictures and audio.

## Ooga+ screen pilot

This [separate pilot](ooga-plus.md#screen-hosting) is disabled outside offline
fixtures. Only the active study preset can use its existing laptop and projector.
Custom art and player-built TVs cannot enable media. The idle picture returns
when sharing ends.

1. Stand inside your own study. Open **Room controls → Share screen**. The island
   checks for Ooga+ or Team access and shows your remaining time, data and reset.
2. Hide notifications and check other apps’ sound. Select **Choose screen** and
   pick a tab, window or display. Cancelling spends nothing. The island checks
   access and capacity again, including whether you're already broadcasting.
3. Check the audience count on the bar. Use **Turn projector on** during a share
   to move it to the wall. Anyone admitted inside can watch and hear for free.
   An unlocked or open door or an open window can admit anyone. The hall and window carry no sound. Guests can
   mute, adjust volume or leave without affecting anyone else.
4. Use **Stop sharing** or the browser's stop control. Leaving your study, losing
   admission, changing designs, sleeping or disconnecting ends the share.
   Sharing also ends after a minute without delivery to a viewer. After
   reconnecting or letting the picker expire, check your allowance and choose again.

The walkthrough below describes the original pilot, including its nearby sound
and brief network recovery.

## Local setup

Use the integrated Personal Bedrooms build (#1778, #1781, #1780, #1779 and #1783), including bedroom migrations 0048–0053 and 0055. Live controls use the island’s bedroom admission service from #1781.

1. Stage the local site with `BEDROOM_LAPTOP_OWNER=95375789 npm run build:site`. Worker builds include the same-origin audio worklet. This option also permits the YouTube frame on the local site.
2. Use the local Worker with `ENVIRONMENT=local`, a loopback HTTP `SITE_ORIGIN`, character repositories, bedroom access, privacy, interiors and editor enabled. Set `BEDROOM_LAPTOP_OWNER` to the same numeric GitHub ID on the Worker. The example selects w-s-bitcoin.
3. Publish the ordinary `writing-desk` preset in the owner's verified room. The [HQ 2 example](https://github.com/w-s-bitcoin/ooga/blob/46317a1/main-room/room.json) uses cedar and amber. No custom script, link or account identifier belongs in the layout. The local editor keeps its study default for saved desks even when the active design uses a console.
4. Sign in and enter the room. Open **Room controls** and use **Laptop & projector** to paste a YouTube URL or choose **Share screen**. Stop the current source before switching. The editor shows the idle laptop and moves it with the worktop.

### HQ 2 furnishings

The [repository preset](character-repos.md#main-room) can select the study independently of media access. Without access, the projector shows the idle sunset, retracts while the owner sleeps and returns on waking. No audience, playback or capture controls are available. The pilot owner’s compatible writing desk still defaults to the study when the choice is omitted. A low walnut table holds the laptop in the window corner. Both beanbags sit against the north wall, facing the projector screen.

Approach either empty bag from the front and choose **Sit**. You keep your current view. Scroll or pinch in to watch the projector in first person and back out to orbit in carry or shoulder view in combat. Press **X** to switch between carry and combat while seated. In carry, drag to look around with the pointer free. Combat captures the mouse and shows a small dot. Standing keeps the view you chose. Switching tabs keeps your seat while you stay connected and the room still grants it.

Sitting keeps the laptop open. The Ooga settles against the raised back of the bag with short legs up on the cushion or longer legs hanging over the rim. Both hands relax. Weapons and the removable jetpack lean against the stone wall, and the jetpack button hides until you stand. In first person you face the screen and can turn 60° each way from the seat’s forward direction, look 30° up and 35° down. The view stays level and stops with the head. The shoulders turn slightly while the elbows bend to keep both open hands resting on the raised sides of the cushion. Other players see the same turn. Standing returns the gear.

The narrow study rug runs beneath the pull-down screen, opposite the beanbags. The owner’s active companion settles on it while the owner is inside and follows again on exit. The crocodile lies lengthwise facing the door. It lifts its head to follow nearby visitors inside the room and lunges forward with one quick snap if someone crowds its snout. This is a visual warning with no damage. It ignores its owner, settles again when visitors back away and stands before following its owner out. Direct pet control still takes priority.

**Hide pet** sends the companion home. In a study it rests on the same rug, even after you move the rug. A crocodile sent home lies facing the door and stays quiet around visitors. A custom interior can give a walking pet its own [resting spot](personal-room-format.md#pet-resting-spot). Without a suitable spot or study rug, the pet rests in the middle of the room.

The rust beanbag nearest the laptop also keeps the lower bed’s rest ID and the owner’s home assignment. Approach from the table side for **Sleep**. The owner’s Ooga sleeps in the same reclined position with eyes closed, without changing sides. The returning NPC takes priority over a visitor sitting there. Sleep ends playback, closes the lid and retracts the screen. Waking opens the laptop with its idle picture.

The west wall north of the entrance has a shallow inset fireplace with softened coal sounds. The window stays bare. The room omits the upper bunk, dresser, drawers, rocker, candle, torch, sign and lanterns. Visitors see both beanbags and the same sleeping position even while signed out. Sitting and sleeping controls require an interactive room. A published study reserves the projector wall for the screen, so it omits framed art and excludes lights or switches at `side` and `near`. The ordinary layout keeps its painting. The editor checks moves against both sets of furniture. If an existing position does not fit the study, that piece uses its study default while the ordinary layout keeps its saved position. Undo restores that saved position too, even after a reset and another save. The editor checks the finished arrangement and rejects it if a piece outside the draft would move. When a repository update or move needs repair, the editor shows the ordinary room so you can adjust hidden pieces such as the cabinet without restoring the whole layout.

Keep the required welcome text in the repository preset for the standard room. The study leaves it off the wall.

## What each person controls

The laptop and projector share the room card with door controls. Use **Menu → Sound** for game audio and voices. Your card stays available in the halls, in other rooms and on both HQ floors. The screen and speakers stay in the study. Going to the surface, descending to the Rai stone disc or flying out a window into another zone closes the card and stops sharing. Returning never restarts capture.

Everyone inside a room with screen sharing can adjust **Screen** at the top of the screen, even before a share starts. The speaker button mutes the share for you and restores your previous level. When video is available, the fullscreen icon beside mute opens it just for you. **Room controls** stays available for your own room and door actions, with the same slider at the top of the open card. Listeners in the hall can open the card to adjust the volume while they hear a share.

**Room access** lets you change the lock, window and Do Not Disturb from either floor. Enter your room to hold the door open or rearrange furniture. Use **Guests**, **Edit room** and **Copy prompt** in the toolbar below. Offers and layout repairs keep their own actions. While sharing, the owner can see the audience count and use **Stop sharing** even when the card is folded. Only the owner can start playback, seek for everyone, toggle the projector or stop playback. The island verifies the socket, claimed bedroom, numeric owner and current HQ zone. It checks the published writing desk on start and every five seconds during playback. A missing publication, departure, lost connection or expired watch ends the session. The owner sees subscriber counts, which include browsers waiting for playback permission.

**Projector.** Open **Room controls** and choose **Turn projector on**. The projector above the centre of the north wall lights up and the screen unrolls on the south wall. The 5.6 m × 3.15 m picture keeps the laptop’s 16:9 aspect ratio. Each speaker sits midway between the black border and the start of the cut corner, with the cabinet front level with the screen. The screen shows the idle desktop until playback starts. The lens follows the average colour and brightness of the desktop or shared picture and goes dark as the screen retracts. During screen sharing both surfaces display the same frame, and each channel plays from its own wall speaker. **Turn projector off** rolls up the screen and returns audio to the laptop. Switching preserves the playback clock, fullscreen and personal volume. Stopping playback also turns off the projector.

**YouTube in local previews only.** Watch, short, live and embed links reduce to a video ID and optional time. Joining uses the server start clock. Use **Seek everyone** for shared time changes. Native scrubbing, pause, volume and fullscreen affect only that viewer. **Sync to room** rejoins the shared clock. Buffering, ads, autoplay restrictions and unavailable embeds can interrupt alignment. The single native player moves from the lid to the deployed screen. It docks if the chosen surface is too small, behind the camera or offscreen. This iframe cannot use the room depth buffer or spatial audio. Its video pixels are unavailable to the room, so the lens glows neutral white. Share the YouTube tab to match the lens to the video.

**Share screen** opens the browser picker each time. Choose a tab, window or entire display and include audio if offered. The available choices depend on the browser and OS. Video can continue without sound. Check the chosen surface for notifications and private material. System audio may include other apps and room sound. Selecting a display that shows the game can repeat its picture inside itself. Switching to the source tab to seek or enter fullscreen keeps the share active while the owner stays connected in HQ or the basement and renews the watch. Hosting an active screen share defers the ordinary ten-minute idle exit while the room reports a viewer or listener, including while you watch in the source tab. With no audience, the normal timeout applies. The usual voice inactivity checks still apply. Viewers and embedded YouTube players keep their ordinary idle limits. Use **Stop sharing** on the card or folded bar or stop sharing in the browser. If you sleep in your own room or use a bunk as a guest elsewhere, your share ends. Someone else using a bunk leaves your share running.

When the island tab is hidden, a background clock keeps sending frames, checking the video borders and renewing your place in the room. If audio starts while you’re in the source tab, the game uses your last position and viewing direction. If that clock is unavailable, video may fall to one frame per second or slower. A browser that freezes the page can interrupt playback.

**Brief dropouts.** Your Ooga stays seated while the room rechecks your beanbag. Sharing pauses and the bar shows **Reconnecting…**. If the same session returns, the room confirms your seat if seated and checks your desk again before sharing resumes. The browser keeps the existing capture open for at most 12 seconds from the last room reply. **Stop sharing** still works during the pause. If the source stops, your session changes, permission is lost or recovery times out, choose **Share screen** again.

**Shared picture** changes what everyone sees on the laptop and projector. **Fit** shows the whole picture and is the default for a window, display or unknown source. Recognized tabs start in **Fill**, which trims stable black bars without stretching and reveals **Zoom**. For movies, fullscreen the source video and let its controls fade. The browser still captures the whole source when cropped.

**Fullscreen for me** uses the host’s original capture or the visitor’s received picture. Move the pointer to the bottom to switch between **Fit picture** and **Fill screen** locally. Press Escape to return.

Listeners may need **Enable audio** after joining. Shared media volume is personal and starts at 70%. At 100% with master volume at 100%, the laptop plays at the captured level within two metres. At the default level the laptop boosts the difference between left and right by 24% while keeping centred sound steady. The boost tapers off as the combined volume approaches 100% to leave room for peaks. The far side gets gently quieter as you walk away. Across the room, distance alone reduces gain by at most 10%. The projector uses the physical direction of each wall speaker without extra stereo widening. Door settings and mute still apply. Hosts sharing a window or display hear the original source to avoid feedback unless the browser confirms both source suppression and exclusion of the game’s own sound. Visitors still hear spatial audio.

Room membership governs video. The entrance passage and vestibule carry audio only. A closed inner door cuts off sound to both. Outside on the same floor, sound fades to silence eight metres from the open door or window. Hold the door open to hear the full fade in the hall. An automatic door can shut earlier. Opening the window alone does not send audio into the hall. Receivers apply distance, direction and gate transmission. Spatial audio applies to screen shares. Embedded YouTube uses its own sound. The relay uses independent JPEG frames (640 × 360, up to 10 fps) and 16-bit stereo PCM at 48 kHz (about 1.54 Mbit/s per listener before transport overhead). It drops oversized or backlogged frames. Review capacity and privacy before adding a venue. Coordinate with the author of #1001 before adapting Lecture Hall transport.
