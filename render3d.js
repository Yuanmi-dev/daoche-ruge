// 倒車入格 — Sculta 建模＋動物森友會風格 3D 渲染層（Three.js）
// 只負責畫面：讀取 game.js 透過 window.__DAOCHE__.renderState() 提供的狀態，不改物理、判定與存檔。
// 座標對應：世界 (x, y) → Three.js (x, 0, -y)；車頭角 ang → rotation.y = ang。
import * as THREE from "three";
import { GLTFLoader } from "./vendor/GLTFLoader.js";

const canvas = document.getElementById("c");
const loading = document.getElementById("loading");

const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#bfe3f2");
scene.fog = new THREE.Fog("#c9e7f3", 150, 290);

scene.add(new THREE.HemisphereLight("#fff6e0", "#9ccf7a", 1.25));
const sun = new THREE.DirectionalLight("#fff0cf", 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -17; sun.shadow.camera.right = 17;
sun.shadow.camera.top = 17; sun.shadow.camera.bottom = -17;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 70;
sun.shadow.radius = 4;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);
const fill = new THREE.DirectionalLight("#d8ecff", 0.35);
fill.position.set(-6, 5, 8);
scene.add(fill);

const SUN_OFF = new THREE.Vector3(-9, 20, 9);

const mat = (c, r = 0.9, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: 0 }, extra || {}));
const M = {
  grass: mat("#9fd36b", 0.92),
  grassPatch: mat("#aada76", 0.92),
  path: mat("#efdcb0", 0.95),
  curb: mat("#f3e6c8", 0.9),
  curbSide: mat("#dcc9a4", 0.92),
  pave: mat("#cfc6b6", 0.95),
  paveWarm: mat("#d6cdbc", 0.95),
  stallFill: mat("#f7dc8e", 0.9),
  stallFillOk: mat("#a9e08a", 0.9),
  line: mat("#fff3cf", 0.8),
  lineBay: mat("#fbf6e8", 0.85),
  shadow: new THREE.MeshBasicMaterial({ color: "#4a3a2a", transparent: true, opacity: 0.2, depthWrite: false }),
  tuft: mat("#7cc157", 0.9),
  pebble: mat("#d9d0bf", 0.9),
  stem: mat("#5fae4c", 0.85),
  hedge: mat("#7fbf5a", 0.88),
  hedge2: mat("#8fca66", 0.88),
  fence: mat("#fbf3df", 0.85),
  fencePost: mat("#c79a6a", 0.85),
};

// ---------- helpers ----------
const loader = new GLTFLoader();
const load = (url) => new Promise((res, rej) => loader.load(url, (g) => res(g.scene), undefined, rej));
function prep(o) {
  o.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  return o;
}
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// 平放在地面上的圓角矩形（xz 平面），中心在原點
function flatRounded(w, h, r, material, y) {
  const g = new THREE.ShapeGeometry(roundedRectShape(w, h, r), 10);
  const m = new THREE.Mesh(g, material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}
function roundedBox(w, h, d, r, material) {
  const shape = roundedRectShape(w, d, r);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, r, 0);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const W2 = (x, y) => new THREE.Vector3(x, 0, -y);

// ---------- 固定場景：草地、步道、樹籬、裝飾 ----------
const deco = new THREE.Group();
scene.add(deco);

const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), M.grass);
grass.rotation.x = -Math.PI / 2;
grass.position.set(8, -0.03, -11);
grass.receiveShadow = true;
deco.add(grass);
for (const [x, z, r] of [[-6, -2, 3.2], [22, -20, 3.6], [-7, -22, 2.8], [21, 1, 2.6], [3, 6, 3.0], [14, -28, 3.4], [-12, -12, 3]]) {
  const p = new THREE.Mesh(new THREE.CircleGeometry(r, 36), M.grassPatch);
  p.rotation.x = -Math.PI / 2; p.scale.y = 0.75;
  p.position.set(x, -0.022, z);
  p.receiveShadow = true;
  deco.add(p);
}

