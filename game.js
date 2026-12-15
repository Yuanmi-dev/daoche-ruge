/* 倒車入格 — top-down parking puzzles, vanilla canvas */
(function () {
  "use strict";
  const CFG = {
    TICK: 1 / 60,
    ACC_FWD: 7.2,
    ACC_REV: 6.4,
    DRAG: 2.8,
    BRAKE: 9.0,
    MAX_FWD: 5.6,
    MAX_REV: 4.2,
    MAX_STEER: 0.72,
    WHEELBASE: 2.15,
    CAR_L: 3.5,
    CAR_W: 1.7,
    HOLD: 0.55,
    ALIGN: 16 * Math.PI / 180,
    COVER: 0.82,
    BUMP_FAIL: 5.4,
    BUMP_COUNT: 0.35,
    COUNTDOWN_S: 2,
    ADS_ENABLED: false,
    ADS_TEST_MODE: true,
    ADS_CLIENT: ""
  };
  const STORE_KEY = "daocheRuge.v1";

  function loadStore() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {}; } catch (e) { s = {}; }
    // 保留舊存檔的所有欄位，只補上新模式需要的預設值
    const out = Object.assign({}, s, {
      stars: s.stars || {},
      bestTime: s.bestTime || {},
      unlocked: s.unlocked || 1,
      muted: !!s.muted
    });
    out.endless = Object.assign({ best: 0, runs: 0 }, s.endless || {});
    out.daily = Object.assign({ date: "", best: 0, last: "", streak: 0, maxStreak: 0, runs: 0 }, s.daily || {});
    return out;
  }
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} }
  let store = loadStore();

  // ---- audio (tiny Web Audio, no fal) ----
  const audio = { ctx: null, muted: !!store.muted };
  function unlockAudio() {
    if (audio.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio.ctx = new AC();
  }
  function beep(type, dur, f0, f1, gain) {
    if (audio.muted || !audio.ctx) return;
    const ctx = audio.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(f0 || 440, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + (dur || 0.1));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.06, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.12));
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + (dur || 0.14) + 0.02);
  }
  function sfx(name) {
    if (name === "bump") beep("triangle", 0.08, 180, 90, 0.07);
    else if (name === "ok") { beep("sine", 0.12, 440, 660, 0.07); setTimeout(function () { beep("sine", 0.16, 660, 880, 0.07); }, 90); }
    else if (name === "fail") beep("sawtooth", 0.22, 220, 90, 0.05);
    else if (name === "tick") beep("square", 0.05, 880, 880, 0.03);
    else if (name === "click") beep("sine", 0.04, 520, 400, 0.03);
  }

  // ---- levels ----
  function R(x, y, w, h) { return { x: x, y: y, w: w, h: h }; }
  function C(x, y, ang, color) { return { x: x, y: y, w: 1.7, l: 3.5, ang: ang || 0, color: color || "#3d6a8a" }; }

  const LEVELS = [
    { id: 1, name: "直線倒入", hint: "單指撥桿：上下是前進／後退，左右是轉彎。倒進前面的格子，對齊停穩。",
      par3: 22, par2: 32, time: 45,
      world: { w: 16, h: 22 },
      start: { x: 8, y: 4.2, ang: -Math.PI / 2 },
      stall: { x: 8, y: 17.2, w: 3.2, h: 5.4, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [],
      path: [{ x: 8, y: 4.2, rev: true }, { x: 8, y: 17.0, rev: true }] },
    { id: 2, name: "對準中線", hint: "起點稍偏右，倒車時輕輕向左修方向，對準格子再停。",
      par3: 18, par2: 28, time: 45,
      world: { w: 16, h: 22 },
      start: { x: 8.55, y: 4.2, ang: -Math.PI / 2 },
      stall: { x: 8, y: 17.2, w: 3.0, h: 5.4, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [C(12.2, 17.2, Math.PI / 2, "#8a5a3a")],
      path: [{ x: 8.55, y: 4.2, rev: true }, { x: 8, y: 17.0, rev: true }] },
    { id: 3, name: "兩車之間", hint: "格子夾在兩輛車中間，慢慢倒，別刮到旁邊。",
      par3: 18, par2: 28, time: 50,
      world: { w: 16, h: 22 },
      start: { x: 8, y: 4.0, ang: -Math.PI / 2 },
      stall: { x: 8, y: 17.1, w: 2.7, h: 5.3, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [C(5.15, 17.1, Math.PI / 2, "#5a6a3a"), C(10.85, 17.1, Math.PI / 2, "#6a3a4a")],
      path: [{ x: 8, y: 4, rev: true }, { x: 8, y: 17.0, rev: true }] },
    { id: 4, name: "更窄一格", hint: "格子更窄了，方向盤一次只打一點。",
      par3: 20, par2: 30, time: 50,
      world: { w: 16, h: 22 },
      start: { x: 8, y: 3.8, ang: -Math.PI / 2 },
      stall: { x: 8, y: 17.1, w: 2.45, h: 5.3, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [C(5.35, 17.1, Math.PI / 2, "#3a5a7a"), C(10.65, 17.1, Math.PI / 2, "#7a5a2a")],
      path: [{ x: 8, y: 3.8, rev: true }, { x: 8, y: 17.0, rev: true }] },
    { id: 5, name: "靠左停車", hint: "格子在左側，先對準再倒入，右邊有一輛已停好的車。",
      par3: 20, par2: 32, time: 50,
      world: { w: 16, h: 22 },
      start: { x: 7.15, y: 4.0, ang: -Math.PI / 2 },
      stall: { x: 6.6, y: 17.1, w: 2.6, h: 5.3, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [C(10.0, 17.1, Math.PI / 2, "#4a6a5a")],
      path: [{ x: 7.15, y: 4.0, rev: true }, { x: 6.6, y: 17.0, rev: true }] },
    { id: 6, name: "路邊並排", hint: "這次格子是橫的。把車身轉正，倒進前後車之間。",
      par3: 28, par2: 42, time: 55,
      world: { w: 16, h: 22 },
      start: { x: 4.2, y: 8.0, ang: Math.PI },
      stall: { x: 12.0, y: 8.0, w: 2.45, h: 5.2, ang: 0 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [C(12.0, 4.9, 0, "#5a4a3a"), C(12.0, 11.1, 0, "#3a4a6a")],
      path: [{ x: 4.2, y: 8.0, rev: true }, { x: 12.0, y: 8.0, rev: true }] },
    { id: 7, name: "並排更緊", hint: "前後空間更短，慢慢倒，對齊就停。",
      par3: 28, par2: 42, time: 55,
      world: { w: 16, h: 22 },
      start: { x: 4.0, y: 8.0, ang: Math.PI },
      stall: { x: 12.0, y: 8.0, w: 2.3, h: 5.2, ang: 0 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [C(12.0, 5.15, 0, "#6a3a3a"), C(12.0, 10.85, 0, "#3a5a4a")],
      path: [{ x: 4.0, y: 8.0, rev: true }, { x: 12.0, y: 8.0, rev: true }] },
    { id: 8, name: "柱子旁邊", hint: "格子兩側有柱子，倒車時留給自己一點餘裕。",
      par3: 22, par2: 34, time: 50,
      world: { w: 16, h: 22 },
      start: { x: 8, y: 4.0, ang: -Math.PI / 2 },
      stall: { x: 8, y: 16.8, w: 2.55, h: 5.1, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22),
              R(5.6, 13.8, 1.05, 1.05), R(9.35, 13.8, 1.05, 1.05)],
      parked: [],
      path: [{ x: 8, y: 4.0, rev: true }, { x: 8, y: 16.6, rev: true }] },
    { id: 9, name: "偏左加柱", hint: "起點偏左，又有柱子。先修方向再倒入。",
      par3: 24, par2: 36, time: 55,
      world: { w: 16, h: 22 },
      start: { x: 8.5, y: 4.0, ang: -Math.PI / 2 },
      stall: { x: 9.2, y: 17.0, w: 2.55, h: 5.1, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22),
              R(6.5, 13.6, 1.0, 1.0)],
      parked: [C(12.2, 17.0, Math.PI / 2, "#5a4a6a")],
      path: [{ x: 8.5, y: 4.0, rev: true }, { x: 9.2, y: 17.0, rev: true }] },
    { id: 10, name: "窄口終段", hint: "入口較窄，對準中線再倒，不要急。",
      par3: 22, par2: 34, time: 55,
      world: { w: 16, h: 22 },
      start: { x: 8, y: 3.8, ang: -Math.PI / 2 },
      stall: { x: 8, y: 17.0, w: 2.4, h: 5.1, ang: Math.PI / 2 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22),
              R(5.2, 12.8, 1.15, 1.8), R(9.65, 12.8, 1.15, 1.8)],
      parked: [],
      path: [{ x: 8, y: 3.8, rev: true }, { x: 8, y: 16.8, rev: true }] },
    { id: 11, name: "微斜格子", hint: "格子稍斜，車身也要對到斜角才算停好。",
      par3: 24, par2: 36, time: 55,
      world: { w: 16, h: 22 },
      start: { x: 8.3, y: 4.2, ang: Math.PI / 2 - 0.18 + Math.PI },
      stall: { x: 8.8, y: 16.8, w: 2.55, h: 5.2, ang: Math.PI / 2 - 0.18 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22)],
      parked: [C(6.0, 17.4, Math.PI / 2 - 0.18, "#6a4a3a"), C(12.0, 16.2, Math.PI / 2 - 0.18, "#3a4a6a")],
      path: [{ x: 8.3, y: 4.2, rev: true }, { x: 8.8, y: 16.7, rev: true }] },
    { id: 12, name: "地下室終考", hint: "窄口、柱子、微斜格子。慢慢對準，撞到柱子就得重來。",
      par3: 22, par2: 34, time: 55,
      world: { w: 16, h: 22 },
      start: { x: 8.3, y: 4.0, ang: Math.PI / 2 - 0.18 + Math.PI },
      stall: { x: 8.8, y: 16.8, w: 2.45, h: 5.1, ang: Math.PI / 2 - 0.18 },
      walls: [R(0, 0, 16, 0.4), R(0, 21.6, 16, 0.4), R(0, 0, 0.4, 22), R(15.6, 0, 0.4, 22),
              R(5.3, 12.6, 1.0, 1.0), R(12.0, 12.6, 1.0, 1.0)],
      parked: [C(5.7, 17.4, Math.PI / 2 - 0.18, "#5a3a4a")],
      path: [{ x: 8.3, y: 4.0, rev: true }, { x: 8.8, y: 16.7, rev: true }] }
  ];

  // ---- math / collision ----
  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function carCorners(c) {
    const hx = c.l * 0.5, hy = c.w * 0.5, ca = Math.cos(c.ang), sa = Math.sin(c.ang);
    const pts = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
    return pts.map(function (p) { return { x: c.x + p[0] * ca - p[1] * sa, y: c.y + p[0] * sa + p[1] * ca }; });
  }
  function aabbCorners(r) {
    return [
      { x: r.x, y: r.y }, { x: r.x + r.w, y: r.y },
      { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }
    ];
  }
  function obbCorners(o) {
    const hx = (o.l || o.h) * 0.5, hy = (o.w) * 0.5, ca = Math.cos(o.ang || 0), sa = Math.sin(o.ang || 0);
    const pts = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
    return pts.map(function (p) { return { x: o.x + p[0] * ca - p[1] * sa, y: o.y + p[0] * sa + p[1] * ca }; });
  }
  function axesOf(corners) {
    const ax = [];
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
      ax.push({ x: -dy / L, y: dx / L });
    }
    return ax;
  }
  function project(corners, ax) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < corners.length; i++) {
      const d = corners[i].x * ax.x + corners[i].y * ax.y;
      if (d < min) min = d; if (d > max) max = d;
    }
    return { min: min, max: max };
  }
  function sat(cA, cB) {
    const axes = axesOf(cA).concat(axesOf(cB));
    let minO = Infinity, nx = 0, ny = 0;
    for (let i = 0; i < axes.length; i++) {
      const ax = axes[i], pa = project(cA, ax), pb = project(cB, ax);
      const o = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (o <= 0) return null;
      if (o < minO) {
        minO = o; nx = ax.x; ny = ax.y;
        const midA = (pa.min + pa.max) * 0.5, midB = (pb.min + pb.max) * 0.5;
        if (midA > midB) { nx = -nx; ny = -ny; }
      }
    }
    return { d: minO, nx: nx, ny: ny };
  }

  function inStall(car, stall) {
    const ca = Math.cos(-stall.ang), sa = Math.sin(-stall.ang);
    const dx = car.x - stall.x, dy = car.y - stall.y;
    const lx = dx * ca - dy * sa, ly = dx * sa + dy * ca; // lx along heading
    const along = stall.h * 0.5, side = stall.w * 0.5;
    const inside = Math.abs(lx) <= along * 0.92 && Math.abs(ly) <= side * 0.92;
    const ang = Math.abs(wrap(car.ang - stall.ang));
    const aligned = ang <= CFG.ALIGN || Math.abs(ang - Math.PI) <= CFG.ALIGN;
    const cover = inside && aligned && Math.abs(car.v) < 0.28;
    return cover;
  }

  // ---- state ----
  let level = LEVELS[0], st = "menu", tRun = 0, tHold = 0, tCount = 0, countN = 0;
  let car = null, result = null, bumps = 0, bumpCool = 0, stickX = 0, stickY = 0, stickHeld = false;
  let botMode = false, botStyle = "skilled", viewW = 390, viewH = 844, dpr = 1, ppm = 28;
  let lastTs = 0, acc = 0, fpsNow = 60, fpsSamples = [];
  const canvas = document.getElementById("c");
  const ctx = canvas.getContext("2d");
  const el = {
    hud: document.getElementById("hud"),
    hudTitle: document.getElementById("hudTitle"),
    hudSub: document.getElementById("hudSub"),
    btnView: document.getElementById("btnView"),
    btnLook: document.getElementById("btnLook"),
    hint: document.getElementById("hint"),
    hintBar: document.getElementById("hintBar"),
    stick: document.getElementById("stickZone"),
    knob: document.getElementById("stickKnob"),
    count: document.getElementById("count"),
    sheet: document.getElementById("sheet"),
    menu: document.getElementById("menu"),
    heroTitle: document.getElementById("heroTitle"),
    heroText: document.getElementById("heroText"),
    btnStart: document.getElementById("btnStart"),
    levels: document.getElementById("levels"),
    resTitle: document.getElementById("resTitle"),
    resStars: document.getElementById("resStars"),
    resBody: document.getElementById("resBody"),
    btnNext: document.getElementById("btnNext"),
    btnRetry: document.getElementById("btnRetry"),
    btnMenu: document.getElementById("btnMenu"),
    btnMute: document.getElementById("btnMute"),
    btnPause: document.getElementById("btnPause"),
    modes: document.getElementById("modes")
  };

  // ---- 模式狀態、日期（亞洲／台北）與連續天數 ----
  let mode = "level", actRetry = null, actNext = null, runDate = null, runGen = null, stageIdx = 0, stageScore = 0, runAdvanceT = null;
  let todayOverride = null;
  function todayStr() { return todayOverride || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10); }
  function dayShift(date, n) {
    const a = date.split("-").map(Number);
    return new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)).toISOString().slice(0, 10);
  }
  function streakAfterPlay(dl, date) {
    const o = Object.assign({}, dl);
    if (o.last === date) return o;
    o.streak = (o.last === dayShift(date, -1)) ? (o.streak || 0) + 1 : 1;
    o.last = date; o.maxStreak = Math.max(o.maxStreak || 0, o.streak);
    return o;
  }
  function streakShown(dl, today) { return (dl.last === today || dl.last === dayShift(today, -1)) ? (dl.streak || 0) : 0; }
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  const LAST = LEVELS.length;
  function campaignDone() { return (store.stars[LAST] || 0) > 0; }

  // ---- 無限／每日：一格一格往下停，越後面格子越窄、障礙越多 ----
  // 難度 d 由 0 升到 1：格子寬 3.2→2.35、起點偏移變大、格子角度變斜、兩側加車或柱子、每格時限 45→30 秒。
  const CAR_COLORS = ["#8a5a3a", "#5a6a3a", "#6a3a4a", "#3a5a7a", "#7a5a2a", "#4a6a5a", "#5a4a6a"];
  // 停好的車改用低彩度顏色（只影響外觀，關卡資料與亂數不變）
  const PARKED_TONE = {
    "#8a5a3a": "#b08a6a", "#5a6a3a": "#8fa07a", "#6a3a4a": "#a9808c", "#3a5a7a": "#7f95ad",
    "#7a5a2a": "#b39a6e", "#4a6a5a": "#7f9c90", "#5a4a6a": "#948aa8", "#5a4a3a": "#a08c78",
    "#3a4a6a": "#7c88a3", "#6a3a3a": "#a8807c", "#3a5a4a": "#7c9a88", "#6a4a3a": "#a88c78",
    "#5a3a4a": "#a08090", "#3d6a8a": "#7f9bb0", "#3d5a6a": "#7f95a3"
  };
  function stageDiff(n) { return Math.min(1, n / 14); }
  function genStage(seed, n) {
    const R = rng((seed ^ Math.imul(n + 1, 0x9E3779B1)) >>> 0);
    const d = stageDiff(n);
    const type = n < 2 ? 0 : Math.floor(R() * (d < 0.35 ? 3 : 4));
    const W = 16, H = 22;
    const walls = [R(0, 0, W, 0.4), R(0, 21.6, W, 0.4), R(0, 0, 0.4, H), R(15.6, 0, 0.4, H)];
    const parked = [];
    const col = function () { return CAR_COLORS[Math.floor(R() * CAR_COLORS.length)]; };
    const time = Math.round(45 - 15 * d);
    const id = "s" + n, name = "第 " + (n + 1) + " 格";
    if (type === 3) {
      // 路邊並排：格子橫放
      const gap = 6.0 - 0.9 * d;
      const w = 2.45 - 0.15 * d;
      const sy = 8.0;
      parked.push(C(12.0, sy - gap / 2 - 1.75 + 0.0, 0, col()));
      parked.push(C(12.0, sy + gap / 2 + 1.75, 0, col()));
      // 以格寬調整前後車距離：前後車半長 1.75，格子半長 2.6
      parked[0].y = sy - (gap / 2 + 1.75); parked[1].y = sy + (gap / 2 + 1.75);
      const start = { x: 4.2, y: sy + (R() - 0.5) * 1.2 * d, ang: Math.PI };
      return { id: id, name: name + "（並排）", type: type, hint: "把車身轉正，倒進前後車之間。", time: time, world: { w: W, h: H },
        start: start, stall: { x: 12.0, y: sy, w: w, h: 5.2, ang: 0 }, walls: walls, parked: parked,
        path: [start, { x: 12.0, y: sy, rev: true }], d: d };
    }
    const sw = 3.2 - 0.85 * d;
    const tilt = d > 0.45 ? (R() < 0.5 ? -1 : 1) * (0.08 + 0.12 * d) : 0;
    const ang = Math.PI / 2 - tilt;
    const cx = 8 + (R() - 0.5) * 1.6 * d;
    const stall = { x: cx, y: 17.0, w: sw, h: 5.2, ang: ang };
    const off = (R() - 0.5) * (0.6 + 2.4 * d);
    const start = { x: Math.max(3, Math.min(13, cx + off)), y: 4.0, ang: -Math.PI / 2 };
    // 格子兩側方向（垂直於格子長軸）
    const px = Math.cos(ang + Math.PI / 2), py = Math.sin(ang + Math.PI / 2);
    const side = sw / 2 + 0.85 + 0.35 * (1 - d);
    if (type === 1 || type === 2 || d > 0.5) {
      const both = type === 2 || d > 0.6;
      const sides = both ? [-1, 1] : [R() < 0.5 ? -1 : 1];
      sides.forEach(function (k) {
        parked.push(C(cx + px * side * k, stall.y + py * side * k + (k > 0 ? 0 : 0), ang, col()));
      });
    }
    if (d > 0.3 && R() < 0.3 + 0.6 * d) {
      // 入口兩側柱子
      const gapHalf = sw / 2 + 0.75 + 0.5 * (1 - d);
      [-1, 1].forEach(function (k) {
        walls.push(R(cx + k * gapHalf - 0.5, 12.9, 1.0, 1.0));
      });
    }
    return { id: id, name: name, type: type, hint: "倒進黃色虛線格子，對齊停穩。停好會自動換下一格。", time: time, world: { w: W, h: H },
      start: start, stall: stall, walls: walls, parked: parked,
      path: [start, { x: cx, y: 16.8, rev: true }], d: d };
  }

  function layout() {
    viewW = window.innerWidth; viewH = window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(viewW * dpr); canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", layout);
  layout();

  function makeCar(s) {
    return { x: s.x, y: s.y, ang: s.ang, v: 0, steer: 0, l: CFG.CAR_L, w: CFG.CAR_W };
  }

  function renderModes() {
    if (!el.modes) return;
    const open = campaignDone(), today = todayStr();
    el.modes.className = open ? "on" : "";
    const dl = store.daily, shown = streakShown(dl, today), played = dl.date === today;
    const lock = "破完 " + LAST + " 關解鎖";
    const cards = [
      { id: "endless", title: "無限模式", sub: open ? (store.endless.best ? "最佳 " + store.endless.best + " 格" : "還沒玩過，一格比一格難") : lock,
        go: function () { startRun("endless"); } },
      { id: "daily", title: "每日挑戰　" + today.slice(5).replace("-", "/"),
        sub: open ? (played ? "今日最佳 " + dl.best + " 格" : "今天還沒玩") + "　連續 " + shown + " 天" : lock,
        go: function () { startRun("daily"); } }
    ];
    el.modes.innerHTML = '<h2>' + (open ? "闖關完成，接下來玩這個" : "闖關之後") + '</h2><div class="choices"></div>';
    const choices = el.modes.querySelector(".choices");
    cards.forEach(function (c, i) {
      const b = document.createElement("button");
      b.id = "mode-" + c.id; b.disabled = !open;
      b.className = open && (i === 0 ? !store.endless.runs : (store.endless.runs > 0 && !played)) ? "go" : "";
      b.type = "button";
      b.innerHTML = '<span class="n">' + c.title + '</span><span class="s">' + c.sub + "</span>";
      b.onclick = function () { c.go(); };
      choices.appendChild(b);
    });
  }

  // 選單主卡：下一步要玩的關（第一個已解鎖但還沒過的關）
  function nextLevelId() {
    for (let i = 1; i <= LAST; i++) if (i <= store.unlocked && !(store.stars[i] > 0)) return i;
    return null;
  }
  function renderHero() {
    if (!el.btnStart) return;
    const done = LEVELS.filter(function (L) { return store.stars[L.id] > 0; }).length;
    const next = nextLevelId();
    let label, go;
    if (campaignDone()) {
      el.heroTitle.textContent = "歡迎回來";
      el.heroText.textContent = "已完成 " + LAST + " / " + LAST + " 關。全部關卡都完成了。";
      label = store.endless.runs ? "無限模式" : "挑戰無限模式";
      go = function () { startRun("endless"); };
    } else if (done > 0 || store.unlocked > 1) {
      el.heroTitle.textContent = "歡迎回來";
      el.heroText.textContent = "已完成 " + done + " / " + LAST + " 關。" + (next ? "下一關：" + next + "　" + LEVELS[next - 1].name + "。" : "");
      const id = next || 1;
      label = "接續第 " + id + " 關";
      go = function () { startLevel(id); };
    } else {
      el.heroTitle.textContent = "怎麼玩";
      el.heroText.textContent = "下方撥桿：往上推前進，往下拉後退，左右轉彎。把車子倒進黃色虛線格子，對齊停穩就過關。";
      label = "開始第 1 關";
      go = function () { startLevel(1); };
    }
    el.btnStart.textContent = label;
    el.btnStart.onclick = function () { sfx("click"); go(); };
  }

  function renderMenu() {
    renderModes();
    renderHero();
    el.menu.scrollTop = 0;
    el.levels.innerHTML = "";
    LEVELS.forEach(function (L) {
      const b = document.createElement("button");
      b.type = "button";
      const locked = L.id > store.unlocked;
      b.disabled = locked;
      const stars = store.stars[L.id] || 0;
      const best = store.bestTime[L.id];
      b.innerHTML = '<span class="n">' + (stars > 0 ? "✓　" : "") + L.id + "　" + L.name + "</span>" +
        '<span class="s">' + (locked ? "未解鎖" : ("★".repeat(stars) + '<span class="off">' + "☆".repeat(3 - stars) + "</span>" + (best != null ? ("　" + best.toFixed(1) + " 秒") : ""))) + "</span>";
      b.onclick = function () { if (!locked) startLevel(L.id); };
      el.levels.appendChild(b);
    });
  }

  function startLevel(id, opts) {
    opts = opts || {};
    mode = "level"; runDate = null;
    if (runAdvanceT) { clearTimeout(runAdvanceT); runAdvanceT = null; }
    level = LEVELS.find(function (L) { return L.id === id; }) || LEVELS[0];
    beginStage(opts, level.id + "　" + level.name);
  }
  function startRun(kind, opts) {
    opts = opts || {};
    mode = kind;
    if (runAdvanceT) { clearTimeout(runAdvanceT); runAdvanceT = null; }
    let seed;
    if (kind === "daily") {
      runDate = opts.date || todayStr();
      seed = hashStr("daoche-daily-" + runDate);
    } else {
      runDate = null;
      seed = opts.seed != null ? opts.seed >>> 0 : (Math.random() * 4294967295) >>> 0;
    }
    runGen = { seed: seed };
    stageIdx = 0; stageScore = 0;
    level = genStage(seed, 0);
    beginStage(opts, (kind === "daily" ? "每日挑戰　" + runDate.slice(5).replace("-", "/") : "無限模式") + "　第 1 格");
    if (kind === "daily") el.hint.textContent = "今天每個人的格子都一樣。停好會自動換下一格；失敗後可重來，刷新今天的最佳。";
    else el.hint.textContent = "一格一格往下停，格子越來越窄。停好會自動換下一格。";
  }
  function nextStage() {
    runAdvanceT = null;
    if (mode === "level" || st !== "stageclear") return;
    stageIdx += 1;
    level = genStage(runGen.seed, stageIdx);
    const keepBot = botMode, keepStyle = botStyle;
    beginStage({ bot: keepBot, driver: keepStyle }, (mode === "daily" ? "每日挑戰　" + runDate.slice(5).replace("-", "/") : "無限模式") + "　第 " + (stageIdx + 1) + " 格");
    if (keepBot) beginPlay();
  }
  function beginStage(opts, title) {
    car = makeCar(level.start);
    tRun = 0; tHold = 0; bumps = 0; bumpCool = 0; result = null; stickX = 0; stickY = 0;
    botMode = !!opts.bot;
    botStyle = opts.driver || "skilled";
    lookBack = false; if (el.btnLook) syncLook();
    st = "countdown";
    countN = CFG.COUNTDOWN_S;
    tCount = 0;
    el.menu.hidden = true;
    el.sheet.classList.remove("on");
    el.hud.hidden = false; el.btnView.hidden = false; syncLook();
    el.hudTitle.textContent = title;
    el.hudSub.textContent = "準備";
    el.hint.textContent = level.hint;
    el.hintBar.classList.add("on");
    el.stick.classList.add("on");
    el.count.classList.add("on");
    el.count.textContent = String(countN);
    el.btnPause.hidden = false;
    resetStick();
  }
  function runBest() {
    if (mode === "endless") return store.endless.best;
    return store.daily.date === runDate ? store.daily.best : 0;
  }
  // 每停好一格就更新最佳，中途離開也不會少記
  function recordRunBest() {
    if (mode === "endless") {
      if (stageScore > store.endless.best) { store.endless.best = stageScore; saveStore(); }
    } else if (mode === "daily") {
      const dd = store.daily;
      if (dd.date !== runDate) { dd.date = runDate; dd.best = 0; }
      if (stageScore > dd.best) { dd.best = stageScore; saveStore(); }
    }
  }
  function finishStage(ok, reason) {
    if (ok) {
      stageScore += 1;
      recordRunBest();
      st = "stageclear";
      sfx("ok");
      el.hudSub.textContent = "停好了　已停 " + stageScore + " 格";
      el.stick.classList.remove("on");
      if (botMode) return; // 測試時由呼叫端推進
      runAdvanceT = setTimeout(nextStage, 900);
      return;
    }
    sfx("fail");
    const score = stageScore;
    const o = { mode: mode, ok: false, score: score, reason: reason, bumps: bumps, newBest: false };
    if (mode === "endless") {
      store.endless.runs = (store.endless.runs || 0) + 1;
      if (score > store.endless.best) { store.endless.best = score; o.newBest = true; }
    } else {
      const dd = store.daily;
      if (dd.date !== runDate) { dd.date = runDate; dd.best = 0; }
      dd.runs = (dd.runs || 0) + 1;
      if (score > dd.best) { dd.best = score; o.newBest = true; }
      store.daily = Object.assign({}, dd, streakAfterPlay(dd, runDate));
    }
    saveStore();
    o.best = runBest();
    result = o;
    st = "result";
    const kind = mode;
    el.resTitle.textContent = "這次停了 " + score + " 格";
    el.resStars.textContent = o.newBest ? "新紀錄！" : "";
    el.resBody.textContent = reason + "。" + (kind === "daily"
      ? "今天（" + runDate.slice(5).replace("-", "/") + "）最佳 " + o.best + " 格，連續玩了 " + streakShown(store.daily, runDate) + " 天。"
      : "最佳 " + o.best + " 格。") + "按「馬上再停」立刻重來，不用等。";
    el.btnRetry.textContent = "馬上再停";
    el.btnRetry.className = "pri";
    el.btnNext.style.display = "none";
    actRetry = function () { startRun(kind); };
    el.btnMenu.textContent = "回選單";
    el.sheet.classList.add("on");
    el.stick.classList.remove("on");
    el.hintBar.classList.remove("on");
  }

  function beginPlay() {
    st = "play";
    el.count.classList.remove("on");
    el.hudSub.textContent = level.time.toFixed(0) + " 秒";
  }
  function finishRun(ok, reason) {
    if (st === "result" || st === "stageclear") return;
    if (mode !== "level") { finishStage(ok, reason); return; }
    const time = tRun;
    let stars = 0;
    if (ok) {
      if (time <= level.par3 && bumps === 0) stars = 3;
      else if (time <= level.par2) stars = 2;
      else stars = 1;
      if ((store.stars[level.id] || 0) < stars) store.stars[level.id] = stars;
      if (store.bestTime[level.id] == null || time < store.bestTime[level.id]) store.bestTime[level.id] = time;
      if (store.unlocked < level.id + 1) store.unlocked = Math.min(LEVELS.length, level.id + 1);
      saveStore();
      sfx("ok");
    } else sfx("fail");
    result = { ok: ok, reason: reason, time: time, stars: stars, bumps: bumps, id: level.id, name: level.name };
    st = "result";
    el.resTitle.textContent = ok ? "停好了" : "沒停進去";
    el.resStars.textContent = ok ? "★".repeat(stars) + "☆".repeat(3 - stars) : "☆☆☆";
    el.resBody.textContent = (ok ? reason + "，用了 " + time.toFixed(2) + " 秒" : reason) + (bumps ? ("，擦撞 " + bumps + " 次") : "");
    const lastOk = ok && level.id === LAST;
    el.btnNext.style.display = (ok && level.id < LAST) ? "" : "none";
    el.btnNext.textContent = "下一關";
    el.btnRetry.textContent = "再停一次";
    el.btnRetry.className = "sec"; el.btnNext.className = "pri";
    actRetry = function () { startLevel(level.id); };
    actNext = function () { if (level.id < LAST) startLevel(level.id + 1); };
    if (lastOk) {
      // 破完最後一關：主按鈕直接去無限模式
      el.resBody.textContent += "。12 關全部完成，無限模式和每日挑戰解鎖了！";
      el.btnNext.style.display = "";
      el.btnNext.textContent = "挑戰無限模式";
      actNext = function () { startRun("endless"); };
      el.btnRetry.textContent = "再停一次";
    }
    el.btnMenu.textContent = "關卡選單";
    el.sheet.classList.add("on");
    el.stick.classList.remove("on");
    el.hintBar.classList.remove("on");
  }

  function applyDrive(dt) {
    let ax = 0, ay = 0;
    if (botMode) applyBot();
    ax = stickX; ay = stickY;
    const steerT = ax * CFG.MAX_STEER;
    car.steer += (steerT - car.steer) * 8 * dt;
    if (Math.abs(ay) < 0.06) {
      const s = Math.abs(car.v);
      const dec = CFG.DRAG * dt;
      if (s <= dec) car.v = 0; else car.v -= Math.sign(car.v) * dec;
    } else if (ay > 0) {
      car.v += CFG.ACC_FWD * ay * dt;
    } else {
      car.v += CFG.ACC_REV * ay * dt;
    }
    if (car.v > CFG.MAX_FWD) car.v = CFG.MAX_FWD;
    if (car.v < -CFG.MAX_REV) car.v = -CFG.MAX_REV;
    const ca = Math.cos(car.ang), sa = Math.sin(car.ang);
    car.x += ca * car.v * dt;
    car.y += sa * car.v * dt;
    if (Math.abs(car.v) > 0.05) {
      car.ang = wrap(car.ang + (car.v / CFG.WHEELBASE) * Math.tan(car.steer) * dt);
    }
  }

  function resolveHits() {
    const mine = carCorners(car);
    let hit = null, maxV = 0;
    function consider(other) {
      const h = sat(mine, other);
      if (!h) return;
      car.x += h.nx * h.d;
      car.y += h.ny * h.d;
      const vn = car.v * (Math.cos(car.ang) * h.nx + Math.sin(car.ang) * h.ny);
      if (vn > 0) car.v -= vn * 0.9;
      else car.v -= vn * 0.35;
      const imp = Math.abs(vn);
      if (imp > maxV) { maxV = imp; hit = h; }
    }
    level.walls.forEach(function (w) { consider(aabbCorners(w)); });
    (level.parked || []).forEach(function (p) { consider(obbCorners(p)); });
    if (hit && maxV > CFG.BUMP_COUNT && st === "play") {
      if (bumpCool <= 0) {
        bumps += 1;
        bumpCool = 0.28;
        if (!botMode) sfx("bump");
      }
      if (maxV > CFG.BUMP_FAIL) finishRun(false, "撞上了");
    }
    return maxV;
  }

  function applyBot() {
    if (botStyle === "full") { stickX = 0; stickY = 1; return; } // floor forward
    if (botStyle === "neverBrake") { stickX = 0; stickY = 1; return; }
    if (botStyle === "tap") {
      const phase = tRun % 0.55;
      stickX = 0; stickY = phase < 0.22 ? 1 : 0;
      return;
    }
    const path = level.path || [{ x: level.stall.x, y: level.stall.y, rev: true }];
    if (car.wp == null) car.wp = 0;
    while (car.wp < path.length - 1 && Math.hypot(car.x - path[car.wp].x, car.y - path[car.wp].y) < 0.85) car.wp += 1;
    let tgt = path[car.wp];
    const last = path[path.length - 1];
    if (Math.hypot(car.x - last.x, car.y - last.y) < 1.35) tgt = { x: level.stall.x, y: level.stall.y, rev: true };
    const dx = tgt.x - car.x, dy = tgt.y - car.y;
    const dist = Math.hypot(dx, dy);
    let wantAng = Math.atan2(dy, dx);
    const rev = !!tgt.rev;
    if (rev) wantAng = wrap(wantAng + Math.PI);
    let err = wrap(wantAng - car.ang);
    stickX = Math.max(-1, Math.min(1, (rev ? -1 : 1) * err * 1.35));
    const stallDist = Math.hypot(car.x - level.stall.x, car.y - level.stall.y);
    const aligned = Math.abs(wrap(car.ang - level.stall.ang)) < CFG.ALIGN * 1.4
      || Math.abs(wrap(car.ang - level.stall.ang - Math.PI)) < CFG.ALIGN * 1.4;
    function brakeStick() {
      if (car.v > 0.12) return -1;
      if (car.v < -0.12) return 1;
      return 0;
    }
    if (inStall(car, level.stall) || (stallDist < 2.4 && aligned)) {
      stickY = brakeStick();
      if (Math.abs(car.v) < 0.2) { stickY = 0; stickX = 0; }
    } else if (stallDist < 5.5 && car.wp >= path.length - 1) {
      const cap = Math.max(0.18, Math.min(0.55, stallDist / 10));
      const spd = rev ? -1 : 1;
      if (Math.abs(car.v) > 1.6) stickY = brakeStick();
      else stickY = spd * cap;
      if (Math.abs(err) > 0.85) stickY *= 0.4;
    } else {
      const spd = rev ? -1 : 1;
      const cap = dist < 2 ? 0.4 : 0.85;
      stickY = spd * cap;
      if (Math.abs(err) > 0.85) stickY *= 0.4;
    }
  }

  function stepSim(dt) {
    if (st === "countdown") {
      tCount += dt;
      const left = Math.ceil(CFG.COUNTDOWN_S - tCount);
      if (left !== countN && left > 0) { countN = left; el.count.textContent = String(countN); if (!botMode) sfx("tick"); }
      if (tCount >= CFG.COUNTDOWN_S) beginPlay();
      return;
    }
    if (st !== "play") return;
    tRun += dt;
    if (bumpCool > 0) bumpCool -= dt;
    applyDrive(dt);
    resolveHits();
    if (st !== "play") return;
    const remain = Math.max(0, level.time - tRun);
    el.hudSub.textContent = (mode !== "level" ? "已停 " + stageScore + " 格 · " : "") + remain.toFixed(1) + " 秒" + (bumps ? (" · 擦撞 " + bumps) : "");
    if (tRun >= level.time) { finishRun(false, "逾時"); return; }
    if (inStall(car, level.stall)) {
      tHold += dt;
      if (tHold >= CFG.HOLD) finishRun(true, "停進格子了");
    } else tHold = 0;
  }

  // ---- draw ----
  function worldToScreen() {
    const W = level.world;
    const padT = 86, padB = 190, padS = 16;
    const usableW = viewW - padS * 2, usableH = viewH - padT - padB;
    ppm = Math.min(usableW / W.w, usableH / W.h);
    const ox = (viewW - W.w * ppm) * 0.5;
    const oy = padT + (usableH - W.h * ppm) * 0.5;
    return { ppm: ppm, ox: ox, oy: oy };
  }
  function sx(x, cam) { return cam.ox + x * cam.ppm; }
  function sy(y, cam) { return cam.oy + (level.world.h - y) * cam.ppm; }

  // ---- 場景：考照練習式平面畫法（見 docs/car-visual-spec.md）----
  const ART = {
    ground: "#b7cea8",   // 停車場外的地面
    road: "#516766",     // 停車區路面
    curb: "#decdaf",     // 外圍路緣
    pillar: "#decdaf",   // 柱子
    target: "#f9d475",   // 目標格黃色虛線
    bay: "#526867",      // 目標格底
    car: "#f3be59",      // 玩家車
    glassFront: "#426965", glassRear: "#658a80", lamp: "#fff8dd"
  };

  function drawPoly(cam, corners, fill, stroke, lw) {
    ctx.beginPath();
    for (let i = 0; i < corners.length; i++) {
      const p = corners[i], x = sx(p.x, cam), y = sy(p.y, cam);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
  }

  // 平面小黃車：圓角車身、前擋與後窗、兩個小頭燈；車頭朝 +x（本地座標）
  function roundRectPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawCarShape(cam, c, body) {
    const u = cam.ppm; // 1 公尺的像素
    ctx.save();
    ctx.translate(sx(c.x, cam), sy(c.y, cam));
    ctx.rotate(-c.ang);
    const L = c.l * u, W = c.w * u;
    ctx.fillStyle = body;
    roundRectPath(-L / 2, -W / 2, L, W, W * 0.24);
    ctx.fill();
    // 前擋（靠車頭）、後窗（靠車尾）
    ctx.fillStyle = ART.glassFront;
    ctx.fillRect(L * 0.10, -W * 0.37, L * 0.17, W * 0.74);
    ctx.fillStyle = ART.glassRear;
    ctx.fillRect(-L * 0.33, -W * 0.35, L * 0.13, W * 0.70);
    // 頭燈
    ctx.fillStyle = ART.lamp;
    ctx.fillRect(L * 0.5 - L * 0.07, -W * 0.40, L * 0.06, W * 0.20);
    ctx.fillRect(L * 0.5 - L * 0.07, W * 0.20, L * 0.06, W * 0.20);
    ctx.restore();
  }

  // ---- 車後／駕駛座視角：和考照練習 street-camera 同一套平面透視（只換畫法，不碰物理與判定）----
  // 鏡頭沿車頭方向往前看（和考照練習停車練習一致）；倒車時可按「看後方」暫時往後看。
  const P3 = {
    skyTop: "#83c7da", skyBottom: "#eff1ce",
    carSide: "#efb74c", carBack: "#d9983f", carTop: "#ffcf70", carBottom: "#424e50",
    glass: "#476972", tail: "#b84a3f", plate: "#fff3d1", head: "#fff8dd",
    curbSide: "#cdbb9b", pillarSide: "#cdbb9b", pillarTop: "#e6d8bd"
  };
  let lookBack = false;
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  function drawPerspective(cockpit) {
    const w = viewW, h = viewH;
    const behind = cockpit ? -0.45 : 7.7, height = cockpit ? 1.1 : 2.75;
    const lens = Math.min(w * 0.86, h * (cockpit ? 0.97 : 1.12)), horizon = h * (cockpit ? 0.47 : 0.34);
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, P3.skyTop); sky.addColorStop(1, P3.skyBottom);
    ctx.fillStyle = ART.ground; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, horizon);
    ctx.fillStyle = ART.ground; ctx.fillRect(0, horizon, w, h - horizon);
    const a = car.ang + (lookBack ? Math.PI : 0), fx = Math.cos(a), fy = Math.sin(a);
    const cx = car.x - behind * fx, cy = car.y - behind * fy;
    const NEAR = 0.5;
    function cam(px, py, z) {
      const dx = px - cx, dy = py - cy;
      return [dx * fy - dy * fx, dx * fx + dy * fy, z || 0]; // [右, 深度, 高]：右手邊 = 畫面右
    }
    function proj(c) { return [w / 2 + lens * c[0] / c[1], horizon + lens * (height - c[2]) / c[1]]; }
    function poly(pts, color) {
      const vs = pts.map(function (p) { return cam(p[0], p[1], p[2]); });
      const out = [];
      for (let i = 0; i < vs.length; i++) {
        const p = vs[i], q = vs[(i + 1) % vs.length];
        if (p[1] >= NEAR) out.push(p);
        if ((p[1] >= NEAR) !== (q[1] >= NEAR)) {
          const k = (NEAR - p[1]) / (q[1] - p[1]);
          out.push([p[0] + (q[0] - p[0]) * k, NEAR, p[2] + (q[2] - p[2]) * k]);
        }
      }
      if (out.length < 3) return;
      ctx.beginPath();
      out.forEach(function (c, i) { const s = proj(c); if (i === 0) ctx.moveTo(s[0], s[1]); else ctx.lineTo(s[0], s[1]); });
      ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    }
    function depthOf(px, py) { return (px - cx) * fx + (py - cy) * fy; }
    // 地面多邊形（z=0）
    function ground(corners, color) { poly(corners.map(function (p) { return [p.x, p.y, 0]; }), color); }
    // 直立長方體：底面四角 corners（逆時針或順時針皆可），高度 z0..z1
    function prism(corners, z0, z1, cols) {
      poly(corners.map(function (p) { return [p.x, p.y, z1]; }), cols.top);
      const faces = [];
      for (let i = 0; i < corners.length; i++) {
        const p = corners[i], q = corners[(i + 1) % corners.length];
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
        // 外側法線：取離多邊形中心較遠的一側
        faces.push({ d: depthOf(mx, my), f: [p, q] });
      }
      const ccx = corners.reduce(function (s, p) { return s + p.x; }, 0) / corners.length;
      const ccy = corners.reduce(function (s, p) { return s + p.y; }, 0) / corners.length;
      faces.sort(function (u, v) { return v.d - u.d; });
      faces.forEach(function (fc) {
        const p = fc.f[0], q = fc.f[1];
        // 只畫面朝鏡頭的邊：邊的外側方向與「邊中點→鏡頭」同向
        let nx = q.y - p.y, ny = -(q.x - p.x);
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
        if ((mx - ccx) * nx + (my - ccy) * ny < 0) { nx = -nx; ny = -ny; }
        if ((cx - mx) * nx + (cy - my) * ny <= 0) return;
        poly([[p.x, p.y, z0], [q.x, q.y, z0], [q.x, q.y, z1], [p.x, p.y, z1]], cols.side);
      });
    }
    const Wd = level.world;
    const curb = 0.4;
    // 外圍路緣（有一點高度）、停車區路面
    prism([{ x: -curb, y: -curb }, { x: Wd.w + curb, y: -curb }, { x: Wd.w + curb, y: Wd.h + curb }, { x: -curb, y: Wd.h + curb }], 0, 0.18, { top: ART.curb, side: P3.curbSide });
    ground([{ x: 0, y: 0 }, { x: Wd.w, y: 0 }, { x: Wd.w, y: Wd.h }, { x: 0, y: Wd.h }], ART.road);
    // 柱子
    level.walls.forEach(function (wl) {
      const outer = (wl.w >= Wd.w - 0.01 && wl.h <= 0.5) || (wl.h >= Wd.h - 0.01 && wl.w <= 0.5);
      if (outer) return;
      prism(aabbCorners(wl), 0, 1.3, { top: P3.pillarTop, side: ART.pillar });
    });
    // 目標格
    const stall = level.stall, sc = obbCorners({ x: stall.x, y: stall.y, w: stall.w, l: stall.h, ang: stall.ang });
    ground(sc, ART.bay);
    const sa = stall.ang, ex = [Math.cos(sa), Math.sin(sa)], ey = [-Math.sin(sa), Math.cos(sa)];
    const hw = stall.w / 2, hl = stall.h / 2;
    function stallPt(u, v) { return [stall.x + ex[0] * u + ey[0] * v, stall.y + ex[1] * u + ey[1] * v]; }
    function dashLine(p, q, width) {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(len / 0.62));
      const ux = (q[0] - p[0]) / len, uy = (q[1] - p[1]) / len, nx = -uy * width / 2, ny = ux * width / 2;
      for (let i = 0; i < n; i++) {
        const s0 = len * i / n, s1 = s0 + len / n * 0.62;
        const a0 = [p[0] + ux * s0, p[1] + uy * s0], a1 = [p[0] + ux * s1, p[1] + uy * s1];
        poly([[a0[0] + nx, a0[1] + ny], [a1[0] + nx, a1[1] + ny], [a1[0] - nx, a1[1] - ny], [a0[0] - nx, a0[1] - ny]], ART.target);
      }
    }
    dashLine(stallPt(-hw, -hl), stallPt(hw, -hl), 0.14);
    dashLine(stallPt(hw, -hl), stallPt(hw, hl), 0.14);
    dashLine(stallPt(hw, hl), stallPt(-hw, hl), 0.14);
    dashLine(stallPt(-hw, hl), stallPt(-hw, -hl), 0.14);
    // 車子：由遠到近
    const items = (level.parked || []).map(function (p) {
      return { d: depthOf(p.x, p.y), c: { x: p.x, y: p.y, ang: p.ang, l: p.l || 3.5, w: p.w || 1.7 }, color: PARKED_TONE[p.color] || "#7f95a3", player: false };
    });
    if (!cockpit) items.push({ d: depthOf(car.x, car.y), c: car, color: ART.car, player: true });
    items.sort(function (u, v) { return v.d - u.d; });
    items.forEach(function (it) { drawSolidCar(it.c, it.color, it.player, prism, poly, depthOf, cx, cy); });
    if (cockpit) {
      // 引擎蓋壓低到撥桿圓盤下方（圓盤往上移，底邊約在畫面底部往上 76px），只在最底部留一條，不再蓋住撥桿
      const base = document.getElementById("stickBase");
      const br = base && el.stick && el.stick.classList.contains("on") ? base.getBoundingClientRect() : null;
      const cr = canvas.getBoundingClientRect();
      const hoodTop = br && br.height ? Math.min(h - 10, br.bottom - cr.top + 4) : h - 72;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, hoodTop, w, h - hoodTop); ctx.clip();
      ctx.beginPath(); ctx.moveTo(0, hoodTop + (h - hoodTop) * 0.7); ctx.quadraticCurveTo(w * 0.5, hoodTop - (h - hoodTop) * 0.3, w, hoodTop + (h - hoodTop) * 0.7); ctx.lineTo(w, h); ctx.lineTo(0, h);
      ctx.fillStyle = "#e6a745"; ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#253d40"; ctx.fillRect(0, h - 8, w, 8);
    }
    if (lookBack) {
      ctx.fillStyle = "rgba(255,253,245,.88)";
      ctx.font = "bold 15px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      const label = "◀ 後方 ▶";
      ctx.fillStyle = "rgba(23,77,70,.82)";
      roundRectPath(12, horizon - 34, 92, 28, 9); ctx.fill();
      ctx.fillStyle = "#fff9e9"; ctx.fillText(label, 24, horizon - 20);
    }
  }
  // 立體平面車：車身、車頂、前後玻璃、頭燈／尾燈；車頭朝 ang
  function drawSolidCar(c, color, player, prism, poly, depthOf, cx, cy) {
    const ca = Math.cos(c.ang), sa = Math.sin(c.ang), L = c.l, W = c.w;
    function P(f, r) { return { x: c.x + f * ca - r * sa, y: c.y + f * sa + r * ca }; }
    const hl = L / 2, hw = W / 2;
    const body = [P(-hl, -hw), P(hl, -hw), P(hl, hw), P(-hl, hw)];
    const side = player ? P3.carSide : color, top = player ? P3.carTop : shade(color, 1.05);
    prism(body, 0.12, 0.72, { top: side, side: side });
    const cabin = [P(-L * 0.30, -hw * 0.84), P(L * 0.26, -hw * 0.84), P(L * 0.26, hw * 0.84), P(-L * 0.30, hw * 0.84)];
    prism(cabin, 0.72, 1.3, { top: top, side: P3.glass });
    // 車頭燈（前面）、尾燈（後面）：貼在車身前後面外側一點
    function face(f, r0, r1, z0, z1, col) {
      const p = P(f, r0), q = P(f, r1);
      poly([[p.x, p.y, z0], [q.x, q.y, z0], [q.x, q.y, z1], [p.x, p.y, z1]], col);
    }
    const front = P(hl + 0.01, 0), rear = P(-hl - 0.01, 0);
    if (depthOf(front.x, front.y) > 0.5 && ((cx - front.x) * ca + (cy - front.y) * sa) > 0) {
      face(hl + 0.01, -hw * 0.86, -hw * 0.46, 0.42, 0.6, P3.head);
      face(hl + 0.01, hw * 0.46, hw * 0.86, 0.42, 0.6, P3.head);
    }
    if (depthOf(rear.x, rear.y) > 0.5 && -((cx - rear.x) * ca + (cy - rear.y) * sa) > 0) {
      face(-hl - 0.01, -hw * 0.86, -hw * 0.46, 0.38, 0.58, P3.tail);
      face(-hl - 0.01, hw * 0.46, hw * 0.86, 0.38, 0.58, P3.tail);
      if (player) face(-hl - 0.012, -hw * 0.26, hw * 0.26, 0.3, 0.5, P3.plate);
    }
  }
  // 視角：和考照練習停車練習一樣三段循環 俯視 → 車後 → 駕駛座（按 C 或按鈕），預設俯視，不存偏好
  const VIEW_NAMES = ["俯視", "車後", "駕駛座"];
  let view = 0;
  function cycleView() {
    view = (view + 1) % VIEW_NAMES.length;
    lookBack = false;
    el.btnView.textContent = "視角：" + VIEW_NAMES[view];
    syncLook();
  }
  // 「看後方」只在車後／駕駛座視角出現：點一下（或按 R）切換，鏡頭轉 180° 看車尾方向；換視角或重開會回到往前看
  function syncLook() {
    if (!el.btnLook) return;
    el.btnLook.hidden = el.hud.hidden || !view || st === "menu";
    el.btnLook.setAttribute("aria-pressed", lookBack ? "true" : "false");
  }
  function draw() {
    if (view && car && st !== "menu") { drawPerspective(view === 2); return; }
    ctx.fillStyle = ART.ground;
    ctx.fillRect(0, 0, viewW, viewH);
    if (st === "menu" || !level) return;
    const cam = worldToScreen();
    const W = level.world;
    const x0 = sx(0, cam), y0 = sy(W.h, cam), pw = W.w * cam.ppm, ph = W.h * cam.ppm;
    // 外圍路緣（原本的外框牆改成平面路緣色）
    const curb = Math.max(6, 0.4 * cam.ppm);
    ctx.fillStyle = ART.curb;
    ctx.fillRect(x0 - curb, y0 - curb, pw + curb * 2, ph + curb * 2);
    // 停車區路面
    ctx.fillStyle = ART.road;
    ctx.fillRect(x0, y0, pw, ph);
    // 柱子與其他牆塊（外圍牆已併入路緣）
    ctx.fillStyle = ART.pillar;
    level.walls.forEach(function (w) {
      const outer = (w.w >= W.w - 0.01 && w.h <= 0.5) || (w.h >= W.h - 0.01 && w.w <= 0.5);
      if (outer) return;
      ctx.fillRect(sx(w.x, cam), sy(w.y + w.h, cam), w.w * cam.ppm, w.h * cam.ppm);
    });
    // 目標格：黃色虛線
    const stall = level.stall;
    ctx.save();
    ctx.setLineDash([7, 4]);
    drawPoly(cam, obbCorners({ x: stall.x, y: stall.y, w: stall.w, l: stall.h, ang: stall.ang }), ART.bay || "#526867", ART.target, 3);
    ctx.restore();
    // 停好的車：同款平面車形，低彩度顏色
    (level.parked || []).forEach(function (p) {
      drawCarShape(cam, { x: p.x, y: p.y, ang: p.ang, l: p.l || 3.5, w: p.w || 1.7 }, PARKED_TONE[p.color] || "#7f95a3");
    });
    // 玩家車
    if (car) drawCarShape(cam, car, ART.car);
  }
  // ---- stick ----
  function resetStick() {
    stickX = 0; stickY = 0; stickHeld = false;
    el.knob.style.transform = "translate(0,0)";
  }
  function setStickFromEvent(ev) {
    const base = document.getElementById("stickBase").getBoundingClientRect();
    const cx = base.left + base.width / 2, cy = base.top + base.height / 2;
    const t = ev.touches ? ev.touches[0] : ev;
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const max = base.width * 0.42, L = Math.hypot(dx, dy) || 1;
    if (L > max) { dx *= max / L; dy *= max / L; }
    el.knob.style.transform = "translate(" + dx + "px," + dy + "px)";
    stickX = dx / max;
    stickY = -dy / max; // up = forward
    stickHeld = true;
  }
  function bindStick() {
    const z = el.stick;
    z.addEventListener("pointerdown", function (e) { e.preventDefault(); z.setPointerCapture(e.pointerId); setStickFromEvent(e); unlockAudio(); });
    z.addEventListener("pointermove", function (e) { if (stickHeld) setStickFromEvent(e); });
    z.addEventListener("pointerup", function () { resetStick(); });
    z.addEventListener("pointercancel", function () { resetStick(); });
  }
  bindStick();
  window.addEventListener("keydown", function (e) {
    unlockAudio();
    if (e.code === "ArrowLeft" || e.code === "KeyA") stickX = -1;
    if (e.code === "ArrowRight" || e.code === "KeyD") stickX = 1;
    if (e.code === "ArrowUp" || e.code === "KeyW") stickY = 1;
    if (e.code === "ArrowDown" || e.code === "KeyS") stickY = -1;
  });
  window.addEventListener("keyup", function (e) {
    if (e.code === "ArrowLeft" || e.code === "KeyA" || e.code === "ArrowRight" || e.code === "KeyD") stickX = 0;
    if (e.code === "ArrowUp" || e.code === "KeyW" || e.code === "ArrowDown" || e.code === "KeyS") stickY = 0;
  });

  el.btnView.onclick = function () { cycleView(); el.btnView.blur(); };
  function toggleLook() { if (!view) return; lookBack = !lookBack; syncLook(); }
  el.btnLook.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
  el.btnLook.addEventListener("click", function (e) { e.stopPropagation(); unlockAudio(); toggleLook(); el.btnLook.blur(); });
  window.addEventListener("keydown", function (e) {
    if (e.repeat || st === "menu" || el.hud.hidden) return;
    if (e.code === "KeyC") cycleView();
    if (e.code === "KeyR") toggleLook();
  });
  el.btnMute.onclick = function () {
    store.muted = !store.muted; audio.muted = store.muted; saveStore();
    el.btnMute.textContent = store.muted ? "聲音 關" : "聲音 開";
    el.btnMute.setAttribute("aria-pressed", store.muted ? "false" : "true");
    unlockAudio();
  };
  el.btnMute.textContent = store.muted ? "聲音 關" : "聲音 開";
  el.btnMute.setAttribute("aria-pressed", store.muted ? "false" : "true");
  el.btnRetry.onclick = function () { sfx("click"); if (actRetry) actRetry(); else startLevel(level.id); };
  el.btnNext.onclick = function () { sfx("click"); if (actNext) actNext(); else if (level.id < LEVELS.length) startLevel(level.id + 1); };
  el.btnMenu.onclick = function () { sfx("click"); st = "menu"; el.sheet.classList.remove("on"); el.hud.hidden = true; el.btnView.hidden = true; el.btnLook.hidden = true; el.btnPause.hidden = true; el.menu.hidden = false; renderMenu(); };
  el.btnPause.onclick = function () {
    if (st === "play") { st = "pause"; el.btnPause.textContent = "繼續"; }
    else if (st === "pause") { st = "play"; el.btnPause.textContent = "暫停"; lastTs = 0; }
  };

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000; lastTs = ts;
    if (dt > 0.05) dt = 0.05;
    acc += dt;
    while (acc >= CFG.TICK) { stepSim(CFG.TICK); acc -= CFG.TICK; }
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  renderMenu();
  window.addEventListener("pointerdown", unlockAudio, { once: true });

  // ---- 無限／每日機器人：一直停到失敗或停滿 cap 格 ----
  function beatRun(kind, opts) {
    opts = opts || {};
    startRun(kind, { bot: true, driver: opts.driver || "skilled", date: opts.date, seed: opts.seed });
    beginPlay();
    const cap = opts.cap || 20;
    const driver = opts.driver || "skilled";
    let guard = 0;
    while (stageScore < cap && guard++ < 400) {
      if (st === "countdown") beginPlay();
      const max = Math.ceil((level.time + 5) / CFG.TICK);
      for (let i = 0; i < max && st !== "result" && st !== "stageclear"; i++) stepSim(CFG.TICK);
      if (st === "stageclear") { nextStage(); continue; }
      if (st !== "result") finishRun(false, "逾時");
      break;
    }
    const out = { driver: driver, score: stageScore, ended: st === "result", reason: result && result.reason, lastStage: stageIdx };
    botMode = false; st = "menu";
    el.sheet.classList.remove("on"); el.hud.hidden = true; el.btnView.hidden = true; el.btnLook.hidden = true; el.btnPause.hidden = true; el.menu.hidden = false; el.stick.classList.remove("on");
    renderMenu();
    return out;
  }
  function dailyHash(date, n) {
    const seed = hashStr("daoche-daily-" + date), a = [];
    for (let i = 0; i < (n || 12); i++) { const L = genStage(seed, i); a.push([L.type, L.stall, L.start, L.parked, L.walls, L.time]); }
    return { hash: hashStr(JSON.stringify(a)) };
  }

  // ---- bots ----
  function beatLevel(id, opts) {
    opts = opts || {};
    const saved = { st: st, botMode: botMode, botStyle: botStyle };
    startLevel(id, { bot: true, driver: opts.driver || "skilled" });
    beginPlay();
    const limit = opts.limit || 90;
    const max = Math.ceil(limit / CFG.TICK);
    for (let i = 0; i < max; i++) {
      stepSim(CFG.TICK);
      if (st === "result") break;
    }
    if (st !== "result") finishRun(false, "逾時");
    const out = Object.assign({ driver: botStyle }, result);
    botMode = saved.botMode; botStyle = saved.botStyle; st = "menu";
    el.sheet.classList.remove("on"); el.hud.hidden = true; el.btnView.hidden = true; el.btnLook.hidden = true; el.btnPause.hidden = true; el.menu.hidden = false;
    return out;
  }
  function beatAll(opts) {
    opts = opts || {};
    const rows = [];
    for (let i = 0; i < LEVELS.length; i++) rows.push(beatLevel(LEVELS[i].id, opts));
    const ok = rows.every(function (r) { return r.ok && (opts.driver && opts.driver !== "skilled" ? true : r.stars === 3); });
    // For skilled we want 3 stars; for challenge drivers, "ok" means they passed, which they shouldn't.
    const pass = opts.driver && opts.driver !== "skilled"
      ? rows.every(function (r) { return !r.ok; })
      : rows.every(function (r) { return r.ok && r.stars === 3; });
    return { ok: pass, rows: rows };
  }
  window.__DAOCHE__ = {
    CFG: CFG, LEVELS: LEVELS.map(function (L) { return { id: L.id, name: L.name, hint: L.hint, par3: L.par3, par2: L.par2, time: L.time }; }),
    setView: function (v) { view = v; lookBack = false; el.btnView.textContent = "視角：" + VIEW_NAMES[view]; syncLook(); }, setLookBack: function (b) { lookBack = !!b; syncLook(); }, startLevel: startLevel, beginPlay: beginPlay, beatLevel: beatLevel, beatAll: beatAll,
    startEndless: function (o) { startRun("endless", o); }, startDaily: function (o) { startRun("daily", o); },
    nextStage: function () { nextStage(); },
    beatRun: beatRun, genStage: genStage, setToday: function (x) { todayOverride = x || null; renderModes(); }, today: todayStr,
    dailyHash: dailyHash, streakAfterPlay: streakAfterPlay, streakShown: streakShown, dayShift: dayShift,
    campaignDone: campaignDone, store: function () { return JSON.parse(JSON.stringify(store)); },
    stageInfo: function () { return { mode: mode, stageIdx: stageIdx, score: stageScore, st: st, d: level && level.d, stallW: level && level.stall.w, time: level && level.time, type: level && level.type }; },
    traceLevel: function (id, seconds) {
      startLevel(id, { bot: true, driver: "skilled" });
      beginPlay();
      const samples = [];
      const max = Math.ceil((seconds || 12) / CFG.TICK);
      for (let i = 0; i < max; i++) {
        stepSim(CFG.TICK);
        if (i % 20 === 0 || st === "result") {
          samples.push({ t: tRun, x: car.x, y: car.y, ang: car.ang, v: car.v, sx: stickX, sy: stickY, wp: car.wp, st: st });
        }
        if (st === "result") break;
      }
      return { samples: samples, result: result };
    },
    get: function () { return { st: st, tRun: tRun, x: car && car.x, y: car && car.y, ang: car && car.ang, v: car && car.v, bumps: bumps, result: result }; }
  };
})();
