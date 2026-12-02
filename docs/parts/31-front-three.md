# Part 31: holes 1, 2 and 3

Branch `part/31-front-three`. Scope: `solver/caddie/cli.py` (the hole list only), `solver/tests/test_geometry.py`, `solver/data/holes/{1,2,3}.geojson`, the three new bundles under `app/public/data/{1,2,3}/drop/`, `app/src/store.ts` (`HoleId`), `app/src/components/Home.tsx` (`SETUP_HOLES`), `app/src/components/HoleScreen.tsx` (`nextHole`, `prevHole`) and their tests, `app/src/lib/loader.test.ts`. Depends on parts 08, 23, 28 and 30.

## Purpose

The owner asked for holes 1 to 3 next to 10 to 12. The course map in `solver/data/raw/osm_stanford.geojson` already holds all 18 holes with their tees, fairways, bunkers, greens and trees, and `build_hole` is not written for any hole in particular, so this part adds no rule. It opens the hole list, solves three more holes with the shipped player, and lets the app offer them.

## What the map gives

Built with `caddie hole <n>`, no hand traced file, pin at the green centroid as on 10 to 12:

| Hole | Par | Grid (rows x cols) | Tees found (yards to the pin) |
| --- | --- | --- | --- |
| 1 | 5 | 116 x 44 | black 499, white 487, blue 471 |
| 2 | 4 | 110 x 41 | cardinal and black 465, white 378, blue 345 |
| 3 | 3 | 74 x 28 | cardinal and black 215, white 166, blue 136 |

Known gaps, stated and not fixed here:

- **Hole 1 has no cardinal tee box on the map.** The scorecard tag says 520 yards from cardinal and 505 from black; the longest mapped box is 499 yards from the green centroid and is named black. The app falls back to the black tee when cardinal is chosen.
- **The road on hole 1 is not out of bounds.** The tee shot crosses a mapped band of trees, where the road is. Nothing on the map marks the road, so a ball that comes down there stops in trees with no penalty. A traced `ob` polygon in `data/raw/traced_1.geojson` would fix it.
- **Holes 1 and 3 play over trees from the tee.** The band is about 90 m deep on hole 1 and about 25 m on hole 3. Part 30 lets the teed shot climb out; the descent check still stops a ball that comes down in the band. No playable cell is cut off from the green on any of the three (the test of part 17 is extended to them).
- **Neighbouring polygons.** Hole 1 picks up a second fairway and bunkers beside its green, and hole 3 picks up bunkers behind its tees. They are real ground a ball can reach, so they stay.
- No water and no out of bounds on any of the three, the same as 10 to 12.

## Interface

```python
# cli.py
REAL_HOLES = ("1", "2", "3", "10", "11", "12")     # `all --holes` default follows it
```

```ts
// store.ts
export type HoleId = 1 | 2 | 3 | 10 | 11 | 12 | 'toy'
// Home.tsx
export const SETUP_HOLES: HoleId[] = [1, 2, 3, 10, 11, 12]
// HoleScreen.tsx: nextHole and prevHole walk SETUP_HOLES, so 3 is followed by 10
```

Nothing in the data contract changes. The bundles of 10 to 12 are not touched.

## Slices

1. **Solver hole list.** Tests first: the geometry tests that run over 10 to 12 (green near the centerline end, required kinds, no polygon in two holes, no playable cell cut off from the green) also run over 1 to 3; a new test builds each of the three and checks par (5, 4, 3), the grid shape in the table above, the pin up the +y axis and at least three named tees; the CLI parser accepts `hole 1`. Then `REAL_HOLES` and the committed `data/holes/{1,2,3}.geojson`.
2. **Bundles.** `caddie solve <n> --mode drop --player out/player.json` and `caddie export <n> --mode drop --player out/player.json --to-app` for 1, 2 and 3. The loader tests of part 23 run over all six holes. Report the tee values and the sweep counts in the PR.
3. **App hole list.** Tests first: `SETUP_HOLES` is the six holes in order; `nextHole` goes 1, 2, 3, 10, 11, 12 and stops; `prevHole` the reverse. Then the type and the list, with `nextHole` and `prevHole` reading the list.

## Done when

`uv run pytest tests/test_geometry.py` and `npm test` are green, and in the browser the setup step offers six holes, hole 1 loads with a caddie pick from the tee, and Next hole from 3 lands on 10.

## Pitfalls

- A par 5 grid is larger than anything solved so far. If hole 1 takes much longer than hole 12, say so in the PR and do not add numba without asking (see `solver/CLAUDE.md`).
- The setup step now shows six hole buttons in one row. Check it at 375 px wide.
- Old saved state may hold a hole outside the list; the setup step already moves it to the first hole.
