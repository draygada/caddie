"""Tests for caddie.dispersion (part 02)."""

import json
from pathlib import Path

import numpy as np
import pytest

FIXTURE_CSV = Path(__file__).resolve().parent / "fixtures" / "shots_fixture.csv"
FIXTURES = Path(__file__).resolve().parents[2] / "docs" / "fixtures"


# slice 1 -------------------------------------------------------------------


def test_load_shots_fixture():
    from caddie.dispersion import load_shots

    shots = load_shots(FIXTURE_CSV)
    assert set(shots) == {"driver", "5h", "7i", "9i", "sw"}
    d = shots["driver"]
    assert d.shape == (3,)
    for col in ("carry_m", "total_m", "lateral_m"):
        assert np.issubdtype(d[col].dtype, np.floating)
    assert d["lie"].dtype.kind == "U"
    assert (shots["driver"]["lateral_m"] < 0).any()
    assert set(shots["7i"]["lie"]) == {"mat", "rough"}


def test_load_shots_rejects_bad_header(tmp_path):
    from caddie.dispersion import load_shots

    bad = tmp_path / "bad.csv"
    bad.write_text("club,carry,total\n7i,1,2\n")
    with pytest.raises(ValueError, match="header"):
        load_shots(bad)


def test_committed_shots_csv_has_schema_only():
    from caddie.dispersion import SHOTS_COLUMNS

    path = Path(__file__).resolve().parents[1] / "data" / "raw" / "shots.csv"
    lines = path.read_text().splitlines()
    assert lines[0].split(",") == list(SHOTS_COLUMNS)


# slice 2 -------------------------------------------------------------------


def test_update_nig_recovers_mean_and_std():
    from caddie.dispersion import params_from_stats, prior_for, update_nig

    rng = np.random.default_rng(0)
    x = rng.normal(215.0, 15.0, size=200)
    s = prior_for("driver", handicap=15, driver_mu_hint=215.0).carry
    for v in x:
        s = update_nig(s, float(v))
    assert abs(s.m - 215.0) < 2.0
    assert abs(np.sqrt(s.beta / (s.alpha - 1)) - 15.0) < 2.0
    assert s.kappa == pytest.approx(5.0 + 200)
    stats = prior_for("driver", 15, 215.0)
    stats.carry = s
    mu_c, _, sigma_d, _, _ = params_from_stats(stats)
    assert mu_c == pytest.approx(s.m)
    assert abs(sigma_d - 15.0 / 215.0) < 0.01


def test_update_ig_recovers_direction_sigma():
    from caddie.dispersion import prior_for, update_ig

    rng = np.random.default_rng(1)
    theta = rng.normal(0.0, 6.0, size=200)
    s = prior_for("driver", 15, 215.0).theta
    for v in theta:
        s = update_ig(s, float(v))
    assert abs(np.sqrt(s.beta / (s.alpha - 1)) - 6.0) < 0.6


def test_update_order_does_not_matter():
    from caddie.dispersion import prior_for, update_club_stats

    rng = np.random.default_rng(2)
    n = 50
    carry = rng.normal(140, 8, n)
    total = carry + rng.normal(5, 2, n)
    lateral = rng.normal(0, 6, n)
    a = b = prior_for("7i", 15, 215.0)
    for i in range(n):
        a = update_club_stats(a, carry[i], total[i], lateral[i])
    for i in reversed(range(n)):
        b = update_club_stats(b, carry[i], total[i], lateral[i])
    assert a.n == b.n == n
    for comp in ("carry", "theta", "roll"):
        for fld, va in vars(getattr(a, comp)).items():
            assert abs(va - getattr(getattr(b, comp), fld)) < 1e-9 * max(1.0, abs(va))


# slice 3 -------------------------------------------------------------------


def test_prior_with_zero_shots_is_in_band():
    from caddie.dispersion import params_from_stats, prior_for

    mu_c, sigma_theta, sigma_d, mu_r, sigma_r = params_from_stats(prior_for("7i", 15, 215.0))
    assert 120 <= mu_c <= 160
    assert 5 <= sigma_theta <= 9
    assert sigma_d == pytest.approx(0.08)
    assert mu_r > 0 and sigma_r > 0


def test_prior_moves_posterior_mean_under_three_percent():
    from caddie.dispersion import params_from_stats, prior_for, update_club_stats

    rng = np.random.default_rng(3)
    carry = rng.normal(150.0, 10.0, 50)  # deliberately off the 7i prior centre (~140)
    total = carry + rng.normal(4, 1.5, 50)
    lateral = rng.normal(0, 8, 50)
    s = prior_for("7i", 15, 215.0)
    for c, t, lat in zip(carry, total, lateral, strict=True):
        s = update_club_stats(s, float(c), float(t), float(lat))
    mu_c = params_from_stats(s)[0]
    assert abs(mu_c - carry.mean()) / carry.mean() < 0.03


