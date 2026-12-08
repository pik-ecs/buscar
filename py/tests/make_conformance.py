"""Write spec/conformance.json, buscarpy's values for the other implementations.

Run with `uv run python tests/make_conformance.py` only when a change to the
results is intended, and review the diff of the JSON file.
The JS package tests against the file, and test_conformance.py checks that it
holds buscarpy's current values.

Label sequences are written as strings of 0s and 1s in screening order.

The irrelevant-run cases give p as
`calculate_h0([1] * relevant + [0] * run, N - screened + relevant + run)`,
which equals `irrelevant_run_h0` for `run >= 1`:
the urn holding the run is the one with the lowest p in that sequence.
They also give the adjusted p of `adjusted_run_h0`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import buscarpy

OUT = Path(__file__).parents[2] / "spec" / "conformance.json"

RECALL_TARGETS = [0.8, 0.9, 0.95, 0.99]

# Labels and the total number of records N
LITERAL: dict[str, tuple[list[int], int]] = {
    "three_found_first": ([1] * 3 + [0] * 20, 25),
    "nothing_found": ([0] * 50, 100),
    "single_relevant": ([1], 10),
    "single_irrelevant": ([0], 10),
    "all_relevant": ([1] * 10, 1000),
    "relevant_last": ([0] * 30 + [1], 200),
    "alternating": ([1, 0] * 20 + [0] * 100, 500),
    "fully_screened": ([1] * 5 + [0] * 95, 100),
    "too_few_unscreened": ([1] * 50 + [0] * 40, 91),
}

# Arguments of buscarpy.generate_dataset, and the prefixes tested
GENERATED: dict[str, tuple[dict[str, Any], list[int]]] = {
    "low_prevalence": (
        {"N": 2000, "prevalence": 0.02, "bias": 10, "random_seed": 1},
        [200, 600, 1200, 2000],
    ),
    "high_prevalence": (
        {"N": 1500, "prevalence": 0.1, "bias": 3, "random_seed": 2},
        [200, 600, 1200],
    ),
    "large": (
        {"N": 10000, "prevalence": 0.01, "bias": 20, "random_seed": 3},
        [500, 2000, 5000],
    ),
}

# Relevant documents found, and recall target and confidence level, of the speed-ups
SPEEDUP_RELEVANT = [0, 1, 19, 20, 95, 100, 500, 2000]
SPEEDUP_SETTINGS = [(0.95, 0.95), (0.9, 0.9), (0.99, 0.99), (0.8, 0.95)]

# Recall target and confidence level of the retrospective series
RETROSPECTIVE = [(0.95, 0.95), (0.8, 0.9)]

# N, records screened, relevant records found, run of irrelevant records, recall target
IRRELEVANT_RUNS: list[tuple[int, int, int, int, float]] = [
    (2000, 1000, 95, 100, 0.95),
    (25, 23, 3, 20, 0.95),
    (1000, 200, 0, 200, 0.95),
    (10000, 3000, 80, 500, 0.95),
    (10000, 3000, 80, 500, 0.8),
    (500, 480, 40, 30, 0.99),
    (100, 99, 50, 1, 0.9),
]


def sequence(name: str, labels: list[int], N: int, prefixes: list[int]) -> dict:
    """buscarpy's outputs for one label sequence and its prefixes."""
    h0 = [
        {
            "n": n,
            "recall_target": t,
            "p": buscarpy.calculate_h0(labels[:n], N, t),
        }
        for n in prefixes
        for t in RECALL_TARGETS
    ]
    frontiers = []
    for n in prefixes:
        f = buscarpy.recall_frontier(labels[:n], N)
        frontiers.append(
            {
                "n": n,
                "recall_target": f["recall_target"],
                "p": list(map(float, f["p"])),
            }
        )
    retrospective = []
    batch_size = max(1, len(labels) // 8)
    for t, confidence_level in RETROSPECTIVE:
        r = buscarpy.retrospective_h0(
            labels,
            N,
            recall_target=t,
            batch_size=batch_size,
            confidence_level=confidence_level,
        )
        retrospective.append(
            {
                "recall_target": t,
                "batch_size": batch_size,
                "confidence_level": confidence_level,
                "batch_sizes": r["batch_sizes"].tolist(),
                "p": r["p"].tolist(),
            }
        )
    return {
        "name": name,
        "N": N,
        "labels": "".join(map(str, labels)),
        "h0": h0,
        "recall_frontier": frontiers,
        "retrospective_h0": retrospective,
    }


def cases() -> list[tuple[str, list[int], int, list[int]]]:
    """Name, labels, N and prefixes of each label sequence."""
    out = [(name, labels, N, [len(labels)]) for name, (labels, N) in LITERAL.items()]
    for name, (spec, prefixes) in GENERATED.items():
        labels = buscarpy.generate_dataset(**spec).tolist()
        out.append((name, labels, spec["N"], prefixes))
    return out


def build() -> dict:
    sequences = [sequence(*case) for case in cases()]
    runs = [
        {
            "N": N,
            "screened": screened,
            "relevant": relevant,
            "run": run,
            "recall_target": t,
            "p": buscarpy.calculate_h0(
                [1] * relevant + [0] * run, N - screened + relevant + run, t
            ),
            "p_adjusted": buscarpy.adjusted_run_h0(N, screened, relevant, run, t),
        }
        for N, screened, relevant, run, t in IRRELEVANT_RUNS
    ]
    speedups = [
        {
            "relevant": relevant,
            "recall_target": t,
            "confidence_level": c,
            "irrelevant_run": buscarpy.irrelevant_run_speedup(relevant, t, c),
            "calculate_h0": buscarpy.calculate_h0_speedup(relevant, t, c),
        }
        for t, c in SPEEDUP_SETTINGS
        for relevant in SPEEDUP_RELEVANT
    ]
    return {"sequences": sequences, "irrelevant_run": runs, "speedup": speedups}


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(), indent=1, allow_nan=False) + "\n")
