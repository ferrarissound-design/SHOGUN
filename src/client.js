export const engineNames = {
  yane: "やねうら王",
  z: "Z Shogi",
  custom: "SHOGUN",
  study: "SHOGUN 研究版",
  continued: "SHOGUN 追加学習版",
};
export const supportsYane =
  !!self.crossOriginIsolated && typeof SharedArrayBuffer !== "undefined";
export const baseline = () => (supportsYane ? "yane" : "z");

// Keep the two worker types warm across alternating turns. Only one searches at a time.
const workers = new Map();
let cancel;
export function release() {
  cancel?.();
}
export function stop() {
  release();
  for (const worker of workers.values()) worker.terminate();
  workers.clear();
}
export function think(request, update) {
  release();
  const engine = request.engine;
  if (engine === "yane" && !supportsYane)
    return Promise.resolve({
      error:
        "この環境では共有メモリが使えません。ページを再読み込みしてください。",
      engine,
    });
  const key = engine === "yane" ? "yane" : "module";
  return new Promise((resolve) => {
    let worker = workers.get(key),
      timer,
      finished = false,
      last;
    function done(result, discard = false) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cancel = null;
      if (worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        if (discard) {
          workers.delete(key);
          worker.terminate();
        }
      }
      resolve(result && { ...result, engine });
    }
    const fail = (error) => done({ error }, true);
    cancel = () => done(null, true);
    try {
      if (!worker) {
        worker =
          key === "yane"
            ? new Worker("./worker.js")
            : new Worker(new URL("./worker.js", import.meta.url), {
                type: "module",
              });
        workers.set(key, worker);
      }
      worker.onerror = worker.onmessageerror = () =>
        fail("エンジンの実行中にエラーが発生しました。");
      worker.onmessage = ({ data }) => {
        if (finished) return;
        if (data.failure)
          return fail("エンジンの初期化または探索に失敗しました。");
        if (data.ready) {
          clearTimeout(timer);
          // Z Shogi's synchronous depth search needs an external cutoff.
          timer = setTimeout(
            () => {
              if (engine === "z" && last) done(last, true);
              else fail("思考時間を過ぎても応答がありません。");
            },
            request.ms + (engine === "z" ? 40 : 1500),
          );
        }
        if (data.info) {
          last = data.info;
          update?.({ ...last, engine });
        }
        if (data.result) done(data.result);
      };
      timer = setTimeout(
        () => fail("起動が15秒以内に完了しませんでした。"),
        15000,
      );
      worker.postMessage(request);
    } catch {
      fail("エンジンを起動できませんでした。");
    }
  });
}
