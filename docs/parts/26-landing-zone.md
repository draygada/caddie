# Part 26: Landing zone

Branch `part/26-landing-zone`. Scope: `app/src/lib/landingZone.ts` and its test, `app/src/lib/heatmap.ts` (the ramp is shared), `app/src/store.ts` and `aimStore.test.ts`, `app/src/components/AimTarget.tsx`, `HoleMap.tsx`, `HoleScreen.tsx`, `PlayDetails.tsx` and their tests. Depends on parts 22 and 25.

## Purpose

On the course the player wants to see where to hope the ball finishes, not only a line and a ring. This part draws the landing zone: two outlines around where the caddie's recommended shot is likely to finish. It never covers the whole hole. The strokes-to-go heat map that part 21 removed stays removed.

## What is drawn

The zone is the caddie's recommendation: it is built from 200 simulated shots with the recommended club and aim, and it does not move when the player drags the ring or picks another club. The point of the screen is that the caddie says where to hit for the best score, and the ring is how the player explores other options against it. While the ring is on the caddie's aim the zone costs no new sampling (they are the same 200 shots).

- **Two ellipses.** An ellipse is fitted to the finishes: its centre is their mean and its shape and tilt come from their covariance, so it is long where the shots spread long. The inner ellipse is scaled to hold half of the finishes and the outer to hold nine in ten, by taking the distance (measured in the ellipse's own shape) that half, or nine in ten, of the actual finishes fall within. So the two shares are true of the shots drawn, not assumed from a bell curve. Half and nine in ten are the usual pair for a spread: the likely result and nearly all results. Each axis has a floor of half a cell (2.5 m) of standard deviation so the shape never collapses to a line.
- **Outlines, not a wash.** Each ellipse is drawn as a white outline with a dark casing, so it reads over grass in sunlight: the inner one solid, the outer one dashed and thinner. Inside, a faint white fill, a little stronger in the inner one. This is the "dispersion as a shape" of `docs/design.md` section 2.
- **Why an ellipse and not the cells.** Regions built cell by cell were tried first: on the hole 10 tee they came out as a jagged outline with stray islands. The ellipse gives up some truth for that: it does not bend around a bunker or a tree line the way the shots do.
- **Red is trouble only.** A water or out of bounds cell that at least one of the shots finished in is filled red. Nothing else in the zone is red.
- **The caddie's aim.** Once the player moves the ring or picks another club, a small marker labelled "Caddie" with the recommended club stays at the caddie's aim point, so the zone has an owner.
- The zone sits under the aim line, the ring and the distance pills, and above the terrain outlines.

## The number on the ring

The ring's pill gains one absolute number for the aim in force, in both modes: the share of its 200 shots that finish on the fairway, or on the green when the green share is at least the fairway share. "Driver · 252 yd · fairway 50%", "8 iron · 142 yd · green 51%". It changes as the ring moves, which is what makes exploring worth it, and it lets two shots be compared, which the outlines alone do not.

The distance on the pill is how far the club goes on average from this lie, not the distance to the ring. The two are the same while the ring sits where the club reaches, which is where the caddie puts it. When the player drags the ring past the longest club, or picks a club shorter than the ring is far, the pill still says what the club does ("Driver · 229 yd"), and the second pill says what is left to the pin from where the club stops on the aim line. Before this, a driver aimed at a point 337 yards away read "Driver · 337 yd". The solid aim line ends where the club stops and the club's pill sits there; a thin line runs on to the ring when the ring is somewhere else, and the dashed line to the pin starts where the club stops. `Aim` carries these as `clubM`, `restM` and `stop`; `toTargetM` and `toPinM` keep their part 22 meaning.

## History

Three earlier versions were built and set aside, in this order: coloured 5 m squares; a smooth blurred patch; the same patch from red to yellow. A design critique (saved under `.impeccable/critique/`) found that the patch differed from the grass beside it by 1.64 to 1 at best and 1.08 to 1 over rough, that red for "land here" collided with red for out of bounds and penalty dots, and that colouring each shot against its own typical result made a poor shot look as good as a strong one. The outlines and the number answer those three findings. Cell by cell regions were the first outline tried and were replaced by the ellipses (see above).

## Controls

The map button at the top left of Play stays what part 25 made it: it shows or hides the shot spread (the finish dots) for the ring's aim and starts off. The landing zone has no switch; it is always drawn in Play while there is a shot to recommend. Simulate is unchanged apart from the number on the ring: dots, no zone.

In the swiped-up sheet, under "Why this shot", a legend of two lines: "Solid line: half of these shots finish inside" and "Dashed line: nine in ten".

## Interface

```ts
// lib/landingZone.ts (pure)
export const ZONE_LEVELS = { inner: 0.5, outer: 0.9 }
export interface Zone {
  cx: number; cy: number          // the mean finish, grid metres
  theta: number                   // direction of the long axis, radians from +x
  a: number; b: number            // standard deviation along the long and the short axis, metres
  inner: number; outer: number    // scale of each ellipse, in standard deviations
  penalty: number[]               // flat indices of water and OB cells a shot finished in
}
export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): Zone | null
export function zoneDistance(zone: Zone, p: XY): number // in standard deviations; inside the inner ellipse when <= zone.inner
export function zoneFeatures(meta: Meta, zone: Zone): FeatureCollection // two polygons and the penalty squares, `kind` in inner | outer | penalty

// store.ts
export function recommendedOutcome(s): ActionOutcome | null
export function recommendedAim(s): Aim | null

// AimTarget.tsx
export function targetLabel(aim: Aim, share?: ActionOutcome['share']): string
```

## Slices

1. **Ellipses.** `landingZone` and `zoneDistance`. Tests on the toy hole: no finishes gives null; at least half of the finishes are within the inner scale and nine in ten within the outer; shots spread along the hole give a long axis along the hole; a single finish still has a shape (the floor); water and out of bounds cells a shot finished in are listed as penalty.
2. **Features.** `zoneFeatures`. Tests: one closed ring per ellipse whose points all sit at that ellipse's scale; one square per penalty cell.
3. **Recommended outcome and aim.** `recommendedOutcome` and `recommendedAim` in the store. Tests: equal to the outcome and aim in force before the target moves; unchanged after `setTarget` and `setAimClub`.
4. **Map and sheet.** The layers in `AimTarget`, the "Caddie" marker, the number on the ring's pill, the legend in `PlayDetails`. Tests on `targetLabel` and the legend copy.

The branch history has more commits than slices, because the three earlier versions were built first.

## Done when

In Play at 375 px wide, with a ball on the hole 10 tee, two white ellipses show around the caddie's landing area and nowhere else, the ring's pill reads "Driver · 252 yd · fairway 50%" or the like, and after the ring is dragged the outlines stay put with a "Caddie" marker at the recommended aim.

## Pitfalls

- `--rec` stays on at most three elements; the zone is white and dark, never `--rec`.
- A penalty finish is recorded where the ball went in, so water and out of bounds cells can be marked. That is wanted: it shows the trouble in reach.
- A cluster of short mishits pulls the ellipse back and stretches it. That is what the shots do; do not trim them out.
- The share on the pill is from 200 draws, so it moves by a few points between nearby aims. Round it to a whole percent and do not show decimals.
