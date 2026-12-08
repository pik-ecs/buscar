// Checks the package against buscarpy's values in spec/conformance.json.
// Run with `node --test js/test/buscar.test.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  adjustedRunH0,
  CALCULATE_H0_MULTIPLIER,
  calculateH0,
  calculateH0Speedup,
  irrelevantRunH0,
  irrelevantRunSpeedup,
  recallFrontier,
  retrospectiveH0,
} from "../src/index.mjs";

const fixtures = JSON.parse(
  readFileSync(new URL("../../spec/conformance.json", import.meta.url), "utf8"),
);

const REL = 1e-9;
const ABS = 1e-12;

const close = (a, b, msg) =>
  assert.ok(Math.abs(a - b) <= Math.max(ABS, REL * Math.abs(b)), `${msg}: ${a} vs ${b}`);

const closeAll = (as, bs, msg) => {
  assert.equal(as.length, bs.length, `${msg}: length`);
  as.forEach((a, i) => {
    close(a, bs[i], `${msg}[${i}]`);
  });
};

for (const s of fixtures.sequences) {
  const labels = Array.from(s.labels, Number);
  test(`${s.name}: calculateH0`, () => {
    for (const { n, recall_target: t, p } of s.h0) {
      close(calculateH0(labels.slice(0, n), s.N, t), p, `n=${n} target=${t}`);
    }
  });
  test(`${s.name}: recallFrontier`, () => {
    for (const f of s.recall_frontier) {
      const got = recallFrontier(labels.slice(0, f.n), s.N);
      assert.deepEqual(got.recallTarget, f.recall_target, `n=${f.n} targets`);
      closeAll(got.p, f.p, `n=${f.n} p`);
    }
  });
  test(`${s.name}: retrospectiveH0`, () => {
    for (const r of s.retrospective_h0) {
      const got = retrospectiveH0(
        labels,
        s.N,
        r.recall_target,
        1,
        r.batch_size,
        r.confidence_level,
      );
      assert.deepEqual(got.batchSizes, r.batch_sizes, `target=${r.recall_target} batch sizes`);
      closeAll(got.p, r.p, `target=${r.recall_target} p`);
    }
  });
}

test("irrelevantRunH0 matches buscarpy", () => {
  for (const c of fixtures.irrelevant_run) {
    close(
      irrelevantRunH0(c.N, c.screened, c.relevant, c.run, c.recall_target),
      c.p,
      JSON.stringify(c),
    );
  }
});

test("irrelevantRunH0 is the run's term of calculateH0", () => {
  // Irrelevant records before the last relevant one, then a run of 40.
  const labels = [1, 1, 0, 1, 0, 0, 1, 0, 1, ...Array(10).fill(0), 1, ...Array(40).fill(0)];
  const relevant = labels.filter((x) => x === 1).length;
  for (const t of [0.8, 0.95]) {
    const run = irrelevantRunH0(500, labels.length, relevant, 40, t);
    assert.ok(run >= calculateH0(labels, 500, t), `target=${t}`);
    // A shorter run is weaker evidence.
    assert.ok(irrelevantRunH0(500, labels.length, relevant, 20, t) > run, `target=${t}`);
  }
  assert.equal(irrelevantRunH0(500, 100, 10, 0), 1);
});

test("adjustedRunH0 adjusts p to p / (1 - p^(1/K)), capped at 1", () => {
  for (const [N, screened, relevant, run] of [
    [2000, 1400, 60, 1017],
    [2000, 1000, 95, 700],
    [50000, 30000, 1000, 9000],
    [500, 100, 0, 100],
  ]) {
    for (const t of [0.8, 0.95, 0.99]) {
      const K = Math.floor(relevant / t + 1 - relevant);
      const p = irrelevantRunH0(N, screened, relevant, run, t);
      const msg = `relevant=${relevant} run=${run} target=${t}`;
      close(adjustedRunH0(N, screened, relevant, run, t), Math.min(1, p / (1 - p ** (1 / K))), msg);
      assert.ok(adjustedRunH0(N, screened, relevant, run, t) >= p, msg);
    }
  }
  assert.equal(adjustedRunH0(500, 100, 10, 0), 1);
  assert.equal(adjustedRunH0(100, 99, 10, 0, 0.5), 0);
  // The README's example: 4 relevant records missed under h0.
  close(adjustedRunH0(2000, 1400, 60, 1017, 0.95), 0.029923457956381, "README example");
});

