// Kostky – Desítka (10 000) ve 3D. Hraje se na jednom zařízení, 2–6 hráčů.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as CANNON from "cannon-es";

const $ = (s) => document.querySelector(s);
const TRAY = { w: 12, d: 8 };           // vnitřní rozměr stolu (x, z)
const N = 6;

// ---------------------------------------------------------------- scéna
const canvas = $("#scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0b0c);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

const key = new THREE.DirectionalLight(0xfff2e8, 2.4);
key.position.set(-4, 14, 6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
key.shadow.bias = -0.0005;
scene.add(key);
const fill = new THREE.PointLight(0xf472b6, 30, 30, 2);
fill.position.set(7, 5, -6);
scene.add(fill);
scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x101014, 0.4));

// stůl: plsť s jemnou vinětou a dřevěný okraj
{
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(256, 256, 40, 256, 256, 360);
  gr.addColorStop(0, "#1b4a3d"); gr.addColorStop(1, "#0d2721");
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 14; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(TRAY.w, TRAY.d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  felt.rotation.x = -Math.PI / 2; felt.receiveShadow = true; scene.add(felt);
  const wood = new THREE.MeshStandardMaterial({ color: 0x2b1d15, roughness: 0.55, metalness: 0.05 });
  const t = 0.5, h = 0.9;
  for (const [w, d, x, z] of [[TRAY.w + 2 * t, t, 0, -(TRAY.d + t) / 2], [TRAY.w + 2 * t, t, 0, (TRAY.d + t) / 2], [t, TRAY.d, -(TRAY.w + t) / 2, 0], [t, TRAY.d, (TRAY.w + t) / 2, 0]]) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), wood);
    m.position.set(x, h / 2 - 0.05, z); m.castShadow = m.receiveShadow = true; scene.add(m);
  }
  // odkládací lišta za stolem
  const shelf = new THREE.Mesh(new RoundedBoxGeometry(TRAY.w, 0.3, 1.5, 3, 0.1), new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 }));
  shelf.position.set(0, -0.1, -TRAY.d / 2 - 1.55); shelf.receiveShadow = true; scene.add(shelf);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.3; floor.receiveShadow = true; scene.add(floor);
}

// ---------------------------------------------------------------- fyzika
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -42, 0), allowSleep: true });
world.broadphase = new CANNON.SAPBroadphase(world);
world.solver.iterations = 25;                       // pevnější kontakty, kostka se do stěny „nezaboří“
world.defaultContactMaterial.contactEquationStiffness = 1e8;
world.defaultContactMaterial.contactEquationRelaxation = 3;
const matFloor = new CANNON.Material(), matDie = new CANNON.Material(), matWall = new CANNON.Material();
const cm = (a, b, friction, restitution) => world.addContactMaterial(new CANNON.ContactMaterial(a, b, { friction, restitution, contactEquationStiffness: 1e8, contactEquationRelaxation: 3 }));
cm(matFloor, matDie, 0.35, 0.3);
cm(matWall, matDie, 0.1, 0.5);
cm(matDie, matDie, 0.2, 0.35);
{
  const ground = new CANNON.Body({ mass: 0, material: matFloor, shape: new CANNON.Plane() });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(ground);
  // Stěny jsou ve fyzice silné (T) a vnitřní plochou lícují s dřevěným okrajem.
  // Tenká stěna se při rychlém hodu dala „protunelovat“.
  const H = 14, T = 6, hw = TRAY.w / 2, hd = TRAY.d / 2;
  for (const [hx, hz, x, z] of [
    [hw + T, T / 2, 0, -(hd + T / 2)], [hw + T, T / 2, 0, hd + T / 2],
    [T / 2, hd + T, -(hw + T / 2), 0], [T / 2, hd + T, hw + T / 2, 0],
  ]) {
    const b = new CANNON.Body({ mass: 0, material: matWall, shape: new CANNON.Box(new CANNON.Vec3(hx, H / 2, hz)) });
    b.position.set(x, H / 2, z); world.addBody(b);
  }
  // neviditelný strop: kostka nemůže přeletět přes okraj ven
  const lid = new CANNON.Body({ mass: 0, material: matWall, shape: new CANNON.Box(new CANNON.Vec3(hw + T, T / 2, hd + T)) });
  lid.position.set(0, 4.2 + T / 2, 0); world.addBody(lid);
}

