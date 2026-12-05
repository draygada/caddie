# Part 29: Simulate, one shot at a time

Branch `part/29-simulate-shots`, on top of parts 26 and 28. Scope: `app/src/store.ts`, `app/src/simStore.test.ts`, `app/src/components/HoleScreen.tsx`, `PlaySheet.tsx`, `SimDetails.tsx`, `ClubPicker.tsx`, `SimTrail.tsx`, `HoleMap.tsx` and their tests. Depends on parts 12, 22, 25, 26.

## Purpose

Simulate was a different screen from Play: a tall panel, a ball placed by hand, and a "Play it out" button that ran the whole hole on the caddie's choices. The owner wants Simulate to be Play without the course: the same screen, where the player chooses the club and the aim for every shot, presses Hit, and sees where that one shot would have ended up, with the caddie's pick and the circle still shown.

## The screen

Simulate uses the Play layout unchanged: the map, the top bar (hole on the left, the caddie's pick on the right, part 26), the two map buttons under it, the circle, the target ring with its pill, and the thin bottom bar that swipes up. What differs:

- **No GPS.** The ball starts on the selected tee. It can still be dragged to try a shot from anywhere.
- **The club in the bar is a button.** It opens the club picker: a small dialog with the clubs the player may hit from this lie in the three rows of part 25 (Woods, Irons, Wedges), the club in force marked, and a first choice "Caddie's pick" that hands the club back to the caddie. Choosing a club closes the dialog. This is `aimClub` from part 22; nothing new is stored.
- **The aim** is the target ring, as in Play (part 26): tap or drag it anywhere.
- **The button on the right is Hit.** One press plays one shot with the club and aim in force.
- **The score in the middle** is the strokes taken on this hole. It has no pencil: nothing is typed in Simulate.

## One shot

Hit draws one shot from the player's model with `sampleShot` (part 12): the same carry, direction offset, spread, roll, trees and penalty rule as everything else. Then:

- The ball moves to where the next shot is played from: where it came to rest, or the drop spot after water. **After out of bounds the player chooses** (the owner asked for this on 2026-12-04, replacing stroke and distance only): the ball is put back where the shot was hit from, and the notice offers two buttons. "Re-tee" (it reads "Replay shot" when the shot was not hit from a tee) keeps the ball there. "Drop" asks the player to tap the course, and the next tap on a tee, fairway, rough or bunker cell places the ball there; a tap anywhere else is ignored, and "Back" returns to the two buttons. Pressing Hit before choosing replays from the same spot; Hit does nothing while a drop is waiting for its spot. Either way it is one penalty stroke. The caddie's numbers are still solved with a drop to the nearest playable cell, so they are not exact for either choice.
- **The player can call a shot out of bounds.** No hole has out of bounds mapped yet, and the ground beside a hole is rough in the grid, so a ball on a road or in a garden is not caught. "Last shot was out of bounds" under the shot list marks the last shot as out of bounds, adds the penalty stroke, puts the ball back where it was hit from and offers the same two buttons. It is not offered after a shot that already cost a penalty or once the hole is finished.
- The score goes up by one, and by one more for a penalty.
- **A penalty says so.** When the shot just hit went out of bounds or into water, a red notice sits above the bottom bar: "Out of bounds" or "In the water", and under it "One penalty stroke added." and what happens next: "Your next shot is from the drop." after water, "Re-tee or take a drop." with the two buttons after out of bounds, and "Take a drop: tap the course where you are dropping." while a drop is waiting. The water notice stays until the next shot, an undo or a restart; the out of bounds notice goes once the choice is made. It is the 21st.dev error message the owner supplied (`ui/error-message.tsx`), in the app's own colours, announced as an alert.
- The shot is drawn on the map as a line from where it was hit to where it came to rest, red if it was a penalty, with the lines of the earlier shots kept. The target and the chosen club go back to the caddie for the next shot.
- **On the green the hole ends.** Putts are not simulated one by one. The score takes the expected number of putts from the putting table for the distance left to the pin (`expectedPutts`, part 12), the same number the solver uses for a ball on the green, so the score ends with one decimal: three shots and 1.9 expected putts read 4.9. The bar then reads "On the green" with the putts ("1.9 putts"), and nothing more can be hit. The right button becomes "Next hole" on holes 10 and 11 and "Again" on hole 12, the last of the round.

Each press uses new random draws, so the same club and aim give a different result each time. That is the point: the circle and the fairway share say what tends to happen, Hit shows one thing that can.

## The sheet

Swiped up, in this order: the histogram of 1,000 play-outs from here and the expected score (part 25, unchanged); "Why this shot" (unchanged); the shots taken so far, newest last, each "1. Driver, 221 yd, rough", with "Undo last shot" under them; then "Start over" (back to the tee, score zero) and "Back to home". When the hole is finished the top of the sheet says how far the ball is from the pin in feet, the expected putts and the score, and a "Next hole" button sits above "Start over" when there is a next hole. There is no confirmation: nothing in Simulate is saved, so nothing can be lost.

## What does not carry over

- **Simulated shots are never learned from** and never saved. They live in memory for the hole and are gone on a reload, a new hole or leaving the screen. The shot log of part 15 is untouched.
- **"Play it out"**, the animation of a whole hole on the caddie's choices (part 13), is no longer on the screen. Its histogram stays, as "From here" in the sheet. `PlayItOut.tsx` and `CaddiePanel.tsx` stay in the tree, unused by the app, like `heatmap.ts`.

## Interface

```ts
// store.ts
interface SimShot { from: XY; to: XY; club: string; lie: Lie; endLie: Lie; penalty: boolean }
sim: { shots: SimShot[]; putts: number | null; relief: null | 'choose' | 'drop' }   // putts set when the hole is finished; relief while an out of bounds choice is open; not persisted
simHit: (seed?: number) => void                         // no-op without a ball, an aim, or once holed out
simUndo: () => void
simReset: () => void                                    // ball back on the selected tee
simRelief: (choice: 'replay' | 'drop' | 'back') => void // answer the out of bounds notice
simDrop: (p: XY) => void                                // place the ball; only while relief is 'drop' and p is tee, fairway, rough or bunker
simOut: () => void                                      // call the last shot out of bounds
export function simScore(s): number                     // shots + penalties + expected putts
export function simDone(s): boolean
```

`panelParts('simulate')` becomes: no logger, no GPS, no play it out; the circle, the spread button and the sim trail on.

## Slices

1. **Store.** `simHit`, `simUndo`, `simReset`, `simScore`, `simDone`. Tests on the toy hole with a fixed seed: a hit moves the ball to where the shot ended and adds a stroke; a shot into water adds two and moves the ball to the drop; a shot out of bounds adds two and leaves the ball where it was hit from; a shot that reaches the green ends the hole with the expected putts for the distance left; nothing is hit after that; undo puts the ball back and reopens the hole; reset returns to the tee; changing hole clears the shots; `logs` never changes.
2. **Bar.** `PlaySheet` takes its score, its right button and an optional club action from its parent, so Play and Simulate share it. Tests on the helpers: the bar text on the green; the Hit, Next hole and Again labels.
3. **Club picker.** `ClubPicker`. Tests: the rows for a lie, with the driver only on the tee.
4. **Trail and details.** `SimTrail` on the map and `SimDetails` in the sheet. Tests: one line per shot with its penalty flag; the shot list lines; the penalty notice for out of bounds, for water, and none for a clean shot.
5. **Screen.** `HoleScreen` gives Simulate the Play layout; the ball starts on the tee. `panelParts` test.
6. **Out of bounds choice.** `simRelief`, `simDrop`, `simOut`, the notice buttons and the map tap. Tests: out of bounds opens the choice with the ball back where it was hit from; "Re-tee" closes it and leaves the ball; "Drop" then a tap on rough moves the ball there with no extra stroke; a tap off the course or on the green is ignored; Hit does nothing while a drop is waiting; calling the last shot out of bounds adds one stroke, moves the ball back and opens the choice, and is refused after a penalty or on a finished hole; undo closes the choice; the notice text for each state.

## Done when

In Simulate at 375 px wide the screen matches Play apart from the Hit button, a club can be picked from the bar, the ring can be put anywhere, and pressing Hit until the ball is on the green shows each shot on the map and ends with the expected putts added to the score and a way to the next hole.

## Pitfalls

- Do not write simulated shots to `logs`: part 15 learns from every key in it.
- The ball moves on every hit, so the circle is worked out again each time (part 26, once per cell). Do not also redo it on the ring.
- After water the next shot is from the drop, and after out of bounds from where the shot was hit or from the spot the player dropped on, never from where the ball went in: draw the line to where it went in, and move the ball.
- While a drop is waiting, a tap on the map places the ball and must not also move the target.
