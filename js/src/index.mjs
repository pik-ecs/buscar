// The buscar stopping criterion for prioritised screening (Callaghan & Müller-Hansen 2020).
// The functions follow buscarpy for bias = 1; test/conformance.json holds buscarpy's values.
import { hypergeomLogcdf } from "./hypergeom.mjs";

/**
 * Screening decisions in the order the records were screened:
 * 1 or true for a relevant record, 0 or false for an irrelevant one.
 *
 * @typedef {ArrayLike<number | boolean>} Labels
 */

/** @param {number} bias */
function checkBias(bias) {
  if (bias !== 1) {
    throw new RangeError(
      `bias must be 1; the biased-urn criterion (bias ${bias}) is only in buscarpy`,
    );
  }
}

/** @param {number} recallTarget */
function checkRecallTarget(recallTarget) {
  if (!(recallTarget > 0 && recallTarget <= 1)) {
    throw new RangeError(`recallTarget must be in (0, 1]; got ${recallTarget}`);
  }
}

/** @param {number} confidenceLevel */
function checkConfidenceLevel(confidenceLevel) {
  if (!(confidenceLevel > 0 && confidenceLevel < 1)) {
    throw new RangeError(`confidenceLevel must be in (0, 1); got ${confidenceLevel}`);
  }
}

/**
 * Fewest relevant records left unfound that would put recall below the target.
 * @param {number} relevant
 * @param {number} recallTarget
 */
const missedUnderH0 = (relevant, recallTarget) =>
  Math.floor(relevant / recallTarget + 1 - relevant);

/**
 * @param {string} name
 * @param {number} value
 * @param {number} min
 * @param {number} max
 */
