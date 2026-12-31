# OBL Architecture

How Ooga Booga Land's servers fit together, in plain words first. It covers the signed-in site at
[oogabooga.land](https://oogabooga.land). For how the game's own code is organised, see [Architecture](architecture.md).

This page is growing. [Still to explain](#still-to-explain) lists what is missing.

## In short

When you sign in, a **home server** takes care of you for the whole visit. Most of the world runs through it. Some
places have a **venue server** of their own, and some games add a **game server**. Players on different home servers
still see each other, because the **movement link** joins the homes.

```mermaid
flowchart TD
  P["Your game"] -->|"most areas"| H["Home servers<br/>1 to 32"]
  P -->|"inside a venue"| V["Venue servers"]
  P -.->|"extra connection"| G["Game servers"]
  H <--> L["Movement link"]
  V -.->|"your home keeps your seat"| H
  H <--> S["Shared island services"]
  H <--> O["Loose objects server"]
```

## What each part is called

| Name | What it does | Name in the code |
|---|---|---|
| **Home server** | Looks after a group of players' connections. It is not a place. | `island:1` to `island:32` |
| **Shared island services** | Keeps what every home shares, such as the EntropyLab chalkboard, voice links and arcade cabinet seats. It normally has no players. | `island` |
| **Venue server** | Runs one place for everyone in it. | `island-hq`, `arcade`, `emberden-casino`, `emberden-aquarium`, `timechain-sphere`, `dsb-studio` |
| **Loose objects server** | Moves the objects on the island that players can push around. | `island-props` |
| **Movement link** | Carries players' movement between home servers. | the movement and motion Workers |
| **Game server** | Runs one game or shared simulation. | `keep:keep:v1`, `poker:table-1:v1` and so on |

The team's `/inspect` and `/topology` pages still say "Island server" for a home server and "Central island" for the
shared island services.

Each of these servers, apart from the movement link, is one Cloudflare Durable Object: a small program that starts when
something calls it and sleeps when nothing does. The movement link is made of several.

## Home servers

A home server is not somewhere you can stand. Two players side by side on the island can have different homes, and two
players on one home can be in different lands.

- **You get a seat when you sign in and enter the world**, on whichever open home has the fewest players.
- **You keep it wherever you go.** Inside a venue you connect to the venue's server, and your home holds your seat.
- **It lasts for the visit, not for good.** The seat is released within about 45 seconds of your disconnecting. Come
  back sooner and you return to the same home. Later, you may get another.

Homes exist for three reasons:

1. **They share the work.** One server cannot carry everyone's movement, chat and voice.
2. **They are a steady place to return to.** Leaving a venue brings you back to the same home, with your spot on the
   island saved.
3. **They give each account one seat.** The same player cannot appear twice, and the site can count who is here.

## What your game connects to

| Where you are | Main connection | Extra connection |
|---|---|---|
| The island | Your home server | The island's crew: the Oogas nobody is driving |
| Valhodl | Your home server | Valhodl's game server, for ships, enemies and fights |
| DSB Land, EntropyLab, Lightning Factory and most other areas | Your home server | Only where a shared game needs one |
| HQ, Ooga Arcade, Timechain Sphere, DSB Studio | That venue's server | The ghost hunt has a game server |
| Ember Den casino and aquarium | That venue's server | One for each poker or blackjack table, and one for the slots |

## Who decides where a player is

Your own game moves your Ooga, so walking feels instant. It reports each move to the server you are connected to, and
that server decides what everyone else sees.

| Where you are | Who accepts your position |
|---|---|
| The island, its bridges and the air around it | Your home server. It checks speed, walls, falling and jetpack fuel, and puts you back at your last good spot if a move is not possible. |
| Valhodl, DSB Land and the other lands on a home server | Your home server. It passes on what your game reports, without those checks. |
| HQ, the Arcade, the casino and the other venues | The venue server. Everyone there is on that one server, so nothing has to be passed between homes. |

### How players on different homes see each other

The movement link has three parts:

- **The directory** is one server that keeps the list: which home holds your seat, and which movement owner has you.
- **Movement owners** keep the latest accepted position of each player. There are up to 48, with at most 32 players
  each, and they are used only as needed.
- **Relays** pass those positions on to the other homes. The code calls them motion nodes.

A step you take on the island goes like this:

1. Your game reports the move to your home server.
2. Your home checks it and shows it to the players on the same home.
3. Your home sends it to your movement owner, which accepts it only if you are on its list.
4. The relays send it to the other homes, and each home shows it to those of its players who are in the same land.

**You have exactly one movement owner at a time.** That rule stops two servers from disagreeing about where you are. If
an owner gets too busy, the directory can hand you to another. Your home and your connection stay the same, and your
Ooga stays where it is.

If the movement link has trouble, you still see everyone on your own home. Players on other homes can disappear until it
recovers, which it keeps trying to do by itself.

## How voice reaches other players

Sound does not travel through the home servers. Your game sends your microphone once to Cloudflare's voice service,
which delivers it to each listener. OBL's servers only decide **who may hear whom**.

```mermaid
flowchart LR
  A["Your microphone"] ==>|"sound"| C["Cloudflare voice service"]
  C ==>|"sound"| B["Another player"]
  H1["Your server"] <-->|"may they hear you?"| H2["Their server"]
```

- **On the same server**, that server decides alone.
- **On different homes**, the listener's home asks the speaker's home, which checks where both players are before it says
  yes. Standing together sounds the same whether or not you share a home.
- **Inside a venue**, everyone is on the venue's server, so it decides.
- **In different places**, two players hear each other only through a **voice link** that both have accepted. It works
  between the public areas, venues included. The shared island services keep the list of links, so a link survives
  reconnects and deploys. Private rooms keep their own rules.

In a crowd you receive the 24 nearest voices. Voice links come on top of those. In DSB Studio you receive everyone.

Moving between homes and venues changes the server that decides. Where it can, your game keeps the same voice connection
through the move. Going in or out of HQ always starts a new one, so expect a short gap there.

## When a connection drops

Your game notices, reconnects by itself and puts you back. How it looks depends on how long you were gone.

| Time away | What happens |
|---|---|
| Up to 10 seconds | Your server holds your place. Others see your Ooga standing still, not leaving. You return as you were. |
| 10 to about 45 seconds | Others see you leave and come back. Your home seat is usually still yours. |
| Longer | Your seat is released. You get a seat when you return, perhaps on another home. |

- **Your spot on the island is kept for 24 hours.** Your browser holds a note of it, signed by the server so that it
  cannot be altered.
- **Voice comes back by itself.** Within a minute it returns as you left it. After that you come back muted.
- **Some things end at once:** a duel, an arcade cabinet, an air hockey match or a Block Frenzy match.
- **Signing out or closing the tab is not a drop.** You leave straight away.

Your game retries after about half a second, then waits longer each time, up to about 15 seconds. It usually spots a
change of network within a few seconds. A connection that fails silently can take about 40 seconds to notice.

Opening the game in a second tab moves you there. The first tab stops and offers **Play here**.

### During a deploy

A deploy restarts every server that is awake, so everyone is disconnected at the same moment and reconnects by
themselves. It usually looks like a short drop, with these differences:

- **The 10-second hold does not apply**, because the server that would hold your place has restarted. Other players
  vanish and come back.
- **You normally return to the same home and the same spot.** The directory saves the seats, and your browser has the
  signed note.
- **Most games carry on from their last save.** A poker table continues the same hand. A ShipWars match in progress
  ends.
- **Your page keeps running the old version** until you reload. It offers a **Reload** button when it finds a newer one.

## When another home server opens

There are 32 home servers. Homes 1 and 2 are open from the start and share the first players. Another opens once
every open home has 28 players. Each home seats up to 32, so a few places stay spare.

| Players online | Home servers in use |
|---|---|
| 1 | 1 |
| 2 to 56 | 2 |
| 57 to 84 | 3 |
| 85 to 112 | 4 |
| 113 to 128 | 5 |

These are the usual numbers. They can differ:

- **Overload.** New players are sent away from a home that stays overloaded for about ten seconds, so another can open
  sooner.
- **Recent departures.** A seat still counts until it is released.
- **Uneven departures.** Players are not moved to another home when others leave. A third home stays in use until its
  own players have gone.

Players inside venues count towards the home that holds their seat.

## The 128-player limit

At most 128 accounts can be on the site at once. This is OBL's own setting, not a Cloudflare limit. A maintainer
approved it for a limited production release on 26 December 2026, on
[#1480](https://github.com/OogaBoogaX/oogaboogaland/issues/1480).

The home servers have 1,024 seats between them. These parts are built around 128:

- **HQ** is one server for both floors and takes at most 128 players, so its bedroom doors have one authority.
- **Valhodl's game server** takes 128 connections.
- **The release check** accepts a limit of 64 or 128 while personal bedrooms are on.

[#1900](https://github.com/OogaBoogaX/oogaboogaland/pull/1900) passed local tests with 128 simulated players.
[#1491](https://github.com/OogaBoogaX/oogaboogaland/issues/1491) tracks the larger staging tests needed before raising
the limit.

## What the servers cost

A server costs money for the time it is awake and the requests it receives. One that exists but sleeps has no running
cost, only a very small charge for what it stores.

These are estimates from December 2026, using
[Cloudflare's published prices](https://developers.cloudflare.com/durable-objects/platform/pricing/), before the
included monthly allowance. They are not taken from a bill.

| Situation | Running cost a month |
|---|---|
| A server that sleeps all month | None |
| One server awake every second of the month | About $4.15, plus requests and storage |

Empty home servers do not sleep without interruption. The online players list and the World Map check every home, which
wakes the empty ones for a moment. That is why `/topology` can list all 32 with only a few players online: a server on
that page has reported within the last day and may be asleep now. For 30 empty homes this comes to roughly $1.20 a
month at most, assuming players online around the clock, two checks a minute and a tenth of a second for each wake.

## Still to explain

- What `/inspect` and `/topology` show and how to read them.

## For builders

These hold the full rules. When they and this page disagree, check the code and correct whichever is wrong.

| Topic | Read |
|---|---|
| Home servers, seats and movement between homes | [Movement ownership](movement-ownership.md) |
| Venue servers and travelling to them | [Destination ownership](destination-ownership.md) |
| Release settings, limits and rollback | [Multiplayer rollout](multiplayer-rollout.md) |
| Sign-in, the room protocol, voice and reconnecting | [Auth and presence](auth-and-presence.md) |
| Voice between servers | [Voice coordinator](voice-coordinator.md) |
| Game servers | [Game host](game-host.md) |
| Cost forecasts | [Island costs](island-costs.md) |
| What is kept about players | [Privacy](privacy.md) |

Seat placement is in `worker/src/socket-seats.js`, its thresholds in `worker/src/partition-policy.js`, the list of
venues in `worker/src/socket-home.js` and the list of game servers in `worker/src/games.js`. Movement checks are in
`worker/src/movement-authority.js`, voice between servers in `worker/src/site-voice.js`, and the hold after a drop in
`worker/src/room.js` (`hold`). The page's side of reconnecting is in `src/js/net.js`.
