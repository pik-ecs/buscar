// Logic of the stopping game: the screening orders of Repke et al. (2026), the rounds of a game,
// and the outcome of a stop chosen by the player against buscar's stop on the same order.
import { calculateH0Speedup } from "../buscar/index.mjs";
import { defaultStep, makeRng, stopPoint, targetCount } from "../plan/sim.mjs";

/**
 * @typedef {object} Order
 * @property {string} dataset File name of the dataset in the Zenodo record, without extension.
 * @property {string} name Display name of the dataset.
 * @property {number} run Repeat of the screening in the evaluation.
 * @property {number} N Records in the dataset.
 * @property {number} sample Records in the random sample screened first.
 * @property {Int32Array} positions 0-based positions of the relevant records, ascending.
 */

/**
 * @typedef {object} Stop
 * @property {number} screened Records screened.
 * @property {number} found Relevant records found.
 * @property {number} recall Share of relevant records found.
 * @property {boolean} met Whether recall reached the target.
 */

/**
 * @typedef {object} Outcome
 * @property {Order} order
 * @property {number} tau Target recall, as a share.
 * @property {number} conf Confidence level, as a share.
 * @property {Stop} player
 * @property {Stop} buscar
 * @property {"original" | "adjusted"} test Criterion of buscar's stop.
 * @property {number} target Records screened when the target recall was reached.
 * @property {number | null} speedup Speed-up over random screening that buscar's stop assumes,
 *   provisional: `calculateH0Speedup` for the original criterion and 1 for the adjusted one,
 *   or null when buscar screened every record.
 */

export const DEFAULTS = { tau: 95, conf: 90, rounds: 10 };
export const MAX_ROUNDS = 20;

export const CITATION =
  "Repke, T., Tinsdeall, F., Danilenko, D., Graziosi, S., Müller-Hansen, F., Schmidt, L., " +
  "Thomas, J. and van Valkenhoef, G. (2026). Don't stop me now, 'cause I'm having a good time " +
  "screening: Evaluation of stopping methods for safe use of priority screening in systematic " +
  "reviews. Cochrane Evidence Synthesis and Methods 4, e70068. https://doi.org/10.1002/cesm.70068";

export const fmt = (x) => x.toLocaleString("en-GB", { maximumFractionDigits: 1 });

/** Whole percent rounded down, so a recall below a whole-percent target never shows as reaching it. */
export const percent = (x) => Math.floor(100 * x + 1e-9);

/** A share as a percentage with at most one decimal. */
const share = (x) => fmt(Math.round(1000 * x) / 10);

/**
 * Screening orders from the gap encoding of `calibration/screenings.json`.
 * @param {{orders: {dataset: string, name: string, run: number, N: number, sample: number, gaps: number[]}[]}} json
 * @returns {Order[]}
 */
export function decode(json) {
  return json.orders.map(({ gaps, ...rest }) => {
    const positions = new Int32Array(gaps.length);
    let p = -1;
    gaps.forEach((g, i) => {
      p += g + 1;
      positions[i] = p;
    });
    return { ...rest, positions };
  });
}

/**
 * Reads the settings from form values, with defaults for empty values.
 * @param {Record<string, unknown>} values
 */
export function parseSettings(values) {
  const num = (k) => {
    const s = String(values[k] ?? "").trim();
    return s === "" ? DEFAULTS[k] : Number(s);
  };
  const settings = {
    tau: num("tau"),
    conf: num("conf"),
    rounds: num("rounds"),
    test: values.test === "adjusted" ? "adjusted" : "original",
    seed: String(values.seed ?? "").trim(),
  };
  /** @type {Partial<Record<"tau" | "conf" | "rounds", string>>} */
  const errors = {};
  if (!(settings.tau >= 50 && settings.tau < 100)) errors.tau = "A target recall from 50% to 99.9%";
  if (!(settings.conf >= 50 && settings.conf < 100)) {
    errors.conf = "A confidence level from 50% to 99.9%";
  }
  if (
    !(Number.isInteger(settings.rounds) && settings.rounds >= 1 && settings.rounds <= MAX_ROUNDS)
  ) {
    errors.rounds = `A whole number from 1 to ${MAX_ROUNDS}`;
  }
  return { settings, errors };
}