// ---------- 停車場地面（Three.js 幾何） ----------
const LOT = { w: 16, h: 22 };
const lot = new THREE.Group();
scene.add(lot);
{
  // 路緣：圓角厚板
  const curb = roundedBox(LOT.w + 1.3, 0.2, LOT.h + 1.3, 0.06, M.curb);
  curb.position.set(LOT.w / 2, -0.02, -LOT.h / 2);
  lot.add(curb);
  const pave = flatRounded(LOT.w - 0.1, LOT.h - 0.1, 0.25, M.pave, 0.185);
  pave.position.x = LOT.w / 2; pave.position.z = -LOT.h / 2;
  lot.add(pave);
}

// ---------- 載入模型 ----------
const urls = {
  car: "./assets/models/ac-car.glb",
  house: "./assets/models/ac-house.glb",
  tree: "./assets/models/ac-tree.glb",
  props: "./assets/models/ac-props.glb",
  pillar: "./assets/models/ac-pillar.glb",
  cone: "./assets/models/ac-cone.glb",
  flower: "./assets/models/ac-flower.glb",
};
const loaded = {};
await Promise.all(Object.keys(urls).map((k) => load(urls[k]).then((s) => { loaded[k] = prep(s); })));

// 主角車：模型長約 2.47、寬約 1.61（含輪），放大到接近碰撞盒 3.5 × 1.7
const CAR_SX = 1.40, CAR_SZ = 1.05, CAR_SY = 1.22;

function makeCar(tint) {
  const c = loaded.car.clone(true);
  if (tint) {
    c.traverse((n) => {
      if (!n.isMesh) return;
      const name = n.material && n.material.name;
      if (name === "car_yellow" || name === "car_cabin") {
        n.material = n.material.clone();
        n.material.color.set(tint);
        if (name === "car_cabin") n.material.color.offsetHSL(0, 0, 0.03);
      }
    });
  }
  c.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  c.scale.set(CAR_SX, CAR_SY, CAR_SZ);
  const g = new THREE.Group();
  g.add(c);
  return g;
}

const PASTELS = ["#f4a6b8", "#9fd3ea", "#b9d98a", "#c9b3e6", "#f6b98a", "#8fd3c4", "#f2cf6b", "#e7a0c8", "#a8c4ee"];
function pastelFor(hex, i) {
  // 依原本顏色挑粉彩色（只影響外觀）
  let h = 0; const s = String(hex || i);
  for (let k = 0; k < s.length; k++) h = (h * 31 + s.charCodeAt(k)) >>> 0;
  return PASTELS[h % PASTELS.length];
}

// 拆 props：路燈、長椅、信箱
function pickParts(root, test, offsetX) {
  const g = new THREE.Group();
  for (const c of [...root.children]) if (test(c.name)) { const cc = c.clone(); cc.position.x -= offsetX || 0; g.add(cc); }
  return prep(g);
}
const lampProto = pickParts(loaded.props, (n) => n.startsWith("lamp_"), 0);
const benchProto = pickParts(loaded.props, (n) => /^(seat|back|back_posts|arms|arm_posts|bench_legs)$/.test(n), 1.9);
const mailboxProto = pickParts(loaded.props, (n) => n.startsWith("mb_"), 3.4);

function place(proto, x, y, rotY, s) {
  const o = proto.clone(true);
  o.position.set(x, 0, -y);
  o.rotation.y = rotY || 0;
  if (s) o.scale.setScalar(s);
  deco.add(o);
  return o;
}

  // 三角錐：停車場四角外側的裝飾（不參與碰撞）
  for (const [x, y, r] of [[-1.1, 23.1, 0.3], [17.1, 23.1, 1.1], [-1.1, -1.1, 2.0], [17.1, -1.1, 0.7]]) place(loaded.cone, x, y, r, 1.25);

