import { score } from "./match.js";
// Unit of inference = one opening played twice with reversed colors.
export function gate(games, trial) {
  let better = 0,
    worse = 0;
  if (games.length % 2 || !games.length) throw Error("Need complete pairs");
  const seen = new Set();
  for (let i = 0; i < games.length; i += 2) {
    const pair = games.slice(i, i + 2),
      key = pair[0].opening.join(" ");
    if (
      seen.has(key) ||
      pair[1].opening.join(" ") !== key ||
      pair[0].challenger === pair[1].challenger
    )
      throw Error("Invalid pair");
    seen.add(key);
    const s = score(pair).rate;
    if (s > 0.5) better++;
    if (s < 0.5) worse++;
  }
  const n = better + worse;
  let term = 2 ** -n,
    p = term;
  for (let i = 1; i <= worse; i++) {
    term *= (n - i + 1) / i;
    p += term;
  }
  if (n > 900) throw Error("Use at most 900 pairs");
  const alpha = 0.05 / (trial * (trial + 1));
  return {
    ...score(games),
    better,
    worse,
    p,
    alpha,
    accepted: n >= 10 && score(games).rate > 0.5 && p < alpha,
  };
}
