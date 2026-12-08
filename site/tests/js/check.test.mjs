// Checks the logic of the check page in web/check/check.mjs.
// Run with `node --test tests/js/check.test.mjs`.
import assert from "node:assert/strict";
import { test } from "node:test";

import { adjustedRunH0, irrelevantRunH0, irrelevantRunSpeedup } from "../../../js/src/index.mjs";
import {
  adjustmentSentence,
  alphaOf,
  conditionSentence,
  curveStart,
  furtherRecords,
  methodsSentence,
  missedUnderH0,
  parse,
  pCurve,
  pText,
  pValue,
  runTest,
  speedup,
  speedupText,
  urnSentence,
  validate,
  verdictSentence,
} from "../../web/check/check.mjs";

// The defaults of the old buscar web calculator.
const old = { N: 2000, screened: 1000, relevant: 95, run: 100, tau: 95, conf: 95 };

test("parse reads numbers and leaves NaN for empty values", () => {
  const v = parse({ N: "2000", screened: " ", relevant: "95", run: "x", tau: "95", conf: "99.5" });
  assert.equal(v.N, 2000);
  assert.ok(Number.isNaN(v.screened));
  assert.ok(Number.isNaN(v.run));
  assert.equal(v.conf, 99.5);
});

test("validate accepts the old calculator's defaults", () => {
  assert.deepEqual(validate(old), {});
});

test("validate checks each count against the one it depends on", () => {
  assert.match(validate({ ...old, screened: 2001 }).screened, /2,000 records in total/);
  assert.match(validate({ ...old, relevant: 1001 }).relevant, /1,000 records have been screened/);
  assert.match(validate({ ...old, run: 906 }).run, /905 screened records are irrelevant/);
  assert.deepEqual(validate({ ...old, run: 905 }), {});
  assert.match(validate({ ...old, N: 0 }).N, /whole number from 1/);
  assert.match(validate({ ...old, relevant: 2.5 }).relevant, /whole number/);
});

test("validate skips a cross check when the other count is invalid", () => {
  const errors = validate({ ...old, screened: Number.NaN });
  assert.deepEqual(Object.keys(errors), ["screened"]);
});

test("validate checks the percentages", () => {
  assert.ok(validate({ ...old, tau: 0 }).tau);
  assert.deepEqual(validate({ ...old, tau: 100 }), {});
  assert.ok(validate({ ...old, conf: 100 }).conf);
  assert.ok(validate({ ...old, conf: Number.NaN }).conf);
});

test("alphaOf removes floating-point noise", () => {
  assert.equal(alphaOf(95), 0.05);
  assert.equal(alphaOf(99.9), 0.001);
});

test("runTest matches irrelevantRunH0 and the old calculator", () => {
  const r = runTest(old);
  assert.equal(r.p, irrelevantRunH0(2000, 1000, 95, 100, 0.95));
  assert.equal(r.missed, 6);
  assert.equal(r.population, 1100);
  assert.equal(r.stop, false);
  // The old calculator rounds p to three decimals.
  assert.equal(Math.round(r.p * 1000) / 1000, 0.564);
});

test("missedUnderH0 gives the fewest missed records that put recall below the target", () => {
  for (const [r, t] of [
    [95, 0.95],
    [10, 0.9],
    [123, 0.8],
    [0, 0.95],
  ]) {
    const k = missedUnderH0(r, t);
    assert.ok(r / (r + k) < t, `${r}, ${t}: recall with ${k} missed is below the target`);
    if (k > 1) assert.ok(r / (r + k - 1) >= t, `${r}, ${t}: ${k - 1} missed meet the target`);
  }
});

test("furtherRecords is the shortest further run that brings p below alpha", () => {
  for (const v of [old, { ...old, relevant: 20, run: 0 }, { ...old, N: 50000, conf: 99 }]) {
    const x = furtherRecords(v);
    const p = (n) => irrelevantRunH0(v.N, v.screened + n, v.relevant, v.run + n, v.tau / 100);
    assert.ok(p(x) < alphaOf(v.conf));
    assert.ok(p(x - 1) >= alphaOf(v.conf));
  }
  assert.equal(furtherRecords({ ...old, run: 800 }), 0);
});

test("pText chooses its form by p", () => {
  assert.equal(pText(0.5641), "p = 0.564");
  assert.equal(pText(0.012345), "p = 0.0123");
  assert.equal(pText(0.0004), "p < 0.001");
  assert.equal(pText(0), "p = 0");
  assert.equal(pText(1), "p = 1");
  assert.equal(pValue(0.0004), "< 0.001");
  assert.equal(pValue(0.5641), "0.564");
});

test("the sentences follow the verdict and the edge cases", () => {
  assert.match(
    methodsSentence(old),
    /could not reject the null hypothesis that recall was below 95%/,
  );
  assert.match(methodsSentence({ ...old, run: 800 }), /we rejected the null hypothesis/);
  assert.match(
    verdictSentence(old),
    /^Screening should continue\. With p = 0\.564, not below 0\.05/,
  );
  assert.match(verdictSentence({ ...old, run: 800 }), /^Screening can stop\./);
  assert.match(
    urnSentence(old),
    /at least 6 relevant records are missed, giving a recall of 95 of 101/,
  );
  assert.match(urnSentence(old), /from 1,100 records/);
  assert.match(urnSentence({ ...old, run: 0 }), /p is 1/);
  const full = { ...old, screened: 1995, run: 0 };
  assert.equal(runTest(full).p, 0);
  assert.match(urnSentence(full), /too few to hold them, so p is 0/);
});

