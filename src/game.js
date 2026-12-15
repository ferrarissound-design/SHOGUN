import {
  countNotExistingPieces,
  Record,
  Position,
  Move,
  Square,
  handPieceTypes,
  movableDirections,
  resolveMoveType,
  isPromotableRank,
  judgeJishogiDeclaration,
  JishogiDeclarationRule,
  importKIF,
  importCSA,
  formatMove,
  reverseColor,
} from "tsshogi";
export const side = (c) => (c === "black" ? 1 : -1);
export const names = { black: "先手", white: "後手" };
export function legal(p, tactical = false) {
  const out = [],
    c = p.color;
  for (const from of p.board.listSquaresByColor(c)) {
    const piece = p.board.at(from);
    for (const d of movableDirections(piece)) {
      const long = resolveMoveType(piece, d) === "long";
      for (let to = from.neighbor(d); to.valid; to = to.neighbor(d)) {
        const target = p.board.at(to);
        if (target?.color === c || target?.type === "king") break;
        const promo =
          piece.isPromotable() &&
          (isPromotableRank(c, to.rank) || isPromotableRank(c, from.rank));
        if (!tactical || promo || target) {
          const m = p.createMove(from, to);
          if (promo && p.isValidMove(m.withPromote()))
            out.push(m.withPromote());
          if ((!tactical || target) && p.isValidMove(m)) out.push(m);
        }
        if (!long || target) break;
      }
    }
  }
  if (!tactical)
    for (const type of handPieceTypes) {
      if (!p.hand(c).count(type)) continue;
      for (const sq of Square.all)
        if (!p.board.at(sq)) {
          const m = p.createMove(type, sq);
          if (p.isValidMove(m)) out.push(m);
        }
    }
  return out;
}
// Walk only the active line, including when resuming a saved game.
export function recentPlay(record) {
  const quietMoves = [],
    positions = [],
    lostPawns = [];
  for (
    let reply = record.current;
    reply?.prev && positions.length < 8;
    reply = reply.prev.prev
  ) {
    const own = reply.prev;
    positions.push(own.sfen);
    const m = own.move;
    quietMoves.push(
      m?.from instanceof Square &&
        !m.capturedPieceType &&
        !m.promote &&
        !own.isCheck &&
        !own.prev?.isCheck
        ? m.usi
        : null,
    );
    if (
      own.move?.usi?.startsWith("P*") &&
      reply.move?.capturedPieceType === "pawn" &&
      reply.move.to.usi === own.move.to.usi &&
      !own.isCheck &&
      !own.prev?.isCheck
    )
      lostPawns.push(own.move.usi);
  }
  return { positions, lostPawns, quietMoves };
}
export function ending(r, moves = legal(r.position)) {
  const p = r.position;
  if (r.repetition) {
    // Count only the moves between identical positions. A custom start may already be in check.
    const continuous = { black: true, white: true };
    let seen = 0;
    for (let n = r.current; n; n = n.prev) {
      if (n.sfen === r.current.sfen && ++seen === 4) break;
      if (!n.isCheck) continuous[reverseColor(n.nextColor)] = false;
    }
    const offender = ["black", "white"].find((c) => continuous[c]);
    return offender
      ? { winner: reverseColor(offender), reason: "連続王手の千日手" }
      : { winner: null, reason: "千日手" };
  }
  if (!moves.length)
    return {
      winner: reverseColor(p.color),
      reason: p.checked ? "詰み" : "合法手なし",
    };
  if (
    judgeJishogiDeclaration(JishogiDeclarationRule.GENERAL27, p, p.color) ===
    "win"
  )
    return { winner: p.color, reason: "入玉宣言（27点法）" };
  return null;
}
export function play(r, usi) {
  const move = r.position.createMoveByUSI(usi);
  if (!move || move.capturedPieceType === "king" || !r.append(move))
    throw Error("非合法手 " + usi);
}
export function parseGame(text, csa) {
  const data = csa ? importCSA(text) : importKIF(text);
  if (data instanceof Error) throw data;
  const r = new Record(data.initialPosition.clone());
  for (const color of ["black", "white"])
    if (!r.position.board.findKing(color)) throw Error("玉がありません");
  if (r.position.board.isChecked(reverseColor(r.position.color)))
    throw Error("初期局面が不正です");
  if (Object.values(countNotExistingPieces(r.position)).some((n) => n < 0))
    throw Error("駒数が不正です");
  let end = ending(r);
  for (const n of data.moves.slice(1)) {
    if (!(n.move instanceof Move)) {
      if (
        !end &&
        ["resign", "mate", "timeout", "foulLose"].includes(n.move.type)
      )
        end = { winner: reverseColor(r.position.color), reason: n.displayText };
      if (
        !end &&
        ["enteringOfKing", "foulWin", "winByDefault"].includes(n.move.type)
      )
        end = { winner: r.position.color, reason: n.displayText };
      if (!end && ["draw", "impass", "repetitionDraw"].includes(n.move.type))
        end = { winner: null, reason: n.displayText };
      break;
    }
    if (end) throw Error("終局後の指し手");
    play(r, n.move.usi);
    end = ending(r);
  }
  return { r, end };
}
export function pvText(p, pv) {
  const pos = p.clone(),
    str = [];
  for (const u of pv) {
    const m = pos.createMoveByUSI(u);
    if (!m || !pos.isValidMove(m)) break;
    str.push(formatMove(pos, m));
    pos.doMove(m);
  }
  return str;
}
export function decode(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift-jis").decode(bytes);
  }
}
export function restore(list, start) {
  const r = new Record(start ? Position.newBySFEN(start) : undefined);
  for (const u of list) play(r, u);
  return r;
}
