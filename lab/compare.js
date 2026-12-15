import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { match, native, stats } from "./match.js";
import { gate } from "./gate.js";
import { base } from "../src/search.js";
import { restore, legal } from "../src/game.js";
import { validateResearch } from "./validate.js";
const model = JSON.parse(readFileSync("results/research.json"));
validateResearch(model);
const options = { limit: 900, random: () => 0 };
const games = [],
  seen = new Set();
let seed = 417733;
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
for (let pair = 0; pair < 12; pair++) {
  const line = opening();
  for (const challenger of ["black", "white"]) {
    const players = [
      native({ ...options, weights: model.weights }),
      native({ ...options, weights: base }),
    ];
    if (challenger === "white") players.reverse();
    const game = await match(...players, line, Infinity, 120);
    games.push({ ...game, challenger });
  }
  console.log("Completed pairs", pair + 1);
}
const report = {
  pairs: 12,
  limit: 900,
  cap: 120,
  seed: 417733,
  trial: 4,
  ...gate(games, 4),
  candidate: stats(
    games.flatMap((g) => g.log.filter((x) => x.color === g.challenger)),
  ),
  original: stats(
    games.flatMap((g) => g.log.filter((x) => x.color !== g.challenger)),
  ),
};
mkdirSync("private", { recursive: true });
writeFileSync("private/compare.json", JSON.stringify(games), { mode: 0o600 });
writeFileSync(
  "results/comparison.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(report);
