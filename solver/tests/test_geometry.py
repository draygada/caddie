"""Tests for caddie.geometry (part 01)."""

import json
import math
from pathlib import Path

import numpy as np
import pytest
from shapely.geometry import LineString, Point, shape

DATA = Path(__file__).resolve().parents[1] / "data"
OSM_PATH = DATA / "raw" / "osm_stanford.geojson"
FIXTURES = Path(__file__).resolve().parents[2] / "docs" / "fixtures"


@pytest.fixture(scope="module")
def osm() -> dict:
    with OSM_PATH.open() as f:
        return json.load(f)


def _features(osm: dict, key: str, value: str) -> list[dict]:
    return [f for f in osm["features"] if f["properties"].get(key) == value]


# slice 1 -------------------------------------------------------------------


def test_osm_file_parses(osm):
    assert osm["type"] == "FeatureCollection"
    assert len(osm["features"]) > 0


def test_osm_has_18_holes(osm):
    holes = _features(osm, "golf", "hole")
    assert len(holes) == 18
    refs = sorted(int(h["properties"]["ref"]) for h in holes)
    assert refs == list(range(1, 19))


@pytest.mark.parametrize("hole", list(range(1, 19)))
def test_each_target_hole_has_a_green_near_centerline_end(osm, hole):
    [centerline] = [
        f for f in _features(osm, "golf", "hole") if int(f["properties"]["ref"]) == hole
    ]
    line = shape(centerline["geometry"])
    assert isinstance(line, LineString)
    end = Point(line.coords[-1])
    greens = [shape(f["geometry"]) for f in _features(osm, "golf", "green")]
    # 60 m in degrees at this latitude: 1 deg lat ~ 111 km, 1 deg lon ~ 88 km
    near = [g for g in greens if g.distance(end) * 88_000 < 60]
    assert near, f"hole {hole}: no green within 60 m of the centerline end"


# slice 2 -------------------------------------------------------------------


@pytest.fixture(scope="module")
def geo_points() -> dict:
    with (FIXTURES / "geo_points.json").open() as f:
        return json.load(f)


def test_fixture_points_project_to_known_xy(geo_points):
    from caddie.geometry import rotate, to_local

    o = geo_points["origin"]
    rot = geo_points["rotation_deg"]
    assert len(geo_points["points"]) == 3
    for p in geo_points["points"]:
        east, north = to_local(p["lon"], p["lat"], o["lon"], o["lat"])
        x, y = rotate(east, north, rot)
        assert abs(x - p["x"]) < 0.5, p
        assert abs(y - p["y"]) < 0.5, p


def test_projection_round_trips(geo_points):
    from caddie.geometry import rotate, to_local, to_lonlat, unrotate

    o = geo_points["origin"]
    rot = geo_points["rotation_deg"]
    for p in geo_points["points"]:
        east, north = to_local(p["lon"], p["lat"], o["lon"], o["lat"])
        x, y = rotate(east, north, rot)
        east2, north2 = unrotate(x, y, rot)
        lon, lat = to_lonlat(east2, north2, o["lon"], o["lat"])
        assert abs(lon - p["lon"]) < 1e-6
        assert abs(lat - p["lat"]) < 1e-6


def test_rotate_sends_pin_bearing_to_plus_y():
    from caddie.geometry import rotate

    # a point 100 m away along bearing 30 deg clockwise from north
    b = np.radians(30.0)
    east, north = 100 * np.sin(b), 100 * np.cos(b)
    x, y = rotate(east, north, 30.0)
    assert abs(x) < 1e-9
    assert abs(y - 100) < 1e-9
    # a point to the golfer's right (bearing 120) has positive x
    b = np.radians(120.0)
    x, y = rotate(100 * np.sin(b), 100 * np.cos(b), 30.0)
    assert x > 99.9 and abs(y) < 1e-9


def test_root_contract_equirectangular_formula_agrees_to_one_meter(geo_points):
    """The app side uses the simple formula from the root CLAUDE.md; it should stay close."""
    from caddie.geometry import rotate

    o = geo_points["origin"]
    rot = geo_points["rotation_deg"]
    for p in geo_points["points"]:
        north = (p["lat"] - o["lat"]) * 111320
        east = (p["lon"] - o["lon"]) * 111320 * np.cos(np.radians(o["lat"]))
        x, y = rotate(east, north, rot)
        assert abs(x - p["x"]) < 1.0 and abs(y - p["y"]) < 1.0, p


# slice 3 -------------------------------------------------------------------

LIE_KINDS = ("tee", "fairway", "rough", "bunker", "green")


