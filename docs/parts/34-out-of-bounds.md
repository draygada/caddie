# Part 34: out of bounds from the map

Branch `part/34-out-of-bounds`. Scope: `solver/scripts/extract_osm.py` (the `--bounds` fetch only), `solver/data/raw/osm_stanford.geojson` (appended features only), `solver/caddie/geometry.py` (the out of bounds rule only), `solver/tests/test_geometry.py`, `solver/data/holes/*.geojson` if they change, the eighteen bundles under `app/public/data/<n>/drop/`, `app/src/lib/loader.test.ts` (one test over the shipped bundles), this file, and the part index row in the root `CLAUDE.md`. Depends on parts 01, 17, 33.

## Purpose

The owner simulated a shot that came to rest beside a road and was given no penalty, and the next aim made no sense. None of the eighteen shipped bundles has a single water (6) or out of bounds (7) cell. `build_hole` buffers the hole's polygons by 40 m into a corridor and calls every uncovered cell inside it rough, so a road or a garden 30 m beside a green is rough. Part 01 planned hand traced `ob` polygons per hole; nobody has traced any.

This part takes the limits of the course from the map instead, so every hole gets out of bounds cells without anyone walking it. `mdp.py` and the app's `shot.ts` already treat lie 7 as out of bounds (penalty by `penalty_mode`, drop at the nearest playable cell), so only the grids change. The manual "Last shot was out of bounds" button of part 29 slice 6 stays for what the map misses.

## New map data

Appended to `solver/data/raw/osm_stanford.geojson` by `scripts/extract_osm.py --bounds`, leaving every existing feature as committed (the same approach as `--trees` in part 17):

- The course boundary: OpenStreetMap relation 3570691, `leisure=golf_course`, "Stanford University Golf Course". It is a multipolygon of three outer rings (the main body and two smaller pieces).
- Public roads: ways with `highway` in `primary`, `primary_link`, `secondary`, `tertiary`, `residential`, `unclassified`, inside the bounding box part 17 uses for trees (`37.4146,-122.1936,37.4306,-122.1806`).

```
[out:json][timeout:60];
( rel(3570691);
  way["highway"~"^(primary|primary_link|secondary|tertiary|residential|unclassified)$"](37.4146,-122.1936,37.4306,-122.1806); );
out body; >; out skel qt;
```

`highway=service`, `track`, `path`, `footway` and `cycleway` are left out: inside the course they are cart paths and maintenance roads, which are played as they lie, and outside the course the boundary already covers them.

What the map says, measured on the fetched data (2026-12-06):

- The boundary alone is not enough. The mapper drew the main ring across Junipero Serra Boulevard, so 499 m of that road, 45 m of Fremont Road and 5 m of Links Road lie inside the boundary. That is why the rule has a road clause.
- The boundary is drawn loosely. Parts of one tee (hole 8), two bunkers, one green and one fairway polygon stick out of it by a few meters. That is why mapped golf ground always wins.

## The rule (proposed; the owner decides)

A cell is out of bounds (lie 7) when no mapped golf polygon (tee, fairway, rough, bunker, green) and no hand traced polygon covers its centre, and either

1. its centre is outside every ring of the course boundary, or
2. its centre is on a public road: within half the road's width of the road's centre line.

Road width is `lanes` times 3.66 m. `lanes` is the way's own OpenStreetMap tag; a way without the tag counts as 2 lanes, which is the OpenStreetMap default for these road classes. 3.66 m is 12 ft, the standard United States lane width (AASHTO Green Book, the value the Federal Highway Administration cites). No other number enters the rule.

What the rule does not change:

- Cells outside the 40 m corridor stay 0. `mdp.locate` and `shot.ts` already read 0 as out of bounds.
- A cell under a mapped golf polygon keeps its lie, even outside the boundary line.
- The cell under a named tee is still a tee cell (part 33).
- Trees outside the boundary become out of bounds; trees inside stay trees.
- `meta.json` `polygons.ob` stays empty. The rule lives in `lie.u8` only, so the map draws nothing new. Drawing the limits is an app change for another part.