// 周圍佈景：樹、小屋、路燈、長椅、信箱、花
{
  const tree = loaded.tree, house = loaded.house;
  // 北側（世界 y 大，畫面上方）
  place(house, 3.2, 27.2, 0, 1.35);
  place(house, 12.8, 27.6, 0, 1.25).rotation.y = -0.05;
  place(tree, -2.6, 26.0, 0.4, 1.45);
  place(tree, 8.0, 29.0, 1.3, 1.3);
  place(tree, 18.6, 26.2, 2.2, 1.5);
  place(mailboxProto, 6.4, 25.0, Math.PI, 1.2);
  // 左右兩側
  place(tree, -3.4, 19.5, 0.8, 1.35);
  place(tree, -3.8, 11.0, 2.0, 1.5);
  place(tree, -3.2, 2.5, 1.1, 1.3);
  place(tree, 19.4, 18.5, 1.7, 1.45);
  place(tree, 19.8, 9.5, 0.3, 1.3);
  place(tree, 19.2, 1.0, 2.6, 1.5);
  place(house, -6.6, 15.5, 0, 1.2).rotation.y = Math.PI / 2;
  place(house, 22.8, 14.0, 0, 1.2).rotation.y = -Math.PI / 2;
  // 南側（畫面下方）
  place(tree, -2.4, -3.6, 0.2, 1.4);
  place(tree, 18.4, -3.8, 1.9, 1.35);
  place(house, 8.0, -6.8, Math.PI, 1.25);
  // 路燈、長椅
  place(lampProto, -1.35, 22.9, 0, 1.0);
  place(lampProto, 17.35, 22.9, 0, 1.0);
  place(lampProto, -1.35, -0.9, 0, 1.0);
  place(lampProto, 17.35, -0.9, 0, 1.0);
  place(benchProto, -1.9, 6.5, 0, 1.1).rotation.y = Math.PI / 2;
  place(benchProto, 17.9, 5.0, 0, 1.1).rotation.y = -Math.PI / 2;
  // 花
  const fl = loaded.flower;
  [[-2.0, 16.0, 0.3], [-2.2, 14.6, 1.2], [-1.9, 8.5, 2.1], [18.0, 15.5, 0.7], [18.2, 13.8, 2.4], [18.1, 20.6, 1.0],
   [-2.0, 21.0, 0.5], [2.0, 23.6, 1.6], [13.5, 23.7, 0.2], [5.0, 23.5, 2.8], [10.8, 23.6, 1.4],
   [3.0, -1.8, 0.9], [12.5, -1.9, 2.0], [-1.8, 4.0, 1.8], [18.0, 8.0, 0.4], [18.2, -1.6, 2.2], [-2.0, -1.5, 1.1]]
    .forEach(([x, y, r]) => place(fl, x, y, r, 1.7));
  // 步道：南北兩側的圓角步道
  const p1 = flatRounded(26, 1.8, 0.9, M.path, -0.012); p1.position.set(8, -0.012, -24.4); deco.add(p1);
  const p2 = flatRounded(26, 1.6, 0.8, M.path, -0.012); p2.position.set(8, -0.012, 2.6); deco.add(p2);
  // 草叢與小石頭
  const tuftGeo = new THREE.ConeGeometry(0.07, 0.42, 6);
  [[-2.6, 17.8], [-2.4, 6.0], [18.6, 17.0], [18.5, 3.0], [0.5, 23.4], [15.8, 23.5], [6.0, -2.2], [16.0, -2.4], [-4.8, 8.0], [21.0, 6.0]]
    .forEach(([x, y]) => {
      for (let i = -1; i <= 1; i++) {
        const b = new THREE.Mesh(tuftGeo, M.tuft);
        b.position.set(x + i * 0.1, 0.18, -y);
        b.rotation.z = -i * 0.35;
        b.castShadow = true;
        deco.add(b);
      }
    });
  for (const [x, y, s] of [[-2.6, 12.6, 0.22], [18.7, 11.8, 0.18], [4.2, -2.4, 0.2], [11.0, 23.9, 0.17]]) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(s, 14, 10), M.pebble);
    p.scale.y = 0.6; p.position.set(x, s * 0.3, -y); p.castShadow = true; p.receiveShadow = true;
    deco.add(p);
  }
  // 白色矮柵欄（外側裝飾，不參與碰撞）
  const railGeo = new THREE.BoxGeometry(1, 0.08, 0.06);
  const postGeo = new THREE.BoxGeometry(0.12, 0.8, 0.12);
  function fence(x0, y0, x1, y1) {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.round(len / 1.2);
    const ang = Math.atan2(-(y1 - y0), x1 - x0);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = new THREE.Mesh(postGeo, M.fence);
      p.position.set(x0 + (x1 - x0) * t, 0.4, -(y0 + (y1 - y0) * t));
      p.castShadow = true;
      deco.add(p);
    }
    for (const h of [0.36, 0.64]) {
      const r = new THREE.Mesh(railGeo, M.fence);
      r.scale.x = len; r.position.set((x0 + x1) / 2, h, -(y0 + y1) / 2); r.rotation.y = ang;
      r.castShadow = true;
      deco.add(r);
    }
  }
  fence(-5.4, -4.6, -5.4, 26.5);
  fence(21.4, -4.6, 21.4, 26.5);
}

