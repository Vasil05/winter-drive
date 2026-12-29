import * as THREE from 'three';
import { Vehicle, CARS } from './physics.js';
import { START_Z, height, surface, roadDX, sideU, sideX, clearSpot, clearTraces, forget, city, wild, trailU, edge, laneU, roadU, village, villageAt, WILD_Z, Z0, Z1 } from './road.js';
import { gather as roads, rails, at as onPath, val, byName, RALLY, places } from './net.js';
import { locate, nearestRoad, pose } from './route.js';
import { hands, tuck } from './hands.js';
import { TUNE } from './tune.js';
import { World } from './world.js';
import { loadWalls, POOL } from './walls.js';
import { loadGround } from './ground.js';
import { loadProps } from './props.js';
import { makeTrees, CLEAR } from './trees.js';
import { Headlights } from './light.js';
import { Sunset, makeSky } from './sunset.js';
import { Snowfall, Spray, shelter } from './fx.js';
import { Post } from './post.js';
import { Car, MODELS, COLORS, loadCabin, fetchCar } from './car.js';
import { progress, get } from './layers.js';
import { ASSETS } from './assets.js';
import { Sound } from './audio.js';
import { hear } from './place.js';
import { lampsNear, keepIn, depthIn } from './tunnel.js';
import { Pops } from './pops.js';
import { Radio } from './radio.js';
import { Traffic } from './traffic.js';
import { Fleet, Glows } from './fleet.js';
import { Titles, typeTick } from './intro.js';
import { MiniMap } from './minimap.js';
import { autopilot, safeSpeed, foot } from './autopilot.js';
import { Choice, Slide, row, screen } from './deck.js';
import { clamp, lerp, smooth } from './noise.js';
import { Live, LIVE } from './paint.js';
import { PHONE } from './phone.js';
import { Binds, Pad, Feel, PAD, PAD_ACT, GROUPS, ACTS, DRIVE, allowed, keyName, same } from './controls.js';
import { BigMap } from './bigmap.js';
import { PadView, PadMenu } from './padview.js';