// ln a(K) / ln alpha from research/erratum (scipy's brentq for a(K)), by setting and relevant records found.
const SPEEDUPS = {
  0.95: {
    0: 1.0162865569130282,
    20: 1.0744871473609634,
    100: 1.2551458397175077,
    500: 1.6052314798290674,
    2000: 1.9728848277488007,
  },
  0.9: {
    0: 1.0413926851582251,
    20: 1.2168132685997357,
    100: 1.582007745495255,
    500: 2.0852912613981083,
    2000: 2.5802069988736247,
  },
  0.99: {
    0: 1.0021606868913215,
    20: 1.0021606868913215,
    100: 1.021705686457112,
    500: 1.1195828288398806,
    2000: 1.3023882769617958,
  },
};

test("irrelevantRunSpeedup matches the erratum's values", () => {
  for (const [level, byRelevant] of Object.entries(SPEEDUPS)) {
    for (const [relevant, speedup] of Object.entries(byRelevant)) {
      const msg = `level=${level} relevant=${relevant}`;
      close(irrelevantRunSpeedup(Number(relevant), Number(level), Number(level)), speedup, msg);
      close(
        calculateH0Speedup(Number(relevant), Number(level), Number(level)),
        CALCULATE_H0_MULTIPLIER * speedup,
        msg,
      );
    }
  }
});

test("irrelevantRunSpeedup turns alpha into the adjusted criterion's threshold", () => {
  // With p = alpha^(1/speedup), the adjusted p equals alpha.
  for (const [relevant, t] of [
    [60, 0.95],
    [95, 0.95],
    [400, 0.9],
  ]) {
    const K = Math.floor(relevant / t + 1 - relevant);
    const p = 0.05 ** irrelevantRunSpeedup(relevant, t, 0.95);
    close(p / (1 - p ** (1 / K)), 0.05, `relevant=${relevant} target=${t}`);
  }
});

test("labels may be booleans or a typed array", () => {
  const labels = [1, 0, 1, 0, 0, 0, 0, 0];
  const p = calculateH0(labels, 40);
  assert.equal(calculateH0(labels.map(Boolean), 40), p);
  assert.equal(calculateH0(Uint8Array.from(labels), 40), p);
});

test("invalid arguments throw", () => {
  assert.throws(() => calculateH0([1, 0], 10, 0.95, 2), RangeError);
  assert.throws(() => recallFrontier([1, 0], 10, 3), RangeError);
  assert.throws(() => calculateH0([], 10), RangeError);
  assert.throws(() => calculateH0([1, 2], 10), TypeError);
  assert.throws(() => calculateH0([1, 0, 0], 2), RangeError);
  assert.throws(() => calculateH0([1, 0], 10, 0), RangeError);
  assert.throws(() => retrospectiveH0([1, 0], 10, 0.95, 1, 0), RangeError);
  assert.throws(() => irrelevantRunH0(100, 50, 10, 41), RangeError);
  assert.throws(() => irrelevantRunH0(100, 101, 10, 5), RangeError);
  assert.throws(() => adjustedRunH0(100, 50, 10, 41), RangeError);
  assert.throws(() => adjustedRunH0(100, 50, 10, 5, 0), RangeError);
  assert.throws(() => irrelevantRunSpeedup(-1), RangeError);
  assert.throws(() => irrelevantRunSpeedup(10, 0.95, 1), RangeError);
});