function checkCount(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}; got ${value}`);
  }
}

/**
 * @param {Labels} labels
 * @param {number} N
 * @returns {Uint8Array}
 */
function toLabels(labels, N) {
  const out = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) {
    const v = Number(labels[i]);
    if (v !== 0 && v !== 1) {
      throw new TypeError(`labels must be 0, 1, false or true; got ${labels[i]} at index ${i}`);
    }
    out[i] = v;
  }
  if (out.length === 0) throw new RangeError("labels must hold at least one screened record");
  checkCount("N", N, out.length, Number.MAX_SAFE_INTEGER);
  return out;
}

/**
 * Minimum p over the urns made of the last screened records.
 *
 * Each urn is tested as a sample drawn from itself plus the unscreened records.
 * An urn is only evaluated where its next older record is relevant, or where it
 * holds the whole sequence, since extending an urn over an older irrelevant
 * record never raises p and over an older relevant record never lowers it.
 * Where an urn's population is smaller than the number of relevant records h0
 * puts in it, h0 is impossible and p is 0.
 *
 * @param {Uint8Array} labels
 * @param {number} N
 * @param {number} recallTarget
 * @returns {number}
 */
function h0(labels, N, recallTarget) {
  const n = labels.length;
  let rSeen = 0;
  for (let i = 0; i < n; i++) rSeen += labels[i];
  let rUrn = 0;
  let best = Infinity;
  for (let size = 1; size <= n; size++) {
    rUrn += labels[n - size];
    const kHat = Math.floor(rSeen / recallTarget + 1 - (rSeen - rUrn));
    const population = N - (n - size);
    if (kHat > population) return 0;
    if (size === n || labels[n - size - 1] === 1) {
      best = Math.min(best, Math.exp(hypergeomLogcdf(rUrn, population, kHat, size)));
    }
  }
  return best;
}

/**
 * p-value for h0, the hypothesis that the recall target has been missed.
 *
 * Mirrors `buscarpy.calculate_h0`. Screening can stop once p is below
 * 1 - the confidence level.
 *
 * @param {Labels} labels Screening decisions so far, in screening order.
 * @param {number} N Number of records to be screened in total, including those not yet screened.
 * @param {number} [recallTarget=0.95] Share of relevant records to be found.
 * @param {number} [bias=1] Only 1 is supported.
 * @returns {number}
 */
export function calculateH0(labels, N, recallTarget = 0.95, bias = 1) {
  checkBias(bias);
  checkRecallTarget(recallTarget);
  return h0(toLabels(labels, N), N, recallTarget);
}

/**
 * p-values for h0 over recall targets from 0.99 downwards in steps of 0.005,
 * up to and including the first target with p below 0.01.
 *
 * Mirrors `buscarpy.recall_frontier`, with the keys in camelCase.
 *
 * @param {Labels} labels Screening decisions so far, in screening order.
 * @param {number} N Number of records to be screened in total.
 * @param {number} [bias=1] Only 1 is supported.
 * @returns {{recallTarget: number[], p: number[]}}
 */
export function recallFrontier(labels, N, bias = 1) {
  checkBias(bias);
  const l = toLabels(labels, N);
  const recallTarget = [];
  const p = [];
  let target = 0.99;
  while (target > 0) {
    const pTarget = h0(l, N, target);
    p.push(pTarget);
    recallTarget.push(target);
    target -= 0.005;
    if (pTarget < 0.01) break;
  }
  return { recallTarget, p };
}

/**
 * p-values for h0 after every `batchSize` records and after the last record,
 * up to and including the first p below 1 - `confidenceLevel`.
 *
 * Mirrors `buscarpy.retrospective_h0`, with the keys in camelCase.
 *
 * @param {Labels} labels Screening decisions, in screening order.
 * @param {number} N Number of records to be screened in total.
 * @param {number} [recallTarget=0.95] Share of relevant records to be found.
 * @param {number} [bias=1] Only 1 is supported.
 * @param {number} [batchSize=1000] Records screened between tests.
 * @param {number} [confidenceLevel=0.95] Confidence level at which testing stops.
 * @returns {{batchSizes: number[], p: number[]}}
 */
export function retrospectiveH0(
  labels,
  N,
  recallTarget = 0.95,
  bias = 1,
  batchSize = 1000,
  confidenceLevel = 0.95,
) {
  checkBias(bias);
  checkRecallTarget(recallTarget);
  checkCount("batchSize", batchSize, 1, Number.MAX_SAFE_INTEGER);
  const l = toLabels(labels, N);
  const batchSizes = [];
  for (let b = batchSize; b < l.length; b += batchSize) batchSizes.push(b);
  batchSizes.push(l.length);
  const p = [];
  for (const b of batchSizes) {
    const pBatch = h0(l.subarray(0, b), N, recallTarget);
    p.push(pBatch);
    if (pBatch < 1 - confidenceLevel) break;
  }
  return { batchSizes: batchSizes.slice(0, p.length), p };
}

/**
 * p-value for h0 from the run of irrelevant records at the end of screening.
 *
 * This is the test of the buscar web calculator: the run is treated as a sample
 * drawn from itself plus the unscreened records. It is the term of
 * `calculateH0` for the urn holding the run, so it is never below
 * `calculateH0` for the same screening.
 *
 * @param {number} N Number of records to be screened in total.
 * @param {number} screened Number of records screened so far.
 * @param {number} relevant Number of relevant records found so far.
 * @param {number} run Number of irrelevant records screened since the last relevant one.
 * @param {number} [recallTarget=0.95] Share of relevant records to be found.
 * @returns {number}
 */
export function irrelevantRunH0(N, screened, relevant, run, recallTarget = 0.95) {
  checkRecallTarget(recallTarget);
  checkCount("N", N, 1, Number.MAX_SAFE_INTEGER);
  checkCount("screened", screened, 0, N);
  checkCount("relevant", relevant, 0, screened);
  checkCount("run", run, 0, screened - relevant);
  const kHat = missedUnderH0(relevant, recallTarget);
  const population = N - screened + run;
  if (kHat > population) return 0;
  return Math.exp(hypergeomLogcdf(0, population, kHat, run));
}

/**
 * p-value for h0 from the run of irrelevant records at the end of screening,
 * adjusted for the runs a screening tests.
 *
 * Each relevant record found starts a new run, and each run is a further chance to
 * stop below the recall target. The adjusted p is p / (1 - p^(1/K)), capped at 1,
 * with p from `irrelevantRunH0` and K the number of relevant records missed under h0.
 * Screening can stop once it is below 1 - the confidence level, and the chance of
 * stopping below the target is then at most 1 - the confidence level, provided each
 * record screened is at least as likely to be relevant as a record drawn at random
 * from those not yet screened.
 *
 * @param {number} N Number of records to be screened in total.
 * @param {number} screened Number of records screened so far.
 * @param {number} relevant Number of relevant records found so far.
 * @param {number} run Number of irrelevant records screened since the last relevant one.
 * @param {number} [recallTarget=0.95] Share of relevant records to be found.
 * @returns {number}
 */
export function adjustedRunH0(N, screened, relevant, run, recallTarget = 0.95) {
  const p = irrelevantRunH0(N, screened, relevant, run, recallTarget);
  if (p === 0 || p === 1) return p;
  const kHat = missedUnderH0(relevant, recallTarget);
  // 1 - p^(1/K), computed as -expm1(log(p) / K) to keep its digits when p^(1/K) is near 1.
  return Math.min(1, p / -Math.expm1(Math.log(p) / kHat));
}

/**
 * Multiplier on `irrelevantRunSpeedup` that gives the speed-up `calculateH0` assumes.
 * Provisional: the largest value computed for target recalls and confidence levels of
 * 90%, 95% and 99%, in reviews with up to 300 relevant records.
 */
export const CALCULATE_H0_MULTIPLIER = 1.14;

/**
 * a(K), the solution of a = alpha (1 - a^(1/K)): the threshold below which `adjustedRunH0`
 * is below alpha, as a threshold on the unadjusted p.
 *
 * @param {number} K Relevant records missed under h0.
 * @param {number} alpha
 */
function adjustedThreshold(K, alpha) {
  // Bisection on x = log a, where e^x - alpha (1 - e^(x/K)) rises from -alpha to above 0 at log alpha.
  let lo = Math.log(alpha) - 745;
  let hi = Math.log(alpha);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (Math.exp(mid) + alpha * Math.expm1(mid / K) < 0) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}

/**
 * Speed-up over random screening that `irrelevantRunH0`, tested at 1 - `confidenceLevel`,
 * assumes after `relevant` relevant records have been found. Provisional.
 *
 * The test stops below the recall target with a chance of at most 1 - the confidence level
 * if, until the target is reached, each record screened is at least this many times as
 * likely to be relevant as a record drawn at random from those not yet screened.
 * The speed-up is ln a(K) / ln alpha, at least 1, with a(K) the threshold of `adjustedRunH0`
 * and K the relevant records missed under h0. It does not fall as more relevant records are found.
 *
 * @param {number} relevant Number of relevant records found so far.
 * @param {number} [recallTarget=0.95] Share of relevant records to be found.
 * @param {number} [confidenceLevel=0.95] Confidence level of the test.
 * @returns {number}
 */
export function irrelevantRunSpeedup(relevant, recallTarget = 0.95, confidenceLevel = 0.95) {
  checkRecallTarget(recallTarget);
  checkConfidenceLevel(confidenceLevel);
  checkCount("relevant", relevant, 0, Number.MAX_SAFE_INTEGER);
  const alpha = Number((1 - confidenceLevel).toFixed(10));
  const a = adjustedThreshold(missedUnderH0(relevant, recallTarget), alpha);
  return Math.max(1, Math.log(a) / Math.log(alpha));
}

/**
 * Speed-up over random screening that `calculateH0`, tested at 1 - `confidenceLevel`,
 * assumes after `relevant` relevant records have been found. Provisional.
 *
 * It is `irrelevantRunSpeedup` times `CALCULATE_H0_MULTIPLIER`, and has the same meaning.
 *
 * @param {number} relevant Number of relevant records found so far.
 * @param {number} [recallTarget=0.95] Share of relevant records to be found.
 * @param {number} [confidenceLevel=0.95] Confidence level of the test.
 * @returns {number}
 */
export function calculateH0Speedup(relevant, recallTarget = 0.95, confidenceLevel = 0.95) {
  return CALCULATE_H0_MULTIPLIER * irrelevantRunSpeedup(relevant, recallTarget, confidenceLevel);
}
