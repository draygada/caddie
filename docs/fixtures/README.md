# Shared fixtures

Both halves test against these files so the Python and TypeScript implementations cannot drift.

| File | Produced by | Consumed by | Contents |
| --- | --- | --- | --- |
| `geo_points.json` | part 01 slice 2 (hand-check three points on hole 11 in geojson.io) | part 01, part 09 | `{"hole": 11, "origin": {...}, "rotation_deg": ..., "points": [{"lon":..., "lat":..., "x":..., "y":...}, x3]}` |
| `shot_samples.json` | part 06 slice 5 | part 12 slice 2 | `{"seed": 42, "uniforms": [u1, u2, u3], "club": {...}, "from": [25, 25], "dir_deg": 10, "mode": "replay", "landings": [[x, y], x20]}` |
| `stats_updates.json` | part 02 slice 8 | part 15 (stretch) | driver prior, 5 observations, ClubStats after each |
| `course_log.json` | part 15 slice 7 (`write_course_log_fixture` on the toy hole and toy player) | part 15, both halves | a three-club player, a 20 shot exported log, which shots are skipped and why, the observations, and the stats and parameters after folding them in |
| `toy_bundle/` | part 08 slice 5 | part 09 onward | copy of `app/public/data/toy/drop/` for reference |
| `stmax/` | part 36 slice 3 | part 36 slices 3 and 4, both halves | one folder per case: an STMax `export.csv` (the two 2026-11-23 sessions, a meters copy, broken rows, unknown units, a file from no launch monitor) and `expected.json` with the clean shots and skipped rows with reasons, or the unreadable outcome |

Rule: a fixture is written by exactly one part and never edited by hand afterward. If it needs to change, re-run the producing slice and commit the result with a message that says why.
