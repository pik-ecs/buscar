// Monte Carlo simulation of prioritised screening stopped with the buscar criterion
// or its adjusted criterion.
// Mirrors src/stopping_sim/sim.py; random streams differ between the two.
import { hypergeomLogcdf } from "../buscar/hypergeom.mjs";
import { adjustedLogP } from "./calc.mjs";

// Tests that stop a simulated review: buscar's criterion as buscarpy computes it,
// and the adjusted criterion on the run of irrelevant records.
export const TESTS = ["original", "adjusted"];

// Seeded uniform generator on [0, 1) (sfc32 seeded by splitmix32).
export function makeRng(seed) {
  let s = seed >>> 0;
  const split = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = split(),
    b = split(),
    c = split(),
    d = split();
  return () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
}

const lgammaInt = (() => {
  const cache = [0, 0];
  return (n) => {
    // log Gamma(n) for integer n >= 1, cached.
    for (let i = cache.length; i <= n; i++) cache.push(cache[i - 1] + Math.log(i - 1));
    return cache[n];
  };
})();

// Binomial variate (Devroye's geometric method for small n*p, Hörmann's BTRS
// otherwise), as in Python's random.binomialvariate.
export function binomial(rng, n, p) {
  if (p <= 0 || n === 0) return 0;
  if (p >= 1) return n;
  if (n === 1) return rng() < p ? 1 : 0;
  if (p > 0.5) return n - binomial(rng, n, 1 - p);
  if (n * p < 10) {
    let x = 0,
      y = 0;
    const c = Math.log2(1 - p);
    if (!c) return 0;
    for (;;) {
      const u = rng();
      if (u === 0) continue;
      y += Math.floor(Math.log2(u) / c) + 1;
      if (y > n) return x;
      x += 1;
    }
  }
  const spq = Math.sqrt(n * p * (1 - p));
  const b = 1.15 + 2.53 * spq;
  const a = -0.0873 + 0.0248 * b + 0.01 * p;
  const c = n * p + 0.5;
  const vr = 0.92 - 4.2 / b;
  const alpha = (2.83 + 5.1 / b) * spq;
  const lpq = Math.log(p / (1 - p));
  const m = Math.floor((n + 1) * p);
  const h = lgammaInt(m + 1) + lgammaInt(n - m + 1);
  for (;;) {
    const u = rng() - 0.5;
    const us = 0.5 - Math.abs(u);
    if (us === 0) continue;
    const k = Math.floor(((2 * a) / us + b) * u + c);
    if (k < 0 || k > n) continue;
    let v = rng();
    if (us >= 0.07 && v <= vr) return k;
    v *= alpha / (a / (us * us) + b);
    if (Math.log(v) <= h - lgammaInt(k + 1) - lgammaInt(n - k + 1) + (k - m) * lpq) return k;
  }
}

const openUniform = (rng) => {
  for (;;) {
    const u = rng();
    if (u > 0) return u;
  }
};

// ROC curves and numbers of relevant records ranked by each.
function groups(roc, R) {
  if (roc.share === undefined) return [[roc, R]];
  const hard = Math.floor(roc.share * R + 0.5);
  return [
    [roc.hard, hard],
    [roc.main, R - hard],
  ];
}

// Smallest number of relevant records giving recall of at least tau.
export const targetCount = (R, tau) => Math.ceil(tau * R - 1e-9);