@pytest.mark.parametrize("hole", list(range(1, 19)))
def test_extract_hole_features_has_required_kinds(osm, hole):
    from caddie.geometry import extract_hole_features

    feats = extract_hole_features(osm, hole)
    assert set(feats) == set(LIE_KINDS)
    assert len(feats["green"]) == 1
    assert len(feats["fairway"]) >= 1
    assert len(feats["tee"]) >= 1
    for kind in LIE_KINDS:
        for poly in feats[kind]:
            assert poly.geom_type == "Polygon" and poly.is_valid


def test_no_polygon_assigned_to_two_holes(osm):
    from caddie.geometry import extract_hole_features

    seen: dict[tuple[float, float], int] = {}
    for hole in range(1, 19):
        for kind in LIE_KINDS:
            for poly in extract_hole_features(osm, hole)[kind]:
                key = tuple(round(v, 9) for v in poly.representative_point().coords[0])
                assert key not in seen, f"polygon in hole {hole} already in hole {seen[key]}"
                seen[key] = hole


# slice 4 -------------------------------------------------------------------


def _box(x0, y0, x1, y1):
    from shapely.geometry import box

    return box(x0, y0, x1, y1)


@pytest.fixture
def synthetic_hole():
    """Three polygons in grid meters on a 40 col x 60 row, 5 m grid (200 x 300 m)."""
    fairway = _box(60, 20, 140, 240)  # 80 x 220 = 17600 m2
    green = _box(80, 240, 120, 280)  # 40 x 40 = 1600 m2
    bunker = _box(120, 100, 160, 140)  # 40 x 40 = 1600 m2, half over the fairway
    return {"fairway": [fairway], "green": [green], "bunker": [bunker]}


def test_rasterize_counts_match_areas(synthetic_hole):
    from caddie.geometry import LIE_CODE, rasterize

    cell = 5.0
    lie = rasterize(synthetic_hole, rows=60, cols=40, cell_m=cell, margin_m=0.0)
    assert lie.dtype == np.uint8 and lie.shape == (60, 40)
    bunker = synthetic_hole["bunker"][0]
    fairway_visible = synthetic_hole["fairway"][0].difference(bunker)
    expected = {
        "bunker": bunker.area,
        "green": synthetic_hole["green"][0].area,
        "fairway": fairway_visible.area,
    }
    for kind, area in expected.items():
        got = np.count_nonzero(lie == LIE_CODE[kind]) * cell * cell
        assert abs(got - area) <= 0.10 * area, (kind, got, area)


def test_rasterize_priority_bunker_over_fairway(synthetic_hole):
    from caddie.geometry import LIE_CODE, rasterize

    lie = rasterize(synthetic_hole, rows=60, cols=40, cell_m=5.0, margin_m=0.0)
    # cell centre (132.5, 122.5) is inside both the fairway and the bunker
    assert lie[24, 26] == LIE_CODE["bunker"]
    # cell centre (102.5, 122.5) is fairway only
    assert lie[24, 20] == LIE_CODE["fairway"]


def test_rasterize_corridor_margin(synthetic_hole):
    from caddie.geometry import LIE_CODE, rasterize

    lie = rasterize(synthetic_hole, rows=60, cols=40, cell_m=5.0, margin_m=20.0)
    # far corner: outside every polygon plus 20 m -> OUT (0)
    assert lie[0, 0] == LIE_CODE["out"]
    # 10 m outside the fairway edge: inside the buffer, uncovered -> rough
    assert lie[20, 10] == LIE_CODE["rough"]  # centre (52.5, 102.5), 7.5 m left of the fairway
    # with no margin nothing is rough
    lie0 = rasterize(synthetic_hole, rows=60, cols=40, cell_m=5.0, margin_m=0.0)
    assert np.count_nonzero(lie0 == LIE_CODE["rough"]) == 0


# slice 5 -------------------------------------------------------------------


@pytest.fixture
def toy_lie():
    """The 10 x 10 toy pattern from solver/CLAUDE.md as a lie grid (fairway base)."""
    from caddie.geometry import LIE_CODE

    lie = np.full((10, 10), LIE_CODE["fairway"], dtype=np.uint8)
    lie[5, 4] = lie[5, 5] = LIE_CODE["bunker"]
    lie[7, 0:4] = LIE_CODE["water"]
    lie[:, 9] = LIE_CODE["ob"]
    return lie


def test_drop_index_water_maps_to_tee_side_fairway(toy_lie):
    from caddie.geometry import LIE_CODE, compute_drop_index

    drop = compute_drop_index(toy_lie, tee_xy=(27.5, 2.5), cell_m=5.0)
    assert drop.dtype == np.int32 and drop.shape == toy_lie.shape
    cols = toy_lie.shape[1]
    for c in range(4):
        i = drop[7, c]
        assert i >= 0
        r, cc = divmod(int(i), cols)
        assert r <= 7, "drop cell must be on the tee side"
        assert toy_lie[r, cc] in (LIE_CODE["fairway"], LIE_CODE["rough"])
    # water at (7, 0) drops straight back to (6, 0), its nearest tee-side fairway cell
    assert drop[7, 0] == 6 * cols + 0


