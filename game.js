// Kostky – Desítka (10 000) ve 3D. Hraje se na jednom zařízení, 2–6 hráčů.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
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
const matFloor = new CANNON.Material(), matDie = new CANNON.Material(), matWall = new CANNON.Material();
world.addContactMaterial(new CANNON.ContactMaterial(matFloor, matDie, { friction: 0.35, restitution: 0.3 }));
world.addContactMaterial(new CANNON.ContactMaterial(matWall, matDie, { friction: 0.1, restitution: 0.55 }));
world.addContactMaterial(new CANNON.ContactMaterial(matDie, matDie, { friction: 0.2, restitution: 0.35 }));
{
  const ground = new CANNON.Body({ mass: 0, material: matFloor, shape: new CANNON.Plane() });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(ground);
  const H = 12, t = 0.5;
  for (const [hx, hz, x, z] of [[TRAY.w / 2 + 1, t / 2, 0, -(TRAY.d + t) / 2], [TRAY.w / 2 + 1, t / 2, 0, (TRAY.d + t) / 2], [t / 2, TRAY.d / 2, -(TRAY.w + t) / 2, 0], [t / 2, TRAY.d / 2, (TRAY.w + t) / 2, 0]]) {
    const b = new CANNON.Body({ mass: 0, material: matWall, shape: new CANNON.Box(new CANNON.Vec3(hx, H / 2, hz)) });
    b.position.set(x, H / 2, z); world.addBody(b);
  }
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

function roll() {
  const ds = table();
  ds.forEach((d, k) => {
    setSel(d, false);
    const b = d.body;
    b.position.set(-2.5 + k * 1.0 + (Math.random() - 0.5) * 0.6, 2.2 + Math.random() * 1.6, TRAY.d / 2 - 0.9 - Math.random() * 0.4);
    b.quaternion.setFromEuler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
    b.velocity.set((Math.random() - 0.5) * 6, 1 + Math.random() * 3, -7 - Math.random() * 5);
    b.angularVelocity.set((Math.random() - 0.5) * 34, (Math.random() - 0.5) * 34, (Math.random() - 0.5) * 34);
    b.wakeUp();
    addBody(d);
  });
  G.phase = "rolling"; G.settleT = 0; G.rollT = 0;
  updateUI();
}
function settled() {
  const ds = table();
  for (const d of ds) {
    const t = topValue(d);
    if (t.flat < 0.9 || d.body.position.y > 0.75) { // kostka se opřela o hranu nebo leží na jiné: drcneme do ní
      d.body.wakeUp();
      d.body.velocity.set((Math.random() - 0.5) * 3, 4, (Math.random() - 0.5) * 3);
      d.body.angularVelocity.set((Math.random() - 0.5) * 10, 0, (Math.random() - 0.5) * 10);
      G.settleT = 0; return;
    }
  }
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
  } else if (G.phase === "rolling") info.textContent = "Kostky se kutálí…";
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
const saved = JSON.parse(localStorage.getItem("kostky-hraci") || "null") || ["Hráč 1", "Hráč 2"];
function renderNames(list) {
  $("#names").innerHTML = list.map((n, i) => `<input type="text" maxlength="16" value="${esc(n)}" aria-label="Jméno hráče ${i + 1}">`).join("");
}
const names = () => [...$("#names").querySelectorAll("input")].map((x, i) => x.value.trim() || `Hráč ${i + 1}`);
renderNames(saved);
$("#addP").addEventListener("click", () => { const l = names(); if (l.length < 6) { l.push(`Hráč ${l.length + 1}`); renderNames(l); } });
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

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  if (G.phase === "rolling") {
    world.step(1 / 120, dt, 6);
    G.rollT += dt;
    const ds = table();
    const calm = ds.every((d) => d.body.sleepState === CANNON.Body.SLEEPING || (d.body.velocity.length() < 0.08 && d.body.angularVelocity.length() < 0.15));
    G.settleT = calm ? G.settleT + dt : 0;
    // kostka, která vyletěla ze stolu, se vrátí
    ds.forEach((d) => { const p = d.body.position; if (p.y < -2 || Math.abs(p.x) > TRAY.w / 2 + 1 || Math.abs(p.z) > TRAY.d / 2 + 1) { p.set(0, 3, 0); d.body.velocity.set(0, 0, 0); } });
    if (G.settleT > 0.25 || G.rollT > 8) settled();
  }
  for (const d of dice) {
    if (d.inWorld) { d.mesh.position.copy(d.body.position); d.mesh.quaternion.copy(d.body.quaternion); }
    if (d.anim) {
      const a = d.anim; a.t = Math.min(1, a.t + dt * 2.4);
      const e = 1 - (1 - a.t) ** 3;
      d.mesh.position.lerpVectors(a.from, a.to, e); d.mesh.position.y += Math.sin(e * Math.PI) * 1.2;
      d.mesh.quaternion.slerpQuaternions(a.q0, a.q1, e);
      d.mesh.scale.setScalar(1 - 0.12 * e);
      if (a.t >= 1) d.anim = null;
    } else if (!d.kept) d.mesh.scale.setScalar(1);
  }
  renderer.render(scene, camera);
});