/**
 * 32-bit seed from the name of a sequence: the number itself for a whole number, otherwise a hash.
 * @param {string} name
 */
export function seedOf(name) {
  const s = String(name).trim();
  if (/^\d+$/.test(s)) return Number(s) >>> 0;
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ /** @type {number} */ (c.codePointAt(0)), 0x01000193) >>> 0;
  return h;
}

/**
 * Orders for the rounds of a game. The datasets are shuffled with the seed and each round takes
 * one order of the next dataset at random, so each dataset is equally likely and none repeats.
 * @param {Order[]} orders
 * @param {number} seed
 * @param {number} rounds
 * @returns {Order[]}
 */
export function roundOrder(orders, seed, rounds) {
  const rng = makeRng(seed);
  /** @type {Map<string, Order[]>} */
  const byDataset = new Map();
  for (const o of orders) {
    const group = byDataset.get(o.dataset);
    if (group) group.push(o);
    else byDataset.set(o.dataset, [o]);
  }
  const groups = [...byDataset.values()];
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [groups[i], groups[j]] = [groups[j], groups[i]];
  }
  return groups.slice(0, rounds).map((g) => g[Math.floor(rng() * g.length)]);
}

/**
 * Relevant records among the first n records.
 * @param {ArrayLike<number>} positions Ascending.
 * @param {number} n
 */
export function foundAt(positions, n) {
  let lo = 0;
  let hi = positions.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < n) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Outcome of a round. buscar's criterion is applied after the random sample and then
 * after every `defaultStep(N)` records, as in `mise run validate`.
 * @param {Order} order
 * @param {number} stopped Records screened when the player stopped, N if the player did not stop.
 * @param {number} tau Target recall, as a share.
 * @param {number} conf Confidence level, as a share.
 * @param {"original" | "adjusted"} [test] Criterion of buscar's stop.
 * @returns {Outcome}
 */
export function outcome(order, stopped, tau, conf, test = "original") {
  const { N, positions, sample } = order;
  const need = targetCount(positions.length, tau);
  const stop = (screened, found) => ({
    screened,
    found,
    recall: found / positions.length,
    met: found >= need,
  });
  const screened = Math.min(N, Math.max(0, Math.round(stopped)));
  const b = stopPoint(positions, N, tau, 1 - conf, defaultStep(N), sample, test);
  const speedup =
    b.screened === N ? null : test === "adjusted" ? 1 : calculateH0Speedup(b.found, tau, conf);
  return {
    order,
    tau,
    conf,
    test,
    player: stop(screened, foundAt(positions, screened)),
    buscar: stop(b.screened, b.found),
    target: b.target,
    speedup,
  };
}

/** @param {number[]} xs */
function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Stops below the target and the median share of records left unscreened,
 * for the player and for buscar.
 * @param {Outcome[]} outcomes
 */
export function summary(outcomes) {
  const side = (/** @type {"player" | "buscar"} */ key) => ({
    missed: outcomes.filter((o) => !o[key].met).length,
    saved: median(outcomes.map((o) => 1 - o[key].screened / o.order.N)),
  });
  return { rounds: outcomes.length, player: side("player"), buscar: side("buscar") };
}

/** @param {Outcome} o */
export function playerSentence(o) {
  const { N } = o.order;
  const p = o.player;
  if (p.screened === N) return `Screening was not stopped, so all ${fmt(N)} records were screened.`;
  return (
    `Screening stopped after ${fmt(p.screened)} of ${fmt(N)} records with ${percent(p.recall)}% recall, ` +
    `${p.met ? "reaching" : "below"} the ${share(o.tau)}% target.`
  );
}

/** @param {Outcome} o */
export function buscarSentence(o) {
  const b = o.buscar;
  const criterion = o.test === "adjusted" ? " with the adjusted criterion" : "";
  const rule = `buscar${criterion} at ${share(o.conf)}% confidence`;
  if (b.screened === o.order.N) return `${rule} screened all ${fmt(b.screened)} records.`;
  const assumes =
    o.test === "adjusted" || o.speedup === null
      ? ""
      : `, assuming a speed-up over random screening of ${o.speedup.toFixed(2)}× (provisional)`;
  return (
    `${rule} stopped after ${fmt(b.screened)} records with ${percent(b.recall)}% recall` +
    `${b.met ? "" : ", below the target"}${assumes}.`
  );
}