def test_drop_index_minus_one_off_water(toy_lie):
    from caddie.geometry import LIE_CODE, compute_drop_index

    drop = compute_drop_index(toy_lie, tee_xy=(27.5, 2.5), cell_m=5.0)
    assert np.all(drop[toy_lie != LIE_CODE["water"]] == -1)
    assert np.count_nonzero(drop >= 0) == 4


# slice 6 -------------------------------------------------------------------


def _hole(number, tmp_path, traced=None):
    from caddie.geometry import build_hole

    return build_hole(
        number,
        OSM_PATH,
        traced if traced is not None else DATA / "raw" / f"traced_{number}.geojson",
        holes_dir=tmp_path / "holes",
        out_dir=tmp_path / "out",
    )


@pytest.mark.parametrize("number", [10, 11, 12])
def test_build_hole_grid_and_landmarks(number, tmp_path):
    from caddie.geometry import LIE_CODE

    h = _hole(number, tmp_path)
    assert h.number == number and h.par == 4 and h.cell_m == 5.0
    if number == 11:  # the part file's bounds are stated for hole 11
        assert 60 <= h.rows <= 110, h.rows
        assert 20 <= h.cols <= 50, h.cols
    else:
        assert 60 <= h.rows <= 130, h.rows
        assert 20 <= h.cols <= 70, h.cols
    assert h.lie.shape == (h.rows, h.cols) and h.lie.dtype == np.uint8
    assert h.drop_index.shape == (h.rows, h.cols) and h.drop_index.dtype == np.int32

    def cell(xy):
        return int(xy[1] // h.cell_m), int(xy[0] // h.cell_m)

    assert h.lie[cell(h.pin_xy)] == LIE_CODE["green"]
    assert h.lie[cell(h.tee_xy)] == LIE_CODE["tee"]
    assert h.pin_xy[1] > h.tee_xy[1]
    assert abs(h.pin_xy[0] - h.tee_xy[0]) < 30
    assert "black" in h.tees and h.tees["black"] == h.tee_xy
    assert set(h.polygons_xy) >= {"fairway", "green", "bunker", "tee"}
    assert (tmp_path / "holes" / f"{number}.geojson").exists()
    assert (tmp_path / "out" / f"{number}_lie.png").exists()


@pytest.mark.parametrize("number", [10, 12])
def test_build_hole_finds_a_white_tee_where_osm_has_one(number, tmp_path):
    h = _hole(number, tmp_path)
    assert "white" in h.tees
    # black is the longest tee: farther from the pin than white
    d = lambda xy: np.hypot(xy[0] - h.pin_xy[0], xy[1] - h.pin_xy[1])  # noqa: E731
    assert d(h.tees["black"]) > d(h.tees["white"])


def test_build_hole_origin_is_grid_corner_and_matches_fixture(tmp_path, geo_points):
    from caddie.geometry import rotate, to_local

    h = _hole(11, tmp_path)
    assert abs(h.rotation_deg - geo_points["rotation_deg"]) < 0.01
    # grid (0, 0) corner is the origin: the fixture pin lands at tee_xy + fixture xy
    pin = geo_points["points"][0]
    x, y = rotate(*to_local(pin["lon"], pin["lat"], h.origin_lon, h.origin_lat), h.rotation_deg)
    assert abs(x - h.pin_xy[0]) < 0.5 and abs(y - h.pin_xy[1]) < 0.5
    assert abs(x - (h.tee_xy[0] + pin["x"])) < 0.5


def test_build_hole_merges_traced_water_ob_and_pin(tmp_path):
    from caddie.geometry import LIE_CODE, to_lonlat, unrotate

    base = _hole(11, tmp_path / "base")

    # trace a 30 x 30 m water square and an OB strip in grid meters, then write them in lon/lat
    def ring(x0, y0, x1, y1):
        pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]
        return [
            list(to_lonlat(*unrotate(x, y, base.rotation_deg), base.origin_lon, base.origin_lat))
            for x, y in pts
        ]

    wx, wy = base.tee_xy[0] + 40, base.tee_xy[1] + 100
    traced = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"kind": "water"},
                "geometry": {"type": "Polygon", "coordinates": [ring(wx, wy, wx + 30, wy + 30)]},
            },
            {
                "type": "Feature",
                "properties": {"kind": "ob"},
                "geometry": {"type": "Polygon", "coordinates": [ring(0, 0, 10, base.rows * 5)]},
            },
            {
                "type": "Feature",
                "properties": {"kind": "pin"},
                "geometry": {
                    "type": "Point",
                    "coordinates": ring(base.pin_xy[0] + 3, base.pin_xy[1], 0, 0)[0],
                },
            },
        ],
    }
    path = tmp_path / "traced_11.geojson"
    path.write_text(json.dumps(traced))
    h = _hole(11, tmp_path, traced=path)
    assert np.count_nonzero(h.lie == LIE_CODE["water"]) >= 25
    assert np.count_nonzero(h.lie == LIE_CODE["ob"]) > 0
    assert np.all(h.drop_index[h.lie == LIE_CODE["water"]] >= 0)
    assert np.all(h.drop_index[h.lie != LIE_CODE["water"]] == -1)
    # the traced pin is used: its lon/lat round-trips from the new hole's pin_xy
    traced_pin = traced["features"][2]["geometry"]["coordinates"]
    lon, lat = to_lonlat(*unrotate(*h.pin_xy, h.rotation_deg), h.origin_lon, h.origin_lat)
    assert abs(lon - traced_pin[0]) < 1e-6 and abs(lat - traced_pin[1]) < 1e-6
    assert "water" in h.polygons_xy and "ob" in h.polygons_xy


