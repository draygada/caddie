# Part 30: a teed shot clears the trees in front of the tee

Branch `part/30-tee-clears-trees`. Scope: `solver/caddie/mdp.py`, `solver/caddie/value_iteration.py` (`clear_dir_index` only), `solver/caddie/online.py`, `solver/tests/test_mdp.py`, `solver/tests/test_value_iteration.py`, `app/src/lib/shot.ts` and its test, the three shipped bundles under `app/public/data/`. Depends on part 17.

## Purpose

On hole 12 the owner saw the caddie send a 3 wood from the tee far to the right, off the hole, with the driver straight up the fairway reading "fairway 1%". The cause is the climb rule of part 17. The mapped trees between the tee boxes and the fairway of hole 12 are about 95 m deep on the straight line, and from the white and blue tees they start 15 m in front of the ball. A driver is below the 15 m canopy for the first 19% of its carry, about 36 m, so every straight tee shot from those tees stops at the first tree. The solver then finds the only way out, sideways into the open ground of the next hole, at 7.7 expected strokes from the white tee and 8.2 from the blue. From the black and cardinal tees the trees start 60 m out and the pick is a driver up the hole at 6.6.

Nobody plays hole 12 that way. A tee box is cut so that a teed ball flies out of it: either there is a chute the tree map does not show, or the trees in front are low enough to carry. The climb rule was written for a ball in the rough behind a tree, and it is wrong on a tee.

## Rule

**A shot hit from a tee lie is never stopped on the climb.** The first part of its carry, where the ball is below the canopy, ignores trees. Everything else in part 17 is unchanged for it:

- the descent is checked as before, so a tee shot that comes down in trees still stops there;
- the roll is checked as before;
- a ball hit from any other lie climbs under the rule of part 17.

The clear aim rule of part 18 follows: from a tee lie no direction counts as blocked, because that rule only looks at the first half of the carry within the low part of the flight.

This is an assumption of ours, not a measurement, and it is stated as one in the report: we assume every tee box has a clear flight out.

## Interface

```python
# mdp.py
def stop_at_trees_exact(..., fx, fy, teed: bool | np.ndarray = False)   # teed draws skip the climb check
# _block_at_trees takes the same flag per start cell; step_batch passes from_lie == Lie.TEE
# value_iteration.clear_dir_index: rows whose from_lie is TEE are never blocked
```

```ts
// shot.ts: carryStop takes `teed`; sampleShot and clearAim pass fromLie === 1
```

Nothing in the data contract changes. The three holes are solved again and their bundles replaced.

## Slices

1. **Solver.** Tests on the toy hole with trees: from a tee cell with a tree two cells in front, a full shot now lands where it would with no tree, in both `step_batch` and `stop_at_trees_exact`; the same shot from a fairway cell still stops; a tee shot whose landing point is in trees still stops; `clear_dir_index` returns the target from a tee.
2. **App.** The same cases in `shot.test.ts` for `sampleShot` and `clearAim`.
3. **Ship.** Solve holes 10, 11 and 12 again and replace the bundles.

## Done when

From every tee of hole 12 the caddie's pick is a shot up the hole, and the expected strokes from the white and blue tees are no higher than from the tees behind them.

## Pitfalls

- The app can place a ball on a tee cell by hand; that ball is teed too. This is the same lie lookup the rest of the app uses.
- Do not skip the descent check for teed shots: a short par 3 over trees must still punish a ball that comes down in them.
- The values of holes 10 and 11 can move a little as well, because their tee cells also had the climb rule. Report the tee values before and after.