# slice 4 -------------------------------------------------------------------


def _mixture_carries(rng, n, mu_c, sigma_d, p):
    mishit = rng.random(n) < p
    x = rng.normal(0.0, 1.0, n) + np.where(mishit, -2.0, 0.0)
    return mu_c * (1 + sigma_d * x)


def test_fit_p_recovers_mishit_rate():
    from caddie.dispersion import fit_p

    rng = np.random.default_rng(0)  # seed 4 draws only 2 mishits in 60, which fits p = 0.02
    carry = _mixture_carries(rng, 60, 140.0, 0.06, 0.10)
    p = fit_p(carry, mu_c=140.0, sigma_d=0.06)
    assert 0.03 <= p <= 0.20


def test_fit_p_hits_lower_bound_without_mishits():
    from caddie.dispersion import fit_p

    rng = np.random.default_rng(5)
    carry = _mixture_carries(rng, 60, 140.0, 0.06, 0.0)
    p = fit_p(carry, mu_c=140.0, sigma_d=0.06)
    assert p == pytest.approx(0.02, abs=1e-3)


def test_fit_club_round_trips_synthetic_data():
    from caddie.dispersion import SHOT_DTYPE, fit_club

    rng = np.random.default_rng(6)
    n = 80
    carry = _mixture_carries(rng, n, 140.0, 0.06, 0.08)
    theta = rng.normal(0, 6.0, n)
    lateral = carry * np.tan(np.radians(theta))
    total = carry + rng.normal(5.0, 2.0, n)
    shots = np.array(
        [(c, t, lat, "mat", "2026-11-01") for c, t, lat in zip(carry, total, lateral, strict=True)],
        dtype=SHOT_DTYPE,
    )
    cp = fit_club("7i", shots, handicap=15, driver_mu_hint=215.0)
    assert cp.sampled and cp.stats is not None and cp.stats.n == n
    assert abs(cp.mu_c - carry.mean()) < 2.0
    assert abs(cp.sigma_theta_deg - 6.0) < 1.0
    assert abs(cp.mu_r - 5.0) < 1.0
    assert abs(cp.sigma_r - 2.0) < 0.7
    assert 0.02 <= cp.p <= 0.25


# slice 5 -------------------------------------------------------------------


def _synthetic_shots(rng, n, mu_c, sigma_d, p, sigma_theta, mu_r, sigma_r, lie="mat"):
    from caddie.dispersion import SHOT_DTYPE

    carry = _mixture_carries(rng, n, mu_c, sigma_d, p)
    theta = rng.normal(0, sigma_theta, n)
    lateral = carry * np.tan(np.radians(theta))
    total = carry + rng.normal(mu_r, sigma_r, n)
    return np.array(
        [(c, t, lat, lie, "2026-11-01") for c, t, lat in zip(carry, total, lateral, strict=True)],
        dtype=SHOT_DTYPE,
    )


def test_fit_rough_multipliers_recovers_carry_ratio():
    from caddie.dispersion import fit_club, fit_rough_multipliers

    rng = np.random.default_rng(7)
    mat = fit_club("7i", _synthetic_shots(rng, 50, 140.0, 0.06, 0.05, 6.0, 5.0, 2.0), 15, 215.0)
    rough = _synthetic_shots(rng, 20, 140.0 * 0.88, 0.08, 0.05, 8.0, 2.5, 2.0, lie="rough")
    mult = fit_rough_multipliers(mat, rough)
    assert set(mult) == {"carry", "sigma", "roll"}
    assert abs(mult["carry"] - 0.88) < 0.03
    assert mult["sigma"] > 1.0
    assert 0.0 <= mult["roll"] <= 1.0


def test_fit_rough_multipliers_defaults_below_15_shots():
    from caddie.dispersion import ROUGH_DEFAULTS, fit_club, fit_rough_multipliers

    rng = np.random.default_rng(8)
    mat = fit_club("7i", _synthetic_shots(rng, 50, 140.0, 0.06, 0.05, 6.0, 5.0, 2.0), 15, 215.0)
    rough = _synthetic_shots(rng, 14, 120.0, 0.08, 0.05, 8.0, 2.5, 2.0, lie="rough")
    assert fit_rough_multipliers(mat, rough) == ROUGH_DEFAULTS


