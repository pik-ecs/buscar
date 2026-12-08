// Closed-form and plug-in estimates of screening effort under the buscar criterion.
// Mirrors src/stopping_sim/theory.py; tests/js/calc.test.mjs checks the two agree.
// ../buscar links to the buscar package in js/src at the repository root.
import { hypergeomLogcdf } from "../buscar/hypergeom.mjs";

// Standard normal CDF (Hart 1968, as given by West 2005).
export function normCdf(x) {
  const a = Math.abs(x);
  let c;
  if (a > 37) {
    c = 0;
  } else if (a < 7.07106781186547) {
    const e = Math.exp((-a * a) / 2);
    let num = 3.52624965998911e-2 * a + 0.700383064443688;
    num = num * a + 6.37396220353165;
    num = num * a + 33.912866078383;
    num = num * a + 112.079291497871;
    num = num * a + 221.213596169931;
    num = num * a + 220.206867912376;
    let den = 8.83883476483184e-2 * a + 1.75566716318264;
    den = den * a + 16.064177579207;
    den = den * a + 86.7807322029461;
    den = den * a + 296.564248779674;
    den = den * a + 637.333633378831;
    den = den * a + 793.826512519948;
    den = den * a + 440.413735824752;
    c = (e * num) / den;
  } else {
    const e = Math.exp((-a * a) / 2);
    let b = a + 0.65;
    b = a + 4 / b;
    b = a + 3 / b;
    b = a + 2 / b;
    b = a + 1 / b;
    c = e / b / 2.506628274631;
  }
  return x > 0 ? 1 - c : c;
}

export function normPdf(x) {
  return Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
}

// Inverse standard normal CDF (Wichura 1988, AS241), as in Python's statistics module.
// biome-ignore format: the coefficients keep the layout and digits of AS241.
// biome-ignore-start lint/correctness/noPrecisionLoss: the coefficients keep the digits of AS241.
export function normInv(p) {
  const q = p - 0.5;
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q;
    const num = (((((((2.5090809287301226727e+3 * r +
      3.3430575583588128105e+4) * r +
      6.7265770927008700853e+4) * r +
      4.5921953931549871457e+4) * r +
      1.3731693765509461125e+4) * r +
      1.9715909503065514427e+3) * r +
      1.3314166789178437745e+2) * r +
      3.3871328727963666080e+0) * q;
    const den = (((((((5.2264952788528545610e+3 * r +
      2.8729085735721942674e+4) * r +
      3.9307895800092710610e+4) * r +
      2.1213794301586595867e+4) * r +
      5.3941960214247511077e+3) * r +
      6.8718700749205790830e+2) * r +
      4.2313330701600911252e+1) * r +
      1.0);
    return num / den;
  }
  let r = q <= 0 ? p : 1 - p;
  r = Math.sqrt(-Math.log(r));
  let num, den;
  if (r <= 5) {
    r -= 1.6;
    num = (((((((7.74545014278341407640e-4 * r +
      2.27238449892691845833e-2) * r +
      2.41780725177450611770e-1) * r +
      1.27045825245236838258e+0) * r +
      3.64784832476320460504e+0) * r +
      5.76949722146069140550e+0) * r +
      4.63033784615654529590e+0) * r +
      1.42343711074968357734e+0);
    den = (((((((1.05075007164441684324e-9 * r +
      5.47593808499534494600e-4) * r +
      1.51986665636164571966e-2) * r +
      1.48103976427480074590e-1) * r +
      6.89767334985100004550e-1) * r +
      1.67638483018380384940e+0) * r +
      2.05319162663775882187e+0) * r +
      1.0);
  } else {
    r -= 5;
    num = (((((((2.01033439929228813265e-7 * r +
      2.71155556874348757815e-5) * r +
      1.24266094738807843860e-3) * r +
      2.65321895265761230930e-2) * r +
      2.96560571828504891230e-1) * r +
      1.78482653991729133580e+0) * r +
      5.46378491116411436990e+0) * r +
      6.65790464350110377720e+0);
    den = (((((((2.04426310338993978564e-15 * r +
      1.42151175831644588870e-7) * r +
      1.84631831751005468180e-5) * r +
      7.86869131145613259100e-4) * r +
      1.48753612908506148525e-2) * r +
      1.36929880922735805310e-1) * r +
      5.99832206555887937690e-1) * r +
      1.0);
  }
  const x = num / den;
  return q < 0 ? -x : x;
}
// biome-ignore-end lint/correctness/noPrecisionLoss: the AS241 coefficients end here.

