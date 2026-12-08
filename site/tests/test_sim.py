import bisect
import math
import random

import numpy as np
from buscarpy import calculate_h0

from stopping_sim import run_test, sim, theory


def test_min_log_p_matches_buscarpy():
    rng = random.Random(1)
    for _ in range(150):
        N = rng.randint(50, 2000)
        p = rng.choice([0.01, 0.03, 0.1, 0.3])
        roc = theory.Binormal.from_auc(
            rng.uniform(0.6, 0.99), rng.choice([0.7, 1, 1.5])
        )
        positions = sim.sample_relevant_positions(N, p, roc, rng)
        labels = np.zeros(N, dtype=np.int_)
        labels[positions] = 1
        for n in rng.sample(range(1, N + 1), 5):
            tau = rng.choice([0.8, 0.9, 0.95, 0.99])
            expected = calculate_h0(labels[:n], N, tau)
            got = math.exp(sim.min_log_p(positions, n, N, tau))
            if expected < 0.5:
                assert math.isclose(got, expected, rel_tol=1e-7, abs_tol=1e-300)
            else:
                assert got >= 0.5


def test_positions_follow_expected_recall_curve():
    roc = theory.Binormal.from_auc(0.9)
    rng = random.Random(2)
    N, p, depth = 20000, 0.02, 0.2
    lo, hi = 0.0, 1.0
    for _ in range(60):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if p * roc.tpr(m) + (1 - p) * m < depth else (lo, m)
    recalls = [
        sum(q < depth * N for q in pos) / len(pos)
        for pos in (sim.sample_relevant_positions(N, p, roc, rng) for _ in range(200))
    ]
    assert math.isclose(sum(recalls) / len(recalls), roc.tpr(lo), rel_tol=0.01)


def test_positions_follow_expected_recall_curve_after_random_sample():
    roc = theory.Binormal.from_auc(0.9)
    rng = random.Random(3)
    N, p, sample = 20000, 0.02, 2000
    d0 = sample / N
    runs = [sim.sample_relevant_positions(N, p, roc, rng, sample) for _ in range(200)]

    def mean_recall(depth: float) -> float:
        return sum(sum(q < depth * N for q in pos) / len(pos) for pos in runs) / 200

    assert math.isclose(mean_recall(0.05), 0.05, rel_tol=0.03)
    lo, hi = 0.0, 1.0
    for _ in range(60):
        m = (lo + hi) / 2
        x = d0 + (1 - d0) * (p * roc.tpr(m) + (1 - p) * m)
        lo, hi = (m, hi) if x < 0.3 else (lo, m)
    assert math.isclose(mean_recall(0.3), d0 + (1 - d0) * roc.tpr(lo), rel_tol=0.01)


def test_stop_point_checks_from_the_end_of_the_sample():
    positions = list(range(0, 1000, 50))
    run = sim.stop_point(positions, 1000, 0.5, 0.5, 7, sample=300)
    assert run.screened >= 300
    assert (run.screened - 300) % 7 == 0 or run.screened == 1000


def test_adjusted_log_p_adjusts_p():
    for K in (1, 2, 6, 53, 1000):
        for p in (1e-300, 1e-8, 0.001, 0.02, 0.3):
            adjusted = min(1.0, p / (1 - p ** (1 / K)))
            assert math.isclose(
                math.exp(theory.adjusted_log_p(math.log(p), K)), adjusted, rel_tol=1e-9
            )
        assert theory.adjusted_log_p(-math.inf, K) == -math.inf
        assert theory.adjusted_log_p(0.0, K) == 0.0
        assert theory.adjusted_log_p(math.log(0.9), K) == 0.0
    # One record missed under h0: p / (1 - p).
    assert math.isclose(math.exp(theory.adjusted_log_p(math.log(0.04), 1)), 0.04 / 0.96)


def test_adjusted_log_p_is_alpha_at_the_level_split():
    # The adjusted p is alpha where p solves p = alpha (1 - p^(1/K)).
    for alpha in (0.01, 0.05, 0.1):
        for K in (1, 6, 53, 1000):
            lo, hi = 0.0, alpha
            for _ in range(200):
                mid = (lo + hi) / 2
                lo, hi = (mid, hi) if mid < alpha * (1 - mid ** (1 / K)) else (lo, mid)
            assert math.isclose(
                theory.adjusted_log_p(math.log(lo), K), math.log(alpha), rel_tol=1e-9
            )


def test_adjusted_test_never_stops_before_run_test():
    rng = random.Random(4)
    for _ in range(100):
        N = rng.randint(200, 3000)
        roc = theory.Binormal.from_auc(rng.uniform(0.5, 0.98))
        positions = sim.sample_relevant_positions(N, rng.choice([0.02, 0.1]), roc, rng)
        tau = rng.choice([0.8, 0.9, 0.95, 0.99])
        alpha = rng.choice([0.01, 0.05, 0.1])
        step = sim.default_step(N)
        for n in rng.sample(range(1, N + 1), 5):
            r = bisect.bisect_left(positions, n)
            K = math.floor(r / tau + 1) - r
            log_p = sim.run_log_p(positions, n, N, tau)
            assert sim.rejects(positions, n, N, tau, alpha, "adjusted") == (
                theory.adjusted_log_p(log_p, K) < math.log(alpha)
            )
            if sim.rejects(positions, n, N, tau, alpha, "adjusted"):
                assert log_p < math.log(alpha)
        original = sim.stop_point(positions, N, tau, alpha, step)
        adjusted = sim.stop_point(positions, N, tau, alpha, step, 0, "adjusted")
        run = run_test.run_stop_point(positions, N, tau, alpha, step)
        assert adjusted.screened >= run.screened >= original.screened
        assert adjusted.target == original.target


def test_adjusted_plugin_stop_is_never_earlier():
    for auc, sigma, N, p, sample in [
        (0.95, 1.0, 10000, 0.02, 0),
        (0.9, 0.7, 5000, 0.05, 500),
        (0.7, 1.0, 20000, 0.01, 500),
    ]:
        roc = theory.Binormal.from_auc(auc, sigma)
        original, _ = theory.plugin_stop(N, p, roc, 0.95, 0.05, sample)
        adjusted, j = theory.plugin_stop(N, p, roc, 0.95, 0.05, sample, "adjusted")
        assert j > 0
        assert adjusted.depth >= original.depth
