import continued from "../results/continued.json";
import rematch from "../results/continued-match.json";
import comparison from "../results/comparison.json";
import researchData from "../results/research.json";
import {
  Record,
  Square,
  reverseColor,
  handPieceTypes,
  pieceTypeToStringForBoard,
  exportKIF,
  exportCSA,
  Position,
  SpecialMoveType,
} from "tsshogi";
import {
  legal,
  recentPlay,
  names,
  ending,
  parseGame,
  decode,
  restore,
  side,
  pvText,
} from "./game.js";
import {
  think,
  release,
  stop,
  supportsYane,
  baseline,
  engineNames,
} from "./client.js";
const $ = (id) => document.getElementById(id);
const icon = (name) =>
  `<svg class="icon" aria-hidden="true"><use href="./engine/icons.svg#${name}"/></svg>`;
const set = (id, i, text = "") => ($(id).innerHTML = icon(i) + text);
document
  .querySelectorAll("[data-i]")
  .forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.i)));
function installIsolation() {
  if (
    !crossOriginIsolated &&
    navigator.serviceWorker &&
    isSecureContext &&
    !sessionStorage.isolated
  ) {
    sessionStorage.isolated = "1";
    navigator.serviceWorker
      .register("./isolate.js")
      .then(() => {
        if (!navigator.serviceWorker.controller)
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            () => {
              if (!r.length && !dialog.open) location.reload();
            },
            { once: true },
          );
      })
      .catch(() => {});
  }
}
try {
  installIsolation();
} catch {
  /* Browser storage disabled. Z Shogi is available. */
}
// Natural grain with warped long fibers, fine pores and stripes of different periods.
function wood() {
  const c = document.createElement("canvas");
  c.width = c.height = 1100;
  const ctx = c.getContext("2d"),
    img = ctx.createImageData(c.width, c.height);
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4,
        u =
          x +
          Math.sin(x * 0.023 + y * 0.003) * 3 +
          Math.sin(0.006 * y) * 1.7 +
          0.5 * Math.sin(0.013 * x + 0.018 * y);
      const alpha =
        14 +
        19 * Math.sin(u * 0.181) +
        13 * Math.sin(u * 0.44) +
        4 * Math.sin(u * 1.23) +
        41 * Math.pow(Math.abs(Math.sin(u * 0.83)), 16) +
        Math.random() * 45;
      img.data.set(
        [255 - alpha * 0.54, 255 - alpha * 0.92, 255 - alpha * 1.25, 255],
        i,
      );
    }
  ctx.putImageData(img, 0, 0);
  document.body.style.setProperty(
    "--grain",
    "url(" + c.toDataURL("image/jpeg", 0.91) + ")",
  );
}
wood();
let audio,
  sound = true;
function tap() {
  if (!audio || !sound) return;
  const ctx = audio;
  for (const freq of [690, 1420, 2560]) {
    const tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.frequency.value = freq;
    gain.gain.setValueAtTime(0.085, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.085);
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + 0.1);
  }
}
document.addEventListener("pointerdown", () => {
  if (window.AudioContext && sound && !audio) audio = new AudioContext();
});
$("sound").onclick = () => {
  sound = !sound;
  set("sound", sound ? "volume-2" : "volume-x");
  tap();
};
const dialog = document.querySelector("dialog");
function modal(title, body) {
  $("modal").innerHTML =
    `<h2>${title}<button id="close" title="閉じる">${icon("x")}</button></h2><div class="pad">${body}</div>`;
  $("close").onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}
let toastId;
function toast(text) {
  clearTimeout(toastId);
  $("toast").textContent = text;
  $("toast").hidden = false;
  toastId = setTimeout(() => ($("toast").hidden = true), 3300);
}
let r = new Record(),
  moves,
  end,
  review = false,
  paused = false,
  rotated = false,
  selected,
  hint,
  replayTimer,
  generation = 0,
  info,
  scores = {},
  running = false,
  analysis = false;
let config = { black: "human", white: baseline(), level: 10, ms: 1000 },
  eco = false,
  model = {},
  history = [];
let times = { black: 0, white: 0 },
  lastTime = performance.now();
