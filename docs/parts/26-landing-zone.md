# Part 26: Landing zone

Branch `part/26-landing-zone`. Scope: `app/src/lib/landingZone.ts` and its test, `app/src/lib/heatmap.ts` (the ramp is shared), `app/src/store.ts` and `aimStore.test.ts`, `app/src/components/AimTarget.tsx`, `HoleMap.tsx`, `HoleScreen.tsx`, `PlayDetails.tsx` and their tests. Depends on parts 22 and 25.

## Purpose

On the course the player wants to see where to hope the ball finishes, not only a line and a ring. This part draws a small heat map around the aim: the ground the current club and aim can reach, coloured by how good it is to finish there. It never covers the whole hole. It brings a heat map back to the Play map after part 21 removed the strokes-to-go one; that one stays removed.

## What is drawn

The zone is the caddie's recommendation: it is built from 200 simulated shots with the recommended club and aim, and it does not move when the player drags the ring or picks another club. The point of the screen is that the caddie says where to hit for the best score, and the ring is how the player explores other options against it. While the ring is on the caddie's aim the zone costs no new sampling (they are the same 200 shots); once it is moved the zone keeps its own.

The finish dots of part 22 are how the player sees their own choice: they are drawn for the aim in force, over the zone, when the shot spread button is on. With the ring moved, the dots show where the player's choice ends up next to where the caddie's does.

- **Which cells.** Every grid cell within one cell of where a simulated shot finished. Nothing else on the hole is coloured. A cell with no value that is not water or out of bounds (a tree cell, where a ball cannot rest) is left out.
- **Colour: how good the spot is.** Red is where to land, at the owner's request: the patch runs from red through orange to yellow, like a weather heat map. The cell's expected strokes to hole out (the value grid) is compared with the typical result of this shot, which is the median strokes to go over the simulated finishes. A cell that good or better takes the red stop (`--h5`); a cell one stroke or more worse takes the yellow stop (`--h3`); in between it runs through orange (`--h4`). One stroke is the span because it is what a penalty costs. Water and out of bounds cells are not coloured at all, so the glow stops at the trouble; the terrain outlines already mark them.
- **Why the median and not the best cell.** On the hole 10 tee shot the fairway cells in reach run from 3.55 to 4.06 strokes to go. Measured against the single best cell most of the fairway came out in the weak end of the ramp; measured against the median the fairway takes the strong end and the rough the weak one.
- **Opacity: how likely the spot is.** The number of finishes in the cell and its eight neighbours, as a share of the zone's largest such count; the square root of that share times 0.7. The middle of the zone is solid and the rare misses fade out. 0.7 is above the 0.55 of `docs/design.md` section 5 because the zone is a small patch and has to read in sunlight; the square root keeps the edge of the zone from vanishing.
- **Drawn smooth.** The owner asked for a smooth patch, not squares. Each cell's colour and opacity are spread with a Gaussian of one cell (5 m) standard deviation and painted to an image at 4 pixels per cell, laid on the map as a picture. The edge of the zone fades to nothing over about two cells. This sets aside the "do not smooth" rule of `docs/design.md` section 5 for the zone only; the trade is that the picture looks more precise than a 5 m grid is. 21st.dev was searched for a component to do this and has none that draws in map coordinates (its heat maps are chart grids and a decorative shader), so it is done in `landingZone.ts`.
- The zone sits under the aim line, the ring and the two distance pills, and above the terrain outlines.

The recommended club is already written on the ring's pill and in the bar (parts 22 and 25); this part does not add another label.

## Controls

The map button at the top left of Play stays what part 25 made it: it shows or hides the shot spread (the finish dots) and starts off. The landing zone has no switch; it is always drawn in Play while there is a shot to recommend. Simulate is unchanged: dots, no zone.

In the swiped-up sheet, under "Why this shot", a legend: the red to yellow ramp as a bar with "Good spot" at one end and "1 stroke worse" at the other.

## Interface

```ts
// lib/landingZone.ts (pure)
export const ZONE_SPAN_STROKES = 1
export const ZONE_MAX_OPACITY = 0.7
export interface ZoneCell { r: number; c: number; t: number; opacity: number; penalty: boolean } // t in [0, 1], 0 is a good spot
export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): ZoneCell[]
export const ZONE_PX_PER_CELL = 4
export const ZONE_BLUR_CELLS = 1 // Gaussian standard deviation, in cells
export interface ZoneRaster { width: number; height: number; data: Uint8ClampedArray; x0: number; y0: number; x1: number; y1: number } // RGBA, row 0 at the far (high y) edge; the box in grid metres
export function zoneRaster(meta: Meta, cells: ZoneCell[]): ZoneRaster | null

// lib/heatmap.ts
export function rampColour(t: number): RGB // the six stops, t clamped to [0, 1]
```

## Slices

1. **Zone cells.** `rampColour` and `landingZone`. Tests on the toy hole: a single finish gives its cell and the neighbours inside the grid; a cell as good as the median finish has `t` 0 and a cell a stroke or more worse has `t` 1; water and out of bounds cells are marked as penalty cells and left clear in the picture; a cell with no value is left out; the largest opacity is 0.7 and a cell with fewer finishes nearby is fainter; no finishes gives no cells.
2. **Raster.** `zoneRaster` (it replaced `zoneFeatures`, one square per cell, when the owner asked for a smooth patch). Tests: no cells gives null; the image covers the cells plus a margin; a lone cell is its own colour, most opaque at its centre and clear at the image edge; between a yellow and a blue cell the colour is in between.
3. **Recommended outcome.** `recommendedOutcome` in the store: the 200 shots of the caddie's own club and aim, whatever the target. Tests: equal to `currentOutcome` before the target moves; unchanged after `setTarget` and `setAimClub`, while `currentOutcome` changes.
4. **Map and sheet.** The fill layer in `AimTarget`, the toggle in `HoleMap`, `panelParts` (`landingZone`, beside `spreadToggle`), the legend in `PlayDetails`.

## Done when

In Play at 375 px wide, with a ball on the hole 10 tee, a coloured patch shows around the ring and nowhere else, it stays where it is when the ring is dragged, and the map button shows and hides the finish dots for the ring's aim.

## Pitfalls

- The colours are relative to the typical finish of the shot, so the same colour means different stroke counts on different shots. The legend says "1 stroke worse" for that reason; do not label it in absolute strokes.
- This is a second meaning for red on the map (the first is out of bounds, `docs/design.md` section 3), chosen by the owner. The two do not meet: the zone leaves water and out of bounds cells clear.
- `--rec` stays on at most three elements; the zone uses the ramp, never `--rec`.
- A penalty finish is recorded where the ball went in, so water and out of bounds cells are part of the zone. That is wanted: it shows the trouble in reach.
