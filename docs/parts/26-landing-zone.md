# Part 26: Landing zone

Branch `part/26-landing-zone`. Scope: `app/src/lib/landingZone.ts` and its test, `app/src/lib/heatmap.ts` (the ramp is shared), `app/src/store.ts` and `aimStore.test.ts`, `app/src/components/AimTarget.tsx`, `HoleMap.tsx`, `HoleScreen.tsx`, `PlayDetails.tsx` and their tests. Depends on parts 22 and 25.

## Purpose

On the course the player wants to see where to hope the ball finishes, not only a line and a ring. This part draws the landing zone: one ring around where the caddie's recommended shot is likely to finish. It never covers the whole hole. The strokes-to-go heat map that part 21 removed stays removed.

## What is drawn

The zone is the caddie's recommendation: it is built from 200 simulated shots with the recommended club and aim, and it does not move when the player drags the ring or picks another club. The point of the screen is that the caddie says where to hit for the best score, and the ring is how the player explores other options against it. While the ring is on the caddie's aim the zone costs no new sampling (they are the same 200 shots).

- **One ellipse.** An ellipse is fitted to the finishes: its centre is their mean and its shape and tilt come from their covariance, so it is long where the shots spread long. It is scaled to hold half of the finishes, by taking the distance (measured in the ellipse's own shape) that half of the actual finishes fall within. So the share is true of the shots drawn, not assumed from a bell curve. Each axis has a floor of half a cell (2.5 m) of standard deviation so the shape never collapses to a line. A second, dashed ellipse holding nine in ten of the finishes was built first and removed at the owner's request: with a wide spread it covered much of the hole and said little.
- **An outline, not a wash.** The ellipse is drawn as a solid white outline with a dark casing, so it reads over grass in sunlight, with a faint white fill inside. This is the "dispersion as a shape" of `docs/design.md` section 2.
- **Why an ellipse and not the cells.** Regions built cell by cell were tried first: on the hole 10 tee they came out as a jagged outline with stray islands. The ellipse gives up some truth for that: it does not bend around a bunker or a tree line the way the shots do.
- **Red is trouble only.** A water or out of bounds cell that at least one of the shots finished in is filled red. Nothing else in the zone is red.
- **The caddie's aim.** Once the player moves the ring or picks another club, a small marker labelled "Caddie" with the recommended club stays at the caddie's aim point, so the zone has an owner.
- The zone sits under the aim line, the ring and the distance pills, and above the terrain outlines.

## The number on the ring

The ring's pill gains one absolute number for the aim in force, in both modes: the share of its 200 shots that finish on the fairway, or on the green when the green share is at least the fairway share. "Driver · 252 yd · fairway 50%", "8 iron · 142 yd · green 51%". It changes as the ring moves, which is what makes exploring worth it, and it lets two shots be compared, which the outlines alone do not.

The ring is an aim point and goes wherever the player puts it, including past every club (a tree behind the green, the green itself from the tee). What the shot does is shown separately when the two differ: the solid aim line ends where the ball stops on that line on average, a thin line runs on from there to the ring, and the dashed line to the pin starts at the ring, so the lines always meet at the ring. The club's pill sits where the ball stops and reads that distance ("Driver · 229 yd"), with what is left to the pin from there on a second line; the separate distance pill on the dashed line is hidden in that case, because its figure would not be the length of the line it sits on. The ball stops at the ring when the ring is within reach, at the longest club's distance when it is past every club, and at a chosen club's distance when the player picked one. `Aim` carries this as `stop`, `stopM` and `restM`; `toTargetM` and `toPinM` keep their part 22 meaning, measured from the ring. Two other behaviours were tried and dropped: the pill on a far ring reading the distance to the ring ("Driver · 337 yd"), and a ring that could not leave the clubs' reach, which the owner found blocked them from aiming at the green.

## History

Three earlier versions were built and set aside, in this order: coloured 5 m squares; a smooth blurred patch; the same patch from red to yellow. A design critique (saved under `.impeccable/critique/`) found that the patch differed from the grass beside it by 1.64 to 1 at best and 1.08 to 1 over rough, that red for "land here" collided with red for out of bounds and penalty dots, and that colouring each shot against its own typical result made a poor shot look as good as a strong one. The outlines and the number answer those three findings. Cell by cell regions were the first outline tried and were replaced by the ellipses (see above).

## Controls

**One top bar.** The hole pill of part 25 becomes one bar across the top of the Play map, edge to edge with an 8 px inset, so the top of the screen is a single surface. Left half: the previous and next arrows around "Hole 10" and its yardage and par, as before. Right half, after a divider: what the caddie recommends from here, whatever the player has done with the ring, in two lines that match the hole half: the recommended club ("Driver") over "Caddie pick · 229 yd", the distance to the middle of its landing zone, which is the club's average distance on the caddie's line. With no shot to recommend (no ball, or on the green) it reads "No pick yet" over "Caddie pick", so the bar keeps its shape. The bar is one row, 50 px tall; a three line version with its own label line was 67 px and mostly empty. The right half is not a button. A separate card under the pill was built first and replaced: with the pill, the card, the attribution and two buttons the top of the map was five floating pieces.

**The two map buttons** sit under the bar on the right: recenter, then the shot spread button of part 25 (moved from the top left; otherwise unchanged, it shows or hides the finish dots for the ring's aim and starts off). The attribution sits under the bar on the left. The landing zone has no switch; it is always drawn in Play while there is a shot to recommend. Simulate is unchanged apart from the number on the ring: dots, no zone, no bar.

In the swiped-up sheet, under "Why this shot", a legend of one line: "Half of these shots finish inside the ring".

## Interface

```ts
// lib/landingZone.ts (pure)
export const ZONE_SHARE = 0.5
export interface Zone {
  cx: number; cy: number          // the mean finish, grid metres
  theta: number                   // direction of the long axis, radians from +x
  a: number; b: number            // standard deviation along the long and the short axis, metres
  scale: number                   // scale of the ellipse, in standard deviations
  penalty: number[]               // flat indices of water and OB cells a shot finished in
}
export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): Zone | null
export function zoneDistance(zone: Zone, p: XY): number // in standard deviations; inside the ellipse when <= zone.scale
export function zoneFeatures(meta: Meta, zone: Zone): FeatureCollection // the ellipse and the penalty squares, `kind` in ring | penalty

// store.ts
export function recommendedOutcome(s): ActionOutcome | null
export function recommendedAim(s): Aim | null

// AimTarget.tsx
export function targetLabel(aim: Aim, share?: ActionOutcome['share']): string
```

## Slices

1. **Ellipses.** `landingZone` and `zoneDistance`. Tests on the toy hole: no finishes gives null; half of the finishes are within the scale; shots spread along the hole give a long axis along the hole; a single finish still has a shape (the floor); water and out of bounds cells a shot finished in are listed as penalty.
2. **Features.** `zoneFeatures`. Tests: one closed ring whose points all sit at the ellipse's scale; one square per penalty cell.
3. **Recommended outcome and aim.** `recommendedOutcome` and `recommendedAim` in the store. Tests: equal to the outcome and aim in force before the target moves; unchanged after `setTarget` and `setAimClub`.
4. **Map and sheet.** The layers in `AimTarget`, the "Caddie" marker, the number on the ring's pill, the legend in `PlayDetails`. Tests on `targetLabel` and the legend copy.
5. **Top bar.** `CaddieBox` and `caddieBoxLines` inside `HolePill`, which becomes the full width bar; the two map buttons under it. Tests: the two lines for an aim; the fallback lines without one.

The branch history has more commits than slices, because the three earlier versions were built first.

## Done when

In Play at 375 px wide, with a ball on the hole 10 tee, one white ellipse shows around the caddie's landing area and nowhere else, the ring's pill reads "Driver · 252 yd · fairway 50%" or the like, and after the ring is dragged the outlines stay put with a "Caddie" marker at the recommended aim.

## Pitfalls

- `--rec` stays on at most three elements; the zone is white and dark, never `--rec`.
- A penalty finish is recorded where the ball went in, so water and out of bounds cells can be marked. That is wanted: it shows the trouble in reach.
- A cluster of short mishits pulls the ellipse back and stretches it. That is what the shots do; do not trim them out.
- The share on the pill is from 200 draws, so it moves by a few points between nearby aims. Round it to a whole percent and do not show decimals.
