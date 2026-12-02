# Part 33: all eighteen holes

Branch `part/33-all-eighteen`. Scope: `solver/caddie/cli.py` (the hole list only), `solver/caddie/geometry.py` (the tee cell rule only), `solver/tests/test_geometry.py`, `solver/data/holes/{4..9,13..18}.geojson`, the twelve new bundles under `app/public/data/<n>/drop/`, `app/src/store.ts` (`HoleId`), `app/src/components/Home.tsx` (`SETUP_HOLES` and the hole picker layout) and their tests, `app/src/lib/loader.test.ts`. Depends on parts 08, 23, 28, 30, 31 and 32.

## Purpose

The owner asked for the rest of the course next to 1 to 3 and 10 to 12. As in part 31, the course map already holds every hole and `build_hole` is not written for any hole in particular, so this part adds no rule. It opens the hole list to 1 through 18, solves twelve more holes with the shipped player and the bunker rule of part 32, and lets the app offer a full round.

## What the map gives

Built with `caddie hole <n>`, no hand traced file, pin at the green centroid:

| Hole | Par | Grid (rows x cols) | Tees found (yards to the pin) |
| --- | --- | --- | --- |
| 4 | 3 | 54 x 29 | cardinal and black 168, white 124, blue 103 |
| 5 | 4 | 112 x 45 | cardinal and black 444, white 374, blue 334 |
| 6 | 4 | 102 x 33 | cardinal and black 427, blue 325 |
| 7 | 5 | 111 x 51 | black 482, white 455, blue 424, cardinal 396 |
| 8 | 3 | 60 x 27 | cardinal and black 188, blue 118 |
| 9 | 4 | 89 x 34 | black and white 337 |
| 13 | 4 | 99 x 30 | black 402, white 383, blue 352 |
| 14 | 3 | 59 x 31 | cardinal and black 188, white 136, blue 118 |
| 15 | 4 | 84 x 35 | black 341, white 312, blue 289 |
| 16 | 5 | 113 x 29 | black 492, blue 436 |
| 17 | 3 | 58 x 26 | black 173, white 171 |
| 18 | 4 | 106 x 39 | cardinal and black 455, white 394, blue 359 |

Known gaps, stated and not fixed here:

- **No water and no out of bounds on any of the twelve.** The map marks none, and nobody has walked these holes to trace any. If a hole has a creek, a pond or a boundary fence, the caddie does not know about it. A traced `data/raw/traced_<n>.geojson` fixes a hole.
- **Tee boxes are whatever the map names.** Several holes miss a colour (6, 8 and 16 have no white; 9 has one box shared by black and white; 13, 15, 16 and 17 have no cardinal; 9 and 17 have no blue). The setup step offers only the tees a hole has, and the app falls back to the black tee when the chosen colour is missing.
- **Hole 7's box named cardinal is the shortest, at 396 yards.** It is most likely mislabelled on the map. It is shipped as the map has it.
- **Hole 5's corridor is not one polygon**, so `build_hole` uses the buffered union, as its warning says.
- **Neighbouring polygons** are picked up where another hole runs beside this one, as on hole 1. They are real ground a ball can reach, so they stay.
- **Hole 7's black tee box falls between cell centres**, so no cell was painted as tee and the tree pass covered the spot: the tee had no value and no pick. The rule added here: the cell under every named tee point is a tee cell, whatever was painted there. On the other seventeen holes every tee point already sits on a tee cell, so their grids do not change. On hole 7 that one tee cell stands alone inside the mapped trees, which the cut-off test now allows for a cell under a named tee only: a teed shot climbs out (part 30). Whether the real black tee plays through a gap in the trees has not been checked on the course.
- No playable cell is cut off from the green on any of the twelve (the test of part 17 is extended to them).
- The pin is the green centroid on every hole, not the day's pin.

## Interface

```python
# cli.py
REAL_HOLES = tuple(str(n) for n in range(1, 19))     # `all --holes` default follows it
```

```ts
// store.ts
export type HoleId = 1 | 2 | ... | 18 | 'toy'
// Home.tsx
export const SETUP_HOLES: HoleId[] = [1, 2, ..., 18]
// HoleScreen.tsx: nextHole and prevHole already walk SETUP_HOLES
```

Nothing in the data contract changes. The bundles of 1 to 3 and 10 to 12 are not touched.

## Slices

1. **Solver hole list.** Tests first: the geometry tests that run over the six shipped holes also run over all eighteen; a new test builds each of the twelve and checks par, the grid shape in the table above, the pin up the +y axis and a black tee; the CLI parser accepts every hole from 1 to 18. Also: on every hole, the cell under each named tee is a tee cell (this fails on hole 7 before the rule above). Then `REAL_HOLES`, the tee cell rule in `build_hole`, and the committed `data/holes/<n>.geojson`.
2. **Bundles.** `caddie solve <n> --mode drop --player out/player.json` and `caddie export <n> --mode drop --player out/player.json --to-app` for each of the twelve. The loader tests of part 23 run over all eighteen holes. Report the tee values and the sweep counts in the PR.
3. **App hole list.** Tests first: `SETUP_HOLES` is 1 to 18 in order; `nextHole` walks 1 to 18 and stops; `prevHole` the reverse. Then the type and the list. The setup step lays the eighteen hole buttons out six to a row, front nine above back nine, so every button stays at least 44 px.

## Done when

`uv run pytest tests/test_geometry.py` and `npm test` are green, and in the browser the setup step offers eighteen holes at 375 px wide with Start still on screen, a hole from each nine loads with a caddie pick from the tee, and Next hole from 9 lands on 10.

## Pitfalls

- Twelve solves take a long time (hole 1 alone took about 24 minutes). Run them in the background, a few at a time at most.
- The bundles are committed and precached by the service worker. Check the size of `app/public/data` and of the precache list before and after, and say so in the PR.
- Old saved state holds a hole from the old list; every old hole is still in the new list.
