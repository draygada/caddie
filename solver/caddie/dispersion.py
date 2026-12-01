"""Part 02: per-club shot distributions from simulator data, and player.json.

Model per club, independent components:
  direction  theta ~ N(mu_theta, sigma_theta^2) degrees, positive = golfer's right
             (mu_theta, the club's average offset, is part 28)
  carry      c = mu_c (1 + sigma_d X),  X ~ (1 - p) N(0, 1) + p N(-2, 1)
  roll       r = total - carry ~ N(mu_r, sigma_r^2)

Carry, direction and roll are fit by conjugate Bayesian updating from a skill-band
prior (textbook Ch 4.2); the mishit rate p by maximum likelihood (Ch 4.1) with the
other carry parameters held at their posterior means.
"""

from __future__ import annotations

import csv
import json
import logging
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import numpy as np
from scipy.optimize import minimize_scalar
from scipy.stats import norm

if TYPE_CHECKING:
    from caddie.geometry import Hole

log = logging.getLogger(__name__)

SHOTS_COLUMNS: tuple[str, ...] = ("club", "carry_m", "total_m", "lateral_m", "lie", "date")
SHOT_DTYPE = np.dtype(
    [("carry_m", "f8"), ("total_m", "f8"), ("lateral_m", "f8"), ("lie", "U8"), ("date", "U10")]
)


# --- slice 1: loader -----------------------------------------------------------------


def load_shots(path: Path) -> dict[str, np.ndarray]:
    """Canonical shots CSV -> club -> structured array (carry_m, total_m, lateral_m, lie, date)."""
    rows: dict[str, list[tuple]] = {}
    with Path(path).open(newline="") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None or tuple(h.strip() for h in header) != SHOTS_COLUMNS:
            raise ValueError(f"{path}: header must be {','.join(SHOTS_COLUMNS)}, got {header}")
        for line in reader:
            if not line or not any(line):
                continue
            club, carry, total, lateral, lie, date = (v.strip() for v in line)
            rows.setdefault(club, []).append(
                (float(carry), float(total), float(lateral), lie, date)
            )
    return {club: np.array(r, dtype=SHOT_DTYPE) for club, r in rows.items()}


# --- slice 2: conjugate updates (Ch 4.2) ----------------------------------------------


@dataclass
class NIG:
    """Normal-Inverse-Gamma state for a normal with unknown mean and variance."""

    m: float
    kappa: float
    alpha: float
    beta: float


@dataclass
class IG:
    """Inverse-Gamma state for the variance of a zero-mean normal."""

    alpha: float
    beta: float


@dataclass
class ClubStats:
    n: int
    carry: NIG
    theta: IG
    roll: NIG


def update_nig(s: NIG, x: float) -> NIG:
    kappa = s.kappa + 1.0
    m = (s.kappa * s.m + x) / kappa
    alpha = s.alpha + 0.5
    beta = s.beta + s.kappa * (x - s.m) ** 2 / (2.0 * kappa)
    return NIG(m=m, kappa=kappa, alpha=alpha, beta=beta)


def update_ig(s: IG, theta: float) -> IG:
    return IG(alpha=s.alpha + 0.5, beta=s.beta + theta**2 / 2.0)


def shot_angle_deg(carry: float | np.ndarray, lateral: float | np.ndarray) -> float | np.ndarray:
    """Direction of a shot in degrees, positive to the golfer's right."""
    return np.degrees(np.arctan2(lateral, carry))


def update_club_stats(
    stats: ClubStats, carry: float, total: float, lateral: float, mu_theta_deg: float = 0.0
) -> ClubStats:
    """Fold one shot in. This exact function is what the on-course stretch goal calls.

    The direction variance is about the club's offset ``mu_theta_deg`` (part 28), 0 before it.
    """
    theta = float(shot_angle_deg(carry, lateral)) - mu_theta_deg
    return ClubStats(
        n=stats.n + 1,
        carry=update_nig(stats.carry, carry),
        theta=update_ig(stats.theta, theta),
        roll=update_nig(stats.roll, total - carry),
    )


def _nig_var(s: NIG) -> float:
    return s.beta / (s.alpha - 1.0)


