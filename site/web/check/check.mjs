// Logic of the check page: input validation, the gap test on the run of irrelevant records
// with the original or the adjusted criterion's p, the speed-up over random screening each
// assumes, and the sentences that report them.
import { adjustedRunH0, irrelevantRunH0, irrelevantRunSpeedup } from "../buscar/index.mjs";

export const CITATION =
  "Callaghan, M. W. and Müller-Hansen, F. (2020). " +
  "Statistical stopping criteria for automated screening in systematic reviews. " +
  "Systematic Reviews 9, 273. https://doi.org/10.1186/s13643-020-01521-4";

/**
 * @typedef {object} Inputs
 * @property {number} N Records to be screened in total.
 * @property {number} screened Records screened so far.
 * @property {number} relevant Relevant records found so far.
 * @property {number} run Irrelevant records screened since the last relevant one.
 * @property {number} tau Recall target in percent.
 * @property {number} conf Confidence level in percent.
 */

export const FIELDS = /** @type {const} */ (["N", "screened", "relevant", "run", "tau", "conf"]);

export const fmt = (x) => x.toLocaleString("en-GB", { maximumFractionDigits: 6 });

/**
 * Reads the inputs from form values, with NaN for empty or non-numeric values.
 * @param {Record<string, string>} values
 * @returns {Inputs}
 */
export function parse(values) {
  const num = (s) => (s === undefined || String(s).trim() === "" ? Number.NaN : Number(s));
  return /** @type {Inputs} */ (Object.fromEntries(FIELDS.map((f) => [f, num(values[f])])));
}

/**
 * Checks each input, and the counts against each other.
 * A count is checked against another only when the other is valid.
 * @param {Inputs} v
 * @returns {Partial<Record<keyof Inputs, string>>} A message for each invalid input.
 */
export function validate(v) {
  /** @type {Partial<Record<keyof Inputs, string>>} */
  const errors = {};
  const count = (name, min, max, tooMany) => {
    const x = v[name];
    if (Number.isNaN(x)) errors[name] = "Enter a number.";
    else if (!Number.isInteger(x) || x < min) errors[name] = `Enter a whole number from ${min} up.`;
    else if (max !== undefined && x > max) errors[name] = tooMany;
  };
  count("N", 1);
  count("screened", 0, errors.N ? undefined : v.N, `There are ${fmt(v.N)} records in total.`);
  count(
    "relevant",
    0,
    errors.screened ? undefined : v.screened,
    `Only ${fmt(v.screened)} records have been screened.`,
  );
  count(
    "run",
    0,
    errors.screened || errors.relevant ? undefined : v.screened - v.relevant,
    `Only ${fmt(v.screened - v.relevant)} screened records are irrelevant.`,
  );
  const percent = (name, ok, message) => {
    if (Number.isNaN(v[name])) errors[name] = "Enter a number.";
    else if (!ok(v[name])) errors[name] = message;
  };
  percent("tau", (x) => x > 0 && x <= 100, "Enter a target above 0% and up to 100%.");
  percent("conf", (x) => x > 0 && x < 100, "Enter a level above 0% and below 100%.");
  return errors;
}

/** Significance level for a confidence level in percent, without floating-point noise. */
export const alphaOf = (conf) => Number((1 - conf / 100).toFixed(10));

/** Name of the criterion's p: "p" for the original criterion, "adjusted p" for the adjusted one. */
export const pName = (test) => (test === "adjusted" ? "adjusted p" : "p");

/**
 * The criterion's p at a recall target, as a share: `irrelevantRunH0` for the original
 * criterion, and `adjustedRunH0` for the adjusted one.
 * @param {Inputs} v
 * @param {number} recallTarget
 * @param {"original" | "adjusted"} test
 */
export const pAt = (v, recallTarget, test) =>
  (test === "adjusted" ? adjustedRunH0 : irrelevantRunH0)(
    v.N,
    v.screened,
    v.relevant,
    v.run,
    recallTarget,
  );

/**
 * Fewest relevant records left unfound that would put recall below the target,
 * computed as `irrelevantRunH0` does.
 */
