import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  existsSync,
  renameSync,
} from "node:fs";
import { Position, Record } from "tsshogi";
import { features, base, evaluate } from "../src/search.js";
import { side, restore, play, parseGame, decode, ending } from "../src/game.js";
import { match, native, stats } from "./match.js";
import { engine } from "./engine.js";
import { gate } from "./gate.js";
const read = (path) => JSON.parse(readFileSync(path));
const save = (path, data) => {
  writeFileSync(path + ".tmp", JSON.stringify(data, null, 2));
  renameSync(path + ".tmp", path);
};
const privateMode = process.argv.includes("--local");
const dir = privateMode ? "private/local" : "public";
mkdirSync("private/import", { recursive: true });
mkdirSync(dir, { recursive: true });
const get = (key, n) => {
  const v = Number(process.env[key] || n);
  if (!Number.isInteger(v) || v < 1) throw Error(key);
  return v;
};
const pairs = get("PAIRS", 2),
  training = get("GAMES", 2),
  limit = get("NODES", 900),
  cap = get("PLIES", 120);
if (pairs > 900) throw Error("PAIRS <= 900");
const history = existsSync(dir + "/history.json")
  ? read(dir + "/history.json")
  : [];
const trial = history.length + 1,
  champion = existsSync(dir + "/model.json") ? read(dir + "/model.json") : {};
const candidate = {
  version: (champion.version || 0) + 1,
  weights: { ...base, ...champion.weights },
  book: { ...champion.book },
};
const path = "private/" + (privateMode ? "local-" : "run-") + trial;
mkdirSync(path, { recursive: true });
const w = candidate.weights;
let seed = trial * 739381;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)];
const player = (model) => native({ ...model, limit, random: () => 0 });
const games = [],
  openings = new Set(),
  trainPositions = new Set(),
  counts = {},
  strategies = {},
  tactics = [],
  mates = [],
  errors = [];
const seen = new Set();
function opening(test) {
  // Start evaluation games from held-out positions, without recycling a training game.
  for (let attempt = 0; attempt < 5000; attempt++) {
    const b = [
      "7g7f",
      "2g2f",
      "5g5f",
      "6g6f",
      "3g3f",
      "4g4f",
      "1g1f",
      "9g9f",
      "3i4h",
      "7i6h",
      "6i7h",
      "4i3h",
    ];
    const rotate = (u) =>
      u
        .split("")
        .map((c) =>
          +c ? 10 - Number(c) : String.fromCharCode(202 - c.charCodeAt(0)),
        )
        .join("");
    const line = [pick(b), rotate(pick(b)), pick(b), rotate(pick(b))];
    let r;
    try {
      r = restore(line);
    } catch {
      continue;
    }
    const key = r.position.sfen;
    if (openings.has(key) || (test && trainPositions.has(key))) continue;
    openings.add(key);
    return line;
  }
  throw Error("No unused opening");
}
for (let i = 0; i < training; i++) {
  const game = await match(
    player(champion),
    player(champion),
    opening(false),
    Infinity,
    cap,
  );
  games.push(game);
}
save(path + "/selfplay.json", games);
const samples = games.map((g) => ({
  r: restore([...g.opening, ...g.log.map((x) => x.move)]),
  end: g,
}));
if (privateMode && existsSync("private/1607.json")) {
  const classic = read("private/1607.json");
  samples.push({ r: restore(classic.moves), end: { winner: classic.winner } });
}
if (privateMode)
  for (const file of readdirSync("private/import")) {
    if (/\.(kifu?|csa)$/i.test(file))
      samples.push(
        parseGame(
          decode(readFileSync("private/import/" + file)),
          /\.csa$/i.test(file),
        ),
      );
  }