def params_from_stats(stats: ClubStats) -> tuple[float, float, float, float, float]:
    """(mu_c, sigma_theta_deg, sigma_d, mu_r, sigma_r) as posterior means."""
    mu_c = stats.carry.m
    sigma_d = float(np.sqrt(_nig_var(stats.carry))) / mu_c
    sigma_theta = float(np.sqrt(stats.theta.beta / (stats.theta.alpha - 1.0)))
    mu_r = stats.roll.m
    sigma_r = float(np.sqrt(_nig_var(stats.roll)))
    return mu_c, sigma_theta, sigma_d, mu_r, sigma_r


# Prior strength: kappa = 5 pseudo-shots, alpha = 2.5 (part file).
PRIOR_KAPPA = 5.0
PRIOR_ALPHA = 2.5
PRIOR_SIGMA_D = 0.08
PRIOR_SIGMA_THETA_DEG = 7.0  # Broadie-Ko band for a 15 handicap
PRIOR_ROLL_FRACTION = 0.08
PRIOR_ROLL_SIGMA_M = 6.0

# Nominal carry of each SAMPLED club as a fraction of driver carry, used only to centre
# the prior (worth 5 pseudo-shots). NOT in the part file, which gives ratios only for
# unsampled clubs (NOMINAL_CARRY below); these are placeholders to be confirmed.
PRIOR_CARRY_FRACTION_OF_DRIVER: dict[str, float] = {
    "driver": 1.00,
    "5h": 0.80,
    "7i": 0.65,
    "9i": 0.55,
    "sw": 0.40,
}

NOMINAL_CARRY: dict[str, float | None] = {
    "driver": None,
    "3w": 0.92,
    "5h": None,
    "6i": 1.08,
    "7i": None,
    "8i": 0.92,
    "9i": None,
    "pw": 0.90,
    "sw": None,
    "sw70": 0.78,
    "sw50": 0.56,
    "sw30": 0.33,
}
# Reference sampled club for each NOMINAL_CARRY ratio.
NOMINAL_REF: dict[str, str] = {
    "3w": "driver",
    "6i": "7i",
    "8i": "7i",
    "pw": "9i",
    "sw70": "sw",
    "sw50": "sw",
    "sw30": "sw",
}
CLUB_ORDER: list[str] = list(NOMINAL_CARRY)


def nominal_carry(club: str, driver_mu_hint: float) -> float:
    """Nominal carry in meters for any club in the bag, scaled to the driver estimate."""
    if club in PRIOR_CARRY_FRACTION_OF_DRIVER:
        return PRIOR_CARRY_FRACTION_OF_DRIVER[club] * driver_mu_hint
    ratio = NOMINAL_CARRY.get(club)
    if ratio is None:
        raise ValueError(f"no nominal carry for club {club!r}")
    return ratio * nominal_carry(NOMINAL_REF[club], driver_mu_hint)


def prior_for(club: str, handicap: int, driver_mu_hint: float) -> ClubStats:
    """Skill-band prior worth PRIOR_KAPPA pseudo-shots.

    `handicap` is accepted for the interface; the part file gives one band (15 hcp),
    so it does not change the prior yet.
    """
    m = nominal_carry(club, driver_mu_hint)
    a1 = PRIOR_ALPHA - 1.0  # so that beta / (alpha - 1) equals the target variance
    carry = NIG(m=m, kappa=PRIOR_KAPPA, alpha=PRIOR_ALPHA, beta=(PRIOR_SIGMA_D * m) ** 2 * a1)
    theta = IG(alpha=PRIOR_ALPHA, beta=PRIOR_SIGMA_THETA_DEG**2 * a1)
    roll = NIG(
        m=PRIOR_ROLL_FRACTION * m,
        kappa=PRIOR_KAPPA,
        alpha=PRIOR_ALPHA,
        beta=PRIOR_ROLL_SIGMA_M**2 * a1,
    )
    return ClubStats(n=0, carry=carry, theta=theta, roll=roll)


# --- slice 4: mishit rate by MLE (Ch 4.1) and fit_club -------------------------------


@dataclass
class ClubParams:
    mu_c: float
    sigma_theta_deg: float
    sigma_d: float
    p: float
    mu_r: float
    sigma_r: float
    sampled: bool
    stats: ClubStats | None  # None for interpolated clubs
    mu_theta_deg: float = 0.0  # part 28: average direction offset, positive to the right


