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


# Part 36 slice 4: the same rules as app/src/lib/stmax.ts, checked against docs/fixtures/stmax/.
#
# One folder per case: export.csv and expected.json. Python raises on an unmatched club name
# instead of keeping it, so broken_rows is checked twice: the whole file raises naming CHIPPER,
# and the file cut before the CHIPPER row reads as the expected 9 IRON group and skipped rows.
#
# Rounding, as in stmax.test.ts: meters rounded to 4 decimals with Math.round (half up).

import json  # noqa: E402
import math  # noqa: E402

FIXTURES = SOLVER.parent / "docs" / "fixtures" / "stmax"
CASES = sorted(p.name for p in FIXTURES.iterdir() if p.is_dir())


def _round4(x: float) -> float:
    v = math.floor(x * 1e4 + 0.5) / 1e4
    return 0.0 if v == 0 else v


def _rounded(result: dict) -> dict:
    if result["outcome"] == "unreadable":
        return result
    groups = [
        {
            **g,
            "shots": [
                {**s, **{k: _round4(s[k]) for k in ("carry_m", "total_m", "lateral_m")}}
                for s in g["shots"]
            ],
        }
        for g in result["groups"]
    ]
    return {**result, "groups": groups}


def _expected(name: str) -> dict:
    raw = json.loads((FIXTURES / name / "expected.json").read_text())
    raw.pop("note", None)
    return raw


def test_the_fixture_folder_has_the_six_cases():
    assert CASES == [
        "9i_2026-11-23",
        "broken_rows",
        "not_a_launch_monitor",
        "sw_2026-11-23",
        "sw_2026-11-23_meters",
        "unknown_units",
    ]


@pytest.mark.parametrize("name", [c for c in CASES if c != "broken_rows"])
def test_a_fixture_reads_as_its_expected_json(name):
    text = (FIXTURES / name / "export.csv").read_text()
    assert _rounded(_load().read_stmax(text)) == _expected(name)


def test_broken_rows_raises_on_the_unknown_club_name():
    text = (FIXTURES / "broken_rows" / "export.csv").read_text()
    with pytest.raises(ValueError, match="CHIPPER"):
        _load().read_stmax(text)


def test_broken_rows_before_the_unknown_club_drops_rows_with_their_reasons():
    text = (FIXTURES / "broken_rows" / "export.csv").read_text()
    cut = text[: text.index("CHIPPER")]
    expected = _expected("broken_rows")
    expected["groups"] = [g for g in expected["groups"] if g["name"] == "9 IRON"]
    expected["skipped"] = [s for s in expected["skipped"] if s["name"] == "9 IRON"]
    assert _rounded(_load().read_stmax(cut)) == expected


def test_windows_line_endings_read_the_same():
    text = (FIXTURES / "9i_2026-11-23" / "export.csv").read_text()
    mod = _load()
    assert mod.read_stmax(text.replace("\n", "\r\n")) == mod.read_stmax(text)


def test_a_driver_gets_the_tee_lie():
    text = (FIXTURES / "9i_2026-11-23" / "export.csv").read_text().replace("9 IRON,", "DRIVER,")
    group = _load().read_stmax(text)["groups"][0]
    assert group["club"] == "driver"
    assert {s["lie"] for s in group["shots"]} == {"tee"}


@pytest.mark.parametrize(
    "name, club",
    [
        ("DRIVER", "driver"),
        ("3 WOOD", "3w"),
        ("5 HYBRID", "5h"),
        ("4 IRON", "4i"),
        ("9 IRON", "9i"),
        ("PW", "pw"),
        ("GW", "gw"),
        ("SW", "sw"),
        ("LW", "lw"),
        ("sw", "sw"),
        (" 7 iron ", "7i"),
    ],
)
def test_club_names_match_by_pattern(name, club):
    assert _load().match_club(name) == club


@pytest.mark.parametrize("name", ["CHIPPER", "PUTTER", "IRON", "9IRON", "AW", ""])
def test_other_club_names_do_not_match(name):
    assert _load().match_club(name) is None


def test_read_export_raises_on_a_file_it_cannot_read():
    with pytest.raises(ValueError, match="unknown units"):
        _load().read_export(FIXTURES / "unknown_units" / "export.csv")


def test_the_command_line_prints_the_skipped_rows(tmp_path, capsys, monkeypatch):
    text = (FIXTURES / "broken_rows" / "export.csv").read_text()
    export = tmp_path / "export.csv"
    export.write_text(text[: text.index("CHIPPER")])
    out = tmp_path / "shots.csv"
    monkeypatch.setattr("sys.argv", ["stmax_to_shots.py", str(export), "-o", str(out)])
    _load().main()
    printed = capsys.readouterr().out
    assert "2 shots" in printed
    assert "line 9" in printed and "no carry" in printed
    assert "line 11" in printed and "carry not above zero" in printed
    assert len(out.read_text().splitlines()) == 3
