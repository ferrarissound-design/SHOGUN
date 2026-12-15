import test from "node:test";
import assert from "node:assert/strict";
import { Position, Record, exportKIF, exportCSA } from "tsshogi";
import { legal, restore, play, ending, parseGame } from "../src/game.js";
import { search } from "../src/search.js";
import { gate } from "../lab/gate.js";
import { readFileSync } from "node:fs";
test("平手 perft", () => {
  const p = new Position();
  function perft(d) {
    if (!d) return 1;
    let n = 0;
    for (const m of legal(p)) {
      assert(p.doMove(m));
      n += perft(d - 1);
      p.undoMove(m);
    }
    return n;
  }
  assert.deepEqual([1, 2, 3].map(perft), [30, 900, 25470]);
});
const has = (sfen, m) =>
  legal(Position.newBySFEN(sfen)).some((x) => x.usi === m);
test("二歩・行き所のない駒・打ち歩詰め・歩成", () => {
  const p = "3lkl3/9/4G4/9/3P5/9/9/9/4K4 b PNL 1";
  assert(!has(p, "P*6c"));
  assert(has(p, "P*7c"));
  assert(!has(p, "P*5b"));
  assert(!has(p, "N*1b"));
  assert(!has(p, "L*1a"));
  assert(has("4k4/9/9/9/9/9/9/9/4K4 b P 1", "P*5b"));
  const s = "4k4/P8/9/9/9/9/9/9/4K4 b - 1";
  assert(!has(s, "9b9a"));
  assert(has(s, "9b9a+"));
});
test("王手放置とピン", () => {
  assert(!has("4k4/9/9/4r4/9/9/P8/9/4K4 b - 1", "9g9f"));
  assert(!has("4k4/9/9/4r4/9/9/9/4G4/4K4 b - 1", "5h4h"));
});
test("成駒の捕獲で生駒を取得", () => {
  const r = restore(["5h5g"], "4k4/9/9/9/9/9/4+p4/4G4/4K4 b - 1");
  assert.equal(r.position.blackHand.count("pawn"), 1);
});
test("千日手", () => {
  const r = restore(
    Array(3).fill(["5i4i", "5a4a", "4i5i", "4a5a"]).flat(),
    "4k4/9/9/9/9/9/9/9/4K4 b - 1",
  );
  assert.deepEqual(ending(r), { reason: "千日手", winner: null });
});
test("連続王手の千日手", () => {
  const r = restore(
    Array(3).fill(["4c5c", "5a4a", "5c4c", "4a5a"]).flat(),
    "4k4/9/5R3/9/9/9/9/9/4K4 b - 1",
  );
  assert.deepEqual(ending(r), { reason: "連続王手の千日手", winner: "white" });
});
test("一手詰・独自探索", () => {
  const r = restore([], "4k4/9/4G4/9/9/9/9/9/K8 b G 1");
  const { move } = search(r.position.sfen);
  assert.equal(move, "G*5b");
  play(r, move);
  assert.deepEqual(ending(r), { reason: "詰み", winner: "black" });
});
test("入玉27点法", () => {
  const r = restore([], "PPPPKPPPP/3G1G3/9/9/9/9/9/9/4k4 b 2R2B 1");
  assert.equal(ending(r)?.winner, "black");
});
test("自作対局のKIF/CSA往復", () => {
  const moves = ["7g7f", "3c3d", "8h2b+", "3a2b", "B*8h"];
  const r = restore(moves);
  assert.equal(r.length, moves.length);
  for (const [encode, csa] of [
    [exportKIF, false],
    [exportCSA, true],
  ]) {
    const data = parseGame(encode(r), csa);
    assert.equal(data.r.usi, r.usi);
  }
});
test("統計ゲートが少数局・重複を棄却し有意な改善のみ採用", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({
    challenger: i % 2 ? "white" : "black",
    winner: i % 2 ? "white" : "black",
    opening: [String(i >> 1)],
  }));
  assert(!gate(rows.slice(0, 6), 1).accepted);
  assert.throws(() => gate([...rows, ...rows], 1));
  assert(gate(rows, 1).accepted);
  assert(
    !gate(
      rows.map((x) => ({ ...x, winner: null })),
      1,
    ).accepted,
  );
});
test("初期局面が王手の連続王手", () => {
  const r = restore(
    Array(3).fill(["5i4i", "5g4g", "4i5i", "4g5g"]).flat(),
    "4k4/9/9/9/9/9/4r4/9/4K4 b - 1",
  );
  assert.deepEqual(ending(r), { reason: "連続王手の千日手", winner: "black" });
});
test("ベンチマーク全12局を合法手で再現", () => {
  const data = JSON.parse(readFileSync("results/bench.json"));
  for (const block of [...data.matches, data.nnueVsMaterial9]) {
    for (const game of block.games) {
      const r = restore([...game.opening, ...game.moves]);
      if (!["投了", "手数上限"].includes(game.reason))
        assert.deepEqual(ending(r), {
          winner: game.winner,
          reason: game.reason,
        });
    }
  }
});
import { validateResearch, validateChampion } from "../lab/validate.js";
test("公開モデルに棋譜・定跡・余分な属性を含めない", () => {
  const report = JSON.parse(readFileSync("results/research.json"));
  validateResearch(report);
  validateChampion(JSON.parse(readFileSync("public/model.json")));
  assert.throws(() =>
    validateChampion({ version: 1, weights: report.weights, book: {} }),
  );
  assert.throws(() => validateResearch({ ...report, moves: [] }));
  assert.throws(() =>
    validateResearch({
      ...report,
      weights: { ...report.weights, material: NaN },
    }),
  );
  assert.throws(() =>
    validateResearch({ ...report, test: { ...report.test, sfen: "hidden" } }),
  );
  assert.throws(() =>
    validateResearch({
      ...report,
      tactics: report.tactics.map((t) => ({ ...t, positions: 1 })),
    }),
  );
  assert.equal(
    report.tactics.reduce((sum, t) => sum + t.positions, 0),
    report.train.positions,
  );
});
import { validateComparison } from "../lab/validate.js";
test("追加学習の検証集合と公開対局集計", () => {
  const original = JSON.parse(readFileSync("results/research.json"));
  const next = JSON.parse(readFileSync("results/continued.json"));
  validateResearch(next);
  assert.deepEqual(next.test, original.test);
  assert.deepEqual(next.tactics, original.tactics);
  assert.equal(next.train.positions, original.train.positions);
  assert(next.train.engineLabels > original.train.engineLabels);
  assert.notDeepEqual(next.weights, original.weights);
  const match = JSON.parse(readFileSync("results/continued-match.json"));
  validateComparison(match);
  assert.throws(() => validateComparison({ ...match, games: [] }));
  assert.throws(() =>
    validateComparison({ ...match, accepted: !match.accepted }),
  );
});
import { recentPlay } from "../src/game.js";
test("自動対局で歩を続けて失った局面では、同じ無防備な歩打ちを避ける", () => {
  const r = restore(
    ["P*8h", "7i8h", "P*8f", "8g8f", "P*8g", "8h8g"],
    "+B1s2gbn1/4gk2l/3pspp1p/4r2p1/1N7/2S2P3/1P1Pp1P1P/L2R1G3/2G1K1SNL w NL3P4p 1",
  );
  const recent = recentPlay(r);
  assert.deepEqual(recent.lostPawns, ["P*8g", "P*8f", "P*8h"]);
  const options = {
    weights: JSON.parse(readFileSync("results/continued.json")).weights,
    ms: Infinity,
    limit: 900,
    random: () => 0,
  };
  const sfen = r.position.sfen;
  assert.equal(search(sfen, options).move, "P*8h");
  const result = search(sfen, { ...options, recent });
  assert.notEqual(result.move, "P*8h");
  assert(has(sfen, result.move));
  r.goto(0);
  assert.deepEqual(recentPlay(r).lostPawns, []);
});
test("王手・合駒・守りのある歩打ちは繰り返しでも除外しない", () => {
  for (const [sfen, move] of [
    ["4k4/9/9/9/9/9/9/9/4K4 b P 1", "P*5b"],
    ["4k4/9/9/4r4/9/9/9/9/4K4 b P 1", "P*5f"],
    ["4k4/9/9/4r4/9/9/4G4/9/4K4 b P 1", "P*5f"],
  ]) {
    const recent = { positions: [sfen], lostPawns: [move] };
    const result = search(sfen, { recent, book: { [sfen]: move } });
    assert.equal(result.book, true);
    assert.equal(result.move, move);
  }
});
test("互角で同じ局面に戻る定跡を優先せず、詰みを優先する", () => {
  const r = restore(["5i4i", "5a4a", "4i5i"], "4k4/9/9/9/9/9/9/9/4K4 b - 1");
  const key = r.position.sfen;
  const result = search(key, {
    recent: recentPlay(r),
    book: { [key]: "4a5a" },
    maxDepth: 1,
  });
  assert(!result.book);
  const mate = "4k4/9/4G4/9/9/9/9/9/K8 b G 1";
  assert.equal(
    search(mate, { recent: recentPlay(r), book: { [mate]: "9i8i" } }).move,
    "G*5b",
  );
});
test("相手だけが駒組みを進める角の往復を抑える", () => {
  const r = restore(
    ["8h7i", "7c7d"],
    "lnsgkgsnl/7b1/p1pppp1pp/6p2/9/1r5P1/P1PPPPP1P/1BGSKS1R1/LN3G1NL b Pp 1",
  );
  const options = {
    weights: JSON.parse(readFileSync("results/continued.json")).weights,
    maxDepth: 1,
    ms: Infinity,
  };
  const sfen = r.position.sfen;
  assert.equal(search(sfen, options).move, "7i8h");
  const discouraged = [];
  const result = search(sfen, {
    ...options,
    recent: recentPlay(r),
    discouraged,
  });
  assert(discouraged.includes("7i8h"));
  assert.notEqual(result.move, "7i8h");
  assert(has(sfen, result.move));
  // A pawn drop attacking the bishop makes the retreat necessary.
  play(r, "7i8h");
  play(r, "P*8g");
  const key = r.position.sfen;
  assert(
    search(key, { ...options, recent: recentPlay(r), book: { [key]: "8h7i" } })
      .book,
  );
});