# slice 6 -------------------------------------------------------------------


def _sampled_bag():
    from caddie.dispersion import ClubParams

    spec = {  # mu_c, sigma_theta, sigma_d, p, mu_r, sigma_r
        "driver": (215.0, 6.5, 0.07, 0.10, 18.0, 8.0),
        "5h": (172.0, 6.0, 0.065, 0.08, 10.0, 5.0),
        "7i": (140.0, 5.5, 0.06, 0.07, 5.0, 2.5),
        "9i": (118.0, 5.0, 0.06, 0.06, 3.0, 2.0),
        "sw": (86.0, 5.0, 0.07, 0.06, 1.5, 1.5),
    }
    return {k: ClubParams(*v, sampled=True, stats=None) for k, v in spec.items()}


def test_interpolate_clubs_fills_the_bag():
    from caddie.dispersion import CLUB_ORDER, interpolate_clubs

    clubs = interpolate_clubs(_sampled_bag())
    assert list(clubs) == CLUB_ORDER and len(clubs) == 12
    mu = [clubs[c].mu_c for c in CLUB_ORDER]
    assert all(a > b for a, b in zip(mu, mu[1:], strict=False)), mu
    for c, cp in clubs.items():
        for v in (cp.mu_c, cp.sigma_theta_deg, cp.sigma_d, cp.p, cp.mu_r, cp.sigma_r):
            assert np.isfinite(v), c
        assert cp.sampled == (c in _sampled_bag())
        assert cp.stats is None or cp.sampled


def test_interpolate_clubs_ratios_and_partial_wedges():
    from caddie.dispersion import interpolate_clubs

    clubs = interpolate_clubs(_sampled_bag())
    assert clubs["3w"].mu_c == pytest.approx(0.92 * 215.0)
    assert clubs["6i"].mu_c == pytest.approx(1.08 * 140.0)
    assert clubs["pw"].mu_c == pytest.approx(0.90 * 118.0)
    assert clubs["sw70"].mu_c == pytest.approx(0.78 * 86.0)
    assert clubs["sw30"].sigma_theta_deg == pytest.approx(1.2 * 5.0)
    assert clubs["sw30"].sigma_d == pytest.approx(1.2 * 0.07)
    assert clubs["sw30"].mu_r == pytest.approx(1.5)
    # 8i sits between 7i and 9i in mu_c, so its other parameters do too
    assert 5.0 <= clubs["8i"].sigma_theta_deg <= 5.5
    assert 3.0 <= clubs["8i"].mu_r <= 5.0


# slice 7 -------------------------------------------------------------------

CONTRACT_PUTTING = {
    "distance_m": [1, 2, 3, 4, 6, 8, 10, 15, 25],
    "expected_putts": [1.07, 1.41, 1.64, 1.78, 1.85, 1.93, 1.98, 2.15, 2.4],
}


class StubPutting:
    """Stands in for part 03's PuttingTable: only `to_json` is needed here."""

    def to_json(self) -> dict:
        return dict(CONTRACT_PUTTING)


@pytest.fixture(scope="module")
def synthetic_shots_csv(tmp_path_factory):
    rng = np.random.default_rng(9)
    spec = {
        "driver": (100, 215.0, 0.07, 0.10, 6.5, 18.0, 8.0, "tee"),
        "5h": (50, 172.0, 0.065, 0.08, 6.0, 10.0, 5.0, "mat"),
        "7i": (50, 140.0, 0.06, 0.07, 5.5, 5.0, 2.5, "mat"),
        "9i": (50, 118.0, 0.06, 0.06, 5.0, 3.0, 2.0, "mat"),
        "sw": (50, 86.0, 0.07, 0.06, 5.0, 1.5, 1.5, "mat"),
    }
    lines = ["club,carry_m,total_m,lateral_m,lie,date"]
    for club, (n, mu, sd, p, st, mr, sr, lie) in spec.items():
        for row in _synthetic_shots(rng, n, mu, sd, p, st, mr, sr, lie):
            lines.append(
                f"{club},{row['carry_m']:.2f},{row['total_m']:.2f},{row['lateral_m']:.2f},{lie},2026-11-01"
            )
    for row in _synthetic_shots(rng, 20, 140.0 * 0.9, 0.078, 0.07, 7.0, 2.5, 2.0, "rough"):
        lines.append(
            f"7i,{row['carry_m']:.2f},{row['total_m']:.2f},{row['lateral_m']:.2f},rough,2026-11-01"
        )
    path = tmp_path_factory.mktemp("shots") / "shots.csv"
    path.write_text("\n".join(lines) + "\n")
    return path


