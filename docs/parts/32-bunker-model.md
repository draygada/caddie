# Part 32: bunker shot model

Branch `part/32-bunker-model`. Scope: root `CLAUDE.md` (Lie decision and data contract), `solver/caddie/mdp.py`, `solver/caddie/online.py`, `solver/caddie/value_iteration.py` (tree clearance carry), `solver/caddie/dispersion.py` (bunker defaults), `solver/tests/test_mdp.py`, `solver/tests/test_online.py`, `solver/tests/test_dispersion.py`, the toy and benchmark player fixtures in `solver/tests/fixtures/`, `app/src/lib/types.ts`, `app/src/lib/shot.ts`, `app/src/lib/aim.ts`, their tests, `app/public/data/player.json`, `app/public/data/{1,2,3,10,11,12}/drop/`, `docs/fixtures/shot_samples.json`. The toy player (`tests/fixtures/toy_hole.py` and `app/public/data/toy/player.json`) keeps the old bunker entry on purpose: it exercises the defaults of the optional keys, and the toy bundle stays valid. Depends on parts 04, 06, 12, 17 and 22, and is applied on top of parts 28, 30 and 31. It was written as part 25 before the Play redesign took that number.

## Purpose

Shots from a bunker were modelled as carry x0.8, spread x1.6 and no roll at all. Two things were wrong with that:

- Long bunker shots went too far. In Arccos data (Lou Stagner, "Fairway Bunkers", newsletter #51, 15 March 2024, https://newsletter.loustagnergolf.com/p/fairway-bunkers), the median distance a 15-index player hits from a fairway bunker levels off between 111 and 126 yards for every start distance from 150 to 209 yards. A 5-hybrid at x0.8 still flew about 150 m.
- A bunker shot that landed on the fairway or rough stopped dead, because the roll was scaled by the from-lie roll multiplier (0) as well as the landing lie.

## The rule

From a bunker, for every club:

- Carry x0.8 and both sigmas x1.6, unchanged.
- Mishit probability `p = 0.40`, replacing the club's own `p`. This value is the repository owner's choice, not a fitted or published number: no source we found gives a bunker mishit rate by handicap. Indirect evidence that sand mishits are far more common: Shot Scope reports a green-in-regulation rate of 26% from a fairway bunker against 55% from light rough.
- Carry plus roll is at most `max_total_m = 106.07` m. That is 116 yards, the median of the 15-index column of the Arccos table over the rows from 150 to 209 yards (119, 126, 119, 113, 113, 111). The Arccos figures are total distance, so the cap limits carry plus roll, not carry alone: carry is capped first, then the roll is cut so the total does not pass the cap. A backward roll is never cut.
- Roll is set by the landing lie only (`roll_from = 1.0`). A ball that lands in a bunker still does not roll (`roll = 0.0` as a landing multiplier).

Other lies are unchanged, including the rough roll being scaled by both the from-lie and the landing lie.

## Data contract

Each lie entry in `player.json` keeps `carry`, `sigma` and `roll`; `roll` is the landing multiplier. Three optional keys apply to shots played from that lie: `roll_from` (default `roll`), `p` (default: the club's `p`) and `max_total_m` (default: no cap). Only `bunker` sets them:

```json
"bunker": {"carry": 0.8, "sigma": 1.6, "roll": 0.0, "roll_from": 1.0, "p": 0.40, "max_total_m": 106.07}
```

## Slices

1. **Contract.** Edit the root `CLAUDE.md` Lie decision and data contract as above.
2. **Solver.** `landing_offsets` uses the lie's `p`, `roll_from` and carry cap; `step_batch` and the online samplers cut the roll to the cap after the landing lie is known; the tree clearance check caps the mean carry. `BUNKER_MULTIPLIERS` gains the three keys. Tests: a bunker shot's mishit share follows `p = 0.40`; no bunker shot finishes more than 106.07 m from its start; a bunker shot landing on fairway rolls; a shot landing in a bunker does not; fairway and rough shots are unchanged.
3. **App.** `shot.ts` and `aim.ts` mirror the solver; `types.ts` adds the optional keys. Tests as slice 2, plus the parity fixture `docs/fixtures/shot_samples.json` regenerated and matched.
4. **Data.** Add the keys to the shipped `app/public/data/player.json` (the interim player of parts 27 and 28) and solve the six drop bundles again with it: `caddie solve <hole> --mode drop --player out/player.json` then `caddie export <hole> --mode drop --player out/player.json --to-app` for 1, 2, 3, 10, 11 and 12. Report the tee values before and after in the PR.

## Done when

`uv run pytest` and `npm test` pass, and in the app a recommendation from a fairway bunker 150 m out never shows a club finishing past 106 m.

## Pitfalls

- The value grids and the in-app rollout must use the same rule; shipping one without the other makes the caddie disagree with itself.
- `p = 0.40` combines with the x1.6 sigma: a mishit from sand averages about 2 x 1.6 = 3.2 carry sigmas short.
