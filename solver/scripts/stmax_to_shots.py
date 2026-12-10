"""Launch monitor export (CSV) -> the canonical shots CSV that `caddie fit` reads.

The export, as found in the 2026-11-23 sessions (docs/parts/27-interim-player.md):

- Title rows; one, "PRACTICE: 11/23/2026 4:27 PM", carries the date.
- A row of column names starting SHOT, then a row of units starting #, then a row naming the
  club ("9 IRON", "SW").
- One row per shot, then a row starting "AVG" that is not a shot.
- Units: OFFLINE, CARRY and TOTAL in YD or M, read from the units row; yards are converted to
  meters here. Any other unit and the file is not read.
- Sign of OFFLINE: taken as negative left of the target for a right handed player. Not
  confirmed with the owner. The fit does not depend on it (direction mean is fixed at 0).
- Topped and thin shots stay, because the mishit rate is fitted from them. A row is dropped,
  with its reason, only when it has no usable carry, total or offline.

The rules are shared with app/src/lib/stmax.ts and checked by both against docs/fixtures/stmax/
(part 36). The one difference: an unmatched club name raises here, since the command line has
no review screen to match it on.

Usage: uv run python scripts/stmax_to_shots.py data/raw/stmax/*.csv -o data/raw/shots.csv
"""

from __future__ import annotations

import argparse
import csv
import math
import re
from pathlib import Path

YARD_M = 0.9144
SHOTS_COLUMNS = ("club", "carry_m", "total_m", "lateral_m", "lie", "date")
UNIT_M: dict[str, float] = {"YD": YARD_M, "M": 1.0}
NEEDED = ("OFFLINE", "CARRY", "TOTAL")

# Club names as the monitor prints them, by pattern, to the club ids of player.json.
CLUB_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"^DRIVER$"), "driver"),
    (re.compile(r"^(\d+) WOOD$"), r"\1w"),
    (re.compile(r"^(\d+) HYBRID$"), r"\1h"),
    (re.compile(r"^(\d+) IRON$"), r"\1i"),
    (re.compile(r"^(PW|GW|SW|LW)$"), r"\1"),
]

_DATE = re.compile(r"^PRACTICE:\s*(\d{1,2})/(\d{1,2})/(\d{4})")


def match_club(name: str) -> str | None:
    """The club id for a club name as the monitor prints it, or None when no pattern matches."""
    upper = name.strip().upper()
    for pattern, club in CLUB_PATTERNS:
        found = pattern.match(upper)
        if found:
            return found.expand(club).lower()
    return None


def _number(cells: list[str], i: int) -> float | None:
    """A cell as a finite number, or None when it is missing, blank or not a number."""
    if i >= len(cells) or cells[i] == "":
        return None
    try:
        x = float(cells[i])
    except ValueError:
        return None
    return x if math.isfinite(x) else None


def _unreadable(reason: str) -> dict:
    return {"outcome": "unreadable", "reason": reason}


