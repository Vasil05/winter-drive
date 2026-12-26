// Готує чужу модель до гри: повертає носом у +z, дає деталям імена, які розуміє src/car.js, прибирає дрібноту, стискає.
// node fit-car.mjs defender|bokaroo|a8|p911|g81 вхід.glb вихід.glb
// Потрібно: npm i @gltf-transform/core @gltf-transform/extensions meshoptimizer sharp
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptSimplifier as S } from 'meshoptimizer';
import sharp from 'sharp';
const [, , key, src, dst] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src); await S.ready;
// Правило: [назва деталі | матеріал, вузол у грі, матеріал у грі, похибка в мм, межі шматка]. Перше, що підійшло, перемагає; null викидає
const inBox = (c, lo, hi) => c.lo.every((v, i) => v >= lo[i] - 0.015) && c.hi.every((v, i) => v <= hi[i] + 0.015), near = (c, x, z) => c.hi[0] * Math.sign(x) > Math.abs(x);
const CFG = {
  defender: {
    turn: (v) => v, mat: { rubber_trim: { color: [0.018, 0.018, 0.02], rough: 0.7 }, plastic2: { color: [0.022, 0.022, 0.024], rough: 0.6 }, dash_plastic: { color: [0.03, 0.028, 0.026], rough: 0.85 }, trim_steel: { color: [0.3, 0.3, 0.31], metal: 0.6, rough: 0.4 }, material: { color: [0.05, 0.05, 0.055], metal: 0.5, rough: 0.35 }, trim_box: { color: [0.15, 0.1, 0.03], rough: 0.8 }, trim_belt: { color: [0.2, 0.02, 0.01], rough: 0.8 }, trim_floor: { color: [0.25, 0.25, 0.25], metal: 0.4, rough: 0.6 } },
    tex: { body: 2048, tire: 1024, trim_tex: 1024, trim_floor: 256, trim_cap: 512, plate: 256 },
    rules: [
      [/Bolt-gayka|LAND ROVER|Text_90|hinge\.001|Light Number/, null], [/Wipers/, null],
      [/Interior_70/, null, null, 0, (c) => inBox(c, [0.22, 1.16, -0.39], [0.63, 1.51, -0.16]) || inBox(c, [0.31, 1.12, -0.29], [0.54, 1.37, 0.06])], // кермо робить jeep.js
      [/Interior_70|Windows frame|blacktrim|Floor_62/, 'cockpit_inner', 'dash_plastic', 0.5],
      [/Window_93.*Glass/, 'cockpit_glassF', 'window', 0.5, (c) => c.lo[2] > -0.15 && c.lo[0] < -0.5], [/Glass_window/, 'lod0_glass', 'window', 1],
      [/Mirror_83.*Mirror$/, 'cockpit_mirrorL', 'mirrorLeft', 0.5, (c) => c.lo[0] > 0], [/Mirror_83.*Mirror$/, 'cockpit_mirrorR', 'mirrorRight', 0.5],
      [/Light_72.*Mirror/, 'lod0_headlight', 'head_light', 1, (c) => c.lo[1] > 0.78 && c.hi[0] - c.lo[0] > 0.12], [/Cube\.005.*Mirror/, 'lod0_fog', 'chrome', 1],
      [/Light\.004.*Mirror|Light stop.*(stop|Mirror)/, 'lod0_tail', 'tail_light_lod0', 1], [/Light\.003.*Mirror/, 'lod0_rev', 'reverse_light_lod0', 1, (c) => c.lo[0] < -0.58 && c.hi[0] < -0.58 && c.lo[0] > -0.72], [/Light\.003.*Mirror/, 'lod0_tail', 'tail_light_lod0', 1, (c) => c.lo[0] > 0.58 && c.hi[0] < 0.72],
      [/Glass_light_stop$/, 'lod0_lens', 'lens_red', 2], [/Glass_light_signal$/, 'lod0_lens', 'lens_amber', 2], [/Glass_light$/, 'lod0_lens', 'glass', 2], [/Glass_light_stop/, 'lod0_lens', 'lens_red', 2], [/Glass_light_signal\.001/, 'lod0_lens', 'lens_amber', 2],
      [/Tire(\.001)?_L|Rim\.001|Cube\.00[6-9]/, 'wheel_wheel_tire', 'tire', 2.5, (c) => / Tire$/.test(c.id)], [/Tire(\.001)?_L|Rim\.001/, 'wheel_rim', 'material', 2.5],
      [/Body_Paint/, 'lod0_body', 'body', 1], [/Metall$/, 'lod0_floor', 'trim_floor', 1], [/Screenshot.*Screenshot_/, 'lod0_plate', 'plate', 0],
      [/Plastic$/, 'lod0_trim', 'trim_tex', 2], [/Cap_fog_light/, 'lod0_cap', 'trim_cap', 1], [/Box_safe/, 'lod0_box', 'trim_box', 5], [/Belt$/, 'lod0_belt', 'trim_belt', 2],
      [/Frame_63|Bump rear|Cube\.002|Bump belth/, 'lod0_frame', 'rubber_trim', 5, (c) => /Black|Paint_Mod/.test(c.id)], [/(Metal_2|Metal|Mirror)$/, 'lod0_steel', 'trim_steel', 4], [/Paint_Mod$/, 'lod0_bars', 'plastic2', 1.5], [/./, 'lod0_black', 'rubber_trim', 2.5],
    ],
  },
  bokaroo: {
    turn: ([x, y, z]) => [-z, y, x], mat: { body: { color: [0.05, 0.19, 0.3], metal: 0.15, rough: 0.35 }, trim_tex: { metal: 0.15, rough: 0.45 }, dash_tex: { rough: 0.85 }, plate: {}, tire: { rough: 0.9 } },
    tex: { trim_tex: 1024, dash_tex: 2048, tire: 512, plate: 512, head_light: 512, badge: 512 },
    rules: [
      [/Steering_Wheel/, null], [/Bottom_UCB/, null, null, 0, (c) => inBox(c, [-0.45, 1.33, 0.72], [0.7, 1.41, 0.77]) && c.hi[0] - c.lo[0] < 0.45], [/WheelStock/, 'wheel_wheel_tire', 'tire', 0], [/Body_BUCK|Hood_BUCK/, 'lod0_body', 'body', 0],
      [/Headlight/, 'lod0_headlight', 'head_light', 0], [/Brakelights/, 'lod0_tail', 'tail_light_lod0', 0], [/Reverse/, 'lod0_rev', 'reverse_light_lod0', 0],
      [/Windshield/, 'cockpit_glassF', 'window', 0], [/Transperent/, 'lod0_glass', 'window', 0], [/Interiors_2/, 'cockpit_inner', 'dash_tex', 0], [/Numberplate/, 'lod0_plate', 'plate', 0], [/Badges/, 'lod0_badge', 'badge', 0],
      [/./, 'lod0_trim', 'trim_tex', 0],
    ],
  },
  a8: { // ноги на землю: у файлі нуль на рівні дзеркал
    turn: ([x, y, z], dir) => [x, dir ? y : y + 0.5, z], mat: { body: { color: [1, 1, 1], metal: 0.3, rough: 0.25 }, rubber_trim: { color: [0.018, 0.018, 0.02], rough: 0.7 }, tire: { color: [0.018, 0.018, 0.02], rough: 0.9 }, bump_leather: { color: [0.02, 0.02, 0.022], rough: 0.7 }, rim: { color: [0.5, 0.51, 0.53], metal: 0.7, rough: 0.3 }, chrome: { color: [0.6, 0.6, 0.62], metal: 0.9, rough: 0.2 }, head_light: { color: [0.8, 0.8, 0.8] }, lens_amber: { color: [0.7, 0.22, 0.02], rough: 0.2 }, tail_light_lod0: { color: [0.45, 0.01, 0.01], rough: 0.2 }, window: {}, lens_clear: { rough: 0.05 }, dash_plastic: { color: [0.05, 0.046, 0.042], rough: 0.85 } },
    tex: { wood: 512, console: 1024, gauge_emissive: 1024 },
    rules: [
      [/COLIDER|pulanumar/, null], [/Cube\.033.*negru/, 'cockpit_steering_wheel', 'bump_leather', 0], [/Cube\.033/, 'cockpit_steering_wheel_b', 'chrome', 0],
      [/^[FR][RL]_negru/, 'wheel_wheel_tire', 'tire', 1.5], [/^[FR][RL]_rims/, 'wheel_rim', 'rim', 0.7], [/^[FR][RL]_chrome/, 'wheel_rim_c', 'chrome', 1],
      [/primary/, 'lod0_body', 'body', 0.6], [/glass\.002/, 'cockpit_glassF', 'window', 0, (c) => c.lo[2] > 0.3 && c.hi[2] < 1.2 && c.lo[0] < 0 && c.hi[0] > 0], [/glass\.002/, 'lod0_lens', 'lens_clear', 1, (c) => c.hi[1] < 0.82], [/glass\.002/, 'lod0_glass', 'window', 0.5],
      [/oglinzi/, 'cockpit_mirrorL', 'mirrorLeft', 0, (c) => c.lo[0] > 0.5], [/oglinzi/, 'cockpit_mirrorR', 'mirrorRight', 0, (c) => c.hi[0] < -0.5], [/oglinzi/, 'cockpit_mirrorIn', 'mirrorMiddle', 0],
      [/_front_/, 'lod0_headlight', 'head_light', 1], [/_back_/, 'lod0_tail', 'tail_light_lod0', 1], [/_(left|right)_/, 'lod0_amber', 'lens_amber', 1],
      [/salon\.5/, 'cockpit_wood', 'wood', 0], [/salon\.4/, 'cockpit_console', 'console', 0], [/salon\.6/, 'cockpit_dials', 'gauge_emissive', 0], [/interior/, 'cockpit_inner', 'dash_plastic', 0.5], [/chrome/, 'lod0_chrome', 'chrome', 2], [/./, 'lod0_black', 'rubber_trim', 1.5],
    ],
  },
  p911: { // фарба лежить у спільній текстурі темним тоном: шматки цього тону стають кузовом, який можна фарбувати
    turn: (v) => v, paint: [24, 24, 24, 9], mat: { body: { color: [1, 1, 1], metal: 0.2, rough: 0.25 }, window: { color: [0.01, 0.01, 0.01] }, lens_clear: { rough: 0.05 }, tire: { rough: 0.9 }, rim: { metal: 0.5, rough: 0.35 }, dash_tex: { rough: 0.85 }, trim_tex: { rough: 0.6 }, trim_misc: { rough: 0.6 }, trim_floor: { rough: 0.8 } },
    tex: { tire: 512, rim: 512, rotor: 256, dash_tex: 512, trim_tex: 1024, trim_misc: 512, trim_floor: 512, badge: 512, head_light: 512, tail_light_lod0: 512, lights_glass: 512, caliper: 256 },
    rules: [
      [/mm_tyre$/, 'wheel_wheel_tire', 'tire', 0], [/mm_wheel$/, 'wheel_rim', 'rim', 0], [/mm_rotor$/, 'wheel_rotor', 'rotor', 0], [/TYRE.*mm_misc$/, 'wheel_caliper', 'caliper', 0],
      [/GLASS_FRONT/, 'cockpit_glassF', 'window', 0], [/HEADLIGHT_LENS/, 'lod0_lens', 'lens_clear', 0], [/MIRROR_GLASS_LEFT/, 'cockpit_mirrorL', 'mirrorLeft', 0], [/MIRROR_GLASS_RIGHT/, 'cockpit_mirrorR', 'mirrorRight', 0], [/mm_windows/, 'lod0_glass', 'window', 0],
      [/INTERIOR.*mm_cab/, null, null, 0, (c) => inBox(c, [0.15, 0.59, 0.14], [0.53, 0.97, 0.29]) || inBox(c, [-0.13, 1.1, 0.19], [0.13, 1.18, 0.24])], [/mm_cab/, 'cockpit_inner', 'dash_tex', 0],
      [/BRAKES/, 'lod0_tail', 'tail_light_lod0', 0], [/mm_lights/, 'lod0_headlight', 'head_light', 0, (c) => c.lo[2] > 1.4], [/mm_lights/, 'lod0_lens_r', 'lights_glass', 0], [/mm_badges/, 'lod0_badge', 'badge', 0], [/mm_chassis/, 'lod0_floor', 'trim_floor', 0],
      [/mm_ext/, 'lod0_body', 'body', 0, (c) => c.paint], [/mm_ext/, 'lod0_trim', 'trim_tex', 0], [/./, 'lod0_misc', 'trim_misc', 0],
    ],
  },
  g81: { // салон у моделі повний, прилади — екран (src/cabin.js); деталі від седана G80 і все під днищем зайві
    turn: (v) => v, mat: { body: { color: [0.015, 0.103, 0.19], metal: 0.3, rough: 0.25 }, window: {}, black_glass: { color: [0.01, 0.01, 0.012], rough: 0.05 }, lens_clear: { rough: 0.05 }, lens_red: { color: [0.35, 0.008, 0.008], rough: 0.2 }, trim_gloss: { color: [0.012, 0.012, 0.013], rough: 0.18 }, trim_carbon: { rough: 0.3 }, plastic2: { color: [0.022, 0.022, 0.024], rough: 0.55 }, rubber_trim: { color: [0.014, 0.014, 0.015], rough: 0.8 }, chrome: { color: [0.55, 0.55, 0.57], metal: 0.9, rough: 0.2 }, badge: { rough: 0.35 },
      tire: { color: [0.018, 0.018, 0.02], rough: 0.9 }, rim: { color: [0.16, 0.16, 0.17], metal: 0.85, rough: 0.3 }, rotor: { color: [0.2, 0.2, 0.21], metal: 0.8, rough: 0.4 }, caliper: { color: [0.42, 0.3, 0.02], metal: 0.2, rough: 0.35 }, head_light: { color: [0.8, 0.8, 0.8] }, tail_light_lod0: { color: [0.5, 0.008, 0.008], rough: 0.3 },
      leather_red: { color: [0.21, 0.004, 0.006], rough: 0.6 }, leather_black: { color: [0.022, 0.022, 0.024], rough: 0.65 }, bump_leather: { color: [0.024, 0.024, 0.026], rough: 0.8 }, bump_plastic: { color: [0.018, 0.018, 0.019], rough: 0.45 }, dash_plastic: { color: [0.02, 0.02, 0.021], rough: 0.75 }, cloth_black: { color: [0.02, 0.02, 0.022], rough: 0.95 }, metal_int: { color: [0.38, 0.38, 0.39], metal: 0.85, rough: 0.35 }, carbon_int: { rough: 0.3 }, interior: { rough: 0.7 }, belt: { rough: 0.8 }, gauge_emissive_signs: {}, screen: { color: [0.006, 0.006, 0.008], rough: 0.12 } },
    tex: { trim_carbon: 128, carbon_int: 128, badge: 512, badge_int: 256, interior: 512, belt: 256, gauge_emissive_signs: 512 },
    rules: [
      [/m3g80law_(?!diffuser)/, null], [/exhaust_|exh_muffler|undertray|driveshaft|fueltank|heatshield|bumperbar|reinforcement|(upper|lower)arm|transmission|transfercase|tierod|swaybar|subframe|strut_F|spring_R|shock_R|radsupport|hub_[FR]|halfshaft|law_diff |body_ground_detail|headlight_[LR]_LED_US|wipers|tailgate_top_[ab]|unused_screen/, null],
      [/law_Engine(_Alpha)?$|Heatshield$|platelight$|Badge_C$|shiftlight|Ignition$/, null],
      [/3_Wheel.*Root/, 'wheel_wheel_tire', 'tire', 4], [/rim_04.*(Rim|Screws|Vent)$/, 'wheel_rim', 'rim', 1.5], [/rim_04/, 'wheel_rim_badge', 'badge_wheel', 0.5], [/3_Wheel.*caliper/, 'wheel_caliper', 'caliper', 1.2], [/3_Wheel/, 'wheel_rotor', 'rotor', 1],
      [/dash_steer_c.*(Glass_Clear|digidash_screen|gauges_back|Wheel_Alpha|Signs)/, null], [/dash_steer_c.*Alcantara/, 'cockpit_steering_wheel', 'bump_leather', 0.3], [/(dash_steer_c|paddles).*Carbon/, 'cockpit_steering_wheel', 'carbon_int', 0.3], [/dash_steer_c.*Badge/, 'cockpit_steering_wheel', 'badge', 0], [/(dash_steer_c|paddles).*Alu/, 'cockpit_steering_wheel', 'metal_int', 0.4], [/(dash_steer_c|paddles).*Interior$/, 'cockpit_steering_wheel', 'interior', 0.3], [/dash_steer_c.*Logo/, 'cockpit_steering_wheel', 'badge_int', 0], [/dash_steer_c|paddles/, 'cockpit_steering_wheel', 'bump_plastic', 0.4],
      [/law_windshield /, 'cockpit_glassF', 'window', 0], [/intmirror.* mirror$/, 'cockpit_mirrorIn', 'mirrorMiddle', 0], [/mirror_L_a.* mirror$/, 'cockpit_mirrorL', 'mirrorLeft', 0], [/mirror_R_a.* mirror$/, 'cockpit_mirrorR', 'mirrorRight', 0],
      [/(tail|tailgate)lightglass/, 'lod0_lens', 'lens_clear', 0.5], [/running_rear$|law_chmsl$/, 'lod0_tail', 'tail_light_lod0', 0.4], [/law_taillight$|Glass_Red$/, 'lod0_red', 'lens_red', 0.4], [/running_front$|headlight_(low|high)$/, 'lod0_headlight', 'head_light', 0.4],
      [/Glass_Dark$/, 'lod0_glassR', 'black_glass', 0.3], [/Glass$/, 'lod0_glass', 'window', 0], [/Glass_(Clear|Saphir)$/, 'lod0_lens', 'lens_clear', 0.6], [/Lights_Common$|signal_[LR]$/, 'lod0_reflector', 'chrome', 0.8],
      [/ m3g81law$/, 'lod0_body', 'body', 0.25], [/Carbon_ext$/, 'lod0_carbon', 'trim_carbon', 0.5], [/(lettering|letter|logo)_.*Badge|logo_/, 'lod0_badge', 'badge', 0], [/(Alu|Chrome)_ext(\.\d+)?$/, 'lod0_chrome', 'chrome', 0.6], [/letter/, 'lod0_plastic', 'plastic2', 0.3],
      [/(mirror_[LR]_a|grille_a|body|door_..|fender_.|bumper_.|lip_a|skirts_a|diffuser_a|roof_a|spoiler_comp_a|exh_tips.*) .*Coloured_gloss$/, 'lod0_gloss', 'trim_gloss', 0.5],
      [/gauges_back$|digidash_screen$/, null], [/dash_b_screen/, 'cockpit_screen', 'screen', 0], [/Signs(_20)?$/, 'cockpit_signs', 'gauge_emissive_signs', 0, (c) => /20$/.test(c.id)], [/Signs$/, null], [/Ambilight$/, 'cockpit_ambient', 'ambient', 0.5],
      [/seat_.*Zone1$|seats_R.*Zone1$|doorpanel.*Zone1$|dash_b.*Zone1$/, 'cockpit_leather', 'leather_red', 0.6], [/Zone1_|Zone2_|Zone6$|mats.*Zone1$/, 'cockpit_leather2', 'leather_black', 0.6], [/Seatbelt/, 'cockpit_belt', 'belt', 0.5], [/Interior_Alu/, 'cockpit_metal', 'metal_int', 0.6], [/Carbon_int$/, 'cockpit_carbon', 'carbon_int', 0.4], [/Logo$/, 'cockpit_logo', 'badge_int', 0],
      [/Alcantara1$|Zone[45]$|Fabric$/, 'cockpit_cloth', 'cloth_black', 0.8], [/law_Interior$/, 'cockpit_inner_t', 'interior', 0.5], [/law_dash_|body_int|doorpanel|seat|sunvisor|intmirror|luggage|pedal|Interior/, 'cockpit_inner', 'dash_plastic', 0.6],
      [/tubs?_|body_ground/, 'lod0_floor', 'rubber_trim', 2], [/Coloured_(matte|gloss)(\.\d+)?$/, 'lod0_plastic', 'plastic2', 0.6], [/./, 'lod0_black', 'rubber_trim', 1],
    ],
  },
}[key];
const out = {}, tint = {}, px = new Map(), pixels = async (t) => { if (!px.has(t)) px.set(t, await sharp(Buffer.from(t.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true })); return px.get(t); }; let before = 0, after = 0;
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue; const M = node.getWorldMatrix(), nm = node.getName() + ' ' + (node.getParentNode()?.getName() ?? '');
  for (const p of mesh.listPrimitives()) {
    const m = p.getMaterial(), id = nm + ' ' + (m?.getName() ?? ''), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), n = P.getCount(), I = Uint32Array.from(p.getIndices()?.getArray() ?? { length: n }, (v, i) => v ?? i);
    const pos = [], nor = [], uv = [], v = [0, 0, 0], same = new Map(), rep = new Uint32Array(n), par = new Uint32Array(n).map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; before += I.length / 3; if (M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]) < 0) for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; // віддзеркалена деталь: вертаємо трикутники лицем назовні
    const xf = m.getBaseColorTextureInfo()?.getExtension('KHR_texture_transform'), so = xf?.getOffset() ?? [0, 0], ss = xf?.getScale() ?? [1, 1];
    for (let i = 0; i < n; i++) { P.getElement(i, v); const w = CFG.turn([0, 1, 2].map((r) => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r])); pos.push(...w); N.getElement(i, v); const q = CFG.turn([0, 1, 2].map((r) => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2]), true), l = Math.hypot(...q) || 1; nor.push(...q.map((x) => x / l)); if (U) { U.getElement(i, v); uv.push(v[0] * ss[0] + so[0], v[1] * ss[1] + so[1]); } else uv.push(0, 0); const k = w.map((x) => x.toFixed(4)).join(); if (!same.has(k)) same.set(k, i); rep[i] = same.get(k); }
    for (let i = 0; i < I.length; i += 3) { const a = find(rep[I[i]]); par[find(rep[I[i + 1]])] = a; par[find(rep[I[i + 2]])] = find(a); }
    const comp = new Map(); for (let i = 0; i < I.length; i += 3) { const r = find(rep[I[i]]); let c = comp.get(r); if (!c) comp.set(r, c = { id, lo: [9, 9, 9], hi: [-9, -9, -9], t: [] }); c.t.push(I[i], I[i + 1], I[i + 2]); for (let q = 0; q < 3; q++) for (let a = 0; a < 3; a++) { const x = pos[I[i + q] * 3 + a]; c.lo[a] = Math.min(c.lo[a], x); c.hi[a] = Math.max(c.hi[a], x); } }
    if (CFG.paint && m.getBaseColorTexture()) { const { data, info: { width: w, height: h } } = await pixels(m.getBaseColorTexture()); for (const c of comp.values()) { let ok = 0; for (let i = 0; i < c.t.length; i += 3) { const a = [0, 1].map((q) => (uv[c.t[i] * 2 + q] + uv[c.t[i + 1] * 2 + q] + uv[c.t[i + 2] * 2 + q]) / 3), o = (Math.min(h - 1, Math.floor((a[1] - Math.floor(a[1])) * h)) * w + Math.min(w - 1, Math.floor((a[0] - Math.floor(a[0])) * w))) * 3; if ([0, 1, 2].every((q) => Math.abs(data[o + q] - CFG.paint[q]) < CFG.paint[3])) ok++; } c.paint = ok > c.t.length / 6; } }
    const by = new Map(); for (const c of comp.values()) { const r = CFG.rules.find(([re, , , , test]) => re.test(id) && (!test || test(c))); if (!r[1]) continue; if (!by.has(r)) by.set(r, []); by.get(r).push(c); }
    for (const [r, cs] of by) { let idx = new Uint32Array(cs.flatMap((c) => c.t)); const [, name, mn, mm] = r;
      if (mm) idx = S.simplifyWithAttributes(idx, new Float32Array(pos), 3, new Float32Array(nor.flatMap((_, i) => (i % 3 ? [] : [nor[i], nor[i + 1], nor[i + 2], uv[i / 3 * 2], uv[i / 3 * 2 + 1]]))), 5, [0.004, 0.004, 0.004, 0.3, 0.3], null, 0, mm / 1000, ['Prune', 'ErrorAbsolute'])[0];
      const g = out[name + '|' + mn] ??= { name, mn, p: [], n: [], u: [], i: [] }, map = new Map(); tint[mn] ??= m;
      for (const i of idx) { if (!map.has(i)) { map.set(i, g.p.length / 3); g.p.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); g.n.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); g.u.push(uv[i * 2], uv[i * 2 + 1]); } g.i.push(map.get(i)); } after += idx.length / 3; }
  }
}
const D = new Document(), buf = D.createBuffer(), scene = D.createScene(), mats = {}; D.createExtension(EXTTextureWebP).setRequired(true); D.getRoot().getAsset().extras = doc.getRoot().getAsset().extras;
for (const g of Object.values(out)) {
  const s = tint[g.mn], o = CFG.mat[g.mn] ?? {}, T = s.getBaseColorTexture();
  if (!mats[g.mn]) { const a = s.getBaseColorFactor(), m = mats[g.mn] = D.createMaterial(g.mn).setBaseColorFactor([...(o.color ?? a.slice(0, 3)), a[3]]).setMetallicFactor(o.metal ?? 0).setRoughnessFactor(o.rough ?? 0.5).setAlphaMode(s.getAlphaMode()).setDoubleSided(s.getDoubleSided());
    if (T && CFG.tex[g.mn]) m.setBaseColorTexture(D.createTexture(g.mn).setMimeType('image/webp').setImage(await sharp(Buffer.from(T.getImage())).resize(CFG.tex[g.mn], CFG.tex[g.mn], { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer())); }
  const pr = D.createPrimitive().setMaterial(mats[g.mn]).setIndices(D.createAccessor().setType('SCALAR').setArray(g.p.length / 3 > 65535 ? new Uint32Array(g.i) : new Uint16Array(g.i)).setBuffer(buf)).setAttribute('POSITION', D.createAccessor().setType('VEC3').setArray(new Float32Array(g.p)).setBuffer(buf)).setAttribute('NORMAL', D.createAccessor().setType('VEC3').setArray(new Int8Array(g.n.map((x) => Math.round(x * 127)))).setNormalized(true).setBuffer(buf)).setAttribute('TEXCOORD_0', D.createAccessor().setType('VEC2').setArray(new Float32Array(g.u)).setBuffer(buf));
  scene.addChild(D.createNode(g.name + '_' + g.mn).setMesh(D.createMesh(g.name + '_' + g.mn).addPrimitive(pr))); console.log(g.name, g.mn, g.i.length / 3);
}
await io.write(dst, D); console.log(key, Math.round(before), '→', Math.round(after));