// ---------------------------------------------------------------- kostky
// pořadí materiálů krychle: +x, -x, +y, -y, +z, -z  → hodnoty (protilehlé dávají 7)
const FACE_VAL = [1, 6, 2, 5, 3, 4];
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
const PIPS = { 1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]], 4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]], 5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]], 6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]] };
const faceTex = {};
for (let v = 1; v <= 6; v++) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(128, 110, 20, 128, 128, 190); gr.addColorStop(0, "#fbfbf9"); gr.addColorStop(1, "#e2e0da");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  for (const [x, y] of PIPS[v]) {
    const r = v === 1 ? 30 : 21;
    g.fillStyle = v === 1 ? "#d61f69" : "#18181b";
    g.beginPath(); g.arc(x * 256, y * 256, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 3; g.beginPath(); g.arc(x * 256, y * 256 + 1, r, 0.2, Math.PI - 0.2); g.stroke();
  }
  faceTex[v] = new THREE.CanvasTexture(c); faceTex[v].colorSpace = THREE.SRGBColorSpace; faceTex[v].anisotropy = 4;
}
const dieGeo = new RoundedBoxGeometry(1, 1, 1, 5, 0.13);
const dice = [];
for (let i = 0; i < N; i++) {
  const mats = FACE_VAL.map((v) => new THREE.MeshStandardMaterial({ map: faceTex[v], roughness: 0.32, metalness: 0, emissive: 0xf472b6, emissiveIntensity: 0 }));
  const mesh = new THREE.Mesh(dieGeo, mats);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.i = i;
  scene.add(mesh);
  const body = new CANNON.Body({ mass: 1, material: matDie, shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)), linearDamping: 0.08, angularDamping: 0.12, sleepSpeedLimit: 0.12, sleepTimeLimit: 0.25 });
  dice.push({ mesh, body, mats, kept: false, value: 0, sel: false, inWorld: false, anim: null });
}
function addBody(d) { if (!d.inWorld) { world.addBody(d.body); d.inWorld = true; } }
function removeBody(d) { if (d.inWorld) { world.removeBody(d.body); d.inWorld = false; } }
function topValue(d) {
  const q = d.mesh.quaternion; let best = -2, val = 0;
  AXES.forEach((a, k) => { const y = a.clone().applyQuaternion(q).y; if (y > best) { best = y; val = FACE_VAL[k]; } });
  return { val, flat: best };
}
function setSel(d, on) { d.sel = on; d.mats.forEach((m) => (m.emissiveIntensity = on ? 0.45 : 0)); }
// kostky v klidu na kraji stolu (začátek tahu)
function lineUp() {
  dice.forEach((d, i) => {
    removeBody(d); d.kept = false; d.anim = null; setSel(d, false);
    d.mesh.position.set(-3.1 + i * 1.25, 0.5, TRAY.d / 2 - 1.1);
    d.mesh.quaternion.setFromEuler(new THREE.Euler(0, (i - 2.5) * 0.12, 0));
  });
}
// ---------------------------------------------------------------- ruka
// Model ruky s kostrou (generic-hand z WebXR Input Profiles, licence MIT,
// models/LICENSE-ruka.txt). Klouby v modelu nejsou zanořené, ohyb prstů proto
// počítáme sami: každý článek se otočí kolem příčné osy prstu a posune se.
// Rámec root: hřbet nahoru (+y), prsty od hráče (-z), palec vlevo, kostky pod dlaní.
const hand = (() => {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const SCALE = 36;
  // v modelu míří prsty po -y, dlaň po -x, palec po -z
  const PALM_N = new THREE.Vector3(-1, 0, 0);
  const holder = new THREE.Group();
  holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
  holder.scale.setScalar(SCALE);
  root.add(holder);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2a986, roughness: 0.58, metalness: 0 });
  const ARM = new THREE.Vector3(0, 0, -0.35);   // posun začátku předloktí vůči kloubu zápěstí
  const chains = [];        // { joints, restP, restQ, axis, bends }
  let ready = false, last = -1;
  // ohyb kloubů při sevření (rad): [kořen, článek 1, 2, 3]
  const FINGER = [0, 0.85, 1.15, 0.6], THUMB = [0.4, 0.3, 0.45, 0];
  new GLTFLoader().load("models/ruka.glb?v=1", (gltf) => {
    const model = gltf.scene;
    const byName = {};
    model.traverse((o) => {
      byName[o.name] = o;
      if (o.isMesh) {
        o.material = skinMat;
        o.castShadow = true; o.frustumCulled = false;
      }
    });
    // střed dlaně do počátku, kostky pak leží pod ní
    const w = byName["wrist"].position, m = byName["middle-finger-phalanx-proximal"].position;
    model.position.set(-(w.x + m.x) / 2 + 0.012, -(w.y + m.y) / 2, -(w.z + m.z) / 2);
    const names = ["metacarpal", "phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"];
    for (const f of ["index-finger", "middle-finger", "ring-finger", "pinky-finger", "thumb"]) {
      const list = f === "thumb" ? ["metacarpal", "phalanx-proximal", "phalanx-distal", "tip"] : names;
      const joints = list.map((n) => byName[`${f}-${n}`]);
      const restP = joints.map((j) => j.position.clone()), restQ = joints.map((j) => j.quaternion.clone());
      const dir = restP[restP.length - 1].clone().sub(restP[1]).normalize();
      const axis = new THREE.Vector3().crossVectors(dir, PALM_N).normalize();
      const bends = f === "thumb" ? THUMB : FINGER;
      chains.push({ joints, restP, restQ, axis, bends, thumb: f === "thumb" });
    }
    holder.add(model);
    // model končí zápěstím: doplníme předloktí směrem k hráči
    root.updateMatrixWorld(true);
    const wp = root.worldToLocal(byName["wrist"].getWorldPosition(new THREE.Vector3()));
    const L = 7, g = new THREE.CylinderGeometry(0.95, 1.15, L, 28, 1, true);
    g.rotateX(Math.PI / 2); g.translate(0, 0, L / 2);
    const arm = new THREE.Mesh(g, skinMat);
    arm.scale.set(1.25, 0.72, 1); arm.position.set(wp.x + ARM.x, wp.y + ARM.y, wp.z + ARM.z); arm.rotation.x = -0.08;
    arm.castShadow = true; root.add(arm);
    ready = true; last = -1;
  });

  const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _v = new THREE.Vector3();
  function curl(c) {
    if (!ready || Math.abs(c - last) < 1e-4) return;
    last = c;
    for (const ch of chains) {
      const { joints, restP, restQ, axis, bends } = ch;
      _r.identity();
      for (let k = 0; k < joints.length; k++) {
        if (k > 0) {
          _v.subVectors(restP[k], restP[k - 1]).applyQuaternion(_r);
          joints[k].position.copy(joints[k - 1].position).add(_v);
        } else joints[0].position.copy(restP[0]);
        const a = (bends[k] || 0) * c;
        if (a) _r.multiply(_q.setFromAxisAngle(axis, a));
        joints[k].quaternion.copy(_r).multiply(restQ[k]);
      }
    }
  }
  return {
    root,
    curl,
    // místa kostek pod dlaní (lokálně): 2 sloupce × 3 řady. Rozestup 1,45 je větší
    // než úhlopříčka kostky, takže se natočené kostky nepřekrývají.
    slot(k, n) {
      const cols = Math.min(2, n), rows = Math.ceil(n / 2), c = k % 2, r = Math.floor(k / 2);
      return new THREE.Vector3((c - (cols - 1) / 2) * 1.45, -1.25, (r - (rows - 1) / 2) * 1.45 - 0.6);
    },
  };
})();

