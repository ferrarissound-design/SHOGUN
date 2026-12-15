// Local import of individually reviewed, freely accessible historical finals.
// Data is never uploaded. No batch download, login or scraping of paid archives.
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { parseGame, decode } from "../src/game.js";
const root = "private/reviewed";
for (const dir of [root, "private/pro"])
  mkdirSync(dir, { recursive: true, mode: 0o700 });
let added = 0;
for (const file of readdirSync(root)) {
  const match = /^(oui|kisei)(\d{12})\.kif$/i.exec(file);
  if (!match) continue;
  const series = match[1].toLowerCase(),
    year = +match[2].slice(0, 4),
    oui = series === "oui";
  const season = year - (oui ? 1959 : 1929);
  if (season < (oui ? 53 : 90) || season > (oui ? 65 : 95))
    throw Error("Outside reviewed seasons");
  const target = "private/pro/" + series + match[2] + ".json";
  if (existsSync(target)) continue;
  const data = decode(readFileSync(root + "/" + file));
  if (!data.includes(oui ? "王位戦" : "棋聖戦")) throw Error("Title mismatch");
  const line = data
    .split(/\r?\n/)
    .filter((l) => /^\s*\d+\s/.test(l))
    .join("\n");
  const { r, end } = parseGame(
    "手合割：平手\n手数----指手---------消費時間--\n" + line,
    false,
  );
  if (!end?.winner || r.length < 30) continue;
  writeFileSync(
    target,
    JSON.stringify({
      season,
      moves: r.moves.slice(1).map((n) => n.move.usi),
      winner: end.winner,
    }),
    { mode: 0o600, flag: "wx" },
  );
  added++;
}
console.log("Private games added", added);
