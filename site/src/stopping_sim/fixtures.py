"""Write reference values from `stopping_sim.theory` for the JS calculator tests.

Run as `uv run python -m stopping_sim.fixtures tests/fixtures/theory.json`.
"""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

from stopping_sim import sim, theory

# model, AUC, sigma, N, prevalence, hard-to-find share, hard-to-find AUC,
# random sample size
CASES: list[tuple[str, float, float, int, float, float, float, int]] = [
    ("lehmann", 10 / 11, 1.0, 2000, 0.05, 0.0, 0.5, 0),
    ("lehmann", 0.95, 1.0, 10000, 0.01, 0.0, 0.5, 0),
    ("binormal", 0.95, 1.0, 10000, 0.05, 0.0, 0.5, 0),
    ("binormal", 0.9, 1.0, 1000, 0.02, 0.0, 0.5, 0),
    ("binormal", 0.98, 1.5, 50000, 0.005, 0.0, 0.5, 0),
    ("binormal", 0.95, 0.7, 100000, 0.02, 0.0, 0.5, 0),
    ("binormal", 0.95, 1.0, 10000, 0.02, 0.1, 0.2, 0),
    ("lehmann", 0.95, 1.0, 20000, 0.01, 0.05, 0.3, 0),
    ("binormal", 0.95, 0.7, 10000, 0.01, 0.0, 0.5, 500),
    ("binormal", 0.95, 1.0, 5000, 0.02, 0.1, 0.2, 1000),
]


def build() -> dict:
    tau, alpha = 0.95, 0.05
    probes = [1e-6, 0.01, 0.2, 0.5, 0.9, 0.999]
    out = []
    for model, auc, sigma, N, p, hard_share, hard_auc, sample in CASES:
        roc = theory.make_roc(model, auc, sigma, hard_share, hard_auc)
        stop, index = theory.plugin_stop(N, p, roc, tau, alpha, sample)
        adjusted, adjusted_index = theory.plugin_stop(
            N, p, roc, tau, alpha, sample, "adjusted"
        )
        out.append(
            {
                "model": model,
                "auc": auc,
                "sigma": sigma,
                "N": N,
                "p": p,
                "hard_share": hard_share,
                "hard_auc": hard_auc,
                "sample": sample,
                "tau": tau,
                "alpha": alpha,
                "tpr": [roc.tpr(f) for f in probes],
                "slope": [roc.slope(f) for f in probes],
                "probes": probes,
                "oracle": vars(theory.oracle(p, roc, tau, sample / N)),
                "limit": vars(theory.large_r_limit(p, roc, tau)),
                "plugin": {**vars(stop), "index": index},
                "plugin_adjusted": {**vars(adjusted), "index": adjusted_index},
            }
        )
    hyper = [
        [k, M, K, n, theory.hypergeom_logcdf(k, M, K, n)]
        for k, M, K, n in [
            (0, 1000, 5, 300),
            (3, 5000, 60, 900),
            (40, 20000, 400, 3000),
        ]
    ]
    rng = random.Random(3)
    sequences = []
    for model, auc, sigma, N, p, hard_share, hard_auc, sample in (
        CASES[:4] + CASES[6:7] + CASES[8:]
    ):
        roc = theory.make_roc(model, auc, sigma, hard_share, hard_auc)
        positions = sim.sample_relevant_positions(N, p, roc, rng, sample)
        checks = [N // 10, N // 3, N // 2, 3 * N // 4]
        step = sim.default_step(N)
        sequences.append(
            {
                "N": N,
                "tau": tau,
                "alpha": alpha,
                "positions": positions,
                "checks": checks,
                "min_log_p": [sim.min_log_p(positions, n, N, tau) for n in checks],
                "step": step,
                "sample": sample,
                "stop": vars(sim.stop_point(positions, N, tau, alpha, step, sample)),
                "stop_adjusted": vars(
                    sim.stop_point(positions, N, tau, alpha, step, sample, "adjusted")
                ),
            }
        )
    return {
        "cases": out,
        "hypergeom_logcdf": hyper,
        "grid_size": len(theory.fpr_grid()),
        "sequences": sequences,
    }


if __name__ == "__main__":
    path = Path(sys.argv[1] if len(sys.argv) > 1 else "tests/fixtures/theory.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(build(), indent=1) + "\n")