P_BOUNDS: tuple[float, float] = (0.02, 0.25)
MISHIT_MEAN = -2.0  # fixed; not identifiable from 50 shots


def _mixture_nll(p: float, z: np.ndarray) -> float:
    lik = (1.0 - p) * norm.pdf(z) + p * norm.pdf(z - MISHIT_MEAN)
    return float(-np.sum(np.log(np.maximum(lik, 1e-300))))


def fit_p(
    carry: np.ndarray, mu_c: float, sigma_d: float, p_bounds: tuple[float, float] = P_BOUNDS
) -> float:
    """Mishit rate by bounded scalar MLE with mu_c and sigma_d held fixed.

    z = (c / mu_c - 1) / sigma_d; the constant -log(sigma_d mu_c) per shot does not
    depend on p and is omitted.
    """
    z = (np.asarray(carry, dtype=float) / mu_c - 1.0) / sigma_d
    res = minimize_scalar(_mixture_nll, bounds=p_bounds, args=(z,), method="bounded")
    return float(res.x)


# --- part 28: a direction offset for each club ---------------------------------------

# Shot Scope data for 25 handicap golfers, as published by MyGolfSpy ("Left Versus Right Miss
# Off The Tee"): share of tee shots missing (left, right). Driver: 19 percent left, 47 fairway,
# 28 right. All clubs off the tee, used for the hybrid: 19, 46, 27. Irons get no entry: the
# same source finds no left or right trend by handicap on approach shots.
TEE_MISS_25: dict[str, tuple[float, float]] = {"driver": (0.19, 0.28), "5h": (0.19, 0.27)}


def offset_in_sigmas(left: float, right: float) -> float:
    """Direction offset, in units of the spread, that gives these miss rates.

    For theta ~ N(mu, sigma) and a fairway of half width w centred on the aim,
    P(left) = Phi((-w - mu) / sigma) and P(right) = 1 - Phi((w - mu) / sigma). Adding the
    two quantiles cancels w: mu / sigma = -(z(left) + z(1 - right)) / 2. Positive is right.
    """
    return float(-(norm.ppf(left) + norm.ppf(1.0 - right)) / 2.0)


def fit_club(club: str, shots: np.ndarray, handicap: int, driver_mu_hint: float) -> ClubParams:
    """prior_for -> fold every shot through update_club_stats -> posterior means -> fit_p.

    The club's offset is the mean angle of its shots, and the spread is about that (part 28).
    """
    stats = prior_for(club, handicap, driver_mu_hint)
    mu_theta = float(np.mean(shot_angle_deg(shots["carry_m"], shots["lateral_m"])))
    for row in shots:
        stats = update_club_stats(
            stats,
            float(row["carry_m"]),
            float(row["total_m"]),
            float(row["lateral_m"]),
            mu_theta,
        )
    mu_c, sigma_theta, sigma_d, mu_r, sigma_r = params_from_stats(stats)
    p = fit_p(shots["carry_m"], mu_c, sigma_d)
    return ClubParams(
        mu_c=mu_c,
        sigma_theta_deg=sigma_theta,
        sigma_d=sigma_d,
        p=p,
        mu_r=mu_r,
        sigma_r=sigma_r,
        sampled=True,
        stats=stats,
        mu_theta_deg=mu_theta,
    )


# --- slice 5: rough multipliers ----------------------------------------------------------

# Root contract defaults, used when fewer than MIN_ROUGH_SHOTS rough rows exist.
ROUGH_DEFAULTS: dict[str, float] = {"carry": 0.9, "sigma": 1.3, "roll": 0.5}
# Part 32. From a bunker: mishit p 0.40 for every club (the repository owner's choice; no
# published rate exists), carry plus roll capped at 116 yd = 106.07 m, the median of the
# 15-index rows from 150 to 209 yd in the Arccos fairway bunker table (Lou Stagner,
# "Fairway Bunkers", newsletter #51, 15 March 2024), and roll set by the landing lie only.
# "roll" stays 0: a ball that lands in a bunker does not roll.
BUNKER_MULTIPLIERS: dict[str, float] = {
    "carry": 0.8,
    "sigma": 1.6,
    "roll": 0.0,
    "roll_from": 1.0,
    "p": 0.40,
    "max_total_m": 106.07,
}
MIN_ROUGH_SHOTS = 15


