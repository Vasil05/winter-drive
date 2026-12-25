import * as THREE from 'three';
import { Vehicle, CARS } from './physics.js';
import { START_Z, height, roadX, roadDX, toWorldX, sideU, sideX, clearSpot, clearTraces, forget, city, wild, trailU, edge, laneU, roadU, CITY_Z, CITY_PERIOD, village, VILLAGE_PERIOD, WILD_Z, WILD_PERIOD } from './road.js';
import { World, NAMES } from './world.js';
import { makeTrees } from './trees.js';
import { Headlights } from './light.js';
import { Snowfall, Spray, makeSky } from './fx.js';
import { Post } from './post.js';
import { Car, MODELS } from './car.js';
import { Sound } from './audio.js';
import { Radio } from './radio.js';
import { Traffic } from './traffic.js';
import { Fleet, Glows } from './fleet.js';
import { Titles, theme, typeTick } from './intro.js';
import { MiniMap } from './minimap.js';
import { Winch } from './winch.js';
import { autopilot, safeSpeed, foot } from './autopilot.js';
import { Knob, Bars, screen } from './deck.js';
import { clamp, lerp, smooth } from './noise.js';

const $ = (id) => document.getElementById(id);
const store = { get(k, d) { try { return localStorage.getItem('peremety.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('peremety.' + k, v); } catch { /* приватний режим */ } } };
const QUALITY = {
  low: { scale: 0.7, msaa: 0, shadow: 0, snow: 6000, vol: 8, trees: 110, ahead: 5, behind: 1, rows: 1.5, tex: 256, mirror: 0, cars: 0.6 },
  medium: { scale: 1, msaa: 4, shadow: 1024, snow: 15000, vol: 12, trees: 190, ahead: 6, behind: 2, rows: 3, tex: 512, mirror: 512, cars: 0.85 },
  high: { scale: 1.5, msaa: 4, shadow: 2048, snow: 26000, vol: 20, trees: 260, ahead: 8, behind: 2, rows: 4, tex: 512, mirror: 768, cars: 1 },
};
const coarse = matchMedia('(pointer: coarse)').matches;
const qName = store.get('q', coarse ? 'low' : 'medium'), Q = QUALITY[qName] ?? QUALITY.medium;
let carName = store.get('car', 'bmw'); if (!CARS[carName]) carName = carName === 'jeep' ? 'defender' : 'bmw';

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
  const veh = new Vehicle(CARS[carName]); const traffic = new Traffic(scene, Q.cars); traffic.world = world; const fleet = new Fleet(scene, car.env), glows = new Glows(scene), winch = new Winch(scene, world), map = new MiniMap($('map'));
  // Перешкоди в радіусі кількох метрів; список оновлюється раз на крок гри, а не 600 разів на секунду
  let obs = []; veh.obstacles = () => obs; const gather = () => { const x = veh.p[0], z = veh.p[2]; obs = [...world.near(x, z).filter((o) => Math.abs(o[0] - x) < 7 && Math.abs(o[1] - z) < 7), ...traffic.circles(x, z)]; }; veh.reset(START_Z);
  await say('Викочуємо машину…'); const useCar = async (k) => { await car.load(k, CARS[k]); head.place(MODELS[k].lamps); car.setInside(S.cam === 0); car.shine(S.cam > 1); car.model.visible = S.cam !== 1; sound?.engine(k).catch(() => {}); };
  await say('Випускаємо машини на вулиці…'); await fleet.load();
  await say('Чистимо дорогу…'); world.update(veh.p[2], true);

  const S = { playing: false, tour: true, cam: 0, bright: false, odo: 0, t: 0, yaw: 0, pitch: 0, look: 0, dist: 6.4, route: 0, newRoute: true, sway: new THREE.Vector3(), steer: 0, thr: 0, brk: 0, hud: 0, sky: 1, skyAuto: true, skyT: 150, air: { snow: 1, wind: 1, fog: 1 }, horn: false, treads: 0 }; let sound = null;
  const keys = new Set(), touch = { horn: false, steer: 0, thr: 0, brk: 0, on: false };
  const toast = (s) => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 2600); };
  const CAMS = ['Салон', 'Капот', 'Від третьої особи', 'Над трасою', 'Вільна'], SHORT = ['Салон', 'Капот', 'Ззаду', 'Згори', 'Вільна'], CYCLE = [0, 2, 4, 1, 3], FREE = 4; // порядок, у якому їх перемикає C
  const free = { p: new THREE.Vector3(), v: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 9 };
  const setCam = (i) => {
    if (i === FREE && S.cam !== FREE) { // починаємо звідти, де стояла камера; із салону й капота виносимо її за машину
      if (S.cam < 2) free.p.set(veh.p[0] - veh.F[0] * 7, veh.p[1] + 2.2, veh.p[2] - veh.F[2] * 7); else free.p.copy(cam.position);
      tmp.set(veh.p[0], veh.p[1] + 0.5, veh.p[2]).sub(free.p); free.yaw = Math.atan2(-tmp.x, -tmp.z); free.pitch = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)); free.v.set(0, 0, 0); S.thr = S.brk = 0;
    }
    S.cam = i; S.yaw = S.pitch = 0; chaseInit = false; car.setInside(i === 0); car.shine(i > 1); car.model.visible = i !== 1;
  };
  // Погода: сама поволі змінюється, або обираєш клавішею K
  const SKIES = [{ name: 'Тихо, ледь сніжить', snow: 0.3, wind: 0.5, fog: 0.62 }, { name: 'Снігопад', snow: 0.72, wind: 1, fog: 1 }, { name: 'Хуртовина', snow: 1, wind: 4.2, fog: 2.5 }];
  const setSky = (i, own) => { S.sky = i; if (own) { S.skyAuto = false; toast(SKIES[i].name); } };
  const level = (d) => { const n = head.setLevel(head.level + d); toast(n === 0 ? 'Фари: заводське положення' : `Фари ${n > 0 ? 'вище' : 'нижче'}: ${Math.abs(n)}`); };
  // Повернення: на ґрунтівку, якщо заїхали далеко від траси, інакше на свою смугу
  const toRoad = () => { const z0 = Math.max(START_Z, veh.p[2] + 1), s = Math.sign(sideU(veh.p[0], veh.p[2])) || 1, t = trailU(z0, s); if (!S.tour && wild(z0) > 0.5 && Math.abs(sideU(veh.p[0], veh.p[2])) > 14 && Math.abs(t) > 9) { const k = (sideX(trailU(z0 + 1, s), z0 + 1) - sideX(t, z0)); veh.reset(z0, roadU(sideX(t, z0), z0), Math.atan(k) - Math.atan(roadDX(z0))); S.steer = 0; return toast('Повернули на ґрунтівку'); }
    const z = clearSpot(z0); traffic.clear(z, 16); veh.reset(z, laneU(z, -1)); S.steer = 0; toast('Повернули на дорогу'); };
  const full = () => { if (!screen.can) return toast('Цей браузер не вміє на весь екран'); screen.toggle().catch(() => toast('Браузер не дозволив на весь екран')); };
  const actions = {
    KeyC: () => { setCam(CYCLE[(CYCLE.indexOf(S.cam) + 1) % 5]); store.set('cam', S.cam); toast(S.cam !== FREE ? 'Камера: ' + CAMS[S.cam].toLowerCase() : touch.on || coarse ? 'Вільна камера: газ і гальмо рухають, палець дивиться' : 'Вільна камера: WASD летіти, E Q вгору-вниз. Машина на стрілках'); }, Digit2: full, KeyR: toRoad, KeyF: () => { head.toggleHigh(); car.highOn = head.isHigh; toast(head.isHigh ? 'Дальнє світло' : 'Ближнє світло'); }, KeyJ: () => { head.toggleFog(); toast(head.fog ? 'Протитуманки увімкнено' : 'Протитуманки вимкнено'); }, KeyX: () => level(1), KeyZ: () => level(-1), KeyK: () => setSky((S.sky + 1) % 3, true),
    KeyI: () => { car.domeOn = !car.domeOn; toast(car.domeOn ? 'Світло в салоні' : 'Світло в салоні вимкнено'); }, KeyB: () => { wake(); S.theme?.stop(); radio.toggle(); }, Period: () => { wake(); radio.next(1); }, Comma: () => { wake(); radio.next(-1); },
    KeyH: () => { head.on = !head.on; toast(head.on ? 'Фари увімкнено' : 'Фари вимкнено'); },
    KeyV: () => { car.wiper = (car.wiper + 1) % 3; toast(['Двірники вимкнено', 'Двірники', 'Двірники швидко'][car.wiper]); }, KeyL: () => { S.bright = !S.bright; toast(S.bright ? 'Світліша ніч: видно всю трасу' : 'Звичайна ніч'); },
    KeyT: () => { veh.assist.asc = !veh.assist.asc; veh.ascCut = 1; toast(veh.assist.asc ? 'Протибуксувальна система увімкнена' : 'Протибуксувальна система вимкнена'); }, KeyG: () => { S.tour = !S.tour; toast(S.tour ? 'Машина їде сама' : 'Кермо твоє'); }, KeyM: () => { veh.auto = !veh.auto; toast(veh.auto ? 'Автоматична коробка' : 'Ручна коробка: E вгору, Q вниз'); },
    KeyE: () => { if (!veh.auto && S.cam !== FREE) veh.shift(1); }, KeyQ: () => { if (!veh.auto && S.cam !== FREE) veh.shift(-1); }, Digit1: () => { if (S.playing || S.started) menu(S.playing); }, Digit3: () => { map.set((map.mode + 1) % 3); store.set('map', map.mode); toast(['Мапу сховано', 'Мапа', 'Мапа здалеку'][map.mode]); }, KeyU: () => { if (!veh.spec.offroad) return toast('Лебідка є лише в джипа'); toast(winch.toggle(veh, obs)); },
    KeyN: () => { if (sound) toast(sound.mute() ? 'Звук вимкнено' : 'Звук увімкнено'); },
  };
  const DRIVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'], ALIAS = { Numpad1: 'Digit1', Numpad2: 'Digit2', Numpad3: 'Digit3' };
  addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const act = ALIAS[e.code] ?? e.code; if (S.playing && DRIVE.includes(e.code)) { e.preventDefault(); if (S.tour && !(S.cam === FREE && e.code.startsWith('Key'))) { S.tour = false; toast('Кермо твоє'); } } if (!e.repeat && actions[act] && (S.playing || act.startsWith('Digit'))) actions[act](); keys.add(e.code); });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  let drag = null; canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; }); addEventListener('pointermove', (e) => { if (!drag) return; const mx = e.clientX - drag[0], my = e.clientY - drag[1]; S.lookT = 0; if (S.cam === FREE) { free.yaw -= mx * 0.004; free.pitch = clamp(free.pitch - my * 0.004, -1.5, 1.5); } else if (S.cam === 2) { S.yaw = (S.yaw - mx * 0.006) % (Math.PI * 2); S.pitch = clamp(S.pitch - my * 0.004, -1.15, 0.3); } else { S.yaw = clamp(S.yaw - mx * 0.004, -2.6, 2.6); S.pitch = clamp(S.pitch - my * 0.003, -0.6, 0.7); } drag = [e.clientX, e.clientY]; }); addEventListener('pointerup', () => { drag = null; }); addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); const k = Math.exp(clamp(e.deltaY, -60, 60) * 0.004); if (S.cam === FREE) free.speed = clamp(free.speed / k, 2, 40); else if (S.cam === 2) S.dist = clamp(S.dist * k, 3.6, 16); }, { passive: false });
  const hold = (el, f) => { el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); touch.on = true; S.tour = false; f(1, e); }); el.addEventListener('pointermove', (e) => el.hasPointerCapture(e.pointerId) && f(1, e)); for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => f(0, e)); };
  hold($('tGas'), (v) => { touch.thr = v; }); for (const n of ['pointerdown', 'pointerup', 'pointercancel']) $('tHorn').addEventListener(n, () => { touch.horn = n === 'pointerdown'; });
  hold($('tBrk'), (v) => { touch.brk = v; }); hold($('tSteer'), (v, e) => { const b = $('tSteer').getBoundingClientRect(); touch.steer = v ? clamp(-((e.clientX - b.left) / b.width * 2 - 1) * 1.25, -1, 1) : 0; $('tKnob').style.left = 50 - touch.steer * 40 + '%'; });
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => { actions[b.dataset.act]?.(); b.blur(); }));

  const TOUR = 3; map.set(clamp(+store.get('map', 1) || 0, 0, 2));
  function menu(open) { S.playing = !open; document.body.classList.toggle('playing', !open); lift(); keys.clear(); touch.thr = touch.brk = touch.steer = 0; document.activeElement?.blur?.(); if (open) { S.route = S.tour ? TOUR : S.route === TOUR ? 0 : S.route; S.newRoute = false; syncDeck(); } }
  const wake = () => { try { if (!sound) { sound = new Sound(); sound.car = carName; radio.wire(sound); } sound.resume(); } catch (e) { console.warn(e); sound = null; } };
  // --- радіо
  const drawRadio = () => {
    const box = $('tracks'); box.textContent = ''; radio.list.forEach((t, i) => { const row = document.createElement('div'), a = document.createElement('button'), x = document.createElement('button'); a.textContent = t.name; a.className = 'track'; row.title = t.name; a.setAttribute('aria-pressed', radio.on && i === radio.i); a.onclick = () => { wake(); radio.pick(i); }; x.textContent = '×'; x.className = 'del'; x.setAttribute('aria-label', 'Прибрати ' + t.name); x.onclick = () => radio.remove(i); row.append(a, x); box.append(row); });
    document.body.classList.toggle('music', radio.on); $('rPlay').setAttribute('aria-label', radio.on ? 'Вимкнути музику' : 'Увімкнути музику'); $('rPlay').disabled = $('rNext').disabled = $('rPrev').disabled = !radio.list.length; $('song').textContent = radio.on ? '♪ ' + radio.name : radio.list.length ? 'Музику вимкнено' : 'Касети немає'; $('now').textContent = radio.on ? '♪ ' + radio.name : SHORT[S.cam];
  };
  const radio = new Radio(drawRadio, toast); radio.volume(+store.get('vol', 0.75));
  $('rFile').onchange = (e) => { wake(); radio.add(e.target.files); e.target.value = ''; }; $('rPlay').onclick = () => { wake(); radio.toggle(); }; $('rNext').onclick = () => { wake(); radio.next(1); }; $('rPrev').onclick = () => { wake(); radio.next(-1); }; drawRadio();
  let over = 0; const files = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  addEventListener('dragenter', (e) => { if (files(e)) { over++; document.body.classList.add('drop'); } }); addEventListener('dragleave', (e) => { if (files(e) && --over <= 0) { over = 0; document.body.classList.remove('drop'); } }); addEventListener('dragover', (e) => { if (files(e)) e.preventDefault(); });
  addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); over = 0; document.body.classList.remove('drop'); wake(); radio.add(e.dataTransfer.files); });
  const begin = (tour) => { S.tour = tour; S.started = true; S.newRoute = false; menu(false); S.yaw = S.pitch = 0; wake(); if (tour) toast(S.cam === FREE ? 'Машина їде сама. Стрілки повертають кермо тобі' : 'Машина їде сама. Натисни W, щоб узяти кермо'); };
  const intro = (route) => { // вітальні титри: раз на запуск сторінки
    S.intro = true; S.seen = placeAt(veh.p[2]); const where = [['Рівненська область. Село Мости.'], ['Рівненська область. Місто Рівне.'], ['Рівненська область. Траса на Рівне.'], ['Рівненська область. Село Мости.']][route] ?? ['Рівненська область.'];
    if (sound && !radio.on && !sound.muted) S.theme = theme(sound.c, sound.out); titles.show([{ t: 'Вітаємо вас в Україні', k: 'big' }, { t: '90-х', k: 'year' }, ...where.map((t) => ({ t, k: 'place' }))], { bars: true, hold: 3200, cps: 13 });
  };
  const titles = new Titles($('titles'), () => { if (sound && !sound.muted && S.playing) typeTick(sound.c, sound.out); });
  // Де ми зараз: назва, коли в'їжджаємо в село чи місто
  const placeAt = (z) => (city(z) > 0.6 ? 'Рівне' : village(z) > 0.5 ? NAMES[((Math.round((z - 420) / VILLAGE_PERIOD) % NAMES.length) + NAMES.length) % NAMES.length] : '');
  const goTown = () => { const p = veh.p[2], c = CITY_Z + Math.max(0, Math.ceil((p - CITY_Z - 200) / CITY_PERIOD)) * CITY_PERIOD; const z = Math.abs(p - c) < 250 ? p : c - 445; veh.reset(clearSpot(z)); world.update(veh.p[2], true); S.steer = S.thr = S.brk = 0; };
  const goForest = () => { const z = veh.p[2], c = Math.round((z - CITY_Z) / CITY_PERIOD) * CITY_PERIOD + CITY_Z; if (city(z) > 0.1) { veh.reset(clearSpot(c + 320)); world.update(veh.p[2], true); S.steer = S.thr = S.brk = 0; } };
  // Бездоріжжя: ставимо на широку трасу просто перед з'їздами до гори й озера
  const goWild = () => { const p = veh.p[2], c = WILD_Z + Math.max(0, Math.ceil((p - WILD_Z - 240) / WILD_PERIOD)) * WILD_PERIOD; if (Math.abs(p - c) < 270) return; const z = c - 415; veh.reset(z, laneU(z, -1)); world.update(veh.p[2], true); S.steer = S.thr = S.brk = 0; };
  $('go').onclick = () => { if (S.newRoute) [goForest, goTown, goWild, () => {}][S.route](); const w = S.newRoute && S.route === 2; const first = !S.intro, rt = S.route; begin(rt === TOUR); if (first) intro(rt); if (w) toast('Попереду з\'їзди: ліворуч гора, праворуч озеро'); };

  // --- панель магнітоли: усе, що вмикається клавішами, має свою крутилку або кнопку
  const setCar = async (k) => {
    if (S.loading || k === carName) return; S.loading = true; $('go').disabled = true; $('load').textContent = 'Викочуємо машину…'; document.body.classList.remove('ready');
    try { await useCar(k); carName = k; store.set('car', k); document.body.dataset.car = k; const z = clearSpot(Math.max(START_Z, veh.p[2])); veh.setSpec(CARS[k]); veh.reset(z); } catch (e) { console.warn(e); line('Машина не завантажилась'); }
    S.loading = false; $('go').disabled = false; document.body.classList.add('ready'); S.carPick = null; syncDeck();
  };
  const IDLE_LINE = $('line').textContent, line = (t) => { $('line').textContent = t; clearTimeout(line.t); line.t = setTimeout(() => { $('line').textContent = S.started ? 'Пауза. Клавіша 1 повертає в гру' : IDLE_LINE; }, 2600); };
  const later = (k, ms, f) => { clearTimeout(later[k]); later[k] = setTimeout(f, ms); };
  const CARN = ['bmw', 'audi', 'defender', 'bokaroo'], QN = ['low', 'medium', 'high']; let qPick = QN.indexOf(QUALITY[qName] ? qName : 'medium');
  const vol = { name: 'Гучність', min: 0, max: 20, get: () => Math.round(radio.vol * 20), set: (v) => { radio.volume(v / 20); store.set('vol', radio.vol); } };
  const deck = [
    ['kVol', vol], ['kVol2', { ...vol, mini: true }],
    ['kRoute', { name: 'Куди їдемо', options: ['Лісом', 'Містом', 'Горами', 'Їде сама'], get: () => S.route, set: (v) => { S.route = v; S.newRoute = true; } }],
    [null, { name: 'Машина', options: ['BMW M5', 'Audi S4', 'Defender', 'Bokaroo'], get: () => CARN.indexOf(S.carPick ?? carName), set: (v) => { if (S.loading) return; S.carPick = CARN[v]; later('car', 350, () => setCar(S.carPick)); } }],
    [null, { name: 'Камера', options: CYCLE.map((i) => SHORT[i]), get: () => CYCLE.indexOf(S.cam), set: (v) => { setCam(CYCLE[v]); store.set('cam', S.cam); } }],
    [null, { name: 'Погода', options: ['Сама', 'Тихо', 'Сніг', 'Хуга'], get: () => (S.skyAuto ? 0 : S.sky + 1), set: (v) => { S.skyAuto = v === 0; if (v) S.sky = v - 1; } }],
    [null, { name: 'Фари', options: ['Вимк.', 'Ближнє', 'Дальнє'], get: () => (!head.on ? 0 : head.isHigh ? 2 : 1), set: (v) => { head.on = v > 0; if (v && head.isHigh !== (v === 2)) { head.toggleHigh(); car.highOn = head.isHigh; } } }],
    [null, { name: 'Нахил фар', min: -4, max: 5, text: (v) => (v > 0 ? '+' + v : v < 0 ? '−' + -v : '0'), get: () => head.level, set: (v) => head.setLevel(v) }],
    [null, { name: 'Двірники', options: ['Вимк.', 'Звичайно', 'Швидко'], get: () => car.wiper, set: (v) => { car.wiper = v; } }],
    [null, { name: 'Коробка', options: ['Автомат', 'Ручна'], get: () => (veh.auto ? 0 : 1), set: (v) => { veh.auto = v === 0; } }],
    // Нова графіка потребує перезапуску, тож чекаємо, доки крутилку відпустять
    [null, { name: 'Графіка', options: ['Проста', 'Середня', 'Висока'], get: () => qPick, set: (v) => { qPick = v; later('q', 1100, () => { if (QN[qPick] !== qName) { store.set('q', QN[qPick]); location.reload(); } }); } }],
  ].map(([id, o]) => { let el = $(id); if (!el) { el = document.createElement('div'); $('knobs').append(el); } return new Knob(el, o, (n, v) => { if (S.playing) toast(`${n}: ${v}`); else line(n === 'Графіка' && QN[qPick] !== qName ? `${n}: ${v}. Перезапускаю…` : `${n}: ${v}`); syncDeck(); }); });
  const buttons = [['Мапа', () => map.mode > 0, 'Digit3'], ['Протитуманки', () => head.fog, 'KeyJ'], ['Світло в салоні', () => car.domeOn, 'KeyI'], ['Світліша ніч', () => S.bright, 'KeyL'], ['Протибуксувальна', () => veh.assist.asc, 'KeyT'], ['Без звуку', () => !!sound?.muted, () => { wake(); sound?.mute(); }], ['На весь екран', () => screen.on, 'Digit2']].filter(([n]) => screen.can || n !== 'На весь екран').map(([n, get, f]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { (actions[f] ?? f)(); syncDeck(); }; $('push').append(b); return [b, get]; });
  for (const [n, id] of [['Клавіші', 'pKeys'], ['Автори', 'pAuth']]) { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-expanded', false); b.setAttribute('aria-controls', id); b.onclick = () => { for (const x of ['pKeys', 'pAuth']) $(x).hidden = x !== id || !$(x).hidden; document.querySelectorAll('#push [aria-controls]').forEach((x) => x.setAttribute('aria-expanded', !$(x.getAttribute('aria-controls')).hidden)); if (!$(id).hidden) $(id).scrollIntoView({ block: 'nearest' }); }; $('push').append(b); }
  function syncDeck() { deck.forEach((k) => k.sync()); for (const [b, get] of buttons) b.setAttribute('aria-pressed', get()); const g = S.started && !S.newRoute ? 'Далі' : 'Їхати'; if ($('go').textContent !== g) $('go').textContent = g; if (S.started && !S.playing && $('line').textContent === IDLE_LINE) line('Пауза'); }
  const barsMenu = new Bars(document.querySelector('.bars')); document.body.dataset.car = carName; document.body.classList.toggle('nofs', !screen.can); for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => syncDeck());

  function input(dt) {
    const sp = Math.hypot(veh.v[0], veh.v[2]), pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.axes.length > 1);
    if (S.tour) { const i = autopilot(veh, Math.min(safeSpeed(veh.p[2], 14), traffic.limit(veh))); if (veh.stuck > 4) toRoad(); S.steer = i.steer; return i; }
    const fly = S.cam === FREE, k = (...c) => c.some((x) => keys.has(x) && !(fly && x !== 'KeyY' && !/^(Arrow|Space)/.test(x))) ? 1 : 0; // у вільній камері літери рухають камеру, а машину ведуть стрілки
    if (pad && (Math.abs(pad.axes[0]) > 0.08 || pad.buttons[7]?.value > 0.03 || pad.buttons[6]?.value > 0.03)) S.pad = true; if (keys.size) S.pad = false;
    if (S.pad && pad) { const a = pad.axes[0], x = Math.abs(a) < 0.06 ? 0 : a; S.steer = lerp(S.steer, -Math.sign(x) * Math.pow(Math.abs(x), 1.5), 1 - Math.exp(-dt * 12)); return { throttle: pad.buttons[7]?.value ?? 0, brake: pad.buttons[6]?.value ?? 0, handbrake: pad.buttons[0]?.pressed ? 1 : 0, steer: S.steer }; }
    // Клавіатура: руки крутять кермо з людською швидкістю; відпущене кермо саме стає за рухом машини (кастер)
    S.horn = keys.has('KeyY') || touch.horn; const want = k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight') + (fly ? 0 : touch.steer);
    const lat = veh.v[0] * veh.R[0] + veh.v[2] * veh.R[2], beta = sp > 2 && veh.speed > 1 ? Math.atan2(lat, veh.speed) : 0, free = clamp(beta / 0.6, -0.6, 0.6) * smooth(3, 9, sp), calm = -0.28 * (veh.o[1] - sp * Math.tan(S.steer * 0.6) / 2.65 * smooth(30, 8, sp)) * smooth(3, 8, sp), self = free * 0.3 + calm; // руки гасять рискання
    const lim = lerp(1, 0.34, smooth(4, 24, sp)), tgt = want ? clamp(want * lim + (want * free > 0 ? free * 0.75 : 0) + calm, -1, 1) : self, rate = (want ? 1.75 * lerp(1, 0.75, smooth(8, 26, sp)) : 1.15) * dt; // відпущене кермо повертається спокійно, не крутиться саме
    S.steer += clamp(tgt - S.steer, -rate, rate);
    const full = k('ShiftLeft', 'ShiftRight'), gas = k('KeyW', 'ArrowUp') || (fly ? 0 : touch.thr), br = k('KeyS', 'ArrowDown') || (fly ? 0 : touch.brk), top = gas ? (full ? 1 : foot(veh)) : 0; // W — газ «ногою», Shift — педаль у підлогу без жалю
    S.thr += clamp(top - S.thr, -7 * dt, (full ? 3 : 1.6) * dt); S.brk += clamp((br ? (veh.auto && veh.gear === 0 ? foot(veh) : 0.85) : 0) - S.brk, -8 * dt, 2.6 * dt);
    // Задній хід у автоматі теж плавний
    return { throttle: S.thr, brake: S.brk, handbrake: k('Space'), steer: S.steer };
  }

  const eye = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), inv = new THREE.Matrix4(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), chase = new THREE.Vector3(); let chaseInit = false;
  function camera(dt) {
    const sp = Math.hypot(veh.v[0], veh.v[2]);
    car.root.updateMatrixWorld(true);
    S.lookT = (S.lookT ?? 9) + dt; if (!drag && S.playing && sp > 3 && S.lookT > (S.cam === 2 ? 2.5 : 0)) { S.yaw *= Math.exp(-dt * 1.6); S.pitch *= Math.exp(-dt * 1.6); }
    if (S.cam < 2) {
      const a = veh.acc, d = (v) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; tmp.set(clamp(-d(veh.R) * 0.011, -0.07, 0.07), clamp(-d(veh.U) * 0.006, -0.045, 0.045), clamp(-d(veh.F) * 0.012, -0.05, 0.11)); S.sway.lerp(tmp, 1 - Math.exp(-dt * 6));
      S.nod = lerp(S.nod ?? 0, clamp(d(veh.F) * 0.0045, -0.075, 0.03), 1 - Math.exp(-dt * 6)); const j = smooth(6, 30, sp) * 0.0022 + Math.min(0.012, veh.plow * 0.005), n = S.t * 31; S.sway.x += Math.sin(n * 1.3) * j * 0.5; S.sway.y += Math.sin(n) * Math.sin(n * 0.37) * j;
      const lat = veh.v[0] * veh.R[0] + veh.v[2] * veh.R[2], beta = sp > 3 && veh.speed > 1 ? clamp(Math.atan2(lat, veh.speed), -0.8, 0.8) : 0; S.look = lerp(S.look, clamp(beta * 0.55 + veh.steer * 0.18, -0.5, 0.5), 1 - Math.exp(-dt * 4));
      if (S.cam === 0) eye.copy(car.eye).add(S.sway); else eye.set(0, 0.95, 1.2); car.mount.localToWorld(eye); cam.position.copy(eye);
      e1.set(S.pitch - S.nod - (S.cam ? 0.03 : -car.cfg.pitch), Math.PI + S.yaw + S.look, 0); cam.quaternion.copy(car.root.quaternion).multiply(q1.setFromEuler(e1)); cam.fov = (cam.aspect < 0.8 ? 78 : 60) + 7 * smooth(12, 34, sp); chaseInit = false;
    } else {
      const fly = S.cam === 3, z = veh.p[2]; let la = 22;
      if (S.cam === FREE) return freeCam(dt);
      if (fly) { const zz = z - 9; chase.set(toWorldX(1.5, zz), height(roadX(zz), zz) + 7.5, zz); if (!chaseInit || cam.position.distanceTo(chase) > 40) cam.position.copy(chase); else cam.position.lerp(chase, 1 - Math.exp(-dt * 3)); tmp.set(roadX(z + la), height(roadX(z + la), z + la), z + la); } else {
        // Згладжуємо лише напрям і висоту, а відстань тримаємо: на швидкості машина не тікає з кадру
        const go = veh.speed > 2, vx = go ? veh.v[0] / sp : veh.F[0], vz = go ? veh.v[2] / sp : veh.F[2], h = Math.atan2(lerp(veh.F[0], vx, 0.4), lerp(veh.F[2], vz, 0.4)); if (!chaseInit) { S.head = h; S.lift = veh.p[1]; }
        S.head += Math.atan2(Math.sin(h - S.head), Math.cos(h - S.head)) * (1 - Math.exp(-dt * 4.5)); S.lift += (veh.p[1] - S.lift) * (1 - Math.exp(-dt * 9));
        const a = S.head + S.yaw, el = clamp(0.2 - S.pitch, -0.08, 1.3), D = S.dist * (1 + 0.12 * smooth(10, 34, sp)), dx = Math.sin(a), dz = Math.cos(a); cam.position.set(veh.p[0] - dx * D * Math.cos(el), S.lift + 0.35 + D * Math.sin(el), veh.p[2] - dz * D * Math.cos(el));
        S.floor = lerp(chaseInit ? S.floor : 0, Math.max(0, height(cam.position.x, cam.position.z) + 0.55 - cam.position.y), chaseInit ? 1 - Math.exp(-dt * 12) : 1); cam.position.y += S.floor;
        la = 2.6 * Math.max(0, Math.cos(S.yaw)) * Math.cos(el); tmp.set(veh.p[0] + dx * la, S.lift + 0.45, veh.p[2] + dz * la);
      }
      chaseInit = true; cam.lookAt(tmp); cam.fov = (cam.aspect < 0.8 ? 68 : 55) + (fly ? 0 : 9 * smooth(12, 34, sp));
    }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  // Вільна камера: літає навколо машини, не далі, ніж є насипаний світ
  function freeCam(dt) {
    const k = (c) => (S.playing && keys.has(c) ? 1 : 0), f = k('KeyW') - k('KeyS') + (S.playing ? touch.thr - touch.brk : 0), r = k('KeyD') - k('KeyA') - (S.playing ? touch.steer : 0), up = k('KeyE') - k('KeyQ'), v = free.speed * (k('ShiftLeft') || k('ShiftRight') ? 3 : 1), cp = Math.cos(free.pitch), sy = Math.sin(free.yaw), cy = Math.cos(free.yaw);
    tmp.set(-sy * cp * f + cy * r, Math.sin(free.pitch) * f + up, -cy * cp * f - sy * r); if (tmp.lengthSq() > 1) tmp.normalize(); free.v.lerp(tmp.multiplyScalar(v), 1 - Math.exp(-dt * 7)); const p = free.p.addScaledVector(free.v, dt);
    const open = wild(p.z) > 0.5; p.z = clamp(p.z, veh.p[2] - (world.dir > 0 ? 45 : 110), veh.p[2] + (world.dir < 0 ? 45 : 130)); const c = roadX(p.z), W = open ? 115 : 48; p.x = clamp(p.x, c - W, c + W); const g = height(p.x, p.z); p.y = clamp(p.y, g + 0.35, g + 40);
    cam.position.copy(p); cam.quaternion.setFromEuler(e1.set(free.pitch, free.yaw, 0)); cam.fov = cam.aspect < 0.8 ? 70 : 58; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  function resize() { const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio || 1, 2) * (Q.scale > 1 ? 1 : Q.scale), pr = Math.min(r, Q.scale > 1 ? 1.5 : 1.25); renderer.setPixelRatio(pr * S.dyn); renderer.setSize(w, h, false); post.size(Math.max(2, Math.floor(w * pr * S.dyn)), Math.max(2, Math.floor(h * pr * S.dyn))); cam.aspect = w / h; lift(); }
  // Поки відкрита панель, краєвид піднято над нею
  function lift() { const w = innerWidth, h = innerHeight; if (S.playing || w < 761) cam.clearViewOffset(); else cam.setViewOffset(w, h, 0, h * 0.25, w, h); }
  await useCar(carName); { const c = +store.get('cam', 0); setCam([1, 2, 3].includes(c) ? c : 0); } S.dyn = 1; resize(); addEventListener('resize', resize);

  let acc = 0; const H = 1 / 120;
  function tick(dt) {
    S.t += dt; acc = Math.min(acc + dt, 0.1);
    gather(); while (acc >= H) { const z0 = veh.p[2], x0 = veh.p[0]; veh.update(H, input(H)); S.odo += Math.hypot(veh.p[0] - x0, veh.p[2] - z0); acc -= H; }
    if (![...veh.p, ...veh.v].every(Number.isFinite)) { clearTraces(); veh.reset(START_Z); }
    // Засіли в заметі: підказуємо й показуємо, наскільки вже розгойдали
    if (S.playing && !S.tour) {
      const sp = Math.hypot(veh.v[0], veh.v[2]); S.bog = veh.bogged && sp < 0.7 && veh.gasWish > 0.1 ? (S.bog ?? 0) + dt : Math.max(0, (S.bog ?? 0) - dt * 0.5);
      if (S.bog > 2 && !S.told) { S.told = true; if (!veh.swings) toast(S.cam === FREE ? 'Засіли! Розгойдуй: стрілка вниз, потім угору, кілька разів' : 'Засіли! Розгойдуй: S, потім W, і так кілька разів'); }
      if (veh.swings !== S.sw) { S.sw = veh.swings; if (S.sw && veh.rock > 0.2) { const n = Math.min(5, Math.ceil(veh.rock * 4.2)); S.rocked = true; toast('Розгойдуємо ' + '■'.repeat(n) + '□'.repeat(5 - n)); } }
      if (sp > 3) { if (S.rocked && S.told) toast('Виїхали!'); S.told = S.rocked = false; }
    }
    if (veh.U[1] < 0.2 && S.tour) toRoad();
    if (Math.abs(roadU(veh.p[0], veh.p[2])) > edge(veh.p[2]) || veh.p[2] < 20) { toRoad(); toast('Далі непролазні хащі, повертаємо'); }
    if (veh.jump) { const j = veh.jump; veh.jump = null; if (S.playing && j.d > 2.5) { const best = +store.get('jump', 0), rec = j.d > best; if (rec) store.set('jump', j.d.toFixed(1)); toast(`Стрибок ${j.d.toFixed(1).replace('.', ',')} м${rec ? ', рекорд!' : ''}`); } }
    if (S.playing && S.intro && !$('titles').className) { const n = placeAt(veh.p[2]); if (n !== S.seen) { S.seen = n; if (n) titles.show([{ t: n, k: 'big' }, { t: n === 'Рівне' ? 'Обласний центр, 90-ті' : 'Село, Рівненська область', k: 'place' }], { hold: 2200, cps: 18 }); } }
    world.update(veh.p[2], false, veh.F[2]); if ((S.treads += dt) > 0.045) { S.treads = 0; if (Math.abs(veh.speed) > 0.1) world.imprint(veh.p[0], veh.p[2]); S.turn = (S.turn ?? 0) + 1; const L = traffic.cars.filter((c) => c.trod && Math.abs(c.z - veh.p[2]) < 60); if (L.length) { const c = L[S.turn % L.length]; c.trod = false; world.imprint(c.p[0], c.p[2], 2.6); } }
    if ((S.old = (S.old ?? 0) + dt) > 20) { S.old = 0; forget(veh.p[2]); }
    if (S.playing || S.warm) traffic.update(dt, veh, head.on && head.isHigh, sound, performance.now() / 1000 % 1000);
    if (S.skyAuto && S.playing && (S.skyT -= dt) < 0) { S.skyT = 110 + Math.random() * 120; setSky(S.sky === 1 ? (Math.random() < 0.6 ? 2 : 0) : 1); }
    const A = S.air, W = SKIES[S.sky], ak = 1 - Math.exp(-dt * 0.45); for (const n of ['snow', 'wind', 'fog']) A[n] += (W[n] - A[n]) * ak;
    // У місті мете завжди й дужче, ніж у лісі; хто вибрав тишу сам, тому лише трохи
    const town = S.town = lerp(S.town ?? 0, Math.max(city(veh.p[2]), city(veh.p[2] + 45)) * (S.skyAuto || S.sky ? 1 : 0.35), 1 - Math.exp(-dt * 0.8)), air = { snow: lerp(A.snow, 1, town), wind: Math.max(A.wind, lerp(A.wind, 4.6, town)), fog: Math.max(A.fog, lerp(A.fog, 4.4, town)) };
    const su = world.snow.userData; su.uT.value = S.t % 1000; su.uBlow.value = clamp((air.wind - 0.6) / 3, 0.12, 1); car.weather(dt, veh, air.snow);
    car.update(dt, S.t, veh, head.on); camera(dt);
    const L = world.lamps.map((l) => [Math.abs(l.z - veh.p[2] - 8), l]).sort((a, b) => a[0] - b[0]); pool.forEach((p, i) => { const l = L[i]?.[1]; if (l) { p.position.set(l.x, l.y - 0.15, l.z); p.color.setRGB(...(l.tree ? [1, 0.55, 0.45] : l.fire ? [1, 0.42, 0.12] : [1, 0.55, 0.2])); p.intensity = (l.sod ? 170 : l.fire ? 95 * world.wilds.flick : l.tree ? 60 : 42) * (1 - smooth(l.sod ? 32 : 70, l.sod ? 48 : 110, L[i][0])); } else p.intensity = 0; });
    head.update(S.t, dt); cam.getWorldDirection(fwd); inv.copy(car.mount.matrixWorld).invert();
    fall.mesh.geometry.instanceCount = Math.floor(Q.snow * air.snow); fall.wind.set(0.9 + 2.3 * (air.wind - 1), -1.35 - 0.25 * (air.wind - 1), -0.5 - 2.0 * (air.wind - 1)); fall.m.uniforms.uBig.value = 1 + 0.4 * town; fall.m.uniforms.uAmb.value.setRGB(lerp(0.2, 0.62, town), lerp(0.25, 0.47, town), lerp(0.34, 0.36, town)); post.vol.uniforms.uDens.value = 0.0016 * (0.6 + 0.4 * Math.min(2, air.fog)) * (head.fog ? 0.85 : 1);
    fall.update(dt, S.t, cam.position, fwd, S.cam < 3 ? veh.v : veh.v, inv, S.cam === 0, renderer.domElement.height * 0.9);
    spray.m.uniforms.uTail.value.set(0, 0.7, -(veh.spec.half?.[1] ?? 2.2) - 0.2).applyMatrix4(car.body.matrixWorld); spray.m.uniforms.uTailC.value.copy(car.tail.color).multiplyScalar(car.tail.intensity * 0.05); spray.m.uniforms.uS.value = renderer.domElement.height; spray.update(dt, veh);
    const b = S.bright; hemi.intensity = lerp(hemi.intensity, b ? 0.6 : 0.11, 0.08); moon.intensity = lerp(moon.intensity, b ? 0.95 : 0.13, 0.08); sky.uniforms.uL.value = lerp(sky.uniforms.uL.value, b ? 3.4 : 1, 0.08); fog.density = lerp(fog.density, (b ? 0.0045 : 0.0075) * air.fog, 0.08); fog.color.setRGB(lerp(0.0145, 0.046, town), lerp(0.0188, 0.036, town), lerp(0.0275, 0.029, town)).multiplyScalar(sky.uniforms.uL.value); sky.uniforms.uTown.value = town; sky.uniforms.uT.value = S.t; spray.m.uniforms.uL.value = Math.pow(sky.uniforms.uL.value, 1.9);
    sound?.update(veh, S.cam === 0, car.ph, car.wiper, { playing: S.playing, wind: air.wind, horn: S.horn && S.playing });
    crowd(); winch.draw(veh); map.draw(S.playing ? dt : 0, veh, traffic.cars, S.t, lampColor()); if (sound) radio.update(S.cam === 0, S.playing, sound.muted);
    if ((S.hud += dt) > 0.12) { S.hud = 0; const w = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; w('speed', String(Math.round(Math.abs(veh.speed) * 3.6))); w('gear', (veh.gear === 0 ? 'R' : veh.auto ? 'D' + (veh.gear - 1) : veh.gear === 1 ? 'N' : String(veh.gear - 1)) + (S.tour ? ' сама' : '')); if (!radio.on) w('now', SHORT[S.cam]); if (!S.playing) { syncDeck(); barsMenu.draw(radio.on ? radio.an : null, getComputedStyle(document.body).getPropertyValue('--lamp').trim()); } }
  }
  const lampColor = () => (S.lampFor === document.body.dataset.car ? S.lamp : (S.lampFor = document.body.dataset.car, S.lamp = getComputedStyle(document.body).getPropertyValue('--lamp').trim()));
  // Чужі машини й світні точки збираємо щокадру в кілька спільних сіток
  function crowd() {
    fleet.begin(cam.position); glows.begin(); traffic.draw(fleet, glows, cam.position, S.t); for (const c of world.chunks.values()) { for (const o of c.parked ?? []) fleet.add(o.free ? { ...o, pit: (o.pit ?? 0) + (o.sp ?? 0), rol: (o.rol ?? 0) + (o.sr ?? 0) } : o); if (c.beacon && world.wilds.on) glows.add(...c.beacon, 6, 0.25, 0.12, 3.2); }
    for (const l of world.lamps) if (Math.abs(l.z - veh.p[2]) < 190) { if (l.fire) glows.add(l.x, l.y - 0.4, l.z, 3 * world.wilds.flick, 1.15 * world.wilds.flick, 0.25, 3.4); else if (l.sod) glows.add(l.x, l.y - 0.1, l.z, 1.9, 0.92, 0.26, 3.6 * (0.6 + 0.4 * (S.town ?? 0))); }
    if (S.cam > 1 && head.on) for (const l of head.lamps) { tmp.setFromMatrixPosition(l.matrixWorld); const dx = cam.position.x - tmp.x, dy = cam.position.y - tmp.y, dz = cam.position.z - tmp.z, d = Math.hypot(dx, dy, dz), f = Math.max(0, (dx * veh.F[0] + dy * veh.F[1] + dz * veh.F[2]) / d), I = f ** 4 * (head.isHigh ? 1.7 : 1); if (f > 0) glows.add(tmp.x, tmp.y, tmp.z, 0.5 + 5 * I, 0.31 + 3.1 * I, 0.14 + 1.3 * I, 0.45 + 1.3 * I * Math.min(1, d / 15)); }
    fleet.end(); glows.end(renderer.domElement.height, cam.fov, fog.density);
  }
  let frame = 0; const draw = () => { if (S.cam === 0 && frame++ % 2 === 0) { world.mirror(true); car.renderMirror(renderer, scene); world.mirror(false); } post.render(scene, cam, S.t); };
  window.__game = { titles, intro, traffic, fleet, glows, map, winch, goWild, goTown, toRoad, actions, radio, setSky, get sound() { return sound; }, C: CARS, S, veh, car, cam, scene, world, tick, draw, head, post, setCam, useCar, renderer, menu, begin, resize, sky };
  // Показуємо відеокарті місто, селище й зустрічну до старту, щоб матеріали не готувалися посеред їзди
  await say('Прогріваємо двигун…'); { const cut = []; S.warm = true; for (const z of [1060, 420, 2650]) { world.update(z, true); scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; cut.push(o); } }); tick(0.001); draw(); await next(); } S.warm = false; for (const o of cut) o.frustumCulled = true; world.update(veh.p[2], true); }
  if (window.__still) { $('go').disabled = false; syncDeck(); document.body.classList.add('ready'); return; }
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
  await say(''); $('go').disabled = false; syncDeck(); document.body.classList.add('ready');
}
boot().catch((e) => { console.error(e); $('load').textContent = 'Не вдалося запустити: ' + e.message; });
