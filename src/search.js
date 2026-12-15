import { reverseColor, Square, handPieceTypes, Position } from "tsshogi";
import { legal, side } from "./game.js";
const value = {
  pawn: 100,
  lance: 310,
  knight: 335,
  silver: 465,
  gold: 540,
  bishop: 820,
  rook: 990,
  king: 0,
  promPawn: 560,
  promLance: 550,
  promKnight: 555,
  promSilver: 555,
  horse: 1050,
  dragon: 1230,
};
export const base = {
  material: 100,
  reserve: 108,
  advance: 6,
  shield: 38,
  pressure: 12,
  center: 4,
  shelter: 48,
  open: 32,
};
export function features(p) {
  const f = {
    material: 0,
    reserve: 0,
    advance: 0,
    shield: 0,
    pressure: 0,
    center: 0,
    shelter: 0,
    open: 0,
  };
  const kings = {
    black: p.board.findKing("black"),
    white: p.board.findKing("white"),
  };
  for (const sq of Square.all) {
    const a = p.board.at(sq);
    if (!a) continue;
    const s = side(a.color),
      k = kings[a.color],
      e = kings[s === 1 ? "white" : "black"];
    if (a.type === "king") {
      f.shelter += s * (Math.abs(5 - sq.file) * 0.22 - (4 + s * (5 - sq.rank)));
      continue;
    }
    if (a.type === "pawn" && [2, 7].includes(s === 1 ? sq.file : 10 - sq.file))
      f.open += s * Math.min(2, 2 + s * (5 - sq.rank));
    f.material += (s * value[a.type]) / 100;
    f.advance += 5 - sq.rank;
    f.center += s * (4 - Math.abs(5 - sq.file));
    if (
      k &&
      Math.max(Math.abs(k.file - sq.file), Math.abs(k.rank - sq.rank)) === 1
    )
      f.shield += s * (a.type === "gold" || a.type === "silver" ? 2 : 1);
    if (e)
      f.pressure +=
        s *
        Math.max(
          0,
          5 - Math.abs(e.file - sq.file) - Math.abs(e.rank - sq.rank),
        );
  }
  for (const t of handPieceTypes)
    f.reserve +=
      (value[t] * (p.blackHand.count(t) - p.whiteHand.count(t))) / 100;
  return f;
}
export function evaluate(p, w = base) {
  const f = features(p);
  let sum = 0;
  for (const k in f) sum += f[k] * w[k];
  return Math.round(sum);
}
const MATE = 30000,
  abort = Symbol();
const rank = (m) =>
  (value[m.capturedPieceType] || 0) * 16 +
  (m.promote ? 3000 : 0) -
  (m.capturedPieceType ? value[m.pieceType] : 0);
