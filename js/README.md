# buscar

The buscar stopping criterion for prioritised screening in systematic reviews
(Callaghan & Müller-Hansen 2020), in JavaScript with no dependencies.
It computes a p-value for the hypothesis h0 that screening has missed its recall target.
Screening can stop once p is below 1 minus the confidence level.

The functions follow the Python package [buscarpy](https://github.com/pik-ecs/buscar/tree/main/py)
for bias 1 and take the same arguments, with names in camelCase.
The package is not published to npm yet.
The site in this repository imports it through the link `site/web/buscar`.

## Usage

```js
import {
  adjustedRunH0,
  calculateH0,
  calculateH0Speedup,
  irrelevantRunH0,
  irrelevantRunSpeedup,
  recallFrontier,
} from "buscar";

// 1 for a relevant record and 0 for an irrelevant one, in screening order:
// 60 relevant records among the first 400, then 1,000 irrelevant ones.
const labels = [
  ...Array.from({ length: 400 }, (_, i) => (i % 20 < 3 ? 1 : 0)),
  ...Array(1000).fill(0),
];

// 1,400 of 2,000 records screened, with a recall target of 95%.
calculateH0(labels, 2000, 0.95); // 0.0188, below 0.05, so screening can stop

// The gap test, on the run of irrelevant records, from counts:
// 60 relevant records found and 1,017 irrelevant records since the last one.
irrelevantRunH0(2000, 1400, 60, 1017, 0.95); // 0.0188

// The adjusted criterion adjusts p for the 4 relevant records missed under h0.
adjustedRunH0(2000, 1400, 60, 1017, 0.95); // 0.0299, below 0.05, so screening can stop

// Speed-up over random screening that each test at 95% confidence assumes
// after 60 relevant records have been found; the second is provisional.
irrelevantRunSpeedup(60, 0.95, 0.95); // 1.18
calculateH0Speedup(60, 0.95, 0.95); // 1.34

// p for recall targets from 0.99 downwards, until p is below 0.01.
recallFrontier(labels, 2000); // { recallTarget: [0.99, 0.985, ...], p: [...] }
```

## Functions

| Function | buscarpy | Returns |
| --- | --- | --- |
| `calculateH0(labels, N, recallTarget = 0.95, bias = 1)` | `calculate_h0` | p |
| `recallFrontier(labels, N, bias = 1)` | `recall_frontier` | `{ recallTarget, p }` |
| `retrospectiveH0(labels, N, recallTarget = 0.95, bias = 1, batchSize = 1000, confidenceLevel = 0.95)` | `retrospective_h0` | `{ batchSizes, p }` |
| `irrelevantRunH0(N, screened, relevant, run, recallTarget = 0.95)` | `irrelevant_run_h0` | p |
| `adjustedRunH0(N, screened, relevant, run, recallTarget = 0.95)` | `adjusted_run_h0` | adjusted p |
| `irrelevantRunSpeedup(relevant, recallTarget = 0.95, confidenceLevel = 0.95)` | `irrelevant_run_speedup` | speed-up |
| `calculateH0Speedup(relevant, recallTarget = 0.95, confidenceLevel = 0.95)` | `calculate_h0_speedup` | speed-up |

`labels` is an array or typed array of 0s and 1s, or of booleans, in screening order.
`N` is the number of records to be screened in total, including those not yet screened.

`calculateH0` takes the lowest p over the last 1, 2, … n screened records,
each tested as a sample drawn from itself and the unscreened records.
`irrelevantRunH0` is the gap test: it tests only the run of irrelevant records since the last relevant one,
as the buscar web calculator does, so its p is never below that of `calculateH0`.

`adjustedRunH0` gives the adjusted p of the adjusted criterion, p / (1 − p^(1/K)) capped at 1,
with p from `irrelevantRunH0` and K the number of relevant records missed under h0.
Screening can stop when the adjusted p is below α, which is 1 minus the confidence level.
Each relevant record found starts a new run, and each run is a further chance to stop below the target.
Tested at α without the adjustment, these chances add up over the runs of a screening
when the records ranked last are close to random.
With the adjustment, the chances form a geometric series that sums to at most α,
provided each record screened is at least as likely to be relevant as a record drawn at random from those not yet screened.
The adjustment grows with K: p = 0.0188 becomes 0.0192 for K = 1, 0.0299 for K = 4 and 0.260 for K = 53.

`irrelevantRunSpeedup` and `calculateH0Speedup` state what the unadjusted tests assume.
The gap test at α stops below the target with a chance of at most α
if, until the target is reached, each record screened is at least `irrelevantRunSpeedup` times as likely to be relevant
as a record drawn at random from those not yet screened.
That speed-up is ln a(K) / ln α, at least 1, where a(K) solves a = α(1 − a^(1/K)) and is the threshold of the adjusted criterion on the unadjusted p.
It rises with the relevant records found, because K does.
`calculateH0Speedup` is the same factor times `CALCULATE_H0_MULTIPLIER`, 1.14, for the full criterion of `calculateH0`.
`irrelevantRunSpeedup` follows from a proof for every review size and schedule of checks.
`calculateH0Speedup` is provisional: the multiplier is the largest value computed for target recalls and confidence levels of 90%, 95% and 99%, with up to 300 relevant records.

A `bias` other than 1 throws a `RangeError`.
buscarpy computes those values with the Wallenius noncentral hypergeometric distribution,
which this package does not implement.

When fewer records remain unscreened than the relevant records h0 says were missed,
h0 is impossible and the functions return p = 0.
buscarpy 0.0.2 returns NaN in that case, and later versions return 0.

## Tests

`node --test test/buscar.test.mjs` compares the functions with buscarpy
on the values in `spec/conformance.json` at the repository root,
which `mise run conformance` writes from buscarpy in `py/`.

## Reference

Callaghan, M. W. and Müller-Hansen, F. (2020).
Statistical stopping criteria for automated screening in systematic reviews.
*Systematic Reviews* 9, 273.
https://doi.org/10.1186/s13643-020-01521-4
