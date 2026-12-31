# Ice shootout

A one-on-one hockey shootout on the open ice of the Aquarium Lounge (Ember Den, B2). The gorilla waiter is the goalie.
Proposed in [#2071](https://github.com/OogaBoogaX/oogaboogaland/issues/2071). This is a playable draft: it isn't
approved for the island yet.

## Try it

```sh
npm run build
```

Open the built page at `#/emberden-aquarium`, walk onto the ice in the middle of the lounge and press the action
button (**PLAY**). Its files load the first time a visitor reaches that floor.

| | Mouse and keys | Keys only | Controller | Touch |
| --- | --- | --- | --- | --- |
| Skate | W A S D, Shift to sprint | W A S D, Shift to sprint | Left stick | Left thumb |
| Deke | Mouse side to side | ← → | Right stick across | Right thumb across |
| Toe drag | Mouse back | E | LB and right stick down | |
| Spin | Q | Q | Press the right stick | |
| Shoot | Hold a button and let go: left wrist, right slap | ↑ snap, hold Space wrist, hold ↓ slap | Right stick up, down then up, or hold RT | Flick up, hold still, or pull down; lift to shoot |

V changes between the view from behind and first person, H changes hands, Escape leaves the ice.

## The files

| File | What it holds |
| --- | --- |
| `ice-shootout-rules.js` | Skating, puck, shots, moves and the goalie's decisions. No drawing. A fixed step, and a seeded round repeats exactly |
| `ice-shootout-controls.js` | Mouse, keys, controller and thumbs, turned into the same few wishes for the rules |
| `ice-shootout-play.js` | Stages (suit up, play, celebrate, replay), both cameras, the score bug and the tape the replay reads |
| `ice-shootout-skater.js`, `ice-shootout-goalie.js` | The two players: gear, poses, celebrations and saves |
| `ice-shootout-kit.js` | Cloth, letters and joint arithmetic that both players share |
| `ice-shootout-rink.js`, `ice-shootout-crowd.js` | Ice paint, net, boards, glass, scoreboard and lamps; stands, fans and benches |
| `ice-shootout-audio.js` | All sounds, made in the browser |

`scene-poker.js` offers the action, hides the serving waiter and anyone on the rink while a visitor plays, and adds the
rink's lamps. `cleanroom-suit.js` takes another outfit's colours (`kit`), so any Ooga can wear the sweater.

## What to tune

Almost everything a player feels is at the top of two files.

- **Skating:** `SKATE` in `ice-shootout-rules.js`: top speed, push, edge grip, brakes, and how far the bodies stay apart.
- **Hands:** `HANDS` for how fast and how wide the puck moves, `DEKE` for what counts as a fake, `SPIN` for the spin.
- **Goalie:** `goalieAt(level, luck)` for how fast he sees, slides and drops, and how easily he bites. `POKE` is his poke check.
- **Mouse feel:** `CARRIES`, `PULLS` and `STAYS` in `ice-shootout-controls.js`.

Goals in simulated rushes with a fresh goalie, as a rough guide when changing them: skating straight in without a move 0%,
deke and tuck 55%, toe drag and tuck 75%, spin and snap 90%, only waving the stick 2%.

## What could be better

- Stickhandling: the blade follows the puck well, but the wrists and the roll of the stick could look more real.
- The finish of a toe drag has been measured, not yet played out in the page.
- It hasn't been tried on a real phone or with a real controller. Touch has no toe drag or spin.
- Other visitors don't see a round. Score and hand are kept in this browser only.