// ---------------------------------------------------------------- zvuk (chrastění kostek)
let actx;
function rattle(vol = 0.5) {
  try {
    actx ??= new (window.AudioContext || window.webkitAudioContext)();
    const len = Math.floor(actx.sampleRate * 0.035), buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const src = actx.createBufferSource(); src.buffer = buf; src.playbackRate.value = 0.8 + Math.random() * 0.6;
    const bp = actx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1800 + Math.random() * 1600; bp.Q.value = 2.5;
    const g = actx.createGain(); g.gain.value = Math.min(1, vol) * 0.5;
    src.connect(bp).connect(g).connect(actx.destination); src.start();
  } catch { /* zvuk není nutný */ }
}

function keptSlot(k) { return new THREE.Vector3(-TRAY.w / 2 + 0.9 + k * 1.12, 0.48, -TRAY.d / 2 - 1.55); }

// ---------------------------------------------------------------- bodování
function scoreOf(vals) {
  const c = [0, 0, 0, 0, 0, 0, 0];
  vals.forEach((v) => c[v]++);
  let best = -1;
  if (vals.length === 6) {
    if ([1, 2, 3, 4, 5, 6].every((f) => c[f] === 1)) best = 1500;
    if (c.filter((x) => x === 2).length === 3) best = Math.max(best, 1000);
  }
  let pts = 0, ok = vals.length > 0;
  for (let f = 1; f <= 6; f++) {
    const n = c[f];
    if (n >= 3) pts += (f === 1 ? 1000 : f * 100) * 2 ** (n - 3);
    else if (f === 1) pts += 100 * n;
    else if (f === 5) pts += 50 * n;
    else if (n > 0) ok = false;
  }
  if (ok) best = Math.max(best, pts);
  return best;                     // -1 = výběr obsahuje kostku, která neboduje
}
function canScore(vals) {
  const c = [0, 0, 0, 0, 0, 0, 0]; vals.forEach((v) => c[v]++);
  return c[1] > 0 || c[5] > 0 || c.some((x) => x >= 3) || (vals.length === 6 && (c.slice(1).every((x) => x === 1) || c.filter((x) => x === 2).length === 3));
}

