# Part 25: Play screen redesign

Branch `part/25-play-redesign`. Scope: `app/package.json`, `app/src/components/ui/`, `app/src/store.ts`, `app/src/playStore.test.ts`, `app/src/components/PlaySheet.tsx`, `BagScreen.tsx`, `HolePill.tsx`, `Profile.tsx`, `Loading.tsx` and their tests, `HoleScreen.tsx`, `HoleMap.tsx`, `AimTarget.tsx`, `Home.tsx`, `App.tsx`, `app/src/index.css`. Depends on parts 15, 21, 22, 24.

## Purpose

On the course the Play panel took too much of the screen and carried too much. This part rebuilds Play from the owner's wireframes: the map is the screen, the panel is one thin bar that can be swiped up, and a shot is recorded in one step. Simulate keeps its panel.

## Screens

**Home.** Logo, the line "The caddie in your pocket", three buttons (Play course, Simulate, Profile), and a light or dark toggle in the top right corner.

**Setup.** Tees, Start at (holes 10, 11, 12), and Course, which shows "Stanford Golf Course" and cannot be changed because it is the only course. Back and Confirm.

**Loading.** Shown after Confirm until the hole has loaded: the logo, centred. The wireframe asks for a faint course photo behind it; that needs an image from the owner and is left out until there is one.

**Play, collapsed (the default).** From the top:

1. Hole pill, centred: "Hole 10" with the yardage and par under it, and an arrow each side to step to the previous or next hole. This brings back changing hole in the middle of a hole, which part 21 removed.
2. The map, everything between the pill and the bar. The two distances stay on the aim line (part 22). One map button, top left, shows or hides the shot spread (the finish dots); it starts off. Part 26 adds the landing zone under it, always drawn, moves this button to the right under the recenter button, and widens the hole pill into one top bar that also carries the caddie's pick.
3. The bar, about 72 px plus the safe area: the recommended club on the left, the score for this hole in the middle under the swipe handle, and the mark button on the right.

**Play, swiped up.** The bar stays on top with a pencil beside the score; tapping it turns the score into a number field typed on the phone's number keyboard (Enter or leaving the field saves it). Undo last shot sits in the sheet whenever a shot has been recorded. Under the bar: a histogram of 1,000 simulated scores for the hole from here, the expected score (strokes so far plus expected strokes from here), and "Why this shot": the aim in words, where 200 shots with this club finish, and what the same club at the pin would cost. Last: End round, a red button, which asks for confirmation in a dialog before going back to the home page, and the GPS accuracy. Course learning is always on in Play, so there is no switch for it, and the export button is not shown.

**Bag (a small dialog).** Opened by the mark button, over the map. It asks which club was just hit. The clubs are in three labelled rows: Woods (driver, fairway woods, hybrids), Irons, Wedges. The club whose average distance is closest to the distance covered is selected to start with. One switch, "Penalty stroke on this shot". Cancel and Confirm.

## Components from 21st.dev

Two, chosen by the owner, kept in `app/src/components/ui/`:

- `drawer.tsx`, from the wensity Drawer, which wraps Base UI's Drawer. The Play sheet is this drawer, always open and not modal, with two snap points: the bar, and 72% of the screen. It follows the finger and settles on the nearer point. Adds the dependencies `@base-ui/react`, `clsx` and `tailwind-merge`. The original's close button, title bar and backdrop are left out, because the sheet never closes and the map stays usable beside it.
- `number-flow.tsx`, from Number Flow: the score's digits roll when it changes. Only the rolling digits are used; the original's plus and minus buttons are not.

## How a shot is recorded

The mark button means "my ball is where I am standing". Confirm in the Bag records one finished shot: from the last marked spot (the selected tee if this is the first shot of the hole) to the current position, with the chosen club. This replaces Hit and "Ball is here" in Play.

- The aim of a recorded shot is the grid recommendation at its start, because the player is not asked for it. Part 15 learning rules are unchanged, so a penalty shot, a shot ending on the green, or a poor fix is recorded but not learned from.
- Score for the hole = recorded shots + penalty strokes + the player's correction, typed into the score field. Putts are added by typing the final score.
- Undo removes the last recorded shot and leaves the one before it closed.
- The score and shots are saved by day and hole, so a reload or a locked phone in the middle of a round loses nothing. If a round from today exists when Play is set up, the setup step says so and offers Continue and Start over. Start over sets today's scores to zero and keeps the old shots for learning, under an archived key.

## Slices

1. **Store.** `markBall(club, penalty)`, `dropLastShot()`, `setScore(n)` and `holeScore`. Tests: the first mark starts at the tee; the next starts where the last ended; a penalty adds two to the score; `setScore` survives another mark; undo removes one shot.
2. **Bar, sheet and pill.** `PlaySheet` and `HolePill` replace the caddie panel in Play. Tests on the pure helpers: bar text with and without a recommendation, the pill line, previous and next hole.
3. **Bag.** `BagScreen`, the club rows and the suggested club. Tests: clubs fall into Woods, Irons and Wedges in bag order; the suggestion is the club nearest the distance covered.
4. **Sheet details.** Histogram, expected score, "Why this shot". Tests on the text helpers.
5. **Map.** Spread toggle, and the map fitted above the bar instead of the old panel.
6. **Home, setup, loading, profile.** Tests on the home copy and the profile rows.

## Done when

At 375 px wide in Play the bar is at most 96 px tall, the map fills the rest, a shot can be recorded in three taps (mark, club, Confirm), and the sheet swipes up and down with the handle.

## Pitfalls

- `--rec` stays on at most three elements: the club in the bar, the aim line, the expected score.
- The histogram runs 1,000 play-outs on the main thread. Compute it only while the sheet is open.
- The Simulate screen is unchanged by this part.
- With the export button gone from Play, `fit --course-log` has no file to read until an export is offered somewhere else (Profile is the likely place).