CLUB_KEYS = {"mu_c", "sigma_theta_deg", "sigma_d", "p", "mu_r", "sigma_r", "sampled", "stats"}
NIG_KEYS = {"m", "kappa", "alpha", "beta"}


BUNKER_ONLY = {"roll_from", "p", "max_total_m"}  # part 32


def test_player_json_matches_contract(synthetic_shots_csv, tmp_path):
    from caddie.dispersion import CLUB_ORDER, build_player, write_player_json

    player = build_player(synthetic_shots_csv, StubPutting(), handicap=15)
    out = tmp_path / "player.json"
    write_player_json(player, out)
    doc = json.loads(out.read_text())
    assert set(doc) == {"handicap", "clubs", "club_order", "lie", "putting"}
    assert doc["handicap"] == 15
    assert doc["club_order"] == CLUB_ORDER and set(doc["clubs"]) == set(CLUB_ORDER)
    for club, cp in doc["clubs"].items():
        # The offset (part 28) is written only when it is not 0.
        assert set(cp) - {"mu_theta_deg"} == CLUB_KEYS, club
        if cp["sampled"]:
            st = cp["stats"]
            assert set(st) == {"n", "carry", "theta", "roll"}
            assert st["n"] in (50, 100)
            assert set(st["carry"]) == NIG_KEYS and set(st["roll"]) == NIG_KEYS
            assert set(st["theta"]) == {"alpha", "beta"}
        else:
            assert cp["stats"] is None
    assert set(doc["lie"]) == {"tee", "fairway", "rough", "bunker"}
    for name, v in doc["lie"].items():
        assert set(v) == {"carry", "sigma", "roll"} | (BUNKER_ONLY if name == "bunker" else set())
    assert doc["lie"]["tee"] == doc["lie"]["fairway"] == {"carry": 1.0, "sigma": 1.0, "roll": 1.0}
    assert doc["lie"]["bunker"] == {
        "carry": 0.8,
        "sigma": 1.6,
        "roll": 0.0,
        "roll_from": 1.0,
        "p": 0.40,
        "max_total_m": 106.07,
    }  # part 32
    assert 0.85 <= doc["lie"]["rough"]["carry"] <= 0.95
    assert doc["putting"] == CONTRACT_PUTTING
    # point estimates are consistent with the stored posterior state
    drv = doc["clubs"]["driver"]
    assert drv["mu_c"] == pytest.approx(drv["stats"]["carry"]["m"])
    assert abs(drv["mu_c"] - 215.0) < 5


def test_player_sample_written_to_out(synthetic_shots_csv):
    """The part's Done-when artifact: solver/out/player.sample.json from synthetic data."""
    from caddie.dispersion import build_player, write_player_json

    out = Path(__file__).resolve().parents[1] / "out" / "player.sample.json"
    write_player_json(build_player(synthetic_shots_csv, StubPutting(), 15), out)
    assert json.loads(out.read_text())["clubs"]["7i"]["sampled"] is True


# slice 8 -------------------------------------------------------------------


def test_stats_updates_fixture_is_reproducible(tmp_path):
    from caddie.dispersion import write_stats_updates_fixture

    committed = FIXTURES / "stats_updates.json"
    regenerated = tmp_path / "stats_updates.json"
    write_stats_updates_fixture(regenerated)
    assert json.loads(committed.read_text()) == json.loads(regenerated.read_text())


def test_stats_updates_fixture_shape():
    from caddie.dispersion import IG, NIG, ClubStats, update_club_stats

    doc = json.loads((FIXTURES / "stats_updates.json").read_text())
    assert doc["club"] == "driver" and len(doc["observations"]) == 5
    assert len(doc["after"]) == 5
    s = ClubStats(
        n=doc["prior"]["n"],
        carry=NIG(**doc["prior"]["carry"]),
        theta=IG(**doc["prior"]["theta"]),
        roll=NIG(**doc["prior"]["roll"]),
    )
    for obs, after in zip(doc["observations"], doc["after"], strict=True):
        s = update_club_stats(s, *obs)
        assert s.n == after["n"]
        assert abs(s.carry.m - after["carry"]["m"]) < 1e-9
        assert abs(s.theta.beta - after["theta"]["beta"]) < 1e-9


# part 15 -------------------------------------------------------------------


@pytest.fixture(scope="module")
def course_fixture():
    return json.loads((FIXTURES / "course_log.json").read_text())


@pytest.fixture()
def course_log_path(course_fixture, tmp_path):
    path = tmp_path / "caddie-log.json"
    path.write_text(json.dumps(course_fixture["log"]))
    return path


