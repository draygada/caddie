# Part 26: Landing zone

Branch `part/26-landing-zone`. Scope: `app/src/lib/landingZone.ts` and its test, `app/src/lib/heatmap.ts` (the ramp is shared), `app/src/store.ts` and `aimStore.test.ts`, `app/src/components/AimTarget.tsx`, `HoleMap.tsx`, `HoleScreen.tsx`, `PlayDetails.tsx` and their tests. Depends on parts 22 and 25.

## Purpose

On the course the player wants to see where to hope the ball finishes, not only a line and a ring. This part draws the landing zone: two outlines around where the caddie's recommended shot is likely to finish. It never covers the whole hole. The strokes-to-go heat map that part 21 removed stays removed.

## What is drawn

The zone is the caddie's recommendation: it is built from 200 simulated shots with the recommended club and aim, and it does not move when the player drags the ring or picks another club. The point of the screen is that the caddie says where to hit for the best score, and the ring is how the player explores other options against it. While the ring is on the caddie's aim the zone costs no new sampling (they are the same 200 shots).

- **Two regions.** The inner region is the smallest patch of grid cells that holds half of the finishes; the outer region holds nine in ten. Cells are taken in order of how many finishes land in and around them (the counts spread with a Gaussian of one cell, 5 m, standard deviation, out to two cells), densest first, until the region holds its share. Half and nine in ten are the usual pair for a spread: the likely result and nearly all results.
- **Outlines, not a wash.** Each region is drawn as a white outline with a dark casing, so it reads over grass in sunlight: the inner one solid, the outer one dashed and thinner. Inside, a faint white fill, a little stronger in the inner region. The outlines follow the 5 m cells and are not smoothed, as `docs/design.md` section 5 asks.
- **Red is trouble only.** Water and out of bounds cells inside the outer region are filled red. Nothing else in the zone is red.
- **The caddie's aim.** Once the player moves the ring or picks another club, a small marker labelled "Caddie" with the recommended club stays at the caddie's aim point, so the zone has an owner.
- The zone sits under the aim line, the ring and the distance pills, and above the terrain outlines.

## The number on the ring

The ring's pill gains one absolute number for the aim in force, in both modes: the share of its 200 shots that finish on the fairway, or on the green when the green share is at least the fairway share. "Driver · 252 yd · fairway 50%", "8 iron · 142 yd · green 51%". It changes as the ring moves, which is what makes exploring worth it, and it lets two shots be compared, which the outlines alone do not.

## History

Three earlier versions were built and set aside, in this order: coloured 5 m squares; a smooth blurred patch; the same patch from red to yellow. A design critique (saved under `.impeccable/critique/`) found that the patch differed from the grass beside it by 1.64 to 1 at best and 1.08 to 1 over rough, that red for "land here" collided with red for out of bounds and penalty dots, and that colouring each shot against its own typical result made a poor shot look as good as a strong one. The outlines and the number answer those three findings.

## Controls

The map button at the top left of Play stays what part 25 made it: it shows or hides the shot spread (the finish dots) for the ring's aim and starts off. The landing zone has no switch; it is always drawn in Play while there is a shot to recommend. Simulate is unchanged apart from the number on the ring: dots, no zone.

In the swiped-up sheet, under "Why this shot", a legend of two lines: "Solid line: half of these shots finish inside" and "Dashed line: nine in ten".

## Interface

```ts
// lib/landingZone.ts (pure)
export const ZONE_LEVELS = { inner: 0.5, outer: 0.9 }
export interface Zone { inner: number[]; outer: number[]; penalty: number[] } // flat cell indices; inner is part of outer; penalty is the water and OB cells of outer
export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): Zone | null
export function zoneFeatures(meta: Meta, zone: Zone): FeatureCollection // fills per cell and outline segments, `kind` in inner | outer | penalty | inner-line | outer-line

// store.ts
export function recommendedOutcome(s): ActionOutcome | null
export function recommendedAim(s): Aim | null

// AimTarget.tsx
export function targetLabel(aim: Aim, share?: ActionOutcome['share']): string
```

## Slices

1. **Regions.** `landingZone`. Tests on the toy hole: no finishes gives null; the inner region holds at least half of the finishes and would not without its last cell; the outer holds nine in ten and contains the inner; a lone stray finish is left outside; water and out of bounds cells of the outer region are listed as penalty.
2. **Features.** `zoneFeatures`. Tests: one square per cell with its kind; a lone cell has four outline segments and two cells side by side have six.
3. **Recommended outcome and aim.** `recommendedOutcome` and `recommendedAim` in the store. Tests: equal to the outcome and aim in force before the target moves; unchanged after `setTarget` and `setAimClub`.
4. **Map and sheet.** The layers in `AimTarget`, the "Caddie" marker, the number on the ring's pill, the legend in `PlayDetails`. Tests on `targetLabel` and the legend copy.

The branch history has more commits than slices, because the three earlier versions were built first.

## Done when

In Play at 375 px wide, with a ball on the hole 10 tee, two white outlines show around the caddie's landing area and nowhere else, the ring's pill reads "Driver · 252 yd · fairway 50%" or the like, and after the ring is dragged the outlines stay put with a "Caddie" marker at the recommended aim.

## Pitfalls

- `--rec` stays on at most three elements; the zone is white and dark, never `--rec`.
- A penalty finish is recorded where the ball went in, so water and out of bounds cells can be part of the outer region. That is wanted: it shows the trouble in reach.
- The outer region can come in more than one piece when misses cluster (a mishit short, a tree stop). That is what the shots do; do not join the pieces.
- The share on the pill is from 200 draws, so it moves by a few points between nearby aims. Round it to a whole percent and do not show decimals.