def read_stmax(text: str) -> dict:
    """Read one export's text.

    Returns {"outcome": "read", "units", "groups", "skipped"} or {"outcome": "unreadable",
    "reason"}, the shape of docs/fixtures/stmax/*/expected.json. Raises ValueError on a club
    name that matches no pattern.
    """
    columns: dict[str, int] | None = None
    units: str | None = None
    date: str | None = None
    group: dict | None = None
    groups: list[dict] = []
    skipped: list[dict] = []

    for number, line in enumerate(csv.reader(text.splitlines()), start=1):
        cells = [c.strip() for c in line]
        if not any(cells):
            continue
        head = cells[0]
        found = _DATE.match(head)
        if found:
            month, day, year = found.groups()
            date = f"{year}-{int(month):02d}-{int(day):02d}"
            continue
        if head == "SHOT":
            if any(c not in cells for c in NEEDED):
                return _unreadable("missing column")
            columns = {c: cells.index(c) for c in NEEDED}
            continue
        if columns is None:
            continue  # title rows above the column names
        if head == "#":
            seen = {cells[columns[c]] if columns[c] < len(cells) else "" for c in NEEDED}
            unit = seen.pop() if len(seen) == 1 else None
            if unit not in UNIT_M:
                return _unreadable("unknown units")
            units = unit
            continue
        if head == "AVG":
            continue
        if not any(cells[1:]):
            # A row with only its first cell names the club of the shots below it.
            group = next((g for g in groups if g["name"] == head), None)
            if group is None:
                club = match_club(head)
                if club is None:
                    raise ValueError(f"unknown club name {head!r} on line {number}")
                group = {"name": head, "club": club, "shots": []}
                groups.append(group)
            continue
        if units is None:
            return _unreadable("unknown units")
        if date is None:
            return _unreadable("no date")
        if group is None:
            return _unreadable("no club name")

        row = {"line": number, "name": group["name"], "shot": head}
        carry = _number(cells, columns["CARRY"])
        total = _number(cells, columns["TOTAL"])
        offline = _number(cells, columns["OFFLINE"])
        if carry is None:
            skipped.append({**row, "reason": "no carry"})
        elif carry <= 0:
            skipped.append({**row, "reason": "carry not above zero"})
        elif total is None:
            skipped.append({**row, "reason": "no total"})
        elif offline is None:
            skipped.append({**row, "reason": "no offline"})
        else:
            scale = UNIT_M[units]
            club = group["club"]
            group["shots"].append(
                {
                    "club": club,
                    "carry_m": carry * scale,
                    "total_m": total * scale,
                    "lateral_m": offline * scale,
                    # Driver is hit off a tee, everything else off the mat (root CLAUDE.md).
                    "lie": "tee" if club == "driver" else "mat",
                    "date": date,
                }
            )

    if columns is None:
        return _unreadable("no shot row")
    if units is None:
        return _unreadable("unknown units")
    return {"outcome": "read", "units": units, "groups": groups, "skipped": skipped}


def _read(path: Path) -> tuple[list[dict], list[dict]]:
    """The shots and skipped rows of one export file; raises ValueError if it cannot be read."""
    try:
        result = read_stmax(Path(path).read_text())
    except ValueError as e:
        raise ValueError(f"{path}: {e}") from e
    if result["outcome"] == "unreadable":
        raise ValueError(f"{path}: cannot read this file ({result['reason']})")
    shots = [s for g in result["groups"] for s in g["shots"]]
    return shots, result["skipped"]


def read_export(path: Path) -> list[dict]:
    """Every shot in one export file, in canonical units."""
    return _read(path)[0]


def _convert(exports: list[Path]) -> tuple[list[dict], list[tuple[Path, dict]]]:
    rows: list[dict] = []
    skipped: list[tuple[Path, dict]] = []
    for path in sorted(exports):
        shots, dropped = _read(path)
        rows.extend(shots)
        skipped.extend((path, s) for s in dropped)
    return rows, skipped


def _write(rows: list[dict], out: Path) -> None:
    with Path(out).open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(SHOTS_COLUMNS)
        for r in rows:
            writer.writerow(
                [
                    r["club"],
                    f"{r['carry_m']:.2f}",
                    f"{r['total_m']:.2f}",
                    f"{r['lateral_m']:.2f}",
                    r["lie"],
                    r["date"],
                ]
            )


def write_shots(exports: list[Path], out: Path) -> int:
    """Convert every export and write one canonical CSV. Returns the number of shots."""
    rows, _ = _convert(exports)
    _write(rows, out)
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("exports", nargs="+", type=Path)
    parser.add_argument("-o", "--out", type=Path, required=True)
    args = parser.parse_args()
    rows, skipped = _convert(args.exports)
    _write(rows, args.out)
    print(f"{len(rows)} shots -> {args.out}")
    for path, s in skipped:
        print(f"skipped {path} line {s['line']}: {s['name']} shot {s['shot']}, {s['reason']}")


if __name__ == "__main__":
    main()
