"""Monte Carlo simulation of prioritised screening stopped with the buscar criterion.

`web/plan/sim.mjs` mirrors this module.
"""

from __future__ import annotations

import bisect
import math
import random
from dataclasses import dataclass

from stopping_sim.theory import (
    Mixture,
    Roc,
    adjusted_log_p,
    hypergeom_logcdf,
    round_half_up,
)

# Tests that stop a simulated review: buscar's criterion as buscarpy computes it,
# and the adjusted criterion on the run of irrelevant records.
TESTS = ("original", "adjusted")


def sample_relevant_positions(
    N: int, p: float, roc: Roc, rng: random.Random, sample: int = 0
) -> list[int]:
    """Screening positions (0-based) of the relevant records in one simulated review.

    The first `sample` records are a uniform random sample and the rest are ranked.
    The share of irrelevant records ranked above a relevant record is distributed
    as fpr_at(U) for uniform U, using the curve of the record's group, and the
    irrelevant records falling between consecutive ranked relevant records are
    multinomial.
    The random sample is independent of the scores, so the records left after it
    are ranked by the same curve.
    """
    R = round_half_up(N * p)
    fs = [
        min(1.0, max(0.0, curve.fpr_at(_open_uniform(rng))))
        for curve, count in _groups(roc, R)
        for _ in range(count)
    ]
    head: list[int] = []
    if sample > 0:
        # Selection sampling of `sample` of the N records, relevant ones first.
        ranked = []
        for j, f in enumerate(fs):
            if rng.random() * (N - j) < sample - len(head):
                head.append(j)
            else:
                ranked.append(f)
        fs = ranked
        r0 = len(head)
        head = []
        for t in range(sample):
            if rng.random() * (sample - t) < r0 - len(head):
                head.append(t)
    fs.sort()
    positions = head
    remaining = N - sample - len(fs)
    above = 0
    prev = 0.0
    for i, f in enumerate(fs):
        q = 0.0 if prev >= 1 else min(1.0, max(0.0, (f - prev) / (1 - prev)))
        c = rng.binomialvariate(remaining, q)
        above += c
        remaining -= c
        prev = f
        positions.append(sample + above + i)
    return positions


def _groups(roc: Roc, R: int) -> list[tuple[Roc, int]]:
    """ROC curves and numbers of relevant records ranked by each."""
    if isinstance(roc, Mixture):
        hard = round_half_up(roc.share * R)
        return [(roc.hard, hard), (roc.main, R - hard)]
    return [(roc, R)]


def target_count(R: int, tau: float) -> int:
    """Smallest number of relevant records giving recall of at least tau."""
    return math.ceil(tau * R - 1e-9)


def _open_uniform(rng: random.Random) -> float:
    while True:
        u = rng.random()
        if u > 0:
            return u


def min_log_p(
    positions: list[int], n: int, N: int, tau: float, stop_below: float = -math.inf
) -> float:
    """log of `buscarpy.calculate_h0` after screening the first n records.

    The value is exact when it is below log(0.5); windows with p-values above 0.5
    are skipped, so larger values are only bounded from below by the true one.

    Extending a window back over an irrelevant record never raises its p-value,
    so only windows starting at the first record or just after a relevant record
    are evaluated.
    Returns as soon as a value below stop_below is found.
    """
    r = bisect.bisect_left(positions, n)
    k_total = math.floor(r / tau + 1)
    best = 0.0
    for i in range(r + 1):
        s = 0 if i == 0 else positions[i - 1] + 1
        u = n - s
        if u < 1:
            continue
        M = N - s
        k = r - i
        K = min(k_total - i, M)
        if k * M >= u * K:
            continue
        best = min(best, hypergeom_logcdf(k, M, K, u))
        if best < stop_below:
            break
    return best


def run_log_p(positions: list[int], n: int, N: int, tau: float) -> float:
    """log p of the test on the run of irrelevant records after the first n records.

    Mirrors `irrelevantRunH0` in `js/`.
    """
    r = bisect.bisect_left(positions, n)
    s = positions[r - 1] + 1 if r else 0
    u = n - s
    if u < 1:
        return 0.0
    K = math.floor(r / tau + 1) - r
    M = N - s
    if K > M:
        return -math.inf
    return hypergeom_logcdf(0, M, K, u)


def rejects(
    positions: list[int], n: int, N: int, tau: float, alpha: float, test: str
) -> bool:
    """Whether the test rejects the null hypothesis after the first n records.

    "original" is `min_log_p` below log(alpha); "adjusted" is `run_log_p`,
    adjusted by `theory.adjusted_log_p`, below log(alpha).
    """
    if test == "adjusted":
        r = bisect.bisect_left(positions, n)
        K = math.floor(r / tau + 1) - r
        return adjusted_log_p(run_log_p(positions, n, N, tau), K) < math.log(alpha)
    if test != "original":
        raise ValueError(f"unknown test {test!r}")
    log_alpha = math.log(alpha)
    return min_log_p(positions, n, N, tau, log_alpha) < log_alpha


def default_step(N: int) -> int:
    """Records screened between applications of the criterion."""
    return max(1, math.ceil(N / 500))


@dataclass(frozen=True)
class Run:
    """Records screened and relevant records found at the stop, and records
    screened when the target recall was reached."""

    screened: int
    found: int
    target: int


def stop_point(
    positions: list[int],
    N: int,
    tau: float,
    alpha: float,
    step: int,
    sample: int = 0,
    test: str = "original",
) -> Run:
    """Outcome of screening until the test first rejects.

    The test, one of TESTS, is applied after the first `sample` records,
    after every `step` records from there, and after the last record.
    """
    need = target_count(len(positions), tau)
    target = positions[need - 1] + 1 if need > 0 else 0
    checks = list(range(sample or step, N, step)) + [N]
    for n in checks:
        if rejects(positions, n, N, tau, alpha, test):
            return Run(n, bisect.bisect_left(positions, n), target)
    return Run(N, len(positions), target)


def simulate(
    N: int,
    p: float,
    roc: Roc,
    tau: float,
    alpha: float,
    runs: int,
    seed: int = 0,
    step: int | None = None,
    sample: int = 0,
) -> list[Run]:
    rng = random.Random(seed)
    step = step or default_step(N)
    return [
        stop_point(
            sample_relevant_positions(N, p, roc, rng, sample),
            N,
            tau,
            alpha,
            step,
            sample,
        )
        for _ in range(runs)
    ]
