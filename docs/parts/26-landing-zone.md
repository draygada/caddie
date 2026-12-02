# Part 26: Landing zone

Branch `part/26-landing-zone`. Scope: `app/src/lib/landingZone.ts` and its test, `app/src/lib/heatmap.ts` (the ramp is shared), `app/src/store.ts` and `aimStore.test.ts`, `app/src/components/AimTarget.tsx`, `HoleMap.tsx`, `HoleScreen.tsx`, `PlayDetails.tsx` and their tests. Depends on parts 22 and 25.

## Purpose

On the course the player wants to see where to aim, not only a line and a ring. This part draws the aim zone: a circle around the aim points that are as good as the best one. It never covers the whole hole. The strokes-to-go heat map that part 21 removed stays removed. (The file and branch keep the name "landing zone" from the first versions, which drew where the ball lands.)

## What is drawn

**The circle is where to aim.** The owner's rule: the big circle on the map is the most ideal place to aim to minimise the score. So the circle is not where the ball lands; it is the set of aim points that are as good as the best one, near enough.

- **The options.** From the ball, every club the player may hit from this lie, aimed from 30 degrees left of the pin to 30 degrees right in 2 degree steps. Each option is scored by its expected strokes to hole out: 200 simulated shots, each costing one stroke plus the value grid where it finishes (the same rollout as part 12, with the same 200 random draws for every option, so two options are compared on the same luck).
- **The good ones.** The best option, and every option within a tenth of a stroke of it. A tenth is a display choice: small enough that nothing in the circle costs a real stroke over a few holes, large enough that the circle is not a single dot when the model cannot tell two aims apart. The caddie's own pick is always counted as a good one, so the ring it draws is never outside the circle.
- **The circle.** Each good option has an aim point: the club's average distance along its line. The circle is an ellipse around those points, turned to lie along them, with two cells (10 m) of margin, because nobody aims to within less than that and a thinner strip was hard to see. With one club it is a strip across the line of play (aim anywhere along it); when two clubs are both good it is deeper. When aim matters a lot it is small; when the player's spread is so wide that aim hardly matters it is wide, which is the honest picture.
- **Drawn** as a solid white outline with a dark casing and a faint white fill, so it reads over grass in sunlight. Nothing in it is red.
- **It belongs to the caddie.** It does not move when the player drags the ring or picks a club; it moves when the ball does. It is worked out once per 5 m cell the ball is in.
- **The caddie's aim.** Once the player moves the ring or picks another club, a small marker labelled "Caddie" with the recommended club stays at the caddie's aim point. Changed on 2026-12-02 at the owner's request: the marker is the dot alone, with no text. The caddie's club is already in the top bar.
- The circle sits under the aim line, the ring and the distance pills, and above the terrain outlines.

**Where the ball lands** is the shot spread, on its map button: the finish dots for the ring's aim.

## History

Built and set aside, in order, each at the owner's direction or after a design critique (saved under `.impeccable/critique/`): coloured 5 m squares over where the shots finish; the same as a blurred patch; that patch from red to yellow; outlines around the cells holding half and nine in ten of the finishes; two fitted ellipses for the same; one ellipse holding half of the finishes. All of those drew where the ball lands. The owner then said what the circle is for: where to aim. The landing versions answered a different question.

## The number on the ring

The ring's pill reads the club and its distance, "Driver · 252 yd", and under it what that leaves to the pin. It carried a fairway or green share at first ("fairway 50%"); the owner had it removed, because a low number on a shot aimed down the fairway read as a fault. Where the shots finish stays in the sheet, under "Why this shot".