def _toy():
    from tests.fixtures.toy_hole import toy_hole, toy_player

    return toy_hole(), toy_player()


def _assert_json_close(a, b, where="doc"):
    if isinstance(a, dict):
        assert isinstance(b, dict) and a.keys() == b.keys(), where
        for k in a:
            _assert_json_close(a[k], b[k], f"{where}.{k}")
    elif isinstance(a, list):
        assert isinstance(b, list) and len(a) == len(b), where
        for k, (x, y) in enumerate(zip(a, b, strict=True)):
            _assert_json_close(x, y, f"{where}[{k}]")
    elif isinstance(a, float) or isinstance(b, float):
        assert a == pytest.approx(b, abs=1e-9), where
    else:
        assert a == b, where


def test_course_log_fixture_is_reproducible(tmp_path):
    from caddie.dispersion import write_course_log_fixture

    hole, player = _toy()
    regenerated = tmp_path / "course_log.json"
    write_course_log_fixture(regenerated, hole, player)
    committed = json.loads((FIXTURES / "course_log.json").read_text())
    # Not exact equality: sin, cos and arctan differ in the last bit between platforms.
    _assert_json_close(committed, json.loads(regenerated.read_text()))


def test_course_log_fixture_shape(course_fixture):
    assert len(course_fixture["log"]["shots"]) == 20
    assert set(course_fixture["skipped"].values()) == {
        "penalty",
        "accuracy",
        "green",
        "aim",
        "open",
    }
    learned = sum(len(v) for v in course_fixture["observations"].values())
    assert learned == 20 - len(course_fixture["skipped"])
    stored = [s for s in course_fixture["log"]["shots"] if "endLie" in s]
    assert 0 < len(stored) < 20  # both the stored lie and the grid lookup are exercised


def test_load_course_log_matches_fixture(course_fixture, course_log_path):
    from caddie.dispersion import load_course_log
    from caddie.export import player_from_json

    hole, _ = _toy()
    player = player_from_json(course_fixture["player"])
    got = load_course_log(course_log_path, hole, player)
    assert set(got) == set(course_fixture["observations"])
    for club, rows in course_fixture["observations"].items():
        np.testing.assert_allclose(np.array(got[club]), np.array(rows), rtol=0, atol=1e-9)


def test_course_observation_by_hand():
    """Straight 30 m, 2 m mean roll on fairway: carry 28, no lateral; 3 m right keeps theta."""
    from caddie.dispersion import _course_observation, course_shot_skip_reason

    hole, player = _toy()
    shot = {
        "start": {"x": 27.5, "y": 2.5},
        "end": {"x": 27.5, "y": 32.5},
        "startAcc": 3.0,
        "endAcc": 4.0,
        "lie": 2,
        "club": "test7i",
        "aimDeg": 0.0,
        "recAimDeg": 0.0,
        "t": 0,
        "outcome": "normal",
    }
    assert course_shot_skip_reason(shot, hole, player) is None
    carry, total, lateral = _course_observation(shot, hole, player)
    assert (carry, total, lateral) == pytest.approx((28.0, 30.0, 0.0))
    shot["end"] = {"x": 30.5, "y": 32.5}
    carry, total, lateral = _course_observation(shot, hole, player)
    assert total == pytest.approx(np.hypot(3.0, 30.0))
    assert np.degrees(np.arctan2(lateral, carry)) == pytest.approx(
        np.degrees(np.arctan2(3.0, 30.0))
    )
    shot["end"] = {"x": 27.5, "y": 3.5}  # shorter than the mean roll
    assert course_shot_skip_reason(shot, hole, player) == "short"
    shot["endLie"] = 4  # bunker: no roll, so the whole metre is carry
    assert course_shot_skip_reason(shot, hole, player) is None


def test_stats_from_params_round_trip():
    from caddie.dispersion import params_from_stats, stats_from_params

    _, player = _toy()
    cp = player.clubs["test7i"]
    stats = stats_from_params(cp)
    assert stats.n == 0 and stats.carry.kappa == 5.0 and stats.theta.alpha == 2.5
    back = params_from_stats(stats)
    assert back == pytest.approx(
        (cp.mu_c, cp.sigma_theta_deg, cp.sigma_d, cp.mu_r, cp.sigma_r), abs=1e-9
    )


def _clubs_json(player) -> dict:
    from dataclasses import asdict

    return {name: asdict(cp) for name, cp in player.clubs.items()}


