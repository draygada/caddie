"""Part 08: command line entry points (``python -m caddie <cmd>``).

Commands: fit, hole, solve, recommend, evaluate, export, all, benchmark (part 16).

Paths default to the solver directory layout (``data/raw``, ``data/holes``, ``out``)
regardless of the current working directory. ``HOLE`` is 1, 2, 3, 10, 11, 12 or ``toy``; the toy
hole is the 10 x 10 test fixture and uses its own one-club player.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from collections.abc import Sequence
from pathlib import Path

import numpy as np

from caddie.dispersion import Player, build_player, fold_course_shots, load_course_log
from caddie.evaluate import (
    bootstrap_fit,
    evaluate_hole,
    plot_disagreement_map,
    plot_heatmap_with_policy,
    plot_histograms,
    robustness,
    write_report_tables,
)
from caddie.export import (
    BUNDLE_FILES,
    bundle_dir,
    copy_to_app,
    read_bundle,
    read_player,
    write_bundle,
    write_player,
)
from caddie.geometry import Hole, build_hole, compute_drop_index, write_lie_png
from caddie.mdp import PENALTY_MODES, Lie, PenaltyMode
from caddie.online import recommend
from caddie.putting import build_putting_table
from caddie.value_iteration import Solution, solve, write_value_png

log = logging.getLogger(__name__)

SOLVER_DIR = Path(__file__).resolve().parents[1]
DEFAULT_OUT = SOLVER_DIR / "out"
DEFAULT_APP_DATA = SOLVER_DIR.parent / "app" / "public" / "data"
DEFAULT_OSM = SOLVER_DIR / "data" / "raw" / "osm_stanford.geojson"
DEFAULT_SHOTS = SOLVER_DIR / "data" / "raw" / "shots.csv"
DEFAULT_PUTTING = SOLVER_DIR / "data" / "raw" / "putting.csv"
DEFAULT_HOLES_DIR = SOLVER_DIR / "data" / "holes"
DEFAULT_HANDICAP = 15  # root CLAUDE.md
REAL_HOLES = tuple(str(n) for n in range(1, 19))  # part 33: the whole course
TOY = "toy"


# --- loading --------------------------------------------------------------------------------


def _toy():
    """The test fixture hole and player, imported lazily so the package has no test import."""
    if str(SOLVER_DIR) not in sys.path:
        sys.path.insert(0, str(SOLVER_DIR))
    from tests.fixtures.toy_hole import toy_hole, toy_player

    return toy_hole(), toy_player()


def load_hole(label: str, args: argparse.Namespace) -> Hole:
    if label == TOY:
        hole, _ = _toy()
        return hole
    number = int(label)
    traced = (
        args.traced if args.traced else SOLVER_DIR / "data" / "raw" / f"traced_{number}.geojson"
    )
    return build_hole(
        number,
        Path(args.osm),
        Path(traced),
        holes_dir=Path(args.holes_dir),
        out_dir=Path(args.out),
    )


def load_player(label: str, player_path: Path) -> Player | None:
    """The player for ``label``; None (after an error log) when the file is missing."""
    if label == TOY:
        _, player = _toy()
        return player
    player_path = Path(player_path)
    if not player_path.exists():
        log.error("player file %s not found: run `fit` first or pass --player", player_path)
        return None
    return read_player(player_path)


# --- commands -------------------------------------------------------------------------------


def cmd_fit(args: argparse.Namespace) -> int:
    putting = build_putting_table(Path(args.putting))
    player = build_player(Path(args.shots), putting, args.handicap)
    # Part 15: fold exported course logs in after the simulator shots.
    for path in getattr(args, "course_log", None) or []:
        label = str(json.loads(Path(path).read_text())["hole"])
        observations = load_course_log(Path(path), load_hole(label, args), player)
        learned = sum(len(rows) for rows in observations.values())
        log.info(
            "%s: hole %s, %d shots learned from, clubs %s",
            path,
            label,
            learned,
            sorted(observations),
        )
        player = fold_course_shots(player, observations)
    write_player(player, Path(args.out))
    return 0


def cmd_hole(args: argparse.Namespace) -> int:
    hole = load_hole(args.hole, args)
    if args.hole == TOY:  # build_hole writes its own png; the toy needs one here
        write_lie_png(hole, Path(args.out) / f"{TOY}_lie.png")
    log.info("hole %s: %d x %d cells, par %d", args.hole, hole.rows, hole.cols, hole.par)
    return 0


def _solve_and_write(hole: Hole, player: Player, label: str, mode: PenaltyMode, args) -> None:
    t0 = time.perf_counter()
    solution = solve(
        hole,
        player,
        mode,
        K=args.K,
        tol=args.tol,
        max_sweeps=args.max_sweeps,
        seed=args.seed,
        log_every=args.log_every,
    )
    out = Path(args.out)
    write_bundle(solution, hole, player, out, label=label)
    write_value_png(solution, hole, out / f"{label}_{mode}_value.png")
    log.info(
        "hole %s %s: %d sweeps, residual %.4f, %.0f s",
        label,
        mode,
        solution.sweeps,
        solution.residual_history[-1] if solution.residual_history else float("nan"),
        time.perf_counter() - t0,
    )


def cmd_solve(args: argparse.Namespace) -> int:
    player = load_player(args.hole, args.player)
    if player is None:
        return 1
    hole = load_hole(args.hole, args)
    _solve_and_write(hole, player, args.hole, args.mode, args)
    return 0


def cmd_export(args: argparse.Namespace) -> int:
    d = bundle_dir(args.out, args.hole, args.mode)
    if not all((d / f).exists() for f in BUNDLE_FILES):
        log.info("no bundle at %s, solving first", d)
        code = cmd_solve(args)
        if code:
            return code
    meta, lie, value, *_ = read_bundle(d)
    log.info("bundle %s: hole %s %s, %d x %d", d, meta["hole"], meta["penalty_mode"], *lie.shape)
    if args.to_app:
        copy_to_app(Path(args.out), Path(args.app_dir))
    return 0


LIE_BY_NAME = {"tee": Lie.TEE, "fairway": Lie.FAIRWAY, "rough": Lie.ROUGH, "bunker": Lie.BUNKER}


def hole_from_bundle(meta: dict, lie: np.ndarray) -> Hole:
    """A ``Hole`` rebuilt from a written bundle, without re-rasterizing the polygons."""
    number = 0 if meta["hole"] == TOY else int(meta["hole"])
    tee_xy = (float(meta["tee_xy"][0]), float(meta["tee_xy"][1]))
    return Hole(
        number=number,
        par=int(meta["par"]),
        cell_m=float(meta["cell_m"]),
        rows=int(meta["rows"]),
        cols=int(meta["cols"]),
        origin_lat=float(meta["origin"]["lat"]),
        origin_lon=float(meta["origin"]["lon"]),
        rotation_deg=float(meta["rotation_deg"]),
        tee_xy=tee_xy,
        tees={k: (float(v[0]), float(v[1])) for k, v in meta["tees"].items()},
        pin_xy=(float(meta["pin_xy"][0]), float(meta["pin_xy"][1])),
        lie=np.ascontiguousarray(lie, dtype=np.uint8),
        drop_index=compute_drop_index(
            np.ascontiguousarray(lie, dtype=np.uint8), tee_xy, float(meta["cell_m"])
        ),
        polygons_xy={
            k: [[tuple(pt) for pt in ring] for ring in v] for k, v in meta["polygons"].items()
        },
    )


def load_solution(args: argparse.Namespace) -> tuple[Solution, Hole] | None:
    """The solved bundle under ``--out`` for ``args.hole`` and ``args.mode``, or None."""
    d = bundle_dir(args.out, args.hole, args.mode)
    if not all((d / f).exists() for f in BUNDLE_FILES):
        log.error("no bundle at %s: run `solve %s --mode %s` first", d, args.hole, args.mode)
        return None
    meta, lie, value, club, direction = read_bundle(d)
    hole = hole_from_bundle(meta, lie)
    solution = Solution(
        hole=hole.number,
        mode=args.mode,
        U=value.reshape(-1).astype(np.float32),
        club=club.reshape(-1),
        dir=direction.reshape(-1),
        sweeps=0,
    )
    return solution, hole


def cmd_recommend(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    player = load_player(args.hole, args.player)
    if player is None:
        return 1
    loaded = load_solution(args)
    if loaded is None:
        return 1
    solution, hole = loaded
    lie = LIE_BY_NAME[args.lie] if args.lie else None
    try:
        rec = recommend(
            solution, hole, player, args.x, args.y, lie, args.mode, m=args.m, seed=args.seed
        )
    except ValueError as e:
        log.error("%s", e)
        return 1
    side = (
        "at the pin"
        if rec.dir_deg == 0
        else f"{abs(rec.dir_deg):.0f} deg {'left' if rec.dir_deg < 0 else 'right'} of the pin"
    )
    print(f"hole {args.hole} {args.mode} from ({args.x:.1f}, {args.y:.1f}) m")
    print(f"club: {rec.club}")
    print(f"aim: {side} ({rec.dir_deg:+.0f} deg)")
    print(f"expected strokes: {rec.expected_strokes:.2f}")
    print(f"aim at pin with longest reaching club: {rec.baseline_pin_strokes:.2f}")
    log.info("recommend took %.2f s", time.perf_counter() - t0)
    return 0


def cmd_evaluate(args: argparse.Namespace) -> int:
    player = load_player(args.hole, args.player)
    if player is None:
        return 1
    loaded = load_solution(args)
    if loaded is None:
        return 1
    solution, hole = loaded
    t0 = time.perf_counter()
    results = evaluate_hole(hole, player, solution, args.mode, n=args.n, seed=args.seed)
    if args.boot > 0 and args.hole != TOY and has_shot_rows(Path(args.shots)):
        players = bootstrap_fit(Path(args.shots), n_boot=args.boot, seed=args.seed)
        results["robustness"] = robustness(hole, players, args.mode, reference=solution, K=args.K)
    elif args.boot > 0:
        log.warning("no shot rows in %s: skipping the bootstrap robustness check", args.shots)
    out = Path(args.out)
    write_report_tables(results, out / "tables")
    figures = out / "figures"
    paths = [
        plot_histograms(results, figures),
        plot_heatmap_with_policy(solution, hole, figures),
        plot_disagreement_map(solution, hole, player, figures),
    ]
    label = f"{args.hole}_{args.mode}"
    for m_name, m in results["policies"].items():
        print(
            f"{m_name:8s} mean {m['mean_strokes']:.2f} sd {m['std_strokes']:.2f} "
            f"blowup {m['p_blowup']:.3f} disagreement {m['disagreement']:.3f}"
        )
    print(f"tables: {out / 'tables' / (label + '.md')}")
    for path in paths:
        print(f"figure: {path}")
    log.info("evaluate took %.1f s", time.perf_counter() - t0)
    return 0


def has_shot_rows(path: Path) -> bool:
    """True when ``shots.csv`` exists and holds at least one row below the header."""
    return path.exists() and len(path.read_text().splitlines()) > 1


def cmd_all(args: argparse.Namespace) -> int:
    holes = [h.strip() for h in args.holes.split(",") if h.strip()]
    modes = [m.strip() for m in args.modes.split(",") if m.strip()]
    bad = [m for m in modes if m not in PENALTY_MODES]
    if bad:
        log.error("unknown modes %s; choose from %s", bad, list(PENALTY_MODES))
        return 1
    out = Path(args.out)
    real = [h for h in holes if h != TOY]
    if real:
        if has_shot_rows(Path(args.shots)):
            log.info("fitting player from %s", args.shots)
            cmd_fit(args)
        elif args.player is not None:
            log.info("no shot rows in %s: using %s", args.shots, args.player)
            player = load_player(real[0], args.player)
            if player is None:
                return 1
            write_player(player, out)
        elif not (out / "player.json").exists():
            log.error("no shot rows in %s and no %s: cannot solve real holes", args.shots, out)
            return 1
        player = read_player(out / "player.json")
    elif holes:  # toy only: the app's player.json is the toy player
        _, toy_player = _toy()
        write_player(toy_player, out)
    for label in holes:
        hole = load_hole(label, args)
        hole_player = player if label != TOY else _toy()[1]
        for mode in modes:
            _solve_and_write(hole, hole_player, label, mode, args)
    if args.to_app:
        copy_to_app(out, Path(args.app_dir))
    return 0


def cmd_benchmark(args: argparse.Namespace) -> int:
    """Part 16: every runnable case with the chosen approaches on the chosen simulators."""
    from dataclasses import replace

    from caddie.approaches import APPROACHES
    from caddie.benchmark import (
        CASES_PATH,
        load_cases,
        plot_strokes_vs_compute,
        run_case,
        run_sweeps,
        write_case_table,
        write_summary,
    )

    t0 = time.perf_counter()
    ids = [c.strip() for c in args.cases.split(",") if c.strip()] if args.cases else None
    approaches = [a.strip() for a in args.approaches.split(",") if a.strip()]
    bad = [a for a in approaches if a not in APPROACHES]
    if bad:
        log.error("unknown approaches %s; choose from %s", bad, list(APPROACHES))
        return 1
    out = Path(args.out)
    cases = load_cases(Path(args.cases_file) if args.cases_file else CASES_PATH, out, ids=ids)
    if not cases:
        log.error("no runnable case")
        return 1
    simulators = ("cell", "point") if args.simulator == "both" else (args.simulator,)
    results = []
    bench_dir = out / "benchmark"
    for case in cases:
        for sim in simulators:
            c = case if sim == "cell" else replace(case, n=args.point_n)
            if args.n is not None and sim == "cell":
                c = replace(c, n=args.n)
            result = run_case(c, approaches, seed=args.seed, simulator=sim)
            results.append(result)
            write_case_table(result, bench_dir)
            ranked = sorted(result["approaches"], key=lambda k: result["approaches"][k]["regret"])
            print(
                f"{result['case']:22s} {sim:5s} best {ranked[0] if ranked else 'none':8s} "
                f"pass {len(result['passed'])} fail {len(result['failed'])} "
                f"not checked {len(result['skipped'])}"
            )
    sweeps = None
    if not args.no_sweeps:
        sweep_case = next((c for c in cases if c.id == args.sweep_case), cases[0])
        log.info("sweeps on %s", sweep_case.id)
        sweeps = run_sweeps(sweep_case, seed=args.seed, point_n=args.point_n)
    summary = write_summary(results, bench_dir)
    figure = plot_strokes_vs_compute(results, bench_dir, sweeps)
    print(f"summary: {summary}")
    print(f"figure: {figure}")
    log.info("benchmark took %.1f s", time.perf_counter() - t0)
    return 0


# --- parser ---------------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output directory")
    common.add_argument("-v", "--verbose", action="store_true", help="debug logging")

    hole_io = argparse.ArgumentParser(add_help=False)
    hole_io.add_argument("--osm", type=Path, default=DEFAULT_OSM)
    hole_io.add_argument("--traced", type=Path, default=None, help="traced_<hole>.geojson")
    hole_io.add_argument("--holes-dir", type=Path, default=DEFAULT_HOLES_DIR)

    solve_opts = argparse.ArgumentParser(add_help=False)
    solve_opts.add_argument("--K", type=int, default=200)
    solve_opts.add_argument("--tol", type=float, default=0.01)
    solve_opts.add_argument("--max-sweeps", type=int, default=100)
    solve_opts.add_argument("--seed", type=int, default=0)
    solve_opts.add_argument("--log-every", type=int, default=5)

    fit_opts = argparse.ArgumentParser(add_help=False)
    fit_opts.add_argument("--shots", type=Path, default=DEFAULT_SHOTS)
    fit_opts.add_argument("--putting", type=Path, default=DEFAULT_PUTTING)
    fit_opts.add_argument("--handicap", type=int, default=DEFAULT_HANDICAP)

    app_opts = argparse.ArgumentParser(add_help=False)
    app_opts.add_argument("--to-app", action="store_true", help="copy to app/public/data")
    app_opts.add_argument("--app-dir", type=Path, default=DEFAULT_APP_DATA)

    p = argparse.ArgumentParser(prog="python -m caddie", description=__doc__)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser(
        "fit", parents=[common, fit_opts, hole_io], help="fit player.json from shots"
    )
    s.add_argument(
        "--course-log",
        type=Path,
        action="append",
        help="a shot log exported from the app; repeat for more (part 15)",
    )
    s.set_defaults(func=cmd_fit)

    s = sub.add_parser("hole", parents=[common, hole_io], help="build a hole and its lie png")
    s.add_argument("hole", choices=(*REAL_HOLES, TOY))
    s.set_defaults(func=cmd_hole)

    s = sub.add_parser("solve", parents=[common, hole_io, solve_opts], help="value iteration")
    s.add_argument("hole", choices=(*REAL_HOLES, TOY))
    s.add_argument("--mode", choices=PENALTY_MODES, required=True)
    s.add_argument("--player", type=Path, default=DEFAULT_OUT / "player.json")
    s.set_defaults(func=cmd_solve)

    s = sub.add_parser("recommend", parents=[common], help="one-shot lookahead at a point")
    s.add_argument("hole", choices=(*REAL_HOLES, TOY))
    s.add_argument("--x", type=float, required=True, help="grid metres")
    s.add_argument("--y", type=float, required=True)
    s.add_argument("--lie", choices=tuple(LIE_BY_NAME), default=None, help="override the lie")
    s.add_argument("--mode", choices=PENALTY_MODES, required=True)
    s.add_argument("--player", type=Path, default=DEFAULT_OUT / "player.json")
    s.add_argument("--m", type=int, default=100, help="draws per action")
    s.add_argument("--seed", type=int, default=0)
    s.set_defaults(func=cmd_recommend)

    s = sub.add_parser(
        "evaluate", parents=[common, fit_opts], help="policy metrics, robustness, figures"
    )
    s.add_argument("hole", choices=(*REAL_HOLES, TOY))
    s.add_argument("--mode", choices=PENALTY_MODES, required=True)
    s.add_argument("--n", type=int, default=2000, help="simulated plays per policy")
    s.add_argument("--boot", type=int, default=50, help="bootstrap refits; 0 to skip")
    s.add_argument("--player", type=Path, default=DEFAULT_OUT / "player.json")
    s.add_argument("--K", type=int, default=200, help="draws per bootstrap solve")
    s.add_argument("--seed", type=int, default=0)
    s.set_defaults(func=cmd_evaluate)

    s = sub.add_parser(
        "export", parents=[common, hole_io, solve_opts, app_opts], help="bundle for the app"
    )
    s.add_argument("hole", choices=(*REAL_HOLES, TOY))
    s.add_argument("--mode", choices=PENALTY_MODES, required=True)
    s.add_argument("--player", type=Path, default=DEFAULT_OUT / "player.json")
    s.set_defaults(func=cmd_export)

    s = sub.add_parser(
        "all",
        parents=[common, hole_io, solve_opts, fit_opts, app_opts],
        help="fit (if shots exist) + hole + solve + export for every hole and mode",
    )
    s.add_argument("--modes", default="drop,replay")
    s.add_argument("--holes", default=",".join(REAL_HOLES))
    s.add_argument(
        "--player", type=Path, default=None, help="player.json to use when shots.csv has no rows"
    )
    s.set_defaults(func=cmd_all)

    s = sub.add_parser(
        "benchmark", parents=[common], help="compare the approaches on the fixture cases (part 16)"
    )
    s.add_argument("--cases", default=None, help="comma-separated case ids; default every case")
    s.add_argument("--cases-file", type=Path, default=None, help="another cases JSON")
    s.add_argument(
        "--approaches",
        default=",".join(("grid", "rollout", "pin", "centre", "greedy", "risk", "sparse2", "mcts")),
    )
    s.add_argument("--n", type=int, default=None, help="plays per approach on the cell simulator")
    s.add_argument(
        "--point-n", type=int, default=100, help="plays per approach on the point simulator"
    )
    s.add_argument("--simulator", choices=("cell", "point", "both"), default="both")
    s.add_argument("--seed", type=int, default=0)
    s.add_argument("--sweep-case", default="toy-drop", help="case for the lambda and MCTS sweeps")
    s.add_argument("--no-sweeps", action="store_true")
    s.set_defaults(func=cmd_benchmark)
    return p


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(levelname)s %(name)s: %(message)s",
    )
    return int(args.func(args))
