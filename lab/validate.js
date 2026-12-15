import { base } from "../src/search.js";
import assert from "node:assert/strict";
function fields(obj, keys) {
  assert.deepEqual(
    Object.keys(obj).sort(),
    [...keys].sort(),
    "Unexpected publication fields",
  );
}
function scalars(obj, keys, max = 1e6) {
  fields(obj, keys);
  for (const x of Object.values(obj))
    assert(Number.isFinite(x) && x >= 0 && x <= max);
}
export function validateWeights(w) {
  scalars(w, Object.keys(base), 200);
  for (const key in base)
    assert(
      w[key] >= 0.6 * base[key] - 0.001 && w[key] <= 1.4 * base[key] + 0.001,
    );
}
export function validateResearch(r) {
  fields(r, ["weights", "train", "test", "baseline", "candidate", "tactics"]);
  validateWeights(r.weights);
  for (const group of [r.train, r.test]) {
    scalars(group, ["games", "oui", "kisei", "positions", "engineLabels"]);
    assert(
      group.games >= 10 &&
        group.games === group.oui + group.kisei &&
        group.engineLabels > 0,
    );
  }
  for (const scores of [r.baseline, r.candidate])
    scalars(scores, ["top1", "nll", "maeCp"]);
  assert(Array.isArray(r.tactics) && r.tactics.length === 3);
  for (const { positions, ...row } of r.tactics) {
    assert(Number.isSafeInteger(positions) && positions >= 100);
    scalars(row, ["check", "drop", "capture", "promote"], 100);
  }
}
export function validateChampion(model) {
  if (!Object.keys(model).length) return;
  fields(model, ["version", "weights"]);
  assert(Number.isSafeInteger(model.version) && model.version >= 0);
  validateWeights(model.weights);
}
// Training summaries may contain only a fixed set of metrics, never positions.
export function validateHistory(rows) {
  assert(Array.isArray(rows));
  for (const { stats, accepted, deltaElo, ...entry } of rows) {
    assert(typeof accepted === "boolean");
    assert(deltaElo === null || Number.isFinite(deltaElo));
    scalars(stats, ["moves", "nps", "ms", "depth"], 1e12);
    scalars(
      entry,
      [
        "trial",
        "training",
        "pairs",
        "limit",
        "cap",
        "teacherGames",
        "errors",
        "wins",
        "draws",
        "losses",
        "rate",
        "better",
        "worse",
        "p",
        "alpha",
      ],
      1e12,
    );
  }
}

export function validateComparison(report) {
  const { candidate, original, accepted, deltaElo, ...summary } = report;
  for (const metrics of [candidate, original])
    scalars(metrics, ["moves", "depth", "nps", "ms"], 1e12);
  assert.equal(typeof accepted, "boolean");
  assert(deltaElo === null || Number.isFinite(deltaElo));
  scalars(
    summary,
    [
      "pairs",
      "limit",
      "cap",
      "seed",
      "trial",
      "wins",
      "losses",
      "draws",
      "rate",
      "better",
      "worse",
      "p",
      "alpha",
    ],
    1e12,
  );
  assert.equal(
    summary.wins + summary.draws + summary.losses,
    2 * summary.pairs,
  );
  assert.equal(
    summary.rate,
    (summary.wins + summary.draws / 2) / (2 * summary.pairs),
  );
  assert.equal(summary.alpha, 0.05 / (summary.trial * (summary.trial + 1)));
  assert.equal(
    accepted,
    summary.better + summary.worse >= 10 &&
      summary.rate > 0.5 &&
      summary.p < summary.alpha,
  );
}
