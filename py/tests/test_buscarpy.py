import matplotlib

matplotlib.use("Agg")

import importlib.metadata  # noqa: E402
import subprocess  # noqa: E402
import sys  # noqa: E402

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import pytest  # noqa: E402
from scipy.stats import hypergeom, nchypergeom_wallenius  # noqa: E402

import buscarpy  # noqa: E402
from buscarpy.plotting import plot_recall_frontier, plot_retrospective_h0  # noqa: E402

# Three relevant documents seen first, then 20 irrelevant, out of 25
SMALL = [1] * 3 + [0] * 20


@pytest.fixture(autouse=True)
def _close_figures():
    yield
    plt.close("all")


@pytest.fixture(scope="module")
def screened():
    return buscarpy.generate_dataset(N=5000, prevalence=0.02, bias=10, random_seed=1)


def test_generate_dataset():
    labels = buscarpy.generate_dataset(N=1000, prevalence=0.05, random_seed=2)
    assert labels.shape == (1000,)
    assert labels.dtype == np.int8
    assert labels.sum() == 50
    again = buscarpy.generate_dataset(N=1000, prevalence=0.05, random_seed=2)
    np.testing.assert_array_equal(labels, again)


def test_generate_dataset_unseeded():
    assert buscarpy.generate_dataset(N=1000, prevalence=0.05).sum() == 50


def test_version_matches_metadata():
    assert buscarpy.__version__ == importlib.metadata.version("buscarpy")


def test_calculate_h0_known_values():
    assert buscarpy.calculate_h0(SMALL, N=25) == pytest.approx(1 / 11)
    assert buscarpy.calculate_h0(SMALL, N=25, bias=3) == pytest.approx(
        0.001976284584980237, rel=1e-6
    )


def test_calculate_h0_returns_float():
    assert type(buscarpy.calculate_h0(SMALL, N=25)) is float


@pytest.mark.parametrize(
    "labels",
    [SMALL, np.array(SMALL), np.array(SMALL, dtype=bool), pd.Series(SMALL)],
    ids=["list", "int-array", "bool-array", "series"],
)
def test_calculate_h0_input_types(labels):
    assert buscarpy.calculate_h0(labels, N=25) == pytest.approx(1 / 11)


@pytest.mark.parametrize("bias", [1, 3])
@pytest.mark.parametrize(
    ("labels", "N"),
    [([1] * 10, 10), ([1, 0, 1], 3), ([1] * 50 + [0] * 5, 56)],
    ids=["all-relevant", "all-screened", "too-few-unscreened"],
)
def test_calculate_h0_impossible_h0_is_rejected(labels, N, bias):
    # Too few unscreened documents remain to hold the ones h0 says were missed
    assert buscarpy.calculate_h0(labels, N=N, bias=bias) == 0.0


def test_calculate_h0_nothing_found_yet():
    assert buscarpy.calculate_h0([0, 0, 0], N=100) == pytest.approx(0.97)


def unpruned_h0(labels, N, recall_target=0.95, bias=1):
    """Minimum p over every urn, as calculate_h0 computed it before pruning."""
    labels = np.asarray(labels, dtype=np.int_)
    r_seen = labels.sum()
    urns = labels[::-1]
    urn_sizes = np.arange(urns.shape[0]) + 1
    r_urn = urns.cumsum()
    k_hat = np.floor(r_seen / recall_target + 1 - (r_seen - r_urn))
    pop_sizes = N - (urns.shape[0] - urn_sizes)
    if bias == 1:
        p = hypergeom.cdf(r_urn, pop_sizes, k_hat, urn_sizes)
    else:
        p = nchypergeom_wallenius.cdf(r_urn, pop_sizes, k_hat, urn_sizes, bias)
    return float(np.where(k_hat > pop_sizes, 0.0, p).min())


@pytest.mark.parametrize("recall_target", [0.8, 0.95, 0.99])
@pytest.mark.parametrize("n_screened", [50, 300, 900])
@pytest.mark.parametrize("bias", [1, 10])
@pytest.mark.parametrize("seed", [1, 2, 3])
def test_calculate_h0_pruning_matches_all_urns(seed, bias, n_screened, recall_target):
    labels = buscarpy.generate_dataset(N=2000, prevalence=0.05, random_seed=seed)
    labels = labels[:n_screened]
    expected = unpruned_h0(labels, 2000, recall_target, bias)
    assert buscarpy.calculate_h0(labels, 2000, recall_target, bias) == expected


