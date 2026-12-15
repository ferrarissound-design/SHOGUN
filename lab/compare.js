import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { match, native, stats } from "./match.js";
import { gate } from "./gate.js";
import { base } from "../src/search.js";
import { restore, legal } from "../src/game.js";
import { validateResearch } from "./validate.js";
const extend = process.argv.includes("--extend");
const previous = JSON.parse(readFileSync("results/research.json"));
validateResearch(previous);
const model = extend
  ? JSON.parse(readFileSync("results/continued.json"))
  : previous;
const pairs = extend ? 20 : 12,
  initialSeed = extend ? 728319 : 417733,
  trial = extend ? 5 : 4;
validateResearch(model);
// Reproduce the original published model trials with their history-free search.
const options = { recent: null, limit: 900, random: () => 0 };
const games = [],
  seen = new Set();
let seed = initialSeed;
function opening() {
  for (;;) {
    const r = restore([]),
      line = [];
    for (let i = 0; i < 8; i++) {
      const moves = legal(r.position);
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const m = moves[Math.floor((moves.length * seed) / 4294967296)];
      line.push(m.usi);
      r.append(m);
    }
    if (!seen.has(r.position.sfen)) {
      seen.add(r.position.sfen);
      return line;
    }
  }
}
for (let pair = 0; pair < pairs; pair++) {
  const line = opening();
  for (const challenger of ["black", "white"]) {
    const players = [
      native({ ...options, weights: model.weights }),
      native({ ...options, weights: extend ? previous.weights : base }),
    ];
    if (challenger === "white") players.reverse();
    const game = await match(...players, line, Infinity, 120);
    games.push({ ...game, challenger });
  }
  console.log("Completed pairs", pair + 1);
}
const report = {
  pairs,
  limit: 900,
  cap: 120,
  seed: initialSeed,
  trial,
  ...gate(games, trial),
  candidate: stats(
    games.flatMap((g) => g.log.filter((x) => x.color === g.challenger)),
  ),
  original: stats(
    games.flatMap((g) => g.log.filter((x) => x.color !== g.challenger)),
  ),
};
mkdirSync("private", { recursive: true });
writeFileSync(
  extend ? "private/continued-games.json" : "private/compare.json",
  JSON.stringify(games),
  { mode: 0o600 },
);
writeFileSync(
  extend ? "results/continued-match.json" : "results/comparison.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(report);