def fit_rough_multipliers(
    mat7i: ClubParams, rough_shots: np.ndarray, handicap: int = 15
) -> dict[str, float]:
    """Lie multipliers for rough from the 7i rough sample against the 7i mat fit.

    carry = mu_c_rough / mu_c_mat; sigma = mean of the sigma_theta and sigma_d ratios;
    roll = mu_r_rough / mu_r_mat clipped to [0, 1]. The rough fit's prior is centred
    on the mat fit scaled by the default multipliers, so a thin sample shrinks toward
    the contract defaults rather than toward the mat values.
    """
    if len(rough_shots) < MIN_ROUGH_SHOTS:
        log.warning(
            "only %d rough shots (< %d): using default rough multipliers",
            len(rough_shots),
            MIN_ROUGH_SHOTS,
        )
        return dict(ROUGH_DEFAULTS)
    stats = prior_for("7i", handicap, mat7i.mu_c / PRIOR_CARRY_FRACTION_OF_DRIVER["7i"])
    stats.carry.m *= ROUGH_DEFAULTS["carry"]
    stats.roll.m *= ROUGH_DEFAULTS["roll"]
    for row in rough_shots:
        stats = update_club_stats(
            stats, float(row["carry_m"]), float(row["total_m"]), float(row["lateral_m"])
        )
    mu_c, sigma_theta, sigma_d, mu_r, _ = params_from_stats(stats)
    carry = mu_c / mat7i.mu_c
    sigma = 0.5 * (sigma_theta / mat7i.sigma_theta_deg + sigma_d / mat7i.sigma_d)
    roll = float(np.clip(mu_r / mat7i.mu_r, 0.0, 1.0)) if mat7i.mu_r > 0 else 0.0
    return {"carry": carry, "sigma": sigma, "roll": roll}


# --- slice 6: interpolate unsampled clubs ----------------------------------------------

PARTIAL_WEDGES: tuple[str, ...] = ("sw70", "sw50", "sw30")
PARTIAL_SPREAD_FACTOR = 1.2


def interpolate_clubs(sampled: dict[str, ClubParams]) -> dict[str, ClubParams]:
    """Fill the 12-club bag from the sampled clubs, in CLUB_ORDER.

    Unsampled full-swing clubs take mu_c from NOMINAL_CARRY times their reference
    club, and every other parameter linear in mu_c between the two nearest sampled
    clubs (clamped at the ends). Partial wedges copy sw with mu_c scaled and the two
    spread parameters multiplied by PARTIAL_SPREAD_FACTOR.
    """
    missing = [c for c in PRIOR_CARRY_FRACTION_OF_DRIVER if c not in sampled]
    if missing:
        raise ValueError(f"sampled clubs missing: {missing}")
    order = sorted(sampled, key=lambda c: sampled[c].mu_c)
    xs = np.array([sampled[c].mu_c for c in order])
    fields = ("sigma_theta_deg", "sigma_d", "p", "mu_r", "sigma_r", "mu_theta_deg")
    table = {f: np.array([getattr(sampled[c], f) for c in order]) for f in fields}

    out: dict[str, ClubParams] = {}
    for club in CLUB_ORDER:
        if club in sampled:
            out[club] = sampled[club]
            continue
        ratio = NOMINAL_CARRY[club]
        assert ratio is not None
        ref = sampled[NOMINAL_REF[club]]
        mu_c = ratio * ref.mu_c
        if club in PARTIAL_WEDGES:
            out[club] = ClubParams(
                mu_c=mu_c,
                sigma_theta_deg=ref.sigma_theta_deg * PARTIAL_SPREAD_FACTOR,
                sigma_d=ref.sigma_d * PARTIAL_SPREAD_FACTOR,
                p=ref.p,
                mu_r=ref.mu_r,
                sigma_r=ref.sigma_r,
                sampled=False,
                stats=None,
                mu_theta_deg=ref.mu_theta_deg,
            )
            continue
        interp = {f: float(np.interp(mu_c, xs, table[f])) for f in fields}
        out[club] = ClubParams(mu_c=mu_c, **interp, sampled=False, stats=None)
    return out


# --- slice 7: Player and player.json -----------------------------------------------------

SAMPLED_CLUBS: tuple[str, ...] = tuple(PRIOR_CARRY_FRACTION_OF_DRIVER)
SIGMA_THETA_SANE: tuple[float, float] = (3.0, 12.0)


