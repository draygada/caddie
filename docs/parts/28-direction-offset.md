# Part 28: A direction offset for each club

Branch `part/28-direction-offset`, on top of part 27. Scope: `solver/caddie/dispersion.py`, `mdp.py`, `online.py`, `value_iteration.py`, `export.py` and their tests; `app/src/lib/types.ts`, `shot.ts`, `learn.ts` and their tests; `app/public/data/player.json` and `app/public/data/{10,11,12}/drop/`. Changes the Dispersion and Fit decisions and the data contract in the root file.

## Purpose

The model said a club misses left and right equally. Real golfers do not: the owner's sand wedge session sits left of the target on average and the 9 iron session right, and published data shows 25 handicap golfers miss right more than left with the driver. Without an offset the model counts a steady miss to one side as plain inaccuracy and never aims the other way to cancel it. This part gives every club an average direction offset, uses the owner's own for the clubs they measured, and a published figure for the clubs they have not.

## The model

Direction becomes `theta ~ N(mu_theta, sigma_theta)` in degrees, positive to the golfer's right. `mu_theta` is new, per club, and is not scaled by the lie; `sigma_theta` is scaled by the lie as before. Everything that draws a shot adds it: the solver's transition (`mdp.py`), the solver's online rollout (`online.py`), the app's `sampleShot` (`shot.ts`), and the tree check on the mean flight (`value_iteration.py`, `clearAim` in `shot.ts`). With `mu_theta = 0` nothing changes.

`player.json` gains `mu_theta_deg` on every club. A file without it reads as 0, so older player files and the toy fixtures stay valid.

## Where each club's offset comes from

- **A measured club (the owner's sand wedge and 9 iron).** The mean of `degrees(atan2(lateral, carry))` over its shots. Its spread is then measured about that mean, not about zero: the conjugate update for the direction variance folds in `(theta - mu_theta)^2`. So a steady pull stops being counted as spread, and the club's `sigma_theta` comes down.
- **Driver, and the clubs hit off the tee (3 wood, 5 hybrid), when not measured.** From Shot Scope data for 25 handicap golfers, as published by MyGolfSpy ("Left Versus Right Miss Off The Tee"): driver, 19 percent of tee shots miss left, 47 percent find the fairway, 28 percent miss right; all clubs off the tee, 19, 46 and 27. For a normal direction error and a fairway of any width centred on the aim, those two miss rates fix the offset in units of the spread: `mu / sigma = -(z(L) + z(1 - R)) / 2`, with `z` the standard normal quantile, L the left rate and R the right rate. That gives 0.148 sigma to the right for the driver and 0.133 sigma for the 5 hybrid. The offset in degrees is that times the club's `sigma_theta`.
- **Irons and wedges, when not measured (7 iron).** Zero. The same source's iron data ("How Iron Miss Patterns Change As Handicap Drops") says left and right misses show no trend by handicap, and its 20 handicap table has 9 percent left and 9 percent right over all approaches.
- **The other seven clubs** are filled by `interpolate_clubs` as before, the offset linear in carry between the two nearest sampled clubs like every other parameter. Partial wedges copy the sand wedge's.

## What this is and is not

- The published figures are an average over many 25 handicap golfers. They are a prior for the owner, not a measurement of the owner. The clubs that use them stay marked `sampled: false`.
- No shots are made up. `shots.csv` holds only the owner's two sessions.
- The source's rows sum to 94 and 92 percent; the rest (penalties and the like) is not split by side, and the rates are used as printed. One of the site's own writers has called the reliability of this data into question, and the 25 handicap left rate is lower than the neighbouring groups'. It is the best public figure found, not a strong one.
- The offset from the tee is small: about 1.5 degrees with the current spread, some 6 yards at driver distance.
- The owner's two measured clubs lean opposite ways after one session each. An offset from one session is weak; a second session of the same club is the check.
- The sign of OFFLINE in the export is still taken as negative for left and was not confirmed. With part 27 it did not matter. Now it does: if it is the other way round, the two measured offsets flip.

## Learning on the course (part 15)

`update_club_stats` and the app's `updateClubStats` take the club's `mu_theta` and fold in `(theta - mu_theta)^2`. The offset itself is not learned on the course; that needs a model for the mean and is left out.

## Interface

```python
# dispersion.py
@dataclass
class ClubParams: ...; mu_theta_deg: float = 0.0
TEE_MISS_25: dict[str, tuple[float, float]]        # club -> (left rate, right rate), the published figures
def offset_in_sigmas(left: float, right: float) -> float
def update_club_stats(stats, carry, total, lateral, mu_theta_deg=0.0) -> ClubStats
```

```ts
// types.ts
interface ClubParams { ...; mu_theta_deg?: number }
// learn.ts
export function updateClubStats(s, carry, total, lateral, muThetaDeg = 0): ClubStats
```

## Slices

1. **Offset from miss rates.** `offset_in_sigmas`. Tests: equal rates give 0; the driver's 19 and 28 give 0.148 and the tee clubs' 19 and 27 give 0.133, to three places; swapping the rates flips the sign.
2. **Fit.** Measured clubs get the mean angle and a spread about it; unmeasured tee clubs get the published offset; an unmeasured iron gets 0; `player.json` carries the field and reads without it. Tests on synthetic shots with a known offset.
3. **Solver draws.** `mdp.py`, `online.py`, the tree check. Tests: with an offset the mean lateral landing moves by `carry * sin(mu)`; with 0 every existing test passes unchanged.
4. **App draws and learning.** `sampleShot`, `clearAim`, `updateClubStats`, `learnedPlayer`. Tests mirror slice 3, and a learned player keeps its offset.
5. **Ship.** Refit, solve holes 10, 11 and 12 in drop mode, commit the bundles and `player.json`.

## Done when

The shipped `player.json` has a non-zero `mu_theta_deg` on the driver, the sand wedge and the 9 iron, and in the app the finish dots for a driver aimed at the pin sit a little right of the line.

## Pitfalls

- The offset is the golfer's, not the lie's: do not multiply it by the lie's sigma multiplier.
- Python and TypeScript must add it in the same place, before the bearing is turned into a unit vector, or the app and the solver disagree about where shots go.
- The caddie's aim line will now point a little to the other side of a club's offset. That is the model compensating, not a bug.
