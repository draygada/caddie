# Part 23: interim bundles for phone testing

Branch `part/23-interim-bundles`. Scope: `app/public/data/player.json`, `app/public/data/toy/player.json`, `app/public/data/{10,11,12}/drop/`, `app/src/lib/toyFiles.ts`, `app/src/lib/loader.test.ts`, `vercel.json`. Depends on parts 08, 17, 21, 22.

## Purpose

The app can only start a hole that has a bundle in `app/public/data/`, and until now only the toy hole is committed. Part 19 ships the real bundles but waits on the driver data. This part ships holes 10, 11 and 12 now, solved with the sample player, so the whole flow (home, setup, Simulate, Play with GPS, next hole) can be tested on a phone. Nothing here is a result: part 19 slice 5 overwrites every file this part adds.

## What ships

- `app/public/data/player.json`: the sample player, `solver/out/player.sample.json` (fitted from the committed sample `shots.csv`, not from our shots).
- `app/public/data/{10,11,12}/drop/`: `caddie export <hole> --mode drop --player out/player.sample.json --to-app`, with trees and the tee-only driver (part 17). Drop only, because the app plays Drop only since part 21. Replay and mulligan stay with part 19.
- `app/public/data/toy/player.json`: the one-club toy player that used to be `app/public/data/player.json`. Tests read it from here, so the shipped player can change without breaking them.

## Slices

1. **Toy player moves.** `toyPlayerDoc` reads `public/data/toy/player.json`. Test: it has exactly the club `test7i`, whatever `public/data/player.json` holds.
2. **Bundles and player.** Commit the three drop bundles and the sample player. Loader test: holes 10, 11 and 12 load in drop mode, each of the four binary files has `rows x cols` entries, and every club in `meta.clubs` exists in the shipped `player.json`.
3. **Data cache header.** `vercel.json` serves `/data/**` with `max-age=0, must-revalidate` instead of a one year immutable cache, because the same URLs get new contents in part 19. The service worker precache still makes them available offline.

## Done when

On the deployed app, holes 10, 11 and 12 start from the setup step in both Simulate and Play, and Next hole walks 10, 11, 12.

## Pitfalls

- The numbers on screen are the sample player's, not ours. Do not quote them anywhere.
- Linking the Vercel project to the repository is a step for the repository owner; it is not part of this branch.