// ---------- 關卡物件（隨關卡重建） ----------
const levelGroup = new THREE.Group();
scene.add(levelGroup);
let builtLevel = null;
let parkedMeshes = [];
let stallFill = null;
const blobGeo = new THREE.CircleGeometry(1, 28);

function isOuter(w, W) {
  return (w.w >= W.w - 0.01 && w.h <= 0.5) || (w.h >= W.h - 0.01 && w.w <= 0.5);
}

function buildLevel(level) {
  while (levelGroup.children.length) {
    const c = levelGroup.children.pop();
    c.traverse((n) => { if (n.isMesh && n.userData.own) { n.geometry.dispose(); } });
  }
  parkedMeshes = [];
  const W = level.world;

  // 停車格地面標線：沿格子排列方向鋪一排白色停車格線（純裝飾）
  const stall = level.stall;
  const horiz = Math.abs(Math.cos(stall.ang)) > 0.7; // 路邊並排：格子沿 x
  const bayW = horiz ? stall.h : stall.w;
  const lines = new THREE.Group();
  if (!horiz) {
    const y0 = stall.y - stall.h / 2, y1 = stall.y + stall.h / 2;
    for (let x = stall.x - bayW / 2; x > 0.6; x -= bayW) addBayLine(lines, x, y0, x, y1);
    for (let x = stall.x + bayW / 2; x < W.w - 0.6; x += bayW) addBayLine(lines, x, y0, x, y1);
    addBayLine(lines, 0.9, y1, W.w - 0.9, y1);
  } else {
    const x0 = stall.x - stall.h / 2, x1 = stall.x + stall.h / 2;
    for (let y = stall.y - stall.w / 2; y > 0.6; y -= stall.w) addBayLine(lines, x0, y, x1, y);
    for (let y = stall.y + stall.w / 2; y < W.h - 0.6; y += stall.w) addBayLine(lines, x0, y, x1, y);
    addBayLine(lines, x1, 0.9, x1, W.h - 0.9);
  }
  levelGroup.add(lines);

  // 目標格：暖黃底＋白色粗框
  const sg = new THREE.Group();
  sg.position.set(stall.x, 0, -stall.y);
  sg.rotation.y = stall.ang;
  stallFill = flatRounded(stall.h - 0.12, stall.w - 0.12, 0.18, M.stallFill, 0.192);
  sg.add(stallFill);
  const t = 0.13;
  const mk = (len, wid, px, pz, along) => {
    const m = flatRounded(along ? len : wid, along ? wid : len, wid / 2, M.line, 0.199);
    m.position.x = px; m.position.z = pz;
    sg.add(m);
  };
  mk(stall.h, t, 0, -stall.w / 2, true);
  mk(stall.h, t, 0, stall.w / 2, true);
  mk(stall.w, t, -stall.h / 2, 0, false);
  mk(stall.w, t, stall.h / 2, 0, false);
  levelGroup.add(sg);

  // 柱子（內部牆塊）→ Sculta 柱子；旁邊擺三角錐
  level.walls.forEach((w) => {
    if (!w || typeof w.w !== "number" || isOuter(w, W)) return;
    const p = loaded.pillar.clone(true);
    p.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    p.position.set(w.x + w.w / 2, 0.18, -(w.y + w.h / 2));
    p.scale.set(w.w / 0.98, 1.0, w.h / 0.98);
    levelGroup.add(p);
  });

  // 停好的粉彩 NPC 車
  (level.parked || []).forEach((p, i) => {
    const c = makeCar(pastelFor(p.color, i));
    c.position.set(p.x, 0.18, -p.y);
    c.rotation.y = p.ang || 0;
    levelGroup.add(c);
    parkedMeshes.push(c);
  });
  builtLevel = level;
}
function addBayLine(group, xa, ya, xb, yb) {
  const len = Math.hypot(xb - xa, yb - ya);
  const m = flatRounded(len, 0.1, 0.05, M.lineBay, 0.19);
  m.position.set((xa + xb) / 2, 0.19, -(ya + yb) / 2);
  m.rotation.y = Math.atan2(yb - ya, xb - xa);
  group.add(m);
}

