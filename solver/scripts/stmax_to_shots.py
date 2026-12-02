"""Launch monitor export (CSV) -> the canonical shots CSV that `caddie fit` reads.

The export, as found in the 2026-11-23 sessions (docs/parts/27-interim-player.md):

- Three title rows; "PRACTICE: 11/23/2026 4:27 PM" carries the date.
- A row of column names, then a row of units, then a row naming the club ("9 IRON", "SW").
- One row per shot, then a row starting "AVG" that is not a shot.
- Units: OFFLINE, CARRY, ROLL and TOTAL are in YARDS. Converted to metres here.
- Sign of OFFLINE: taken as negative left of the target for a right handed player. Not
  confirmed with the owner. The fit does not depend on it (direction mean is fixed at 0).
- Nothing is dropped: topped and thin shots stay, because the mishit rate is fitted from them.

Usage: uv run python scripts/stmax_to_shots.py data/raw/stmax/*.csv -o data/raw/shots.csv
"""

from __future__ import annotations

import argparse
import csv
import re
from datetime import datetime
from pathlib import Path

YARD_M = 0.9144
SHOTS_COLUMNS = ("club", "carry_m", "total_m", "lateral_m", "lie", "date")

# Club names as the monitor prints them. Only the names seen in a real export are here;
# add one when a session with a new club arrives, do not guess it.
CLUB_NAMES: dict[str, str] = {"9 IRON": "9i", "SW": "sw"}
# Driver is hit off a tee, everything else off the mat (root CLAUDE.md).
LIE: dict[str, str] = {"driver": "tee"}

_DATE = re.compile(r"PRACTICE:\s*(\d{1,2}/\d{1,2}/\d{4})")


def read_export(path: Path) -> list[dict]:
    """Every shot in one export file, in canonical units."""
    rows: list[dict] = []
    date: str | None = None
    columns: dict[str, int] | None = None
    club: str | None = None
    with Path(path).open(newline="") as f:
        for line in csv.reader(f):
            cells = [c.strip() for c in line]
            if not any(cells):
                continue
            head = cells[0]
            found = _DATE.match(head)
            if found:
                date = datetime.strptime(found.group(1), "%m/%d/%Y").date().isoformat()
                continue
            if head == "SHOT":
                columns = {name: i for i, name in enumerate(cells) if name}
                for needed in ("OFFLINE", "CARRY", "TOTAL"):
                    if needed not in columns:
                        raise ValueError(f"{path}: no {needed} column in {cells}")
                continue
            if columns is None:
                continue  # title rows above the column names
            if head == "#":
                units = {cells[columns[c]] for c in ("OFFLINE", "CARRY", "TOTAL")}
                if units != {"YD"}:
                    raise ValueError(f"{path}: expected yards, got units {sorted(units)}")
                continue
            if head == "AVG":
                continue
            if not any(cells[1:]):  # a row with only its first cell is a club name
                if head not in CLUB_NAMES:
                    raise ValueError(f"{path}: unknown club name {head!r}; add it to CLUB_NAMES")
                club = CLUB_NAMES[head]
                continue
            if club is None or date is None:
                raise ValueError(f"{path}: shot row before the club name or the date: {cells}")
            rows.append(
                {
                    "club": club,
                    "carry_m": float(cells[columns["CARRY"]]) * YARD_M,
                    "total_m": float(cells[columns["TOTAL"]]) * YARD_M,
                    "lateral_m": float(cells[columns["OFFLINE"]]) * YARD_M,
                    "lie": LIE.get(club, "mat"),
                    "date": date,
                }
            )
    return rows


def write_shots(exports: list[Path], out: Path) -> int:
    """Convert every export and write one canonical CSV. Returns the number of shots."""
    rows = [row for path in sorted(exports) for row in read_export(path)]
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
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("exports", nargs="+", type=Path)
    parser.add_argument("-o", "--out", type=Path, required=True)
    args = parser.parse_args()
    print(f"{write_shots(args.exports, args.out)} shots -> {args.out}")


if __name__ == "__main__":
    main()