/** @param {Outcome} o */
export function revealSentence(o) {
  const { N, name, positions } = o.order;
  return (
    `The target recall was reached after ${fmt(o.target)} records. ` +
    `The screening comes from the dataset ${name}, ` +
    `in which ${fmt(positions.length)} of ${fmt(N)} records are relevant.`
  );
}

/**
 * Stops expected below the target over a number of rounds when each stop is chosen
 * with the given confidence, to one decimal.
 * @param {number} rounds
 * @param {number} conf Confidence level, as a share.
 */
export const expectedMisses = (rounds, conf) => Math.round(10 * rounds * (1 - conf)) / 10;

/**
 * Whether more stops fell below the target than expected at the confidence level.
 * @param {number} missed
 * @param {number} rounds
 * @param {number} conf Confidence level, as a share.
 */
export const moreThanExpected = (missed, rounds, conf) => missed > rounds * (1 - conf) + 1e-9;

/** A share of records as a whole percentage. */
export const wholePercent = (x) => Math.round(100 * x);

/**
 * One sentence on the stops chosen by judgement: the stops below the target against the
 * number expected at the confidence level, and the records left unscreened against buscar.
 * @param {ReturnType<typeof summary>} s
 * @param {number} tau Target recall, as a share.
 * @param {number} conf Confidence level, as a share.
 */
export function summarySentence(s, tau, conf) {
  const below =
    `fell below the ${share(tau)}% target in ${fmt(s.player.missed)} of ${fmt(s.rounds)} ` +
    `round${s.rounds === 1 ? "" : "s"}, where about ${fmt(expectedMisses(s.rounds, conf))} ` +
    `would be expected at ${share(conf)}% confidence`;
  const p = wholePercent(s.player.saved);
  const b = wholePercent(s.buscar.saved);
  if (moreThanExpected(s.player.missed, s.rounds, conf)) {
    return p > b
      ? `Judgement left more records unscreened than buscar, but ${below}.`
      : `Judgement ${below}.`;
  }
  const effort =
    p > b
      ? "more records unscreened than"
      : p < b
        ? "fewer records unscreened than"
        : "as many records unscreened as";
  return `Judgement ${below}, and left ${effort} buscar.`;
}

/**
 * Positions on the strip of a round, as shares of the records in the dataset.
 * @param {Outcome} o
 */
export function stripShares(o) {
  const { N } = o.order;
  return { player: o.player.screened / N, buscar: o.buscar.screened / N, target: o.target / N };
}

/**
 * The numbers of one round, for the strip of that round.
 * @param {Outcome} o
 * @param {number} i Round number, from 1.
 */
export function stripText(o, i) {
  const { N, name } = o.order;
  const { player: p, buscar: b } = o;
  return (
    `Round ${fmt(i)}, ${name}. Judgement stopped at ${fmt(p.screened)} of ${fmt(N)} records ` +
    `with ${percent(p.recall)}% recall, the target was reached at ${fmt(o.target)}, ` +
    `and buscar stopped at ${fmt(b.screened)} with ${percent(b.recall)}% recall.`
  );
}

/**
 * Results as tab-separated values with a header row, one row per round.
 * @param {Outcome[]} outcomes
 */
export function resultsText(outcomes) {
  const tenth = (x) => Math.floor(1000 * x + 1e-9) / 10;
  const header = [
    "round",
    "dataset",
    "run",
    "records",
    "relevant",
    "target recall (%)",
    "confidence level (%)",
    "buscar criterion",
    "stopped after",
    "recall (%)",
    "buscar stopped after",
    "buscar recall (%)",
    "buscar speed-up assumed",
    "target reached after",
  ];
  const rows = outcomes.map((o, i) => [
    i + 1,
    o.order.name,
    o.order.run,
    o.order.N,
    o.order.positions.length,
    Math.round(1000 * o.tau) / 10,
    Math.round(1000 * o.conf) / 10,
    o.test,
    o.player.screened,
    tenth(o.player.recall),
    o.buscar.screened,
    tenth(o.buscar.recall),
    o.speedup === null ? "" : o.speedup.toFixed(2),
    o.target,
  ]);
  return [header, ...rows].map((r) => r.join("\t")).join("\n");
}