def test_fold_course_shots_changes_exactly_the_clubs_hit(course_fixture, course_log_path):
    from caddie.dispersion import fold_course_shots, load_course_log
    from caddie.export import player_from_json

    hole, _ = _toy()
    player = player_from_json(course_fixture["player"])
    before = _clubs_json(player)
    learned = fold_course_shots(player, load_course_log(course_log_path, hole, player))
    assert _clubs_json(player) == before  # the input player is untouched
    after = _clubs_json(learned)
    changed = {c for c in after if after[c] != before[c]}
    assert changed == set(course_fixture["observations"]) == {"test7i", "testsw"}
    for club in changed:
        assert learned.clubs[club].p == player.clubs[club].p
        assert learned.clubs[club].sampled == player.clubs[club].sampled
        want = course_fixture["after"][club]
        got = after[club]["stats"]
        assert (
            got["n"]
            == want["n"]
            == len(course_fixture["observations"][club]) + (before[club]["stats"] or {"n": 0})["n"]
        )
        for part in ("carry", "theta", "roll"):
            for key, value in want[part].items():
                assert got[part][key] == pytest.approx(value, abs=1e-9)
    assert learned.lie == player.lie


def test_fold_course_shots_with_nothing_to_learn(course_fixture):
    from caddie.dispersion import fold_course_shots
    from caddie.export import player_from_json

    player = player_from_json(course_fixture["player"])
    assert _clubs_json(fold_course_shots(player, {})) == _clubs_json(player)
    stray = {"putter": [(1.0, 1.0, 0.0)]}
    assert _clubs_json(fold_course_shots(player, stray)) == _clubs_json(player)


def test_cli_fit_course_log_changes_exactly_the_clubs_hit(tmp_path):
    """`fit --course-log` folds an exported log in after the simulator shots (part 15)."""
    from caddie.cli import SOLVER_DIR, main

    def shot(club, start, end, **over):
        return {
            "start": {"x": start[0], "y": start[1]},
            "end": {"x": end[0], "y": end[1]},
            "startAcc": 4.0,
            "endAcc": 0.0,
            "lie": 2,
            "club": club,
            "aimDeg": 0.0,
            "recAimDeg": 0.0,
            "t": 0,
            "outcome": "normal",
            **over,
        }

    shots = [
        shot("sw30", (27.5, 2.5), (27.5, 30.0)),
        shot("sw30", (22.5, 2.5), (24.0, 33.0)),
        shot("sw50", (27.5, 2.5), (27.5, 44.0), outcome="green", endLie=5),
        shot("7i", (27.5, 2.5), (27.5, 40.0), outcome="penalty"),
    ]
    log_a, log_b = tmp_path / "a.json", tmp_path / "b.json"
    log_a.write_text(json.dumps({"version": 1, "hole": "toy", "shots": shots[:2]}))
    log_b.write_text(json.dumps({"version": 1, "hole": "toy", "shots": shots[2:]}))
    fit = [
        "fit",
        "--shots",
        str(SOLVER_DIR / "tests" / "fixtures" / "shots_fixture.csv"),
        "--putting",
        str(SOLVER_DIR / "data" / "raw" / "putting.csv"),
    ]
    assert main([*fit, "--out", str(tmp_path / "base")]) == 0
    with_logs = [*fit, "--course-log", str(log_a), "--course-log", str(log_b)]
    assert main([*with_logs, "--out", str(tmp_path / "course")]) == 0
    base = json.loads((tmp_path / "base" / "player.json").read_text())
    course = json.loads((tmp_path / "course" / "player.json").read_text())
    changed = {c for c in base["clubs"] if base["clubs"][c] != course["clubs"][c]}
    assert changed == {"sw30", "sw50"}
    assert course["clubs"]["sw30"]["stats"]["n"] == 2
    assert course["clubs"]["sw50"]["stats"]["n"] == 1
    assert course["clubs"]["sw30"]["sampled"] is False
    assert course["clubs"]["sw30"]["p"] == base["clubs"]["sw30"]["p"]
    assert {k: v for k, v in course.items() if k != "clubs"} == {
        k: v for k, v in base.items() if k != "clubs"
    }


# --- part 27: interim player from the clubs measured so far -----------------------------


def test_implied_driver_carry():
    from caddie.dispersion import implied_driver_carry

    # With driver shots it is their mean carry, whatever else is there.
    assert implied_driver_carry({"driver": 210.0, "sw": 80.0}) == 210.0
    # Without them: the mean of each measured club's carry over its fraction of driver carry.
    assert implied_driver_carry({"sw": 86.0, "9i": 118.0}) == pytest.approx(
        (86.0 / 0.40 + 118.0 / 0.55) / 2
    )
    assert implied_driver_carry({"9i": 110.0}) == pytest.approx(200.0)
    with pytest.raises(ValueError):
        implied_driver_carry({})


