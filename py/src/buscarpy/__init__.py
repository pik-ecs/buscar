import math
import warnings
from importlib.metadata import version as _version

import numpy as np
from numpy.typing import ArrayLike
from scipy.optimize import brentq
from scipy.stats import hypergeom, nchypergeom_wallenius

Array = np.ndarray[tuple[int], np.dtype[np.int8]]

__version__ = _version("buscarpy")


def generate_dataset(
    N: int = 20000,
    prevalence: float = 0.01,
    bias: float = 10,
    random_seed: int | None = None,
) -> Array:
    """
    Generate a dataset resembling the kind created through machine learning
    prioritised screening.

    :param N: The number of documents returned by the query
    :type N: int
    :param prevalence: The proportion of those documents which are relevant
    :type prevalence: float
    :param bias: The likelihood of drawing a random relevant document over the
        likelihood of drawing a random irrelevant document. The higher this is,
        the better our ML has worked.
    :type bias: float
    :param random_seed: A random seed. Set this to ensure the same sequence of
        documents is drawn each time the code is run.
    :type random_seed: int|None
    :return: `N` labels in screening order, of which `prevalence`*`N` are 1
        (relevant) and the rest 0 (irrelevant)
    :rtype: np.ndarray

    """
    sample = np.zeros(N, dtype=np.int8)
    n_relevant_docs = round(N * prevalence)
    sample[:n_relevant_docs] = 1
    ps = np.ones(N)
    ps[:n_relevant_docs] = bias
    ps = ps / ps.sum()

    rng = np.random.default_rng(seed=random_seed)
    return rng.choice(sample, sample.shape, replace=False, p=ps)


def _k_hat(r_seen, r_urn: np.ndarray, recall_target: float) -> np.ndarray:
    """
    Return the number of relevant documents each urn population holds under h0.

    Under h0 fewer than `recall_target` of all relevant documents were found,
    so at least floor(r_seen / recall_target) + 1 exist, and all of them except
    those seen before the urn are in the urn or the unscreened documents.

    :param r_seen: Relevant documents seen in total.
    :param r_urn: Relevant documents in each urn.
    """
    return np.floor(r_seen / recall_target + 1 - (r_seen - r_urn))


def _candidate_urns(urns: np.ndarray) -> np.ndarray:
    """
    Return the indices of the urns that can hold the minimum p.

    Extending an urn by an older irrelevant document never raises p, and by
    an older relevant document never lowers it, so the minimum is at an urn
    whose next older document is relevant, or at the full sequence.
    Both rules are proven for bias 1; for bias != 1 they rest on a numerical
    check against every urn, which found no violation beyond 1e-9 relative.

    :param urns: Labels in reverse screening order, so urn i holds the
        first i + 1 entries.
    """
    return np.append(np.flatnonzero(urns[1:] == 1), urns.shape[0] - 1)


def calculate_h0(
    labels_: ArrayLike,
    N: int,
    recall_target: float = 0.95,
    bias: float = 1,
) -> float:
    """
    Calculates a p-score for our null hypothesis h0,
    that we have missed our recall target `recall_target`.

    :param labels_: An ordered sequence of 1s and 0s representing, in the order
        in which they were screened, relevant and irrelevant documents
        respectively.
    :type labels_: list|np.array|pd.Series
    :param N: The total number of documents from which you want to find the
        relevant examples. The size of the haystack.
    :type N: int
    :param recall_target: The proportion of truly relevant documents you want
        to find, defaults to 0.95
    :type recall_target: float
    :param bias: The assumed likelihood of drawing a random relevant document
        over the likelihood of drawing a random irrelevant document. The higher
        this is, the better our ML has worked. When this is different to 1,
        we calculate the p score using biased urns.
    :type bias: float
    :return: a p-score for our null hypothesis.
        We can reject the null hypothesis (and stop screening)
        if p is below 1 - our confidence level.
    :rtype: float

    """
    labels = np.asarray(labels_, dtype=np.int_)

    r_seen = labels.sum()  # how many relevant docs have been seen
    urns = labels[::-1]  # urns of previous 1,2,...,N documents
    urn_sizes = np.arange(urns.shape[0]) + 1  # The sizes of these urns
    r_urn = urns.cumsum()  # relevant documents in each urn
    k_hat = _k_hat(r_seen, r_urn, recall_target)
    # Each urn plus all unscreened documents
    pop_sizes = N - (urns.shape[0] - urn_sizes)
    # Where k_hat exceeds the population, too few documents remain unscreened
    # to hold the documents h0 says we missed, so h0 is rejected outright
    if np.any(k_hat > pop_sizes):
        return 0.0
    candidates = _candidate_urns(urns)
    r_urn = r_urn[candidates]
    pop_sizes = pop_sizes[candidates]
    k_hat = k_hat[candidates]
    urn_sizes = urn_sizes[candidates]
    if bias == 1:
        p = hypergeom.cdf(  # the probability of observing
            r_urn,  # the number of relevant documents in the sample
            pop_sizes,  # In a population made up out of the urn and all remaining docs
            k_hat,  # Where K_hat docs in the population are actually relevant
            urn_sizes,  # After observing this many documents
        )
    else:
        p = nchypergeom_wallenius.cdf(
            r_urn,  # the number of relevant documents in the sample
            pop_sizes,  # In a population made up out of the urn and all remaining docs
            k_hat,  # Where K_hat docs in the population are actually relevant
            urn_sizes,  # After observing this many documents
            # Where we are bias times more likely to pick a random relevant document
            bias,
        )
    return float(p.min())


