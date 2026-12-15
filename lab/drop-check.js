import { recentPlay, restore, play, legal } from "../src/game.js";
import { readFileSync } from "node:fs";
import { search } from "../src/search.js";
const read = (p) => JSON.parse(readFileSync(p)),
  original = read("results/research.json").weights,
  next = read("results/continued.json").weights;
let total = 0,
  after = 0,
  tested = 0,
  before = 0;
for (const g of read("private/continued-games.json")) {
  const r = restore(g.opening);
  for (const t of g.log) {
    const recent = recentPlay(r),
      p = r.position;
    if (
      recent.lostPawns.length &&
      !p.checked &&
      legal(p).some((m) => recent.lostPawns.includes(m.usi))
    ) {
      tested++;
      const opt = {
        ms: Infinity,
        limit: 900,
        random: () => 0,
        weights: t.color === g.challenger ? next : original,
      };
      const risky = (u) => {
        if (!recent.lostPawns.includes(u)) return false;
        const m = p.createMoveByUSI(u);
        p.doMove(m);
        const bad =
          !p.checked &&
          !p.board.hasPower(m.to, t.color) &&
          legal(p, true).some((x) => x.to.usi === m.to.usi);
        p.undoMove(m);
        return bad;
      };
      before += Number(risky(search(p.sfen, opt).move));
      after += Number(risky(search(p.sfen, { ...opt, recent }).move));
    }
    play(r, t.move);
    total++;
  }
}
console.log({ total, tested, before, after });