// ROC curve TPR = 1 - (1 - FPR)^omega of buscar's biased-urn ranking model.
export function lehmann(omega) {
  return {
    tpr: (f) => 1 - (1 - f) ** omega,
    slope: (f) => omega * (1 - f) ** (omega - 1),
    fprAt: (tpr) => 1 - (1 - tpr) ** (1 / omega),
  };
}
lehmann.fromAuc = (auc) => lehmann(auc / (1 - auc));

// ROC curve for irrelevant scores N(0, 1) and relevant scores N(mu, sigma^2).
export function binormal(mu, sigma = 1) {
  return {
    tpr: (f) => (f <= 0 ? 0 : f >= 1 ? 1 : normCdf((mu + normInv(f)) / sigma)),
    slope: (f) => {
      const z = normInv(f);
      return normPdf((mu + z) / sigma) / (sigma * normPdf(z));
    },
    fprAt: (tpr) => normCdf(sigma * normInv(tpr) - mu),
  };
}
binormal.fromAuc = (auc, sigma = 1) => binormal(normInv(auc) * Math.sqrt(1 + sigma ** 2), sigma);

const roundHalfUp = (x) => Math.floor(x + 0.5);

// FPR values at which the plug-in criterion is evaluated.
export function fprGrid() {
  const values = [];
  for (let i = 0; i <= 200; i++) values.push(10 ** (-6 + (6 * i) / 200));
  for (let i = 0; i <= 300; i++) values.push(i / 300);
  return [...new Set(values)].sort((a, b) => a - b);
}

// Depth at which the expected recall reaches tau, after a random sample of
// the first share d0 of the records.
export function oracle(p, roc, tau, d0 = 0) {
  if (tau <= d0) return { depth: tau, recall: tau };
  const t = (tau - d0) / (1 - d0);
  return { depth: d0 + (1 - d0) * (p * t + (1 - p) * roc.fprAt(t)), recall: tau };
}

// Stopping point of the criterion as the number of relevant records grows.
export function largeRLimit(p, roc, tau) {
  const stops = (f) => {
    const g = roc.tpr(f);
    const s = roc.slope(f);
    const x = p * g + (1 - p) * f;
    return (s / (p * s + 1 - p)) * (1 - x) < (g * (1 - tau)) / tau;
  };
  const grid = fprGrid();
  let prev = 0;
  for (const f of grid.slice(1, -1)) {
    if (stops(f)) {
      let lo = prev;
      let hi = f;
      for (let it = 0; it < 60; it++) {
        const mid = (lo + hi) / 2;
        if (stops(mid)) hi = mid;
        else lo = mid;
      }
      const g = roc.tpr(hi);
      return { depth: p * g + (1 - p) * hi, recall: g };
    }
    prev = f;
  }
  return { depth: 1, recall: 1 };
}

// Grid points spanning the random sample in the plug-in criterion.
const SAMPLE_POINTS = 50;

