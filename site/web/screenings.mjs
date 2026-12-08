// Screening orders of Repke et al. (2026) from `screenings.json`, and an order as a CSV file.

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
 * An order as CSV text with one row per record in the order of screening,
 * 1 in `relevant` for each relevant record and 1 in `random_sample` for each record of the random sample.
 * @param {Order} order
 */
export function orderCsv(order) {
  const relevant = new Uint8Array(order.N);
  for (const p of order.positions) relevant[p] = 1;
  const rows = ["relevant,random_sample"];
  for (let i = 0; i < order.N; i++) rows.push(`${relevant[i]},${i < order.sample ? 1 : 0}`);
  return `${rows.join("\n")}\n`;
}

/** File name of an order's CSV file, with `_` for characters other than letters, digits, `.` and `-`. */
export const csvName = (/** @type {Order} */ order) =>
  `repke2026-${order.dataset.replace(/[^\w.-]+/g, "_")}-run${order.run}.csv`;
