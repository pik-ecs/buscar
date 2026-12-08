// Checks the screening orders and their CSV files in web/screenings.mjs.
// Run with `node --test tests/js/screenings.test.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { csvName, decode, orderCsv } from "../../web/screenings.mjs";

const orders = decode(
  JSON.parse(readFileSync(new URL("../../calibration/screenings.json", import.meta.url), "utf8")),
);

test("decode yields every whole screening order with ascending positions", () => {
  assert.equal(orders.length, 219);
  assert.equal(new Set(orders.map((o) => o.dataset)).size, 81);
  for (const o of orders) {
    assert.equal(o.sample, 500);
    assert.ok(o.positions.length > 0);
    assert.ok(
      o.positions.every((p, i) => p >= 0 && p < o.N && (i === 0 || p > o.positions[i - 1])),
    );
  }
});

test("orderCsv writes one row per record in the order of screening", () => {
  const small = {
    dataset: "d",
    name: "D",
    run: 1,
    N: 5,
    sample: 2,
    positions: Int32Array.of(1, 4),
  };
  assert.equal(orderCsv(small), "relevant,random_sample\n0,1\n1,1\n0,0\n0,0\n1,0\n");
  for (const o of orders) {
    const rows = orderCsv(o).trim().split("\n").slice(1);
    assert.equal(rows.length, o.N);
    assert.deepEqual(
      rows.flatMap((r, i) => (r.startsWith("1,") ? [i] : [])),
      Array.from(o.positions),
    );
  }
});

test("csvName names the dataset and run with characters safe in file names", () => {
  assert.equal(csvName(orders[0]), "repke2026-clef-CD005139-run1.csv");
  assert.equal(
    csvName({ ...orders[0], dataset: "generic-paired-ris-neonatal1.3&5.3 x" }),
    "repke2026-generic-paired-ris-neonatal1.3_5.3_x-run1.csv",
  );
});
