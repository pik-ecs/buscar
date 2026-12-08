// Checks web/plan/calc.mjs against reference values from src/stopping_sim/theory.py.
// Run with `node --test tests/js/calc.test.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { hypergeomLogcdf } from "../../../js/src/hypergeom.mjs";
import { fprGrid, largeRLimit, makeRoc, oracle, pluginStop } from "../../web/plan/calc.mjs";
import {
  binomial,
  makeRng,
  minLogP,
  sampleRelevantPositions,
  stopPoint,
} from "../../web/plan/sim.mjs";

const fixtures = JSON.parse(
  readFileSync(new URL("../fixtures/theory.json", import.meta.url), "utf8"),
);

const close = (a, b, rel, msg) =>
  assert.ok(Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b)), `${msg}: ${a} vs ${b}`);

test("grid matches", () => {
  assert.equal(fprGrid().length, fixtures.grid_size);
});

test("hypergeometric log-CDF matches", () => {
  for (const [k, M, K, n, expected] of fixtures.hypergeom_logcdf) {
    close(hypergeomLogcdf(k, M, K, n), expected, 1e-9, `k=${k} M=${M} K=${K} n=${n}`);
  }
});

for (const c of fixtures.cases) {
  const label = `${c.model} auc=${c.auc} sigma=${c.sigma} N=${c.N} p=${c.p} hard=${c.hard_share}@${c.hard_auc} sample=${c.sample}`;
  test(label, () => {
    const roc = makeRoc(c.model, c.auc, c.sigma, c.hard_share, c.hard_auc);
    c.probes.forEach((f, i) => {
      close(roc.tpr(f), c.tpr[i], 1e-9, `tpr(${f})`);
      close(roc.slope(f), c.slope[i], 1e-7, `slope(${f})`);
    });
    close(oracle(c.p, roc, c.tau, c.sample / c.N).depth, c.oracle.depth, 1e-9, "oracle");
    close(largeRLimit(c.p, roc, c.tau).depth, c.limit.depth, 1e-7, "limit");
    const stop = pluginStop(c.N, c.p, roc, c.tau, c.alpha, c.sample);
    assert.equal(stop.index, c.plugin.index, "plug-in grid index");
    close(stop.depth, c.plugin.depth, 1e-9, "plug-in depth");
    const adjusted = pluginStop(c.N, c.p, roc, c.tau, c.alpha, c.sample, "adjusted");
    assert.equal(adjusted.index, c.plugin_adjusted.index, "adjusted plug-in grid index");
    close(adjusted.depth, c.plugin_adjusted.depth, 1e-9, "adjusted plug-in depth");
  });
}

test("simulated criterion and adjusted criterion match", () => {
  for (const sq of fixtures.sequences) {
    const pos = Int32Array.from(sq.positions);
    sq.checks.forEach((n, i) => {
      close(minLogP(pos, n, sq.N, sq.tau), sq.min_log_p[i], 1e-9, `n=${n}`);
    });
    assert.deepEqual(stopPoint(pos, sq.N, sq.tau, sq.alpha, sq.step, sq.sample), sq.stop);
    assert.deepEqual(
      stopPoint(pos, sq.N, sq.tau, sq.alpha, sq.step, sq.sample, "adjusted"),
      sq.stop_adjusted,
    );
  }
});

test("binomial sampler has the right mean and variance", () => {
  const rng = makeRng(5);
  for (const [n, p] of [
    [50, 0.1],
    [10000, 0.3],
    [100000, 0.002],
  ]) {
    const xs = Array.from({ length: 20000 }, () => binomial(rng, n, p));
    const mean = xs.reduce((a, b) => a + b) / xs.length;
    const v = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
    const sd = Math.sqrt(n * p * (1 - p));
    assert.ok(Math.abs(mean - n * p) < (5 * sd) / Math.sqrt(xs.length), `mean ${mean}`);
    assert.ok(Math.abs(v / sd ** 2 - 1) < 0.05, `variance ${v}`);
  }
});

test("simulated relevant positions follow the expected recall curve", () => {
  const roc = makeRoc("binormal", 0.9);
  const rng = makeRng(7);
  const [N, p, depth] = [20000, 0.02, 0.2];
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (p * roc.tpr(m) + (1 - p) * m < depth) lo = m;
    else hi = m;
  }
  let total = 0;
  for (let i = 0; i < 200; i++) {
    const pos = sampleRelevantPositions(N, p, roc, rng);
    total += pos.filter((q) => q < depth * N).length / pos.length;
  }
  close(total / 200, roc.tpr(lo), 0.01, "mean recall at 20% depth");
});

test("simulated relevant positions follow the expected recall curve after a random sample", () => {
  const roc = makeRoc("binormal", 0.9);
  const rng = makeRng(11);
  const [N, p, sample] = [20000, 0.02, 2000];
  const d0 = sample / N;
  const depths = [0.05, 0.3];
  const totals = [0, 0];
  for (let i = 0; i < 200; i++) {
    const pos = sampleRelevantPositions(N, p, roc, rng, sample);
    depths.forEach((d, j) => {
      totals[j] += pos.filter((q) => q < d * N).length / pos.length;
    });
  }
  close(totals[0] / 200, 0.05, 0.03, "mean recall inside the sample");
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (d0 + (1 - d0) * (p * roc.tpr(m) + (1 - p) * m) < depths[1]) lo = m;
    else hi = m;
  }
  close(totals[1] / 200, d0 + (1 - d0) * roc.tpr(lo), 0.01, "mean recall after the sample");
});