class PuttingLike(Protocol):
    """What part 02 needs from part 03's PuttingTable (which it cannot import)."""

    def to_json(self) -> dict: ...


@dataclass
class Player:
    handicap: int
    clubs: dict[str, ClubParams]
    club_order: list[str]
    lie: dict[str, dict[str, float]]  # multipliers per lie: carry, sigma, roll
    putting: PuttingLike


def implied_driver_carry(mean_carry: dict[str, float]) -> float:
    """The driver carry the priors are centred on, from the sampled clubs that were measured.

    With driver shots it is their mean carry. Without them (part 27) it is the mean, over
    the measured clubs, of the club's mean carry divided by its fraction of driver carry.
    """
    if "driver" in mean_carry:
        return mean_carry["driver"]
    implied = [
        mean_carry[c] / PRIOR_CARRY_FRACTION_OF_DRIVER[c] for c in SAMPLED_CLUBS if c in mean_carry
    ]
    if not implied:
        raise ValueError(f"no shots for any sampled club {list(SAMPLED_CLUBS)}")
    return float(np.mean(implied))


def build_player(shots_path: Path, putting: PuttingLike, handicap: int) -> Player:
    """Fit the sampled clubs that have shots; the rest take their prior (part 27)."""
    shots = load_shots(shots_path)
    mat = {c: shots[c][shots[c]["lie"] != "rough"] for c in SAMPLED_CLUBS if c in shots}
    mat = {c: rows for c, rows in mat.items() if len(rows) > 0}
    if not mat:
        raise ValueError(f"{shots_path}: no rows for any sampled club {list(SAMPLED_CLUBS)}")
    driver_mu_hint = implied_driver_carry({c: float(np.mean(r["carry_m"])) for c, r in mat.items()})
    sampled: dict[str, ClubParams] = {}
    for club, rows in mat.items():
        cp = fit_club(club, rows, handicap, driver_mu_hint)
        lo, hi = SIGMA_THETA_SANE
        if not lo <= cp.sigma_theta_deg <= hi:
            log.warning(
                "%s: sigma_theta %.1f deg outside [%g, %g]", club, cp.sigma_theta_deg, lo, hi
            )
        if cp.p <= P_BOUNDS[0] + 1e-3 or cp.p >= P_BOUNDS[1] - 1e-3:  # bounded MLE stops short
            log.warning("%s: p = %.3f pinned at a bound of %s", club, cp.p, P_BOUNDS)
        sampled[club] = cp
    unmeasured = [c for c in SAMPLED_CLUBS if c not in sampled]
    if unmeasured:
        log.warning(
            "interim player: %s not measured, taken from the prior at a driver carry of %.0f m "
            "implied by %s",
            ", ".join(unmeasured),
            driver_mu_hint,
            ", ".join(sampled),
        )
        # Carry and roll come from the prior. Spread and p are the mean of the measured
        # clubs': the golfer's own, borrowed, not the generic band.
        measured = list(sampled.values())
        mean_p = float(np.mean([cp.p for cp in measured]))
        sigma_theta = float(np.mean([cp.sigma_theta_deg for cp in measured]))
        sigma_d = float(np.mean([cp.sigma_d for cp in measured]))
        for club in unmeasured:
            mu_c, _, _, mu_r, sigma_r = params_from_stats(prior_for(club, handicap, driver_mu_hint))
            sampled[club] = ClubParams(
                mu_c=mu_c,
                sigma_theta_deg=sigma_theta,
                sigma_d=sigma_d,
                p=mean_p,
                mu_r=mu_r,
                sigma_r=sigma_r,
                sampled=False,
                stats=None,
                # The published tee miss rates for the tee clubs; nothing for an iron.
                mu_theta_deg=(
                    offset_in_sigmas(*TEE_MISS_25[club]) * sigma_theta
                    if club in TEE_MISS_25
                    else 0.0
                ),
            )
    rough_rows = (
        shots["7i"][shots["7i"]["lie"] == "rough"] if "7i" in shots else shots[next(iter(mat))][:0]
    )
    rough = fit_rough_multipliers(sampled["7i"], rough_rows, handicap)
    lie = {
        "tee": {"carry": 1.0, "sigma": 1.0, "roll": 1.0},
        "fairway": {"carry": 1.0, "sigma": 1.0, "roll": 1.0},
        "rough": rough,
        "bunker": dict(BUNKER_MULTIPLIERS),
    }
    return Player(
        handicap=handicap,
        clubs=interpolate_clubs(sampled),
        club_order=list(CLUB_ORDER),
        lie=lie,
        putting=putting,
    )


