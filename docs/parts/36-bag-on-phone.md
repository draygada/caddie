# Part 36: the golfer's bag on the phone

Branch `part/36-bag-on-phone`, cut from `part/35-onboarding-decisions` (it needs that branch's index row; once part 35 merges, merge `main` in, never rebase). Depends on part 35. Parts 37 and 38 build on it.

Scope:
- `docs/design.md` (one line), this file.
- App: new `app/src/lib/bag.ts`, `bagPlayer.ts`, `stmax.ts` and their tests; new `app/src/components/Onboarding.tsx`, `ImportReview.tsx` and their tests; changes to `store.ts`, `App.tsx`, `Home.tsx`, `Profile.tsx`, `lib/simulate.ts`.
- Solver: `solver/scripts/stmax_to_shots.py` and `solver/tests/test_stmax.py`, so the Python reader keeps the same cleaning rules.
- Fixtures: new `docs/fixtures/stmax/`.

No server, no accounts: the bag lives on the phone. "Save your bag" (email and code) is part 37; it slots in as the last onboarding step.

## Purpose

Today every shot is planned with the sample golfer's bag (`app/public/data/player.json`), and nothing on screen says so. After this part a golfer can say which clubs they carry and how far each goes, optionally import STMax files, and from then on the caddie plans with their bag, on top of the sample golfer's solved holes, until part 38 solves the course for them.

## Decisions

**The bag.** Stored on the phone in the persisted store, in meters (`app/CLAUDE.md`: meters in `lib/` and the store; yards only on screen). The PRD sketched `carryYd`; meters wins.

```ts
interface BagEntry { club: string; carry_m: number | null; source: 'typed' | 'prefilled' }
interface CleanShot { club: string; carry_m: number; total_m: number; lateral_m: number; lie: 'tee' | 'mat'; date: string }
interface Bag { clubs: BagEntry[]; shots: CleanShot[]; updatedAt: string }
```

Interfaces, as the app's lint rule asks. `source` is a union of two string literals, so TypeScript rejects any other value at compile time. `carry_m` is null until a carry is known: 4i, gw and lw until the golfer types one, and every prefilled club until the driver carry is typed (the clubs step comes before the carries step). The SW partials are prefilled from the SW carry and follow it while they stay `prefilled`. A bag without a driver has nothing to prefill from, so the golfer types every carry.

**Clubs offered**, in bag order: driver, 3w, 5h, 4i, 6i, 7i, 8i, 9i, pw, gw, sw, lw. The nine the solver models (`CLUB_ORDER` without the partial wedges) plus 4i, gw and lw from the PRD. Ticking SW also adds its three partial swings (sw70, sw50, sw30) at the existing `NOMINAL_CARRY` ratios of the SW carry; they are not shown in the picker.

**Prefill.** Every solver club is prefilled from the driver carry with the solver's ratios, mirrored in TypeScript: `PRIOR_CARRY_FRACTION_OF_DRIVER` for driver, 5h, 7i, 9i, sw and `NOMINAL_CARRY` times its reference for 3w, 6i, 8i, pw. A test reads `solver/caddie/dispersion.py`'s values from a fixture so the two cannot drift. 4i, gw and lw have no sourced ratio, so they are not prefilled: the golfer types their carry (project rule: do not invent numbers). The driver itself is always typed.

**Spreads.** A ticked club the sample golfer has takes the sample's spreads (`sigma_theta_deg`, `sigma_d`, `p`, `mu_r` scaled to the new carry, `sigma_r`, `mu_theta_deg`). A club the sample does not have (4i, gw, lw) takes them from the sample club whose carry is nearest. Either way it shows "estimated" until it has shots.

**Combining.** The typed or prefilled carry centres a prior worth `PRIOR_KAPPA` (5) pseudo-shots, its spreads as above; each clean shot is folded in by `updateClubStats` from `learn.ts`, and `paramsFromStats` gives the point estimates. `p` is never learned on the phone. A Python parity fixture is added in part 38, where the server side of this fit is written.

**Planning with the bag.** The store keeps `samplePlayer` (the shipped file) and `player`, the golfer's player when a bag exists and the sample otherwise. Every reader of `player` (club lists, carries, Profile) then shows the golfer's clubs without change. Whenever `player` is not the sample, the recommendation goes through the rollout worker, as part 15 does for learned shots. The grid answer shown first, and the grid policy that Simulate's play-out follows after the first shot, may name a sample club the golfer does not carry: it is replaced by the golfer's club with the carry nearest that sample club's carry.

**Sample golfer label.** With no bag, Home shows "Sample golfer" under the course name and a banner "Set up your bag" that opens onboarding. With a bag, neither shows.

**Onboarding screens.** Welcome, clubs, carries, import (skippable), review (only after an import), done. "Done" goes straight to Home; part 37 replaces it with "Save your bag". Back on every step but Welcome; what was entered is kept on the phone after each step, so quitting halfway resumes at the same step. Style: larger type than the rest of the app (`--text-big` for step titles), a progress bar in ink color (never `--rec`), steps slide sideways in about 250 ms with ease-out (Next slides left, Back slides right), and under `prefers-reduced-motion` steps switch instantly and the bar jumps. Everything else per `docs/design.md`: 48 px targets, 56 px inputs, numeric keypad (`inputMode="decimal"`) for carries, one primary button per screen.

**Carries screen.** One row per ticked club: name, a yards input, and the source beside it: "typed", "from driver" for prefilled, or "from 48 shots". Editing the driver re-prefills every club still marked `prefilled`; editing any club marks it `typed`.

**STMax reader.** `lib/stmax.ts`, pure TypeScript; the file is read in the browser and never uploaded. Rules, shared with `stmax_to_shots.py` and checked by both against `docs/fixtures/stmax/`:
- Layout as found in part 27: title rows (one carries "PRACTICE: m/d/yyyy"), the `SHOT` column row, the `#` units row, a club name row, shot rows, an `AVG` row.
- Units from the units row: `YD` or `M` for OFFLINE, CARRY and TOTAL. Anything else: the file is not read.
- Club names by pattern: `DRIVER`, `<n> WOOD`, `<n> HYBRID`, `<n> IRON`, `PW`, `GW`, `SW`, `LW`, giving `driver`, `<n>w`, `<n>h`, `<n>i`, `pw`, `gw`, `sw`, `lw`. An unmatched name keeps its shots under the raw name for the golfer to match on the review screen.
- A row is dropped, with its reason kept: missing or non-numeric carry (`no carry`), carry of zero or less (`carry not above zero`); then a missing or non-numeric total (`no total`) or offline (`no offline`), since a clean shot needs all three. Duplicates are dropped when shots join the bag, not in the reader (`already in your bag`): same club, date, carry, total and lateral.
- Everything else stays, tops and thin shots included.
- A file with no `SHOT` row, or with units the reader does not know: "We can't read this file yet. Send it to us and we'll add it."
- Python behaves the same except that it raises on an unmatched club name instead of keeping it (the command line has no review screen).

**Review screen.** "Read 48 shots from 2 clubs." A row per club name found in the file, with a picker set to the matched club (or "Not in my bag", which drops those shots), and a count. Skipped rows, grouped by reason with a count. "Add to my bag" folds the shots in; "Cancel" adds nothing.

**Profile.** Shows the golfer's bag with each club's source, and an "Edit bag" button that opens onboarding at the clubs step. With no bag it shows the sample bag, titled "Sample golfer", and "Set up your bag".

## Slices

1. **Design doc and the bag model.** Remove "`animate` beyond the play-it-out hop" from `docs/design.md` section 8 (the rest of the line stays). `lib/bag.ts`: the types, the offered clubs, `prefill(driverM)`, `setCarry`, `setDriver`, `toggleClub` (SW brings its partials). Fixture `docs/fixtures/carry_ratios.json` written from `dispersion.py` by a small test there, and read by `bag.test.ts`. Check: `cd app && npx vitest run src/lib/bag.test.ts && cd ../solver && uv run pytest tests/test_dispersion.py -q -k carry_ratios && ! grep -q 'animate. beyond' ../docs/design.md`
2. **Bag to player.** `lib/bagPlayer.ts`: `bagPlayer(sample, bag)` and `nearestBagClub(player, sampleClub, sample)`. Tests: a typed carry with no shots gives that carry and the sample's spreads; 50 shots move the carry close to their mean and 8 shots only part way; a club the sample lacks borrows the nearest club's spreads; every club without shots is `estimated`. Check: `cd app && npx vitest run src/lib/bagPlayer.test.ts`
3. **STMax reader in TypeScript.** `docs/fixtures/stmax/`: the two 2026-11-23 exports, a meters copy, a file with broken rows (blank carry, text carry, zero carry, an unknown club name), and a file from no launch monitor, each with an `expected.json` of shots and skipped rows. `lib/stmax.ts` reads them; `addShots(bag, shots)` drops duplicates. Check: `cd app && npx vitest run src/lib/stmax.test.ts`
4. **STMax reader in Python.** `stmax_to_shots.py` follows the same rules (meters, club patterns, dropped rows) and passes the same fixtures; the old test file is kept and extended. Check: `cd solver && uv run pytest tests/test_stmax.py -q`
5. **Planning with the bag.** Store: `bag` (persisted), `samplePlayer`, `player` derived; the worker runs whenever `player` is not the sample; grid answers and Simulate's grid policy map through `nearestBagClub`. Check: `cd app && npx vitest run src/store.test.ts src/lib/simulate.test.ts src/learnStore.test.ts`
6. **Onboarding screens.** `Onboarding.tsx`: welcome, clubs, carries, import, done, with Back, the progress bar, the slide and its reduced motion switch, and resume at the saved step. Tests with Testing Library, as `Home.test.ts` does. Check: `cd app && npx vitest run src/components/Onboarding.test.ts`
7. **Import review.** `ImportReview.tsx`: counts, club matching, skipped rows, Add and Cancel, and the "can't read this file yet" message. Check: `cd app && npx vitest run src/components/ImportReview.test.ts`
8. **Sample golfer, Home and Profile.** The label and banner on Home, Profile's sources and "Edit bag", and `App.tsx` routing to onboarding. Check: `cd app && npx vitest run src/components/Home.test.ts src/components/Profile.test.ts src/screen.test.ts`
9. **Design and UX audit.** Walk onboarding from Welcome to Home with an import, at 390 x 844 and 1280 x 800, in light and dark, and once with reduced motion. Run `npx impeccable detect` on the new components, the Impeccable critique and audit, and the UX law audit on this flow only. Screenshots to `.scratch/onboarding/shots/`, findings to `.scratch/onboarding/audit.md`; fix every finding Diego picks. Check: `ls .scratch/onboarding/shots/*.png | wc -l | grep -qE '^ *([8-9]|[1-9][0-9]+)$' && test -z "$(sed -n '/^## Open/,/^## /p' .scratch/onboarding/audit.md | grep '^- ')"`

Every slice also runs `npm test`, `npm run build` and `npm run lint` in `app/` before its commit; slices 1 and 4 also run `uv run ruff check` in `solver/`. The full solver suite runs before the PR.

## Done when

On a phone, a first visit shows "Sample golfer" and "Set up your bag"; onboarding takes a golfer from Welcome to Home with their clubs, carries and an STMax import; Play and Simulate then recommend only clubs in that bag, with carries from it; reloading keeps the bag; and Profile shows each club's source.

## Pitfalls

- `PRIOR_CARRY_FRACTION_OF_DRIVER` is marked "placeholders to be confirmed" in `dispersion.py`. The prefill uses it as is and says "from driver"; the golfer corrects what they know.
- The sample grid's `club.u8` indexes `meta.clubs`, not the golfer's clubs. Never index the golfer's `club_order` with a grid value.
- The worker takes about 100 to 150 ms a cell; the grid answer shows first and must already be a club the golfer carries.
- Persisted store changes need a version bump and a migration in `persist`, or an old phone loads a state without `bag`.
- No `any`, no new dependency. The slide is CSS transitions, not a motion library.
