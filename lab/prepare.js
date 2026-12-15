import {
  readdirSync,
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import {
  validateResearch,
  validateChampion,
  validateHistory,
  validateComparison,
} from "./validate.js";
import assert from "node:assert/strict";
validateHistory(JSON.parse(readFileSync("public/history.json")));
validateChampion(JSON.parse(readFileSync("public/model.json")));
validateResearch(JSON.parse(readFileSync("results/research.json")));
validateResearch(JSON.parse(readFileSync("results/continued.json")));
for (const name of ["comparison", "continued-match"])
  validateComparison(JSON.parse(readFileSync("results/" + name + ".json")));
const allowed = new Set([
  "GPL.txt",
  "Yuji-OFL.txt",
  "history.json",
  "ink.webp",
  "isolate.js",
  "lucide.txt",
  "model.json",
  "players.webp",
  "tsshogi.txt",
  "worker.js",
  "yuji.ttf",
  "engine",
  "source",
]);
for (const name of readdirSync("public"))
  assert(allowed.has(name), "Unexpected public asset");
import { execFileSync } from "node:child_process";
mkdirSync("public/engine", { recursive: true });
import { prepareEngine } from "./pool.js";
prepareEngine("k-p");
for (const [dir, names] of Object.entries({
  "public/engine": [
    "package.json",
    "icons.svg",
    "project.tar.gz",
    "usi.js",
    "research.json",
    "continued.json",
    "data-use.md",
    "bench.json",
    "yaneuraou.k-p.js",
    "yaneuraou.k-p.wasm",
    "yaneuraou.k-p.worker.js",
  ],
  "public/source": ["YaneuraOu.wasm.tar.gz", "petite.cpp.gz", "zshogi.tar.gz"],
})) {
  for (const f of readdirSync(dir, { withFileTypes: true }))
    assert(
      f.isFile() && names.includes(f.name),
      "Unexpected distribution file",
    );
}
const icons =
  "volume-2 volume-x settings swords book-open chart-no-axes-combined lightbulb undo-2 flag plus activity brain-circuit scroll-text download upload rotate-ccw chevron-right chevron-left skip-back skip-forward play pause circle-stop x refresh-cw circle-help flip-vertical-2 cpu history save clock-3 target chevrons-right gauge step-back step-forward arrow-right-left".split(
    " ",
  );
writeFileSync(
  "public/engine/icons.svg",
  '<svg xmlns="http://www.w3.org/2000/svg">' +
    icons
      .map(
        (i) =>
          '<symbol id="' +
          i +
          '" viewBox="0 0 24 24">' +
          readFileSync("node_modules/lucide-static/icons/" + i + ".svg", "utf8")
            .split(/<svg[^>]*>/)[1]
            .split("</svg>")[0] +
          "</symbol>",
      )
      .join("") +
    "</svg>",
);
execFileSync("tar", [
  "czf",
  "public/engine/project.tar.gz",
  ...(process.platform === "linux"
    ? [
        "--sort=name",
        "--mtime=@0",
        "--owner=0",
        "--group=0",
        "--numeric-owner",
        "--mode=u+rwX,go+rX,go-w",
      ]
    : []),
  "src",
  "lab",
  "test",
  "index.html",
  "game.html",
  ".nojekyll",
  "package.json",
  "package-lock.json",
  "vite.config.js",
  "LICENSE",
  "README.md",
  "public/worker.js",
  "public/isolate.js",
  "public/model.json",
  "public/history.json",
  "public/ink.webp",
  "public/players.webp",
  "public/yuji.ttf",
  "public/Yuji-OFL.txt",
  "public/lucide.txt",
  "public/tsshogi.txt",
  "public/GPL.txt",
  "public/source",
  "results/research.json",
  "results/continued.json",
  "results/continued-match.json",
  "results/comparison.json",
  "DATA-USE.md",
  "results/bench.json",
  ".github",
  ".gitignore",
  ".prettierignore",
]);
writeFileSync(
  "public/engine/usi.js",
  readFileSync("src/usi.js", "utf8").replaceAll("export ", ""),
);
copyFileSync("results/bench.json", "public/engine/bench.json");

copyFileSync("results/research.json", "public/engine/research.json");
copyFileSync("DATA-USE.md", "public/engine/data-use.md");

copyFileSync("results/continued.json", "public/engine/continued.json");
