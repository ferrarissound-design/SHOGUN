import { parseMoves, Position } from "tsshogi";
import { readFileSync, writeFileSync } from "node:fs";
import { restore } from "../src/game.js";
// curl -fsSL 'https://ja.wikisource.org/w/api.php?action=query&format=json&prop=revisions&rvprop=content%7Cids&revids=192896' > private/wiki.json
const rev = JSON.parse(readFileSync(process.argv[2])).query.pages["3675"]
  .revisions[0];
if (rev.revid !== 192896) throw Error("Revision mismatch");
const text = rev["*"]
  .split("まで")[0]
  .split("\n")
  .filter((s) => s.startsWith("|") && s.includes("||"))
  .map((l) => l.replace("||", "△").replace("|", "▲"))
  .join("")
  .slice(0, -1);
const [line, err] = parseMoves(new Position(), text);
if (err || line.length !== 133) throw err || Error("Missing moves");
const moves = line.map((m) => m.usi);
restore(moves);
writeFileSync(
  "private/1607.json",
  JSON.stringify(
    {
      title: "1607年6月 初代大橋宗桂 対 本因坊算砂",
      source: "https://ja.wikisource.org/w/index.php?oldid=192896",
      credit: "日本語版ウィキソースの投稿者。指し手をUSI形式に変換。",
      license: "https://creativecommons.org/licenses/by-sa/4.0/",
      winner: "black",
      moves,
    },
    null,
    2,
  ),
);
