# Part 35: onboarding decisions

Branch `part/35-onboarding-decisions`. Scope: the root `CLAUDE.md` (the intro, the Decisions table, the Data contract, the part index and the build order) and this file. Docs only: no code, no data. Depends on nothing. Parts 36, 37 and 38 depend on it.

## Purpose

Caddie started as a class project with one golfer's bag and no server. The owners now use it themselves and share it with friends, and each golfer needs their own bag and their own solved course without anyone helping them set it up. That needs accounts and a server, which the frozen table in the root `CLAUDE.md` rules out ("No backend"). The root file says a frozen decision changes only by editing it in a dedicated PR. This is that PR. It records the decisions settled with the owner on 2026-12-09 and adds the three parts that build them.

## The onboarding parts

| # | File | Gives | Needs |
| --- | --- | --- | --- |
| 36 | `docs/parts/36-bag-on-phone.md` | Onboarding screens, club picker, carries prefilled from the driver, the STMax reader and its review screen, the "Sample golfer" label, planning with the golfer's bag on top of the sample bundles | Nothing new |
| 37 | `docs/parts/37-accounts.md` | Sign-in with a 6-digit email code, the tables and their access rules, "Save your bag", upload of course shots, "Delete my account" | Supabase |
| 38 | `docs/parts/38-personal-solves.md` | The solve job on Modal, "Update my caddie", the Home status line, download and offline cache of the golfer's 18 holes | Supabase, Modal |

The files for 36, 37 and 38 are written at the start of each part, not here.

## Decisions recorded

Changed in the Decisions table:

- **Hosting.** The app stays static on Vercel. Supabase (free plan) holds email sign-in, the database and file storage. Modal (Starter plan, with a monthly spending limit) runs solves. Replaces "No backend".

Added to the Decisions table:

- **Accounts.** Email sign-in with a 6-digit code typed into the app, not a magic link: on an iPhone a link opens Safari, whose storage is not the home screen app's. One bag per account. Signed out, everything works with the shipped `player.json` and bundles, always labeled "Sample golfer". Onboarding asks for the bag first and the email last; the bag is kept on the phone until then.
- **Personal solves.** All 18 holes, Drop mode only (the only mode the app uses), each hole warm-started from the sample golfer's value grid. A solve runs when the golfer taps "Update my caddie", which onboarding taps for them at the end; one solve per account at a time, and a new tap replaces a queued one. Until it is done, the app plans with the golfer's bag on top of the sample bundles.
- **Golfer input.** The golfer ticks the clubs in their bag and confirms a carry for each, prefilled from the driver carry with the existing nominal ratios. STMax exports may be imported; other launch monitors are added only from a real export. A typed carry centres a prior worth 5 pseudo-shots and imported shots refine it by the existing conjugate update. Clubs without shots borrow the sample golfer's spreads, marked "estimated".

Measured for the record (2026-12-07, on the owner's M4 laptop, not part of any check): for a golfer whose carries are 80 percent of the sample golfer's, holes 3 and 14 needed 6 full sweeps from a cold start and 3 warm-started from the sample grid, at 10 to 15 s a sweep. The sample grid was 0.18 to 0.25 strokes off from the tee for that golfer.

Added to the Data contract, as a new "Account data" section:

- **Bag.** The clubs the golfer ticked, in bag order, each with a carry in meters and a source (`typed` or `prefilled`), and the time of the last change.
- **Shots.** The canonical CSV columns (`club, carry_m, total_m, lateral_m, lie, date`) plus `source`: `stmax` for an import, `course` for a shot marked in Play. Append only.
- **Solve status.** One of `queued`, `running`, `done`, `failed`, with the number of holes done (0 to 18).
- **Personal bundles.** The same five files as the shipped bundles, `meta.json, lie.u8, value.f32, club.u8, dir.u8`, at `<account id>/<hole>/drop/` in a private storage bucket. The golfer's fitted `player.json` at `<account id>/player.json`. Exact table columns are part 37's.

Not changed: the coordinates, grid, state, action, transition, dispersion, fit, solver and output rows, and every file format already in the contract. The shipped `app/public/data/` stays as the sample golfer.

## Slices

1. **Part file and index.** This file; rows 35 to 38 in the part index of the root `CLAUDE.md` (app table, since the onboarding parts are mostly app work), and 35, 36, 37, 38 appended to the build order line. Check: `test $(grep -cE '^\| 3[5-8] \|' CLAUDE.md) -eq 4 && python3 -c "import sys; sys.exit(any(c in open(f).read() for f in sys.argv[1:] for c in (chr(8211), chr(8212))))" CLAUDE.md docs/parts/35-onboarding-decisions.md`
2. **Frozen decisions.** The Hosting row replaced as above; Accounts, Personal solves and Golfer input rows added; one line in the intro that the app is now also shared with friends. Check: `grep -q '^| Accounts |' CLAUDE.md && ! grep -q 'No backend' CLAUDE.md && python3 -c "import sys; sys.exit(any(c in open(f).read() for f in sys.argv[1:] for c in (chr(8211), chr(8212))))" CLAUDE.md`
3. **Data contract for accounts.** The "Account data" section as above, after the binary file table and before the grid to lat/lon paragraph. Check: `grep -q '^### Account data' CLAUDE.md && python3 -c "import sys; sys.exit(any(c in open(f).read() for f in sys.argv[1:] for c in (chr(8211), chr(8212))))" CLAUDE.md`

## Done when

The root `CLAUDE.md` on `main` has no "No backend", has the Accounts, Personal solves and Golfer input rows, has the "Account data" section, and lists parts 35 to 38 in its index.

## Pitfalls

- Part 34's index row is on the unmerged branch `part/34-out-of-bounds`. Both branches add rows at the end of the same table, so the second to merge resolves a one-line conflict by keeping both rows.
- Prices change. The Supabase and Modal figures in `.scratch/onboarding/PRD.md` were checked on 2026-12-07; recheck them in part 37 and part 38, not here.
- The rule against animation in `docs/design.md` section 8 is removed in part 36's first slice, not here.
