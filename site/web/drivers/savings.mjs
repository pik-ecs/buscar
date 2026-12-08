// Small multiples of the records saved by number of records and prevalence,
// from calibration/savings.csv, written by stopping_sim.savings.
import { calculateH0Speedup } from "../buscar/index.mjs";
import { textWidth, widthOf } from "../chart.mjs";

const fmt = (x) => x.toLocaleString("en-GB", { maximumFractionDigits: 0 });
const pct = (x) => `${fmt(100 * x)}%`;
const LO = 1000;
const HI = 50000;

const SHARE = {
  key: "saved_share",
  scale: 100,
  title: "Share of records saved",
  lo: 0,
  hi: 80,
  ticks: [0, 20, 40, 60, 80],
  label: (v) => `${v}%`,
  log: false,
};
const SAVED = {
  key: "saved",
  scale: 1,
  title: "Records saved",
  lo: 0,
  hi: 40000,
  ticks: [0, 10000, 20000, 30000, 40000],
  label: fmt,
  log: false,
};
const SAVED_LOG = { ...SAVED, lo: 1, hi: 50000, ticks: [1, 10, 100, 1000, 10000], log: true };

/** The share saved, and the number saved on the chosen scale. */
const measuresFor = (log) => [SHARE, log ? SAVED_LOG : SAVED];

/** Ticks of the axis of records in the review, on a log or a linear scale. */
const recordTicks = (log) =>
  log ? [1000, 3000, 10000, 50000] : [0, 10000, 20000, 30000, 40000, 50000];

/** Rows of savings.csv as objects of numbers, with the test ("original" or "adjusted") as text. */
export function parseSavings(text) {
  const [head, ...lines] = text.trim().split("\n");
  const keys = head.split(",");
  return lines.map((line) =>
    Object.fromEntries(
      line.split(",").map((v, i) => [keys[i], keys[i] === "test" ? v : Number(v)]),
    ),
  );
}

/**
 * Speed-up over random screening that the original criterion assumes at the median stop of a row,
 * after the median number of relevant records found. Provisional.
 */
export const rowSpeedup = (row) =>
  calculateH0Speedup(Math.round(row.recall_q50 * row.relevant), row.recall_target, row.confidence);

/**
 * Rows of one test at one recall target and confidence level by prevalence,
 * ordered by number of records.
 */
export function bySetting(rows, tau, confidence, test = "original") {
  const out = new Map();
  const sel = rows.filter(
    (r) => r.test === test && r.recall_target === tau && r.confidence === confidence,
  );
  for (const r of sel.sort((a, b) => a.prevalence - b.prevalence || a.records - b.records)) {
    if (!out.has(r.prevalence)) out.set(r.prevalence, []);
    out.get(r.prevalence).push(r);
  }
  return out;
}

/**
 * The first and last of ticks, and the others whose labels fit between their neighbours,
 * given the position of each tick; the first label starts at its tick and the last ends at it.
 */
export function fitTicks(ticks, at, pad = 8) {
  const extent = (t, i) => {
    const w = textWidth(fmt(t));
    const x = at(t);
    return i === 0 ? [x, x + w] : i === ticks.length - 1 ? [x - w, x] : [x - w / 2, x + w / 2];
  };
  const last = extent(ticks.at(-1), ticks.length - 1);
  const kept = [ticks[0]];
  let end = extent(ticks[0], 0)[1];
  for (let i = 1; i < ticks.length - 1; i++) {
    const [a, b] = extent(ticks[i], i);
    if (a >= end + pad && b + pad <= last[0]) {
      kept.push(ticks[i]);
      end = b;
    }
  }
  return [...kept, ticks.at(-1)];
}

/** Row nearest to n records on a log scale, or on a linear one. */
export function nearest(rows, n, log = true) {
  const d = (r) => (log ? Math.abs(Math.log(r.records / n)) : Math.abs(r.records - n));
  return rows.reduce((a, b) => (d(b) < d(a) ? b : a));
}

/**
 * Draws the share and the number of records saved for each prevalence in series,
 * with a dashed line at N records, and a readout of the values under the pointer.
 * With `log`, the number of records in the review and the number saved are on log scales.
 * With `original`, the rows of the original criterion at the same setting, series holds the
 * adjusted criterion: it is drawn in its own colour over the original, which is faded.
 * Wide figures have one column per prevalence, narrow ones one row per prevalence.
 */
