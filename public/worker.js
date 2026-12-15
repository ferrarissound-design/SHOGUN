importScripts("./engine/yaneuraou.k-p.js", "./engine/usi.js");
let engine;
self.onmessage = async ({ data }) => {
  try {
    if (!engine) {
      const root = new URL("engine/", self.location.href);
      engine = await yane(YaneuraOu_K_P, {
        locateFile: (x) => root + x,
        mainScriptUrlOrBlob: root + "yaneuraou.k-p.js",
      });
      engine.reset();
    }
    postMessage({ ready: true });
    const result = await engine.go({
      ...data,
      report: (info) => postMessage({ info }),
    });
    postMessage({ result });
  } catch {
    postMessage({ failure: true });
  }
};
