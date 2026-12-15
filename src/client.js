export const engineNames = {
  yane: "やねうら王",
  z: "Z Shogi",
  custom: "SHOGUN",
  study: "SHOGUN 研究版",
};
let supportsYane =
  self.crossOriginIsolated && typeof SharedArrayBuffer !== "undefined";
export const baseline = () => (supportsYane ? "yane" : "z");
let worker, kind, cancel;
export function stop() {
  cancel?.();
  worker?.terminate();
  worker = null;
}
export function release() {
  if (cancel) stop();
}
export function think(request, update) {
  let engine = request.engine === "base" ? baseline() : request.engine;
  if (!worker || engine !== kind) {
    stop();
    worker =
      engine === "yane"
        ? new Worker("./worker.js")
        : new Worker(new URL("./worker.js", import.meta.url), {
            type: "module",
          });
    kind = engine;
  }
  return new Promise((resolve) => {
    let last, timer;
    const current = worker;
    const done = (result) => {
      clearTimeout(timer);
      cancel = null;
      resolve(result && { ...result, engine });
    };
    cancel = () => done(null);
    const fallback = () => {
      if (worker !== current) return;
      if (engine === "yane") supportsYane = false;
      cancel = null;
      clearTimeout(timer);
      stop();
      if (engine === "custom") return done(null);
      resolve(
        think(
          { ...request, engine: engine === "yane" ? "z" : "custom" },
          update,
        ),
      );
    };
    worker.onerror = (e) => {
      console.warn("Worker", engine, e.message);
      fallback();
    };
    worker.onmessage = ({ data }) => {
      if (current !== worker) return;
      if (data.failure) return fallback();
      if (data.ready) {
        clearTimeout(timer);
        timer = setTimeout(timeout, request.ms + 40);
      }
      if (data.info) {
        last = data.info;
        update?.({ ...last, engine });
      }
      if (data.result) done(data.result);
    };
    function timeout() {
      if (last) {
        done(last);
        stop();
      } else fallback();
    }
    timer = setTimeout(timeout, request.ms + (engine === "z" ? 6000 : 2500));
    worker.postMessage(request);
  });
}
