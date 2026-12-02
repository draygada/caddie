"""Part 27 slice 3: the launch monitor export to the canonical shots CSV."""

import importlib.util
from pathlib import Path

import pytest

SOLVER = Path(__file__).resolve().parents[1]
SAMPLE = Path(__file__).parent / "fixtures" / "stmax_sample.csv"


def _load():
    spec = importlib.util.spec_from_file_location(
        "stmax_to_shots", SOLVER / "scripts" / "stmax_to_shots.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_reads_the_shots_and_skips_titles_units_and_the_average_row():
    rows = _load().read_export(SAMPLE)
    assert len(rows) == 5
    assert {r["club"] for r in rows} == {"9i"}
    assert {r["date"] for r in rows} == {"2026-11-23"}
    assert {r["lie"] for r in rows} == {"mat"}


def test_converts_yards_to_metres_and_keeps_the_sign_of_offline():
    first = _load().read_export(SAMPLE)[0]
    # Shot 1 of the session: carry 120 yd, total 121 yd, offline -26 yd.
    assert first["carry_m"] == pytest.approx(120 * 0.9144)
    assert first["total_m"] == pytest.approx(121 * 0.9144)
    assert first["lateral_m"] == pytest.approx(-26 * 0.9144)


def test_keeps_a_topped_shot():
    # Shot 5 carried 121 yd and ran out to 155: it stays in.
    fifth = _load().read_export(SAMPLE)[4]
    assert fifth["total_m"] == pytest.approx(155 * 0.9144)


def test_writes_the_canonical_csv_the_fit_loads(tmp_path):
    from caddie.dispersion import load_shots

    mod = _load()
    out = tmp_path / "shots.csv"
    mod.write_shots([SAMPLE], out)
    assert out.read_text().splitlines()[0] == "club,carry_m,total_m,lateral_m,lie,date"
    shots = load_shots(out)
    assert list(shots) == ["9i"] and len(shots["9i"]) == 5


def test_an_unknown_club_name_is_an_error(tmp_path):
    bad = tmp_path / "bad.csv"
    bad.write_text(SAMPLE.read_text().replace("9 IRON", "MYSTERY CLUB"))
    with pytest.raises(ValueError, match="MYSTERY CLUB"):
        _load().read_export(bad)
