export function parseInfo(line) {
  const pv = line.match(/ pv (.+)/),
    score = line.match(/score (cp|mate) ([+-]?\d+|[+-])/);
  if (!pv || !score) return;
  const n = (k) =>
    Number(line.match(new RegExp(" " + k + " (\\d+)"))?.[1] || 0);
  const moves = pv[1].trim().split(/\s+/);
  return {
    move: moves[0],
    pv: moves,
    cp:
      score[1] === "mate"
        ? score[2].startsWith("-")
          ? -30000
          : 30000
        : Number(score[2]),
    depth: n("depth"),
    nodes: n("nodes"),
    nps: n("nps"),
  };
}
export async function yane(factory, config = {}) {
  const e = await factory(config);
  let dispatch;
  e.addMessageListener((line) => dispatch?.(line));
  const send = (c) => e.postMessage(c);
  await new Promise((resolve) => {
    dispatch = (line) => {
      if (line === "readyok") resolve();
    };
    for (const cmd of [
      "usi",
      "setoption name Threads value 1",
      "setoption name USI_Hash value 16",
      "setoption name PvInterval value 40",
      "isready",
    ])
      send(cmd);
  });
  return {
    terminate: () => e.terminate(),
    reset: () => send("usinewgame"),
    go: ({ position, ms, depth, level = 21, report = () => {} }) =>
      new Promise((resolve) => {
        let latest = {};
        dispatch = (line) => {
          if (line.startsWith("bestmove"))
            resolve({ ...latest, move: line.split(" ")[1] });
          else {
            const info = parseInfo(line);
            if (info) {
              latest = info;
              report(info);
            }
          }
        };
        send("setoption name SkillLevel value " + Math.min(20, level - 1));
        send(position);
        send(depth ? "go depth " + depth : "go movetime " + ms);
      }),
  };
}
