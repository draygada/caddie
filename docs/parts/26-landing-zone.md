# Part 26: Landing zone

Branch `part/26-landing-zone`. Scope: `app/src/lib/landingZone.ts` and its test, `app/src/lib/heatmap.ts` (the ramp is shared), `app/src/components/AimTarget.tsx`, `HoleMap.tsx`, `HoleScreen.tsx`, `PlayDetails.tsx` and their tests. Depends on parts 22 and 25.

## Purpose

On the course the player wants to see where to hope the ball finishes, not only a line and a ring. This part draws a small heat map around the aim: the ground the current club and aim can reach, coloured by how good it is to finish there. It never covers the whole hole. It brings a heat map back to the Play map after part 21 removed the strokes-to-go one; that one stays removed.

## What is drawn

The zone is built from the 200 simulated shots the aim already draws (part 22), so it costs no new sampling and follows the ring when the player drags it.

- **Which cells.** Every grid cell within one cell of where a simulated shot finished. Nothing else on the hole is coloured.
- **Colour: how good the spot is.** The cell's expected strokes to hole out (the value grid), compared with the best cell in the zone, on the `--h0` to `--h5` ramp of `docs/design.md` section 5. The best cell takes the first stop; a cell one stroke or more worse takes the last. One stroke is the span because it is what a penalty costs. Water and out of bounds cells always take the last stop.
- **Opacity: how likely the spot is.** The number of finishes in the cell and its eight neighbours, as a share of the zone's largest such count, times 0.55 (the heat map opacity of `docs/design.md` section 5). The middle of the zone is solid and the rare misses fade out.
- **Cells are drawn as the 5 m squares they are**, not smoothed, as in `docs/design.md` section 5.
- The zone sits under the aim line, the ring and the two distance pills, and above the terrain outlines.

The recommended club is already written on the ring's pill and in the bar (parts 22 and 25); this part does not add another label.

## Controls

The map button at the top left of Play, which showed or hid the finish dots in part 25, now shows or hides the landing zone. It starts on. The finish dots are not drawn in Play any more, because the zone shows the same shots. Simulate is unchanged: dots, no zone.

In the swiped-up sheet, under "Why this shot", a legend: the ramp as a bar with "Best spot" at one end and "1 stroke worse" at the other.

## Interface

```ts
// lib/landingZone.ts (pure)
export const ZONE_SPAN_STROKES = 1
export const ZONE_MAX_OPACITY = 0.55
export interface ZoneCell { r: number; c: number; t: number; opacity: number } // t in [0, 1], 0 is the best spot
export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): ZoneCell[]
export function zoneFeatures(meta: Meta, cells: ZoneCell[]): FeatureCollection // one square per cell, with `colour` and `opacity`

// lib/heatmap.ts
export function rampColour(t: number): RGB // the six stops, t clamped to [0, 1]
```

## Slices

1. **Zone cells.** `rampColour` and `landingZone`. Tests on the toy hole: a single finish gives its cell and the neighbours inside the grid; the best cell has `t` 0 and a cell a stroke or more worse has `t` 1; an out of bounds cell has `t` 1; the largest opacity is 0.55 and a cell with fewer finishes nearby is fainter; no finishes gives no cells.
2. **Features.** `zoneFeatures`. Tests: one closed five-point square per cell at the cell's corners, carrying its colour and opacity.
3. **Map and sheet.** The fill layer in `AimTarget`, the toggle in `HoleMap`, `panelParts` (`landingZone` replaces `spreadToggle`), the legend in `PlayDetails`.

## Done when

In Play at 375 px wide, with a ball on the hole 10 tee, a coloured patch shows around the ring and nowhere else, it moves when the ring is dragged, and the map button hides and shows it.

## Pitfalls

- The colours are relative to the best cell in the zone, so the same colour means different stroke counts on different shots. The legend says "1 stroke worse" for that reason; do not label it in absolute strokes.
- Red is already reserved for out of bounds and the worst heat map stop (`docs/design.md` section 3), so the zone adds no new use of it.
- `--rec` stays on at most three elements; the zone uses the ramp, never `--rec`.
- A penalty finish is recorded where the ball went in, so water and out of bounds cells are part of the zone. That is wanted: it shows the trouble in reach.
