// Private, non-generative training. No game-level values are serialized for publication.
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { Position, Square } from "tsshogi";
import { base, features } from "../src/search.js";
import { legal, side } from "../src/game.js";
import { engine } from "./engine.js";
import { validateResearch } from "./validate.js";
const extend = process.argv.includes("--extend");
const output = extend ? "continued" : "research";
const previous = extend
  ? JSON.parse(readFileSync("results/research.json"))
  : null;
if (extend) validateResearch(previous);
const root = "private/pro";
mkdirSync(root, { recursive: true, mode: 0o700 });
const records = readdirSync(root)
  .filter((f) => /^(oui|kisei)\d{12}\.json$/.test(f))
  .sort()
  .map((file) => {
    const { season, moves, winner } = JSON.parse(
      readFileSync(root + "/" + file),
    );
    const oui = file.startsWith("oui");
    if (
      !Number.isInteger(season) ||
      season < (oui ? 53 : 90) ||
      season > (oui ? 65 : 95) ||
      !["black", "white"].includes(winner) ||
      !moves.length
    )
      throw Error("Unreviewed input");
    return { moves, winner, holdout: season >= (oui ? 64 : 94), oui };
  });
const trainGames = records.filter((g) => !g.holdout),
  testGames = records.filter((g) => g.holdout);
if (trainGames.length < 20 || testGames.length < 10)
  throw Error("Insufficient reviewed data");
const keys = Object.keys(base),
  scale = keys.map((k) => base[k]);
const vec = (f) => keys.map((k, i) => (f[k] * scale[i]) / 100);
const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
const seen = new Set(),
  games = new Set();
const tactics = Array.from({ length: 3 }, () => ({
  positions: 0,
  check: 0,
  drop: 0,
  capture: 0,
  promote: 0,
}));
let teacher = await engine();
const clip = (x, max) => Math.max(-max, Math.min(max, x));
async function samples(group, holdout) {
  const rows = [];
  for (const { moves, winner } of group) {
    if (extend) console.log("Game", games.size + 1);
    const digest = moves.join(" ");
    if (games.has(digest)) throw Error("Duplicate record");
    games.add(digest);
    const p = new Position();
    teacher.reset();
    for (const [i, usi] of moves.entries()) {
      const key = p.sfen,
        sign = side(p.color);
      const m = p.createMoveByUSI(usi);
      if (!m || !p.isValidMove(m)) throw Error("Invalid game");
      // Exclude prior training positions even when two opening lines transpose.
      if (holdout && seen.has(key)) {
        p.doMove(m);
        continue;
      }
      if (!holdout) seen.add(key);
      const movesHere = legal(p);
      const which = movesHere.findIndex((x) => x.usi === usi);
      if (which < 0) throw Error("Move not in legal set");
      const before = vec(features(p));
      const options = movesHere.map((x) => {
        p.doMove(x, { ignoreValidation: true });
        const a = vec(features(p)).map((v, j) => sign * (v - before[j]));
        p.undoMove(x);
        return a;
      });
      let cp = null;
      // Alternate sides in each four-ply block. Keep the original test sampling.
      if (extend && !holdout ? i % 4 === 0 || i % 4 === 3 : i % 6 === 0) {
        const info = await teacher.go({
          position: "position sfen " + key,
          depth: extend && !holdout ? 5 : 4,
        });
        if (Number.isFinite(info.cp)) cp = clip((sign * info.cp) / 100, 15);
      }
      rows.push({ before, options, which, cp, outcome: side(winner) });
      p.doMove(m);
      if (!holdout) {
        const t = tactics[i < 30 ? 0 : i < 80 ? 1 : 2];
        t.positions++;
        if (p.checked) t.check++;
        if (!(m.from instanceof Square)) t.drop++;
        if (m.capturedPieceType) t.capture++;
        if (m.promote) t.promote++;
      }
    }
  }
  return rows;
}
let train, test;
try {
  train = await samples(trainGames, false);
  if (extend) {
    teacher.terminate();
    teacher = await engine();
  }
  test = await samples(testGames, true);
} finally {
  teacher.terminate();
}
// Multinomial logistic likelihood over every legal move. Huber regression anchors
// the same 8 coefficients to engine scores and a weak outcome target.
function measure(rows, w, grad) {
  let nll = 0,
    top = 0,
    mae = 0,
    labels = 0;
  for (const { before, options, which, cp, outcome } of rows) {
    const logits = options.map((a) => dot(a, w));
    const max = Math.max(...logits);
    let z = 0,
      ties = 0;
    for (const l of logits) {
      z += Math.exp(l - max);
      if (l === max) ties++;
    }
    nll += Math.log(z) + max - logits[which];
    if (logits[which] === max) top += 1 / ties;
    if (grad)
      for (let k = 0; k < options.length; k++) {
        const d = Math.exp(logits[k] - max) / z - Number(k === which);
        for (let j = 0; j < w.length; j++) grad[j] += d * options[k][j];
      }
    if (cp !== null) {
      const pred = dot(before, w);
      labels++;
      mae += Math.abs(pred - cp);
      if (grad) {
        const d = 1.8 * clip(pred - (0.9 * cp + 0.1 * outcome * 6), 3);
        for (let j = 0; j < w.length; j++) grad[j] += d * before[j];
      }
    }
  }
  if (!labels) throw Error("Missing engine labels");
  return {
    nll: +(nll / rows.length).toFixed(4),
    top1: +((top / rows.length) * 100).toFixed(2),
    maeCp: +((100 * mae) / labels).toFixed(1),
  };
}
const start = keys.map((k, i) => (extend ? previous.weights[k] / scale[i] : 1));
let w = start;
for (let epoch = 0; epoch < (extend ? 60 : 45); epoch++) {
  const g = w.map(() => 0);
  measure(train, w, g);
  w = w.map(
    (v, i) =>
      1 +
      clip(
        v -
          1 -
          (extend ? 0.035 : 0.075) * (g[i] / train.length + 0.08 * (v - 1)),
        0.4,
      ),
  );
}
const weights = Object.fromEntries(
  keys.map((k, i) => [k, +(scale[i] * w[i]).toFixed(2)]),
);
const summary = (set, rows) => ({
  games: set.length,
  oui: set.filter((x) => x.oui).length,
  kisei: set.filter((x) => !x.oui).length,
  positions: rows.length,
  engineLabels: rows.filter((x) => x.cp !== null).length,
});
const result = {
  weights,
  train: summary(trainGames, train),
  test: summary(testGames, test),
  baseline: measure(test, start),
  candidate: measure(
    test,
    keys.map((k, i) => weights[k] / scale[i]),
  ),
  tactics: tactics.map((t) => ({
    positions: t.positions,
    ...Object.fromEntries(
      ["check", "drop", "capture", "promote"].map((k) => [
        k,
        +((100 * t[k]) / t.positions).toFixed(1),
      ]),
    ),
  })),
};
validateResearch(result);
writeFileSync(`private/${output}.tmp`, JSON.stringify(result, null, 2) + "\n", {
  mode: 0o600,
});
renameSync(`private/${output}.tmp`, `private/${output}.json`);
console.log(result);
