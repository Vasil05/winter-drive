import * as THREE from 'three';
import { Vehicle, CARS } from './physics.js';
import { START_Z, height, roadX, toWorldX, clearSpot, clearTraces, forget, city, CITY_Z, CITY_PERIOD } from './road.js';
import { World } from './world.js';
import { makeTrees } from './trees.js';
import { Headlights } from './light.js';
import { Snowfall, Spray, makeSky } from './fx.js';
import { Post } from './post.js';
import { Car, MODELS } from './car.js';
import { Sound } from './audio.js';
import { Radio } from './radio.js';
import { Traffic } from './traffic.js';
import { autopilot, safeSpeed, foot } from './autopilot.js';
import { clamp, lerp, smooth } from './noise.js';

const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { return localStorage.getItem('peremety.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('peremety.' + k, v); } catch { /* приватний режим */ } } };
const QUALITY = {
  low: { scale: 0.7, msaa: 0, shadow: 0, snow: 6000, vol: 8, trees: 110, ahead: 5, behind: 1, rows: 1.5, tex: 256, mirror: 0 },
  medium: { scale: 1, msaa: 4, shadow: 1024, snow: 15000, vol: 12, trees: 190, ahead: 6, behind: 2, rows: 3, tex: 512, mirror: 512 },
  high: { scale: 1.5, msaa: 4, shadow: 2048, snow: 26000, vol: 20, trees: 260, ahead: 8, behind: 2, rows: 4, tex: 512, mirror: 768 },
};
const coarse = matchMedia('(pointer: coarse)').matches;
const qName = store.get('q', coarse ? 'low' : 'medium'), Q = QUALITY[qName] ?? QUALITY.medium;
let carName = CARS[store.get('car', 'bmw')] ? store.get('car', 'bmw') : 'bmw';

const next = () => new Promise((r) => setTimeout(r, 20));
const say = async (s) => { $('load').textContent = s; await next(); };

async function boot() {
  const canvas = $('view'); let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch { $('load').textContent = 'Браузер не дає доступу до 3D (WebGL 2). Увімкни апаратне прискорення або відкрий гру в Chrome.'; return; }
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene(), fog = new THREE.FogExp2(new THREE.Color(0.0145, 0.0188, 0.0275), 0.0075); scene.fog = fog;
  const cam = new THREE.PerspectiveCamera(62, 1, 0.05, 600); cam.layers.enable(1); scene.add(cam);
  await say('Ростимо ялинки…'); const trees = makeTrees(renderer);
  await say('Насипаємо сніг…'); const world = new World(scene, trees, Q);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.62, 0.78, 1), new THREE.Color(0.5, 0.55, 0.62), 0.11), moon = new THREE.DirectionalLight(new THREE.Color(0.6, 0.75, 1), 0.13); moon.position.set(-0.55, 0.6, 0.62); scene.add(hemi, moon);
  const pool = [0, 1, 2].map(() => { const l = new THREE.PointLight(new THREE.Color(1, 0.55, 0.2), 0, 38, 1.8); scene.add(l); return l; });
  const sky = makeSky(scene), car = new Car(renderer, Q.mirror), head = new Headlights(scene, Q.shadow); scene.add(car.root); head.attach(car.mount);
  const fall = new Snowfall(scene, Q.snow), spray = new Spray(scene), post = new Post(renderer, Q);
  const veh = new Vehicle(CARS[carName]); const traffic = new Traffic(scene, car.env); veh.obstacles = (x, z) => [...world.near(x, z), ...traffic.circles()]; veh.reset(START_Z);
  await say('Викочуємо машину…'); const useCar = async (k) => { await car.load(k, CARS[k]); head.place(MODELS[k].lamps); car.setInside(S.cam === 0); sound?.engine(k).catch(() => {}); if (traffic.key) dressTraffic(k); };
  const dressTraffic = (k) => traffic.dress(k === 'bmw' ? 'audi' : 'bmw');
  await say('Чистимо дорогу…'); world.update(veh.p[2], true);

  const S = { playing: false, tour: true, cam: 0, bright: false, odo: 0, t: 0, yaw: 0, pitch: 0, look: 0, sway: new THREE.Vector3(), steer: 0, thr: 0, brk: 0, hud: 0, sky: 1, skyAuto: true, skyT: 150, air: { snow: 1, wind: 1, fog: 1 }, horn: false, treads: 0 }; let sound = null;
  const keys = new Set(), touch = { horn: false, steer: 0, thr: 0, brk: 0, on: false };
  const toast = (s) => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 2600); };
  const CAMS = ['Вид із салону', 'Вид із капота', 'Камера за машиною', 'Політ над трасою'];
  const setCam = (i) => { S.cam = i; car.setInside(i === 0); car.model.visible = i !== 1; };
  // Погода: сама поволі змінюється, або обираєш клавішею K
  const SKIES = [{ name: 'Тихо, ледь сніжить', snow: 0.3, wind: 0.5, fog: 0.62 }, { name: 'Снігопад', snow: 0.72, wind: 1, fog: 1 }, { name: 'Хуртовина', snow: 1, wind: 4.2, fog: 2.5 }];
  const setSky = (i, own) => { S.sky = i; if (own) { S.skyAuto = false; toast(SKIES[i].name); } };
  const level = (d) => { const n = head.setLevel(head.level + d); toast(n === 0 ? 'Фари: заводське положення' : `Фари ${n > 0 ? 'вище' : 'нижче'}: ${Math.abs(n)}`); };
  const toRoad = () => { veh.reset(clearSpot(Math.max(START_Z, veh.p[2] + 1))); S.steer = 0; toast('Повернули на дорогу'); };
  const actions = {
    KeyC: () => { setCam((S.cam + 1) % 4); toast(CAMS[S.cam]); }, KeyR: toRoad, KeyF: () => { head.toggleHigh(); car.highOn = head.isHigh; toast(head.isHigh ? 'Дальнє світло' : 'Ближнє світло'); }, KeyJ: () => { head.toggleFog(); toast(head.fog ? 'Протитуманки увімкнено' : 'Протитуманки вимкнено'); }, KeyX: () => level(1), KeyZ: () => level(-1), KeyK: () => setSky((S.sky + 1) % 3, true),
    KeyI: () => { car.domeOn = !car.domeOn; toast(car.domeOn ? 'Світло в салоні' : 'Світло в салоні вимкнено'); }, KeyB: () => { wake(); radio.toggle(); }, Period: () => { wake(); radio.next(1); }, Comma: () => { wake(); radio.next(-1); },
    KeyH: () => { head.on = !head.on; toast(head.on ? 'Фари увімкнено' : 'Фари вимкнено'); },
    KeyV: () => { car.wiper = (car.wiper + 1) % 3; toast(['Двірники вимкнено', 'Двірники', 'Двірники швидко'][car.wiper]); }, KeyL: () => { S.bright = !S.bright; toast(S.bright ? 'Світліша ніч: видно всю трасу' : 'Звичайна ніч'); },
    KeyT: () => { veh.assist.asc = !veh.assist.asc; veh.ascCut = 1; toast(veh.assist.asc ? 'Протибуксувальна система увімкнена' : 'Протибуксувальна система вимкнена'); }, KeyG: () => { S.tour = !S.tour; toast(S.tour ? 'Машина їде сама' : 'Кермо твоє'); }, KeyM: () => { veh.auto = !veh.auto; toast(veh.auto ? 'Автоматична коробка' : 'Ручна коробка: E вгору, Q вниз'); },
    KeyE: () => { if (!veh.auto) veh.shift(1); }, KeyQ: () => { if (!veh.auto) veh.shift(-1); }, Escape: () => menu(S.playing), KeyN: () => { if (sound) toast(sound.mute() ? 'Звук вимкнено' : 'Звук увімкнено'); },
  };
  const DRIVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
  addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (S.playing && DRIVE.includes(e.code)) { e.preventDefault(); if (S.tour) { S.tour = false; toast('Кермо твоє'); } } if (!e.repeat && actions[e.code] && (S.playing || e.code === 'Escape')) actions[e.code](); keys.add(e.code); });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  let drag = null; canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; }); addEventListener('pointermove', (e) => { if (!drag) return; S.yaw = clamp(S.yaw - (e.clientX - drag[0]) * 0.004, -2.6, 2.6); S.pitch = clamp(S.pitch - (e.clientY - drag[1]) * 0.003, -0.6, 0.7); drag = [e.clientX, e.clientY]; }); addEventListener('pointerup', () => { drag = null; });
  const hold = (el, f) => { el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); touch.on = true; S.tour = false; f(1, e); }); el.addEventListener('pointermove', (e) => el.hasPointerCapture(e.pointerId) && f(1, e)); for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => f(0, e)); };
  hold($('tGas'), (v) => { touch.thr = v; }); for (const n of ['pointerdown', 'pointerup', 'pointercancel']) $('tHorn').addEventListener(n, () => { touch.horn = n === 'pointerdown'; });
  hold($('tBrk'), (v) => { touch.brk = v; }); hold($('tSteer'), (v, e) => { const b = $('tSteer').getBoundingClientRect(); touch.steer = v ? clamp(-((e.clientX - b.left) / b.width * 2 - 1) * 1.25, -1, 1) : 0; $('tKnob').style.left = 50 - touch.steer * 40 + '%'; });
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => { actions[b.dataset.act]?.(); b.blur(); }));

  function menu(open) { S.playing = !open; document.body.classList.toggle('playing', !open); keys.clear(); if (open) $('go').textContent = 'Продовжити'; }
  const wake = () => { try { if (!sound) { sound = new Sound(); sound.car = carName; radio.wire(sound); } sound.resume(); } catch (e) { console.warn(e); sound = null; } };
  // --- радіо
  const drawRadio = () => {
    const box = $('tracks'); box.textContent = ''; radio.list.forEach((t, i) => { const row = document.createElement('div'), a = document.createElement('button'), x = document.createElement('button'); a.textContent = t.name; a.className = 'track'; a.setAttribute('aria-pressed', radio.on && i === radio.i); a.onclick = () => { wake(); radio.pick(i); }; x.textContent = '×'; x.className = 'del'; x.setAttribute('aria-label', 'Прибрати ' + t.name); x.onclick = () => radio.remove(i); row.append(a, x); box.append(row); });
    $('rPlay').textContent = radio.on ? 'Вимкнути' : 'Увімкнути'; $('rPlay').disabled = $('rNext').disabled = !radio.list.length; $('now').textContent = radio.on ? '♪ ' + radio.name : '';
  };
  const radio = new Radio(drawRadio, toast); radio.volume(+store.get('vol', 0.75)); $('rVol').value = radio.vol; $('rVol').oninput = (e) => { radio.volume(+e.target.value); store.set('vol', radio.vol); };
  $('rFile').onchange = (e) => { wake(); radio.add(e.target.files); e.target.value = ''; }; $('rPlay').onclick = () => { wake(); radio.toggle(); }; $('rNext').onclick = () => { wake(); radio.next(1); }; drawRadio();
  let over = 0; const files = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  addEventListener('dragenter', (e) => { if (files(e)) { over++; document.body.classList.add('drop'); } }); addEventListener('dragleave', (e) => { if (files(e) && --over <= 0) { over = 0; document.body.classList.remove('drop'); } }); addEventListener('dragover', (e) => { if (files(e)) e.preventDefault(); });
  addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); over = 0; document.body.classList.remove('drop'); wake(); radio.add(e.dataTransfer.files); });
  const begin = (tour) => { S.tour = tour; menu(false); setCam(tour ? S.cam : 0); S.yaw = S.pitch = 0; wake(); if (tour) toast('Машина їде сама. Натисни W, щоб узяти кермо'); };
  const goTown = () => { const p = veh.p[2], c = CITY_Z + Math.max(0, Math.ceil((p - CITY_Z - 200) / CITY_PERIOD)) * CITY_PERIOD; const z = Math.abs(p - c) < 250 ? p : c - 235; veh.reset(clearSpot(z)); world.update(veh.p[2], true); S.steer = S.thr = S.brk = 0; };
  $('town').onclick = () => { goTown(); begin(false); };
  $('go').onclick = () => begin(false); $('tour').onclick = () => begin(true);
  const mark = () => { document.querySelectorAll('[data-car]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.car === carName)); document.querySelectorAll('[data-q]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.q === qName)); }; mark();
  document.querySelectorAll('[data-car]').forEach((b) => { b.onclick = async () => { const k = b.dataset.car; if (k === carName) return; $('load').textContent = 'Викочуємо машину…'; document.body.classList.remove('ready'); try { await useCar(k); } finally { document.body.classList.add('ready'); } carName = k; store.set('car', carName); const z = clearSpot(Math.max(START_Z, veh.p[2])); veh.setSpec(CARS[carName]); veh.reset(z); mark(); }; });
  document.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { store.set('q', b.dataset.q); location.reload(); }; });

  function input(dt) {
    const sp = Math.hypot(veh.v[0], veh.v[2]), pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.axes.length > 1);
    if (S.tour) { const i = autopilot(veh, safeSpeed(veh.p[2], 14)); if (veh.stuck > 4) toRoad(); S.steer = i.steer; return i; }
    const k = (...c) => c.some((x) => keys.has(x)) ? 1 : 0;
    if (pad && (Math.abs(pad.axes[0]) > 0.08 || pad.buttons[7]?.value > 0.03 || pad.buttons[6]?.value > 0.03)) S.pad = true; if (keys.size) S.pad = false;
    if (S.pad && pad) { const a = pad.axes[0], x = Math.abs(a) < 0.06 ? 0 : a; S.steer = lerp(S.steer, -Math.sign(x) * Math.pow(Math.abs(x), 1.5), 1 - Math.exp(-dt * 12)); return { throttle: pad.buttons[7]?.value ?? 0, brake: pad.buttons[6]?.value ?? 0, handbrake: pad.buttons[0]?.pressed ? 1 : 0, steer: S.steer }; }
    // Клавіатура: руки крутять кермо з людською швидкістю; відпущене кермо саме стає за рухом машини (кастер)
    S.horn = keys.has('KeyY') || touch.horn; const want = k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight') + touch.steer;
    const lat = veh.v[0] * veh.R[0] + veh.v[2] * veh.R[2], beta = sp > 2 && veh.speed > 1 ? Math.atan2(lat, veh.speed) : 0, free = clamp(beta / 0.6, -0.6, 0.6) * smooth(3, 9, sp), calm = -0.28 * (veh.o[1] - sp * Math.tan(S.steer * 0.6) / 2.65 * smooth(30, 8, sp)) * smooth(3, 8, sp), self = free * 0.3 + calm; // руки гасять рискання
    const lim = lerp(1, 0.34, smooth(4, 24, sp)), tgt = want ? clamp(want * lim + (want * free > 0 ? free * 0.75 : 0) + calm, -1, 1) : self, rate = (want ? 1.75 * lerp(1, 0.75, smooth(8, 26, sp)) : 1.15) * dt; // відпущене кермо повертається спокійно, не крутиться саме
    S.steer += clamp(tgt - S.steer, -rate, rate);
    const full = k('ShiftLeft', 'ShiftRight'), gas = k('KeyW', 'ArrowUp') || touch.thr, br = k('KeyS', 'ArrowDown') || touch.brk, top = gas ? (full ? 1 : foot(veh)) : 0; // W — газ «ногою», Shift — педаль у підлогу без жалю
    S.thr += clamp(top - S.thr, -7 * dt, (full ? 3 : 1.6) * dt); S.brk += clamp((br ? (veh.auto && veh.gear === 0 ? foot(veh) : 0.85) : 0) - S.brk, -8 * dt, 2.6 * dt);
    // Задній хід у автоматі теж плавний
    return { throttle: S.thr, brake: S.brk, handbrake: k('Space'), steer: S.steer };
  }

  const eye = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), inv = new THREE.Matrix4(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), chase = new THREE.Vector3(); let chaseInit = false;
  function camera(dt) {
    const sp = Math.hypot(veh.v[0], veh.v[2]);
    car.root.updateMatrixWorld(true);
    if (!drag && S.playing && sp > 3) { S.yaw *= Math.exp(-dt * 1.6); S.pitch *= Math.exp(-dt * 1.6); }
    if (S.cam < 2) {
      const a = veh.acc, d = (v) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; tmp.set(clamp(-d(veh.R) * 0.011, -0.07, 0.07), clamp(-d(veh.U) * 0.006, -0.045, 0.045), clamp(-d(veh.F) * 0.012, -0.05, 0.11)); S.sway.lerp(tmp, 1 - Math.exp(-dt * 6));
      S.nod = lerp(S.nod ?? 0, clamp(d(veh.F) * 0.0045, -0.075, 0.03), 1 - Math.exp(-dt * 6)); const j = smooth(6, 30, sp) * 0.0022 + Math.min(0.012, veh.plow * 0.005), n = S.t * 31; S.sway.x += Math.sin(n * 1.3) * j * 0.5; S.sway.y += Math.sin(n) * Math.sin(n * 0.37) * j;
      const lat = veh.v[0] * veh.R[0] + veh.v[2] * veh.R[2], beta = sp > 3 && veh.speed > 1 ? clamp(Math.atan2(lat, veh.speed), -0.8, 0.8) : 0; S.look = lerp(S.look, clamp(beta * 0.55 + veh.steer * 0.18, -0.5, 0.5), 1 - Math.exp(-dt * 4));
      if (S.cam === 0) eye.copy(car.eye).add(S.sway); else eye.set(0, 0.95, 1.2); car.mount.localToWorld(eye); cam.position.copy(eye);
      e1.set(S.pitch - S.nod - (S.cam ? 0.03 : -car.cfg.pitch), Math.PI + S.yaw + S.look, 0); cam.quaternion.copy(car.root.quaternion).multiply(q1.setFromEuler(e1)); cam.fov = (cam.aspect < 0.8 ? 78 : 60) + 7 * smooth(12, 34, sp); chaseInit = false;
    } else {
      const fly = S.cam === 3, z = veh.p[2];
      if (fly) { const zz = z - 9; chase.set(toWorldX(1.5, zz), height(roadX(zz), zz) + 7.5, zz); } else { const vx = sp > 2 ? veh.v[0] / sp : veh.F[0], vz = sp > 2 ? veh.v[2] / sp : veh.F[2], mx = lerp(veh.F[0], vx, 0.4), mz = lerp(veh.F[2], vz, 0.4), a = S.yaw, dx = mx * Math.cos(a) + mz * Math.sin(a), dz = mz * Math.cos(a) - mx * Math.sin(a); chase.set(veh.p[0] - dx * 6.2, 0, veh.p[2] - dz * 6.2); chase.y = Math.max(height(chase.x, chase.z) + 0.7, veh.p[1] + 1.5 - S.pitch * 3); }
      if (!chaseInit || cam.position.distanceTo(chase) > 40) { cam.position.copy(chase); chaseInit = true; } else cam.position.lerp(chase, 1 - Math.exp(-dt * (fly ? 3 : 6)));
      const la = fly ? 22 : 3; tmp.set(fly ? roadX(z + la) : veh.p[0] + veh.F[0] * la, fly ? height(roadX(z + la), z + la) : veh.p[1] + 0.35, fly ? z + la : veh.p[2] + veh.F[2] * la); cam.lookAt(tmp); cam.fov = 55 + (fly ? 0 : 9 * smooth(12, 34, sp));
    }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  function resize() { const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio || 1, 2) * (Q.scale > 1 ? 1 : Q.scale), pr = Math.min(r, Q.scale > 1 ? 1.5 : 1.25); renderer.setPixelRatio(pr * S.dyn); renderer.setSize(w, h, false); post.size(Math.max(2, Math.floor(w * pr * S.dyn)), Math.max(2, Math.floor(h * pr * S.dyn))); cam.aspect = w / h; }
  await useCar(carName); setCam(0); S.dyn = 1; resize(); addEventListener('resize', resize);

  let acc = 0; const H = 1 / 120;
  function tick(dt) {
    S.t += dt; acc = Math.min(acc + dt, 0.1);
    while (acc >= H) { const z0 = veh.p[2], x0 = veh.p[0]; veh.update(H, input(H)); S.odo += Math.hypot(veh.p[0] - x0, veh.p[2] - z0); acc -= H; }
    if (![...veh.p, ...veh.v].every(Number.isFinite)) { clearTraces(); veh.reset(START_Z); }
    if (S.playing && !S.tour && veh.stuck > 3.5 && !S.told) { S.told = true; toast('Засіли. Розгойдуй: W, потім S. Або R, щоб повернутися на дорогу'); } if (veh.stuck === 0) S.told = false;
    if (veh.U[1] < 0.2 && S.tour) toRoad();
    world.update(veh.p[2]); if ((S.treads += dt) > 0.045) { S.treads = 0; if (Math.abs(veh.speed) > 0.1) world.imprint(veh.p[0], veh.p[2]); if (traffic.on && Math.abs(traffic.p[2] - veh.p[2]) < 60) world.imprint(traffic.p[0], traffic.p[2], 2.6); }
    if ((S.old = (S.old ?? 0) + dt) > 20) { S.old = 0; forget(veh.p[2]); }
    if (S.playing) traffic.update(dt, veh, head.on && head.isHigh, sound, S.cam === 0);
    if (S.skyAuto && S.playing && (S.skyT -= dt) < 0) { S.skyT = 110 + Math.random() * 120; setSky(S.sky === 1 ? (Math.random() < 0.6 ? 2 : 0) : 1); }
    const A = S.air, W = SKIES[S.sky], ak = 1 - Math.exp(-dt * 0.45); for (const n of ['snow', 'wind', 'fog']) A[n] += (W[n] - A[n]) * ak;
    car.update(dt, S.t, veh, head.on); camera(dt);
    const L = world.lamps.map((l) => [Math.abs(l.z - veh.p[2] - 8), l]).sort((a, b) => a[0] - b[0]); pool.forEach((p, i) => { const l = L[i]?.[1]; if (l) { p.position.set(l.x, l.y - 0.15, l.z); p.intensity = (l.sod ? 170 : 42) * (1 - smooth(l.sod ? 32 : 70, l.sod ? 48 : 110, L[i][0])); } else p.intensity = 0; });
    head.update(S.t, dt); cam.getWorldDirection(fwd); inv.copy(car.mount.matrixWorld).invert();
    fall.mesh.geometry.instanceCount = Math.floor(Q.snow * A.snow); fall.wind.set(0.9 + 2.3 * (A.wind - 1), -1.35 - 0.25 * (A.wind - 1), -0.5 - 2.0 * (A.wind - 1)); post.vol.uniforms.uDens.value = 0.0016 * (0.5 + 0.5 * A.fog) * (head.fog ? 0.85 : 1);
    fall.update(dt, S.t, cam.position, fwd, S.cam < 3 ? veh.v : veh.v, inv, S.cam === 0, renderer.domElement.height * 0.9);
    spray.m.uniforms.uTail.value.set(0, 0.7, -2.4).applyMatrix4(car.body.matrixWorld); spray.m.uniforms.uTailC.value.copy(car.tail.color).multiplyScalar(car.tail.intensity * 0.05); spray.m.uniforms.uS.value = renderer.domElement.height; spray.update(dt, veh);
    const b = S.bright; hemi.intensity = lerp(hemi.intensity, b ? 0.6 : 0.11, 0.08); moon.intensity = lerp(moon.intensity, b ? 0.95 : 0.13, 0.08); sky.uniforms.uL.value = lerp(sky.uniforms.uL.value, b ? 3.4 : 1, 0.08); fog.density = lerp(fog.density, (b ? 0.0045 : 0.0075) * A.fog, 0.08); fog.color.setRGB(0.0145, 0.0188, 0.0275).multiplyScalar(sky.uniforms.uL.value); sky.uniforms.uT.value = S.t; spray.m.uniforms.uL.value = Math.pow(sky.uniforms.uL.value, 1.9);
    sound?.update(veh, S.cam === 0, car.ph, car.wiper, { playing: S.playing, wind: A.wind, horn: S.horn && S.playing }); if (sound) radio.update(S.cam === 0, S.playing, sound.muted);
    if ((S.hud += dt) > 0.12) { S.hud = 0; $('speed').textContent = Math.round(Math.abs(veh.speed) * 3.6); }
  }
  let frame = 0; const draw = () => { if (S.cam === 0 && frame++ % 2 === 0) { world.mirror(true); car.renderMirror(renderer, scene); world.mirror(false); } post.render(scene, cam, S.t); };
  window.__game = { traffic, radio, setSky, get sound() { return sound; }, C: CARS, S, veh, car, cam, scene, world, tick, draw, head, post, setCam, useCar, renderer, menu, begin, resize, sky };
  // Показуємо відеокарті місто, селище й зустрічну до старту, щоб матеріали не готувалися посеред їзди
  await say('Прогріваємо двигун…'); { const cut = []; for (const z of [1060, 420]) { world.update(z, true); scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; cut.push(o); } }); tick(0.001); draw(); await next(); } for (const o of cut) o.frustumCulled = true; world.update(veh.p[2], true); }
  if (window.__still) { document.body.classList.add('ready'); return; }
  let last = performance.now(), slow = 0, n = 0, calm = 0, tries = 0, skip = 0;
  renderer.setAnimationLoop((now) => {
    // На екранах 120 Гц малюємо кожен другий кадр: рівні 60 кращі за рвані 120, і Mac не гріється
    if (now - last < 1000 / 75) return;
    const gap = (now - last) / 1000, dt = Math.min(0.1, gap); last = now; tick(dt); draw();
    if (!S.playing || !document.hasFocus() || gap > 0.25) { slow = n = 0; return; }
    slow += dt; if (++n < 60) return; const f = slow / n; n = slow = 0; if (skip-- > 0) return;
    // Не встигає: трохи менша роздільність. Є запас кілька секунд поспіль: пробуємо повернути
    const set = (v) => { S.dyn = v; skip = 1; calm = 0; resize(); };
    if (f > 1 / 50 && S.dyn > 0.6) { if (S.up) { tries++; S.up = false; } set(Math.max(0.6, S.dyn * (f > 1 / 35 ? 0.82 : 0.91))); }
    else if (f < 1 / 57) { if (++calm > 12 && S.dyn < 1 && tries < 2) { S.up = true; set(Math.min(1, S.dyn * 1.1)); } } else calm = 0;
  });
  await say(''); document.body.classList.add('ready'); setTimeout(() => dressTraffic(carName), 400);
}
boot().catch((e) => { console.error(e); $('load').textContent = 'Не вдалося запустити: ' + e.message; });