test("curveStart keeps the target in view", () => {
  assert.equal(curveStart(95), 80);
  assert.equal(curveStart(80), 70);
  assert.equal(curveStart(62), 50);
  assert.equal(curveStart(3), 0);
});

test("pCurve rises with the recall target and ends at 100%", () => {
  const c = pCurve(old, 80);
  assert.equal(c[0][0], 80);
  assert.equal(c.at(-1)[0], 100);
  for (let i = 1; i < c.length; i++) assert.ok(c[i][1] >= c[i - 1][1]);
  assert.equal(c.find(([t]) => t === 95)[1], runTest(old).p);
});

test("the adjusted criterion adjusts p and keeps alpha", () => {
  const original = runTest(old);
  const adjusted = runTest(old, "adjusted");
  assert.equal(adjusted.raw, original.p);
  assert.equal(adjusted.p, adjustedRunH0(2000, 1000, 95, 100, 0.95));
  assert.equal(adjusted.alpha, 0.05);
  // A run whose p is below alpha and whose adjusted p is not stops only under the original test.
  const between = { ...old, run: 700 };
  assert.ok(runTest(between).p < 0.05 && runTest(between, "adjusted").p >= 0.05);
  assert.equal(runTest(between).stop, true);
  assert.equal(runTest(between, "adjusted").stop, false);
});

test("furtherRecords under the adjusted criterion brings the adjusted p below alpha", () => {
  for (const v of [old, { ...old, relevant: 20, run: 0 }, { ...old, N: 50000, conf: 99 }]) {
    const x = furtherRecords(v, "adjusted");
    const alpha = alphaOf(v.conf);
    const p = (n) => adjustedRunH0(v.N, v.screened + n, v.relevant, v.run + n, v.tau / 100);
    assert.ok(p(x) < alpha);
    assert.ok(p(x - 1) >= alpha);
    assert.ok(x > furtherRecords(v));
  }
});

test("the adjusted criterion's sentences name the adjusted p", () => {
  assert.match(
    verdictSentence(old, "adjusted"),
    /^Screening should continue\. With adjusted p = 1, not below 0\.05/,
  );
  assert.match(
    methodsSentence(old, "adjusted"),
    /we adjusted p to p \/ \(1 − p\^\(1\/6\)\), capped at 1/,
  );
  assert.match(methodsSentence(old, "adjusted"), /for the 6 relevant records missed/);
  assert.match(methodsSentence(old, "adjusted"), /With adjusted p = /);
  assert.doesNotMatch(methodsSentence(old), /adjusted/);
  assert.doesNotMatch(methodsSentence(old), /calculator/);
  const source = { version: "0.1.0", url: "https://example.org/buscar/0.1.0/check/#N=2000" };
  assert.match(
    methodsSentence(old, "original", source),
    /screened\. We computed p with version 0\.1\.0 of the buscar calculator \(https:\/\/example\.org\/buscar\/0\.1\.0\/check\/#N=2000\)\.$/,
  );
  assert.match(
    methodsSentence(old, "adjusted", source),
    /We computed adjusted p with version 0\.1\.0/,
  );
  assert.match(adjustmentSentence(old), /p \/ \(1 − p\^\(1\/6\)\)/);
  assert.match(adjustmentSentence(old), /turns p = 0\.564 into adjusted p = /);
});

test("the original criterion assumes the gap test's speed-up, the adjusted one 1", () => {
  assert.equal(speedup(old), irrelevantRunSpeedup(95, 0.95, 0.95));
  assert.equal(speedupText(speedup(old)), "1.26×");
  assert.equal(speedup(old, "adjusted"), 1);
  assert.equal(speedupText(1), "1.00×");
  assert.equal(
    conditionSentence(old),
    "The test stops below the target recall with a chance of at most 0.05 " +
      "if, until 95% recall is reached, each record screened is at least 1.26 times as likely " +
      "to be relevant as a record drawn at random from those not yet screened.",
  );
  assert.match(conditionSentence(old, "adjusted"), /is at least as likely to be relevant/);
  assert.match(
    methodsSentence(old),
    /95%\. The test stops .* if, until 95% recall was reached, each record screened was at least 1\.26 times as likely/,
  );
  assert.match(methodsSentence(old, "adjusted"), /each record screened was at least as likely/);
});

test("pCurve gives the adjusted criterion's adjusted p, which rises with the target", () => {
  const original = pCurve(old, 80);
  const adjusted = pCurve(old, 80, "adjusted");
  adjusted.forEach(([t, q], i) => {
    assert.equal(q, adjustedRunH0(2000, 1000, 95, 100, t / 100));
    assert.ok(q >= original[i][1], `t=${t}`);
    if (i > 0) assert.ok(q >= adjusted[i - 1][1], `t=${t}`);
  });
});