**The pill reads two distances (changed on 2026-12-02 at the owner's request).** The club left the pill: it is in the top bar and in the bottom bar. The pill now says the two things a player wants when they tap around, in plain words: "To target · 150 yd" and under it "Target to pin · 100 yd". Both are measured from the ring itself (`toTargetM` and `toPinM`), and the pill sits on the ring, including when the ring is past every club. What the chosen club does in that case is still drawn by the lines (next paragraph), not by the pill.

**Two pills, one on each line (same day, second request).** The two distances no longer share a pill at the ring. "266 yd to target" sits at the middle of the line from the ball to the ring, and "38 yd to pin" at the middle of the line from the ring to the pin, so each number is on the stretch of ground it measures. The yardage comes first at the pill's normal size; the words after it are much smaller (10 px) and lighter. Part 29 merged two pills into one because they ran into each other at the ring; at the middles of the two lines they are apart unless one of the lines is very short.

The ring is an aim point and goes wherever the player puts it, including past every club (a tree behind the green, the green itself from the tee). What the shot does is shown separately when the two differ: the solid aim line ends where the ball stops on that line on average, a thin line runs on from there to the ring, and the dashed line to the pin starts at the ring, so the lines always meet at the ring. The club's pill sits where the ball stops and reads that distance ("Driver · 229 yd"), with what is left to the pin from there on a second line; the separate distance pill on the dashed line is hidden in that case, because its figure would not be the length of the line it sits on. The ball stops at the ring when the ring is within reach, at the longest club's distance when it is past every club, and at a chosen club's distance when the player picked one. `Aim` carries this as `stop`, `stopM` and `restM`; `toTargetM` and `toPinM` keep their part 22 meaning, measured from the ring. Two other behaviours were tried and dropped: the pill on a far ring reading the distance to the ring ("Driver · 337 yd"), and a ring that could not leave the clubs' reach, which the owner found blocked them from aiming at the green.

## Controls

**One top bar.** The hole pill of part 25 becomes one bar across the top of the Play map, edge to edge with an 8 px inset, so the top of the screen is a single surface. Left half: the previous and next arrows around "Hole 10" and its yardage and par, as before. Right half, after a divider: what the caddie recommends from here, whatever the player has done with the ring, in two lines that match the hole half: the recommended club ("Driver") over "Caddie pick · 229 yd", the distance to its aim point, which is the club's average distance on the caddie's line. With no shot to recommend (no ball, or on the green) it reads "No pick yet" over "Caddie pick", so the bar keeps its shape. The bar is one row, 50 px tall; a three line version with its own label line was 67 px and mostly empty. The right half is not a button. A separate card under the pill was built first and replaced: with the pill, the card, the attribution and two buttons the top of the map was five floating pieces.

**The two map buttons** sit under the bar on the right: recenter, then the shot spread button of part 25 (moved from the top left; otherwise unchanged, it shows or hides the finish dots for the ring's aim and starts off). The attribution sits under the bar on the left. The aim zone has no switch; it is always drawn in Play while there is a shot to recommend. Simulate is unchanged apart from the number on the ring: dots, no zone, no bar.

In the swiped-up sheet, under "Why this shot", a legend of one line: "Aim anywhere in the circle: every spot is within a tenth of a stroke of the best".

## Interface

```ts
// lib/aimZone.ts (pure)
export const AIM_ZONE_STROKES = 0.1          // how much worse than the best an aim may be
export const AIM_ZONE_DIRS: number[]         // -30 to 30 degrees in steps of 2
export interface AimOption { club: string; dir_deg: number; expected: number; at: XY } // `at` is the aim point
export function aimOptions(b, player, ball, lie, mode): AimOption[]
export function goodAims(options: AimOption[], keep?: XY): XY[]   // aim points within AIM_ZONE_STROKES of the best, plus `keep`
export const AIM_ZONE_MARGIN_CELLS = 2
export function aimZone(meta: Meta, points: XY[]): Zone | null    // the ellipse around them

// lib/landingZone.ts (pure): the ellipse type and its drawing, shared
export interface Zone { cx: number; cy: number; theta: number; a: number; b: number; scale: number; penalty: number[] }
export function zoneDistance(zone: Zone, p: XY): number
export function zoneFeatures(meta: Meta, zone: Zone | null): FeatureCollection

// store.ts
export function recommendedAim(s): Aim | null
export function currentAimZone(s): Zone | null   // memoised per ball cell

// AimTarget.tsx
export function targetLabel(aim: Aim): string
```

## Slices

1. **Aim options and the good ones.** `aimOptions`, `goodAims`. Tests on a strip hole: every allowed club at every direction is scored; the best is kept; an option more than a tenth of a stroke worse is dropped; the caddie's point is always kept.
2. **The circle.** `aimZone` with `zoneFeatures`. Tests: no points gives null; every point is inside; a lone point gives a circle of two cells radius; points strung across the hole give an ellipse lying across it.
3. **Recommended aim and the zone in the store.** `recommendedAim` and `currentAimZone`. Tests: the aim is equal to the aim in force before the target moves and unchanged after `setTarget` and `setAimClub`; the zone is the same object for two ball positions in one cell and does not change when the target moves.
4. **Map and sheet.** The layers in `AimTarget`, the "Caddie" marker, the number on the ring's pill, the legend in `PlayDetails`. Tests on `targetLabel` and the legend copy.
5. **Top bar.** `CaddieBox` and `caddieBoxLines` inside `HolePill`, which becomes the full width bar; the two map buttons under it. Tests: the two lines for an aim; the fallback lines without one.

The branch history has more commits than slices, because the three earlier versions were built first.

## Done when

In Play at 375 px wide, with a ball on the hole 10 tee, one white ellipse shows around the best places to aim and nowhere else, the ring's pill reads "Driver · 252 yd" or the like, and after the ring is dragged the outlines stay put with a "Caddie" marker at the recommended aim.

## Pitfalls

- `--rec` stays on at most three elements; the zone is white and dark, never `--rec`.
- The circle is as wide as the model's indifference. With a wide spread it is wide, and that is the finding, not a bug: do not shrink it to look decisive.
- Scoring every option runs about 370 rollouts of 200 shots. It took 30 to 170 ms in a test run; keep it to once per cell, never per GPS fix.
