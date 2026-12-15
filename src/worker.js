import { search } from "./search.js";
import { parseInfo } from "./usi.js";
let z;
self.onmessage = async ({ data }) => {
  try {
    const report = (info) => postMessage({ info });
    if (["custom", "study", "continued"].includes(data.engine)) {
      postMessage({ ready: true });
      const discouraged = [];
      const result = search(data.sfen, {
        ...data,
        ...data.model,
        report,
        discouraged,
      });
      postMessage({ result: { ...result, discouraged } });
      return;
    }
    if (data.engine !== "z") throw Error("Unknown engine");
    if (!z) {
      const { Engine } = await import("zshogi");
      z = await Engine.init();
      z.run("isready");
    }
    postMessage({ ready: true });
    z.run("position sfen " + data.sfen);
    let result;
    const start = performance.now();
    for (let d = 1; d <= data.maxDepth; d++) {
      z.run("setoption name DepthLimit value " + d);
      const lines = z.run("go").split("\n");
      const parsed = lines.map(parseInfo).filter(Boolean).at(-1);
      if (!parsed) break;
      result = {
        ...parsed,
        move:
          lines.find((l) => l.startsWith("bestmove"))?.split(" ")[1] ||
          parsed.move,
      };
      report(result);
      if (
        performance.now() - start >= data.ms * 0.75 ||
        Math.abs(result.cp) >= 29000
      )
        break;
    }
    postMessage(result ? { result } : { failure: true });
  } catch (err) {
    console.warn(String(err));
    postMessage({ failure: true });
  }
};
