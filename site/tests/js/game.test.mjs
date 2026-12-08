// Checks the logic of the stopping game in web/game/game.mjs.
// Run with `node --test tests/js/game.test.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { calculateH0Speedup } from "../../../js/src/index.mjs";
import {
  buscarSentence,
  decode,
  expectedMisses,
  foundAt,
  moreThanExpected,
  outcome,
  parseSettings,
  percent,
  playerSentence,
  resultsText,
  roundOrder,
  seedOf,
  stripShares,
  stripText,
  summary,
  summarySentence,
} from "../../web/game/game.mjs";
import { defaultStep, minLogP } from "../../web/plan/sim.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const orders = decode(JSON.parse(read("../../calibration/screenings.json")));

/** An order of N records with relevant records at the given positions. */
const order = (N, positions, sample = 0) => ({
  dataset: "d",
  name: "D",
  run: 1,
  N,
  sample,
  positions: Int32Array.from(positions),
});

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

test("buscar's stops match the stops of mise run validate on the same orders", () => {
  const [head, ...lines] = read("../../calibration/stops.csv").trim().split("\n");
  const cols = head.split(",");
  const expected = new Map();
  for (const line of lines) {
    const row = Object.fromEntries(line.split(",").map((v, i) => [cols[i], v]));
    expected.set(`${row.dataset}|${row.run}|${row.tau}`, row);
  }
  let checked = 0;
  for (const o of orders) {
    for (const tau of [0.8, 0.9, 0.95, 0.99]) {
      const row = expected.get(`${o.dataset}|${o.run}|${tau}`);
      const r = outcome(o, o.N, tau, 0.95);
      const key = `${o.dataset} run ${o.run} at ${tau}`;
      const stop = Number(row.observed_stop);
      assert.equal(r.target, Number(row.observed_target), key);
      checked++;
      if (r.buscar.screened === stop) {
        assert.equal(r.buscar.found, Number(row.observed_found), key);
        continue;
      }
      // Where p equals the threshold, rounding decides whether the criterion rejects,
      // and Python's stop is one application of the criterion earlier.
      assert.equal(r.buscar.screened, stop + defaultStep(o.N), key);
      assert.ok(Math.abs(minLogP(o.positions, stop, o.N, tau) - Math.log(0.05)) < 1e-9, key);
    }
  }
  assert.equal(checked, 4 * 219);
});

test("roundOrder repeats for a seed and never repeats a dataset", () => {
  const a = roundOrder(orders, 7, 20);
  assert.deepEqual(roundOrder(orders, 7, 20), a);
  assert.equal(a.length, 20);
  assert.equal(new Set(a.map((o) => o.dataset)).size, 20);
  assert.notDeepEqual(
    roundOrder(orders, 8, 20).map((o) => o.dataset),
    a.map((o) => o.dataset),
  );
  assert.equal(roundOrder(orders, 7, 500).length, 81);
});

test("seedOf takes whole numbers as they are and hashes other names", () => {
  assert.equal(seedOf("42"), 42);
  assert.equal(seedOf(" 42 "), 42);
  assert.equal(seedOf("workshop"), seedOf("workshop"));
  assert.notEqual(seedOf("workshop"), seedOf("workshop2"));
});

test("parseSettings fills in defaults and flags values out of range", () => {
  const ok = parseSettings({ tau: "", conf: "", rounds: "", seed: " a " });
  assert.deepEqual(ok.settings, { tau: 95, conf: 90, rounds: 10, test: "original", seed: "a" });
  assert.deepEqual(ok.errors, {});
  assert.equal(parseSettings({ test: "adjusted" }).settings.test, "adjusted");
  assert.equal(parseSettings({ test: "other" }).settings.test, "original");
  const bad = parseSettings({ tau: "100", conf: "40", rounds: "2.5" });
  assert.deepEqual(Object.keys(bad.errors).sort(), ["conf", "rounds", "tau"]);
});

test("buscar's adjusted stop is never earlier than its original stop", () => {
  let later = 0;
  for (const o of orders) {
    const original = outcome(o, o.N, 0.95, 0.9);
    const adjusted = outcome(o, o.N, 0.95, 0.9, "adjusted");
    assert.equal(adjusted.test, "adjusted");
    assert.ok(adjusted.buscar.screened >= original.buscar.screened, `${o.dataset} run ${o.run}`);
    if (adjusted.buscar.screened > original.buscar.screened) later++;
  }
  assert.ok(later > 0);
});

test("foundAt counts the relevant records among the first n", () => {
  const p = [0, 3, 3.5, 9];
  assert.deepEqual(
    [0, 1, 3, 4, 9, 10].map((n) => foundAt(p, n)),
    [0, 1, 1, 3, 3, 4],
  );
});