def _warn_plot_deprecated(plot_function: str) -> None:
    warnings.warn(
        f"The plot argument is deprecated; use buscarpy.plotting.{plot_function}",
        DeprecationWarning,
        stacklevel=3,
    )


def recall_frontier(
    labels_: ArrayLike, N: int, bias: float = 1, plot: bool | None = None
) -> dict:
    """
    Calculates a p-score for our null hypothesis h0,
    that we have missed our recall target `recall_target`,
    across a range of recall_targets.

    :param labels_: An ordered sequence of 1s and 0s representing, in the order
        in which they were screened, relevant and irrelevant documents
        respectively.
    :type labels_: list|np.array|pd.Series
    :param N: The total number of documents from which you want to find the
        relevant examples. The size of the haystack.
    :type N: int
    :param bias: The assumed likelihood of drawing a random relevant document
        over the likelihood of drawing a random irrelevant document. The higher
        this is, the better our ML has worked. When this is different to 1,
        we calculate the p score using biased urns.
    :type bias: float
    :param plot: Deprecated, use `buscarpy.plotting.plot_recall_frontier`.
    :type plot: bool|None
    :return: A dictionary containing a list of recall targets: `recall_target`.
        alongside a list of p-scores: `p`.
    :rtype: dict

    """

    recall_target = 0.99
    p_scores = []
    recall_targets = []
    while recall_target > 0:
        p = calculate_h0(labels_, N, recall_target, bias)
        p_scores.append(p)
        recall_targets.append(recall_target)
        recall_target -= 0.005
        if p < 0.01:
            break

    result = {"recall_target": recall_targets, "p": p_scores}
    if plot is not None:
        _warn_plot_deprecated("plot_recall_frontier")
        if plot:
            from buscarpy.plotting import plot_recall_frontier

            plot_recall_frontier(result)
    return result


def retrospective_h0(
    labels_: ArrayLike,
    N: int,
    recall_target: float = 0.95,
    bias: float = 1,
    batch_size: int = 1000,
    confidence_level: float = 0.95,
    plot: bool | None = None,
) -> dict:
    """
    Calculates a p-score for our null hypothesis h0,
    that we have missed our recall target `recall_target`,
    every `batch_size` documents

    :param labels_: An ordered sequence of 1s and 0s representing, in the order
        in which they were screened, relevant and irrelevant documents
        respectively.
    :type labels_: list|np.array|pd.Series
    :param N: The total number of documents from which you want to find the
        relevant examples. The size of the haystack.
    :type N: int
    :param recall_target: The proportion of truly relevant documents you want
        to find, defaults to 0.95
    :type recall_target: float
    :param bias: The assumed likelihood of drawing a random relevant document
        over the likelihood of drawing a random irrelevant document. The higher
        this is, the better our ML has worked. When this is different to 1,
        we calculate the p score using biased urns.
    :type bias: float
    :param batch_size: The size of the batches for which we will calculate our
        stopping criteria. Smaller batches = greater granularity = more
        computation time.
    :type batch_size: int
    :param confidence_level: The score will be calculated until p is smaller
        than 1-`confidence_level`
    :type batch_size: int
    :param plot: Deprecated, use `buscarpy.plotting.plot_retrospective_h0`.
    :type plot: bool|None
    :return: A dictionary containing a list of batch sizes: `batch_sizes`.
        alongside a list of p-scores: `p`.
    :rtype: dict

    """

    labels = np.asarray(labels_, dtype=np.int_)

    batch_sizes = np.arange(labels.shape[0])[batch_size::batch_size]
    batch_sizes = np.append(batch_sizes, labels.shape[0])

    batch_ps = []

    for n_seen_batch in batch_sizes:
        batch_labels = labels[:n_seen_batch]
        p_h0 = calculate_h0(batch_labels, N=N, recall_target=recall_target, bias=bias)
        batch_ps.append(p_h0)

        if p_h0 < (1.0 - confidence_level):
            break

    batch_ps = np.array(batch_ps)
    batch_sizes = batch_sizes[: batch_ps.shape[0]]

    result = {"batch_sizes": batch_sizes, "p": batch_ps}
    if plot is not None:
        _warn_plot_deprecated("plot_retrospective_h0")
        if plot:
            from buscarpy.plotting import plot_retrospective_h0

            plot_retrospective_h0(labels, result)
    return result


CALCULATE_H0_MULTIPLIER = 1.14
"""Multiplier on `irrelevant_run_speedup` for the speed-up `calculate_h0` assumes.

Provisional: the largest value computed for target recalls and confidence levels
of 90%, 95% and 99%, in reviews with up to 300 relevant records.
"""


