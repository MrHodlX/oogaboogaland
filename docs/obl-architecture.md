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

- Who decides where a player is: the movement owners behind the movement link.
- How voice reaches players on other homes and in venues.
- What happens when a connection drops, and during a deploy.
- What `/inspect` and `/topology` show and how to read them.

## For builders

These hold the full rules. When they and this page disagree, check the code and correct whichever is wrong.

| Topic | Read |
|---|---|
| Home servers, seats and movement between homes | [Movement ownership](movement-ownership.md) |
| Venue servers and travelling to them | [Destination ownership](destination-ownership.md) |
| Release settings, limits and rollback | [Multiplayer rollout](multiplayer-rollout.md) |
| Sign-in, the room protocol and voice | [Auth and presence](auth-and-presence.md) |
| Game servers | [Game host](game-host.md) |
| Cost forecasts | [Island costs](island-costs.md) |
| What is kept about players | [Privacy](privacy.md) |

Seat placement is in `worker/src/socket-seats.js`, its thresholds in `worker/src/partition-policy.js`, the list of
venues in `worker/src/socket-home.js` and the list of game servers in `worker/src/games.js`.