export function drawSavings(svg, readout, series, N, original = null, log = false) {
  const colour = original ? "var(--adjusted)" : "var(--accent)";
  const MEASURES = measuresFor(log);
  const W = widthOf(svg);
  const wide = W >= 560;
  const prevalences = [...series.keys()];
  const nCols = wide ? prevalences.length : MEASURES.length;
  const nRows = wide ? MEASURES.length : prevalences.length;
  const cell = (r, c) =>
    wide ? { p: prevalences[c], m: MEASURES[r] } : { p: prevalences[r], m: MEASURES[c] };

  const yLab = 44;
  const rowTitle = wide ? 18 : 0;
  const gap = 18;
  const right = 10;
  const showY = (c) => !wide || c === 0;
  const pw = wide
    ? (W - rowTitle - yLab - (nCols - 1) * gap - right) / nCols
    : (W - nCols * yLab - (nCols - 1) * gap - right) / nCols;
  const left = (c) => (wide ? rowTitle + yLab + c * (pw + gap) : yLab + c * (pw + yLab + gap));
  const ph = Math.round(Math.min(190, Math.max(120, pw * (wide ? 0.75 : 0.9))));
  const head = 22;
  const rowHead = wide ? 0 : 24;
  const xLab = 18;
  const rowGap = 14;
  const showX = (r) => !wide || r === nRows - 1;
  const tops = [];
  let yc = head;
  for (let r = 0; r < nRows; r++) {
    yc += rowHead;
    tops.push(yc);
    yc += ph + (showX(r) ? xLab : 0) + rowGap;
  }
  const H = yc - rowGap + 22;

  const lx = Math.log10(LO);
  const hx = Math.log10(HI);
  // Position of n records across a panel, from 0 to 1, and its inverse.
  // The log scale starts at the smallest simulated review and the linear scale at 0.
  const across = (n) => (log ? (Math.log10(n) - lx) / (hx - lx) : n / HI);
  const recordsAt = (t) => (log ? 10 ** (lx + t * (hx - lx)) : t * HI);
  const xAt = (c, n) => left(c) + across(n) * pw;
  const yAt = (r, m, v) => {
    const t = m.log
      ? (Math.log10(Math.max(v, m.lo)) - Math.log10(m.lo)) / (Math.log10(m.hi) - Math.log10(m.lo))
      : (v - m.lo) / (m.hi - m.lo);
    return tops[r] + ph - Math.min(1, Math.max(0, t)) * ph;
  };
  const value = (row, m, q) => row[`${m.key}_q${q}`] * m.scale;
  const xTicks = recordTicks(log);
  const fitted = fitTicks(xTicks, (t) => xAt(0, t) - left(0));
  // A linear axis keeps evenly spaced labels: all of them, or every other one.
  const xLabels =
    log || fitted.length === xTicks.length ? fitted : xTicks.filter((_, i) => i % 2 === 0);
  const heading = (x, y, s, anchor = "start") =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" style="fill:var(--ink);font-weight:600">${s}</text>`;

  let out = "";
  for (let c = 0; c < nCols; c++) {
    const title = wide ? `${pct(prevalences[c])} of records relevant` : MEASURES[c].title;
    out += heading(left(c), 14, title);
  }
  for (let r = 0; r < nRows; r++) {
    const top = tops[r];
    const bottom = top + ph;
    if (wide) {
      out += `<text transform="translate(11 ${top + ph / 2}) rotate(-90)" text-anchor="middle">${MEASURES[r].title}</text>`;
    } else {
      out += heading(0, top - 8, `${pct(prevalences[r])} of records relevant`);
    }
    for (let c = 0; c < nCols; c++) {
      const { p, m } = cell(r, c);
      const x0 = left(c);
      const pts = (rows, q) =>
        rows
          .map(
            (row) => `${xAt(c, row.records).toFixed(1)},${yAt(r, m, value(row, m, q)).toFixed(1)}`,
          )
          .join(" ");
      out += m.ticks
        .map(
          (t) =>
            `<line x1="${x0}" x2="${x0 + pw}" y1="${yAt(r, m, t)}" y2="${yAt(r, m, t)}" stroke="var(--grid)"/>` +
            (showY(c)
              ? `<text x="${x0 - 6}" y="${yAt(r, m, t) + 4}" text-anchor="end">${m.label(t)}</text>`
              : ""),
        )
        .join("");
      out += xTicks
        .map(
          (t) =>
            `<line x1="${xAt(c, t)}" x2="${xAt(c, t)}" y1="${top}" y2="${bottom}" stroke="var(--grid)"/>`,
        )
        .join("");
      if (showX(r)) {
        out += xLabels
          .map((t, i) => {
            const anchor = t === xTicks[0] ? "start" : t === xTicks.at(-1) ? "end" : "middle";
            return `<text x="${xAt(c, t)}" y="${bottom + 14}" text-anchor="${anchor}">${fmt(t)}</text>`;
          })
          .join("");
      }
      out += `<line x1="${x0}" x2="${x0 + pw}" y1="${bottom}" y2="${bottom}" stroke="var(--line)"/>`;
      const band = (rows, fill, opacity) =>
        `<polygon points="${pts(rows, "95")} ${pts([...rows].reverse(), "05")}" fill="${fill}" opacity="${opacity}"/>`;
      const line = (rows, stroke, opacity) =>
        `<polyline points="${pts(rows, "50")}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" opacity="${opacity}"/>`;
      if (original) {
        const base = original.get(p);
        out += band(base, "var(--accent)", 0.07) + line(base, "var(--accent)", 0.5);
      }
      const rows = series.get(p);
      out += band(rows, colour, 0.14) + line(rows, colour, 1);
      if (N >= LO && N <= HI) {
        out += `<line x1="${xAt(c, N)}" x2="${xAt(c, N)}" y1="${top}" y2="${bottom}" stroke="var(--ink)" stroke-dasharray="3 3" opacity="0.7"/>`;
      }
    }
  }
  const mid = (left(0) + left(nCols - 1) + pw) / 2;
  out += `<text x="${mid}" y="${H - 4}" text-anchor="middle">Records in the review</text>`;
  out += `<g id="savings-hover" visibility="hidden"></g>`;

  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("height", H);
  svg.innerHTML = out;

  // Readout of the nearest simulated number of records under the pointer.
  const hover = svg.querySelector("#savings-hover");
  const sizes = [...series.values()][0].map((row) => row.records);
  const idle =
    "Hover over or tap a panel to read the records saved at the nearest simulated number of records. " +
    `Reviews were simulated at ${sizes.length} numbers of records from ${fmt(sizes[0])} to ` +
    `${fmt(sizes.at(-1))}, spaced about evenly on a log scale.`;
  const hide = () => {
    hover.setAttribute("visibility", "hidden");
    readout.textContent = idle;
  };
  const show = (evt) => {
    const box = svg.getBoundingClientRect();
    const px = (evt.clientX - box.left) * (W / box.width);
    const py = (evt.clientY - box.top) * (H / box.height);
    const c = [...Array(nCols).keys()].find((i) => px >= left(i) - 4 && px <= left(i) + pw + 4);
    const r = [...Array(nRows).keys()].find((i) => py >= tops[i] && py <= tops[i] + ph + xLab);
    if (c === undefined || r === undefined) return hide();
    const { p } = cell(r, c);
    const rows = series.get(p);
    const n = recordsAt((Math.min(Math.max(px, left(c)), left(c) + pw) - left(c)) / pw);
    const row = nearest(rows, n, log);
    const base = original ? nearest(original.get(p), n, log) : null;
    const cells = MEASURES.map((m, i) => (wide ? [i, c, m] : [r, i, m]));
    const dot = (x, y, fill) =>
      `<circle cx="${x}" cy="${y}" r="4" fill="${fill}" stroke="var(--bg)" stroke-width="2"/>`;
    hover.innerHTML = cells
      .map(([rr, cc, m]) => {
        const x = xAt(cc, row.records);
        return (
          `<line x1="${x}" x2="${x}" y1="${tops[rr]}" y2="${tops[rr] + ph}" stroke="var(--ink)" stroke-width="1"/>` +
          (base ? dot(x, yAt(rr, m, value(base, m, "50")), "var(--accent)") : "") +
          dot(x, yAt(rr, m, value(row, m, "50")), colour)
        );
      })
      .join("");
    hover.setAttribute("visibility", "visible");
    const saved = (at) =>
      `median ${fmt(at.saved_q50)} records saved (${pct(at.saved_share_q50)}), ` +
      `and ${fmt(at.saved_q05)}–${fmt(at.saved_q95)} ` +
      `(${pct(at.saved_share_q05)}–${pct(at.saved_share_q95)}) between the 5th and 95th percentiles`;
    const assumes = (at) =>
      `assuming a median speed-up over random screening of ${rowSpeedup(at).toFixed(2)}× (provisional)`;
    readout.textContent = base
      ? `${fmt(row.records)} records with ${pct(p)} relevant: with the adjusted criterion, ${saved(row)}; ` +
        `with the original, median ${fmt(base.saved_q50)} (${pct(base.saved_share_q50)}), ${assumes(base)}.`
      : `${fmt(row.records)} records with ${pct(p)} relevant: ${saved(row)}, ${assumes(row)}.`;
  };
  svg.onpointermove = show;
  svg.onpointerdown = show;
  svg.onpointerleave = hide;
  hide();
}