# part 17 slice 1: trees from OSM ---------------------------------------------


def _extract_osm():
    import importlib.util

    path = Path(__file__).resolve().parents[1] / "scripts" / "extract_osm.py"
    spec = importlib.util.spec_from_file_location("extract_osm", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


TREE_OSM = {
    "elements": [
        {"type": "node", "id": 1, "lat": 37.42, "lon": -122.18, "tags": {"natural": "tree"}},
        {"type": "node", "id": 2, "lat": 37.4200, "lon": -122.1810},
        {"type": "node", "id": 3, "lat": 37.4205, "lon": -122.1810},
        {"type": "node", "id": 4, "lat": 37.4205, "lon": -122.1805},
        {"type": "way", "id": 10, "nodes": [2, 3, 4, 2], "tags": {"natural": "wood"}},
        {"type": "way", "id": 11, "nodes": [2, 3, 4], "tags": {"natural": "tree_row"}},
    ]
}


def test_tree_query_asks_for_trees_woods_and_tree_rows():
    q = _extract_osm().TREE_QUERY
    assert '"natural"="tree"' in q
    assert "wood" in q and "tree_row" in q


def test_converter_handles_tree_features():
    gj = _extract_osm().osm_to_geojson(TREE_OSM)
    by_id = {f["properties"]["osm_id"]: f for f in gj["features"]}
    assert by_id[1]["geometry"]["type"] == "Point"
    assert by_id[10]["geometry"]["type"] == "Polygon"
    assert by_id[11]["geometry"]["type"] == "LineString"
    assert set(by_id) == {1, 10, 11}  # untagged nodes give no feature


def test_merge_trees_appends_once_and_keeps_existing_features():
    mod = _extract_osm()
    existing = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": None,
                "properties": {"golf": "green", "osm_type": "way", "osm_id": 99},
            }
        ],
    }
    trees = mod.osm_to_geojson(TREE_OSM)
    merged = mod.merge_trees(existing, trees)
    assert merged["features"][0]["properties"]["osm_id"] == 99
    assert len(merged["features"]) == 4
    again = mod.merge_trees(merged, trees)
    assert len(again["features"]) == 4


def test_committed_osm_has_trees(osm):
    assert len(_features(osm, "natural", "tree")) > 1000
    assert len(_features(osm, "natural", "wood")) > 20
    assert len(_features(osm, "natural", "tree_row")) >= 5
    assert len(_features(osm, "golf", "green")) == 29  # the golf features are untouched


# part 17 slice 2: rasterise trees ----------------------------------------------


def test_tree_shapes_buffer_nodes_and_rows_and_keep_woods():
    from caddie.geometry import TREE_CROWN_RADIUS_M, extract_trees, tree_shapes_xy

    mod = _extract_osm()
    gj = mod.osm_to_geojson(TREE_OSM)
    feats = extract_trees(gj)
    assert len(feats) == 3

    def to_xy(lon, lat):  # a local flat frame, meters
        return ((lon + 122.18) * 88000.0, (lat - 37.42) * 111320.0)

    shapes = tree_shapes_xy(feats, to_xy)
    areas = sorted(s.area for s in shapes)
    assert TREE_CROWN_RADIUS_M == 4.0
    disc = math.pi * TREE_CROWN_RADIUS_M**2
    assert any(abs(a - disc) / disc < 0.02 for a in areas)  # the tree node
    wood = 0.5 * (0.0005 * 111320.0) * (0.0005 * 88000.0)  # the triangle
    assert any(abs(a - wood) / wood < 0.01 for a in areas)
    length = 0.0005 * 111320.0 + 0.0005 * 88000.0  # the row is two sides of the triangle
    row = 2 * TREE_CROWN_RADIUS_M * length + disc
    assert any(abs(a - row) / row < 0.03 for a in areas)