def _stats_to_json(stats: ClubStats | None) -> dict | None:
    if stats is None:
        return None
    return {
        "n": stats.n,
        "carry": asdict(stats.carry),
        "theta": asdict(stats.theta),
        "roll": asdict(stats.roll),
    }


def player_to_json(player: Player) -> dict:
    clubs = {}
    for club in player.club_order:
        cp = player.clubs[club]
        clubs[club] = {
            "mu_c": cp.mu_c,
            "sigma_theta_deg": cp.sigma_theta_deg,
            "sigma_d": cp.sigma_d,
            "p": cp.p,
            "mu_r": cp.mu_r,
            "sigma_r": cp.sigma_r,
            "sampled": cp.sampled,
            "stats": _stats_to_json(cp.stats),
        }
        # Part 28. Left out when zero, so files and fixtures from before it are unchanged.
        if cp.mu_theta_deg != 0.0:
            clubs[club]["mu_theta_deg"] = cp.mu_theta_deg
    return {
        "handicap": player.handicap,
        "clubs": clubs,
        "club_order": list(player.club_order),
        "lie": {k: dict(v) for k, v in player.lie.items()},
        "putting": player.putting.to_json(),
    }


def write_player_json(player: Player, path: Path) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(player_to_json(player), indent=2) + "\n")


# --- slice 8: fixture for the TS port ------------------------------------------------------

# Five driver observations (carry_m, total_m, lateral_m) used only by the fixture.
STATS_FIXTURE_OBS: tuple[tuple[float, float, float], ...] = (
    (212.4, 231.0, -8.2),
    (219.9, 236.5, 4.1),
    (198.3, 214.0, 15.6),
    (225.0, 240.3, -2.0),
    (170.0, 188.0, 20.0),
)


def write_stats_updates_fixture(path: Path, driver_mu_hint: float = 215.0) -> None:
    """docs/fixtures/stats_updates.json: driver prior, 5 observations, ClubStats after each.

    The stretch goal's learn.ts must reproduce the `after` states to 1e-9.
    """
    prior = prior_for("driver", 15, driver_mu_hint)
    after = []
    s = prior
    for carry, total, lateral in STATS_FIXTURE_OBS:
        s = update_club_stats(s, carry, total, lateral)
        after.append(_stats_to_json(s))
    doc = {
        "club": "driver",
        "handicap": 15,
        "driver_mu_hint": driver_mu_hint,
        "observation_columns": ["carry_m", "total_m", "lateral_m"],
        "theta_rule": "theta_deg = degrees(atan2(lateral_m, carry_m)); roll = total_m - carry_m",
        "prior": _stats_to_json(prior),
        "observations": [list(o) for o in STATS_FIXTURE_OBS],
        "after": after,
    }
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n")


# --- part 15: course shots -----------------------------------------------------------------
#
# The app logs where each shot started and stopped (app/src/lib/shotLog.ts). The functions
# below are the Python mirror of toObservation, statsFromParams and learnedPlayer there;
# docs/fixtures/course_log.json is the parity fixture.

MAX_LEARN_ACCURACY_M = 10.0
MAX_AIM_CHANGE_DEG = 30.0
_LIE_NAME_BY_CODE = {1: "tee", 2: "fairway", 3: "rough", 4: "bunker"}
_GREEN, _OB = 5, 7


def _roll_multiplier(player: Player, landing_lie: int) -> float:
    """Roll multiplier of the lie the ball stopped on; hazards and trees give no roll."""
    if landing_lie == _GREEN:
        return 1.0
    name = _LIE_NAME_BY_CODE.get(landing_lie)
    return float(player.lie[name]["roll"]) if name else 0.0


def _lie_at(hole: Hole, x: float, y: float) -> int:
    r, c = int(np.floor(y / hole.cell_m)), int(np.floor(x / hole.cell_m))
    if not (0 <= r < hole.rows and 0 <= c < hole.cols):
        return _OB
    code = int(hole.lie[r, c])
    return _OB if code == 0 else code


