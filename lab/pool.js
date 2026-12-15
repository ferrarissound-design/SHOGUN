// PROJECT SHOGUN modification of GPLv3 Emscripten glue. See source/Makefile PTHREAD_POOL_SIZE.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
export function prepareEngine(type) {
  const name = "yaneuraou." + type,
    source = "node_modules/@mizarjp/" + name + "/lib/" + name;
  const target = (type === "k-p" ? "public/engine/" : "private/engine/") + name;
  mkdirSync(target.split("/").slice(0, -1).join("/"), { recursive: true });
  writeFileSync(
    target.slice(0, -name.length) + "package.json",
    JSON.stringify({ type: "commonjs" }),
  );
  const original = readFileSync(source + ".js", "utf8");
  const small = original
    .replace("32>a;++a)C.Qa()", "3>a;++a)C.Qa()")
    .replace("32>a;++a)D.Qa()", "3>a;++a)D.Qa()");
  if (small === original)
    throw Error("Verify pthread pool signature in " + source);
  writeFileSync(
    target + ".js",
    "// PROJECT SHOGUN: pthread pool reduced from 32 to 3. GPL-3.0.\n" + small,
  );
  for (const ext of [".worker.js", ".wasm"])
    copyFileSync(source + ext, target + ext);
}