// First grid depth at which buscar's test rejects on the expected recall curve,
// applied from the end of a random sample of the first `sample` records.
// With `test` "adjusted", only the run of irrelevant records is tested, from the first
// grid point with the relevant records found, with the adjusted p of adjustedLogP.
export function pluginStop(N, p, roc, tau, alpha, sample = 0, test = "original") {
  const R = N * p;
  const d0 = sample / N;
  const fs = fprGrid();
  const head = sample
    ? Array.from({ length: SAMPLE_POINTS }, (_, i) => (d0 * i) / SAMPLE_POINTS)
    : [];
  const g = [...head, ...fs.map((f) => d0 + (1 - d0) * roc.tpr(f))];
  const d = [
    ...head.map((x) => N * x),
    ...fs.map((f) => sample + (N - sample) * (p * roc.tpr(f) + (1 - p) * f)),
  ];
  const r = g.map((gi) => roundHalfUp(R * gi));
  if (test === "adjusted") return pluginRunStop(N, tau, alpha, g, d, r, Math.max(1, head.length));
  if (test !== "original") throw new RangeError(`unknown test ${test}`);
  const logAlpha = Math.log(alpha);
  for (let j = Math.max(1, head.length); j < g.length; j++) {
    const rSeen = r[j];
    const kTotal = Math.floor(rSeen / tau + 1);
    for (let i = 0; i < j; i++) {
      const n = roundHalfUp(d[j] - d[i]);
      if (n < 1) continue;
      const M = roundHalfUp(N - d[i]);
      const k = rSeen - r[i];
      const K = Math.min(kTotal - r[i], M);
      if (k * M >= n * K) continue;
      if (hypergeomLogcdf(k, M, K, n) < logAlpha) {
        return { depth: d[j] / N, recall: g[j], index: j };
      }
    }
  }
  return { depth: 1, recall: 1, index: -1 };
}

// Log of the adjusted p of the adjusted criterion, p / (1 - p^(1/K)) capped at 1, from log p,
// as adjustedRunH0 in the buscar package computes it.
export function adjustedLogP(logP, K) {
  if (logP === -Infinity || logP >= 0) return Math.min(logP, 0);
  return Math.min(0, logP - Math.log(-Math.expm1(logP / K)));
}

// pluginStop for the adjusted criterion, tested from grid index `first`.
function pluginRunStop(N, tau, alpha, g, d, r, first) {
  const logAlpha = Math.log(alpha);
  let start = 0;
  for (let j = 1; j < g.length; j++) {
    if (r[j] !== r[j - 1]) start = j;
    if (j < first) continue;
    const n = roundHalfUp(d[j] - d[start]);
    if (n < 1) continue;
    const M = roundHalfUp(N - d[start]);
    const K = Math.floor(r[j] / tau + 1) - r[j];
    if (K > M || adjustedLogP(hypergeomLogcdf(0, M, K, n), K) < logAlpha) {
      return { depth: d[j] / N, recall: g[j], index: j };
    }
  }
  return { depth: 1, recall: 1, index: -1 };
}

// ROC curve when a share of relevant records is ranked by a second curve.
// Simulations give exactly round(share * R) relevant records the second curve.
export function mixture(main, hard, share) {
  const tpr = (f) => (1 - share) * main.tpr(f) + share * hard.tpr(f);
  return {
    main,
    hard,
    share,
    tpr,
    slope: (f) => (1 - share) * main.slope(f) + share * hard.slope(f),
    fprAt: (t) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 100; i++) {
        const mid = (lo + hi) / 2;
        if (tpr(mid) < t) lo = mid;
        else hi = mid;
      }
      return hi;
    },
  };
}

// ROC curve of the main ranking model, mixed with a hard-to-find group that
// uses the same model family with unit spread.
export function makeRoc(model, auc, sigma = 1, hardShare = 0, hardAuc = 0.5) {
  const main = model === "lehmann" ? lehmann.fromAuc(auc) : binormal.fromAuc(auc, sigma);
  if (!(hardShare > 0)) return main;
  const hard = model === "lehmann" ? lehmann.fromAuc(hardAuc) : binormal.fromAuc(hardAuc);
  return mixture(main, hard, hardShare);
}

// Expected recall curve as [depth, recall] pairs, after a random sample of
// the first share d0 of the records.
export function recallCurve(p, roc, d0 = 0) {
  const ranked = fprGrid().map((f) => {
    const g = roc.tpr(f);
    return [d0 + (1 - d0) * (p * g + (1 - p) * f), d0 + (1 - d0) * g];
  });
  return d0 > 0 ? [[0, 0], ...ranked] : ranked;
}