const ply = () => r.current.ply;
const pos = () => r.position;
const turn = () => pos().color;
const human = () => config[turn()] === "human";
const active = () => !paused && !review && !end;
const opponent = (c) => engineNames[config[c]];
const usis = () => r.moves.slice(1).map((n) => n.move.usi);
const clock = () => {
  const now = performance.now();
  if (active() && !document.hidden) times[turn()] += now - lastTime;
  lastTime = now;
  for (const c in times) {
    const el = $("time-" + c),
      n = Math.floor(times[c] / 1000);
    if (el)
      el.textContent = [Math.floor(n / 60), n % 60]
        .map((v) => String(v).padStart(2, "0"))
        .join(":");
  }
};
setInterval(clock, 500);
function cancel() {
  generation++;
  clearInterval(replayTimer);
  replayTimer = null;
  release();
  analysis = false;
  running = false;
  selected = null;
  hint = null;
}
function piece(type, up = false, king = false) {
  const name = king ? "王" : pieceTypeToStringForBoard(type);
  return `<span class="piece ${type} ${up ? "up" : ""} ${/^prom|horse|dragon/.test(type) ? "prom" : ""}"><i><strong>${name}</strong></i></span>`;
}
function players() {
  for (const c of ["black", "white"]) {
    const h = config[c] === "human",
      el = $((c === "white") !== rotated ? "north" : "south");
    const hand = pos().hand(c),
      types = handPieceTypes.filter((t) => hand.count(t)).reverse();
    const name = h
      ? config[reverseColor(c)] === "human"
        ? names[c] + "プレイヤー"
        : "あなた"
      : opponent(c);
    const title = h
      ? ""
      : `<span class="tag">${config.level === 21 ? "最強" : "Lv. " + config.level}</span>`;
    let state =
      turn() === c
        ? review
          ? "棋譜再生中"
          : paused
            ? "一時停止"
            : pos().checked
              ? "王手"
              : h
                ? "手番"
                : "思考中"
        : "";
    if (end && !review)
      state = end.winner === c ? "勝利" : end.winner ? "敗北" : "引き分け";
    el.innerHTML = `<div class="person"><div class="avatar ${h ? "human" : ""}"></div><div><div class="name">${name}${title}</div><div class="clock">${names[c]}　${icon("clock-3")}<span id="time-${c}"></span>${state ? `<span class="turn">${state}</span>` : ""}</div></div></div><div class="hand ${!types.length ? "empty" : types.length > 4 ? "full" : ""}"><span class="hand-label">持ち駒</span>${types.length ? types.map((t) => `<button aria-label="${names[c]}の持ち駒 ${pieceTypeToStringForBoard(t)}${hand.count(t)}枚" title="${pieceTypeToStringForBoard(t)}を打つ" class="${selected === t && turn() === c ? "picked" : ""}" data-t="${t}">${piece(t)}${hand.count(t) > 1 ? `<b>${hand.count(t)}</b>` : ""}</button>`).join("") : "<em>なし</em>"}</div>`;
    el.querySelectorAll("button").forEach(
      (btn) =>
        (btn.onclick = () => {
          if (c === turn() && active() && human()) {
            selected = selected === btn.dataset.t ? null : btn.dataset.t;
            hint = null;
            board();
            players();
          }
        }),
    );
  }
  clock();
}
const fromKey = (m) => m?.from?.usi || m?.from;
function board(put = false) {
  const squares = rotated ? [...Square.all].reverse() : Square.all;
  const labels = (arr) =>
    (rotated ? arr.reverse() : arr)
      .map((t) => "<span>" + t + "</span>")
      .join("");
  $("files").innerHTML = labels([9, 8, 7, 6, 5, 4, 3, 2, 1]);
  $("ranks").innerHTML = labels([..."一二三四五六七八九"]);
  const last = r.current.move,
    checked = pos().checked;
  $("board").innerHTML = squares
    .map((sq, i) => {
      const a = pos().board.at(sq),
        dest = last.to?.usi === sq.usi;
      const target =
        selected &&
        moves.some((m) => fromKey(m) === selected && m.to.usi === sq.usi);
      const classes = [
        dest && put && "put",
        (dest || fromKey(last) === sq.usi) && "recent",
        [20, 23, 47, 50].includes(i) && "star",
        sq.usi === selected && "picked",
        target && (a ? "target capture" : "target"),
        hint &&
          (hint.to.usi === sq.usi || fromKey(hint) === sq.usi) &&
          "suggestion",
        checked && a?.color === turn() && a.type === "king" && "check",
      ]
        .filter(Boolean)
        .join(" ");
      return `<button aria-label="${sq.file}${"一二三四五六七八九"[sq.rank - 1]}${a ? names[a.color] + pieceTypeToStringForBoard(a.type) : ""}" data-s="${sq.usi}" class="${classes}">${a ? piece(a.type, (a.color === "white") !== rotated, a.type === "king" && a.color === "white") : ""}</button>`;
    })
    .join("");
}
$("board").onclick = (e) => {
  const sq = e.target.closest("[data-s]")?.dataset.s;
  if (!sq) return;
  if (!active() || !human()) {
    toast(
      review
        ? "対局室から再開できます"
        : end
          ? end.reason
          : paused
            ? "一時停止中"
            : "AIが思考中です",
    );
    return;
  }
  hint = null;
  const targets = moves.filter(
    (m) => fromKey(m) === selected && m.to.usi === sq,
  );
  if (targets.length > 1) {
    modal(
      "成りますか？",
      '<div class="actions"><button id="promote" class="primary">成る</button><button id="decline">成らない</button></div>',
    );
    for (const id of ["promote", "decline"])
      $(id).onclick = () => {
        dialog.close();
        commit(targets.find((m) => m.promote === (id === "promote")));
      };
  } else if (targets.length) commit(targets[0]);
  else {
    selected =
      selected !== sq && moves.some((m) => fromKey(m) === sq) ? sq : null;
    board();
    players();
  }
};
function renderStats() {
  const cp = (info?.cp || 0) * side(turn());
  const percent = Math.round(100 / (1 + Math.exp(-cp / 600)));
  const rated = Number.isFinite(info?.cp);
  $("odds").innerHTML =
    `<span>先手 <b>${rated ? percent + "%" : "―"}</b></span><span><b>${rated ? 100 - percent + "%" : "―"}</b> 後手</span>`;
  $("bar").style.visibility = rated ? "visible" : "hidden";
  $("bar").firstElementChild.style.width = percent + "%";
  const label =
    Math.abs(cp) < 150
      ? "互角"
      : (cp > 0 ? "先手" : "後手") +
        (Math.abs(cp) > 29000
          ? "に詰み筋"
          : Math.abs(cp) > 950
            ? "勝勢"
            : "優勢");
  $("balance").textContent =
    end && ply() === r.length
      ? end.reason +
        " ・ " +
        (end.winner ? names[end.winner] + "勝ち" : "引き分け")
      : info
        ? label + "  (" + (cp > 0 ? "+" : "") + cp + ")"
        : running
          ? "局面を解析中…"
          : "評価なし";
  $("pv").textContent = info
    ? pvText(pos(), info.pv || [])
        .slice(0, 4)
        .join(" ")
    : "―";
  $("stats").innerHTML =
    `<span>探索深度　${info?.depth ?? "―"} 手</span><span>${info?.nps?.toLocaleString("ja-JP") ?? "―"} NPS</span>`;
  $("details").textContent =
    engineNames[info?.engine || (human() ? baseline() : config[turn()])];
}
const note = (i) => {
  if (!scores[i] || !scores[i - 1]) return "";
  const drop = scores[i - 1].cp + scores[i].cp;
  return drop >= 500 ? "悪手" : drop >= 180 ? "疑問手" : "";
};
function list() {
  $("count").textContent = r.length + " 手";
  $("list").innerHTML = r.moves
    .map(
      (n) =>
        `<button data-p="${n.ply}" class="${n.ply === ply() ? "current" : ""}"><small>${n.ply}</small>${n.displayText}<em>${note(n.ply)}</em></button>`,
    )
    .join("");
  const el = $("list").querySelector(".current");
  if (el)
    $("list").scrollTop =
      el.offsetTop -
      $("list").firstChild.offsetTop -
      $("list").clientHeight +
      40;
  for (const id of ["first", "prev"]) $(id).disabled = !ply();
  for (const id of ["next", "last"]) $(id).disabled = ply() === r.length;
  $("replay").disabled = !r.length;
  set("replay", replayTimer ? "pause" : "play");
}
function render(put = false) {
  moves = legal(pos());
  info = scores[ply()];
  players();
  board(put);
  list();
  renderStats();
  $("undo").disabled = !ply() || review;
  $("resign").disabled = !!end && !review;
  const auto = [config.black, config.white].every((t) => t !== "human");
  if (review || paused) set("resign", "play", "再開");
  else if (auto || !human()) set("resign", "pause", "停止");
  else set("resign", "flag", "投了");
  set(
    "hint",
    analysis ? "circle-stop" : "lightbulb",
    analysis ? "中断" : "ヒント",
  );
  $("hint").disabled = (!!end && ply() === r.length) || (!human() && active());
}
let movePlayers = [];
function snapshot() {
  return {
    moves: usis(),
    start: r.initialPosition.sfen,
    end,
    config,
    times,
    movePlayers,
  };
}
function persist(key = "current") {
  try {
    localStorage.setItem("shogun-" + key, JSON.stringify(snapshot()));
    return true;
  } catch {
    return false;
  }
}
function commit(m, player = "human") {
  cancel();
  clock();
  if (!r.append(m)) return toast("その手は指せません");
  movePlayers[ply() - 1] = player;
  tap();
  end = ending(r);
  persist();
  render(true);
  if (end) finish();
  else schedule();
}
function finish() {
  persist();
  modal(
    end.winner ? names[end.winner] + "の勝ち" : "引き分け",
    `<p>${ply()}手 ・ ${end.reason}</p><div class="actions"><button id="post">棋譜解析</button><button class="primary" id="again">新規対局</button></div>`,
  );
  $("post").onclick = research;
  $("again").onclick = setup;
}
function request(record, engine, ms, level = 21) {
  return {
    engine,
    ms,
    level,
    recent: recentPlay(record),
    sfen: record.position.sfen,
    position: record.usi,
    model:
      engine === "continued"
        ? { weights: continued.weights }
        : engine === "study"
          ? { weights: researchData.weights }
          : model,
    maxDepth: level === 21 ? 40 : Math.ceil(level / 2),
    limit: level === 21 ? Infinity : Math.round(45 * 1.58 ** level),
  };
}
async function schedule(forceHint = false) {
  if (document.hidden || analysis || (!forceHint && !active())) return;
  const id = generation,
    ai = !forceHint && !human(),
    level = ai ? config.level : 21;
  const ms = ai
    ? Math.min(
        config.ms,
        eco ? 500 : 60000,
        level > 19 ? 60000 : Math.round(60 * 1.28 ** level),
      )
    : forceHint
      ? Math.min(config.ms, eco ? 500 : 60000)
      : 240;
  running = true;
  renderStats();
  const start = performance.now();
  const data = await think(
    request(r, ai ? config[turn()] : baseline(), ms, level),
    (x) => {
      if (generation === id) {
        info = x;
        renderStats();
      }
    },
  );
  if (generation !== id) return;
  running = false;
  if (!data) return;
  if (data.error) {
    const message = engineNames[data.engine] + "　" + data.error;
    if (!ai) return toast(message);
    paused = true;
    render();
    if (dialog.open) return toast(message + "「再開」で再試行できます。");
    modal(
      "対局を一時停止しました",
      '<p id="engineError"></p><div class="actions"><button id="retry" class="primary">同じAIで再試行</button></div>',
    );
    $("engineError").textContent = message;
    $("retry").onclick = () => {
      dialog.close();
      resume();
    };
    return;
  }
  info = scores[ply()] = data;
  renderStats();
  if (!ai) {
    if (forceHint) showHint();
    return;
  }
  await new Promise((resolve) =>
    setTimeout(
      resolve,
      Math.max(80, (eco ? 1000 : 560) - (performance.now() - start)),
    ),
  );
  if (generation !== id) return;
  let m = moves.find((m) => m.usi === data.move);
  if (data.move === "resign") {
    end = { winner: reverseColor(turn()), reason: "投了" };
    render();
    return finish();
  }
  if (!m) {
    paused = true;
    render();
    return toast("AIの応手を検証できないため停止しました");
  }
  let player = data.engine;
  if (level < 10 && Math.random() < (10 - level) / 12) {
    const alternatives = moves.filter(
      (x) => !data.discouraged?.includes(x.usi),
    );
    const pool = alternatives.length ? alternatives : moves;
    m = pool[Math.floor(Math.random() * pool.length)];
    player = "random";
  }
  commit(m, player);
}
function showHint() {
  hint = moves.find((m) => m.usi === info?.pv?.[0]);
  if (hint) {
    selected = fromKey(hint);
    board();
    players();
    toast("推奨手　" + pvText(pos(), [hint.usi])[0]);
  }
}
$("hint").onclick = () => {
  if (analysis) {
    cancel();
    render();
    return;
  }
  cancel();
  if (info?.pv?.length) showHint();
  else schedule(true);
};
function jump(n) {
  cancel();
  review = true;
  r.goto(n);
  render();
}
$("list").onclick = (e) => {
  const b = e.target.closest("[data-p]");
  if (b) jump(+b.dataset.p);
};
$("first").onclick = () => jump(0);
$("prev").onclick = () => jump(ply() - 1);
$("next").onclick = () => jump(ply() + 1);
$("last").onclick = () => jump(r.length);
$("replay").onclick = () => {
  if (replayTimer) return jump(ply());
  jump(ply() === r.length ? 0 : ply());
  replayTimer = setInterval(() => {
    r.goto(ply() + 1);
    tap();
    if (ply() === r.length) cancel();
    render(true);
  }, 1050);
  list();
};
function resume() {
  cancel();
  r.goto(r.length);
  review = paused = false;
  render();
  schedule();
}
$("room").onclick = resume;
$("resign").onclick = () => {
  if (review || paused) return resume();
  if (!human()) {
    cancel();
    paused = true;
    render();
    return;
  }
  modal(
    "投了しますか？",
    '<div class="actions"><button id="back">戻る</button><button class="primary" id="confirm">投了する</button></div>',
  );
  $("back").onclick = () => dialog.close();
  $("confirm").onclick = () => {
    cancel();
    end = { winner: reverseColor(turn()), reason: "投了" };
    render();
    finish();
  };
};
$("undo").onclick = () => {
  cancel();
  do {
    r.removeCurrentMove();
  } while (ply() && !human() && [config.white, config.black].includes("human"));
  movePlayers = movePlayers.slice(0, r.length);
  scores = {};
  end = null;
  paused = ![config.white, config.black].includes("human");
  persist();
  render();
  schedule();
};
document.addEventListener("visibilitychange", () => {
  lastTime = performance.now();
  if (document.hidden) {
    cancel();
    stop();
  } else {
    render();
    schedule();
  }
});
const select = (id, label, items, value) =>
  `<label class="row">${label}<select id="${id}">${items.map(([v, t]) => `<option value="${v}" ${v == value ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;
function setup() {
  const options = [
    ["human", "人間"],
    [
      "yane",
      supportsYane ? "やねうら王（水匠Petite）" : "やねうら王（利用不可）",
    ],
    ["z", "Z Shogi"],
    ["custom", "SHOGUN（独自AI）"],
    ["study", "研究版（プロ棋譜学習）"],
    ["continued", "追加学習版（試験中）"],
  ];
  modal(
    "新規対局",
    select("black", "先手", options, config.black) +
      select("white", "後手", options, config.white) +
      select(
        "level",
        "AI レベル",
        [
          ...Array.from({ length: 20 }, (_, i) => [i + 1, "Lv. " + (i + 1)]),
          [21, "最強（制限なし）"],
        ],
        config.level,
      ) +
      select(
        "ms",
        "思考時間の上限",
        [250, 500, 1000, 3000, 5000, 10000, 30000, 60000].map((ms) => [
          ms,
          ms / 1000 + " 秒",
        ]),
        Math.max(250, config.ms),
      ) +
      `<p>対局中の棋譜は新しい対局で上書きされます。${eco ? "省電力設定中は最大0.5秒です。" : ""}</p><div class="actions"><button id="start" class="primary">対局開始</button></div>`,
  );
  if (!supportsYane) {
    for (const id of ["black", "white"]) {
      const el = $(id);
      el.querySelector('[value="yane"]').disabled = true;
      if (el.value === "yane") el.value = "z";
    }
    $("start").parentElement.before(
      Object.assign(document.createElement("p"), {
        textContent:
          "共有メモリが使えないため、やねうら王は選べません。ページの再読み込みをお試しください。",
      }),
    );
  }
  $("start").onclick = () => {
    stop();
    movePlayers = [];
    cancel();
    dialog.close();
    config = {
      black: $("black").value,
      white: $("white").value,
      level: +$("level").value,
      ms: +$("ms").value,
    };
    r = new Record();
    times = { black: 0, white: 0 };
    lastTime = performance.now();
    scores = {};
    end = null;
    rotated = config.white === "human" && config.black !== "human";
    persist();
    resume();
  };
}
$("newGame").onclick = setup;
$("settings").onclick = () => {
  modal(
    "設定",
    select(
      "rotate",
      "盤の向き",
      [
        [0, "先手が手前"],
        [1, "後手が手前"],
      ],
      +rotated,
    ) +
      select(
        "power",
        "省電力",
        [
          [0, "標準"],
          [1, "有効（最大0.5秒）"],
        ],
        +eco,
      ) +
      `<p>駒を選び、移動先をタップします。持ち駒も同様に打てます。後手の向きで指す場合は盤を反転できます。</p><p>千日手は引き分け、連続王手は王手側の負けです。入玉は27点法で自動宣言します。時計は消費時間の表示です。</p><p><a href="./engine/project.tar.gz">ソースコード</a> ・ <a href="./GPL.txt">GPLv3</a> ・ <a href="./tsshogi.txt">tsshogi</a> ・ <a href="./lucide.txt">Lucide</a> ・ <a href="./Yuji-OFL.txt">Yuji</a></p><div class="actions"><button class="primary" id="apply">適用</button></div>`,
  );
  $("apply").onclick = () => {
    eco = !!+$("power").value;
    rotated = !!+$("rotate").value;
    dialog.close();
    board();
    players();
  };
};
$("details").onclick = () => {
  modal(
    "探索の詳細",
    `<p>${$("details").textContent} ・ ${info?.book ? "定跡" : (info?.depth ?? "―")} 手読み ・ ${info?.nodes?.toLocaleString() ?? "―"} 局面</p><p>${pvText(pos(), info?.pv || []).join("　") || "解析結果はまだありません"}</p><p>評価値は先手が有利ならプラス。表示勝率は評価値をロジスティック関数で変換した目安で、実測勝率ではありません。NPSはエンジンが報告した毎秒の探索局面数です。</p><p>ヒント・解析用AI　${baseline() === "yane" ? "やねうら王 ＋ 水匠Petite NNUE" : "Z Shogi NNUE（単一スレッド）"}<br>独自AI　SHOGUN 第${model.version || 0}世代</p>`,
  );
};
function saveAs(format) {
  const copy = restore(usis(), r.initialPosition.sfen);
  if (end)
    copy.append(
      end.reason === "投了"
        ? SpecialMoveType.RESIGN
        : end.reason === "詰み"
          ? SpecialMoveType.MATE
          : end.reason.startsWith("入玉")
            ? SpecialMoveType.ENTERING_OF_KING
            : end.winner
              ? SpecialMoveType.FOUL_WIN
              : SpecialMoveType.REPETITION_DRAW,
    );
  const a = document.createElement("a");
  a.download = "SHOGUN-" + Date.now() + "." + format;
  a.href = URL.createObjectURL(
    new Blob([format === "csa" ? exportCSA(copy) : exportKIF(copy)], {
      type: "text/plain;charset=utf-8",
    }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("save").onclick = () => {
  modal(
    "棋譜を保存",
    '<p>この端末に保存するか、棋譜ファイルを書き出せます。</p><div class="actions"><button id="local">端末に保存</button><button id="kif">KIF</button><button id="csa">CSA</button></div>',
  );
  $("local").onclick = () => {
    dialog.close();
    toast(
      persist("saved") ? "端末の保存枠に記録しました" : "保存できませんでした",
    );
  };
  $("kif").onclick = () => saveAs("kifu");
  $("csa").onclick = () => saveAs("csa");
};
function loadGame(x) {
  cancel();
  stop();
  movePlayers = x.movePlayers || [];
  r = x.r;
  end = x.end;
  scores = {};
  times = x.times || { black: 0, white: 0 };
  config = x.config || { ...config, black: "human", white: "human" };
  for (const side of ["black", "white"])
    if (config[side] === "base") {
      config[side] = baseline();
      toast(
        "旧形式の棋譜です。再開時の基準AIは" +
          engineNames[config[side]] +
          "です。",
      );
    }
  dialog.close();
  jump(r.length);
}
function local(key) {
  try {
    const x = JSON.parse(localStorage.getItem("shogun-" + key));
    if (!x) throw Error();
    loadGame({ ...x, r: restore(x.moves, x.start) });
  } catch {
    dialog.close();
    toast("保存された棋譜がありません");
  }
}
$("load").onclick = () => {
  modal(
    "棋譜を開く",
    '<p>KIF・CSA の本譜を読み込みます。データは外部に送信しません。</p><div class="actions"><button id="saved">端末の保存枠</button><button id="current">直近の対局</button></div><div class="actions"><button class="primary" id="pick">ファイルを選択</button></div>',
  );
  $("pick").onclick = () => $("file").click();
  $("saved").onclick = () => local("saved");
  $("current").onclick = () => local("current");
};
$("file").onchange = async () => {
  const f = $("file").files[0];
  $("file").value = "";
  if (!f) return;
  try {
    if (f.size > 1024 * 1024) throw Error();
    loadGame(parseGame(decode(await f.arrayBuffer()), /\.csa$/i.test(f.name)));
  } catch {
    dialog.close();
    toast("読み込めません。形式、容量（1MB以内）、合法手をご確認ください");
  }
};
function chart(series, min, max) {
  if (!series.length) return "<p>履歴はまだありません。</p>";
  const points = series.map((n, i) => [
    14 + (372 * i) / Math.max(1, series.length - 1),
    120 - (106 * (Math.max(min, Math.min(max, n)) - min)) / (max - min),
  ]);
  return `<svg viewBox="0 0 400 135" class="chart"><path d="M0 67H400" stroke="#555" stroke-dasharray="5 5"/><polyline points="${points.join(" ")}" fill="none" stroke="#e4c181" stroke-width="2"/>${points.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#e4c181"/>`).join("")}</svg>`;
}
function research() {
  cancel();
  review = true;
  render();
  const scored = r.moves.filter((n) => scores[n.ply]);
  modal(
    "棋譜研究",
    `<div id="analysisBody">${graph(scored)}</div><div class="actions"><button id="openKifu">棋譜を開く</button><button class="primary" id="analyze">全手解析</button></div>`,
  );
  $("openKifu").onclick = $("load").onclick;
  $("analyze").onclick = async () => {
    if (analysis) {
      cancel();
      return research();
    }
    cancel();
    const id = generation,
      copy = restore([], r.initialPosition.sfen),
      steps = usis();
    scores = {};
    analysis = true;
    $("openKifu").disabled = true;
    $("analyze").textContent = "解析を中断";
    for (let i = 0; i <= steps.length; i++) {
      const result = ending(copy);
      if (result) {
        scores[i] = {
          cp: !result.winner
            ? 0
            : result.winner === copy.position.color
              ? 30000
              : -30000,
          pv: [],
        };
        break;
      }
      $("analysisBody").textContent = `解析中　${i} / ${steps.length} 手`;
      const data = await think(request(copy, baseline(), 180));
      if (id !== generation) return;
      if (!data || data.error) {
        $("analysisBody").textContent = data?.error || "探索を中断しました";
        analysis = false;
        $("analyze").textContent = "再試行";
        $("openKifu").disabled = false;
        return;
      }
      scores[i] = data;
      if (i < steps.length)
        copy.append(copy.position.createMoveByUSI(steps[i]));
    }
    analysis = false;
    research();
  };
}
dialog.addEventListener("close", () => {
  if (analysis) {
    cancel();
    render();
  }
});
function playerName(ply) {
  const key = movePlayers[ply - 1];
  return key === "human"
    ? "人間"
    : key === "random"
      ? "ランダム"
      : Object.hasOwn(engineNames, key)
        ? engineNames[key]
        : "記録なし";
}
function graph(scored) {
  return `<p>${r.length}手 ・ 先手評価値（±1500）</p>${chart(
    scored.map((n) => scores[n.ply].cp * side(n.nextColor)),
    -1500,
    1500,
  )}${
    r.length
      ? `<details><summary>各手の対局者</summary><div class="report"><table>${r.moves
          .slice(1)
          .map(
            (n) =>
              `<tr><td>${n.ply}</td><td>${n.displayText}</td><td>${playerName(n.ply)}</td></tr>`,
          )
          .join("")}</table></div></details>`
      : ""
  }<p>全手解析で同じ基準AIを使って再評価します。評価が180以上下がれば疑問手、500以上で悪手の目安です。</p><div class="report"><table><tr><th>手数</th><th>指し手</th><th>先手評価</th><th>判定</th><th>推奨手</th></tr>${scored.map((n) => `<tr><td>${n.ply}</td><td>${n.displayText}</td><td>${scores[n.ply].cp * side(n.nextColor)}</td><td>${note(n.ply)}</td><td>${scores[n.ply - 1]?.pv?.length ? pvText(Position.newBySFEN(n.prev.sfen), scores[n.ply - 1].pv.slice(0, 1))[0] || "―" : "―"}</td></tr>`).join("")}</table></div>`;
}
$("research").onclick = research;
$("growth").onclick = async () => {
  modal(
    "AI 成長記録",
    `<p>SHOGUN ・ 第${model.version || 0}世代　自己対局 ${history.reduce((s, h) => s + h.training, 0)} 局</p><p>候補版の対現行版スコア（0〜100%）</p>${chart(
      history.map((h) => h.rate),
      0,
      1,
    )}<table><tr><th>試行</th><th>勝 / 分 / 敗</th><th>相対Elo</th><th>結果</th></tr>${history.map((h, i) => `<tr><td>${i + 1}</td><td>${h.wins} / ${h.draws} / ${h.losses}</td><td>${h.deltaElo ?? "―"}</td><td>${h.accepted ? "採用" : "維持"}</td></tr>`).join("")}</table><p>PCでの学習検証履歴です。引き分けは0.5点。少数局の結果には大きな誤差があります。</p><section id="study"></section><div id="benchmark"></div>`,
  );
  const d = researchData;
  $("study").innerHTML = `<h3>プロ棋譜による教師あり学習</h3>
  <p>学習 ${d.train.games} 局 ・ 検証 ${d.test.games} 局<br>王位戦と棋聖戦の実戦から8個の評価係数を学習しました。「新規対局」の研究版で試せます。第0世代に対して ${comparison.wins}勝${comparison.draws}分${comparison.losses}敗。統計的な採用条件を満たさず、研究版として提供しています。</p>
  <table><tr><th>検証指標</th><th>現行初期値</th><th>研究版</th></tr>
  <tr><td>実戦手との一致率</td><td>${d.baseline.top1}%</td><td>${d.candidate.top1}%</td></tr>
  <tr><td>平均絶対誤差</td><td>${d.baseline.maeCp} cp</td><td>${d.candidate.maeCp} cp</td></tr></table>
  <p>一致率は各合法手を1手先の静的評価で順位付けした結果です。誤差はやねうら王の評価値との差です。対戦勝率とは別の指標です。</p>
  <table><tr><th>手数</th><th>王手</th><th>駒取り</th><th>駒打ち</th><th>成り</th></tr>${d.tactics.map((t, i) => `<tr><td>${["1〜30", "31〜80", "81〜"][i]}</td>${[t.check, t.capture, t.drop, t.promote].map((n) => `<td>${n}%</td>`).join("")}</tr>`).join("")}</table>
  <p>学習局の各手数帯での発生率。複数該当を含みます。</p><a href="./engine/research.json" download>重みと集計値</a> ・ <a href="./engine/data-use.md" download>出典と利用条件</a>
  <h3>研究版の追加学習</h3>
  <p>同じ75局からやねうら王の教師評価を ${continued.train.engineLabels.toLocaleString("ja-JP")} 件作り、研究版から60周追加学習しました。新規対局で「追加学習版」を選べます。</p>
  <table><tr><th>同条件での再評価</th><th>研究版</th><th>追加学習版</th></tr>
  <tr><td>実戦手との一致率</td><td>${continued.baseline.top1}%</td><td>${continued.candidate.top1}%</td></tr>
  <tr><td>平均絶対誤差</td><td>${continued.baseline.maeCp} cp</td><td>${continued.candidate.maeCp} cp</td></tr></table>
  <p>検証前に教師AIを再起動したため、前回の集計とは評価値が少し異なります。追加学習版から見て研究版に ${rematch.wins}勝${rematch.draws}分${rematch.losses}敗（${rematch.pairs}組、先後交替、各手${rematch.limit}局面上限）。${rematch.accepted ? "採用基準を満たしました。" : "棋力向上は確認できていません。現行研究版を維持します。"}</p>
  <a href="./engine/continued.json" download>追加学習版の重みと集計値</a>`;
  const container = $("benchmark");
  try {
    const data = await fetch("./engine/bench.json").then((r) => r.json());
    container.innerHTML =
      "<h3>独自AI 対 やねうら王</h3><p>独自AIから見た実測成績です。行を選ぶと対局を再生できます。</p>" +
      data.matches
        .map(
          (m, i) =>
            `<p>${m.ms} ms　${m.wins}勝 ${m.draws}分 ${m.losses}敗　平均深度 ${m.shogun.depth}</p><div class="actions">${m.games.map((g, j) => `<button data-game="${i}-${j}">第${j + 1}局</button>`).join("")}</div>`,
        )
        .join("");
    container.querySelectorAll("button").forEach(
      (btn) =>
        (btn.onclick = () => {
          const [i, j] = btn.dataset.game.split("-");
          const game = data.matches[i].games[j];
          const record = restore([...game.opening, ...game.moves]);
          loadGame({
            r: record,
            end: { winner: game.winner, reason: game.reason },
            config: {
              black: game.challenger === "black" ? "custom" : "yane",
              white: game.challenger === "white" ? "custom" : "yane",
              level: 21,
              ms: data.matches[i].ms,
            },
          });
          jump(0);
        }),
    );
  } catch {
    container.textContent = "ベンチマーク未取得";
  }
};
render();
Promise.all(
  ["model", "history"].map((n) =>
    fetch("./" + n + ".json").then((res) => res.json()),
  ),
)
  .then((values) => {
    [model, history] = values;
  })
  .catch(() => {});
schedule();