@pytest.mark.parametrize("bias", [1, 3])
@pytest.mark.parametrize(
    ("labels", "N"),
    [
        ([0] * 30, 100),
        ([0] * 10 + [1, 0, 1, 1], 100),
        ([1, 1, 0, 1] + [0] * 20, 60),
        ([1] * 8, 40),
        ([0], 10),
        ([1], 10),
        ([1] * 20 + [0, 0], 22),
    ],
    ids=[
        "none-relevant",
        "latest-relevant",
        "trailing-irrelevant",
        "all-relevant",
        "single-irrelevant",
        "single-relevant",
        "k-hat-exceeds-pop",
    ],
)
def test_calculate_h0_pruning_edge_cases(labels, N, bias):
    assert buscarpy.calculate_h0(labels, N, bias=bias) == unpruned_h0(
        labels, N, bias=bias
    )


@pytest.mark.parametrize(
    ("urns", "expected"),
    [
        ([0, 1, 0, 0, 1], [0, 3, 4]),
        ([1, 1, 1], [0, 1, 2]),
        ([0, 0, 0], [2]),
        ([1], [0]),
    ],
)
def test_candidate_urns(urns, expected):
    assert buscarpy._candidate_urns(np.array(urns)).tolist() == expected


def test_retrospective_h0_stops_below_threshold(screened):
    result = buscarpy.retrospective_h0(
        screened, N=len(screened), batch_size=250, confidence_level=0.95
    )
    p = np.asarray(result["p"])
    assert len(result["batch_sizes"]) == len(p)
    assert p[-1] < 0.05
    assert np.all(p[:-1] >= 0.05)


def test_recall_frontier_stops_below_threshold(screened):
    result = buscarpy.recall_frontier(screened[:1500], N=len(screened))
    p = result["p"]
    assert len(result["recall_target"]) == len(p)
    assert result["recall_target"][0] == 0.99
    assert p[-1] < 0.01
    assert all(x >= 0.01 for x in p[:-1])


def test_plots_run(screened):
    result = buscarpy.retrospective_h0(screened, N=len(screened), batch_size=500)
    ax, ax_p = plot_retrospective_h0(screened, result)
    assert len(np.asarray(ax_p.collections[0].get_offsets())) == len(result["p"])
    result = buscarpy.recall_frontier(screened[:1500], N=len(screened))
    ax = plot_recall_frontier(result, ax=plt.subplots()[1])
    assert np.asarray(ax.lines[0].get_xdata()).tolist() == result["recall_target"]


@pytest.mark.parametrize("plot", [False, True])
def test_plot_argument_is_deprecated(plot):
    with pytest.warns(DeprecationWarning, match="plot_recall_frontier"):
        buscarpy.recall_frontier(SMALL, N=25, plot=plot)
    with pytest.warns(DeprecationWarning, match="plot_retrospective_h0"):
        buscarpy.retrospective_h0(SMALL, N=25, plot=plot)


def run_without_matplotlib(code):
    code = "import sys; sys.modules['matplotlib'] = None\n" + code
    return subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)


def test_calculations_run_without_matplotlib():
    out = run_without_matplotlib(
        "import buscarpy; buscarpy.retrospective_h0([1] * 3 + [0] * 20, N=25)"
    )
    assert out.returncode == 0, out.stderr


def test_plotting_without_matplotlib_names_the_extra():
    out = run_without_matplotlib("import buscarpy.plotting")
    assert "buscarpy[plot]" in out.stderr


@pytest.mark.parametrize("module", ["matplotlib.pyplot", "pandas"])
def test_import_does_not_load(module):
    code = f"import sys, buscarpy; print({module!r} in sys.modules)"
    out = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True, check=True
    )
    assert out.stdout.strip() == "False"