// Screening positions (0-based) of the relevant records in one simulated review.
// The first `sample` records are a uniform random sample and the rest are ranked;
// the records left after the sample are ranked by the same curve.
export function sampleRelevantPositions(N, p, roc, rng, sample = 0) {
  const R = Math.floor(N * p + 0.5);
  let fs = new Float64Array(R);
  let filled = 0;
  for (const [curve, count] of groups(roc, R)) {
    for (let j = 0; j < count; j++) {
      fs[filled++] = Math.min(1, Math.max(0, curve.fprAt(openUniform(rng))));
    }
  }
  const head = [];
  if (sample > 0) {
    // Selection sampling of `sample` of the N records, relevant ones first.
    const ranked = [];
    for (let j = 0; j < R; j++) {
      if (rng() * (N - j) < sample - head.length) head.push(j);
      else ranked.push(fs[j]);
    }
    fs = Float64Array.from(ranked);
    const r0 = head.length;
    head.length = 0;
    for (let t = 0; t < sample; t++) {
      if (rng() * (sample - t) < r0 - head.length) head.push(t);
    }
  }
  fs.sort();
  const positions = new Int32Array(head.length + fs.length);
  positions.set(head);
  let remaining = N - sample - fs.length;
  let above = 0;
  let prev = 0;
  for (let i = 0; i < fs.length; i++) {
    const q = prev >= 1 ? 0 : Math.min(1, Math.max(0, (fs[i] - prev) / (1 - prev)));
    const c = binomial(rng, remaining, q);
    above += c;
    remaining -= c;
    prev = fs[i];
    positions[head.length + i] = sample + above + i;
  }
  return positions;
}

// Number of positions below n.
function countBelow(positions, n) {
  let lo = 0,
    hi = positions.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < n) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// log of buscarpy.calculate_h0 after screening the first n records (exact below log 0.5).
export function minLogP(positions, n, N, tau, stopBelow = -Infinity) {
  const r = countBelow(positions, n);
  const kTotal = Math.floor(r / tau + 1);
  let best = 0;
  for (let i = 0; i <= r; i++) {
    const s = i === 0 ? 0 : positions[i - 1] + 1;
    const u = n - s;
    if (u < 1) continue;
    const M = N - s;
    const k = r - i;
    const K = Math.min(kTotal - i, M);
    if (k * M >= u * K) continue;
    best = Math.min(best, hypergeomLogcdf(k, M, K, u));
    if (best < stopBelow) break;
  }
  return best;
}

// log p of the test on the run of irrelevant records after the first n records,
// as irrelevantRunH0 in the buscar package.
export function runLogP(positions, n, N, tau) {
  const r = countBelow(positions, n);
  const s = r ? positions[r - 1] + 1 : 0;
  const u = n - s;
  if (u < 1) return 0;
  const K = Math.floor(r / tau + 1) - r;
  const M = N - s;
  if (K > M) return -Infinity;
  return hypergeomLogcdf(0, M, K, u);
}

// Whether the test rejects the null hypothesis after the first n records: "original" when
// minLogP is below log alpha, "adjusted" when runLogP, adjusted by adjustedLogP, is below log alpha.
export function rejects(positions, n, N, tau, alpha, test) {
  if (test === "adjusted") {
    const r = countBelow(positions, n);
    const K = Math.floor(r / tau + 1) - r;
    return adjustedLogP(runLogP(positions, n, N, tau), K) < Math.log(alpha);
  }
  if (test !== "original") throw new RangeError(`unknown test ${test}`);
  const logAlpha = Math.log(alpha);
  return minLogP(positions, n, N, tau, logAlpha) < logAlpha;
}

export const defaultStep = (N) => Math.max(1, Math.ceil(N / 500));

// Records screened and relevant records found when the test, one of TESTS, first rejects,
// and records screened when the target recall was reached. The test is
// applied after the first `sample` records, then after every `step` records.
export function stopPoint(positions, N, tau, alpha, step, sample = 0, test = "original") {
  const need = targetCount(positions.length, tau);
  const target = need > 0 ? positions[need - 1] + 1 : 0;
  for (let n = sample || step; ; n += step) {
    if (n > N) n = N;
    if (rejects(positions, n, N, tau, alpha, test)) {
      return { screened: n, found: countBelow(positions, n), target };
    }
    if (n === N) return { screened: N, found: positions.length, target };
  }
}

// Recall after screening each of the given numbers of records (ascending).
export function recallAt(positions, depths) {
  const out = new Float64Array(depths.length);
  let k = 0;
  depths.forEach((n, i) => {
    while (k < positions.length && positions[k] < n) k++;
    out[i] = positions.length ? k / positions.length : 1;
  });
  return out;
}