// Root only. The candidate has already been played. Do not forbid sacrifices.
function repetitionCost(p, m, recent, avoidDraw, retreat) {
  if (p.checked) return 0;
  const lost = recent.lostPawns;
  if (
    m.usi.startsWith("P*") &&
    (lost.includes(m.usi) || lost.length >= 2) &&
    p.board.hasPower(m.to, p.color) &&
    !p.board.hasPower(m.to, reverseColor(p.color)) &&
    legal(p, true).some((reply) => reply.to.usi === m.to.usi)
  ) {
    return lost.includes(m.usi) ? 135 : 70;
  }
  if (m.capturedPieceType || m.promote || !(m.from instanceof Square)) return 0;
  // The opponent can improve their position while our piece shuttles back and forth.
  // Never discourage escaping an attack just because it retraces a move.
  if (retreat) return 0;
  const [last, prior] = recent.quietMoves || [];
  const backtrack = last === m.to.usi + m.from.usi;
  const tempo = backtrack ? (prior === m.usi ? 90 : 40) : 0;
  if (!avoidDraw) return tempo;
  const key = p.sfen;
  return Math.max(
    tempo,
    30 * recent.positions.filter((sfen) => sfen === key).length,
  );
}
export function search(
  sfen,
  {
    recent,
    discouraged,
    ms = 300,
    maxDepth = 40,
    weights = base,
    book = {},
    report = () => {},
    limit = Infinity,
    random = Math.random,
  } = {},
) {
  const p = Position.newBySFEN(sfen),
    start = performance.now(),
    table = new Map(),
    path = new Set();
  let nodes = 0,
    best,
    initial = legal(p);
  const costs = new Map();
  const useHistory =
    recent?.positions.length && !p.checked && initial.length > 1;
  const avoidDraw = useHistory && evaluate(p, weights) * side(p.color) >= 0;
  const known = book[p.sfen];
  function visit(depth, alpha, beta, ply) {
    if (
      ++nodes > limit ||
      ((nodes & 31) === 0 && performance.now() - start >= ms)
    )
      throw abort;
    const quiet = depth <= 0,
      check = p.checked;
    const key = quiet ? null : p.sfen;
    if (key && path.has(key)) return { score: 0, pv: [] };
    const hit = key && table.get(key);
    if (hit && hit.depth >= depth && hit.exact) return hit;
    let score = -Infinity,
      pv = [];
    if (quiet) {
      if (!check || depth <= -4) {
        score = evaluate(p, weights) * side(p.color);
        if (depth <= -4 || score >= beta) return { score, pv };
        alpha = Math.max(alpha, score);
      }
    }
    const moves = ply ? legal(p, quiet && !check) : initial;
    if (!moves.length)
      return { score: quiet && !check ? score : ply - MATE, pv };
    const prior = hit?.pv[0];
    for (const m of moves) m.order = prior && m.usi === prior ? 1e6 : rank(m);
    moves.sort((a, b) => b.order - a.order);
    if (key) path.add(key);
    const low = alpha;
    for (const m of moves) {
      p.doMove(m, { ignoreValidation: true });
      // The adjusted root score is -child.score - cost, so shift the child window too.
      const cost = ply === 0 ? costs.get(m.usi) || 0 : 0;
      const child = visit(depth - 1, -beta - cost, -alpha - cost, ply + 1);
      p.undoMove(m);
      const adjusted =
        -child.score - (Math.abs(child.score) > 29000 ? 0 : cost);
      if (adjusted > score) {
        score = adjusted;
        pv = [m.usi, ...child.pv];
      }
      alpha = Math.max(alpha, score);
      if (alpha >= beta) break;
    }
    const result = { score, pv, depth, exact: score > low && score < beta };
    if (key) {
      path.delete(key);
      if (table.size < 30000) table.set(key, result);
    }
    return result;
  }
  // Prefer immediate mates, including non-capturing drops, even at shallow depth.
  for (const m of initial) {
    const retreat =
      useHistory &&
      m.from instanceof Square &&
      p.board.hasPower(m.from, reverseColor(p.color));
    p.doMove(m, { ignoreValidation: true });
    const mate = p.checked && !legal(p).length;
    if (useHistory) {
      const cost = repetitionCost(p, m, recent, avoidDraw, retreat);
      if (cost) costs.set(m.usi, cost);
    }
    p.undoMove(m);
    if (mate)
      return {
        move: m.usi,
        pv: [m.usi],
        depth: 1,
        cp: MATE - 1,
        nodes: 1,
        nps: 0,
      };
  }
  discouraged?.push(...costs.keys());
  if (known && !costs.has(known) && initial.some((m) => m.usi === known))
    return {
      move: known,
      pv: [known],
      book: true,
      cp: evaluate(p, weights) * side(p.color),
      depth: 0,
      nodes,
      nps: 0,
    };
  for (let d = 1; d <= maxDepth; d++) {
    try {
      const { score, pv } = visit(d, -Infinity, Infinity, 0);
      const elapsed = performance.now() - start;
      best = {
        move: pv[0],
        pv,
        depth: d,
        cp: score,
        nodes,
        nps: Math.round((nodes * 1000) / Math.max(1, elapsed)),
      };
      report(best);
      if (Math.abs(score) > 29000 || elapsed > ms * 0.7) break;
    } catch (err) {
      if (err !== abort) throw err;
      break;
    }
  }
  const safe = initial.filter((m) => !costs.has(m.usi));
  const pool = safe.length ? safe : initial;
  const move = pool[Math.floor(random() * pool.length)]?.usi;
  return (
    best || {
      move,
      pv: move ? [move] : [],
      depth: 0,
      cp: evaluate(p, weights) * side(p.color),
      nodes,
      nps: 0,
    }
  );
}