def course_shot_skip_reason(shot: dict, hole: Hole, player: Player) -> str | None:
    """Why a logged shot is not learned from (same rules and order as the app), or None."""
    if shot.get("end") is None or shot.get("endAcc") is None:
        return "open"
    if shot["outcome"] == "penalty":
        return "penalty"
    if int(shot["lie"]) == _GREEN:
        return "green"
    if shot["club"] not in player.clubs:
        return "club"
    if shot["startAcc"] > MAX_LEARN_ACCURACY_M or shot["endAcc"] > MAX_LEARN_ACCURACY_M:
        return "accuracy"
    rec = shot.get("recAimDeg")
    if rec is not None:
        if abs((shot["aimDeg"] - rec + 180.0) % 360.0 - 180.0) > MAX_AIM_CHANGE_DEG:
            return "aim"
    if _course_observation(shot, hole, player) is None:
        return "short"
    return None


def _course_observation(
    shot: dict, hole: Hole, player: Player
) -> tuple[float, float, float] | None:
    a = np.radians(float(shot["aimDeg"]))
    dx = float(shot["end"]["x"]) - float(shot["start"]["x"])
    dy = float(shot["end"]["y"]) - float(shot["start"]["y"])
    along = dx * np.sin(a) + dy * np.cos(a)
    across = dx * np.cos(a) - dy * np.sin(a)  # positive is right of the aim line
    total = float(np.hypot(dx, dy))
    end_lie = shot.get("endLie")
    if end_lie is None:
        end_lie = _lie_at(hole, float(shot["end"]["x"]), float(shot["end"]["y"]))
    carry = total - player.clubs[shot["club"]].mu_r * _roll_multiplier(player, int(end_lie))
    if along <= 0.0 or carry <= 0.0:
        return None
    return float(carry), total, float(carry * across / along)


def load_course_log(
    path: Path, hole: Hole, player: Player
) -> dict[str, list[tuple[float, float, float]]]:
    """club -> (carry_est, total, lateral') for every learnable shot in an exported log.

    ``player`` supplies the mean roll subtracted from the total and the roll multiplier of
    the lie the ball stopped on (the part file's signature has no player; it is needed).
    """
    doc = json.loads(Path(path).read_text())
    out: dict[str, list[tuple[float, float, float]]] = {}
    for shot in doc["shots"]:
        if course_shot_skip_reason(shot, hole, player) is not None:
            continue
        obs = _course_observation(shot, hole, player)
        if obs is not None:
            out.setdefault(shot["club"], []).append(obs)
    return out


def stats_from_params(cp: ClubParams, kappa: float = PRIOR_KAPPA) -> ClubStats:
    """A prior worth ``kappa`` pseudo-shots centred on a club's point estimates."""
    alpha = kappa / 2.0
    scale = alpha - 1.0
    return ClubStats(
        n=0,
        carry=NIG(m=cp.mu_c, kappa=kappa, alpha=alpha, beta=scale * (cp.sigma_d * cp.mu_c) ** 2),
        theta=IG(alpha=alpha, beta=scale * cp.sigma_theta_deg**2),
        roll=NIG(m=cp.mu_r, kappa=kappa, alpha=alpha, beta=scale * cp.sigma_r**2),
    )


def fold_course_shots(
    player: Player, observations: dict[str, list[tuple[float, float, float]]]
) -> Player:
    """The player after folding course observations in. Only the clubs hit change.

    ``p``, the lie multipliers and the putting table are not learned (root contract).
    """
    clubs = dict(player.clubs)
    for club, rows in observations.items():
        cp = player.clubs.get(club)
        if cp is None or not rows:
            continue
        stats = cp.stats if cp.stats is not None else stats_from_params(cp)
        for carry, total, lateral in rows:
            stats = update_club_stats(stats, carry, total, lateral, cp.mu_theta_deg)
        mu_c, sigma_theta, sigma_d, mu_r, sigma_r = params_from_stats(stats)
        clubs[club] = ClubParams(
            mu_c=mu_c,
            sigma_theta_deg=sigma_theta,
            sigma_d=sigma_d,
            p=cp.p,
            mu_r=mu_r,
            sigma_r=sigma_r,
            sampled=cp.sampled,
            stats=stats,
            mu_theta_deg=cp.mu_theta_deg,  # the offset is not learned on the course
        )
    return Player(
        handicap=player.handicap,
        clubs=clubs,
        club_order=list(player.club_order),
        lie=player.lie,
        putting=player.putting,
    )