def test_rasterize_trees_overwrite_fairway_and_rough_only():
    from shapely.geometry import Point as P
    from shapely.geometry import box

    from caddie.geometry import LIE_CODE, rasterize

    polys = {
        "fairway": [box(0, 0, 50, 50)],
        "bunker": [box(20, 20, 30, 30)],
        "green": [box(40, 40, 50, 50)],
        "trees": [
            P(10, 10).buffer(4.0),  # on a cell corner in the fairway: the 4 cells around it
            P(25, 25).buffer(4.0),  # inside the bunker: stays bunker
            P(45, 45).buffer(4.0),  # on the green: stays green
            P(500, 500).buffer(4.0),  # far outside: not part of the corridor
        ],
    }
    lie = rasterize(polys, rows=12, cols=12, cell_m=5.0, margin_m=5.0)
    assert LIE_CODE["trees"] == 8
    trees = {tuple(rc) for rc in np.argwhere(lie == LIE_CODE["trees"])}
    assert trees == {(1, 1), (1, 2), (2, 1), (2, 2)}
    assert lie[5, 5] == LIE_CODE["bunker"]
    assert lie[9, 9] == LIE_CODE["green"]
    without = rasterize({k: v for k, v in polys.items() if k != "trees"}, 12, 12, 5.0, margin_m=5.0)
    assert np.array_equal(lie == 0, without == 0)  # trees never widen the corridor


def test_tree_in_rough_margin_becomes_trees():
    from shapely.geometry import Point as P
    from shapely.geometry import box

    from caddie.geometry import LIE_CODE, rasterize

    polys = {"fairway": [box(20, 0, 30, 50)], "trees": [P(12.5, 22.5).buffer(4.0)]}
    lie = rasterize(polys, rows=10, cols=10, cell_m=5.0, margin_m=15.0)
    assert lie[4, 2] == LIE_CODE["trees"]
    assert lie[4, 1] == LIE_CODE["rough"]


def test_hole_11_has_tree_cells_and_keeps_its_fairway_shape(tmp_path):
    from caddie.geometry import LIE_CODE

    hole = _hole(11, tmp_path)
    n_trees = int(np.sum(hole.lie == LIE_CODE["trees"]))
    assert n_trees > 50
    assert int(np.sum(hole.lie == LIE_CODE["green"])) > 0
    assert hole.lie[hole.lie == LIE_CODE["trees"]].size < 0.5 * np.sum(hole.lie > 0)


# part 17 slice 5: no playable cell may be walled in by trees -----------------------


def test_seal_tree_pockets_turns_walled_in_cells_into_trees():
    from caddie.geometry import LIE_CODE, seal_tree_pockets

    f, t, g = LIE_CODE["fairway"], LIE_CODE["trees"], LIE_CODE["green"]
    lie = np.full((7, 7), f, dtype=np.uint8)
    lie[6, 3] = g
    lie[1:4, 1:4] = t
    lie[2, 2] = LIE_CODE["rough"]  # walled in on all four sides
    sealed = seal_tree_pockets(lie)
    assert sealed[2, 2] == t
    untouched = np.ones_like(lie, dtype=bool)
    untouched[2, 2] = False
    assert np.array_equal(sealed[untouched], lie[untouched])
    assert np.array_equal(lie[2, 2], LIE_CODE["rough"])  # the input is not modified


def test_seal_tree_pockets_leaves_open_holes_alone():
    from caddie.geometry import LIE_CODE, seal_tree_pockets

    lie = np.full((5, 5), LIE_CODE["rough"], dtype=np.uint8)
    lie[4, 2] = LIE_CODE["green"]
    lie[2, 1:4] = LIE_CODE["trees"]  # a row with open ends
    assert np.array_equal(seal_tree_pockets(lie), lie)
    assert np.array_equal(
        seal_tree_pockets(np.full((3, 3), LIE_CODE["fairway"], dtype=np.uint8)),
        np.full((3, 3), LIE_CODE["fairway"], dtype=np.uint8),
    )


