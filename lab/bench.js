import { engine } from "./engine.js";
import { native, external, match, stats, score } from "./match.js";
import { Position } from "tsshogi";
import { legal } from "../src/game.js";
import { writeFileSync } from "node:fs";
import os from "node:os";
import { Engine } from "zshogi";
import { parseInfo } from "../src/usi.js";
const openings = [
  ["7g7f", "3c3d"],
  ["2g2f", "8c8d"],
];
const puzzles = [
  "4k4/9/4G4/9/9/9/9/9/K8 b G 1",
  "8k/9/7G1/9/9/9/9/9/K8 b R 1",
  "k8/9/1S7/9/9/9/9/9/8K b G 1",
  "4k4/9/4S4/9/9/9/9/9/K8 b G 1",
  "8k/9/7B1/9/9/9/9/9/K8 b G 1",
  "8k/9/9/9/9/9/1s7/9/K8 w g 1",
];
const out = {
  cpu: os.cpus()[0].model,
  node: process.version,
  probes: {},
  matches: [],
};
const save = () =>
  writeFileSync(
    "results/bench.json",
    JSON.stringify(
      { ...out, peakRSSKiB: process.resourceUsage().maxRSS },
      null,
      2,
    ),
  );
for (const type of ["material9", "k-p", "zshogi", "shogun"]) {
  const e =
    type === "shogun"
      ? null
      : type === "zshogi"
        ? await Engine.init()
        : await engine(type);
  e?.reset?.();
  e?.run?.("isready");
  const probe = async (sfen) => {
    const r = {
      position: Position.newBySFEN(sfen),
      usi: "position sfen " + sfen,
    };
    const start = performance.now();
    const result =
      type === "zshogi"
        ? (e.run(r.usi),
          e.run("setoption name DepthLimit value 5"),
          parseInfo(
            e
              .run("go")
              .split("\n")
              .find((l) => l.includes(" pv ")) || "",
          ) || {})
        : await (e ? external(e) : native())(r, 150);
    return { ...result, elapsed: Math.round(performance.now() - start) };
  };
  const start = await probe(new Position().sfen);
  const mates = [];
  for (const sfen of puzzles) {
    const p = Position.newBySFEN(sfen);
    const solutions = legal(p)
      .filter((m) => {
        p.doMove(m);
        const ok = p.checked && !legal(p).length;
        p.undoMove(m);
        return ok;
      })
      .map((m) => m.usi);
    if (!solutions.length) throw Error(sfen);
    const { move } = await probe(sfen);
    mates.push({ sfen, solutions, move, correct: solutions.includes(move) });
  }
  out.probes[type] = { start, mates };
  console.log(type, start, mates.filter((x) => x.correct).length);
  e?.terminate?.();
  save();
}
const e = await engine();
try {
  for (const ms of [50, 200]) {
    const games = [];
    for (const opening of openings)
      for (const challenger of ["black", "white"]) {
        e.reset();
        const players = [native(), external(e)];
        if (challenger === "white") players.reverse();
        const game = await match(...players, opening, ms);
        games.push({ ...game, challenger });
        console.log(ms, challenger, game.winner, game.reason, game.log.length);
      }
    const rows = (same) =>
      stats(
        games.flatMap((g) =>
          g.log.filter((x) => (x.color === g.challenger) === same),
        ),
      );
    out.matches.push({
      ms,
      ...score(games),
      shogun: rows(true),
      yane: rows(false),
      games: games.map(({ log, ...g }) => ({
        ...g,
        moves: log.map((x) => x.move),
      })),
    });
    save();
  }
} finally {
  e.terminate();
}
const nn = await engine(),
  material = await engine("material9");
try {
  const games = [];
  for (const opening of openings)
    for (const challenger of ["black", "white"]) {
      nn.reset();
      material.reset();
      const players = [external(nn), external(material)];
      if (challenger === "white") players.reverse();
      const game = await match(...players, opening, 75);
      games.push({ ...game, challenger });
      console.log(
        "NNUE as",
        challenger,
        game.winner,
        game.reason,
        game.log.length,
      );
    }
  out.nnueVsMaterial9 = {
    ms: 75,
    ...score(games),
    games: games.map(({ log, ...g }) => ({
      ...g,
      moves: log.map((x) => x.move),
    })),
  };
  save();
} finally {
  nn.terminate();
  material.terminate();
}
