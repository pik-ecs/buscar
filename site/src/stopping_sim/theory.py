"""Closed-form and plug-in estimates of screening effort under the buscar criterion.

Screening follows a fixed ranking whose quality is described by a ROC curve.
Depths are fractions of the N records; recalls are fractions of the R = N * p
relevant records.
`web/plan/calc.mjs` mirrors this module line by line, except `hypergeom_logcdf`,
which is mirrored in `js/src/hypergeom.mjs`.
`tests/fixtures/theory.json` written by `stopping_sim.fixtures` checks the two
against each other.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from statistics import NormalDist
from typing import Protocol

_STD = NormalDist()


class Roc(Protocol):
    def tpr(self, f: float) -> float: ...
    def slope(self, f: float) -> float: ...
    def fpr_at(self, tpr: float) -> float: ...


@dataclass(frozen=True)
class Lehmann:
    """ROC curve TPR = 1 - (1 - FPR)^omega of buscar's biased-urn ranking model.

    omega is the `bias` of `buscarpy.generate_dataset`; AUC = omega / (1 + omega).
    """

    omega: float

    @classmethod
    def from_auc(cls, auc: float) -> Lehmann:
        return cls(auc / (1 - auc))

    def tpr(self, f: float) -> float:
        return 1 - (1 - f) ** self.omega

    def slope(self, f: float) -> float:
        return self.omega * (1 - f) ** (self.omega - 1)

    def fpr_at(self, tpr: float) -> float:
        return 1 - (1 - tpr) ** (1 / self.omega)


@dataclass(frozen=True)
class Binormal:
    """ROC curve for irrelevant scores N(0, 1) and relevant scores N(mu, sigma^2)."""

    mu: float
    sigma: float = 1.0

    @classmethod
    def from_auc(cls, auc: float, sigma: float = 1.0) -> Binormal:
        return cls(_STD.inv_cdf(auc) * math.sqrt(1 + sigma**2), sigma)

    def tpr(self, f: float) -> float:
        if f <= 0:
            return 0.0
        if f >= 1:
            return 1.0
        return _STD.cdf((self.mu + _STD.inv_cdf(f)) / self.sigma)

    def slope(self, f: float) -> float:
        z = _STD.inv_cdf(f)
        return _STD.pdf((self.mu + z) / self.sigma) / (self.sigma * _STD.pdf(z))

    def fpr_at(self, tpr: float) -> float:
        return _STD.cdf(self.sigma * _STD.inv_cdf(tpr) - self.mu)


@dataclass(frozen=True)
class Mixture:
    """ROC curve when a share of relevant records is ranked by a second curve.

    Simulations give exactly round(share * R) relevant records the second curve.
    """

    main: Roc
    hard: Roc
    share: float

    def tpr(self, f: float) -> float:
        return (1 - self.share) * self.main.tpr(f) + self.share * self.hard.tpr(f)

    def slope(self, f: float) -> float:
        return (1 - self.share) * self.main.slope(f) + self.share * self.hard.slope(f)

    def fpr_at(self, tpr: float) -> float:
        lo, hi = 0.0, 1.0
        for _ in range(100):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if self.tpr(mid) < tpr else (lo, mid)
        return hi


def make_roc(
    model: str,
    auc: float,
    sigma: float = 1.0,
    hard_share: float = 0.0,
    hard_auc: float = 0.5,
) -> Roc:
    """ROC curve of the main ranking model, mixed with a hard-to-find group.

    The hard-to-find group uses the same model family with unit spread.
    """
    if model == "lehmann":
        main: Roc = Lehmann.from_auc(auc)
        hard: Roc = Lehmann.from_auc(hard_auc)
    else:
        main = Binormal.from_auc(auc, sigma)
        hard = Binormal.from_auc(hard_auc)
    return Mixture(main, hard, hard_share) if hard_share > 0 else main


@dataclass(frozen=True)
class Estimate:
    depth: float
    recall: float


def round_half_up(x: float) -> int:
    return math.floor(x + 0.5)


# Grid points spanning the random sample in the plug-in criterion.
SAMPLE_POINTS = 50


def fpr_grid() -> list[float]:
    """FPR values at which the plug-in criterion is evaluated."""
    geo = [10 ** (-6 + 6 * i / 200) for i in range(201)]
    lin = [i / 300 for i in range(301)]
    return sorted(set(geo + lin))


def oracle(p: float, roc: Roc, tau: float, d0: float = 0.0) -> Estimate:
    """Depth at which the expected recall reaches tau.

    The first share d0 of the records is a random sample with expected recall
    equal to its depth, and the ranking covers the records left after it.
    """
    if tau <= d0:
        return Estimate(tau, tau)
    t = (tau - d0) / (1 - d0)
    return Estimate(d0 + (1 - d0) * (p * t + (1 - p) * roc.fpr_at(t)), tau)


def large_r_limit(p: float, roc: Roc, tau: float) -> Estimate:
    """Stopping point of the criterion as the number of relevant records grows.

    The criterion stops once the local precision times the unscreened records
    falls below the R * recall * (1 - tau) / tau missing records the null allows.
    """

    def stops(f: float) -> bool:
        g = roc.tpr(f)
        s = roc.slope(f)
        x = p * g + (1 - p) * f
        return s / (p * s + 1 - p) * (1 - x) < g * (1 - tau) / tau

    prev = 0.0
    for f in fpr_grid()[1:-1]:
        if stops(f):
            lo, hi = prev, f
            for _ in range(60):
                mid = (lo + hi) / 2
                lo, hi = (lo, mid) if stops(mid) else (mid, hi)
            g = roc.tpr(hi)
            return Estimate(p * g + (1 - p) * hi, g)
        prev = f
    return Estimate(1.0, 1.0)


def _log_comb(n: int, k: int) -> float:
    return math.lgamma(n + 1) - math.lgamma(k + 1) - math.lgamma(n - k + 1)


def hypergeom_logcdf(k: int, M: int, K: int, n: int) -> float:
    """log P(X <= k) for X ~ Hypergeometric(population M, K successes, n draws)."""
    lo = max(0, n - (M - K))
    hi = min(K, n)
    if k < lo:
        return -math.inf
    if k >= hi:
        return 0.0
    mode = math.floor((n + 1) * (K + 1) / (M + 2))
    if k < mode:
        # Terms decrease from k downwards.
        log_t = _log_comb(K, k) + _log_comb(M - K, n - k) - _log_comb(M, n)
        total, t = 1.0, 1.0
        for i in range(k, lo, -1):
            t *= i * (M - K - n + i) / ((K - i + 1) * (n - i + 1))
            total += t
            if t < total * 1e-17:
                break
        return log_t + math.log(total)
    # Terms decrease from k + 1 upwards; take the complement of the upper tail.
    j = k + 1
    log_t = _log_comb(K, j) + _log_comb(M - K, n - j) - _log_comb(M, n)
    total, t = 1.0, 1.0
    for i in range(j, hi):
        t *= (K - i) * (n - i) / ((i + 1) * (M - K - n + i + 1))
        total += t
        if t < total * 1e-17:
            break
    return math.log1p(-min(1.0, math.exp(log_t) * total))


def adjusted_log_p(log_p: float, K: int) -> float:
    """Log of the adjusted criterion's p, p / (1 - p^(1/K)) capped at 1, from log p.

    Each relevant record found starts a new run of irrelevant records, and K is the
    number of relevant records missed under the null hypothesis. Below log(alpha), the
    chances that the runs of a screening stop below the target sum to at most alpha,
    whenever each record screened is at least as likely to be relevant as the records
    left on average. Mirrors `adjustedRunH0` in `js/`.
    """
    if log_p == -math.inf or log_p >= 0:
        return min(log_p, 0.0)
    return min(0.0, log_p - math.log(-math.expm1(log_p / K)))


def plugin_stop(
    N: int,
    p: float,
    roc: Roc,
    tau: float,
    alpha: float,
    sample: int = 0,
    test: str = "original",
) -> tuple[Estimate, int]:
    """First grid depth at which buscar's test rejects on the expected recall curve.

    The first `sample` records are a random sample, with recall growing linearly,
    and the criterion is applied from the end of the sample onwards.
    With `test` "original", each window [d_i, d_j] is tested as a sample from the
    urn of the window plus the unscreened records, as in `buscarpy.calculate_h0`.
    With "adjusted", only the window from the first grid point with the relevant
    records found at d_j, the run of irrelevant records, is tested,
    with the adjusted p of `adjusted_log_p`.
    Returns the estimate and its grid index (-1 if the test never rejects).
    """
    R = N * p
    d0 = sample / N
    fs = fpr_grid()
    head = [d0 * i / SAMPLE_POINTS for i in range(SAMPLE_POINTS)] if sample else []
    g = head + [d0 + (1 - d0) * roc.tpr(f) for f in fs]
    d = [N * x for x in head] + [
        sample + (N - sample) * (p * roc.tpr(f) + (1 - p) * f) for f in fs
    ]
    r = [round_half_up(R * gi) for gi in g]
    if test == "adjusted":
        return _plugin_run_stop(N, tau, alpha, g, d, r, max(1, len(head)))
    if test != "original":
        raise ValueError(f"unknown test {test!r}")
    log_alpha = math.log(alpha)
    for j in range(max(1, len(head)), len(g)):
        r_seen = r[j]
        k_total = math.floor(r_seen / tau + 1)
        for i in range(j):
            n = round_half_up(d[j] - d[i])
            if n < 1:
                continue
            M = round_half_up(N - d[i])
            k = r_seen - r[i]
            K = min(k_total - r[i], M)
            if k * M >= n * K:
                # k is at or above the null mean, so P(X <= k) >= 0.5.
                continue
            if hypergeom_logcdf(k, M, K, n) < log_alpha:
                return Estimate(d[j] / N, g[j]), j
    return Estimate(1.0, 1.0), -1


def _plugin_run_stop(
    N: int,
    tau: float,
    alpha: float,
    g: list[float],
    d: list[float],
    r: list[int],
    first: int,
) -> tuple[Estimate, int]:
    """`plugin_stop` for the adjusted criterion, tested from grid index `first`."""
    log_alpha = math.log(alpha)
    start = 0
    for j in range(1, len(g)):
        if r[j] != r[j - 1]:
            start = j
        if j < first:
            continue
        n = round_half_up(d[j] - d[start])
        if n < 1:
            continue
        M = round_half_up(N - d[start])
        K = math.floor(r[j] / tau + 1) - r[j]
        if K > M or adjusted_log_p(hypergeom_logcdf(0, M, K, n), K) < log_alpha:
            return Estimate(d[j] / N, g[j]), j
    return Estimate(1.0, 1.0), -1