@pytest.mark.parametrize("number", list(range(1, 19)))
def test_built_holes_have_no_playable_cell_cut_off_from_the_green(number, tmp_path):
    from scipy.ndimage import label

    from caddie.geometry import LIE_CODE

    hole = _hole(number, tmp_path)
    regions, _ = label(hole.lie != LIE_CODE["trees"])
    green = np.unique(regions[hole.lie == LIE_CODE["green"]])
    playable = np.isin(hole.lie, [LIE_CODE[k] for k in ("tee", "fairway", "rough", "bunker")])
    # Part 33: the cell under a named tee may stand alone in trees (hole 7's black tee);
    # a teed shot climbs out of them (part 30).
    for x, y in hole.tees.values():
        playable[int(y // hole.cell_m), int(x // hole.cell_m)] = False
    assert not np.any(playable & ~np.isin(regions, green))


def test_seal_tree_pockets_fills_nearly_boxed_in_cells():
    from caddie.geometry import LIE_CODE, seal_tree_pockets

    f, t, g = LIE_CODE["fairway"], LIE_CODE["trees"], LIE_CODE["green"]
    lie = np.full((7, 7), f, dtype=np.uint8)
    lie[6, 3] = g
    lie[1:4, 1:4] = t
    lie[2, 2] = f  # the pocket
    lie[1, 2] = f  # a one-cell mouth, so the pocket is connected to the green
    sealed = seal_tree_pockets(lie)
    assert sealed[2, 2] == t  # 7 of 8 neighbours are trees
    assert sealed[1, 2] == f  # the mouth is a notch in the edge (5 tree neighbours): left alone
    assert sealed[0, 2] == f
    assert int((sealed == t).sum()) == 8


# part 31 -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("number", "par", "shape"), [(1, 5, (116, 44)), (2, 4, (110, 41)), (3, 3, (74, 28))]
)
def test_front_three_holes_build(number, par, shape, tmp_path):
    h = _hole(number, tmp_path)
    assert h.number == number and h.par == par
    assert (h.rows, h.cols) == shape
    assert h.pin_xy[1] > h.tee_xy[1] and abs(h.pin_xy[0] - h.tee_xy[0]) < 30
    assert {"black", "white", "blue"} <= set(h.tees)
    assert (tmp_path / "holes" / f"{number}.geojson").exists()


@pytest.mark.parametrize("number", [str(n) for n in range(1, 19)])
def test_cli_accepts_every_real_hole(number):
    from caddie.cli import REAL_HOLES, build_parser

    assert number in REAL_HOLES
    assert build_parser().parse_args(["hole", number]).hole == number


def test_cli_all_defaults_to_every_real_hole():
    from caddie.cli import REAL_HOLES, build_parser

    assert build_parser().parse_args(["all"]).holes == ",".join(REAL_HOLES)


# part 33 -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("number", "par", "shape"),
    [
        (4, 3, (54, 29)),
        (5, 4, (112, 45)),
        (6, 4, (102, 33)),
        (7, 5, (111, 51)),
        (8, 3, (60, 27)),
        (9, 4, (89, 34)),
        (13, 4, (99, 30)),
        (14, 3, (59, 31)),
        (15, 4, (84, 35)),
        (16, 5, (113, 29)),
        (17, 3, (58, 26)),
        (18, 4, (106, 39)),
    ],
)
def test_the_other_twelve_holes_build(number, par, shape, tmp_path):
    h = _hole(number, tmp_path)
    assert h.number == number and h.par == par
    assert (h.rows, h.cols) == shape
    assert h.pin_xy[1] > h.tee_xy[1] and abs(h.pin_xy[0] - h.tee_xy[0]) < 30
    assert "black" in h.tees
    assert (tmp_path / "holes" / f"{number}.geojson").exists()


@pytest.mark.parametrize("number", list(range(1, 19)))
def test_every_named_tee_sits_on_a_tee_cell(number, tmp_path):
    from caddie.geometry import LIE_CODE

    h = _hole(number, tmp_path)
    for name, (x, y) in h.tees.items():
        assert h.lie[int(y // h.cell_m), int(x // h.cell_m)] == LIE_CODE["tee"], name


# part 34 slice 1: course boundary and public roads in the map file ---------------

BOUNDS_OSM = {
    "elements": [
        {"type": "node", "id": 1, "lat": 37.42, "lon": -122.19},
        {"type": "node", "id": 2, "lat": 37.42, "lon": -122.18},
        {"type": "node", "id": 3, "lat": 37.43, "lon": -122.18},
        {"type": "node", "id": 4, "lat": 37.43, "lon": -122.19},
        {"type": "way", "id": 20, "nodes": [1, 2, 3, 4, 1]},
        {
            "type": "relation",
            "id": 3570691,
            "members": [{"type": "way", "ref": 20, "role": "outer"}],
            "tags": {"type": "multipolygon", "leisure": "golf_course"},
        },
        {"type": "way", "id": 21, "nodes": [1, 3], "tags": {"highway": "primary", "lanes": "4"}},
        {"type": "way", "id": 22, "nodes": [2, 4], "tags": {"highway": "service"}},
    ]
}


def test_bounds_query_asks_for_the_course_relation_and_public_roads():
    mod = _extract_osm()
    assert "rel(3570691)" in mod.BOUNDS_QUERY
    for value in (
        "primary",
        "primary_link",
        "secondary",
        "tertiary",
        "residential",
        "unclassified",
    ):
        assert value in mod.PUBLIC_ROAD_VALUES
        assert value in mod.BOUNDS_QUERY
    assert "service" not in mod.BOUNDS_QUERY


def test_merge_bounds_appends_once_and_keeps_existing_features():
    mod = _extract_osm()
    existing = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": None,
                "properties": {"golf": "green", "osm_type": "way", "osm_id": 99},
            },
            {
                "type": "Feature",
                "geometry": None,
                "properties": {"highway": "service", "osm_type": "way", "osm_id": 98},
            },
        ],
    }
    fetched = mod.osm_to_geojson(BOUNDS_OSM)
    merged = mod.merge_bounds(existing, fetched)
    ids = [f["properties"]["osm_id"] for f in merged["features"]]
    assert ids == [99, 98, 3570691, 21]  # the fetched service road is dropped
    assert merged["features"][2]["geometry"]["type"] == "Polygon"
    assert mod.merge_bounds(merged, fetched)["features"] == merged["features"]