def _missed_under_h0(relevant: int, recall_target: float) -> int:
    """Fewest relevant documents left unfound that would put recall below the target."""
    return math.floor(relevant / recall_target + 1 - relevant)


def _check_counts(N: int, screened: int, relevant: int, run: int) -> None:
    for name, value, low, high in (
        ("N", N, 1, math.inf),
        ("screened", screened, 0, N),
        ("relevant", relevant, 0, screened),
        ("run", run, 0, screened - relevant),
    ):
        if int(value) != value or not low <= value <= high:
            raise ValueError(
                f"{name} must be an integer from {low} to {high}; got {value}"
            )


def _check_share(name: str, value: float, upper_included: bool) -> None:
    if not (0 < value < 1 or (upper_included and value == 1)):
        bound = "]" if upper_included else ")"
        raise ValueError(f"{name} must be in (0, 1{bound}; got {value}")


def irrelevant_run_h0(
    N: int, screened: int, relevant: int, run: int, recall_target: float = 0.95
) -> float:
    """
    Calculates p for h0 with the gap test, from the run of irrelevant documents
    screened since the last relevant one.

    The run is tested as a sample drawn from itself and the unscreened documents,
    as in the buscar web calculator. It is the term of `calculate_h0` for the urn
    holding the run, so its p is never below that of `calculate_h0`.

    :param N: The total number of documents, including those not yet screened.
    :param screened: The number of documents screened so far.
    :param relevant: The number of relevant documents found so far.
    :param run: The number of irrelevant documents screened since the last
        relevant one.
    :param recall_target: The proportion of relevant documents to be found.
    :return: p, which is 0 when too few documents are unscreened or in the run
        to hold the relevant documents h0 says were missed.
    """
    _check_share("recall_target", recall_target, upper_included=True)
    _check_counts(N, screened, relevant, run)
    k_hat = _missed_under_h0(relevant, recall_target)
    population = N - screened + run
    if k_hat > population:
        return 0.0
    return float(hypergeom.cdf(0, population, k_hat, run))


def adjusted_run_h0(
    N: int, screened: int, relevant: int, run: int, recall_target: float = 0.95
) -> float:
    """
    Calculates the adjusted criterion's p, p / (1 - p^(1/K)) capped at 1, with p
    from `irrelevant_run_h0` and K the relevant documents missed under h0.

    Screening can stop once it is below 1 - the confidence level; the page at
    https://pik-ecs.github.io/buscar/adjusted/ explains the adjustment and the
    condition it needs.
    Takes the arguments of `irrelevant_run_h0`.
    """
    p = irrelevant_run_h0(N, screened, relevant, run, recall_target)
    if p in (0.0, 1.0):
        return p
    k_hat = _missed_under_h0(relevant, recall_target)
    return min(1.0, p / -math.expm1(math.log(p) / k_hat))


def _adjusted_threshold(k_hat: int, alpha: float) -> float:
    """The p at which `adjusted_run_h0` is alpha: a in a = alpha (1 - a^(1/K))."""
    return brentq(
        lambda a: a - alpha * (1 - a ** (1 / k_hat)),
        1e-300,
        alpha,
        xtol=1e-300,
        rtol=1e-15,
    )


def irrelevant_run_speedup(
    relevant: int, recall_target: float = 0.95, confidence_level: float = 0.95
) -> float:
    """
    Calculates the speed-up over random screening that `irrelevant_run_h0`,
    tested at 1 - `confidence_level`, assumes after `relevant` relevant documents
    have been found.

    The test keeps its confidence level if, until the target is reached, each
    document screened is at least this many times as likely to be relevant as a
    document drawn at random from those not yet screened.
    https://pik-ecs.github.io/buscar/adjusted/ explains the speed-up.

    :param relevant: The number of relevant documents found so far.
    :param recall_target: The proportion of relevant documents to be found.
    :param confidence_level: The confidence level of the test.
    :return: The speed-up, at least 1.
    """
    _check_share("recall_target", recall_target, upper_included=True)
    _check_share("confidence_level", confidence_level, upper_included=False)
    if int(relevant) != relevant or relevant < 0:
        raise ValueError(f"relevant must be a non-negative integer; got {relevant}")
    alpha = round(1 - confidence_level, 10)
    a = _adjusted_threshold(_missed_under_h0(relevant, recall_target), alpha)
    return max(1.0, math.log(a) / math.log(alpha))


def calculate_h0_speedup(
    relevant: int, recall_target: float = 0.95, confidence_level: float = 0.95
) -> float:
    """
    Calculates the speed-up over random screening that `calculate_h0` assumes,
    provisionally `irrelevant_run_speedup` times `CALCULATE_H0_MULTIPLIER`.

    Takes the arguments of `irrelevant_run_speedup`.
    """
    return CALCULATE_H0_MULTIPLIER * irrelevant_run_speedup(
        relevant, recall_target, confidence_level
    )