Limits of the rule, stated and not fixed here:

- The real out of bounds line is a row of stakes or a fence, which the map does not hold. The mapped boundary stands in for it away from roads. On a road inside the boundary only the pavement is out of bounds: a ball on the verge between the pavement and the course is still in play. With 5 m cells a two lane road (7.32 m) is a strip one or two cells wide.
- Rural Lane and Vista Lane are named `highway=service` ways with 221 m and 110 m inside the boundary. They are not public road classes, so they stay in play. If they should be out of bounds, add them by name.
- Still no water on any hole.
- In `drop` mode an out of bounds ball is dropped at the nearest playable cell for one stroke. The Rules of Golf say stroke and distance, which is the `replay` mode; only `drop` bundles are shipped.

## Interface

```python
# geometry.py
PUBLIC_ROAD_VALUES = ("primary", "primary_link", "secondary", "tertiary", "residential", "unclassified")
LANE_WIDTH_M = 3.66      # 12 ft
DEFAULT_LANES = 2

def extract_course_boundary(osm: dict) -> list[Polygon]
    # the rings of every leisure=golf_course feature, lon/lat; [] when the file has none

def extract_public_roads(osm: dict) -> list[tuple[LineString, float]]
    # (centre line in lon/lat, half width in meters) per public road way

def out_of_bounds_shape(boundary_xy, roads_xy, protected_xy, bounds) -> BaseGeometry | None
    # grid meters: (the grid box minus the boundary, plus the road strips) minus the protected polygons
    # None when there is no boundary and no road, so a file without them builds as before
```

`build_hole` passes the shape to `rasterize` as its `ob` polygons, next to any hand traced ones, and keeps it out of `polygons_xy`. Priority in `rasterize` is unchanged (ob over trees, rough and fairway); the shape already has the golf polygons cut out of it.

Nothing in the data contract changes: lie code 7 is already in it.

## Slices

1. **Map data.** Tests first: the `--bounds` query names relation 3570691 and the six road classes; `merge_bounds` appends boundary and public road features once, drops other fetched features, and keeps every existing feature in order; the committed file has one `leisure=golf_course` feature with three rings, has Junipero Serra Boulevard, and still has its 18 `golf=hole` features. Then the script and the appended file.
2. **The rule.** Tests first, on synthetic shapes: a cell outside the boundary is 7; a cell inside is not; a cell on a road strip inside the boundary is 7 and one a cell beyond the half width is not; a fairway polygon that sticks out of the boundary keeps its lie; a tree outside is 7; with no boundary and no roads the grid equals today's. On the real course: every hole builds with at least one out of bounds cell where its corridor leaves the boundary, pin on a green cell, every named tee on a tee cell, no playable cell cut off from the green. Then `geometry.py`.
3. **Bundles.** Copy `app/public/data/player.json` to `solver/out/player.json`, then for every hole `caddie hole <n>`, `caddie solve <n> --mode drop --player out/player.json`, `caddie export <n> --mode drop --player out/player.json --to-app`. Test first (`loader.test.ts`): at least one shipped bundle has a lie 7 cell. Report the tee value of every hole before and after, and the count of out of bounds cells, in this file and in the PR.

## Done when

`uv run pytest tests/test_geometry.py` and `npm test` are green, `solver/out/<n>_lie.png` shows red cells along the roads and outside the course, and in the app's Simulate mode a shot that lands on the road beside a green is called out of bounds.

## Pitfalls

- Eighteen solves take hours in total (part 33). Run a few at a time in the background.
- `export --to-app` copies everything in `solver/out/`. Check `git status` for bundles that should not have changed (the toy bundle, `player.json`).
- A hole whose tee and green sit on opposite sides of a road (hole 1 crosses Junipero Serra Boulevard) has a strip of out of bounds between them. The ball flies over it; the test that no playable cell is cut off from the green treats out of bounds cells as passable, as it does today for 0 cells.
- The public Overpass server answers 502 when busy. Retry with a growing wait; `--from-json` reads a saved answer.