def test_committed_osm_has_the_course_boundary_and_public_roads(osm):
    boundary = _features(osm, "leisure", "golf_course")
    assert len(boundary) == 1
    assert boundary[0]["properties"]["osm_id"] == 3570691
    assert boundary[0]["geometry"]["type"] == "MultiPolygon"
    assert len(boundary[0]["geometry"]["coordinates"]) == 3
    names = {f["properties"].get("name") for f in _features(osm, "highway", "primary")}
    assert "Junipero Serra Boulevard" in names
    assert len(_features(osm, "golf", "hole")) == 18  # the golf features are untouched
    assert len(_features(osm, "golf", "green")) == 29
    assert len(_features(osm, "natural", "tree")) > 1000


# part 34 slice 2: out of bounds cells from the boundary and the roads --------------


def test_extract_course_boundary_and_public_roads():
    from caddie.geometry import LANE_WIDTH_M, extract_course_boundary, extract_public_roads

    gj = _extract_osm().osm_to_geojson(BOUNDS_OSM)
    rings = extract_course_boundary(gj)
    assert len(rings) == 1 and rings[0].geom_type == "Polygon"
    roads = extract_public_roads(gj)
    assert len(roads) == 1  # the service road is not a public road
    line, half = roads[0]
    assert line.geom_type == "LineString"
    assert half == pytest.approx(4 * LANE_WIDTH_M / 2)
    assert LANE_WIDTH_M == 3.66
    assert extract_course_boundary({"features": []}) == []


def test_public_road_without_a_lanes_tag_counts_as_two_lanes():
    from caddie.geometry import DEFAULT_LANES, LANE_WIDTH_M, extract_public_roads

    feature = {
        "type": "Feature",
        "geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]},
        "properties": {"highway": "residential"},
    }
    bad = {**feature, "properties": {"highway": "tertiary", "lanes": "many"}}
    roads = extract_public_roads({"features": [feature, bad]})
    assert DEFAULT_LANES == 2
    assert [half for _, half in roads] == [LANE_WIDTH_M, LANE_WIDTH_M]


def _ob_grid(boundary, roads, extra=None):
    """A 20 x 20 grid of 5 m cells: a fairway up the middle and the out of bounds shape."""
    from shapely.geometry import box

    from caddie.geometry import out_of_bounds_shape, rasterize

    polys = {"fairway": [box(40, 0, 60, 100)], **(extra or {})}
    protected = [p for kind, ps in polys.items() if kind != "trees" for p in ps]
    ob = out_of_bounds_shape(boundary, roads, protected, (0.0, 0.0, 100.0, 100.0))
    corridor = box(0, 0, 100, 100)
    with_ob = dict(polys) if ob is None else {**polys, "ob": [ob]}
    return rasterize(with_ob, 20, 20, 5.0, corridor=corridor), rasterize(
        polys, 20, 20, 5.0, corridor=corridor
    )


def test_cells_outside_the_boundary_are_out_of_bounds():
    from shapely.geometry import box

    from caddie.geometry import LIE_CODE

    lie, before = _ob_grid([box(20, 0, 100, 100)], [])
    assert np.all(lie[:, :4] == LIE_CODE["ob"])  # centres at x < 20
    assert np.all(lie[:, 4:] == before[:, 4:])
    assert lie[10, 4] == LIE_CODE["rough"] and lie[10, 9] == LIE_CODE["fairway"]


