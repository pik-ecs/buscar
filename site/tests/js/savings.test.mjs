// Checks the helpers of the records-saved figure in web/drivers/savings.mjs.
// Run with `node --test tests/js/savings.test.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { calculateH0Speedup } from "../../../js/src/index.mjs";
import {
  bySetting,
  fitTicks,
  nearest,
  parseSavings,
  rowSpeedup,
} from "../../web/drivers/savings.mjs";

const csv = readFileSync(new URL("../../calibration/savings.csv", import.meta.url), "utf8");

test("parseSavings reads the test as text and every other value as a number", () => {
  const rows = parseSavings(csv);
  assert.equal(rows.length, csv.trim().split("\n").length - 1);
  for (const { test, ...rest } of rows) {
    assert.ok(test === "original" || test === "adjusted");
    for (const v of Object.values(rest)) assert.ok(Number.isFinite(v));
  }
});

test("bySetting groups one test and setting by prevalence in order of records", () => {
  const rows = parseSavings(csv);
  for (const test of ["original", "adjusted"]) {
    const series = bySetting(rows, 0.95, 0.95, test);
    assert.deepEqual([...series.keys()], [0.01, 0.03, 0.1]);
    for (const sel of series.values()) {
      assert.equal(sel.length, 11);
      assert.ok(
        sel.every((r) => r.test === test && r.recall_target === 0.95 && r.confidence === 0.95),
      );
      assert.ok(sel.every((r, i) => i === 0 || r.records > sel[i - 1].records));
    }
  }
});

test("rowSpeedup is the full criterion's speed-up at the median relevant records found", () => {
  const rows = parseSavings(csv).filter((r) => r.test === "original");
  for (const r of rows) {
    const found = Math.round(r.recall_q50 * r.relevant);
    assert.equal(rowSpeedup(r), calculateH0Speedup(found, r.recall_target, r.confidence));
    assert.ok(rowSpeedup(r) >= 1.14);
  }
  const at = (records, prevalence) =>
    rows.find(
      (r) => r.records === records && r.prevalence === prevalence && r.recall_target === 0.95,
    );
  assert.ok(rowSpeedup(at(50000, 0.1)) > rowSpeedup(at(1000, 0.01)));
});

test("fitTicks keeps the end labels and drops middle labels that would overlap", () => {
  const ticks = [1000, 3000, 10000, 50000];
  const at = (width) => (t) => (Math.log10(t / 1000) / Math.log10(50)) * width;
  assert.deepEqual(fitTicks(ticks, at(400)), ticks);
  assert.deepEqual(fitTicks(ticks, at(120)), [1000, 50000]);
});

test("nearest picks the closest number of records on a log scale", () => {
  const rows = [1000, 2000, 5000].map((records) => ({ records }));
  assert.equal(nearest(rows, 1400).records, 1000);
  assert.equal(nearest(rows, 1450).records, 2000);
  assert.equal(nearest(rows, 9000).records, 5000);
});

test("nearest picks the closest number of records on a linear scale", () => {
  const rows = [1000, 2000, 5000].map((records) => ({ records }));
  assert.equal(nearest(rows, 1450, false).records, 1000);
  assert.equal(nearest(rows, 3600, false).records, 5000);
});