@pytest.fixture(scope="module")
def two_club_shots_csv(tmp_path_factory):
    rng = np.random.default_rng(27)
    spec = {
        "9i": (50, 118.0, 0.06, 0.06, 5.0, 3.0, 2.0),
        "sw": (50, 86.0, 0.07, 0.06, 5.0, 1.5, 1.5),
    }
    lines = ["club,carry_m,total_m,lateral_m,lie,date"]
    for club, (n, mu, sd, p, st, mr, sr) in spec.items():
        for row in _synthetic_shots(rng, n, mu, sd, p, st, mr, sr, "mat"):
            lines.append(
                f"{club},{row['carry_m']:.2f},{row['total_m']:.2f},{row['lateral_m']:.2f},mat,2026-12-01"
            )
    path = tmp_path_factory.mktemp("shots2") / "shots.csv"
    path.write_text("\n".join(lines) + "\n")
    return path


def test_build_player_with_only_two_sampled_clubs(two_club_shots_csv, caplog):
    from caddie.dispersion import (
        CLUB_ORDER,
        PRIOR_CARRY_FRACTION_OF_DRIVER,
        ROUGH_DEFAULTS,
        build_player,
        implied_driver_carry,
        load_shots,
    )

    with caplog.at_level("WARNING"):
        player = build_player(two_club_shots_csv, StubPutting(), handicap=15)
    assert list(player.clubs) == CLUB_ORDER

    for club in ("sw", "9i"):
        assert player.clubs[club].sampled and player.clubs[club].stats.n == 50

    shots = load_shots(two_club_shots_csv)
    driver = implied_driver_carry({c: float(np.mean(shots[c]["carry_m"])) for c in shots})
    mean_p = (player.clubs["sw"].p + player.clubs["9i"].p) / 2
    for club in ("driver", "5h", "7i"):
        cp = player.clubs[club]
        assert not cp.sampled and cp.stats is None, club
        assert cp.mu_c == pytest.approx(PRIOR_CARRY_FRACTION_OF_DRIVER[club] * driver)
        # Spread is borrowed from the clubs that were hit, not from the generic band.
        assert cp.sigma_theta_deg == pytest.approx(
            (player.clubs["sw"].sigma_theta_deg + player.clubs["9i"].sigma_theta_deg) / 2
        )
        assert cp.sigma_d == pytest.approx(
            (player.clubs["sw"].sigma_d + player.clubs["9i"].sigma_d) / 2
        )
        assert cp.p == pytest.approx(mean_p)

    # The clubs in between still come from interpolate_clubs, longest first.
    carries = [player.clubs[c].mu_c for c in CLUB_ORDER]
    assert carries == sorted(carries, reverse=True)
    assert player.lie["rough"] == ROUGH_DEFAULTS
    assert any("not measured" in r.message and "driver" in r.message for r in caplog.records)


def test_build_player_needs_at_least_one_sampled_club(tmp_path):
    from caddie.dispersion import build_player

    path = tmp_path / "shots.csv"
    path.write_text("club,carry_m,total_m,lateral_m,lie,date\npw,100,104,1,mat,2026-12-01\n")
    with pytest.raises(ValueError):
        build_player(path, StubPutting(), handicap=15)


# --- part 28: a direction offset for each club ---------------------------------------------


def test_offset_in_sigmas_from_miss_rates():
    from caddie.dispersion import TEE_MISS_25, offset_in_sigmas

    assert offset_in_sigmas(0.25, 0.25) == pytest.approx(0.0, abs=1e-12)
    # Shot Scope, 25 handicap: driver 19 percent left and 28 right; all tee clubs 19 and 27.
    assert TEE_MISS_25 == {"driver": (0.19, 0.28), "5h": (0.19, 0.27)}
    assert offset_in_sigmas(0.19, 0.28) == pytest.approx(0.148, abs=5e-4)
    assert offset_in_sigmas(0.19, 0.27) == pytest.approx(0.133, abs=5e-4)
    assert offset_in_sigmas(0.28, 0.19) == pytest.approx(-offset_in_sigmas(0.19, 0.28))