COURSE_FIXTURE_SHOTS = 20
COURSE_FIXTURE_SEED = 15


def write_course_log_fixture(path: Path, hole: Hole, player: Player) -> None:
    """docs/fixtures/course_log.json: 20 synthetic shots on the toy hole and what they teach.

    ``player`` is the toy player; the fixture adds an interpolated club (``stats`` null) and
    a club that is never hit. The app's shotLog.ts and learn.ts must reproduce
    ``observations`` and ``after`` to 1e-9 from ``log`` and ``player``.
    """
    base = player.clubs[player.club_order[0]]
    sampled = ClubParams(**{**asdict(base), "stats": None})
    sampled.stats = stats_from_params(sampled)
    short = ClubParams(
        **{**asdict(base), "mu_c": 15.0, "mu_r": 1.0, "sampled": False, "stats": None}
    )
    unused = ClubParams(**{**asdict(base), "mu_c": 35.0, "sampled": False, "stats": None})
    names = ("test7i", "testsw", "test5i")
    fixture_player = Player(
        handicap=player.handicap,
        clubs=dict(zip(names, (sampled, short, unused), strict=True)),
        club_order=list(names),
        lie=player.lie,
        putting=player.putting,
    )
    rng = np.random.default_rng(COURSE_FIXTURE_SEED)
    shots = []
    for k in range(COURSE_FIXTURE_SHOTS):
        club = names[k % 2]
        start = (
            float(np.round(rng.uniform(12.0, 38.0), 2)),
            float(np.round(rng.uniform(1.0, 9.0), 2)),
        )
        aim = float(np.round(rng.uniform(-12.0, 12.0), 1))
        dist = fixture_player.clubs[club].mu_c * (1.0 + 0.08 * rng.standard_normal()) + 2.0
        bearing = np.radians(aim + 5.0 * rng.standard_normal())
        end = (
            float(np.round(start[0] + dist * np.sin(bearing), 2)),
            float(np.round(start[1] + dist * np.cos(bearing), 2)),
        )
        shot = {
            "start": {"x": start[0], "y": start[1]},
            "end": {"x": end[0], "y": end[1]},
            "startAcc": float(np.round(rng.uniform(0.0, 9.0), 1)),
            "endAcc": float(np.round(rng.uniform(0.0, 9.0), 1)),
            "lie": 2,
            "club": club,
            "aimDeg": aim,
            "recAimDeg": aim,
            "t": 1794900000000 + 60000 * k,
            "outcome": "normal",
        }
        if k % 3 != 0:  # most shots carry the stored lie, the rest fall back to the grid
            shot["endLie"] = _lie_at(hole, end[0], end[1])
        shots.append(shot)
    # One of each skip: a penalty, a poor fix, a putt, a moved aim, an open shot.
    shots[3]["outcome"] = "penalty"
    shots[6]["endAcc"] = 14.0
    shots[9]["lie"] = 5
    shots[12]["aimDeg"] = shots[12]["recAimDeg"] + 45.0
    shots[19]["end"], shots[19]["endAcc"] = None, None
    shots[19].pop("endLie", None)
    log_doc = {"version": 1, "hole": "toy", "shots": shots}
    skipped = {
        str(k): reason
        for k, s in enumerate(shots)
        if (reason := course_shot_skip_reason(s, hole, fixture_player)) is not None
    }
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".log.tmp")
    tmp.write_text(json.dumps(log_doc))
    observations = load_course_log(tmp, hole, fixture_player)
    tmp.unlink()
    learned = fold_course_shots(fixture_player, observations)
    doc = {
        "player": player_to_json(fixture_player),
        "log": log_doc,
        "skipped": skipped,
        "observation_columns": ["carry_est_m", "total_m", "lateral_m"],
        "observations": {c: [list(o) for o in rows] for c, rows in observations.items()},
        "after": {c: _stats_to_json(learned.clubs[c].stats) for c in observations},
        "learned": player_to_json(learned)["clubs"],
    }
    path.write_text(json.dumps(doc, indent=2) + "\n")
