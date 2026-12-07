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
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      return {
        stars: s.stars || {},
        bestTime: s.bestTime || {},
        unlocked: s.unlocked || 1,
        muted: !!s.muted
      };
    } catch (e) { return { stars: {}, bestTime: {}, unlocked: 1, muted: false }; }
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
    hint: document.getElementById("hint"),
    hintBar: document.getElementById("hintBar"),
    stick: document.getElementById("stickZone"),
    knob: document.getElementById("stickKnob"),
    count: document.getElementById("count"),
    sheet: document.getElementById("sheet"),
    menu: document.getElementById("menu"),
    levels: document.getElementById("levels"),
    resTitle: document.getElementById("resTitle"),
    resStars: document.getElementById("resStars"),
    resBody: document.getElementById("resBody"),
    btnNext: document.getElementById("btnNext"),
    btnRetry: document.getElementById("btnRetry"),
    btnMenu: document.getElementById("btnMenu"),
    btnMute: document.getElementById("btnMute"),
    btnPause: document.getElementById("btnPause")
  };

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

  function renderMenu() {
    el.levels.innerHTML = "";
    LEVELS.forEach(function (L) {
      const b = document.createElement("button");
      const locked = L.id > store.unlocked;
      b.disabled = locked;
      const stars = store.stars[L.id] || 0;
      const best = store.bestTime[L.id];
      b.innerHTML = '<span class="n">' + L.id + "　" + L.name + "</span>" +
        '<span class="s">' + (locked ? "未解鎖" : ("★".repeat(stars) + "☆".repeat(3 - stars) + (best != null ? ("  " + best.toFixed(1) + " 秒") : ""))) + "</span>";
      b.onclick = function () { if (!locked) startLevel(L.id); };
      el.levels.appendChild(b);
    });
  }

  function startLevel(id, opts) {
    opts = opts || {};
    level = LEVELS.find(function (L) { return L.id === id; }) || LEVELS[0];
    car = makeCar(level.start);
    tRun = 0; tHold = 0; bumps = 0; bumpCool = 0; result = null; stickX = 0; stickY = 0;
    botMode = !!opts.bot;
    botStyle = opts.driver || "skilled";
    st = "countdown";
    countN = CFG.COUNTDOWN_S;
    tCount = 0;
    el.menu.hidden = true;
    el.sheet.classList.remove("on");
    el.hud.hidden = false;
    el.hudTitle.textContent = level.id + "　" + level.name;
    el.hudSub.textContent = "準備";
    el.hint.textContent = level.hint;
    el.hintBar.classList.add("on");
    el.stick.classList.add("on");
    el.count.classList.add("on");
    el.count.textContent = String(countN);
    el.btnPause.hidden = false;
    resetStick();
  }
  function beginPlay() {
    st = "play";
    el.count.classList.remove("on");
    el.hudSub.textContent = level.time.toFixed(0) + " 秒";
  }
  function finishRun(ok, reason) {
    if (st === "result") return;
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
    el.btnNext.style.display = (ok && level.id < LEVELS.length) ? "" : "none";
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
    el.hudSub.textContent = remain.toFixed(1) + " 秒" + (bumps ? (" · 擦撞 " + bumps) : "");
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
  function draw() {
    ctx.fillStyle = "#16322e";
    ctx.fillRect(0, 0, viewW, viewH);
    if (st === "menu" || !level) return;
    const cam = worldToScreen();
    // asphalt
    ctx.fillStyle = "#2a3f3c";
    ctx.fillRect(sx(0, cam), sy(level.world.h, cam), level.world.w * cam.ppm, level.world.h * cam.ppm);
    // stall
    const stall = level.stall;
    drawPoly(cam, obbCorners({ x: stall.x, y: stall.y, w: stall.w, l: stall.h, ang: stall.ang }), "rgba(47,180,140,0.28)", "rgba(180,255,210,0.85)", 3);
    // walls
    ctx.fillStyle = "#d9d0c3";
    level.walls.forEach(function (w) {
      ctx.fillRect(sx(w.x, cam), sy(w.y + w.h, cam), w.w * cam.ppm, w.h * cam.ppm);
    });
    // parked
    (level.parked || []).forEach(function (p) {
      drawPoly(cam, obbCorners(p), p.color || "#3d5a6a", "rgba(20,20,20,0.4)", 2);
    });
    // player car
    if (car) {
      const cols = carCorners(car);
      drawPoly(cam, cols, "#e8c14a", "#2b241c", 2);
      // windshield
      const hx = car.l * 0.18, hy = car.w * 0.28, ca = Math.cos(car.ang), sa = Math.sin(car.ang);
      const fx = car.x + ca * (car.l * 0.22), fy = car.y + sa * (car.l * 0.22);
      drawPoly(cam, [
        { x: fx - sa * hy, y: fy + ca * hy },
        { x: fx + ca * hx - sa * hy, y: fy + sa * hx + ca * hy },
        { x: fx + ca * hx + sa * hy, y: fy + sa * hx - ca * hy },
        { x: fx + sa * hy, y: fy - ca * hy }
      ], "#eef6f4", null, 0);
    }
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

  el.btnMute.onclick = function () {
    store.muted = !store.muted; audio.muted = store.muted; saveStore();
    el.btnMute.textContent = store.muted ? "聲音 關" : "聲音 開";
    el.btnMute.setAttribute("aria-pressed", store.muted ? "false" : "true");
    unlockAudio();
  };
  el.btnMute.textContent = store.muted ? "聲音 關" : "聲音 開";
  el.btnMute.setAttribute("aria-pressed", store.muted ? "false" : "true");
  el.btnRetry.onclick = function () { sfx("click"); startLevel(level.id); };
  el.btnNext.onclick = function () { sfx("click"); if (level.id < LEVELS.length) startLevel(level.id + 1); };
  el.btnMenu.onclick = function () { sfx("click"); st = "menu"; el.sheet.classList.remove("on"); el.hud.hidden = true; el.btnPause.hidden = true; el.menu.hidden = false; renderMenu(); };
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
    el.sheet.classList.remove("on"); el.hud.hidden = true; el.btnPause.hidden = true; el.menu.hidden = false;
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
    startLevel: startLevel, beginPlay: beginPlay, beatLevel: beatLevel, beatAll: beatAll,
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