const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { return localStorage.getItem('peremety.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('peremety.' + k, v); } catch { /* приватний режим */ } } };
const QUALITY = {
  low: { scale: 0.7, msaa: 0, shadow: 0, snow: 6000, vol: 8, blur: 0, trees: 110, ahead: 7, behind: 1, rows: 1.5, tex: 256, mirror: 0, live: 0, cars: 0.6 },
  medium: { scale: 1, msaa: 4, shadow: 1024, snow: 15000, vol: 12, blur: 5, trees: 190, ahead: 9, behind: 2, rows: 3, fine: 10, tex: 512, mirror: 512, live: 128, cars: 0.85 },
  high: { scale: 1.5, msaa: 4, shadow: 2048, snow: 26000, vol: 20, blur: 7, trees: 260, ahead: 10, behind: 2, rows: 4, fine: 13, tex: 512, mirror: 768, live: 256, cars: 1 },
  // Єдиний режим телефона: на вигляд як середній, але легший. Дрібні картинки, половина згладжування, тіні й відблиски через кадр (див. draw)
  phone: { scale: 1.4, msaa: 2, shadow: 1024, snow: 10000, vol: 8, blur: 0, trees: 150, ahead: 6, behind: 1, rows: 2, fine: 7, tex: 256, an: 2, mirror: 256, live: 128, cars: 0.8 },
};
const coarse = PHONE, app = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || !!navigator.standalone; // телефон; відкрито з іконки на Початковому екрані
const qName = coarse ? 'phone' : store.get('q', 'medium'), Q = QUALITY[qName] ?? QUALITY.medium;
progress.small = Q.tex <= 256; // проста графіка бере половинні картинки з textures/m
const HIDE = ['p911']; // машини, яких немає у виборі: Porsche схований через салон; щоб повернути, прибери його з цього списку
let carName = store.get('car', 'bmw'); if (!CARS[carName] || HIDE.includes(carName)) carName = 'bmw';

const next = () => new Promise((r) => setTimeout(r, 20));
const splash = window.__splash ?? (() => {}); // заставка живе в index.html: число — відсотки, рядок — помилка
progress.tell = () => splash(4 + 66 * progress.got / Math.max(progress.all, progress.small ? 7e6 : 12e6)); // решта відсотків: світ і матеріали

async function boot() {
  const canvas = $('view'); let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch { splash('Браузер не дає доступу до 3D (WebGL 2). Увімкни апаратне прискорення або відкрий гру в Chrome.'); return; }
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene(), fog = new THREE.FogExp2(new THREE.Color(0.0145, 0.0188, 0.0275), 0.0075); scene.fog = fog;
  const cam = new THREE.PerspectiveCamera(62, 1, 0.05, 600); cam.layers.enable(1); scene.add(cam);
  // Усе, що видно на старті, вантажиться разом. Стіни міста й машини потоку приходять, поки відкрите меню (late)
  const [trees] = await Promise.all([makeTrees(renderer, Q), loadProps(Q.tex, Q.an ?? (Q.msaa ? 8 : 2)), loadCabin(Q.tex), loadGround(Q), fetchCar(carName)]); progress.on = false; splash(70); await next();
  const walls = loadWalls(Q.tex * 2, Q.an ?? (Q.msaa ? 8 : 2));
  const world = new World(scene, trees, Q);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.62, 0.78, 1), new THREE.Color(0.5, 0.55, 0.62), 0.11), moon = new THREE.DirectionalLight(new THREE.Color(0.6, 0.75, 1), 0.13); moon.position.set(-0.55, 0.6, 0.62); scene.add(hemi, moon);
  const TUBE = 150, pool = [0, 1, 2].map(() => { const l = new THREE.PointLight(new THREE.Color(1, 0.55, 0.2), 0, 38, 1.8); scene.add(l); return l; });
  const sky = makeSky(scene), car = new Car(renderer, Q.mirror), head = new Headlights(scene, Q.shadow); scene.add(car.root); head.attach(car.mount); car.lamps = pool;
  const fall = new Snowfall(scene, Q.snow), spray = new Spray(scene, Math.round(900 + Q.snow / 11)), post = new Post(renderer, Q), live = new Live(renderer, Q.live);
  const tod = new Sunset({ scene, renderer, Q, hemi, sun: moon, sky, fog, car, head, spray, fall }); post.sun = moon; // захід сонця
  const veh = new Vehicle(CARS[carName]); const traffic = new Traffic(scene, Q.cars); traffic.world = world; const fleet = tod.fleet = new Fleet(scene, car.env, Q.cars), glows = new Glows(scene), map = new MiniMap($('map'));
  // Перешкоди в радіусі кількох метрів; список оновлюється раз на крок гри, а не 600 разів на секунду
  const look = (force) => { const h = Math.hypot(veh.F[0], veh.F[2]) || 1; world.update(veh.p[0], veh.p[2], force, veh.F[0] / h, veh.F[2] / h); };
  let obs = []; veh.obstacles = () => obs; const gather = () => { const x = veh.p[0], z = veh.p[2]; obs = [...world.near(x, z).filter((o) => Math.abs(o[0] - x) < 7 && Math.abs(o[1] - z) < 7), ...traffic.circles(x, z)]; }; veh.reset(START_Z);
  const tint = (k) => +store.get('paint.' + k, 0) || 0; // колір у кожної машини свій
  const useCar = async (k) => { await car.load(k, CARS[k]); car.paint(COLORS[tint(k)]?.[1] ?? null); head.place(MODELS[k].lamps, car.beamAt); dress(); sound?.engine(k).catch(() => {}); };

  const S = { playing: false, tour: true, cam: 0, bright: false, odo: 0, t: 0, yaw: 0, pitch: 0, look: 0, dist: 6.4, route: 0, newRoute: true, sway: new THREE.Vector3(), steer: 0, thr: 0, brk: 0, hud: 0, sky: 1, skyAuto: true, skyT: 150, air: { snow: 1, wind: 1, fog: 1 }, horn: false, treads: 0 }; let sound = null;
  const binds = new Binds(store.get('keys', ''), (v) => store.set('keys', v)), pad = new Pad(), feel = new Feel(), key = (id, i) => binds.label(id, i), held = (id, i) => binds.map[id].some((c, n) => (i === undefined || i === n) && keys.has(c));
  const names = () => { for (const e of document.querySelectorAll('[data-k]')) { const [id, i] = e.dataset.k.split(':'); e.textContent = key(id, i ?? 0); } }; // клавіші в підказках, меню й на панелі
  pad.power = clamp(+store.get('rumble', 100) / 100 || 0, 0, 1); const big = new BigMap($('bigMap'), () => { keys.clear(); if (S.playing) chaseInit = false; });
  const keys = new Set(), touch = { steer: 0, thr: 0, brk: 0, hand: 0 };
  const toast = (s) => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 2600); };
  const CAMS = { 0: 'Салон', 2: 'Від третьої особи', 3: 'Над трасою', 4: 'Вільна' }, SHORT = { 0: 'Салон', 2: 'Ззаду', 3: 'Згори', 4: 'Вільна' }, CYCLE = [0, 2, 4, 3], FREE = 4; // порядок, у якому їх перемикає C
  const free = { p: new THREE.Vector3(), v: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 9 };
  // Поки відкрите меню, камера показує машину збоку, хоч би який вид обрано для їзди
  const SHOW = 5, view = () => (S.playing || S.warm ? S.cam : SHOW), dress = () => { const c = view(); car.setInside(c === 0); car.shine(c > 1, !!Q.live); };
  const setCam = (i) => {
    if (i === FREE && S.cam !== FREE) { // починаємо звідти, де стояла камера; із салону виносимо її за машину
      if (S.cam === 0) free.p.set(veh.p[0] - veh.F[0] * 7, veh.p[1] + 2.2, veh.p[2] - veh.F[2] * 7); else free.p.copy(cam.position);
      tmp.set(veh.p[0], veh.p[1] + 0.5, veh.p[2]).sub(free.p); free.yaw = Math.atan2(-tmp.x, -tmp.z); free.pitch = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)); free.v.set(0, 0, 0); S.thr = S.brk = 0;
    }
    S.cam = i; S.yaw = S.pitch = 0; chaseInit = false; dress();
  };
  // Погода: сама поволі змінюється, або обираєш клавішею K
  const SKIES = [{ name: 'Тихо, ледь сніжить', snow: 0.3, wind: 0.5, fog: 0.62 }, { name: 'Снігопад', snow: 0.72, wind: 1, fog: 1 }, { name: 'Хуртовина', snow: 1, wind: 4.2, fog: 2.5 }];
  const setSky = (i, own) => { S.sky = i; if (own) { S.skyAuto = false; toast(SKIES[i].name); } };
  const setDay = (dusk) => { tod.set(dusk); store.set('dusk', dusk ? 1 : 0); toast(dusk ? 'Захід сонця' : 'Ніч'); }; // пора доби: клавіша O або меню
  const level = (d) => { const n = head.setLevel(head.level + d); toast(n === 0 ? 'Фари: заводське положення' : `Фари ${n > 0 ? 'вище' : 'нижче'}: ${Math.abs(n)}`); };
  // Повернення: на ґрунтівку, якщо заїхали далеко від траси, інакше на свою смугу
  const toRoad = () => { const x = veh.p[0], z = veh.p[2], s = Math.sign(sideU(x, z)) || 1, z0 = clamp(z + 1, Z0, Z1), t = trailU(z0, s); S.steer = 0; if (!S.tour && Math.abs(roadU(x, z)) < 130 && wild(z0) > 0.5 && Math.abs(sideU(x, z)) > 14 && Math.abs(t) > 9) { const k = sideX(trailU(z0 + 1, s), z0 + 1) - sideX(t, z0); veh.place(sideX(t, z0), z0, Math.atan(k)); return toast('Повернули на ґрунтівку'); }
    const yaw = Math.atan2(veh.F[0], veh.F[2]), l = locate(x, z, yaw, !S.tour) ?? { ...nearestRoad(x, z), dir: 1 }; let q = l.s; if (!l.road) q = clearSpot(q); else if (!l.road.closed) q = clamp(q, 3, l.road.len - 3); const p = pose(l.road, q, l.dir); traffic.clear(p.x, p.z, 14); veh.place(p.x, p.z, p.yaw); toast('Повернули на дорогу'); };
  const putOn = (road, s, dir = 1, lane = 1) => { const p = pose(road, s, dir, lane); traffic.clear(p.x, p.z, 14); veh.place(p.x, p.z, p.yaw); look(true); S.steer = S.thr = S.brk = 0; S.air2 = 1; };
  const full = () => { if (!screen.can) return toast('Цей браузер не вміє на весь екран'); screen.toggle().catch(() => toast('Браузер не дозволив на весь екран')); };
  // Характер машини з меню: числа лежать у tune.js, вибір гравця запам'ятовує браузер
  const TUNED = { ...TUNE }, setTune = (k, v) => { TUNE[k] = v; store.set('dial.' + k, v); };
  for (const k in TUNE) { const v = parseFloat(store.get('dial.' + k, '')); if (Number.isFinite(v)) TUNE[k] = v; }
  veh.assist.esp = store.get('esp', '1') !== '0'; const espLamp = () => { const on = veh.assist.esp; $('bEsp').setAttribute('aria-pressed', on); $('tDrift').setAttribute('aria-pressed', !on); $('bEsp').lastChild.data = on ? 'Стаб.' : 'Дрифт'; }; espLamp();
  const louder = (d) => { radio.volume(clamp(Math.round(radio.vol * 20 + d) / 20, 0, 1)); store.set('vol', radio.vol); toast(`Музика: ${Math.round(radio.vol * 100)} %`); };
  // Двигун: після завантаження заглушений. Заводить кнопка або газ; часом хапає не одразу, але двічі поспіль такого не буває
  const pops = new Pops(), engLamp = () => { const on = veh.run || veh.crank > 0; if (S.engOn === on) return; S.engOn = on; for (const n of ['bEng', 'tEng']) $(n).setAttribute('aria-pressed', on); };
  const ignite = (hard = !S.hardWas && Math.random() < 0.3) => { if (!veh.start(hard, Math.random(), sound?.crankTime())) return; S.hardWas = hard; engLamp(); };
  veh.stop(); veh.rpmW = 0; engLamp();
  const hazLamp = () => $('bHaz').setAttribute('aria-pressed', car.hazard);
  const actions = {
    KeyC: () => { setCam(CYCLE[(CYCLE.indexOf(S.cam) + 1) % CYCLE.length]); store.set('cam', S.cam); toast(S.cam !== FREE ? 'Камера: ' + CAMS[S.cam].toLowerCase() : coarse ? 'Вільна камера: газ і гальмо рухають, палець дивиться' : S.pad ? 'Вільна камера: лівий стік летить, правий дивиться, LT і RT вниз і вгору' : `Вільна камера: ${key('gas')} ${key('left')} ${key('brake')} ${key('right')} летіти, ${key('KeyE')} ${key('KeyQ')} вгору-вниз. Машина на ${key('gas', 1)} ${key('brake', 1)} ${key('left', 1)} ${key('right', 1)}`); }, Digit2: full, KeyR: toRoad, KeyF: () => { head.toggleHigh(); car.highOn = head.isHigh; toast(head.isHigh ? 'Дальнє світло' : 'Ближнє світло'); }, KeyJ: () => { head.toggleFog(); toast(head.fog ? 'Протитуманки увімкнено' : 'Протитуманки вимкнено'); }, KeyX: () => level(1), KeyZ: () => level(-1), KeyK: () => setSky((S.sky + 1) % 3, true),
    KeyI: () => { car.domeOn = !car.domeOn; toast(car.domeOn ? 'Світло в салоні' : 'Світло в салоні вимкнено'); }, KeyB: () => { wake(); radio.toggle(); }, Period: () => { wake(); radio.next(1); }, Comma: () => { wake(); radio.next(-1); },
    KeyH: () => { head.on = !head.on; toast(head.on ? 'Фари увімкнено' : 'Фари вимкнено'); },
    KeyV: () => { car.wiper = (car.wiper + 1) % 3; toast(['Двірники вимкнено', 'Двірники', 'Двірники швидко'][car.wiper]); }, KeyL: () => { S.bright = tod.on || !S.bright; if (tod.on) setDay(false); toast(S.bright ? 'Світліша ніч: видно всю трасу' : 'Звичайна ніч'); }, ...(PHONE ? {} : { KeyO: () => setDay(!tod.on) }),
    KeyT: () => actions.Digit4(), Digit4: () => { const on = veh.assist.esp = !veh.assist.esp; store.set('esp', on ? 1 : 0); espLamp(); const t = on ? 'Стабілізація увімкнена' : 'Стабілізація вимкнена: машина йде боком'; toast(t); if (!S.playing) { line(t); syncDeck(); } },
    Digit5: () => { spray.shed(veh, car.dirty); car.clean(); toast('Машина чиста'); if (!S.playing) { line('Машина чиста'); syncDeck(); } },
    Digit6: () => { car.hazard = !car.hazard; hazLamp(); const t = car.hazard ? 'Аварійка увімкнена' : 'Аварійка вимкнена'; toast(t); if (!S.playing) { line(t); syncDeck(); } },
    Digit7: () => { wake(); const on = veh.run || veh.crank > 0; if (on) { veh.stop(); sound?.unstart(); engLamp(); toast('Двигун заглушено'); } else ignite(); if (!S.playing) { line(on ? 'Двигун заглушено' : 'Двигун заведеться, щойно поїдеш'); syncDeck(); } },
    KeyP: () => { veh.assist.asc = !veh.assist.asc; veh.ascCut = 1; toast(veh.assist.asc ? 'Протибуксувальна система увімкнена' : 'Протибуксувальна система вимкнена'); }, KeyG: () => { S.tour = !S.tour; toast(S.tour ? 'Машина їде сама' : 'Кермо твоє'); }, KeyM: () => { veh.auto = !veh.auto; toast(veh.auto ? 'Автоматична коробка' : S.pad ? 'Ручна коробка: B вгору, X вниз' : `Ручна коробка: ${key('KeyE')} вгору, ${key('KeyQ')} вниз`); },
    KeyE: () => { if (!veh.auto && S.cam !== FREE) veh.shift(1); }, KeyQ: () => { if (!veh.auto && S.cam !== FREE) veh.shift(-1); }, Digit1: () => { if (S.playing || S.started) menu(S.playing); }, Digit8: () => big.show(!big.open, veh, traffic.cars, lampColor()), Digit3: () => { map.set((map.mode + 1) % 3); store.set('map', map.mode); toast(['Мапу сховано', 'Мапа', 'Мапа здалеку'][map.mode]); },
    Minus: () => louder(-1), Equal: () => louder(1), NumpadSubtract: () => louder(-1), NumpadAdd: () => louder(1),
    KeyN: () => { const off = silence(); if (S.playing) toast(off ? 'Звук вимкнено' : 'Звук увімкнено'); else { line(off ? 'Звук вимкнено' : 'Звук увімкнено'); syncDeck(); } },
  };
  addEventListener('keydown', (e) => { 
    if (e.ctrlKey || e.metaKey || e.altKey) return; const c = same(e.code), [act, slot] = binds.find(c) ?? [];
    if (big.open) { if (c === 'Escape' || act === 'Digit8' || act === 'Digit1') { if (!e.repeat) big.show(false); } else if (act === 'Digit2') { if (!e.repeat) full(); } else big.key(c); if (c !== 'Tab' && c !== 'Enter') e.preventDefault(); return; }
    if (S.playing && act) { e.preventDefault(); if (S.tour && DRIVE.includes(act) && act !== 'floor' && !(S.cam === FREE && act !== 'hand' && slot === 0)) { S.tour = false; toast('Кермо твоє'); } }
    if (!e.repeat && actions[act] && (S.playing || ((act.startsWith('Digit') || act === 'KeyN') && !/^(Enter|Space|Tab|Arrow)/.test(c)))) actions[act](); keys.add(c); }); // у меню працюють лише дії верхнього ряду й вимикач звуку
  addEventListener('keyup', (e) => keys.delete(same(e.code))); addEventListener('blur', () => keys.clear());
  let drag = null; canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, e.pointerId]; }); addEventListener('pointermove', (e) => { if (drag?.[2] !== e.pointerId) return; const mx = e.clientX - drag[0], my = e.clientY - drag[1]; S.lookT = 0; if (S.cam === FREE) { free.yaw -= mx * 0.004; free.pitch = clamp(free.pitch - my * 0.004, -1.5, 1.5); } else if (S.cam === 2) { S.yaw = (S.yaw - mx * 0.006) % (Math.PI * 2); S.pitch = clamp(S.pitch - my * 0.004, -1.15, 0.3); } else { S.yaw = clamp(S.yaw - mx * 0.004, -2.6, 2.6); S.pitch = clamp(S.pitch - my * 0.003, -0.6, 0.7); } drag = [e.clientX, e.clientY, e.pointerId]; }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (drag?.[2] === e.pointerId) drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); const k = Math.exp(clamp(e.deltaY, -60, 60) * 0.004); if (S.cam === FREE) free.speed = clamp(free.speed / k, 2, 40); else if (S.cam === 2) S.dist = clamp(S.dist * k, 3.6, 16); }, { passive: false });
  // Кнопки на телефоні: палець тисне найближчу кнопку своєї групи, тож між «вліво» і «вправо» або «газ» і «гальмо» можна перекотитися, не відриваючи його
  const PADS = { tLeft: ['steer', 1], tRight: ['steer', -1], tGas: ['thr', 1], tBrk: ['brk', 1], tHand: ['hand', 1] }, fingers = new Map();
  const press1 = () => { touch.steer = touch.thr = touch.brk = touch.hand = 0; const on = new Set(fingers.values()); for (const id in PADS) { const b = $(id), hit = on.has(b); b.classList.toggle('on', hit); if (hit) touch[PADS[id][0]] += PADS[id][1]; } }, lift1 = () => { fingers.clear(); press1(); };
  for (const g of document.querySelectorAll('#touch .pad')) {
    const near = (e) => { let best, d = Infinity; for (const b of g.children) { const r = b.getBoundingClientRect(), n = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); if (n < d) { d = n; best = b; } } if (fingers.get(e.pointerId) !== best) { fingers.set(e.pointerId, best); press1(); } };
    g.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); g.addEventListener('contextmenu', (e) => e.preventDefault());
    g.addEventListener('pointerdown', (e) => { e.preventDefault(); g.setPointerCapture(e.pointerId); if (S.tour) { S.tour = false; toast('Кермо твоє'); } near(e); });
    g.addEventListener('pointermove', (e) => { if (fingers.has(e.pointerId)) near(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) g.addEventListener(n, (e) => { if (fingers.delete(e.pointerId)) press1(); });
  }
  if (coarse) document.addEventListener('gesturestart', (e) => e.preventDefault()); // без щипкового масштабу в Safari
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => { actions[b.dataset.act]?.(); b.blur(); }));

  const TOUR = 6; map.set(clamp(+store.get('map', 1) || 0, 0, 2));
  function menu(open) { S.playing = !open; document.body.classList.toggle('playing', !open); if (open) { shut(); sound?.unstart(); } else { chaseInit = false; if (veh.crank > 0) wake(); } dress(); lift(); keys.clear(); lift1(); document.activeElement?.blur?.(); if (open) { S.route = S.tour ? TOUR : S.route === TOUR ? 0 : S.route; S.newRoute = false; syncDeck(); } }
  const LOUD = { car: +store.get('volCar', 1), env: +store.get('volEnv', 1) }; // гучність своєї машини й середовища
  // Вимкнений звук браузер пам'ятає: інакше після перезапуску сторінки гра знов загуділа б
  let muted = store.get('mute', '0') === '1'; const silence = () => { muted = !muted; store.set('mute', muted ? 1 : 0); wake(); sound?.mute(muted); return muted; };
  const wake = () => { try { if (!sound) { sound = new Sound(); sound.car = carName; sound.mute(muted); for (const k in LOUD) sound.volume(k, LOUD[k]); radio.wire(sound); } sound.resume(); } catch (e) { console.warn(e); sound = null; } };
  // --- радіо
  const drawRadio = () => {
    const box = $('tracks'); box.textContent = ''; radio.list.forEach((t, i) => { const row = document.createElement('div'), a = document.createElement('button'), x = document.createElement('button'); a.textContent = t.name; a.className = 'track'; row.title = t.name; a.setAttribute('aria-pressed', radio.on && i === radio.i); a.onclick = () => { wake(); radio.pick(i); }; x.textContent = '×'; x.className = 'del'; x.setAttribute('aria-label', 'Прибрати ' + t.name); x.onclick = () => radio.remove(i); row.append(a, x); box.append(row); });
    document.body.classList.toggle('music', radio.on); $('rPlay').setAttribute('aria-label', radio.on ? 'Вимкнути музику' : 'Увімкнути музику'); $('rPlay').disabled = $('rNext').disabled = $('rPrev').disabled = !radio.list.length; $('song').textContent = radio.on ? '♪ ' + radio.name : radio.list.length ? 'Музику вимкнено' : 'Музики ще немає'; $('now').textContent = radio.on ? '♪ ' + radio.name : '';
  };
  const radio = new Radio(drawRadio, toast); radio.volume(+store.get('vol', 0.75));
  $('rFile').onchange = (e) => { wake(); radio.add(e.target.files); e.target.value = ''; }; $('rPlay').onclick = () => { wake(); radio.toggle(); }; $('rNext').onclick = () => { wake(); radio.next(1); }; $('rPrev').onclick = () => { wake(); radio.next(-1); }; drawRadio();
  let over = 0; const files = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  addEventListener('dragenter', (e) => { if (files(e)) { over++; document.body.classList.add('drop'); } }); addEventListener('dragleave', (e) => { if (files(e) && --over <= 0) { over = 0; document.body.classList.remove('drop'); } }); addEventListener('dragover', (e) => { if (files(e)) e.preventDefault(); });
  addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); over = 0; document.body.classList.remove('drop'); wake(); radio.add(e.dataTransfer.files); });
  const begin = (tour) => { S.tour = tour; S.started = true; S.newRoute = false; menu(false); S.yaw = S.pitch = 0; wake(); if (S.pad || muted) setTimeout(() => { if (muted) toast(coarse ? 'Звук вимкнено. Увімкнути: меню, «Без звуку»' : `Звук вимкнено. Увімкнути: клавіша ${key('KeyN')}`); else if (sound?.c.state === 'suspended') toast('Клацни мишею або натисни клавішу, щоб увімкнути звук'); }, muted ? 4300 : 900); if (tour) toast(S.cam === FREE ? `Машина їде сама. ${key('gas', 1)} ${key('left', 1)} ${key('right', 1)} повертають кермо тобі` : coarse ? 'Машина їде сама. Торкнись стрілки, щоб узяти кермо' : S.pad ? 'Машина їде сама. Торкнись стіка або газу, щоб узяти кермо' : `Машина їде сама. Натисни ${key('gas')}, щоб узяти кермо`); };
  const intro = () => { // вітальні титри: раз на запуск сторінки
    S.intro = true; S.seen = placeAt(veh.p[2]);
    titles.show([{ t: 'Вітаємо вас в Україні', k: 'big' }, { t: 'Рівненська область', k: 'place' }], { bars: true, hold: 3200, cps: 13 });
  };
  const titles = new Titles($('titles'), () => { if (sound && !sound.muted && S.playing) typeTick(sound.c, sound.mix); });
  // Де ми зараз: назва, коли в'їжджаємо в село чи місто
  const byMain = () => Math.abs(roadU(veh.p[0], veh.p[2])) < 110 && veh.p[2] > Z0 && veh.p[2] < Z1, placeAt = (z) => (!byMain() ? '' : city(z) > 0.6 ? 'Рівне' : village(z) > 0.5 ? villageAt(z)[1] : '');
  const HW = byName['Траса'], GO = [() => { putOn(null, START_Z); }, () => { putOn(null, 772); }, () => { putOn(null, WILD_Z - 415); }, () => { putOn(HW, places.pass - 70); }, () => { putOn(HW, places.high - 30); }, () => { putOn(RALLY.p, RALLY.start - 14); }, () => {}], HINT = [null, 'За кільцем Соборна. У двори ведуть ворота з вивіскою', 'Попереду з\'їзди: ліворуч гора, праворуч озеро', 'Довгий спуск із серпантином. Гальмуй до повороту', 'Асфальт сухий, попереду тунель', 'Коло на час: старт під аркою'];
  const hold1 = (t) => { $('go').disabled = true; $('load').textContent = t; document.body.classList.remove('ready'); }, free1 = () => { $('go').disabled = false; document.body.classList.add('ready'); };
  // Меню показує готову картинку машини (menu/<машина>-<колір>.webp, знімає tools/photo-cars.mjs), а гра тим часом стоїть. Сама модель вантажиться, коли натиснуто «Їхати»
  const imgs = [...$('photo').querySelectorAll('img')], shot = (k) => { const u = `menu/${k}-${tint(k)}.webp`; return u + '?h=' + (ASSETS[u]?.[1] ?? 0); }; let front = 0; $('photo').append(...[...document.querySelectorAll('#splash i')].map((e) => e.cloneNode()));
  const photo = async () => {
    const k = S.carPick ?? carName, u = shot(k); if (u === photo.u) return; photo.u = u; const im = imgs[1 - front]; im.src = u; await im.decode().catch(() => {}); if (photo.u !== u) return;
    im.classList.add('on'); imgs[front].classList.remove('on'); front = 1 - front; const n = CARN.length, i = CARN.indexOf(k); for (const d of [1, n - 1]) new Image().src = shot(CARN[(i + d) % n]); // сусідні машини наперед, щоб гортати без пауз
  };
  // Перший кадр обраної машини малюємо ще під картинкою: матеріали встигають скластися
  const warm = async () => { S.warm = true; dress(); await compile(); tick(0.02); draw(); S.warm = false; dress(); }; // 0.02: щоб фізика зробила крок, бо звук читає з неї колеса
  $('go').onclick = async () => { if (S.loading) return; wake(); if (coarse && !app && screen.can && !screen.on) screen.wide(); // повний екран браузер дозволяє лише одразу після дотику
    if (!S.late) { hold1('Ще мить…'); await late; free1(); }
    const pick = S.carPick; if (pick && pick !== carName) { await setCar(pick); if (carName !== pick) return photo(); hold1('Викочуємо машину…'); await next(); await warm(); free1(); }
    const w = S.newRoute && HINT[S.route]; if (S.newRoute) GO[S.route](); const first = !S.intro, rt = S.route; begin(rt === TOUR); if (first) intro(); if (w) setTimeout(() => toast(w), first ? 4200 : 0); };

  // --- головне меню: усе, що вмикається клавішами, є й тут
  const setCar = async (k) => {
    if (S.loading || k === carName) return; S.loading = true; hold1('Викочуємо машину…');
    try { await useCar(k); carName = k; store.set('car', k); document.body.dataset.car = k; const y = Math.atan2(veh.F[0], veh.F[2]); veh.setSpec(CARS[k]); veh.place(veh.p[0], veh.p[2], y); } catch (e) { console.warn(e); line('Машина не завантажилась'); }
    S.loading = false; free1(); S.carPick = null; syncDeck();
  };
  const setTint = (i) => { store.set('paint.' + (S.carPick ?? carName), i); photo(); if (!S.carPick || S.carPick === carName) car.paint(COLORS[i][1]); };
  const PAUSE = () => (coarse ? 'Пауза' : S.pad ? 'Пауза. Кнопка Menu повертає в гру' : `Пауза. Клавіша ${key('Digit1')} повертає в гру`);
  const line = (t) => { $('line').textContent = t; clearTimeout(line.t); line.t = setTimeout(() => { $('line').textContent = S.started ? PAUSE() : ''; }, 2600); };
  const later = (k, ms, f) => { clearTimeout(later[k]); later[k] = setTimeout(f, ms); };
  const PICK = [['bmw', 'BMW M5 E28'], ['e34', 'BMW M5 E34'], ['audi', 'Audi S4'], ['rs2', 'Audi RS2'], ['s1', 'Quattro S1'], ['a8', 'Audi A8'], ['e39', 'BMW M5 E39'], ['r34', 'Skyline GT-R R34'], ['s22b', 'Impreza 22B'], ['mark2', 'Toyota Mark II'], ['e36', 'BMW M3 E36'], ['p911', 'Porsche 911']].filter(([k]) => !HIDE.includes(k)), CARN = PICK.map((c) => c[0]), QN = ['low', 'medium', 'high']; let qPick = QN.indexOf(QUALITY[qName] ? qName : 'medium');
  // Розгін і найвища швидкість тут ті, які машина справді показує в грі: node tools/test-real.mjs <машина>
  const CARD = { bmw: ['Задній привід, любить ковзати', 286, 6.4, 229], e34: ['Задній привід, важча й швидша за E28', 340, 6.2, 240], audi: ['Повний привід', 265, 5.7, 236], rs2: ['Повний привід, тягне турбіна', 315, 5.8, 242], s1: ['Ралі: чіпка на снігу й у грязюці', 480, 4, 231], a8: ['Бізнес-клас: тримає електроніка, майже не заносить', 310, 6.8, 241], e39: ['Задній привід, вісімка на 400 сил', 400, 5.6, 252], r34: ['Повний привід, у ковзанні везе задом', 280, 5.6, 245], s22b: ['Повний привід, легка й чіпка', 280, 4.8, 241], mark2: ['Задній привід і турбіна: машина для дрифту', 280, 6.6, 237], e36: ['Задній привід, легка й слухняна', 321, 5.9, 246], p911: ['Задній мотор: зад іде маятником', 300, 6, 240] };
  const card = () => { const k = S.carPick ?? carName, [note, hp, a, v] = CARD[k]; if (card.k === k) return; card.k = k; $('cName').textContent = PICK.find((c) => c[0] === k)[1]; $('cNote').textContent = note; $('cSpec').innerHTML = [['Потужність', hp, 'к.с.'], ['0–100 км/год', a.toFixed(1).replace('.', ','), 'с'], ['Найвища швидкість', v, 'км/год']].map(([t, x, u]) => `<div><dt>${t}</dt><dd>${x} <small>${u}</small></dd></div>`).join(''); };
  const nextCar = (d) => { if (S.loading) return; const n = CARN.length; S.carPick = CARN[(CARN.indexOf(S.carPick ?? carName) + d + n) % n]; store.set('car', S.carPick); syncDeck(); photo(); later('car', 900, () => { if (S.carPick && S.carPick !== carName) get(MODELS[S.carPick].url).catch(() => {}); }); }; // файл моделі наперед у кеш, без розпакування
  $('cPrev').onclick = () => nextCar(-1); $('cNext').onclick = () => nextCar(1);
  const press = (k) => () => { actions[k](); syncDeck(); }, pct = (k, name, min, max, step) => ({ name, min, max, step, text: (v) => v + ' %', get: () => Math.round(TUNE[k] * 100), set: (v) => setTune(k, v / 100) });
  const deck = [
    new Choice($('kRoute'), { name: 'Маршрут', options: ['Лісом', 'Містом', 'Горами', 'Серпантин', 'Трасою', 'Ралі', 'Їде сама'], get: () => S.route, set: (v) => { S.route = v; S.newRoute = true; } }, () => syncDeck()),
    new Choice($('cTint'), { name: 'Колір', options: COLORS.map((c) => c[0]), colors: COLORS.map((c) => c[1] == null ? null : '#' + c[1].toString(16).padStart(6, '0')), get: () => tint(S.carPick ?? carName), set: setTint }),
    new Slide($('kVol'), { name: 'Гучність', min: 0, max: 20, text: (v) => v * 5 + ' %', get: () => Math.round(radio.vol * 20), set: (v) => { radio.volume(v / 20); store.set('vol', radio.vol); } }),
  ];
  for (const [title, list] of [
    ['Керування', [
      { name: 'Коробка', options: ['Автомат', 'Ручна'], get: () => (veh.auto ? 0 : 1), set: (v) => { veh.auto = v === 0; } },
      pct('soft', 'Різкість керма', 20, 100, 5), pct('grip', 'Чіпкість', 100, 200, 5), pct('tail', 'Вільна корма', 0, 100, 10),
      { name: 'Стабілізація', key: '4', get: () => veh.assist.esp, toggle: press('Digit4') }, { name: 'Протибуксувальна', key: 'P', get: () => veh.assist.asc, toggle: press('KeyP') },
      { name: 'Повернути заводську фізику', act: () => { for (const k in TUNED) setTune(k, TUNED[k]); syncDeck(); } }, ...(coarse ? [] : [{ name: 'Джойстик: схема й вібрація', act: () => openTab('pPad') }, { name: 'Призначити клавіші', act: () => openTab('pKeys') }])]],
    ['Вигляд', [
      { name: 'Камера', options: CYCLE.map((i) => SHORT[i]), get: () => CYCLE.indexOf(S.cam), set: (v) => { setCam(CYCLE[v]); store.set('cam', S.cam); } },
      // Нова графіка потребує перезапуску
      ...(coarse ? [] : [{ name: 'Графіка', options: ['Проста', 'Середня', 'Висока'], get: () => qPick, set: (v) => { qPick = v; if (QN[v] !== qName) line('Перезапускаю з новою графікою…'); later('q', 900, () => { if (QN[qPick] !== qName) { store.set('q', QN[qPick]); location.reload(); } }); } }]),
      { name: 'Повна карта', key: '8', act: () => actions.Digit8() }, { name: 'Мапа', key: '3', get: () => map.mode > 0, toggle: press('Digit3') }, ...(screen.can ? [{ name: 'На весь екран', key: '2', get: () => screen.on, toggle: press('Digit2') }] : []), { name: 'Світліша ніч', key: 'L', get: () => S.bright && !tod.on, toggle: press('KeyL') }]],
    ['Погода й машина', [
      ...(PHONE ? [] : [{ name: 'Пора доби', options: ['Ніч', 'Захід'], get: () => (tod.on ? 1 : 0), set: (v) => setDay(v === 1) }]),
      { name: 'Погода', options: ['Сама', 'Тихо', 'Сніг', 'Хуга'], get: () => (S.skyAuto ? 0 : S.sky + 1), set: (v) => { S.skyAuto = v === 0; if (v) S.sky = v - 1; } },
      { name: 'Фари', options: ['Вимк.', 'Ближнє', 'Дальнє'], get: () => (!head.on ? 0 : head.isHigh ? 2 : 1), set: (v) => { head.on = v > 0; if (v && head.isHigh !== (v === 2)) { head.toggleHigh(); car.highOn = head.isHigh; } } },
      { name: 'Нахил фар', min: -4, max: 5, text: (v) => (v > 0 ? '+' + v : v < 0 ? '−' + -v : '0'), get: () => head.level, set: (v) => head.setLevel(v) },
      { name: 'Протитуманки', key: 'J', get: () => head.fog, toggle: press('KeyJ') },
      { name: 'Двірники', options: ['Вимк.', 'Звичайно', 'Швидко'], get: () => car.wiper, set: (v) => { car.wiper = v; } },
      { name: 'Світло в салоні', key: 'I', get: () => car.domeOn, toggle: press('KeyI') }, { name: 'Аварійка', key: '6', get: () => car.hazard, toggle: press('Digit6') }, { name: 'Двигун', key: '7', get: () => veh.run || veh.crank > 0, toggle: press('Digit7') }, { name: 'Помити машину', key: '5', act: press('Digit5') }, ...(coarse ? [{ name: 'Повернути машину на дорогу', act: () => { toRoad(); if (S.started) { wake(); menu(false); } } }] : [])]],
    ['Звук', [...[['car', 'Вихлоп', 'volCar'], ['env', 'Середовище', 'volEnv']].map(([k, name, key]) => ({ name, min: 0, max: 150, step: 5, text: (v) => v + ' %', get: () => Math.round(LOUD[k] * 100), set: (v) => { LOUD[k] = v / 100; store.set(key, LOUD[k]); wake(); sound?.volume(k, LOUD[k]); sound?.demo(k); } })),
      { name: 'Без звуку', key: 'N', get: () => muted, toggle: () => silence() }]],
  ]) { const h = document.createElement('h3'); h.textContent = title; $('pSet').append(h); for (const o of list) deck.push(row($('pSet'), o)); }
  // Шторки праворуч: відкрита лише одна, Esc або друге натискання закриває
  const tabs = [...$('tabs').children]; function shut(but) { for (const b of tabs) { const on = b === but; b.setAttribute('aria-expanded', on); $(b.getAttribute('aria-controls')).hidden = !on; } lift(); } for (const b of tabs) b.onclick = () => (b.id === 'tFull' && screen.can ? (screen.on ? screen.toggle() : screen.wide()) : shut(b.getAttribute('aria-expanded') === 'true' ? null : b)); addEventListener('keydown', (e) => { if (e.code === 'Escape' && !S.playing && !big.open) shut(); });
  function openTab(id) { shut(tabs.find((b) => b.getAttribute('aria-controls') === id)); $(id).scrollTop = 0; }

  // --- клавіші: натиснув на клавішу в списку, потім нову на клавіатурі
  const actName = (id) => ACTS.find((a) => a[0] === id)[1], note = (t) => { $('keyNote').textContent = t; }; let cap = null;
  const release = () => { if (!cap) return; cap.b.classList.remove('wait'); cap = null; names(); };
  for (const [title, list] of GROUPS) { const h = document.createElement('h3'); h.textContent = title; $('keyList').append(h);
    for (const [id, name] of list) { if (id === 'KeyO' && !actions.KeyO) continue; const r = document.createElement('div'), s = document.createElement('span'), box = document.createElement('div'); r.className = 'line'; s.textContent = name; r.append(s, box); $('keyList').append(r);
      binds.map[id].forEach((_, i) => { const b = document.createElement('button'), k = document.createElement('span'); b.className = 'key'; k.dataset.k = id + ':' + i; b.append(k); b.title = 'Змінити клавішу: ' + name; b.onclick = () => { release(); cap = { id, i, b }; b.classList.add('wait'); k.textContent = '…'; note(`${name}: натисни нову клавішу. Esc скасовує`); }; box.append(b); }); } }
  addEventListener('keydown', (e) => {
    if (!cap) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; const { id, i, b } = cap;
    if (e.code === 'Escape') { note(''); return release(); } if (!allowed(e.code) || e.ctrlKey || e.metaKey || e.altKey) return note('Цю клавішу тримає браузер. Обери іншу, Esc скасовує');
    const hurt = binds.set(id, i, e.code); release(); b.focus(); note(`${actName(id)}: ${key(id, i)}` + (hurt && (hurt !== 'KeyO' || actions.KeyO) ? `. Вона була зайнята, тож «${actName(hurt)}» тепер ${binds.map[hurt].map(keyName).join(' або ')}` : ''));
  }, true);
  addEventListener('pointerdown', (e) => { if (cap && !cap.b.contains(e.target)) { note(''); release(); } }, true);
  $('keyBack').onclick = () => { release(); binds.reset(); names(); note('Усі клавіші знову початкові'); }; names();

  // --- джойстик
  const padView = new PadView($('padPic'), () => (actions.KeyO ? 'пора доби' : 'погода')), padMenu = new PadMenu($('menu'));
  const buzz = () => { S.buzz = performance.now() + 450; pad.until = 0; pad.shake(0.7, 0.5); };
  deck.push(row($('padSet'), { name: 'Сила вібрації', min: 0, max: 100, step: 10, text: (v) => (v ? v + ' %' : 'Вимк.'), get: () => Math.round(pad.power * 100), set: (v) => { pad.power = v / 100; store.set('rumble', v); buzz(); } }), row($('padSet'), { name: 'Перевірити вібрацію', act: buzz }));
  const padState = () => { const t = !pad.on ? 'Джойстика ще не видно. Під’єднай його до комп’ютера й натисни на ньому будь-яку кнопку.' : pad.canShake ? 'Під’єднано. Натискай кнопки, і вони засвітяться на схемі.' : 'Під’єднано, але цей браузер вібрацію не передає.'; if ($('padState').textContent !== t) $('padState').textContent = t; };
  // Раз на кадр: кнопки, камера правим стіком, хід меню й карти
  function padStep(dt) {
    pad.poll(); if (!pad.on) { if (S.pad) { S.pad = false; document.body.classList.remove('gp'); if (S.playing && !S.tour) { menu(true); line('Джойстик від’єднався'); } } if (!$('pPad').hidden) { padState(); padView.draw(pad); } return; }
    if (pad.used && !S.pad) { S.pad = true; keys.clear(); document.body.classList.add('gp'); }
    if (big.open) { if (pad.lx || pad.ly) big.pan(-pad.lx * 900 * dt, -pad.ly * 900 * dt); const z = pad.rt - pad.lt - pad.ry; if (Math.abs(z) > 0.05) big.zoom(Math.exp(z * 1.8 * dt)); if (pad.hit(PAD.A)) big.center(); if (pad.hit(PAD.Y)) big.whole(); if (pad.hit(PAD.B) || pad.hit(PAD.VIEW) || pad.hit(PAD.MENU)) big.show(false); return; }
    if (S.playing) {
      if (S.tour && S.cam !== FREE && (Math.abs(pad.lx) > 0.3 || pad.rt > 0.2 || pad.lt > 0.2 || pad.hit(PAD.A))) { S.tour = false; toast('Кермо твоє'); }
      for (const b in PAD_ACT) if (pad.hit(+b)) { const a = PAD_ACT[b]; if ((a === 'KeyE' || a === 'KeyQ') && veh.auto) toast('Коробка автоматична. Ручну вмикають у налаштуваннях'); else (actions[a] ?? actions.KeyK)(); if (!S.playing || big.open) return; }
      if (S.cam === FREE) return; const on = pad.rx || pad.ry; // правий стік: озирнутися, відпустив — погляд вертається
      if (on || S.peek) { const k = 1 - Math.exp(-dt * (on ? 9 : 6)), far = S.cam === 2 ? Math.PI : 2.4; S.yaw += (-pad.rx * far - S.yaw) * k; S.pitch += ((S.cam === 2 ? pad.ry * 0.5 : -pad.ry * 0.5) - S.pitch) * k; S.lookT = 0; S.peek = on || Math.abs(S.yaw) + Math.abs(S.pitch) > 0.01; } return;
    }
    const open = document.querySelector('.panel:not([hidden])'); if (!$('pPad').hidden) { padState(); padView.draw(pad); }
    if (cap) { if (pad.hit(PAD.B)) { note(''); release(); } return; }
    if (pad.hit(PAD.MENU)) { if (S.started) menu(false); return; } if (pad.hit(PAD.B)) { if (open) shut(); else if (S.started) menu(false); return; }
    if (!open) { if (pad.hit(PAD.VIEW)) return actions.Digit8(); if (pad.hit(PAD.LB)) nextCar(-1); if (pad.hit(PAD.RB)) nextCar(1); } padMenu.update(dt, pad, $('pPad').hidden);
  }
  for (const n of ['pointermove', 'keydown']) addEventListener(n, () => document.body.classList.remove('gp'));
  // Натиск на джойстику браузер не вважає дозволом на звук. Тож звук оживає з першим клацанням або клавішею
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (S.started && sound && !sound.quiet && sound.c.state !== 'running') sound.resume(); });
  // Сховану вкладку браузер не малює, а звук без цього гудів би далі
  const hidden = (v) => sound?.hide(v); document.addEventListener('visibilitychange', () => hidden(document.hidden)); addEventListener('pagehide', () => hidden(true)); addEventListener('pageshow', () => hidden(document.hidden));
  function syncDeck() { deck.forEach((k) => k.sync()); card(); const g = S.started && !S.newRoute ? 'Далі' : 'Їхати'; if ($('go').textContent !== g) $('go').textContent = g; if (S.started && !S.playing && !$('line').textContent) line(PAUSE()); }
  document.body.dataset.car = carName; document.body.classList.toggle('nofs', !screen.can); document.body.classList.toggle('app', app); if (coarse) document.addEventListener('visibilitychange', () => { if (document.hidden && S.playing) menu(true); }); for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => syncDeck());

  function input(dt) {
    S.horn = held('horn') || (S.pad && pad.down(PAD.LS));
    if (S.tour) { if (!veh.run) ignite(false); veh.wish = veh.held = 0; const i = autopilot(veh, Math.min(safeSpeed(veh, 14), traffic.limit(veh))); if (veh.stuck > 4) toRoad(); S.steer = i.steer; return i; }
    const fly = S.cam === FREE, k = (id) => (held(id, fly ? 1 : undefined) ? 1 : 0); // у вільній камері перші клавіші рухають камеру, а машину ведуть другі (стрілки)
    if (keys.size) S.pad = false;
    if (S.pad && pad.on) { const x = fly ? 0 : -pad.lx, on = fly ? 0 : 1; S.steer = hands(veh, S.steer, x, dt); return { throttle: pad.rt * on, brake: pad.lt * on, handbrake: pad.down(PAD.A) ? on : 0, steer: S.steer, raw: x, analog: true }; }
    // Клавіатура: руки крутять кермо з людською швидкістю; відпущене кермо саме стає за рухом машини (кастер)
    const want = k('left') - k('right') + (fly ? 0 : touch.steer);
    S.steer = hands(veh, S.steer, want, dt);
    const full = !fly && held('floor') ? 1 : 0, gas = k('gas') || (fly ? 0 : touch.thr), br = k('brake') || (fly ? 0 : touch.brk), tk = full ? 0 : tuck(veh, veh.held), top = gas ? (full ? 1 : foot(veh) * (1 - tk)) : 0; // W — газ «ногою», Shift — педаль у підлогу без жалю
    const quick = veh.crank > 0 ? 12 : 1 + 6 * veh.rally.on; S.thr += clamp(top - S.thr, -20 * dt, (full ? 3 : 1.6) * quick * dt); S.brk += clamp((br ? (veh.auto && veh.gear === 0 ? foot(veh) : 1) : 0.3 * tk) - S.brk, -8 * dt, 2.6 * quick * dt); // на ходу педалі слухаються одразу, а поки крутить стартер, лічиться й найкоротший натиск
    // Задній хід у автоматі теж плавний
    return { throttle: S.thr, brake: S.brk, handbrake: +held('hand') || touch.hand, steer: S.steer, raw: want };
  }

  const eye = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), inv = new THREE.Matrix4(), ahead = new THREE.Vector3(), across = new THREE.Vector3(), under = Array.from({ length: 4 }, () => new THREE.Vector3()), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), chase = new THREE.Vector3(); let chaseInit = false;
  function camera(dt) {
    const sp = Math.hypot(veh.v[0], veh.v[2]);
    car.root.updateMatrixWorld(true);
    S.lookT = (S.lookT ?? 9) + dt; if (!drag && S.playing && sp > 3 && S.lookT > (S.cam === 2 ? 2.5 : 0)) { S.yaw *= Math.exp(-dt * 1.6); S.pitch *= Math.exp(-dt * 1.6); }
    if (view() === SHOW) return showCam(dt);
    if (S.cam === 0) {
      const a = veh.acc, d = (v) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; tmp.set(clamp(-d(veh.R) * 0.011, -0.07, 0.07), clamp(-d(veh.U) * 0.006, -0.045, 0.045), clamp(-d(veh.F) * 0.012, -0.05, 0.11)); S.sway.lerp(tmp, 1 - Math.exp(-dt * 6));
      S.nod = lerp(S.nod ?? 0, clamp(d(veh.F) * 0.0045, -0.075, 0.03), 1 - Math.exp(-dt * 6)); const j = smooth(6, 30, sp) * 0.0022 + Math.min(0.012, veh.plow * 0.005), n = S.t * 31; S.sway.x += Math.sin(n * 1.3) * j * 0.5; S.sway.y += Math.sin(n) * Math.sin(n * 0.37) * j;
      const lat = veh.v[0] * veh.R[0] + veh.v[2] * veh.R[2], beta = sp > 3 && veh.speed > 1 ? clamp(Math.atan2(lat, veh.speed), -0.8, 0.8) : 0; S.look = lerp(S.look, clamp(beta * 0.55 + veh.steer * 0.18, -0.5, 0.5), 1 - Math.exp(-dt * 4));
      eye.copy(car.eye).add(S.sway); car.mount.localToWorld(eye); cam.position.copy(eye);
      e1.set(S.pitch - S.nod + car.cfg.pitch, Math.PI + S.yaw + S.look, 0); cam.quaternion.copy(car.root.quaternion).multiply(q1.setFromEuler(e1)); cam.fov = (cam.aspect < 0.8 ? 78 : 60) + 7 * smooth(12, 34, sp); chaseInit = false;
    } else {
      const fly = S.cam === 3, z = veh.p[2]; let la = 22;
      if (S.cam === FREE) return freeCam(dt);
      if (fly) { const N = roads(veh.p[0], veh.p[2]), k0 = N.n ? N.c[0] : null, w = !k0 || k0.e > 4 ? Math.atan2(veh.F[0], veh.F[2]) : k0.p ? onPath(k0.p, k0.s, 0).yaw : Math.atan(roadDX(z)), y = Math.cos(w - Math.atan2(veh.F[0], veh.F[2])) < 0 ? w + Math.PI : w; if (!chaseInit) S.fy = y; S.fy += Math.atan2(Math.sin(y - S.fy), Math.cos(y - S.fy)) * (1 - Math.exp(-dt * 2.2)); const a = Math.sin(S.fy), b = Math.cos(S.fy), up = k0?.p?.tun[k0.i] ? 4.6 : 7.5; chase.set(veh.p[0] - a * 10 + b, 0, veh.p[2] - b * 10 - a); chase.y = Math.max(veh.p[1], height(chase.x, chase.z)) + up; if (!chaseInit || cam.position.distanceTo(chase) > 40) cam.position.copy(chase); else cam.position.lerp(chase, 1 - Math.exp(-dt * 4)); tmp.set(veh.p[0] + a * la, veh.p[1] - 0.4, veh.p[2] + b * la); } else {
        // Згладжуємо лише напрям і висоту, а відстань тримаємо: на швидкості машина не тікає з кадру
        const go = veh.speed > 2, vx = go ? veh.v[0] / sp : veh.F[0], vz = go ? veh.v[2] / sp : veh.F[2], h = Math.atan2(lerp(veh.F[0], vx, 0.4), lerp(veh.F[2], vz, 0.4)); if (!chaseInit) { S.head = h; S.lift = veh.p[1]; }
        S.head += Math.atan2(Math.sin(h - S.head), Math.cos(h - S.head)) * (1 - Math.exp(-dt * 4.5)); S.lift += (veh.p[1] - S.lift) * (1 - Math.exp(-dt * 9));
        const a = S.head + S.yaw, el = clamp(0.2 - S.pitch, -0.08, 1.3), D = S.dist * (1 + 0.12 * smooth(10, 34, sp)), dx = Math.sin(a), dz = Math.cos(a); cam.position.set(veh.p[0] - dx * D * Math.cos(el), S.lift + 0.35 + D * Math.sin(el), veh.p[2] - dz * D * Math.cos(el));
        S.floor = lerp(chaseInit ? S.floor : 0, Math.max(0, height(cam.position.x, cam.position.z) + 0.55 - cam.position.y), chaseInit ? 1 - Math.exp(-dt * 12) : 1); cam.position.y += S.floor;
        la = 2.6 * Math.max(0, Math.cos(S.yaw)) * Math.cos(el); tmp.set(veh.p[0] + dx * la, S.lift + 0.45, veh.p[2] + dz * la);
      }
      if (S.near?.p) keepIn(S.near, cam.position); chaseInit = true; cam.lookAt(tmp); cam.fov = (cam.aspect < 0.8 ? 68 : 55) + (fly ? 0 : 9 * smooth(12, 34, sp));
    }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  // Меню: повільний обліт машини; кадр зсунуто, щоб вона стояла поруч із вибором, а не під ним
  function showCam(dt) {
    S.spin = (S.spin ?? 0) + dt; const a = Math.atan2(veh.F[0], veh.F[2]) + 0.72 + 0.3 * Math.sin(S.spin * 0.11) + S.yaw, el = clamp(0.13 - S.pitch, 0.03, 0.9), D = (cam.aspect < 0.8 ? 8.4 : 6.4) * Math.cos(el);
    const x = veh.p[0] + Math.sin(a) * D, z = veh.p[2] + Math.cos(a) * D; cam.position.set(x, Math.max(height(x, z) + 0.45, veh.p[1] + 0.35 + Math.sin(el) * 6.4), z);
    cam.lookAt(tmp.set(veh.p[0], veh.p[1] + 0.12, veh.p[2])); cam.fov = 40; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); chaseInit = false;
  }
  // Вільна камера: літає навколо машини, не далі, ніж є насипаний світ
  function freeCam(dt) {
    const k = (id) => (S.playing && held(id, 0) ? 1 : 0), g = S.playing && S.pad ? pad : null; if (g) { free.yaw -= g.rx * 2.2 * dt; free.pitch = clamp(free.pitch - g.ry * 1.6 * dt, -1.5, 1.5); }
    const f = k('gas') - k('brake') + (S.playing ? touch.thr - touch.brk : 0) - (g?.ly ?? 0), r = k('right') - k('left') - (S.playing ? touch.steer : 0) + (g?.lx ?? 0), up = k('KeyE') - k('KeyQ') + (g ? g.rt - g.lt : 0), v = free.speed * (k('floor') || g?.down(PAD.A) ? 3 : 1), cp = Math.cos(free.pitch), sy = Math.sin(free.yaw), cy = Math.cos(free.yaw);
    tmp.set(-sy * cp * f + cy * r, Math.sin(free.pitch) * f + up, -cy * cp * f - sy * r); if (tmp.lengthSq() > 1) tmp.normalize(); free.v.lerp(tmp.multiplyScalar(v), 1 - Math.exp(-dt * 7)); const p = free.p.addScaledVector(free.v, dt);
    { const dx = p.x - veh.p[0], dz = p.z - veh.p[2], d = Math.hypot(dx, dz); if (d > 110) { p.x = veh.p[0] + dx / d * 110; p.z = veh.p[2] + dz / d * 110; } } const y0 = height(p.x, p.z); p.y = clamp(p.y, y0 + 0.35, y0 + 40);
    cam.position.copy(p); cam.quaternion.setFromEuler(e1.set(free.pitch, free.yaw, 0)); cam.fov = cam.aspect < 0.8 ? 70 : 58; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  // Нова роздільність стирає полотно. Тож лише просимо її тут, а міняємо на початку кадру, перед малюванням: інакше на мить видно чорний екран
  const resize = () => { S.fit = true; };
  function fit() { S.fit = false; const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio || 1, 2) * (Q.scale > 1 ? 1 : Q.scale), pr = coarse ? Math.min(devicePixelRatio || 1, Q.scale) : Math.min(r, Q.scale > 1 ? 1.5 : 1.25); renderer.setPixelRatio(pr * S.dyn); renderer.setSize(w, h, false); post.size(Math.max(2, Math.floor(w * pr * S.dyn)), Math.max(2, Math.floor(h * pr * S.dyn))); cam.aspect = w / h; lift(); }
  function lift() { const w = innerWidth, h = innerHeight, open = document.querySelector('.panel:not([hidden])'); if (S.playing) cam.clearViewOffset(); else if (w < 761 && w <= h) cam.setViewOffset(w, h, 0, h * 0.2, w, h); else cam.setViewOffset(w, h, open ? w * 0.16 : 0, h * 0.13, w, h); }
  tod.set(store.get('dusk', '0') === '1', true); // пору доби браузер пам'ятає
  await useCar(carName); { const c = +store.get('cam', 0); setCam([2, 3].includes(c) ? c : 0); } S.dyn = 1; fit(); addEventListener('resize', resize); addEventListener('orientationchange', () => { for (const t of [150, 600]) setTimeout(resize, t); }); // iPhone повідомляє новий розмір із запізненням

  let acc = 0; const H = 1 / 120, O = {};
  // Стінки дороги поруч: тунель, розділювач, відбійники. Для фізики це рівні площини
  function fences() { const n = rails(veh.p[0], veh.p[2], veh.planes); S.near = n && { ...n }; }
  // Ралійне коло на час: рахується, якщо проїхав усе коло, а не розвернувся під аркою
  const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
  function lap(dt) { const n = S.near, L = S.lap; if (!n || n.p !== RALLY.p || n.e > 12 || S.tour) { if (L && (L.out += dt) > 8) S.lap = null; return; } const len = RALLY.p.len, q = ((n.s - RALLY.start) % len + len) % len; if (!L) { S.lap = { q, t: null, far: 0, out: 0 }; return; } L.out = 0; if (L.t !== null) L.t += dt; let d = q - L.q; if (d < -len / 2) { if (L.t !== null && L.far > len * 0.9) { const best = +store.get('lap', 0), rec = !best || L.t < best; if (rec) store.set('lap', L.t.toFixed(2)); toast(`Коло ${clock(L.t)}${rec ? ', рекорд!' : `, найкраще ${clock(best)}`}`); } else toast('Коло пішло!'); L.t = 0; L.far = 0; } else if (d < 60) L.far = Math.max(L.far, q); L.q = q; }
  function tick(dt) {
    S.t += dt; S.dt = dt; tod.step(dt); acc = Math.min(acc + dt, 0.1);
    gather(); fences(); while (acc >= H) { const z0 = veh.p[2], x0 = veh.p[0]; veh.update(H, input(H)); S.odo += Math.hypot(veh.p[0] - x0, veh.p[2] - z0); acc -= H; }
    if (![...veh.p, ...veh.v].every(Number.isFinite)) { clearTraces(); veh.reset(START_Z); }
    { const p = pops.update(dt, veh); if (p.flame) { spray.flame(veh, p.flame); S.fire = 1; } if (p.puff) spray.puff(veh, p.puff); car.fire = S.fire = Math.max(0, (S.fire ?? 0) - dt * 9); engLamp(); }
    if (S.playing && !S.tour && !veh.run) { // мотор мовчить: газ заводить його сам, а кнопку час від часу нагадуємо
      const gas = veh.gasWish > 0.1; if (gas && !S.gasWas) ignite(); S.gasWas = gas; if (veh.dabs) S.dabbed = true; else if (veh.late && veh.crank > 0 && !S.dabbed && veh.crankAll - veh.crank > 0.9 && S.dabFor !== veh.crankAll) { S.dabFor = veh.crankAll; toast('Важко заводиться: підгазовуй, тисни газ короткими натисками'); } if (veh.crank <= 0 && (S.off = (S.off ?? 1.2) - dt) < 0) { S.off = 9; toast(coarse ? 'Торкнись значка двигуна, щоб завести мотор' : S.pad ? 'Двигун заводить хрестовина вниз або газ' : `Клавіша ${key('Digit7')} заводить двигун`); }
    } else S.off = 0.8;
    // Засіли в заметі: підказуємо й показуємо, наскільки вже розгойдали
    if (S.playing && !S.tour) {
      const sp = Math.hypot(veh.v[0], veh.v[2]); S.bog = veh.bogged && sp < 0.7 && veh.gasWish > 0.1 ? (S.bog ?? 0) + dt : Math.max(0, (S.bog ?? 0) - dt * 0.5);
      if (S.bog > 2 && !S.told) { S.told = true; if (!veh.swings) toast(coarse ? 'Засіли! Розгойдуй: гальмо, потім газ, кілька разів' : S.pad ? 'Засіли! Розгойдуй: LT, потім RT, і так кілька разів' : `Засіли! Розгойдуй: ${key('brake', +(S.cam === FREE))}, потім ${key('gas', +(S.cam === FREE))}, і так кілька разів`); }
      if (veh.swings !== S.sw) { S.sw = veh.swings; if (S.sw && veh.rock > 0.2) { const n = Math.min(5, Math.ceil(veh.rock * 4.2)); S.rocked = true; toast('Розгойдуємо ' + '■'.repeat(n) + '□'.repeat(5 - n)); } }
      if (sp > 3) { if (S.rocked && S.told) toast('Виїхали!'); S.told = S.rocked = false; }
    }
    if (veh.U[1] < 0.2 && S.tour) toRoad();
    { surface(veh.p[0], veh.p[2], O); if (O.own === undefined || O.e > (O.own ? 43 : edge(veh.p[2]) - 4)) { toRoad(); toast('Далі непролазні хащі, повертаємо'); } } lap(dt);
    if (veh.jump) { const j = veh.jump; veh.jump = null; if (S.playing && j.d > 2.5) { const best = +store.get('jump', 0), rec = j.d > best; if (rec) store.set('jump', j.d.toFixed(1)); toast(`Стрибок ${j.d.toFixed(1).replace('.', ',')} м${rec ? ', рекорд!' : ''}`); } }
    if (S.playing && S.intro && !$('titles').className) { const n = placeAt(veh.p[2]); if (n !== S.seen) { S.seen = n; if (n) titles.show([{ t: n, k: 'big' }, { t: n === 'Рівне' ? 'Обласний центр' : 'Село, Рівненська область', k: 'place' }], { hold: 2200, cps: 18 }); } }
    look(false); if ((S.treads += dt) > 0.045) { S.treads = 0; if (Math.abs(veh.speed) > 0.1) world.imprint(veh.p[0], veh.p[2]); S.turn = (S.turn ?? 0) + 1; const L = traffic.cars.filter((c) => c.trod && Math.hypot(c.p[0] - veh.p[0], c.p[2] - veh.p[2]) < 60); if (L.length) { const c = L[S.turn % L.length]; c.trod = false; world.imprint(c.p[0], c.p[2], 2.6); } }
    world.patch.update(world.chunks, veh.p[0], veh.p[2], veh.v[0], veh.v[2], dt, 1.3, S.warm);
    if ((S.old = (S.old ?? 0) + dt) > 20) { S.old = 0; forget(veh.p[0], veh.p[2]); }
    if (S.playing || S.warm) traffic.update(dt, veh, head.on && head.isHigh, sound, performance.now() / 1000 % 1000);
    if (S.skyAuto && S.playing && (S.skyT -= dt) < 0) { S.skyT = 110 + Math.random() * 120; setSky(S.sky === 1 ? (Math.random() < 0.6 ? 2 : 0) : 1); }
    const A = S.air, W = SKIES[S.sky], ak = 1 - Math.exp(-dt * 0.45); for (const n of ['snow', 'wind', 'fog']) A[n] += (W[n] - A[n]) * ak;
    // У місті сніг рідший, ніж у лісі: фари й вивіски мають пробивати вулицю. Хуртовину на повну лишаємо тому, хто вибрав її сам
    const town = S.town = lerp(S.town ?? 0, byMain() ? Math.max(city(veh.p[2]), city(veh.p[2] + 45)) : 0, 1 - Math.exp(-dt * 0.8)), own = !S.skyAuto && S.sky === 2, cap = (v, m) => lerp(v, Math.min(v, m), town), air = tod.weather({ snow: cap(A.snow, own ? 0.7 : 0.38), wind: cap(A.wind, own ? 2.6 : 1.3), fog: cap(A.fog, own ? 1.7 : 0.9) }, own);
    const nr = S.near, tun = S.tun = lerp(S.tun ?? 0, nr?.p.tun[nr.i] ? 1 : 0, 1 - Math.exp(-dt * 5)), hwy = S.hwy = lerp(S.hwy ?? 0, nr && nr.p.dry[nr.i] > 0.5 && nr.e < 30 ? 1 : 0, 1 - Math.exp(-dt * 0.9)); // тунель без снігу, над трасою світліше й прозоріше
    const su = world.snow.userData; su.uT.value = S.t % 1000; su.uBlow.value = clamp((air.wind - 0.6) / 3, 0.12, 1); car.weather(dt, veh, air.snow);
    car.update(dt, S.t, veh, head.on); camera(dt);
    CLEAR.uEye.value.copy(cam.position); CLEAR.uAim.value.set(veh.p[0], veh.p[1] + 0.3, veh.p[2]); if (view() === 0 || CLEAR.uAim.value.distanceTo(cam.position) > 22) cam.getWorldDirection(CLEAR.uAim.value).multiplyScalar(0.01).add(cam.position);
    POOL.value.set(veh.p[0] + veh.F[0] * 8, veh.p[2] + veh.F[2] * 8);
    const L = world.lamps.map((l) => [Math.hypot(l.x - veh.p[0] - veh.F[0] * 8, l.z - veh.p[2] - veh.F[2] * 8), l]).sort((a, b) => a[0] - b[0]); const nr0 = S.near?.p?.tun ? S.near : null, q0 = nr0 && onPath(nr0.p, nr0.s), tl = S.tl ??= [], deep = nr0 ? lampsNear(nr0, (veh.p[0] - q0.x) * q0.nx + (veh.p[2] - q0.z) * q0.nz, tl) : (tl.length = 0); // у тунелі світять його лампи: три найближчі
    pool.forEach((p, i) => { const q = tl[i], l = L[i - tl.length]?.[1]; p.decay = q ? 2 : 1.8; if (q) { p.position.set(q.x, q.y, q.z); p.color.setRGB(1, 0.72, 0.4); p.intensity = TUBE * q.k; } else if (l) { p.position.set(l.x, l.y - 0.15, l.z); p.color.setRGB(...lampTint(l)); p.intensity = (l.sod ? 170 : l.lone ? 240 : l.fire ? 95 * world.wilds.flick : l.tree ? 60 : 42) * (1 - smooth(l.sod ? 32 : 70, l.sod ? 48 : 110, L[i - tl.length][0])) * (1 - deep); } else p.intensity = 0; });
    { const near = world.lamps.filter((l) => !l.tree).map((l) => [Math.hypot(l.x - cam.position.x, l.z - cam.position.z) - (l.lone ? 25 : 0), l]).sort((a, b) => a[0] - b[0]), u = post.vol.uniforms; // сяйво в сніговому повітрі
      u.uLampP.value.forEach((v, i) => { const [d, l] = near[i] ?? []; if (!l) { v.w = 0; return; } v.set(l.x, l.y - 0.1, l.z, (l.sod ? 0.55 : l.fire ? 0.5 * world.wilds.flick : 1) * (1 - smooth(110, 170, d))); u.uLampC.value[i].set(...lampTint(l)); });
      const F = post.fin.uniforms, fl = F.uFl.value, fc = F.uFlC.value; u.uLampP.value.forEach((v, i) => { fl[i].copy(v); fc[i].copy(u.uLampC.value[i]); });
      const on = traffic.beams(cam.position); for (let i = 0; i < 4; i++) { const b = on[i]; fl[6 + i].set(b?.[0] ?? 0, b?.[1] ?? 0, b?.[2] ?? 0, b ? 0.9 * b[3] : 0); fc[6 + i].set(1, 0.78, 0.5); } u.uAir.value = 0.15 * (0.45 + 0.55 * Math.min(2, air.fog)) * (1 - 0.5 * hwy); }
    head.update(S.t, dt); cam.getWorldDirection(fwd); inv.copy(car.mount.matrixWorld).invert();
    fall.mesh.geometry.instanceCount = Math.floor(Q.snow * air.snow * (1 - tun) * (1 - 0.45 * hwy)); fall.wind.set(0.9 + 2.3 * (air.wind - 1), -1.35 - 0.25 * (air.wind - 1), -0.5 - 2.0 * (air.wind - 1)); fall.m.uniforms.uBig.value = 1; post.vol.uniforms.uDens.value = tod.k > 0.98 ? 0 : (1 - tod.k) * 0.0016 * (0.6 + 0.4 * Math.min(2, air.fog)) * (head.fog ? 0.85 : 1);
    { // Де під машиною земля: усе нижче за кузов розмивається від руху разом із дорогою, а сама машина лишається чіткою
      const F = post.fin.uniforms, W = veh.wheels.map((w, i) => { const [x, , z] = w.contact ? [w.cx, 0, w.cz] : veh.toWorld(w.x, 0, w.z); return under[i].set(x, w.contact ? w.cy : height(x, z), z).applyMatrix4(inv); }), mid = (o, a, b) => o.addVectors(W[a], W[b]).multiplyScalar(0.5);
      mid(ahead, 0, 1).sub(mid(tmp, 2, 3)); mid(across, 0, 2).sub(mid(tmp, 1, 3)); across.cross(ahead).normalize(); if (across.y < 0) across.negate(); const d = W.reduce((s, p) => s + across.dot(p) / 4, 0);
      F.uLay.value.set(across.x, across.y, across.z, d); F.uLow.value = 0.05 + Math.min(0.08, veh.wheels.reduce((s, w) => s + (w.depth || 0) / 4, 0)); F.uCar.value.copy(inv); F.uHalf.value.set(1.05, 1.5, (veh.spec.half?.[1] ?? 2.2) + 0.45); }
    fall.lamps(pool);
    shelter(inv, car.room, view() === 0); fall.update(dt, S.t, cam.position, fwd, veh.v, renderer.domElement.height * 0.9); spray.m.uniforms.uPx.value = fall.m.uniforms.uPx.value;
    car.tail.getWorldPosition(spray.m.uniforms.uTail.value); spray.m.uniforms.uTailR.value.set(veh.R[0], veh.R[1], veh.R[2]).multiplyScalar(car.tail.decay); spray.m.uniforms.uTailC.value.copy(car.tail.color).multiplyScalar(0.018); spray.m.uniforms.uClear.value.set(view() < 2 ? 0.35 : 2.2, view() < 2 ? 1.5 : S.dist + 0.8, 1); spray.m.uniforms.uChip.value.set(view() === 0 ? 1 : 0.35, view() === 0 ? 2.4 : 1); spray.pipes = car.cfg?.pipes ?? spray.pipes; spray.update(dt, veh, pool, S.t);
    tod.apply({ veh, air, hwy, tun, town, bright: S.bright, t: S.t, cave: smooth(10, 90, depthIn(nr0)) });
    if (sound && !sound.quiet && (S.hear = (S.hear ?? 1) + dt) > 0.15) { S.hear = 0; const m = cam.matrixWorld.elements, q = Math.hypot(m[0], m[2]) || 1; S.place = hear(world.chunks.values(), cam.position.x, cam.position.z, m[0] / q, m[2] / q, S.near); } // що довкола: ліс, будинки, тунель
    sound?.update(veh, view() === 0, car.ph, car.wiper, { playing: S.playing, place: S.place, wind: air.wind, horn: S.horn && S.playing, flash: car.flash, pops });
    crowd(); map.draw(S.playing ? dt : 0, veh, traffic.cars, S.t, lampColor()); if (sound) radio.update(S.cam === 0, S.playing, sound.muted);
    { const r = Math.round(clamp(veh.rpm / veh.spec.redline, 0, 1) * 75); if (S.playing && r !== S.tach) { S.tach = r; $('rpm').style.strokeDasharray = `${r} 100`; if (S.hot !== r > 66) $('hud').classList.toggle('hot', S.hot = r > 66); } }
    if ((S.hud += dt) > 0.12) { S.hud = 0; const w = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; w('speed', String(Math.round(Math.abs(veh.speed) * 3.6))); w('gear', veh.gear === 0 ? 'R' : veh.gear === 1 ? 'N' : String(veh.gear - 1)); if (S.lap?.t != null) w('now', 'Коло ' + clock(S.lap.t)); else if (!radio.on) w('now', S.tour ? 'Машина їде сама' : ''); if (!S.playing) syncDeck(); }
  }
  const lampTint = (l) => (l.cool ? [0.72, 0.85, 1.05] : l.tree ? [1, 0.55, 0.45] : l.fire ? [1, 0.42, 0.12] : [1, 0.55, 0.2]);
  const lampColor = () => (S.lampFor === document.body.dataset.car ? S.lamp : (S.lampFor = document.body.dataset.car, S.lamp = getComputedStyle(document.body).getPropertyValue('--lamp').trim()));
  // Чужі машини й світні точки збираємо щокадру в кілька спільних сіток
  function crowd() {
    fleet.begin(cam.position); glows.begin(); traffic.draw(fleet, glows, cam.position, S.t); for (const c of world.chunks.values()) { for (const o of c.parked ?? []) fleet.add(o.free ? { ...o, pit: (o.pit ?? 0) + (o.sp ?? 0), rol: (o.rol ?? 0) + (o.sr ?? 0) } : o); if (c.beacon && world.wilds.on) glows.add(...c.beacon, 6, 0.25, 0.12, 3.2); }
    for (const l of world.lamps) { const D = Math.hypot(l.x - veh.p[0], l.z - veh.p[2]); if (D > (l.dbl ? 330 : 190)) continue; if (l.dbl) { for (const e of [-1, 1]) glows.add(l.x + l.dbl[0] * e, l.y, l.z + l.dbl[1] * e, 2.1, 1.15, 0.4, 3); continue; } if (l.fire) glows.add(l.x, l.y - 0.4, l.z, 3 * world.wilds.flick, 1.15 * world.wilds.flick, 0.25, 3.4); else if (l.lone || !l.sod && !l.tree && !l.warm) glows.add(l.x, l.y - 0.1, l.z, ...(l.cool ? [1.5, 1.8, 2.3] : [2.1, 1.1, 0.36]), 3.4); else if (l.sod) glows.add(l.x, l.y - 0.1, l.z, 1.9, 0.92, 0.26, 3.6 * (0.6 + 0.4 * (S.town ?? 0))); }
    if (view() > 1 && head.on) for (const [e, l] of head.lamps.entries()) { if (car.beamAt) tmp.set(car.beamAt[0] * (e ? -1 : 1), car.beamAt[1], car.beamAt[2]).applyMatrix4(car.mount.matrixWorld); else tmp.set(head.pos[0] * (e ? -1 : 1), head.pos[1], head.pos[2]).applyMatrix4(car.mount.matrixWorld); const dx = cam.position.x - tmp.x, dy = cam.position.y - tmp.y, dz = cam.position.z - tmp.z, d = Math.hypot(dx, dy, dz), f = Math.max(0, (dx * veh.F[0] + dy * veh.F[1] + dz * veh.F[2]) / d), I = f ** 4 * (head.isHigh ? 1.7 : 1); if (f > 0) glows.add(tmp.x, tmp.y, tmp.z, 0.5 + 5 * I, 0.31 + 3.1 * I, 0.14 + 1.3 * I, 0.45 + 1.3 * I * Math.min(1, d / 15)); }
    if (view() > 1 && car.rear) for (const e of [1, -1]) for (const [at, k, r, g, b] of [[car.rear.tail, 1 + 2 * car.stop, 1, 0.045, 0.02], [car.rear.rev, veh.gear === 0 ? 1.5 : 0, 1, 0.68, 0.32]]) { // сяйво навколо скла задніх ліхтарів
      if (!k) continue; tmp.set(at[0] * e, at[1], at[2] - 0.03).applyMatrix4(car.mount.matrixWorld); const dx = cam.position.x - tmp.x, dy = cam.position.y - tmp.y, dz = cam.position.z - tmp.z, d = Math.hypot(dx, dy, dz) || 1, f = -(dx * veh.F[0] + dy * veh.F[1] + dz * veh.F[2]) / d; if (f > 0.02) glows.add(tmp.x, tmp.y, tmp.z, r * k * f, g * k * f, b * k * f, 0.7 + 0.12 * k); }
    if (car.turnU.uTurn.value > 0.02 && view() > 1) for (const s of [1, -1]) for (const e of [1, -1]) { // сяйво поворотів: видно з того боку, куди світить лампа
      const b = car.cfg.turn[s > 0 ? 0 : 1], h = car.turnAt[s > 0 ? 0 : 1]; tmp.set((b[0] + b[1]) / 2 * e, (b[2] + b[3]) / 2, h).applyMatrix4(car.mount.matrixWorld); const dx = cam.position.x - tmp.x, dy = cam.position.y - tmp.y, dz = cam.position.z - tmp.z, d = Math.hypot(dx, dy, dz) || 1, f = s * (dx * veh.F[0] + dy * veh.F[1] + dz * veh.F[2]) / d, side = -e * (dx * veh.R[0] + dy * veh.R[1] + dz * veh.R[2]) / d, I = Math.max(0, f + 0.35 * Math.max(0, side)) * car.turnU.uTurn.value;
      if (I > 0.02) glows.add(tmp.x, tmp.y, tmp.z, 2.6 * I, 0.8 * I, 0.05 * I, 0.8); }
    fleet.end(); glows.end(renderer.domElement.height, cam.fov, fog.density);
  }
  // Панорама для відблисків: без сніжинок і куряви, далечінь силуетами, вогники завбільшки з саму панораму
  const panorama = (fn) => { const u = glows.m.uniforms.uS, h = u.value, a = fall.mesh.visible; world.mirror(true); fleet.simple(true); fall.mesh.visible = spray.mesh.visible = false; u.value = Q.live / 2; fn(); u.value = h; fall.mesh.visible = a; spray.mesh.visible = true; world.mirror(false); fleet.simple(false); };
  let frame = 0, turn = 0;
  // Телефон: кадр малює щось одне додаткове по черзі: тіні, відблиски чи дзеркала. Тіні нерухомі відносно світу, тож пропущений кадр не видно
  if (coarse) renderer.shadowMap.autoUpdate = false;
  const draw = () => { const odd = coarse && turn++ % 2 === 1; if (coarse ? view() === 0 && turn % 4 === 2 : view() === 0 && frame++ % 2 === 0) { const c = spray.m.uniforms.uClear.value, k = spray.m.uniforms.uChip.value, was = [c.x, c.y, c.z], near = [k.x, k.y]; c.set(4, 14, 0.22); k.set(3, 8); world.mirror(true); car.renderMirror(renderer, scene); world.mirror(false); c.set(...was); k.set(...near); } if (coarse && view() > 1 && LIVE.uLive.value && !odd) { /* відблиски лишаються з минулого кадру */ } else if (view() > 1 && Q.live) live.update(scene, tmp.set(0, 1.0, 0).applyMatrix4(car.mount.matrixWorld), veh.p[1] - veh.spec.cg, panorama); else LIVE.uLive.value = 0; if (coarse) renderer.shadowMap.needsUpdate = !odd; post.render(scene, cam, S.t, S.dt); };
  window.__game = { binds, pad, big, feel, padStep, titles, intro, traffic, fleet, glows, map, putOn, look, traffic, GO, setCar, setTint, toRoad, actions, radio, setSky, get sound() { return sound; }, C: CARS, S, veh, car, cam, scene, world, tick, draw, head, post, setCam, useCar, renderer, menu, begin, resize: fit, sky, tod };
  // Показуємо відеокарті місто, селище й зустрічну до старту, щоб матеріали не готувалися посеред їзди
  // Матеріали складаються всі разом (compileAsync), а не по одному на кадр
  const compile = (o = scene, to = null) => Promise.race([renderer.compileAsync(o, cam, to), new Promise((r) => setTimeout(r, 15000))]).catch(console.warn);
  { let k = 0; const cut = []; S.warm = true; world.q = { ...Q, ahead: 2, behind: 1 }; const q0 = [...veh.p], y0 = Math.atan2(veh.F[0], veh.F[2]); for (const [r, z] of [[null, 1480], [null, 420], [null, WILD_Z - 60], [HW, places.tunnel + 280], [RALLY.p, RALLY.start - 10]]) { const p = pose(r, z, 1); veh.place(p.x, p.z, p.yaw); world.update(p.x, p.z, true, Math.sin(p.yaw), Math.cos(p.yaw)); scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; cut.push(o); } }); await compile(); tick(0.001); draw(); splash(72 + 5 * ++k); await next(); } veh.place(q0[0], q0[2], y0); world.q = Q; world.want = null; S.warm = false; dress(); for (const o of cut) o.frustumCulled = true; look(true); await compile(); }
  if (!window.__still) await Promise.all([warm(), Promise.race([photo(), new Promise((r) => setTimeout(r, 5000))])]); // меню відкривається одразу готовим
  const late = Promise.all([walls, fleet.load((g) => compile(g, scene))]).catch(console.warn).then(() => { S.late = true; });
  free1(); syncDeck(); splash(100); if (window.__still) { await late; return; }
  let last = performance.now(), slow = 0, n = 0, calm = 0, tries = 0, skip = 0;
  renderer.setAnimationLoop((now) => {
    // На екранах 120 Гц малюємо кожен другий кадр: рівні 60 кращі за рвані 120, і Mac не гріється
    if (now - last < 1000 / 75) return;
    const gap = (now - last) / 1000, dt = Math.min(0.1, gap); last = now;
    padStep(dt); if (S.fit) { fit(); if (!S.playing || big.open) draw(); } if (big.open) big.draw();
    if (!S.playing || big.open) { if (now > (S.buzz ?? 0)) pad.shake(0, 0); feel.clear(); if ((S.idle = (S.idle ?? 0) + dt) > 0.15) { S.idle = 0; syncDeck(); if (sound) { sound.hush(); radio.update(S.cam === 0, false, sound.muted); } } slow = n = 0; return; } // у меню 3D стоїть
    tick(dt); draw(); if (S.pad && !S.tour) pad.shake(...feel.update(dt, veh)); else pad.shake(0, 0);
    if (!S.playing || !document.hasFocus() || gap > 0.25) { slow = n = 0; return; }
    slow += dt; if (++n < 60) return; const f = slow / n; n = slow = 0; if (skip-- > 0) return;
    // Не встигає: трохи менша роздільність. Є запас кілька секунд поспіль: пробуємо повернути
    const set = (v) => { S.dyn = v; skip = 1; calm = 0; resize(); };
    // Телефон: різкість не чіпаємо, якщо від меншої роздільності швидше не стало (режим економії тримає 30 кадрів, або гальмує не відеочип)
    if (coarse) {
      const was = S.was; S.was = null; if (was && f > was.f * 0.93) { S.wait = S.hold = (S.hold ?? 12) * 2; return set(was.dyn); } if (S.wait > 0) { S.wait--; return; }
      if (f > 1 / 50 && S.dyn > 0.76) { S.was = { dyn: S.dyn, f }; set(Math.max(0.75, S.dyn * 0.88)); } else if (f < 1 / 57 && S.dyn < 1 && ++calm > 15 && tries < 2) { tries++; set(Math.min(1, S.dyn * 1.12)); }
      return;
    }
    if (f > 1 / 50 && S.dyn > 0.6) { if (S.up) { tries++; S.up = false; } set(Math.max(0.6, S.dyn * (f > 1 / 35 ? 0.82 : 0.91))); }
    else if (f < 1 / 57) { if (++calm > 12 && S.dyn < 1 && tries < 2) { S.up = true; set(Math.min(1, S.dyn * 1.1)); } } else calm = 0;
  });
}
boot().catch((e) => { console.error(e); splash('Не вдалося запустити: ' + e.message); });
