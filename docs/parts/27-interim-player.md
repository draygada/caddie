# Part 27: Interim player from the clubs measured so far

Branch `part/27-interim-player`. Scope: `solver/caddie/dispersion.py` (`build_player` and a helper), `solver/tests/test_dispersion.py`, `solver/scripts/stmax_to_shots.py` and `solver/tests/test_stmax.py` with its fixture, `solver/data/raw/stmax/` and `solver/data/raw/shots.csv`, `app/public/data/player.json` and `app/public/data/{10,11,12}/drop/`. Depends on part 02. Feeds part 19, which it does not replace.

## Purpose

The owner has launch monitor sessions for the sand wedge and the 9 iron and wants the app to play with their own distances now, before the 7 iron, 5 hybrid and driver sessions exist. `caddie fit` refuses to run unless all five sampled clubs have shots. This part lets it run on whichever of the five are there and fill the rest from the prior, clearly marked as not measured.

## What changes in the fit

- **Clubs with shots** are fitted exactly as in part 02.
- **The driver carry the priors are centred on.** With driver shots it is their mean carry, as before. Without them it is implied by the clubs that were measured: the mean, over those clubs, of the club's mean carry divided by its fraction of driver carry (`PRIOR_CARRY_FRACTION_OF_DRIVER`: driver 1.00, 5h 0.80, 7i 0.65, 9i 0.55, sw 0.40).
- **A sampled club with no shots** takes its carry and roll from its part 02 prior: carry at its fraction of the implied driver carry, roll 8 percent of carry. Its direction spread, distance spread and mishit rate `p` are the mean of the measured clubs' values, not the 15 handicap band. The owner's first sessions are why: the 9 iron and sand wedge came out at about 10 degrees and 13 to 14 percent, well wider than the band's 7 degrees and 8 percent, and a player with the band's spread on the driver and their own on the wedges would be told to hit driver far too freely. It is written with `sampled: false` and `stats: null`, like an interpolated club, so nothing downstream mistakes it for data, and the app's course learning (part 15) starts it from a prior built on these numbers.
- **The other seven clubs** are filled by `interpolate_clubs` as before.
- **Rough multipliers** are the contract defaults when there are no 7 iron shots.
- With none of the five clubs present the fit still fails.
- The fit logs one warning naming the clubs that were not measured.

## What the result is worth

Stated so nobody reads more into it than is there:

- The measured clubs, and the clubs filled in next to them (pitching wedge, partial wedges, 8 iron when the 9 iron is measured), are the owner's own numbers or close to them.
- The long clubs are a guess. The fractions in `PRIOR_CARRY_FRACTION_OF_DRIVER` are placeholders that part 02 flags as not confirmed, and how far a golfer hits a driver relative to a 9 iron varies from golfer to golfer. Their spread is borrowed from the short clubs the owner did hit, which is closer than a generic band but still not a measurement.
- The tee shot on a par 4 is a long club, so tee recommendations from an interim player are the weakest part of it.

This does not change the Data decision in the root file: the plan is still 50 shots with each of the five clubs and 100 with the driver. The interim player is replaced by part 19 when those exist.

## Interface

```python
# dispersion.py
def implied_driver_carry(mean_carry: dict[str, float]) -> float   # from the measured sampled clubs; raises if none
def build_player(shots_path, putting, handicap) -> Player         # same signature; no longer needs all five clubs
```

## Slices

1. **Implied driver carry.** Tests: with driver shots it is their mean; with only sw and 9i it is the mean of sw / 0.40 and 9i / 0.55; with no sampled club it raises.
2. **Fit with clubs missing.** Tests on a synthetic CSV with only sw and 9i: the player has all twelve clubs; sw and 9i are `sampled` with `stats`; driver, 5h and 7i are not sampled, have no stats, sit at their fraction of the implied driver carry, and share the mean direction spread, distance spread and `p` of sw and 9i; rough multipliers are the defaults; the full five club CSV gives the same player as before this part.
3. **Converter.** `scripts/stmax_to_shots.py` maps the launch monitor export to the canonical CSV. This is part 19's converter slice done early, because the data arrived; part 19 reuses it. Test on a golden file of five rows cut from the 9 iron session.
4. **The owner's shots.** The two sessions of 2026-11-23, saved as CSV in `solver/data/raw/stmax/` (9 iron, 50 shots; sand wedge, 40 shots), converted to `solver/data/raw/shots.csv`, fitted, and the drop bundles for holes 10, 11 and 12 solved and shipped with the new `player.json` in place of the sample player's (part 23).

## The export, as found

Two Numbers files, each one table: three title rows, a row of column names, a row of units, a row naming the club ("9 IRON", "SW"), one row per shot, and a last row of averages that is not a shot.

- **Units.** The units row says yards for OFFLINE, CARRY, ROLL and TOTAL. Converted to metres at 0.9144.
- **Columns used.** CARRY, TOTAL and OFFLINE. TOTAL is taken as printed; it is not always CARRY plus ROLL, because the monitor rounds each to a whole yard.
- **Sign of OFFLINE.** Taken as negative left of the target, for a right handed player (the HAND column says R). It was not confirmed with the owner. It does not change the fit: the direction model has its mean fixed at zero and uses only the square of the angle (part 02).
- **Lie.** Every shot is written as `mat`.
- **Nothing is dropped.** Topped and thin shots stay in; `p` is fitted from them.
- The sand wedge shots sit about 9 yards left of the target on average. The model has no term for a steady miss to one side, so that pull is counted as spread.

## Done when

`caddie fit` runs on a shots file with only sand wedge and 9 iron rows and writes a `player.json` the app loads, and the app's club distances for those two clubs match the owner's sessions.

## Pitfalls

- Do not delete mishits from the sessions: `p` is fitted from them.
- Yards: a missed conversion makes every club 9 percent short.
- An interim `player.json` looks like a real one. The warning in the fit log and the `sampled` flags are the only marks; say which clubs were measured in the PR that ships it.