// ---------------------------------------------------------------- hra
const G = { players: [], cur: 0, target: 10000, turn: 0, phase: "setup", settleT: 0, rollT: 0 };
const table = () => dice.filter((d) => !d.kept);
const selected = () => dice.filter((d) => d.sel && !d.kept);
function selScore() { const s = selected(); return s.length ? scoreOf(s.map((d) => d.value)) : 0; }

// Hod: ruka přijede, sebere kostky, zatřese s nimi a hodí je. Kostky jsou ve
// fyzice až od okamžiku puštění, s rychlostí podle švihu ruky.
const H_OFF = new THREE.Vector3(2, 9, 14);           // ruka mimo záběr (u hráče)
const H_SHAKE = new THREE.Vector3(0.6, 4.0, TRAY.d / 2 - 1.6);
const ROLL = -0.35;                                  // ruka natočená palcem nahoru, ať jsou vidět kostky
const H_REL = new THREE.Vector3(0.4, 3.1, TRAY.d / 2 - 2.5);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const LIMIT = 6;                                     // nejdéle takhle dlouho (s) se kostky kutálejí
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
function roll() {
  const ds = table();
  ds.forEach((d) => { setSel(d, false); removeBody(d); d.anim = null; });
  const c = new THREE.Vector3(); ds.forEach((d) => c.add(d.mesh.position)); c.divideScalar(ds.length);
  G.throw = {
    t: 0, ds, released: false, clicks: 0,
    from: ds.map((d) => d.mesh.position.clone()),
    out: ds.map((d) => Math.abs(d.mesh.position.z) > TRAY.d / 2 - 0.4 || Math.abs(d.mesh.position.x) > TRAY.w / 2 - 0.4),
    grab: new THREE.Vector3(clamp(c.x, -3, 3), 1.9, clamp(c.z, -1.2, TRAY.d / 2 - 2.2)),
    spin: ds.map(() => new THREE.Vector3(rnd(9), rnd(9), rnd(9))),
  };
  hand.root.visible = true; hand.curl(0);
  G.phase = "throw";
  updateUI();
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
function updateThrow(dt) {
  const T = G.throw; T.t += dt; const t = T.t;
  const pos = new THREE.Vector3(), above = T.grab.clone().add(new THREE.Vector3(0, 1.4, 0.4));
  let rx = 0, rz = 0, curl = 0;
  if (t < 0.45) { pos.lerpVectors(H_OFF, above, ease(t / 0.45)); curl = 0.1; }                   // příjezd
  else if (t < 0.85) { const k = ease((t - 0.45) / 0.4); pos.lerpVectors(above, T.grab, k); curl = 0.1 + 0.3 * k; } // shrnutí kostek
  else if (t < 1.1) { pos.copy(T.grab); curl = 0.4 + 0.6 * ease((t - 0.85) / 0.25); }         // sevření
  else if (t < 1.4) { pos.lerpVectors(T.grab, H_SHAKE, ease((t - 1.1) / 0.3)); curl = 1; }     // zvednutí
  else if (t < 2.2) {                                                                          // třesení
    const w = (t - 1.4) * 26;
    pos.copy(H_SHAKE); pos.x += Math.sin(w) * 0.4; pos.y += Math.abs(Math.sin(w)) * 0.3; pos.z += Math.cos(w) * 0.12;
    rz = Math.sin(w) * 0.14; curl = 1;
    if (Math.floor(w / Math.PI) > T.clicks) { T.clicks++; rattle(0.7); setTimeout(() => rattle(0.4), 25); }
  } else if (t < 2.38) {                                                                       // švih a puštění
    const k = ease((t - 2.2) / 0.18);
    pos.lerpVectors(H_SHAKE, H_REL, k); pos.y += Math.sin(k * Math.PI) * 0.4;
    rx = -0.25 + k * 0.7; curl = t < 2.3 ? 1 : 1 - (t - 2.3) / 0.08;
  } else if (t < 3.0) {                                                                        // odjezd
    const k = ease((t - 2.38) / 0.62);
    pos.lerpVectors(H_REL, H_OFF, k); rx = 0.45 * (1 - k);
  } else { hand.root.visible = false; G.throw = null; return; }
  hand.root.position.copy(pos); hand.root.rotation.set(rx, 0, rz + ROLL); hand.curl(clamp(curl, 0, 1));
  hand.root.updateMatrixWorld(true);
  if (T.released) return;
  const n = T.ds.length;
  T.ds.forEach((d, k) => {
    if (t < 0.45) return;
    const target = hand.root.localToWorld(hand.slot(k, n));
    if (t < 0.85) {
      // kostky se po stole přisunou pod dlaň (z odkládací lišty přeskočí okraj obloukem)
      const e = ease((t - 0.45) / 0.4), from = T.from[k];
      d.mesh.position.set(from.x + (target.x - from.x) * e, 0.5, from.z + (target.z - from.z) * e);
      if (T.out[k]) d.mesh.position.y += Math.sin(e * Math.PI) * 1.6;
    } else if (t < 1.1) {
      // prsty se sevřou a kostky zvednou ze stolu do dlaně
      const e = ease((t - 0.85) / 0.25);
      d.mesh.position.copy(target); d.mesh.position.y = 0.5 + (Math.max(0.5, target.y) - 0.5) * e;
    } else {
      d.mesh.position.copy(target);
      if (t > 1.4) { // v dlani se kostky přelévají
        const s = T.spin[k];
        _q.setFromEuler(_e.set(s.x * dt, s.y * dt, s.z * dt)); d.mesh.quaternion.premultiply(_q);
        d.mesh.position.x += rnd(0.04); d.mesh.position.y += rnd(0.04);
      }
    }
  });
  if (t >= 2.3) release();
}
function release() {
  const T = G.throw; T.released = true;
  T.ds.forEach((d) => {
    const b = d.body;
    b.position.copy(d.mesh.position); b.quaternion.copy(d.mesh.quaternion);
    b.velocity.set(rnd(2.5) + d.mesh.position.x * 0.8, 0.5 + Math.random() * 1.5, -9 - Math.random() * 4);
    b.angularVelocity.set(rnd(26), rnd(26), rnd(26));
    b.aabbNeedsUpdate = true; b.wakeUp(); addBody(d);
  });
  rattle(0.8);
  G.phase = "rolling"; G.settleT = 0; G.rollT = 0; G.pokusy = 0;
  updateUI();
}
// kostka, která se opřela o hranu nebo leží na jiné
const spatne = (d) => d.body.position.y > 0.55 || topValue(d).flat < 0.985;
// místo na stole, kde je kolem nejvíc volna
function volneMisto(d) {
  const jine = table().filter((o) => o !== d);
  let best = null, bestD = -1;
  for (let x = -TRAY.w / 2 + 1; x <= TRAY.w / 2 - 1; x += 0.5) for (let z = -TRAY.d / 2 + 1; z <= TRAY.d / 2 - 1; z += 0.5) {
    const k = Math.min(...jine.map((o) => Math.hypot(o.mesh.position.x - x, o.mesh.position.z - z)), 2.4);
    const cena = k - 0.08 * Math.hypot(d.mesh.position.x - x, d.mesh.position.z - z);   // nejbližší z dost volných
    if (cena > bestD) { bestD = cena; best = new THREE.Vector3(x, 0.5, z); }
  }
  return best;
}
// Špatně ležící kostku nejdřív strčíme do volna; když to dvakrát nepomůže,
// přeskočí sama na volné místo. Kutálení tak vždycky skončí.
function srovnat(ds) {
  G.pokusy++; G.settleT = 0; G.rollT = Math.max(0, LIMIT - 2.2);
  table().forEach((d) => d.body.wakeUp());
  for (const d of ds) {
    const cil = volneMisto(d);
    if (G.pokusy <= 2) {
      const v = cil.sub(d.mesh.position).setY(0).normalize();
      d.body.velocity.set(v.x * 5, 7.5, v.z * 5);
      d.body.angularVelocity.set(v.z * 9 + rnd(3), rnd(3), -v.x * 9 + rnd(3));
    } else {
      removeBody(d);
      d.value = 1 + Math.floor(Math.random() * 6);
      d.anim = { from: d.mesh.position.clone(), to: cil, q0: d.mesh.quaternion.clone(), q1: uprightQuat(d), t: 0, naStul: true };
      d.mesh.position.copy(cil);                       // další kostka si vybere jiné místo
    }
  }
}
function settled() {
  const ds = table(), bad = ds.filter(spatne);
  if (bad.length) return srovnat(bad);
  ds.forEach((d) => (d.value = topValue(d).val));
  const vals = ds.map((d) => d.value);
  if (!canScore(vals)) {
    G.phase = "bust";
    show("Nic nepadlo", G.turn ? `${G.turn.toLocaleString("cs")} bodů propadá` : "smůla");
    updateUI();
    setTimeout(nextPlayer, 2000);
    return;
  }
  G.phase = "choose";
  updateUI();
}
function keepSelected() {
  const s = selected(), pts = selScore();
  if (pts <= 0) return false;
  G.turn += pts;
  const already = dice.filter((d) => d.kept).length;
  s.forEach((d, k) => {
    removeBody(d); d.kept = true; setSel(d, false);
    d.anim = { from: d.mesh.position.clone(), to: keptSlot(already + k), q0: d.mesh.quaternion.clone(), q1: uprightQuat(d), t: 0 };
  });
  return true;
}
// natočení, ve kterém je hozená hodnota nahoře a kostka rovně
function uprightQuat(d) {
  const k = FACE_VAL.indexOf(d.value), q = new THREE.Quaternion().setFromUnitVectors(AXES[k], new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).multiply(q);
}
function onRoll() {
  if (G.phase === "ready") return roll();
  if (G.phase !== "choose") return;
  if (!keepSelected()) return hint();
  if (dice.every((d) => d.kept)) {             // všech šest bodovalo: znovu všemi
    show("Všech šest!", "házíte znovu všemi kostkami");
    setTimeout(() => {
      dice.forEach((d) => { d.kept = false; d.anim = null; });
      roll();
    }, 900);
    G.phase = "wait"; updateUI();
    return;
  }
  setTimeout(roll, 350);
  G.phase = "wait"; updateUI();
}
function onBank() {
  if (G.phase !== "choose") return;
  if (!keepSelected()) return hint();
  const p = G.players[G.cur];
  p.score += G.turn;
  show(`+${G.turn.toLocaleString("cs")}`, `${p.name} má ${p.score.toLocaleString("cs")} bodů`);
  G.phase = "wait"; updateUI();
  if (p.score >= G.target) return setTimeout(() => win(p), 1300);
  setTimeout(nextPlayer, 1500);
}
function hint() { show("Vyberte kostky", "ťukněte na kostky, které bodují"); }
function nextPlayer() {
  G.cur = (G.cur + 1) % G.players.length; G.turn = 0;
  lineUp(); G.phase = "ready";
  show(G.players[G.cur].name, "je na tahu");
  updateUI();
}
function win(p) {
  G.phase = "over";
  $("#winName").textContent = p.name;
  $("#final").innerHTML = [...G.players].sort((a, b) => b.score - a.score).map((x) => `<li>${esc(x.name)} – ${x.score.toLocaleString("cs")}</li>`).join("");
  $("#win").hidden = false;
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------------------------------------------------------------- rozhraní
function updateUI() {
  $("#players").innerHTML = G.players.map((p, i) => `<div class="pl${i === G.cur ? " on" : ""}"><span>${esc(p.name)}</span><b>${p.score.toLocaleString("cs")}</b></div>`).join("");
  $("#who").textContent = G.players[G.cur]?.name || "";
  const s = selScore(), sel = selected().length;
  $("#turnPts").textContent = (G.turn + Math.max(0, s)).toLocaleString("cs");
  const rollB = $("#roll"), bankB = $("#bank"), info = $("#selInfo");
  rollB.disabled = !(G.phase === "ready" || (G.phase === "choose" && s > 0));
  bankB.disabled = !(G.phase === "choose" && s > 0);
  if (G.phase === "ready") { rollB.textContent = "Hodit"; info.textContent = "Hoďte kostkami"; }
  else if (G.phase === "choose") {
    const left = table().length - sel;
    rollB.textContent = left === 0 && sel ? "Hodit všemi 6" : `Hodit zbylými${sel ? ` (${left})` : ""}`;
    info.innerHTML = !sel ? "Ťukněte na bodující kostky" : s < 0 ? "Některá vybraná kostka neboduje" : `Výběr: <b>+${s.toLocaleString("cs")}</b>`;
  } else if (G.phase === "throw") info.textContent = "Třesu kostkami…";
  else if (G.phase === "rolling") info.textContent = "Kostky se kutálí…";
  else if (G.phase === "bust") info.textContent = "Tah končí";
}
let msgT;
function show(big, small = "") {
  const m = $("#msg"); m.innerHTML = `${esc(big)}<small>${esc(small)}</small>`; m.classList.add("on");
  clearTimeout(msgT); msgT = setTimeout(() => m.classList.remove("on"), 1500);
}

// výběr kostek ťuknutím
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
canvas.addEventListener("pointerdown", (e) => {
  if (G.phase !== "choose") return;
  ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(table().map((d) => d.mesh))[0];
  if (!hit) return;
  const d = dice[hit.object.userData.i];
  setSel(d, !d.sel);
  updateUI();
});
$("#roll").addEventListener("click", onRoll);
$("#bank").addEventListener("click", onBank);
addEventListener("keydown", (e) => {
  if (G.phase === "setup" || G.phase === "over") return;
  if (e.key === " " || e.key === "Enter") { e.preventDefault(); onRoll(); }
  if (e.key.toLowerCase() === "z") onBank();
  const n = +e.key;
  if (G.phase === "choose" && n >= 1 && n <= 6) { const t = table().sort((a, b) => a.mesh.position.x - b.mesh.position.x)[n - 1]; if (t) { setSel(t, !t.sel); updateUI(); } }
});

// nastavení hry
const T = window.T || ((cs) => cs); // překlad (jazyk.js)
const saved = JSON.parse(localStorage.getItem("kostky-hraci") || "null") || [T("Hráč 1", "Player 1"), T("Hráč 2", "Player 2")];
function renderNames(list) {
  $("#names").innerHTML = list.map((n, i) => `<input type="text" maxlength="16" value="${esc(n)}" aria-label="Jméno hráče ${i + 1}">`).join("");
}
const names = () => [...$("#names").querySelectorAll("input")].map((x, i) => x.value.trim() || `${T("Hráč", "Player")} ${i + 1}`);
renderNames(saved);
$("#addP").addEventListener("click", () => { const l = names(); if (l.length < 6) { l.push(`${T("Hráč", "Player")} ${l.length + 1}`); renderNames(l); } });
$("#remP").addEventListener("click", () => { const l = names(); if (l.length > 1) { l.pop(); renderNames(l); } });
$("#start").addEventListener("click", () => {
  const l = names();
  localStorage.setItem("kostky-hraci", JSON.stringify(l));
  G.players = l.map((name) => ({ name, score: 0 }));
  G.target = +$("#target").value; G.cur = 0; G.turn = 0;
  $("#setup").hidden = true;
  lineUp(); G.phase = "ready";
  show(G.players[0].name, "začíná");
  updateUI();
});
$("#again").addEventListener("click", () => { $("#win").hidden = true; $("#setup").hidden = false; G.phase = "setup"; });
for (const id of ["#rulesBtn", "#rulesBtn2"]) $(id).addEventListener("click", () => ($("#rules").hidden = false));
$("#rulesClose").addEventListener("click", () => ($("#rules").hidden = true));

// ---------------------------------------------------------------- smyčka
function resize() {
  const w = innerWidth, h = innerHeight, a = w / h;
  renderer.setSize(w, h, false);
  camera.aspect = a;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const dist = Math.max(8.2 / (t * a), 7.6 / t);       // celý stůl i lišta s odloženými kostkami
  const dir = new THREE.Vector3(0, 1, 0.5).normalize();
  camera.position.copy(dir.multiplyScalar(dist)).add(new THREE.Vector3(0, 0, 0.2));
  camera.lookAt(0, 0, -0.9);
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
lineUp();

// ladění: ?debug zpřístupní stav hry v konzoli
if (new URLSearchParams(location.search).has("debug")) window.K = { dice, G, roll, world, hand };

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  if (G.throw) updateThrow(dt);
  if (G.phase === "rolling") {
    world.step(1 / 240, dt, 16);
    G.rollT += dt;
    const ds = table();
    const klid = G.rollT > 2 ? 0.3 : 0.08;            // opřená kostka se může jemně chvět, i to je klid
    const skace = ds.some((d) => d.anim);
    const calm = !skace && ds.every((d) => d.body.sleepState === CANNON.Body.SLEEPING || (d.body.velocity.length() < klid && d.body.angularVelocity.length() < klid * 2));
    G.settleT = calm ? G.settleT + dt : 0;
    // kostka, která vyletěla ze stolu, se vrátí
    ds.forEach((d) => {
      if (!d.inWorld) return;
      const b = d.body, v = b.velocity, w = b.angularVelocity;
      // strop rychlosti: příliš rychlá kostka by mohla projít stěnou
      if (v.length() > 22) v.scale(22 / v.length(), v);
      if (w.length() > 40) w.scale(40 / w.length(), w);
      const p = b.position;
      // kostka vmáčknutá do stěny: vrátíme ji k vnitřní ploše a odrazíme (střed nesmí za 0.5 od stěny)
      const mx = TRAY.w / 2 - 0.5, mz = TRAY.d / 2 - 0.5;
      if (p.x < -mx) { p.x = -mx; if (v.x < 0) v.x *= -0.4; }
      if (p.x > mx) { p.x = mx; if (v.x > 0) v.x *= -0.4; }
      if (p.z < -mz) { p.z = -mz; if (v.z < 0) v.z *= -0.4; }
      if (p.z > mz) { p.z = mz; if (v.z > 0) v.z *= -0.4; }
      if (p.y > 3.7) { p.y = 3.7; if (v.y > 0) v.y *= -0.4; }
      // úplná pojistka (nemělo by nastat)
      if (!(p.y > -1)) {
        G.rescued = (G.rescued || 0) + 1; p.set(rnd(3), 2.5, rnd(1.5)); b.quaternion.set(0, 0, 0, 1); v.set(0, 0, 0); w.set(rnd(5), rnd(5), rnd(5));
      }
    });
    if (!skace && (G.settleT > 0.25 || G.rollT > LIMIT)) settled();
  }
  for (const d of dice) {
    if (d.inWorld) { d.mesh.position.copy(d.body.position); d.mesh.quaternion.copy(d.body.quaternion); }
    if (d.anim) {
      const a = d.anim; a.t = Math.min(1, a.t + dt * 2.4);
      const e = 1 - (1 - a.t) ** 3;
      d.mesh.position.lerpVectors(a.from, a.to, e); d.mesh.position.y += Math.sin(e * Math.PI) * 1.2;
      d.mesh.quaternion.slerpQuaternions(a.q0, a.q1, e);
      if (!a.naStul) d.mesh.scale.setScalar(1 - 0.12 * e);
      if (a.t >= 1) {
        d.anim = null;
        if (a.naStul) {                                // doskočila na volné místo
          const b = d.body;
          b.position.copy(a.to); b.quaternion.copy(a.q1); b.velocity.setZero(); b.angularVelocity.setZero();
          b.aabbNeedsUpdate = true; b.wakeUp(); addBody(d);
        }
      }
    } else if (!d.kept) d.mesh.scale.setScalar(1);
  }
  renderer.render(scene, camera);
});