export const missedUnderH0 = (relevant, recallTarget) =>
  Math.floor(relevant / recallTarget + 1 - relevant);

/**
 * The test on the run of irrelevant records for valid inputs.
 * @param {Inputs} v
 * @param {"original" | "adjusted"} [test]
 */
export function runTest(v, test = "original") {
  const recallTarget = v.tau / 100;
  const missed = missedUnderH0(v.relevant, recallTarget);
  const population = v.N - v.screened + v.run;
  const raw = irrelevantRunH0(v.N, v.screened, v.relevant, v.run, recallTarget);
  const p = pAt(v, recallTarget, test);
  const alpha = alphaOf(v.conf);
  return { p, raw, alpha, stop: p < alpha, missed, population };
}

/**
 * Number of further records that, all irrelevant, would bring the criterion's p below alpha.
 * Returns 0 when it is below alpha already.
 * @param {Inputs} v
 * @param {"original" | "adjusted"} [test]
 */
export function furtherRecords(v, test = "original") {
  const { alpha } = runTest(v, test);
  const p = (x) => pAt({ ...v, screened: v.screened + x, run: v.run + x }, v.tau / 100, test);
  if (p(0) < alpha) return 0;
  // p falls as the run grows and is 0 once every record is screened.
  let lo = 0;
  let hi = v.N - v.screened;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (p(mid) < alpha) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** p as text: "p = 0.564", "p = 0.0123", "p < 0.001" or "p = 0", with `name` in place of "p". */
export function pText(p, name = "p") {
  if (p === 0) return `${name} = 0`;
  if (p < 0.001) return `${name} < 0.001`;
  return `${name} = ${Number(p.toPrecision(3))}`;
}

/** p as a value for display: "0.564", "< 0.001" or "0". */
export const pValue = (p) => pText(p).replace(/^p = /, "").replace(/^p /, "");

/**
 * The verdict on the recall target set in advance, for valid inputs.
 * @param {Inputs} v
 * @param {"original" | "adjusted"} [test]
 */
export function verdictSentence(v, test = "original") {
  const { p, alpha, stop } = runTest(v, test);
  const h0 = `the null hypothesis that recall is below ${fmt(v.tau)}%`;
  const level = `at a ${fmt(v.conf)}% confidence level`;
  const name = pName(test);
  return stop
    ? `Screening can stop. With ${pText(p, name)}, below ${fmt(alpha)}, ${h0} is rejected ${level}.`
    : `Screening should continue. With ${pText(p, name)}, not below ${fmt(alpha)}, ${h0} cannot be rejected ${level}.`;
}

/**
 * Sentence on how the adjusted criterion adjusts p, for valid inputs.
 * @param {Inputs} v
 */
export function adjustmentSentence(v) {
  const { p, raw, alpha, missed } = runTest(v, "adjusted");
  return (
    `Each relevant record found starts a new run of irrelevant records, ` +
    `and each run is a further chance to stop below the target. ` +
    `The adjusted criterion raises p to p / (1 − p^(1/${fmt(missed)})), capped at 1, ` +
    `where ${fmt(missed)} is the number of relevant records missed under the null hypothesis, ` +
    `which turns ${pText(raw)} into ${pText(p, "adjusted p")}. ` +
    `With the adjusted p tested at ${fmt(alpha)}, the chances that the runs of a screening stop ` +
    `below the target sum to at most ${fmt(alpha)}.`
  );
}

/**
 * Speed-up over random screening that the criterion assumes, for valid inputs:
 * `irrelevantRunSpeedup` at the relevant records found for the original criterion,
 * and 1 for the adjusted one.
 * @param {Inputs} v
 * @param {"original" | "adjusted"} [test]
 */
export const speedup = (v, test = "original") =>
  test === "adjusted" ? 1 : irrelevantRunSpeedup(v.relevant, v.tau / 100, v.conf / 100);

/** A speed-up as text with two decimals and a times sign: "1.26×". */
export const speedupText = (x) => `${x.toFixed(2)}×`;

/**
 * Sentence on the condition under which the criterion stops below the target with a chance
 * of at most alpha, for valid inputs, in the present tense or, with `past`, in the past tense.
 * @param {Inputs} v
 * @param {"original" | "adjusted"} [test]
 * @param {boolean} [past]
 */
export function conditionSentence(v, test = "original", past = false) {
  const was = past ? "was" : "is";
  const likely =
    test === "adjusted" ? "as likely" : `${speedup(v, test).toFixed(2)} times as likely`;
  return (
    `The test stops below the target recall with a chance of at most ${fmt(alphaOf(v.conf))} ` +
    `if, until ${fmt(v.tau)}% recall ${was} reached, each record screened ${was} at least ${likely} ` +
    `to be relevant as a record drawn at random from those not yet screened.`
  );
}

/**
 * Sentence on what p measures, for valid inputs.
 * @param {Inputs} v
 */
export function urnSentence(v) {
  const { missed, population } = runTest(v);
  const total = v.relevant + missed;
  const short =
    `Under the null hypothesis, at least ${fmt(missed)} relevant record${missed === 1 ? " is" : "s are"} missed, ` +
    `giving a recall of ${fmt(v.relevant)} of ${fmt(total)}, below ${fmt(v.tau)}%.`;
  if (missed > population) {
    return (
      `${short} Only ${fmt(population)} records are unscreened or in the run since the last relevant one, ` +
      `too few to hold them, so p is 0.`
    );
  }
  if (v.run === 0) {
    return `${short} The last screened record was relevant, so the run of irrelevant records is empty and p is 1.`;
  }
  return (
    `${short} p is the probability that a random sample of ${fmt(v.run)} records, drawn without replacement ` +
    `from ${fmt(population)} records, contains none of them (hypergeometric distribution). ` +
    `The sample is the run of irrelevant records since the last relevant one, ` +
    `and the ${fmt(population)} records are the run and the ${fmt(v.N - v.screened)} records not yet screened.`
  );
}

/**
 * A sentence for the methods section of a review, for valid inputs.
 * With `source`, it ends with the calculator's version and the address of the page
 * with the inputs.
 * @param {Inputs} v
 * @param {"original" | "adjusted"} [test]
 * @param {{ version: string, url: string } | null} [source]
 */
export function methodsSentence(v, test = "original", source = null) {
  const { p, stop, missed } = runTest(v, test);
  const adjusted =
    test === "adjusted"
      ? `Because each relevant record found starts a new run, we adjusted p to ` +
        `p / (1 − p^(1/${fmt(missed)})), capped at 1, ` +
        `for the ${fmt(missed)} relevant record${missed === 1 ? "" : "s"} missed under the null hypothesis. `
      : "";
  return (
    `After screening ${fmt(v.screened)} of ${fmt(v.N)} records, ` +
    `the last ${fmt(v.run)} of them irrelevant, we tested whether we had missed our recall target ` +
    `with the buscar stopping criterion (Callaghan and Müller-Hansen 2020), ` +
    `applied to the irrelevant records screened since the last relevant one. ` +
    adjusted +
    `With ${pText(p, pName(test))}, we ${stop ? "rejected" : "could not reject"} the null hypothesis ` +
    `that recall was below ${fmt(v.tau)}%, at a confidence level of ${fmt(v.conf)}%. ` +
    conditionSentence(v, test, true) +
    (source
      ? ` We computed ${pName(test)} with version ${source.version} of the buscar calculator ` +
        `(${source.url}).`
      : "")
  );
}

/** Lowest recall target in percent shown on the curve: 80, or lower to keep the target in view. */
export const curveStart = (tau) => Math.max(0, Math.min(80, Math.floor((tau - 5) / 10) * 10));

/**
 * The criterion's p for recall targets from `from` to 100% in steps of 0.1%, with the same counts.
 * @param {Inputs} v
 * @param {number} from
 * @param {"original" | "adjusted"} [test]
 * @returns {[number, number][]} Recall target in percent and p.
 */
export function pCurve(v, from, test = "original") {
  const out = [];
  for (let i = Math.max(1, Math.round(from * 10)); i <= 1000; i++) {
    out.push([i / 10, pAt(v, i / 1000, test)]);
  }
  return out;
}