def test_cells_on_a_road_inside_the_boundary_are_out_of_bounds():
    from shapely.geometry import box

    from caddie.geometry import LANE_WIDTH_M, LIE_CODE

    road = (LineString([(80, -10), (80, 110)]), LANE_WIDTH_M)  # two lanes, on a cell edge
    lie, before = _ob_grid([box(0, 0, 100, 100)], [road])
    assert np.all(lie[:, 15] == LIE_CODE["ob"])  # centre 77.5, 2.5 m from the centre line
    assert np.all(lie[:, 16] == LIE_CODE["ob"])  # centre 82.5
    assert np.all(lie[:, 14] == LIE_CODE["rough"])  # centre 72.5, 7.5 m away
    assert np.all(lie[:, 17] == LIE_CODE["rough"])
    assert np.array_equal(lie[:, :14], before[:, :14])


def test_mapped_golf_ground_is_never_out_of_bounds():
    from shapely.geometry import box

    from caddie.geometry import LANE_WIDTH_M, LIE_CODE

    # the fairway (x 40 to 60) sticks out of a boundary that ends at x = 50, and a road crosses it
    road = (LineString([(-10, 50), (110, 50)]), LANE_WIDTH_M)
    lie, _ = _ob_grid([box(50, 0, 100, 100)], [road])
    assert np.all(lie[:, 8:12] == LIE_CODE["fairway"])
    assert np.all(lie[:, :8] == LIE_CODE["ob"])
    assert lie[10, 15] == LIE_CODE["ob"] and lie[12, 15] == LIE_CODE["rough"]


def test_trees_outside_the_boundary_are_out_of_bounds():
    from shapely.geometry import Point as P
    from shapely.geometry import box

    from caddie.geometry import LIE_CODE

    trees = {"trees": [P(10, 10).buffer(4.0), P(80, 80).buffer(4.0)]}
    lie, before = _ob_grid([box(20, 0, 100, 100)], [], extra=trees)
    assert before[1, 1] == LIE_CODE["trees"] and lie[1, 1] == LIE_CODE["ob"]
    assert lie[15, 15] == LIE_CODE["trees"]


def test_no_boundary_and_no_roads_changes_nothing():
    from caddie.geometry import out_of_bounds_shape

    assert out_of_bounds_shape([], [], [], (0.0, 0.0, 100.0, 100.0)) is None
    lie, before = _ob_grid([], [])
    assert np.array_equal(lie, before)


@pytest.fixture(scope="module")
def osm_without_bounds(tmp_path_factory, osm) -> Path:
    """The committed map file with the part 34 features taken out again."""
    from caddie.geometry import PUBLIC_ROAD_VALUES

    def is_bounds(f: dict) -> bool:
        p = f["properties"]
        return p.get("leisure") == "golf_course" or p.get("highway") in PUBLIC_ROAD_VALUES

    path = tmp_path_factory.mktemp("osm") / "no_bounds.geojson"
    kept = [f for f in osm["features"] if not is_bounds(f)]
    path.write_text(json.dumps({"type": "FeatureCollection", "features": kept}))
    return path


@pytest.mark.parametrize("number", list(range(1, 19)))
def test_built_holes_turn_only_rough_and_trees_out_of_bounds(number, tmp_path, osm_without_bounds):
    from caddie.geometry import LIE_CODE, build_hole

    hole = _hole(number, tmp_path)
    before = build_hole(
        number,
        osm_without_bounds,
        DATA / "raw" / f"traced_{number}.geojson",
        holes_dir=tmp_path / "holes0",
        out_dir=tmp_path / "out0",
    )
    assert not np.any(before.lie == LIE_CODE["ob"])
    assert hole.lie.shape == before.lie.shape
    assert np.array_equal(hole.lie == LIE_CODE["out"], before.lie == LIE_CODE["out"])
    ob = hole.lie == LIE_CODE["ob"]
    assert np.all(np.isin(before.lie[ob], [LIE_CODE["rough"], LIE_CODE["trees"]]))
    for kind in ("tee", "bunker", "green"):
        assert np.array_equal(hole.lie == LIE_CODE[kind], before.lie == LIE_CODE[kind]), kind
    assert hole.polygons_xy.keys() == before.polygons_xy.keys()  # nothing new is drawn
    assert hole.tees == before.tees and hole.pin_xy == before.pin_xy


def test_hole_1_has_out_of_bounds_where_it_crosses_junipero_serra(tmp_path):
    from caddie.geometry import LIE_CODE

    hole = _hole(1, tmp_path)
    ob_rows = np.unique(np.nonzero(hole.lie == LIE_CODE["ob"])[0])
    tee_row = int(hole.tee_xy[1] // hole.cell_m)
    pin_row = int(hole.pin_xy[1] // hole.cell_m)
    assert np.any((ob_rows > tee_row) & (ob_rows < pin_row))


def test_the_course_has_out_of_bounds_cells(tmp_path):
    from caddie.geometry import LIE_CODE

    total = sum(int(np.sum(_hole(n, tmp_path).lie == LIE_CODE["ob"])) for n in (1, 2, 12, 18))
    assert total > 0