test("outcome scores the records the player saw", () => {
  // 20 relevant records among the first 40 of 1,000, then none.
  const o = order(
    1000,
    Array.from({ length: 20 }, (_, i) => 2 * i),
  );
  const early = outcome(o, 30, 0.95, 0.95);
  assert.deepEqual(early.player, { screened: 30, found: 15, recall: 0.75, met: false });
  assert.equal(early.target, 37);
  const late = outcome(o, 38, 0.95, 0.95);
  assert.equal(late.player.found, 19);
  assert.equal(late.player.met, true);
  assert.equal(outcome(o, 5000, 0.95, 0.95).player.screened, 1000);
  assert.ok(early.buscar.met);
  assert.ok(early.buscar.screened > 40 && early.buscar.screened < 1000);
});

test("percent rounds recall down", () => {
  assert.equal(percent(0.9499), 94);
  assert.equal(percent(0.95), 95);
  assert.equal(percent(0.29), 29);
  assert.equal(percent(1), 100);
});

test("sentences and summary report both stops", () => {
  const o = order(
    1000,
    Array.from({ length: 20 }, (_, i) => 2 * i),
  );
  const missed = outcome(o, 30, 0.95, 0.95);
  assert.equal(
    playerSentence(missed),
    "Screening stopped after 30 of 1,000 records with 75% recall, below the 95% target.",
  );
  assert.match(buscarSentence(missed), /^buscar at 95% confidence stopped after [\d,]+ records/);
  assert.equal(missed.speedup, calculateH0Speedup(missed.buscar.found, 0.95, 0.95));
  assert.match(
    buscarSentence(missed),
    new RegExp(
      `assuming a speed-up over random screening of ${missed.speedup.toFixed(2)}× \\(provisional\\)\\.$`,
    ),
  );
  assert.equal(outcome(o, 30, 0.95, 0.95, "adjusted").speedup, 1);
  assert.doesNotMatch(buscarSentence(outcome(o, 30, 0.95, 0.95, "adjusted")), /speed-up/);
  assert.match(
    buscarSentence(outcome(o, 30, 0.95, 0.95, "adjusted")),
    /^buscar with the adjusted criterion at 95% confidence stopped after [\d,]+ records/,
  );
  assert.equal(
    playerSentence(outcome(o, 1000, 0.95, 0.95)),
    "Screening was not stopped, so all 1,000 records were screened.",
  );
  const all = [missed, outcome(o, 1000, 0.95, 0.95)];
  const s = summary(all);
  assert.equal(s.player.missed, 1);
  assert.equal(s.buscar.missed, 0);
  assert.equal(s.player.saved, (0.97 + 0) / 2);
  assert.equal(missed.buscar.screened, 786);
  assert.equal(
    summarySentence(s, 0.95, 0.9),
    "Judgement left more records unscreened than buscar, but fell below the 95% target in 1 of 2 rounds, " +
      "where about 0.2 would be expected at 90% confidence.",
  );
  assert.deepEqual(stripShares(missed), {
    player: 0.03,
    buscar: missed.buscar.screened / 1000,
    target: 0.037,
  });
  assert.equal(
    stripText(missed, 1),
    "Round 1, D. Judgement stopped at 30 of 1,000 records with 75% recall, " +
      "the target was reached at 37, and buscar stopped at 786 with 100% recall.",
  );
  assert.equal(expectedMisses(10, 0.9), 1);
  assert.equal(expectedMisses(5, 0.95), 0.3);
  const side = (missed, saved) => ({ missed, saved });
  assert.equal(
    summarySentence({ rounds: 5, player: side(4, 0.2), buscar: side(0, 0.27) }, 0.95, 0.9),
    "Judgement fell below the 95% target in 4 of 5 rounds, where about 0.5 would be expected at 90% confidence.",
  );
  assert.equal(
    summarySentence({ rounds: 10, player: side(1, 0.2), buscar: side(0, 0.3) }, 0.95, 0.9),
    "Judgement fell below the 95% target in 1 of 10 rounds, where about 1 would be expected " +
      "at 90% confidence, and left fewer records unscreened than buscar.",
  );
  assert.equal(moreThanExpected(1, 10, 0.9), false);
  assert.equal(moreThanExpected(2, 10, 0.9), true);
  assert.equal(moreThanExpected(1, 5, 0.9), true);
  assert.equal(moreThanExpected(0, 5, 0.9), false);
  const rows = resultsText(all).split("\n");
  assert.equal(rows.length, 3);
  assert.equal(rows[1].split("\t").length, rows[0].split("\t").length);
});