# (N, screened, relevant, run, recall target)
RUNS = [
    (2000, 1000, 95, 100, 0.95),
    (2000, 1400, 60, 1017, 0.95),
    (10000, 3000, 80, 500, 0.8),
    (500, 480, 40, 30, 0.99),
]


@pytest.mark.parametrize(("N", "screened", "relevant", "run", "t"), RUNS)
def test_irrelevant_run_h0_is_the_run_term_of_calculate_h0(
    N, screened, relevant, run, t
):
    labels = [1] * relevant + [0] * run
    p = buscarpy.irrelevant_run_h0(N, screened, relevant, run, t)
    assert p == pytest.approx(
        buscarpy.calculate_h0(labels, N - screened + relevant + run, t), rel=1e-12
    )


@pytest.mark.parametrize(("N", "screened", "relevant", "run", "t"), RUNS)
def test_adjusted_run_h0_adjusts_p(N, screened, relevant, run, t):
    p = buscarpy.irrelevant_run_h0(N, screened, relevant, run, t)
    K = np.floor(relevant / t + 1 - relevant)
    adjusted = buscarpy.adjusted_run_h0(N, screened, relevant, run, t)
    assert adjusted == pytest.approx(min(1, p / (1 - p ** (1 / K))), rel=1e-12)
    assert adjusted >= p


def test_run_h0_edge_cases():
    assert buscarpy.irrelevant_run_h0(500, 100, 10, 0) == 1
    assert buscarpy.adjusted_run_h0(500, 100, 10, 0) == 1
    assert buscarpy.irrelevant_run_h0(100, 99, 10, 0, 0.5) == 0
    assert buscarpy.adjusted_run_h0(100, 99, 10, 0, 0.5) == 0
    # The example of the adjusted page: 4 relevant records missed under h0
    assert buscarpy.adjusted_run_h0(2000, 1400, 60, 1017) == pytest.approx(
        0.0299234579, rel=1e-8
    )


# ln a(K) / ln alpha from research/erratum, by setting and relevant documents found
SPEEDUPS = {
    0.95: {
        0: 1.0162865569130282,
        20: 1.0744871473609634,
        100: 1.2551458397175077,
        2000: 1.9728848277488007,
    },
    0.9: {
        0: 1.0413926851582251,
        20: 1.2168132685997357,
        100: 1.582007745495255,
        2000: 2.5802069988736247,
    },
    0.99: {
        0: 1.0021606868913215,
        100: 1.021705686457112,
        500: 1.1195828288398806,
        2000: 1.3023882769617958,
    },
}


@pytest.mark.parametrize(
    ("level", "relevant", "speedup"),
    [(level, r, s) for level, by_r in SPEEDUPS.items() for r, s in by_r.items()],
)
def test_speedups_match_the_erratum(level, relevant, speedup):
    assert buscarpy.irrelevant_run_speedup(relevant, level, level) == pytest.approx(
        speedup, rel=1e-9
    )
    assert buscarpy.calculate_h0_speedup(relevant, level, level) == pytest.approx(
        buscarpy.CALCULATE_H0_MULTIPLIER * speedup, rel=1e-9
    )


@pytest.mark.parametrize(("relevant", "t"), [(60, 0.95), (95, 0.95), (400, 0.9)])
def test_speedup_turns_alpha_into_the_adjusted_threshold(relevant, t):
    K = np.floor(relevant / t + 1 - relevant)
    p = 0.05 ** buscarpy.irrelevant_run_speedup(relevant, t, 0.95)
    assert p / (1 - p ** (1 / K)) == pytest.approx(0.05, rel=1e-9)


@pytest.mark.parametrize(
    "call",
    [
        lambda: buscarpy.irrelevant_run_h0(100, 50, 10, 41),
        lambda: buscarpy.irrelevant_run_h0(100, 101, 10, 5),
        lambda: buscarpy.adjusted_run_h0(100, 50, 10, 5, 0),
        lambda: buscarpy.irrelevant_run_speedup(-1),
        lambda: buscarpy.irrelevant_run_speedup(10, 0.95, 1),
    ],
)
def test_run_functions_reject_invalid_arguments(call):
    with pytest.raises(ValueError):
        call()