def test_update_club_stats_measures_spread_about_the_offset():
    from caddie.dispersion import prior_for, update_club_stats

    stats = prior_for("9i", 15, 200.0)
    carry, lateral = 100.0, 100.0 * np.tan(np.radians(4.0))  # a shot 4 degrees right
    about_zero = update_club_stats(stats, carry, 103.0, lateral)
    about_four = update_club_stats(stats, carry, 103.0, lateral, mu_theta_deg=4.0)
    assert about_zero.theta.beta == pytest.approx(stats.theta.beta + 4.0**2 / 2)
    assert about_four.theta.beta == pytest.approx(stats.theta.beta)
    assert about_four.carry == about_zero.carry and about_four.roll == about_zero.roll


@pytest.fixture(scope="module")
def offset_shots_csv(tmp_path_factory):
    """sw pulled 6 degrees left, 9i pushed 3 degrees right, 5 degrees of spread about each."""
    rng = np.random.default_rng(28)
    lines = ["club,carry_m,total_m,lateral_m,lie,date"]
    for club, mu_c, offset in (("9i", 118.0, 3.0), ("sw", 86.0, -6.0)):
        carry = rng.normal(mu_c, 0.05 * mu_c, 200)
        theta = rng.normal(offset, 5.0, 200)
        for c, t in zip(carry, theta, strict=True):
            lines.append(
                f"{club},{c:.2f},{c + 2:.2f},{c * np.tan(np.radians(t)):.3f},mat,2026-12-01"
            )
    path = tmp_path_factory.mktemp("shots28") / "shots.csv"
    path.write_text("\n".join(lines) + "\n")
    return path


def test_fit_gives_each_club_its_offset(offset_shots_csv, tmp_path):
    from caddie.dispersion import build_player, offset_in_sigmas, write_player_json
    from caddie.export import player_from_json

    player = build_player(offset_shots_csv, StubPutting(), handicap=15)
    nine, sw = player.clubs["9i"], player.clubs["sw"]
    # Measured: the mean angle, and a spread about it, not about zero.
    assert nine.mu_theta_deg == pytest.approx(3.0, abs=0.8)
    assert sw.mu_theta_deg == pytest.approx(-6.0, abs=0.8)
    assert nine.sigma_theta_deg == pytest.approx(5.0, abs=0.6)
    assert sw.sigma_theta_deg == pytest.approx(5.0, abs=0.6)
    # Not measured, hit off the tee: the published offset, in units of the club's own spread.
    driver, hybrid = player.clubs["driver"], player.clubs["5h"]
    assert driver.mu_theta_deg == pytest.approx(
        offset_in_sigmas(0.19, 0.28) * driver.sigma_theta_deg
    )
    assert hybrid.mu_theta_deg == pytest.approx(
        offset_in_sigmas(0.19, 0.27) * hybrid.sigma_theta_deg
    )
    assert driver.mu_theta_deg > 0
    # Not measured, an iron: no offset.
    assert player.clubs["7i"].mu_theta_deg == 0.0
    # Partial wedges copy the sand wedge; the field survives the file and reads as 0 without it.
    assert player.clubs["sw50"].mu_theta_deg == sw.mu_theta_deg
    out = tmp_path / "player.json"
    write_player_json(player, out)
    doc = json.loads(out.read_text())
    assert doc["clubs"]["sw"]["mu_theta_deg"] == pytest.approx(sw.mu_theta_deg)
    assert player_from_json(doc).clubs["sw"].mu_theta_deg == pytest.approx(sw.mu_theta_deg)
    del doc["clubs"]["sw"]["mu_theta_deg"]
    assert player_from_json(doc).clubs["sw"].mu_theta_deg == 0.0


# part 36 -------------------------------------------------------------------


def _carry_ratios_doc() -> dict:
    from caddie.dispersion import (
        CLUB_ORDER,
        NOMINAL_CARRY,
        NOMINAL_REF,
        PRIOR_CARRY_FRACTION_OF_DRIVER,
    )

    return {
        "club_order": list(CLUB_ORDER),
        "prior_carry_fraction_of_driver": dict(PRIOR_CARRY_FRACTION_OF_DRIVER),
        "nominal_carry": {c: r for c, r in NOMINAL_CARRY.items() if r is not None},
        "nominal_ref": dict(NOMINAL_REF),
    }


def test_carry_ratios_fixture_matches_dispersion():
    """docs/fixtures/carry_ratios.json mirrors the prefill ratios for the app (part 36).

    Set CADDIE_WRITE_FIXTURES=1 to rewrite it after changing the ratios.
    """
    import os

    path = FIXTURES / "carry_ratios.json"
    doc = _carry_ratios_doc()
    if os.environ.get("CADDIE_WRITE_FIXTURES") == "1":
        path.write_text(json.dumps(doc, indent=1) + "\n")
    assert json.loads(path.read_text()) == doc