const teacher = await engine();
try {
  for (const { r: record, end } of samples) {
    const r = new Record(record.initialPosition.clone());
    const moves = record.moves.slice(1).map((n) => n.move.usi);
    const hash = r.position.sfen + " " + moves.join(" ");
    if (seen.has(hash)) continue;
    seen.add(hash);
    teacher.reset();
    let style = "居飛車系",
      previous;
    for (const [i, move] of moves.entries()) {
      const p = r.position,
        sfen = p.sfen,
        c = p.color,
        s = side(c),
        f = features(p);
      trainPositions.add(sfen);
      if (i === 20) {
        const rook = p.board
          .listSquaresByColor("black")
          .find((s) => p.board.at(s).type === "rook");
        style = !rook
          ? "分類外"
          : rook.file === 5
            ? "中飛車"
            : rook.file >= 6
              ? "振り飛車"
              : "居飛車系";
      }
      const info = await teacher.go({ position: r.usi, ms: 20 });
      if (!Number.isFinite(info.cp))
        throw Error("Teacher returned no evaluation");
      if (previous) {
        const loss = previous.cp + info.cp;
        if (loss >= 180)
          errors.push({
            ...previous,
            loss,
            loser: end?.winner != null && end.winner === c,
          });
        if (previous.i < 24 && loss < 180) {
          const key = previous.sfen;
          const row = (counts[key] ??= {});
          const bucket = (row[previous.move] ??= { visits: 0, weight: 0 });
          bucket.visits++;
          bucket.weight +=
            (previous.move === previous.best ? 2 : 1) +
            (end?.winner === previous.c ? 1 : 0);
        }
      }
      previous = { sfen, move, c, i, best: info.move, cp: info.cp };
      const target =
        0.85 * s * Math.max(-1800, Math.min(1800, info.cp)) +
        0.15 * (end?.winner ? side(end.winner) * 850 : 0);
      const delta = Math.max(-450, Math.min(450, target - evaluate(p, w)));
      // Normalized LMS with parameter bounds. The outcome supplies a weak extra target.
      const norm = 30 + Object.values(f).reduce((sum, v) => sum + v * v, 0);
      for (const k in w)
        w[k] = Math.max(
          base[k] * 0.6,
          Math.min(base[k] * 1.4, w[k] + (0.025 * delta * f[k]) / norm),
        );
      const m = p.createMoveByUSI(move);
      play(r, move);
      if (
        i >= 24 &&
        i < 90 &&
        (r.position.checked || m.promote || m.capturedPieceType)
      )
        tactics.push({
          sfen,
          move,
          check: r.position.checked,
          promotion: m.promote,
          capture: m.capturedPieceType,
          best: info.move,
        });
      if (
        Math.abs(info.cp) >= 29000 ||
        (i === moves.length - 1 && ending(r)?.reason === "詰み")
      )
        mates.push({ sfen, move: info.move, pv: info.pv });
    }
    const bucket = (strategies[style] ??= {
      games: 0,
      blackWins: 0,
      whiteWins: 0,
      draws: 0,
      unknown: 0,
    });
    bucket.games++;
    bucket[!end ? "unknown" : end.winner ? end.winner + "Wins" : "draws"]++;
    bucket.blackWinRate =
      bucket.games > bucket.unknown
        ? bucket.blackWins / (bucket.games - bucket.unknown)
        : null;
  }
} finally {
  teacher.terminate();
}
if (privateMode) {
  for (const [key, row] of Object.entries(counts))
    candidate.book[key] = Object.keys(row).sort(
      (a, b) => row[b].weight - row[a].weight,
    )[0];
  for (const m of mates)
    if (m.move && m.pv?.length === 1) candidate.book[m.sfen] = m.move;
} else delete candidate.book;
save(path + "/analysis.json", {
  counts,
  strategies,
  tactics,
  mates,
  errors: errors.sort((a, b) => b.loss - a.loss),
});
save(path + "/candidate.json", candidate);
save(path + "/champion.json", champion);
const results = [];
for (let i = 0; i < pairs; i++) {
  const line = opening(true);
  for (const challenger of ["black", "white"]) {
    const players = [player(candidate), player(champion)];
    if (challenger === "white") players.reverse();
    results.push({
      ...(await match(...players, line, Infinity, cap)),
      challenger,
    });
  }
}
save(path + "/evaluation.json", results);
const summary = {
  trial,
  training,
  pairs,
  limit,
  cap,
  teacherGames: seen.size,
  errors: errors.length,
  stats: stats(
    results.flatMap((g) => g.log.filter((x) => x.color === g.challenger)),
  ),
  ...gate(results, trial),
};
if (summary.accepted) save(dir + "/model.json", candidate);
save(dir + "/history.json", [...history, summary]);
console.log(summary);
