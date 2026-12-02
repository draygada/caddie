# Part 34: onboarding and a profile of your own

Branch `public`, a long-lived branch that is never merged into `main`. `main` stays the class project and keeps deploying to the class link; `public` picks up fixes by merging `main` into it, one way only. Scope: `app/src/lib/profile.ts`, `app/src/components/Onboarding.tsx`, `app/src/components/Profile.tsx`, `app/src/store.ts` (the profile slice and the worker condition), `app/src/App.tsx`, their tests. No solver change. Depends on parts 12, 15, 21 and 25.

## Purpose

The owner wants people other than the two authors to use the caddie. Today every phone starts from the one shipped `player.json`. This part lets a new player describe their own bag in about a minute, without hitting a shot, and edit any club's distance later. The on-course learning of part 15 then moves the profile toward the real player.

There are no accounts in this part. The profile is kept on the phone, next to the shot log. Sign-in and sync are a later part.

## What the player gives

- **Handicap**, optional, 0 to 54. It is stored in `player.handicap`. It does not change the model yet: the solver has one spread band (15 handicap, see `prior_for`), and no table from handicap to spread has been agreed. Do not invent one; the owner supplies it or names a source.
- **Ball striking**: tight, average or wide. It multiplies `sigma_d` and `sigma_theta_deg` of every club by `SPREAD_FACTOR`: `1 / 1.2`, `1` and `1.2`. The 1.2 is the solver's existing `PARTIAL_SPREAD_FACTOR`, reused as a placeholder to be confirmed.
- **Carry** in yards for three anchor clubs: driver, 7 iron and sand wedge. Each field starts on the shipped player's carry.
- **Any other club's carry**, on the review list. Every club can be typed over or reset.

## From answers to a player

`makePlayer(base, profile)` is pure. `base` is the shipped `player.json`.

- **Carry.** The clubs the player typed are knots: (base carry, typed carry). Every other club's carry is read off the piecewise linear map through the knots, so a club keeps its place between its neighbours. Below the shortest knot and above the longest, the carry is scaled by that knot's ratio. With no knots the carries are the base carries.
- **Roll.** `mu_r` is scaled by the same ratio as the club's carry. `sigma_r` is copied.
- **Spread.** `sigma_d` and `sigma_theta_deg` are the base values times `SPREAD_FACTOR`. `p` is copied.
- **Direction offset.** `mu_theta_deg` is dropped: the base offsets are one player's shot shape.
- **Stats.** `stats` is null and `sampled` is false on every club, so part 15 starts each club from its prior worth 5 pseudo-shots centred on these numbers.
- Lie multipliers and the putting table are copied.

The bag is the base bag of twelve clubs. A club cannot be removed in this part: the solved grids name clubs from that bag.

## What the picks mean for a new player

The value grids were solved for the shipped player. With a profile in force the app asks the rollout worker for every recommendation (as it already does for a learned player), so the club and the aim come from the player's own distances, one shot ahead. Beyond that shot the cost still comes from the shipped player's grid. That is an approximation and the Done step does not claim otherwise. Solving per player needs a server and is out of scope.

## Interface

```ts
// lib/profile.ts (pure, no React)
export type Spread = 'tight' | 'average' | 'wide'
export interface Profile { handicap: number | null; spread: Spread; carries_m: Record<string, number> }
export const ANCHOR_CLUBS = ['driver', '7i', 'sw']
export const SPREAD_FACTOR: Record<Spread, number>
export const HANDICAP_RANGE = [0, 54], CARRY_RANGE_YD = [10, 400]
export function estimateCarries(base: Player, carries_m: Record<string, number>): Record<string, number>
export function makePlayer(base: Player, profile: Profile): Player
export function carryWarnings(base: Player, carries_m: Record<string, number>): string[]   // club ids out of order

// store.ts
basePlayer: Player | null        // the shipped player; `player` is the one in force
profile: Profile | null          // persisted
onboarded: boolean               // persisted; true after finishing or skipping
setProfile(p: Profile | null): void      // also sets `player` and `onboarded`
```

## Screens and states

1. **Welcome.** What it asks and how long. Start, or "Use a typical player", which skips everything and keeps the shipped player.
2. **About you.** Handicap (empty is allowed; out of range shows the range and blocks Next) and ball striking (average chosen).
3. **Three distances.** One number field per anchor club, starting on the shipped carry. Out of range blocks Next. A longer club typed shorter than a shorter one shows a warning and does not block.
4. **Your bag.** Every club with its carry and a tag, "Estimated" or "You entered". A row can be typed over; "Reset" returns it to the estimate. Estimates follow the typed clubs as they change.
5. **Done.** How many clubs were entered and how many estimated, that the caddie keeps learning from logged shots, and that the profile is saved on this phone only.

Across the flow: a step count, Back keeps what was typed, and the draft survives a reload. The flow shows once. The Profile screen shows the same bag list with tags, "Edit distances" (opens step 4) and "Redo setup".

## Slices

1. **Profile maker.** Tests first for `estimateCarries` (knots, between, beyond the ends, no knots), `makePlayer` (each rule above) and `carryWarnings`. Then `lib/profile.ts`.
2. **Store.** Tests first: `setProfile` sets the player in force and `onboarded`; clearing returns the shipped player; the profile and `onboarded` are persisted; with a profile the worker is asked. Then the slice, and `App.tsx` builds the player in force when `player.json` loads.
3. **Screens.** Tests first for the pure parts (field validation, the bag rows and tags, the Done counts). Then `Onboarding.tsx`, the first-run gate in `App.tsx`, and the Profile screen changes.

Not built in this part, listed so they are not forgotten: typing or pasting individual shots for a club, importing a launch monitor file, guided range calibration, removing clubs from the bag, metres, accounts and sync.

## Done when

`npm test`, typecheck and lint are green, and in the browser at 375 px a fresh visit shows the flow, typed distances reach the bag list and the Simulate screen, a reload keeps them, "Use a typical player" leaves the shipped bag, and Redo setup starts again.

## Pitfalls

- Never write to `player.json` or let a profile reach `main`'s deploy.
- A profile changes `player`, which the aim memo and the rollout key on. Check that the recommendation refreshes when the profile changes with a ball on the map.
- The grid's club may be one the worker would not pick; with a profile the worker's answer replaces it, so a slow worker shows the grid pick for a moment.