// 主角車
const player = makeCar(null);
scene.add(player);
player.position.y = 0.18;

// ---------- 相機 ----------
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
const rearCam = new THREE.PerspectiveCamera(62, 1.5, 0.1, 200);
let vw = window.innerWidth, vh = window.innerHeight;
function resize() {
  vw = window.innerWidth; vh = window.innerHeight;
  renderer.setSize(vw, vh, false);
  camera.aspect = vw / vh;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// 把世界點投影到 NDC（用指定相機）
const _v = new THREE.Vector3();
function ndcOf(cam, x, y, z) {
  _v.set(x, z || 0, -y).project(cam);
  return _v;
}

// 俯視：接近正上方、稍微從南邊往北看，帶一點立體感；自動調整距離讓整個停車場落在 HUD 與撥桿之間
const topTarget = new THREE.Vector3();
function placeTop(level, car, cx, cy) {
  const W = level.world;
  const portrait = vh >= vw;
  const topPad = 104, botPad = portrait ? 268 : 185;
  const ndcTop = 1 - (2 * topPad) / vh;
  const ndcBot = 1 - (2 * (vh - botPad)) / vh;
  const ndcMidY = (ndcTop + ndcBot) * 0.5;
  const ndcSide = 1 - (2 * 14) / vw;
  const tx = cx != null ? cx : W.w / 2;
  let ty = cy != null ? cy : W.h / 2;
  const tilt = 0.20;
  let dist = 24;
  const corners = [];
  for (const [x, y] of [[-0.25, -0.25], [W.w + 0.25, -0.25], [-0.25, W.h + 0.25], [W.w + 0.25, W.h + 0.25]]) corners.push([x, y, 0.2]);
  for (const w of level.walls) if (!isOuter(w, W)) corners.push([w.x + w.w / 2, w.y + w.h / 2, 2.6]);
  camera.fov = 34;
  camera.aspect = vw / vh;
  for (let it = 0; it < 44; it++) {
    camera.position.set(tx, dist * Math.cos(tilt), -ty + dist * Math.sin(tilt));
    camera.up.set(0, 0, -1);
    camera.lookAt(tx, 0, -ty);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    let minY = 9, maxY = -9, minX = 9, maxX = -9;
    for (const [x, y, z] of corners) {
      const p = ndcOf(camera, x, y, z);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    }
    const curMidY = (minY + maxY) * 0.5;
    if (Math.abs(curMidY - ndcMidY) > 0.015) {
      ty += (curMidY - ndcMidY) * dist * 0.22;
    }
    if (maxY > ndcTop || minY < ndcBot || maxX > ndcSide || minX < -ndcSide) { dist *= 1.04; }
    else if (it < 42 && maxY < ndcTop - 0.025 && minY > ndcBot + 0.025 && maxX < ndcSide - 0.025) { dist *= 0.972; }
    else if (Math.abs(curMidY - ndcMidY) <= 0.02) break;
  }
  camera.updateMatrixWorld(true);
}

const smooth = { x: null, y: null, ang: 0 };
function lerpAng(a, b, k) {
  let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

function placeFollow(level, car, cockpit, dt) {
  // 平滑跟隨
  if (smooth.x == null) { smooth.x = car.x; smooth.y = car.y; smooth.ang = car.ang; }
  const k = Math.min(1, dt * 8);
  smooth.x += (car.x - smooth.x) * k; smooth.y += (car.y - smooth.y) * k;
  smooth.ang = lerpAng(smooth.ang, car.ang, Math.min(1, dt * 6));
  const a = smooth.ang, fx = Math.cos(a), fy = Math.sin(a);
  camera.up.set(0, 1, 0);
  camera.aspect = vw / vh;
  if (!cockpit) {
    const back = 8.2, hgt = 4.6;
    camera.fov = vw < vh ? 52 : 42;
    camera.position.set(smooth.x - fx * back, hgt, -(smooth.y - fy * back));
    camera.lookAt(smooth.x + fx * 5.5, 0.4, -(smooth.y + fy * 5.5));
  } else {
    camera.fov = vw < vh ? 64 : 52;
    camera.position.set(smooth.x + fx * 0.1, 1.95, -(smooth.y + fy * 0.1));
    camera.lookAt(smooth.x + fx * 8, 0.9, -(smooth.y + fy * 8));
  }
  camera.updateProjectionMatrix();
}

// 看後方：小型後視窗（角落），主畫面維持原本視角，不會蓋住車格
function placeRearCam(car, aspect) {
  const a = car.ang, fx = Math.cos(a), fy = Math.sin(a);
  rearCam.aspect = aspect;
  rearCam.fov = 58;
  // 從車頂後上方往車尾方向看
  rearCam.position.set(car.x - fx * 0.3, 3.1, -(car.y - fy * 0.3));
  rearCam.up.set(0, 1, 0);
  rearCam.lookAt(car.x - fx * 6.5, 0.0, -(car.y - fy * 6.5));
  rearCam.updateProjectionMatrix();
}

// ---------- 主迴圈 ----------
let lastT = performance.now();
let frames = 0;
const rearBox = document.getElementById("rearBox");

function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  const api = window.__DAOCHE__;
  const s = api && api.renderState ? api.renderState() : null;
  resize_if_needed();
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, vw, vh);

  if (!s || !s.level) { requestAnimationFrame(frame); return; }
  const level = s.level;
  if (level !== builtLevel) { buildLevel(level); smooth.x = null; }
  const car = s.car;
  if (car) {
    player.position.set(car.x, 0.18, -car.y);
    player.rotation.y = car.ang;
  }
  const inGame = s.st !== "menu";
  const view = inGame ? s.view : 0;
  player.visible = !(view === 2);
  if (stallFill) stallFill.material = s.holding ? M.stallFillOk : M.stallFill;

  // 陰影跟著主角車
  const fx0 = car ? car.x : 8, fy0 = car ? car.y : 11;
  sun.position.set(fx0 + SUN_OFF.x, SUN_OFF.y, -fy0 + SUN_OFF.z);
  sun.target.position.set(fx0, 0, -fy0);

  if (view === 0) {
    if (!inGame) placeTop(level, car, 8, 11);
    else placeTop(level, car);
  } else if (car) {
    placeFollow(level, car, view === 2, dt);
  }
  renderer.render(scene, camera);

  // 後視小窗
  const showRear = inGame && view !== 0 && s.lookBack && car && s.st !== "result";
  if (rearBox) rearBox.classList.toggle("on", !!showRear);
  if (showRear) {
    const bw = Math.round(Math.min(vw * 0.56, 230)), bh = Math.round(bw * 0.62);
    const bx = 12, by = 164; // 左上角，HUD 下方
    rearBox.style.left = bx + "px";
    rearBox.style.top = by + "px";
    rearBox.style.width = bw + "px";
    rearBox.style.height = bh + "px";
    placeRearCam(car, bw / bh);
    const wasVisible = player.visible;
    player.visible = false;
    renderer.setScissorTest(true);
    renderer.setViewport(bx, vh - by - bh, bw, bh);
    renderer.setScissor(bx, vh - by - bh, bw, bh);
    renderer.render(scene, rearCam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, vw, vh);
    player.visible = wasVisible;
  }

  frames++;
  if (frames === 2) {
    window.__ready = true;
    if (loading) loading.classList.add("done");
  }
  requestAnimationFrame(frame);
}
let lastW = 0, lastH = 0;
function resize_if_needed() {
  if (window.innerWidth !== lastW || window.innerHeight !== lastH) { lastW = window.innerWidth; lastH = window.innerHeight; resize(); }
}
requestAnimationFrame(frame);

window.__AC3D = { scene: scene, camera: camera, renderer: renderer };
