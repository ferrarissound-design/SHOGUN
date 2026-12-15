import { recentPlay, ending, legal, restore, play } from "../src/game.js";
import { search } from "../src/search.js";
export const native =
  (model = {}) =>
  (r, ms) =>
    search(r.position.sfen, { ms, recent: recentPlay(r), ...model });
export const external = (e) => (r, ms) => e.go({ position: r.usi, ms });
export async function match(black, white, opening, ms, cap = 200) {
  const r = restore(opening),
    log = [];
  while (true) {
    const moves = legal(r.position);
    const result = ending(r, moves);
    if (result || r.length >= cap)
      return {
        opening,
        log,
        ...(result || { reason: "手数上限", winner: null }),
      };
    const color = r.position.color,
      start = performance.now();
    const {
      move,
      depth = 0,
      cp,
      nodes = 0,
      nps = 0,
    } = await (color === "black" ? black : white)(r, ms);
    const elapsed = Math.round(performance.now() - start);
    if (move === "resign")
      return {
        opening,
        log,
        reason: "投了",
        winner: color === "black" ? "white" : "black",
      };
    if (!moves.some((m) => m.usi === move))
      throw Error([r.usi, move].join(" / "));
    log.push({
      sfen: r.position.sfen,
      color,
      move,
      cp,
      depth,
      nodes,
      nps,
      elapsed,
    });
    play(r, move);
  }
}
export function stats(rows) {
  const mean = (k) =>
    Math.round(
      (rows.reduce((s, x) => s + x[k], 0) / Math.max(1, rows.length)) * 10,
    ) / 10;
  return {
    moves: rows.length,
    depth: mean("depth"),
    nps: mean("nps"),
    ms: mean("elapsed"),
  };
}
export function score(games) {
  const n = games.length,
    wins = games.filter((g) => g.winner === g.challenger).length,
    draws = games.filter((g) => !g.winner).length;
  const rate = (wins + draws / 2) / n;
  return {
    wins,
    draws,
    losses: n - wins - draws,
    rate,
    deltaElo:
      rate > 0 && rate < 1
        ? Math.round(400 * Math.log10(rate / (1 - rate)))
        : null,
  };
}
