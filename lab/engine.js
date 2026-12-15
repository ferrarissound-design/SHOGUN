import { prepareEngine } from "./pool.js";
import { createRequire } from "node:module";
import { yane } from "../src/usi.js";
const require = createRequire(import.meta.url);
export async function engine(type = "k-p") {
  // Emscripten 2022 tries to fetch a filesystem path under recent Node.
  const saved = global.fetch;
  prepareEngine(type);
  try {
    global.fetch = undefined;
    return await yane(
      require(
        (type === "k-p" ? "../public/engine/" : "../private/engine/") +
          "yaneuraou." +
          type +
          ".js",
      ),
    );
  } finally {
    global.fetch = saved;
  }
}
