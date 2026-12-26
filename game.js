/* Dead Shift — a cel-shaded raycaster zombies game on an open night-time town map.
   Made by TheLoneSurvivor. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const cv = $('view'), ctx = cv.getContext('2d');
const isTouch = matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window);
// last input used: 'touch', 'kb' (mouse + keyboard) or 'pad' (controller). Hybrid devices like the Legion Go switch live.
let inputMode = matchMedia('(pointer:fine)').matches ? 'kb' : isTouch ? 'touch' : 'kb';
function setInput(m) {
  if (m === inputMode) return;
  inputMode = m;
  document.body.classList.toggle('touch', m === 'touch');
  document.body.classList.toggle('pad', m === 'pad');
  if (typeof state !== 'undefined' && (state === 'play' || state === 'paused') && !editing) $('touch').style.display = m === 'touch' ? 'block' : 'none';
  if (m !== 'pad') for (const el of document.querySelectorAll('.pf')) el.classList.remove('pf');
}
addEventListener('pointerdown', e => setInput(e.pointerType === 'touch' ? 'touch' : e.pointerType === 'mouse' ? 'kb' : inputMode), true);
addEventListener('keydown', () => setInput('kb'), true);
const store = {
  get(k, d) { try { const v = localStorage.getItem('deadshift_' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('deadshift_' + k, JSON.stringify(v)); } catch (_) {} }
};

/* ---------- CrazyGames SDK (only active when the game runs on CrazyGames; does nothing on GitHub Pages) ---------- */
const CG = { on: false, env: 'disabled', playing: false, adActive: false, pendingStart: null, muted: false, loadOpen: false };
const cgSDK = () => (window.CrazyGames && window.CrazyGames.SDK) || null;
function cgTry(f) { if (!CG.on) return; try { const r = f(cgSDK()); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
CG.ready = (async () => {
  for (let i = 0; i < 60 && !cgSDK(); i++) await new Promise(r => setTimeout(r, 50)); // the SDK script loads async
  const sdk = cgSDK(); if (!sdk) return;
  try { await sdk.init(); } catch (_) { return; }
  CG.env = sdk.environment;
  CG.on = CG.env === 'crazygames' || CG.env === 'local';
  if (!CG.on) return;
  document.body.classList.add('cg');
  if (!CG.loaded) { CG.loadOpen = true; cgTry(s => s.game.loadingStart()); }
  const applyMute = () => { try { CG.muted = !!(sdk.game.settings && sdk.game.settings.muteAudio); } catch (_) {} cgAudio(); };
  applyMute(); cgTry(s => s.game.addSettingsChangeListener(applyMute));
  // opened from a CrazyGames invite: go straight to Join with the room code filled in
  let code = null; try { code = sdk.game.getInviteParam('room'); } catch (_) {}
  if (code && /^[A-Z0-9]{4}$/i.test(code)) CG.inviteCode = code.toUpperCase();
})();
function cgLoaded() { CG.loaded = true; if (CG.loadOpen) { CG.loadOpen = false; cgTry(s => s.game.loadingStop()); } }
function cgPlay(on) { if (CG.playing === on) return; CG.playing = on; cgTry(s => on ? s.game.gameplayStart() : s.game.gameplayStop()); }
function cgHappy() { cgTry(s => s.game.happytime()); }
function cgAudio() { if (master) master.gain.value = (CG.muted || CG.adActive) ? 0 : SET.vol; }
/* midgame ad at a natural break (after a game ends). cb runs when the ad is done, fails or is skipped. */
function cgMidgame(cb) {
  const sdk = cgSDK();
  if (!CG.on || !sdk) { cb(); return; }
  CG.adActive = true;
  const done = () => { if (!CG.adActive) return; CG.adActive = false; cgAudio(); cb(); if (CG.pendingStart) { const [i, m] = CG.pendingStart; CG.pendingStart = null; startGame(i, m); } };
  try {
    sdk.ad.requestAd('midgame', { adStarted: () => { cgAudio(); }, adFinished: done, adError: done });
  } catch (_) { done(); }
  setTimeout(done, 60000); // never leave the player stuck if the SDK goes quiet
}
function cgInviteLink(code) { try { return cgSDK().game.inviteLink({ room: code }); } catch (_) { return null; } }

/* ---------- assets ---------- */
const IMG_NAMES = ['z_walker','z_runner','z_brute','z_hound','z_bloater','g_pistol','g_shotgun','g_smg','g_zapper','g_rifle','g_lmg','g_sniper','g_launcher','g_magnum',
  'w_brick','w_shack','w_fence','w_door','t_grass','t_road','sky',
  'p_generator','p_skull','p_crate','p_vending','p_forge','p_tree','p_car','p_lamp','p_barrel'];
const SKIN_IMGS = ['g_pistol_gold','g_smg_neon'];
const MATE = ['mate_0','mate_1','mate_2','mate_3'];
// player characters: each has 4 frames (standing, walking, shooting, down) in assets/img
const CHARS = [
  { id: 'foreman', name: 'Foreman', sub: 'Night shift crew', img: 'mate' },
  { id: 'medic', name: 'Medic', sub: 'Paramedic', img: 'char_medic' },
  { id: 'mechanic', name: 'Mechanic', sub: 'Garage crew', img: 'char_mechanic' },
  { id: 'ranger', name: 'Ranger', sub: 'Wilderness ranger', img: 'char_ranger' },
  { id: 'trucker', name: 'Trucker', sub: 'Long-haul driver', img: 'char_trucker' }
];
const CHAR_IMGS = []; for (const c of CHARS) if (c.img !== 'mate') for (let i = 0; i < 4; i++) CHAR_IMGS.push(c.img + '_' + i);
const ZFRAMES = []; for (const t of ['walker','runner','brute','hound','bloater']) for (let i = 0; i < 4; i++) ZFRAMES.push('z_' + t + '_' + i);
const SND_NAMES = ['pistol','shotgun','smg','zapper','reload','empty','groan1','groan2','brute','zdeath','hit','hurt','buy','door',
  'generator','power','round','egg','crate','drink','gameover','step','slide','dig','hound','houndround','forge','breath','night','knife','menu'];
const IMG = {}, SND_RAW = {}, SND = {};
let loadedCount = 0;
const totalAssets = IMG_NAMES.length + SKIN_IMGS.length + ZFRAMES.length + MATE.length + CHAR_IMGS.length + SND_NAMES.length;
function tick() { loadedCount++; const pc = Math.round(loadedCount / totalAssets * 100); $('load').textContent = 'Loading ' + pc + '%'; $('loadBar').style.width = pc + '%'; }
function loadImg(n) {
  return new Promise(res => {
    const i = new Image();
    i.onload = () => { IMG[n] = i; tick(); res(); };
    i.onerror = () => { tick(); res(); };
    i.src = 'assets/img/' + n + '.png';
  });
}
function loadSnd(n) {
  return fetch('assets/sfx/' + n + '.mp3').then(r => r.ok ? r.arrayBuffer() : null)
    .then(b => { SND_RAW[n] = b; tick(); }).catch(() => tick());
}

/* ---------- audio ---------- */
let AC = null, master = null, ambSrc = null, menuSrc = null, menuGain = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = (CG.muted || CG.adActive) ? 0 : SET.vol; master.connect(AC.destination);
    for (const n of SND_NAMES) {
      const b = SND_RAW[n]; if (!b) continue;
      AC.decodeAudioData(b.slice(0)).then(buf => { SND[n] = buf; if (n === 'night' && state === 'play') startAmbient(); if (n === 'menu' && state !== 'play') startMenuMusic(); }).catch(() => {});
    }
  } catch (_) { AC = null; }
}
function play(n, vol = 1, rate = 1) {
  if (!AC || !SND[n] || vol <= 0.01) return null;
  const s = AC.createBufferSource(); s.buffer = SND[n]; s.playbackRate.value = rate;
  const g = AC.createGain(); g.gain.value = vol;
  s.connect(g); g.connect(master); s.start();
  return s;
}
/* main-menu music: loops on the menus, fades out when a game starts */
function startMenuMusic() {
  if (!AC || !SND.menu || menuSrc || state === 'play' || state === 'paused') return;
  if (AC.state === 'suspended') AC.resume().catch(() => {});
  const s = AC.createBufferSource(); s.buffer = SND.menu; s.loop = true; s.loopStart = 0.03; s.loopEnd = Math.max(1, SND.menu.duration - 0.03); // skip mp3 padding for a gapless loop
  const g = AC.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(SET.mus, AC.currentTime + 1.5);
  s.connect(g); g.connect(master); s.start(); menuSrc = s; menuGain = g;
}
function stopMenuMusic() {
  if (!menuSrc) return;
  const s = menuSrc, g = menuGain; menuSrc = menuGain = null;
  try { g.gain.cancelScheduledValues(AC.currentTime); g.gain.setValueAtTime(g.gain.value, AC.currentTime); g.gain.linearRampToValueAtTime(0, AC.currentTime + 0.6); s.stop(AC.currentTime + 0.65); } catch (_) { try { s.stop(); } catch (__) {} }
}
// browsers only allow sound after a tap, click or key press, so the music starts on the first one
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (state === 'title') { initAudio(); startMenuMusic(); } }, true);
function startAmbient() {
  if (!AC || !SND.night || ambSrc) return;
  const s = AC.createBufferSource(); s.buffer = SND.night; s.loop = true; s.playbackRate.value = CUR.amb || 1;
  const g = AC.createGain(); g.gain.value = SET.amb; s.connect(g); g.connect(master); s.start(); ambSrc = s; ambGain = g;
}
function playAt(n, x, y, vol = 1, rate = 1) {
  const d = Math.hypot(x - P.x, y - P.y);
  return play(n, vol * Math.max(0, 1 - d / 18), rate);
}

/* ---------- art ---------- */
const WALL_LV = 16, SPR_LV = 10;
let FOG = [14, 16, 30];
function shadeSet(src, levels, max = 0.96) {
  const out = [];
  for (let i = 0; i < levels; i++) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const g = c.getContext('2d'); g.drawImage(src, 0, 0);
    const a = i / (levels - 1) * max;
    if (a > 0) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(' + FOG + ',' + a + ')'; g.fillRect(0, 0, c.width, c.height); }
    out.push(c);
  }
  return out;
}
function tinted(src, color, a) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = color; g.globalAlpha = a; g.fillRect(0, 0, c.width, c.height);
  return c;
}
function perm(src, f) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  try { const d = g.getImageData(0, 0, c.width, c.height), p = d.data; for (let i = 0; i < p.length; i += 4) f(p, i); g.putImageData(d, 0, 0); } catch (_) {}
  return c;
}
function pixels(src, size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0, size, size);
  try { return new Uint32Array(g.getImageData(0, 0, size, size).data.buffer); } catch (_) { return new Uint32Array(size * size).fill(0xff203020); }
}
function fallbackImg(w, h, fill) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = fill; g.fillRect(4, 4, w - 8, h - 8); g.lineWidth = 6; g.strokeStyle = '#000'; g.strokeRect(4, 4, w - 8, h - 8);
  return c;
}
function dropIcon(label, bg) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d'); g.translate(48, 48);
  g.beginPath();
  for (let i = 0; i < 24; i++) { const r = i % 2 ? 30 : 44, a = i / 24 * Math.PI * 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fillStyle = bg; g.fill(); g.lineWidth = 6; g.strokeStyle = '#0d0c0b'; g.stroke();
  g.font = '30px Bangers, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeText(label, 0, 2); g.fillStyle = '#fff'; g.fillText(label, 0, 2);
  return c;
}
function moundImg(cols) {
  cols = cols || ['#3a2a1c', '#4a3622', '#2c2015'];
  const c = document.createElement('canvas'); c.width = 96; c.height = 34;
  const g = c.getContext('2d');
  g.fillStyle = cols[0]; g.strokeStyle = '#0d0c0b'; g.lineWidth = 4;
  g.beginPath(); g.ellipse(48, 26, 44, 9, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  for (let i = 0; i < 9; i++) { const x = 12 + i * 9 + Math.random() * 4, y = 18 + Math.random() * 8, r = 4 + Math.random() * 5; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = i % 2 ? cols[1] : cols[2]; g.fill(); g.stroke(); }
  return c;
}
const ART = {};
const ZRATIO = { walker: 1.0, runner: 1.01, brute: 1.04, hound: 1.0, bloater: 1.03 };
const TS = 64;
function buildArt() {
  for (const n of IMG_NAMES) if (!IMG[n]) IMG[n] = fallbackImg(128, n[0] === 'g' ? 128 : 192, '#7a6');
  ART.walls = { 1: shadeSet(IMG.w_brick, WALL_LV), 2: shadeSet(IMG.w_shack, WALL_LV), 3: shadeSet(IMG.w_door, WALL_LV), 4: shadeSet(IMG.w_fence, WALL_LV) };
  ART.TEX = IMG.w_brick.width;
  ART.grass = pixels(IMG.t_grass, TS); ART.road = pixels(IMG.t_road, TS);
  for (const n of ['z_walker','z_runner','z_brute','z_hound','z_bloater','p_generator','p_skull','p_crate','p_vending','p_forge','p_tree','p_car','p_lamp','p_barrel']) ART[n] = shadeSet(IMG[n], SPR_LV, 0.92);
  ART.v_revive = shadeSet(perm(IMG.p_vending, (p, i) => { const r = p[i]; p[i] = Math.min(255, r * 1.05); p[i + 1] = Math.min(255, r * 0.85 + p[i + 1] * 0.3); p[i + 2] *= 0.4; }), SPR_LV, 0.92);
  ART.v_legs = shadeSet(perm(IMG.p_vending, (p, i) => { const r = p[i]; p[i] = p[i + 1] * 0.5; p[i + 1] = Math.min(255, r); p[i + 2] *= 0.5; }), SPR_LV, 0.92);
  ART.v_quick = shadeSet(perm(IMG.p_vending, (p, i) => { const r = p[i]; p[i] = p[i + 2] * 0.6; p[i + 1] = Math.min(255, p[i + 1] * 1.1 + r * 0.15); p[i + 2] = r; }), SPR_LV, 0.92);
  ART.v_iron = ART.p_vending;
  ART.v_rapid = shadeSet(perm(IMG.p_vending, (p, i) => { const r = p[i], g = p[i + 1]; p[i] = Math.min(255, r * 1.1 + 30); p[i + 1] = Math.min(255, g * 0.7 + r * 0.25); p[i + 2] *= 0.25; }), SPR_LV, 0.92);
  for (const n of ['z_walker','z_runner','z_brute','z_hound','z_bloater']) ART[n + '_f'] = tinted(IMG[n], '#fff', 0.55);
  for (const n of ['g_pistol','g_shotgun','g_smg','g_zapper','g_rifle','g_lmg','g_sniper','g_launcher','g_magnum']) { ART[n] = Array(SPR_LV).fill(IMG[n]); ART[n + '_up'] = tinted(IMG[n], '#b14bff', 0.28); }
  ART.mound = ART.mound0 = shadeSet(moundImg(), SPR_LV, 0.9);
  ART.mate = MATE.every(n => IMG[n]) ? MATE.map(n => shadeSet(IMG[n], 8, 0.9)) : null;
  ART.mateC = { foreman: ART.mate };
  ART.zf = {};
  for (const t of ['walker','runner','brute','hound','bloater']) {
    const fr = [0, 1, 2, 3].map(i => IMG['z_' + t + '_' + i]);
    if (fr.every(Boolean)) ART.zf[t] = { arr: fr.map(f => shadeSet(f, 8, 0.9)), flash: fr.map(f => tinted(f, '#fff', 0.55)), ratio: ZRATIO[t] || 1 };
  }
  ART.drops = { max: dropIcon('AMMO', '#e3261b'), insta: dropIcon('KILL', '#7a1fd6'), dbl: dropIcon('x2', '#ffd21a'), nuke: dropIcon('BOOM', '#ff7a00') };
}

/* ---------- characters: each has 4 frames (standing, walking, shooting, down) in assets/img ---------- */
const charDef = id => CHARS.find(c => c.id === id) || CHARS[0];
function charFrames(id) { // shaded frames for drawing a teammate in the world
  if (!ART.mate) return null;
  const c = charDef(id);
  if (!ART.mateC[c.id]) { const fr = [0, 1, 2, 3].map(i => IMG[c.img + '_' + i]); ART.mateC[c.id] = fr.every(Boolean) ? fr.map(f => shadeSet(f, 8, 0.9)) : ART.mate; }
  return ART.mateC[c.id];
}
function charImg(id) { const c = charDef(id); return IMG[c.img + '_0'] || IMG.mate_0 || null; }
let charChoice = null;
function pickedChar() { const c = charChoice || store.get('char', 'foreman'); return CHARS.some(x => x.id === c) ? c : 'foreman'; }

/* ---------- map themes (textures for the extra maps are drawn in code) ---------- */
let DIRT = ['#3a2a1c', '#5a4530'];
const INK = '#0d0c0b';
function cnv(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
function speckle(g, w, h, r, n, cols, sz) { for (let i = 0; i < n; i++) { g.fillStyle = cols[(r() * cols.length) | 0]; const q = sz * (0.4 + r()); g.fillRect(r() * w, r() * h, q, q); } }
function snowCap(src, depth, seed) {
  return cnv(src.width, src.height, (g, w, h) => {
    g.drawImage(src, 0, 0, w, h); g.fillStyle = 'rgba(170,215,255,.22)'; g.fillRect(0, 0, w, h);
    const r = rng(seed || 7); g.fillStyle = '#eef6ff'; g.strokeStyle = INK; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-2, -2);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, depth + r() * depth * 0.6 + (r() < 0.25 ? depth * 1.1 : 0));
    g.lineTo(w + 2, -2); g.closePath(); g.fill(); g.stroke();
  });
}
function blocks(g, w, h, rows, top, bot, seed) {
  const r = rng(seed), bh = h / rows, bw = w / 2;
  for (let y = 0; y < rows; y++) for (let x = -1; x < 3; x++) {
    const bx = x * bw + (y % 2 ? bw / 2 : 0), by = y * bh;
    const gr = g.createLinearGradient(bx, by, bx, by + bh); gr.addColorStop(0, top); gr.addColorStop(1, bot);
    g.fillStyle = gr; g.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
    g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(bx + 1.5, by + 1.5, bw - 3, bh - 3);
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.beginPath(); g.moveTo(bx + 8, by + 7); g.lineTo(bx + 14 + r() * 16, by + 6); g.stroke();
  }
}
function cracks(g, w, h, r, n, col) {
  g.strokeStyle = col; g.lineWidth = 1.5;
  for (let i = 0; i < n; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 22; y += (r() - 0.5) * 22; g.lineTo(x, y); } g.stroke(); }
}
const TEXGEN = {
  ice: () => cnv(128, 128, (g, w, h) => { g.fillStyle = '#7fbfe0'; g.fillRect(0, 0, w, h); blocks(g, w, h, 4, '#d2f0ff', '#62a8d2', 11); cracks(g, w, h, rng(12), 8, 'rgba(25,70,115,.7)'); }),
  snowGround: () => cnv(128, 128, (g, w, h) => { const r = rng(41); g.fillStyle = '#dce8f4'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 600, ['#cbd9ea', '#eef5fc', '#c0d1e6', '#fafdff'], 5); for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(150,175,205,.45)'; g.beginPath(); g.ellipse(r() * w, r() * h, 7 + r() * 10, 3 + r() * 3, 0, 0, 7); g.fill(); } }),
  snowPath: () => cnv(128, 128, (g, w, h) => { const r = rng(43); g.fillStyle = '#a7b9cc'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 500, ['#95a9bf', '#b8c8d8', '#8a9fb6', '#c7d4e1'], 5); g.fillStyle = 'rgba(70,90,115,.55)'; for (let i = 0; i < 10; i++) { const x = 20 + (i % 2) * 70 + r() * 20, y = i * 13; g.beginPath(); g.ellipse(x, y, 5, 8, 0.2, 0, 7); g.fill(); } }),
  lake: () => cnv(128, 128, (g, w, h) => { const r = rng(45); const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#8cc7e6'); gr.addColorStop(1, '#5d9fc8'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; for (let i = 0; i < 9; i++) { const y = r() * h, x = r() * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 18 + r() * 30, y - 6 - r() * 8); g.stroke(); } cracks(g, w, h, r, 6, 'rgba(20,60,100,.6)'); }),
  hull: () => cnv(128, 128, (g, w, h) => {
    const r = rng(21); g.fillStyle = '#8d949c'; g.fillRect(0, 0, w, h);
    for (const [x, y, pw, ph] of [[0, 0, 64, 48], [64, 0, 64, 48], [0, 60, 128, 30], [0, 90, 48, 38], [48, 90, 80, 38]]) {
      const gr = g.createLinearGradient(x, y, x, y + ph); gr.addColorStop(0, '#bcc3cb'); gr.addColorStop(1, '#767d85');
      g.fillStyle = gr; g.fillRect(x + 2, y + 2, pw - 4, ph - 4); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
      g.fillStyle = '#3b3f45'; for (const [rx, ry] of [[x + 7, y + 7], [x + pw - 7, y + 7], [x + 7, y + ph - 7], [x + pw - 7, y + ph - 7]]) { g.beginPath(); g.arc(rx, ry, 2.2, 0, 7); g.fill(); }
    }
    g.fillStyle = '#2a6fd6'; g.fillRect(0, 49, 128, 10); g.strokeStyle = INK; g.lineWidth = 2.5; g.strokeRect(-2, 49, 132, 10);
    speckle(g, w, h, r, 160, ['rgba(0,0,0,.09)', 'rgba(255,255,255,.08)'], 3);
  }),
  console: () => cnv(128, 128, (g, w, h) => {
    const r = rng(31); g.fillStyle = '#2b3038'; g.fillRect(0, 0, w, h);
    for (const [x, y, sw, sh, c] of [[10, 12, 48, 30, '#2fe0b0'], [70, 12, 48, 30, '#4aa8ff'], [10, 52, 108, 16, '#ffb020']]) {
      g.fillStyle = '#0a0f14'; g.fillRect(x, y, sw, sh); g.fillStyle = c; g.globalAlpha = 0.9;
      for (let i = 0; i < 4; i++) g.fillRect(x + 4, y + 4 + i * (sh - 6) / 4, (sw - 8) * (0.3 + r() * 0.7), Math.max(2, (sh - 6) / 4 - 2));
      g.globalAlpha = 1; g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x, y, sw, sh);
    }
    for (let i = 0; i < 14; i++) { const x = 12 + (i % 7) * 16, y = 80 + ((i / 7) | 0) * 18; g.fillStyle = ['#e3261b', '#ffd21a', '#3fae3a', '#2a7de1', '#cfd6de'][(r() * 5) | 0]; g.fillRect(x, y, 10, 10); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x, y, 10, 10); }
    g.fillStyle = '#5a616b'; g.fillRect(0, 118, 128, 10); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(-2, 118, 132, 12); g.strokeRect(1.5, -2, 125, 132);
  }),
  bulkhead: () => cnv(128, 128, (g, w, h) => {
    g.fillStyle = '#6d747c'; g.fillRect(0, 0, w, h);
    g.save(); g.beginPath(); g.rect(8, 8, 112, 112); g.clip();
    for (let i = -128; i < 256; i += 24) { g.fillStyle = '#ffc629'; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 12, 0); g.lineTo(i - 116, 128); g.lineTo(i - 128, 128); g.closePath(); g.fill(); }
    g.restore();
    g.fillStyle = '#9aa1a9'; g.fillRect(24, 24, 80, 80); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(24, 24, 80, 80); g.strokeRect(8, 8, 112, 112);
    g.beginPath(); g.moveTo(64, 24); g.lineTo(64, 104); g.stroke();
    g.fillStyle = '#e3261b'; g.beginPath(); g.arc(64, 40, 6, 0, 7); g.fill(); g.stroke();
  }),
  pipes: () => cnv(128, 128, (g, w, h) => {
    g.fillStyle = '#454c54'; g.fillRect(0, 0, w, h);
    for (const [y, c, t] of [[18, '#b9c0c8', 12], [44, '#d06a2a', 10], [72, '#b9c0c8', 16], [102, '#3a87d6', 9]]) {
      const gr = g.createLinearGradient(0, y - t / 2, 0, y + t / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, c); gr.addColorStop(1, '#222222');
      g.fillStyle = gr; g.fillRect(0, y - t / 2, w, t); g.strokeStyle = INK; g.lineWidth = 2.5; g.strokeRect(-2, y - t / 2, w + 4, t);
      for (let x = 20; x < w; x += 48) { g.fillStyle = '#2a2e33'; g.fillRect(x, y - t / 2 - 3, 8, t + 6); g.strokeRect(x, y - t / 2 - 3, 8, t + 6); }
    }
    g.fillStyle = '#ffd21a'; g.beginPath(); g.arc(110, 86, 4, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  }),
  deck: () => cnv(128, 128, (g, w, h) => {
    g.fillStyle = '#7a8189'; g.fillRect(0, 0, w, h); g.fillStyle = '#979ea6';
    for (let y = 4; y < h; y += 10) for (let x = ((y / 10) % 2) * 5; x < w; x += 10) { g.save(); g.translate(x, y); g.rotate(0.7); g.fillRect(-3, -1, 6, 2); g.restore(); }
    g.strokeStyle = '#26292d'; g.lineWidth = 3; for (const [x, y] of [[0, 0], [64, 0], [0, 64], [64, 64]]) g.strokeRect(x + 1.5, y + 1.5, 61, 61);
  }),
  grate: () => cnv(128, 128, (g, w, h) => {
    g.fillStyle = '#2f343a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5c636b'; g.lineWidth = 3;
    for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    g.fillStyle = '#ffc629'; g.fillRect(0, 0, w, 6); g.fillRect(0, 64, w, 6);
  }),
  skyIce: () => cnv(1024, 360, (g, w, h) => {
    const r = rng(51), gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#040918'); gr.addColorStop(0.65, '#10264a'); gr.addColorStop(1, '#2c5878');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 280; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.3 + r() * 0.7).toFixed(2) + ')'; const q = r() < 0.1 ? 2 : 1; g.fillRect(r() * w, r() * h * 0.7, q, q); }
    const TAU = Math.PI * 2;
    for (const [c, y0, a] of [['80,255,170', 120, 0.34], ['160,100,255', 88, 0.22]]) for (let k = 0; k < 3; k++) {
      g.beginPath(); for (let x = -64; x <= w + 64; x += 8) { const y = y0 + k * 14 + Math.sin(x / w * TAU * 3 + k) * 22 + Math.sin(x / w * TAU * 11) * 7; x > -64 ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.strokeStyle = 'rgba(' + c + ',' + (a - k * 0.08).toFixed(2) + ')'; g.lineWidth = 26 - k * 6; g.stroke();
    }
    for (const [n, base, amp, col, seed] of [[9, 40, 120, '#35597c', 71], [14, 18, 70, '#22405f', 73]]) {
      const rr = rng(seed), pk = []; for (let i = 0; i < n; i++) pk.push(amp * (0.45 + rr() * 0.55)); pk.push(pk[0]);
      const jit = []; for (let i = 0; i < n; i++) jit.push((rr() - 0.5) * w / n * 0.4); jit.push(jit[0]);
      const peaks = pk.map((v, i) => [i / n * w + jit[i], h - base - v]);
      const valley = i => [(peaks[i][0] + peaks[i + 1][0]) / 2, h - base + 10];
      g.beginPath(); g.moveTo(peaks[0][0] - w / n / 2, h); g.lineTo(peaks[0][0] - w / n / 2, h - base + 10);
      for (let i = 0; i < n; i++) { g.lineTo(peaks[i][0], peaks[i][1]); const v = valley(i); g.lineTo(v[0], v[1]); }
      g.lineTo(peaks[n][0], peaks[n][1]); g.lineTo(peaks[n][0] + w / n / 2, h - base + 10); g.lineTo(peaks[n][0] + w / n / 2, h); g.closePath();
      g.fillStyle = col; g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
      for (let i = 0; i <= n; i++) {
        const [px, py] = peaks[i], d = (h - base + 10 - py) * 0.32, sw = w / n / 2 * 0.32;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + sw, py + d); g.lineTo(px + sw * 0.4, py + d * 0.8); g.lineTo(px, py + d * 1.05); g.lineTo(px - sw * 0.5, py + d * 0.78); g.lineTo(px - sw, py + d); g.closePath();
        g.fillStyle = '#eaf3ff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
      }
    }
  }),
  skySpace: () => cnv(1024, 360, (g, w, h) => {
    const r = rng(61), gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#020208'); gr.addColorStop(1, '#0a1030');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const neb = g.createRadialGradient(820, 120, 10, 820, 120, 180); neb.addColorStop(0, 'rgba(190,70,255,.35)'); neb.addColorStop(1, 'rgba(190,70,255,0)'); g.fillStyle = neb; g.fillRect(600, 0, 424, 320);
    for (let i = 0; i < 420; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.3 + r() * 0.7).toFixed(2) + ')'; const q = r() < 0.08 ? 2 : 1; g.fillRect(r() * w, r() * h, q, q); }
    const ex = 420, ey = h + 250, er = 380;
    const glow = g.createRadialGradient(ex, ey, er - 10, ex, ey, er + 40); glow.addColorStop(0, 'rgba(110,190,255,.7)'); glow.addColorStop(1, 'rgba(110,190,255,0)'); g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.save(); g.beginPath(); g.arc(ex, ey, er, 0, 7); g.closePath(); const sea = g.createLinearGradient(0, ey - er, 0, h); sea.addColorStop(0, '#3f8fe0'); sea.addColorStop(1, '#173f86'); g.fillStyle = sea; g.fill(); g.clip();
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 3 ? '#4f9a46' : '#c8a76a'; g.beginPath(); g.ellipse(ex - 300 + r() * 600, ey - er + 20 + r() * 90, 30 + r() * 70, 10 + r() * 22, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(ex - 340 + r() * 680, ey - er + 10 + r() * 100, 20 + r() * 60, 4 + r() * 6, 0, 0, 7); g.fill(); }
    g.restore(); g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(ex, ey, er, 0, 7); g.stroke();
    g.fillStyle = '#d8d8d0'; g.beginPath(); g.ellipse(160, 70, 8, 26, 0, 0, 7); g.fill(); g.stroke();
  })
};
const THEME_SRC = {
  town: () => ({ walls: { 1: IMG.w_brick, 2: IMG.w_shack, 3: IMG.w_door, 4: IMG.w_fence }, g: [IMG.t_grass, IMG.t_road, IMG.t_road], sky: IMG.sky, mound: null, dirt: ['#3a2a1c', '#5a4530'] }),
  ice: () => ({ walls: { 1: TEXGEN.ice(), 2: snowCap(IMG.w_shack, 16, 3), 3: snowCap(IMG.w_door, 10, 5), 4: snowCap(IMG.w_fence, 12, 9) }, g: [TEXGEN.snowGround(), TEXGEN.snowPath(), TEXGEN.lake()], sky: TEXGEN.skyIce(), mound: ['#c9d8e8', '#e8f1fa', '#a8bdd3'], dirt: ['#e6f0fa', '#b9cbe0'] }),
  shuttle: () => ({ walls: { 1: TEXGEN.hull(), 2: TEXGEN.console(), 3: TEXGEN.bulkhead(), 4: TEXGEN.pipes() }, g: [TEXGEN.deck(), TEXGEN.grate(), TEXGEN.grate()], sky: TEXGEN.skySpace(), mound: ['#4b5058', '#6a7078', '#33373d'], dirt: ['#8d949c', '#ffb020'] })
};
const themeCache = {};
function applyTheme(id) {
  let t = themeCache[id];
  if (!t) {
    const src = (THEME_SRC[id] || THEME_SRC.town)();
    const keep = FOG; FOG = (MAPS[id] || MAPS.town).fog;
    const walls = {}; for (const k in src.walls) walls[k] = shadeSet(src.walls[k].width === ART.TEX ? src.walls[k] : cnv(ART.TEX, ART.TEX, g => g.drawImage(src.walls[k], 0, 0, ART.TEX, ART.TEX)), WALL_LV);
    FOG = keep;
    let top = (MAPS[id] || MAPS.town).skyTop || '#0b0b1c';
    try { const c = cnv(1, 1, g => g.drawImage(src.sky, 0, 0, src.sky.width, 4, 0, 0, 1, 1)), d = c.getContext('2d').getImageData(0, 0, 1, 1).data; top = 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')'; } catch (_) {}
    t = themeCache[id] = { skyTop: top, walls, ground: src.g.map(i => pixels(i, TS)), sky: src.sky, mound: src.mound ? shadeSet(moundImg(src.mound), SPR_LV, 0.9) : ART.mound0, dirt: src.dirt, fog: (MAPS[id] || MAPS.town).fog };
    if (id === 'ice') { t.tree = shadeSet(tinted(IMG.p_tree, '#eef6ff', 0.42), SPR_LV, 0.92); t.car = shadeSet(tinted(IMG.p_car, '#eef6ff', 0.38), SPR_LV, 0.92); }
    else if (id === 'shuttle') { t.car = shadeSet(perm(IMG.p_crate, (p, i) => { const v = (p[i] + p[i + 1] + p[i + 2]) / 3; p[i] = v * 0.8; p[i + 1] = v * 0.88; p[i + 2] = Math.min(255, v * 1.05); }), SPR_LV, 0.92); }
  }
  ART.walls = t.walls; ART.gtex = t.ground; ART.sky = t.sky; ART.skyTop = t.skyTop; ART.mound = t.mound; DIRT = t.dirt; FOG = t.fog;
  ART.tree = t.tree || ART.p_tree; ART.car = t.car || ART.p_car;
}

/* ---------- map ---------- */
const MW = 40, MH = 40, WH = 1.45;
const MAPS = window.DS_MAPS, MAP_ORDER = window.DS_MAP_ORDER;
let CUR = MAPS.town, ZONE = CUR.zone;
let map, ground = new Uint8Array(MW * MH), light = new Float32Array(MW * MH);
const DOORS_DEF = [
  { id: 'a', tiles: [[20, 9], [20, 10]], cost: 750, link: ['A', 'B'] },
  { id: 'b', tiles: [[9, 20], [10, 20]], cost: 750, link: ['A', 'C'] },
  { id: 'c', tiles: [[29, 20], [30, 20]], cost: 1000, link: ['B', 'D'] },
  { id: 'd', tiles: [[20, 29], [20, 30]], cost: 1250, link: ['C', 'D'] }
];
const VS = 0.78, CZ = 0.8, CZ_SLIDE = 0.46; // vertical scale and eye heights (1 unit is about 1.9 m)
let DOORS = DOORS_DEF;
function setMap(id) {
  CUR = MAPS[id] || MAPS.town; ZONE = CUR.zone; applyTheme(CUR.id);
  DOORS = CUR.doors ? CUR.doors.map(([id2, tiles, cost, link]) => ({ id: id2, tiles, cost, link })) : DOORS_DEF;
}
function buildMap() {
  map = Array.from({ length: MH }, () => new Uint8Array(MW));
  for (let i = 0; i < 40; i++) { map[0][i] = map[MH - 1][i] = map[i][0] = map[i][MW - 1] = 4; map[i][20] = 4; map[20][i] = 4; }
  for (const [x0, y0, x1, y1, t] of CUR.walls) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) map[y][x] = t;
  for (const d of DOORS) { d.open = false; for (const [x, y] of d.tiles) map[y][x] = 3; }
  ground.fill(0);
  for (const [x0, y0, x1, y1, v] of CUR.ground) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ground[y * MW + x] = v;
}
const roomAt = (x, y) => x < 20 ? (y < 20 ? 'A' : 'C') : (y < 20 ? 'B' : 'D');
const pass = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH && map[y][x] === 0;
/* zombies plan their route around solid props (trees, cars, machines), not only walls */
const pblock = new Uint8Array(MW * MH);
const passZ = (x, y) => pass(x, y) && !pblock[y * MW + x];
function buildPropBlock() {
  pblock.fill(0);
  const open = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH && (map[y][x] === 0 || map[y][x] === 3); // gates count as open
  const reach = () => { // tiles reachable from the spawn, gates open, around blocked props
    const seen = new Uint8Array(MW * MH), q = [(CUR.spawn[1] | 0) * MW + (CUR.spawn[0] | 0)]; seen[q[0]] = 1;
    while (q.length) { const c = q.pop(), cx = c % MW, cy = c / MW | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy, i = ny * MW + nx; if (open(nx, ny) && !pblock[i] && !seen[i]) { seen[i] = 1; q.push(i); } } }
    return seen;
  };
  const base = reach();
  for (const p of props) {
    if (!p.solid || p.solid < 0.3) continue;
    const tiles = [];
    for (let y = Math.max(0, (p.y - p.solid - 1) | 0); y <= Math.min(MH - 1, (p.y + p.solid + 1) | 0); y++)
      for (let x = Math.max(0, (p.x - p.solid - 1) | 0); x <= Math.min(MW - 1, (p.x + p.solid + 1) | 0); x++) {
        const i = y * MW + x;
        if (pblock[i] || !open(x, y) || map[y][x] === 3) continue;
        if ((x === (p.x | 0) && y === (p.y | 0)) || Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) < p.solid + 0.2) tiles.push(i);
      }
    for (const i of tiles) pblock[i] = 1;
    const now = reach(); let cut = false;
    for (let i = 0; i < MW * MH && !cut; i++) if (base[i] && !pblock[i] && !now[i]) cut = true;
    if (cut) for (const i of tiles) pblock[i] = 0; // never block a passage completely
  }
  flowCache.clear();
}
function openRooms() {
  const s = new Set(['A']); let ch = true;
  while (ch) { ch = false; for (const d of DOORS) if (d.open) { const [a, b] = d.link; if (s.has(a) && !s.has(b)) { s.add(b); ch = true; } if (s.has(b) && !s.has(a)) { s.add(a); ch = true; } } }
  return s;
}
const doorCenter = d => [d.tiles.reduce((s, t) => s + t[0], 0) / d.tiles.length + 0.5, d.tiles.reduce((s, t) => s + t[1], 0) / d.tiles.length + 0.5];
function buildLight() {
  light.fill(0);
  if (!power) return;
  for (const p of props) if (p.t === 'lamp') {
    for (let y = Math.max(0, (p.y | 0) - 5); y <= Math.min(MH - 1, (p.y | 0) + 5); y++)
      for (let x = Math.max(0, (p.x | 0) - 5); x <= Math.min(MW - 1, (p.x | 0) + 5); x++) {
        const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y); if (d < 5) light[y * MW + x] = Math.min(0.85, light[y * MW + x] + (1 - d / 5) * 0.75);
      }
  }
}

/* ---------- weapons ---------- */
const WEAP = {
  pistol:  { name: 'Rust Revolver', up: 'Hellfire Revolver', dmg: 45, pellets: 1, spread: 0.012, rate: 0.3, mag: 8, res: 64, reload: 1.3, img: 'g_pistol', snd: 'pistol', vol: 0.8, cost: 0, ammo: 250, gw: 0.34, gh: 0.52, gx: 0.6, mx: 0.44, my: 0.04 },
  smg:     { name: 'Scrap SMG', up: 'Scrapstorm', dmg: 30, pellets: 1, spread: 0.04, rate: 0.085, mag: 30, res: 180, reload: 1.7, img: 'g_smg', snd: 'smg', vol: 0.6, cost: 1000, ammo: 500, gw: 0.62, gh: 0.5, gx: 0.55, mx: 0.47, my: 0.14 },
  shotgun: { name: 'Boomstick', up: 'Doomstick', dmg: 32, pellets: 8, spread: 0.1, rate: 0.8, mag: 6, res: 42, reload: 2.1, img: 'g_shotgun', snd: 'shotgun', vol: 0.9, cost: 1500, ammo: 750, gw: 0.66, gh: 0.58, gx: 0.53, mx: 0.47, my: 0.04 },
  magnum:  { name: 'Hand Cannon', up: 'The Judge', dmg: 210, pellets: 1, spread: 0.01, rate: 0.42, mag: 6, res: 48, reload: 1.8, img: 'g_magnum', snd: 'pistol', pitch: 0.72, vol: 1, cost: 0, ammo: 0, kick: 0.05, gw: 0.4, gh: 0.6, gx: 0.58, mx: 0.5, my: 0.04 },
  rifle:   { name: 'Ripper AR', up: 'Ripsaw', dmg: 55, pellets: 1, spread: 0.022, rate: 0.11, mag: 30, res: 240, reload: 2.0, img: 'g_rifle', snd: 'smg', pitch: 0.8, vol: 0.7, cost: 0, ammo: 0, kick: 0.012, gw: 0.6, gh: 0.58, gx: 0.55, mx: 0.47, my: 0.1 },
  lmg:     { name: 'Grinder LMG', up: 'Meat Grinder', dmg: 62, pellets: 1, spread: 0.05, rate: 0.095, mag: 75, res: 300, reload: 3.6, img: 'g_lmg', snd: 'smg', pitch: 0.68, vol: 0.75, cost: 0, ammo: 0, kick: 0.016, gw: 0.72, gh: 0.64, gx: 0.55, mx: 0.45, my: 0.03 },
  sniper:  { name: 'Longshot', up: 'Widowmaker', dmg: 560, pellets: 1, spread: 0.002, rate: 1.05, mag: 5, res: 30, reload: 2.6, img: 'g_sniper', snd: 'pistol', pitch: 0.55, vol: 1, cost: 0, ammo: 0, pierce: 3, headMul: 3, kick: 0.07, gw: 0.66, gh: 0.58, gx: 0.53, mx: 0.47, my: 0.04 },
  launcher:{ name: 'Boomtube', up: 'Big Bertha', dmg: 750, pellets: 1, spread: 0.01, rate: 0.95, mag: 4, res: 16, reload: 2.8, img: 'g_launcher', snd: 'shotgun', pitch: 0.65, vol: 1, cost: 0, ammo: 0, splash: 2.4, kick: 0.06, gw: 0.42, gh: 0.66, gx: 0.56, mx: 0.43, my: 0.03 },
  zapper:  { name: 'The Zapper', up: 'Zapper Supreme', dmg: 1200, pellets: 1, spread: 0, rate: 0.55, mag: 6, res: 36, reload: 2.3, img: 'g_zapper', snd: 'zapper', vol: 0.8, cost: 0, ammo: 0, pierce: true, gw: 0.42, gh: 0.66, gx: 0.56, mx: 0.43, my: 0.03 }
};
// forged guns get stronger as the rounds climb, so late rounds stay a fight instead of a reload grind
const forgeMul = id => id === 'zapper' ? 2.3 : Math.min(4.6, 2.3 + Math.max(0, round - 10) * 0.12);
const stat = g => { const w = WEAP[g.id]; return g.up ? { dmg: w.dmg * forgeMul(g.id), mag: Math.ceil(w.mag * 1.5), res: Math.ceil(w.res * (g.id === 'zapper' ? 1.6 : 2.2)), name: w.up } : { dmg: w.dmg, mag: w.mag, res: w.res, name: w.name }; };
// mystery crate: what can come out, and how often
const CRATE_POOL = [['smg', 12], ['shotgun', 12], ['magnum', 14], ['rifle', 16], ['lmg', 12], ['sniper', 10], ['launcher', 10], ['zapper', 6]];
function crateRoll(have) {
  const pool = CRATE_POOL.filter(([id]) => !(id === 'zapper' && have && have.includes('zapper')));
  let r = Math.random() * pool.reduce((t, e) => t + e[1], 0);
  for (const [id, w] of pool) { r -= w; if (r <= 0) return id; }
  return pool[0][0];
}
const PERKS = {
  revive: { name: 'Second Wind', cost: 1500, desc: 'Get back up once when you go down.', col: '#e8b51a', tag: 'SW', power: false },
  legs:   { name: 'Long Legs', cost: 2000, desc: 'Endless sprint, faster feet.', col: '#3fae3a', tag: 'LL', power: true },
  iron:   { name: 'Iron Gut', cost: 2500, desc: 'You can take twice the beating.', col: '#e3261b', tag: 'IG', power: true },
  quick:  { name: 'Quick Hands', cost: 3000, desc: 'Reloads twice as fast.', col: '#2a7de1', tag: 'QH', power: true },
  rapid:  { name: 'Trigger Happy', cost: 2000, desc: 'Every gun fires a third faster.', col: '#ff7a00', tag: 'TH', power: true }
};

/* ---------- state ---------- */
let state = 'title';
let W = 400, H = 240, K = 0.66, zbuf = new Float32Array(W), horizon = 120, floorImg = null, floorBuf = null;
const BASE_HP = 180; // a walker hits for 34: you survive 5 hits and go down on the 6th (Iron Gut doubles it)
const P = { x: 11.5, y: 11.5, a: -Math.PI / 2, cz: CZ, hp: BASE_HP, maxHp: BASE_HP, lastHurt: -9, points: 500, guns: [], cur: 0, cd: 0, reloading: 0, recoil: 0, flash: 0, bob: 0, perks: {}, kills: 0, swap: 0, stam: 4, sprint: false, slideT: 0, slideCd: 0, sdx: 0, sdy: 0, sspd: 0, knifeCd: 0, knifeT: 0, stepAcc: 0, winded: false };
const STAM = 4, PITCH_MAX = 0.42; // P.pitch moves the horizon by this share of the screen height (up/down look)
let zombies = [], props = [], drops = [], parts = [], beams = [], mounds = [];
let round = 0, toSpawn = 0, spawnT = 0, breakT = 0, houndRound = false, power = false, gensOn = 0, skullsShot = 0, eggDone = false, zapperClaimed = false;
let padAds = false, storm = false, adsIn = false, headT = 0, frozeMsgT = 0, zcv = null;
let insta = 0, dbl = 0, time = 0, hitT = 0, hurtFlash = 0, flicker = 0, groanBudget = 0, white = 0, lastKill = null;
let flow = new Int16Array(MW * MH), flowTile = -1;
let firing = false, keys = {}, turnIn = 0, pitchIn = 0, moveX = 0, moveY = 0, slideReq = false, knifeReq = false;
const DEF_SET = { mus: 0.6, lookY: true, invY: false, lookTouch: 1, lookMouse: 1, lookPad: 1, rumble: true, vol: 0.85, amb: 0.5, gfx: 'med', cross: 'plus', ccol: '#ffffff', autoSprint: true, fps: false, btnOp: 1 };
let SET = Object.assign({}, DEF_SET, store.get('settings', {}));
const GFX = { low: 180, med: 240, high: 320 };
let pausedAt = 0, sprintLock = false, editing = false, ambGain = null, fpsN = 0, fpsT = 0;
let crate = null, pedestal = null, forge = null;
let msgT = 0;

function resize() {
  checkRotate();
  const ar = Math.max(0.5, vw() / Math.max(1, vh()));
  H = GFX[SET.gfx] || 240; W = Math.max(Math.round(H * 0.85), Math.min(Math.round(H * 2.2), Math.round(H * ar)));
  cv.width = W; cv.height = H; K = 0.5 * W / (H * VS); zbuf = new Float32Array(W);
  floorImg = ctx.createImageData(W, H); floorBuf = new Uint32Array(floorImg.data.buffer);
  ctx.imageSmoothingEnabled = false;
}

/* ---------- world setup ---------- */
function newGame() {
  power = false; buildMap(); P.pitch = 0; P.ads = 0; P.kick = 0; adsIn = false; $('bAim').classList.remove('on');
  Object.assign(P, { x: CUR.spawn[0], y: CUR.spawn[1], a: -Math.PI / 2, cz: CZ, hp: BASE_HP, maxHp: BASE_HP, lastHurt: -9, points: 500, cur: 0, cd: 0, reloading: 0, recoil: 0, flash: 0, perks: {}, kills: 0, swap: 0, stam: STAM, sprint: false, slideT: 0, slideCd: 0, knifeCd: 0, knifeT: 0, winded: false });
  P.guns = [{ id: 'pistol', mag: WEAP.pistol.mag, res: WEAP.pistol.res, up: false }];
  zombies = []; drops = []; parts = []; beams = []; mounds = [];
  round = 0; gensOn = 0; skullsShot = 0; eggDone = false; zapperClaimed = false; insta = 0; dbl = 0; time = 0; white = 0;
  const S = (t, x, y, o) => Object.assign({ t, x, y }, o || {});
  const C = CUR.core;
  props = [
    ...C.buy.map(([x, y, w]) => S('buy', x, y, { w })),
    ...C.gen.map(([x, y]) => S('gen', x, y, { on: false, solid: 0.45 })),
    ...C.perk.map(([x, y, perk]) => S('perk', x, y, { perk, solid: 0.42 })),
    S('crate', C.crate[0], C.crate[1], { cost: 950, solid: 0.5, st: 'idle', timer: 0, show: null }),
    S('forge', C.forge[0], C.forge[1], { cost: 5000, solid: 0.5 }),
    ...C.skull.map(([x, y]) => S('skull', x, y, { shot: false })),
    S('pedestal', C.pedestal[0], C.pedestal[1]),
    ...(CUR.trap ? [S('trap', CUR.trap.at[0], CUR.trap.at[1], { kind: CUR.trap.kind, cost: CUR.trap.cost, name: CUR.trap.name, on: 0, cd: 0 })] : [])
  ];
  storm = false;
  const SOLID = { tree: 0.32, car: 0.75, barrel: 0.3, lamp: 0.18 };
  for (const k of ['tree', 'car', 'barrel', 'lamp']) for (const [x, y] of (CUR.decor[k] || [])) props.push(S(k, x, y, { solid: SOLID[k] }));
  crate = props.find(p => p.t === 'crate'); pedestal = props.find(p => p.t === 'pedestal'); forge = props.find(p => p.t === 'forge');
  buildPropBlock(); buildLight(); buildMini();
  computeFlow(true);
  updatePerksHud(); updateObjective();
  nextRound();
}

function nextRound() {
  round++;
  houndRound = round % 5 === 0;
  const np = Math.max(1, allPlayers().length), more = 1 + 0.55 * (np - 1); // more players, bigger horde
  toSpawn = houndRound ? 5 + round + 3 * (np - 1) : Math.round(Math.min(6 + round * 3 + Math.floor(round * round * 0.15), 90) * more);
  storm = !!(CUR.hazard === 'blizzard' && !houndRound && round >= 4 && round % 4 === 0);
  spawnT = houndRound ? 3.5 : 2.5; breakT = 0;
  roundFx();
}
function roundFx() {
  $('round').textContent = round;
  if (houndRound) { showMsg('ROUND ' + round, 'Something is howling…', 3); play('houndround', 1); white = 0.6; }
  else if (storm) { showMsg('ROUND ' + round, 'Whiteout. They slow down in the blizzard, but you can barely see.', 3); play('round', 0.8, 0.85); }
  else { showMsg('ROUND ' + round, round === 1 ? CUR.txt.r1 : '', 2.6); play('round', 0.8); }
}
const hpFor = n => n < 10 ? 100 + (n - 1) * 60 : (100 + 9 * 60) * Math.pow(1.1, n - 9);

function spawnPoint(minD, maxD) {
  const open = openRooms();
  const tg = targets(); const c = tg.length ? tg[Math.random() * tg.length | 0] : P;
  const fl = getFlow(c.x, c.y);
  for (let i = 0; i < 60; i++) {
    const ang = Math.random() * Math.PI * 2, d = minD + Math.random() * (maxD - minD);
    const x = c.x + Math.cos(ang) * d, y = c.y + Math.sin(ang) * d, tx = x | 0, ty = y | 0;
    if (!pass(tx, ty) || !open.has(roomAt(tx, ty)) || !freeAt(x, y, 0.3) || fl[ty * MW + tx] < 0) continue;
    if (props.some(p => p.solid && Math.hypot(p.x - x, p.y - y) < p.solid + 0.5)) continue;
    return [x, y];
  }
  return null;
}
function spawnZombie() {
  const hp = hpFor(round);
  if (houndRound) {
    const s = spawnPoint(5, 11); if (!s) return false;
    zombies.push({ id: NET.zid++, type: 'hound', x: s[0], y: s[1], hp: hp * 0.45, maxHp: hp * 0.45, spd: Math.min(4.4, 3.6 + round * 0.03), h: 0.62, r: 0.28, dmg: 22, cd: 0.6, pts: 80, rise: 1, dead: 0, atk: 0.8, flashT: 0, groanT: Math.random() * 2, ph: Math.random() * 6 });
    white = 0.35; sparkle(s[0], s[1], 0.3, '#ff7a00', 18, 3); playAt('hound', s[0], s[1], 1);
    return true;
  }
  const s = spawnPoint(6.5, 15); if (!s) return false;
  const r = Math.random();
  let type = 'walker';
  if (round >= 10 && Math.random() < Math.min(0.14, 0.06 + (round - 10) * 0.006)) type = 'bloater';
  else if (round >= 6 && r < Math.min(0.18, 0.04 + round * 0.01)) type = 'brute';
  else if (round >= 3 && r < 0.4) type = 'runner';
  const T = {
    walker: { hp, spd: Math.min(1.8, 0.9 + round * 0.07) * (round > 6 && Math.random() < 0.3 ? 1.5 : 1), h: 0.92, r: 0.27, dmg: 34, cd: 1.0, pts: 60 },
    runner: { hp: hp * 0.65, spd: Math.min(3.3, 2.3 + round * 0.04), h: 0.88, r: 0.25, dmg: 22, cd: 0.7, pts: 80 },
    brute:  { hp: hp * 4.5, spd: 1.0 + Math.min(0.6, round * 0.02), h: 1.22, r: 0.38, dmg: 50, cd: 1.3, pts: 250 },
    bloater: { hp: hp * 1.6, spd: 1.25, h: 1.0, r: 0.33, dmg: 0, cd: 9, pts: 140 }
  }[type];
  zombies.push(Object.assign({ id: NET.zid++, type, x: s[0], y: s[1], maxHp: T.hp, rise: 0, dead: 0, atk: 0.6, flashT: 0, groanT: 2 + Math.random() * 5, ph: Math.random() * 6 }, T));
  mounds.push({ x: s[0], y: s[1], t: 8 });
  playAt('dig', s[0], s[1], 0.9, 0.9 + Math.random() * 0.2);
  if (type === 'brute') setTimeout(() => playAt('brute', s[0], s[1], 1), 600);
  return true;
}

/* ---------- flow field ---------- */
function computeFlow(force) {
  if (force) flowCache.clear();
  const t = (P.y | 0) * MW + (P.x | 0);
  if (!force && t === flowTile) return;
  flowTile = t; flow.fill(-1);
  const q = new Int16Array(MW * MH); let h = 0, n = 0;
  flow[t] = 0; q[n++] = t;
  while (h < n) {
    const c = q[h++], cx = c % MW, cy = c / MW | 0, v = flow[c] + 1;
    for (let k = 0; k < 4; k++) { const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0); if (!pass(nx, ny)) continue; const i = ny * MW + nx; if (flow[i] < 0) { flow[i] = v; q[n++] = i; } }
  }
}

const flowCache = new Map();
function getFlow(x, y) {
  const t = (y | 0) * MW + (x | 0);
  let f = flowCache.get(t); if (f) return f;
  f = new Int16Array(MW * MH).fill(-1);
  const q = new Int16Array(MW * MH); let h = 0, n = 0;
  if (t >= 0 && t < MW * MH) { f[t] = 0; q[n++] = t; }
  while (h < n) {
    const c = q[h++], cx = c % MW, cy = c / MW | 0, v = f[c] + 1;
    for (let k = 0; k < 4; k++) { const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0); if (!passZ(nx, ny)) continue; const i = ny * MW + nx; if (f[i] < 0) { f[i] = v; q[n++] = i; } }
  }
  if (flowCache.size > 24) flowCache.clear();
  flowCache.set(t, f); return f;
}
/* ---------- collision ---------- */
function freeAt(x, y, r) {
  return pass((x - r) | 0, (y - r) | 0) && pass((x + r) | 0, (y - r) | 0) && pass((x - r) | 0, (y + r) | 0) && pass((x + r) | 0, (y + r) | 0);
}
function tryMove(e, dx, dy, r) {
  if (freeAt(e.x + dx, e.y, r)) e.x += dx;
  if (freeAt(e.x, e.y + dy, r)) e.y += dy;
}
function pushFromProps(e, r, zed) {
  for (const p of props) if (p.solid) {
    if (zed && (p.t === 'tree' || e.ghost > 0)) continue; // zombies path around trees but can never get caught on a trunk; a zombie that stops making progress squeezes past any prop
    const ox = e.x - p.x, oy = e.y - p.y, d = Math.hypot(ox, oy), min = p.solid + r;
    if (d < min && d > 0.001) tryMove(e, ox / d * (min - d), oy / d * (min - d), r * 0.9);
  }
}

/* ---------- raycast ---------- */
function castDist(a) {
  const rdx = Math.cos(a), rdy = Math.sin(a);
  let mx = P.x | 0, my = P.y | 0;
  const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
  let sx, sy, sdx, sdy;
  if (rdx < 0) { sx = -1; sdx = (P.x - mx) * ddx; } else { sx = 1; sdx = (mx + 1 - P.x) * ddx; }
  if (rdy < 0) { sy = -1; sdy = (P.y - my) * ddy; } else { sy = 1; sdy = (my + 1 - P.y) * ddy; }
  for (let i = 0; i < 90; i++) {
    if (sdx < sdy) { sdx += ddx; mx += sx; if (!pass(mx, my)) return sdx - ddx; }
    else { sdy += ddy; my += sy; if (!pass(mx, my)) return sdy - ddy; }
  }
  return 90;
}

/* ---------- combat ---------- */
function addPoints(n) { P.points += n * (dbl > 0 ? 2 : 1); }
function fire() {
  const g = P.guns[P.cur], w = WEAP[g.id], st = stat(g);
  if (P.reloading > 0 || P.cd > 0 || P.swap > 0 || P.knifeT > 0) return;
  if (P.sprint) { P.sprint = false; P.cd = 0.12; return; }
  if (g.mag <= 0) { play('empty', 0.7); P.cd = 0.3; if (g.res > 0) startReload(); return; }
  g.mag--; P.cd = w.rate * (g.up && g.id !== 'shotgun' ? 0.85 : 1) * (P.perks.rapid ? 0.75 : 1); P.recoil = 1; P.flash = 0.06;
  play(w.snd, w.vol, ((g.up ? 0.85 : 0.94) + Math.random() * 0.12) * (w.pitch || 1));
  { const k = (w.kick || 0.025) * (P.ads > 0.5 ? 0.6 : 1); P.kick = Math.min(0.2, (P.kick || 0) + k); P.a = wrap(P.a + (Math.random() - 0.5) * k * 0.6); } // aim kick
  rumble(g.id === 'shotgun' ? 120 : g.id === 'zapper' ? 160 : 50, g.id === 'shotgun' || g.id === 'zapper' ? 0.6 : 0.15, 0.35);
  let hitAny = false;
  const moving = Math.hypot(moveX + padMX, moveY + padMY) > 0.2 || keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD;
  for (let p = 0; p < w.pellets; p++) {
    const a = P.a + (Math.random() - 0.5) * 2 * w.spread * (moving ? 1.4 : 1) * (P.slideT > 0 ? 1.6 : 1) * (P.ads > 0.5 ? 0.45 : 1);
    const wall = castDist(a);
    const cands = [];
    for (const z of zombies) {
      if (z.dead || z.rise < 0.55) continue;
      const dx = z.x - P.x, dy = z.y - P.y, d = Math.hypot(dx, dy);
      if (d > wall) continue;
      const off = Math.abs(wrap(Math.atan2(dy, dx) - a));
      if (off < Math.atan2(z.r, d) && aimY(d, z.h, 0.35)) {
        const yHit = P.cz + ((P.pitch || 0) + (P.kick || 0)) * d / VS; // height the shot passes at
        cands.push([d, z, yHit >= z.h * 0.74 && off < Math.atan2(z.r * 0.5, d)]);
      }
    }
    if (power && !eggDone) for (const s of props) {
      if (s.t !== 'skull' || s.shot) continue;
      const dx = s.x - P.x, dy = s.y - P.y, d = Math.hypot(dx, dy);
      if (d > wall + 0.3) continue;
      if (Math.abs(wrap(Math.atan2(dy, dx) - a)) < Math.atan2(0.22, d) && aimY(d, 0.32, 0.6)) cands.push([d, s]);
    }
    cands.sort((u, v) => u[0] - v[0]);
    if (w.splash) { // launcher: blows up at the first thing it meets
      const first = cands.find(c => c[1].t !== 'skull'), ed = first ? first[0] : Math.max(0.5, wall - 0.25);
      explode(P.x + Math.cos(a) * ed, P.y + Math.sin(a) * ed, w.splash, st.dmg, 0);
      if (first) hitAny = true;
      continue;
    }
    for (const [d, o, head] of (w.pierce === true ? cands : cands.slice(0, w.pierce || 1))) {
      if (o.t === 'skull') { shootSkull(o, false, 'shot'); continue; }
      const hm = head ? (w.headMul || (w.pellets > 1 ? 1.5 : g.id === 'zapper' ? 1 : 2)) : 1;
      damage(o, st.dmg * hm * (d > 9 && w.pellets > 1 ? 0.5 : 1), false, undefined, head); hitAny = true;
      if (head) headT = 0.15;
    }
    if (w.pierce) beams.push({ t: 0.12 });
  }
  if (hitAny) { hitT = 0.12; play('hit', 0.45, 0.9 + Math.random() * 0.2); }
  if (g.mag === 0 && g.res > 0) setTimeout(() => { if (state === 'play' && P.guns[P.cur] === g && g.mag === 0) startReload(); }, 250);
}
/* up/down aim: is the crosshair (screen centre) over something of height h standing d away?
   With the camera level this is always true, so aiming works exactly as before. */
function aimY(d, h, margin) {
  const pc = (P.pitch || 0) + (P.kick || 0), k = VS / Math.max(0.3, d);
  return (P.cz - h - margin) * k + pc <= 0 && (P.cz + margin) * k + pc >= 0;
}
function knife() {
  if (P.knifeCd > 0 || P.swap > 0) return;
  P.knifeCd = 0.6; P.knifeT = 0.28; P.sprint = false; P.reloading = 0;
  let best = null, bd = 1.55;
  for (const z of zombies) {
    if (z.dead || z.rise < 0.55) continue;
    const dx = z.x - P.x, dy = z.y - P.y, d = Math.hypot(dx, dy);
    if (d < bd && Math.abs(wrap(Math.atan2(dy, dx) - P.a)) < 0.7) { bd = d; best = z; }
  }
  play('knife', 0.85, 0.9 + Math.random() * 0.2);
  if (best) { damage(best, 150 + round * 12, true); hitT = 0.12; }
  else if (power && !eggDone) for (const sk of props) {
    if (sk.t !== 'skull' || sk.shot) continue;
    const dx = sk.x - P.x, dy = sk.y - P.y, d = Math.hypot(dx, dy);
    if (d < 1.7 && Math.abs(wrap(Math.atan2(dy, dx) - P.a)) < 0.8) { shootSkull(sk, false, 'knife'); break; }
  }
}
function damage(z, dmg, melee, from, head) {
  if (z.dead) return;
  if (NET.role === 'client') { z.flashT = 0.08; z.hitA = 0.16; blood(z, 4); netSend({ t: 'hit', id: z.id, d: dmg, m: melee ? 1 : 0, h: head ? 1 : 0 }); return; }
  const credit = (n, kill) => { if (!from) { addPoints(n); if (kill) P.kills++; } else netTo(from, { t: 'pts', n: n * (dbl > 0 ? 2 : 1), k: kill ? 1 : 0 }); };
  z.hp -= insta > 0 ? 1e9 : dmg; z.flashT = 0.08; z.hitA = 0.16;
  { const a = Math.atan2(z.y - P.y, z.x - P.x); tryMove(z, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.22); }
  blood(z, 4);
  if (z.hp <= 0) {
    z.dead = 0.001; lastKill = [z.x, z.y];
    credit(z.pts + (melee ? 70 : 0) + (head ? 50 : 0), true);
    if (z.type === 'bloater') explode(z.x, z.y, 2.3, z.maxHp * 0.6, 55, from);
    playAt('zdeath', z.x, z.y, 0.8, 0.9 + Math.random() * 0.2);
    blood(z, 12);
    if (!houndRound && Math.random() < 0.045 && drops.length < 2) {
      const types = ['max', 'insta', 'dbl', 'nuke'];
      drops.push({ k: types[Math.random() * 4 | 0], x: z.x, y: z.y, t: 25 });
    }
  } else credit(10, false);
}
/* explosions: the launcher's shells and popping Bloaters. Host decides the damage. */
function explode(x, y, r, dmg, hurtN, from) {
  boomFx(x, y, r);
  if (NET.role === 'client') { if (!hurtN) netSend({ t: 'boomAt', x, y, r, d: dmg }); return; }
  netBroadcast({ t: 'boom', x, y, r });
  for (const z of zombies) { if (z.dead || z.rise < 0.55) continue; const d = Math.hypot(z.x - x, z.y - y); if (d < r) damage(z, dmg * (1 - d / r * 0.5), false, from); }
  if (hurtN) for (const t of allPlayers()) { if (t.down) continue; const d = Math.hypot(t.x - x, t.y - y); if (d < r) { const n = Math.round(hurtN * (1 - d / r * 0.5)); if (t.id === NET.id) hurt(n); else netTo(t.id, { t: 'hurt', n }); } }
}
function boomFx(x, y, r) {
  playAt('shotgun', x, y, 1, 0.5); white = Math.max(white, 0.25);
  for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, v = Math.random() * r * 1.6; parts.push({ x, y, z: 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 1 + Math.random() * 2.5, life: 0.5 + Math.random() * 0.4, c: Math.random() < 0.5 ? '#ff7a00' : '#ffd21a', s: 0.06, g: -3 }); }
}
/* each map's trap: fire barrels, a steam vent, or the airlock purge */
function activateTrap(from) {
  const tr = props.find(p => p.t === 'trap'); if (!tr || tr.on > 0 || tr.cd > 0) return false;
  tr.by = from && from !== NET.id ? from : undefined;
  if (tr.kind === 'purge') {
    tr.on = 1.2; tr.cd = 60; white = 0.6; play('power', 1, 0.6);
    for (const z of zombies) if (!z.dead && roomAt(z.x | 0, z.y | 0) === 'D') damage(z, 1e9, false, tr.by);
    showMsg('AIRLOCK PURGED', 'Everything in ' + ZONE.D + ' was blown into space.', 2.4);
  } else { tr.on = 20; tr.cd = 40; play('power', 0.8, tr.kind === 'fire' ? 0.8 : 1.2); showMsg(tr.name.toUpperCase(), 'Lure them in.', 1.8); }
  return true;
}
function trapTick(dt) {
  const tr = props.find(p => p.t === 'trap'); if (!tr) return;
  if (tr.on > 0) {
    tr.on -= dt;
    if (tr.kind !== 'purge') {
      if (Math.random() < dt * 30) { const a = Math.random() * 6.28, d = Math.random() * 2.4; parts.push({ x: tr.x + Math.cos(a) * d, y: tr.y + Math.sin(a) * d, z: 0.05, vx: 0, vy: 0, vz: 1.5 + Math.random(), life: 0.6, c: tr.kind === 'fire' ? (Math.random() < 0.5 ? '#ff7a00' : '#ffd21a') : '#e8f4ff', s: 0.07, g: 0 }); }
      if (NET.role !== 'client') for (const z of zombies) { if (z.dead || z.rise < 0.55) continue; if (Math.hypot(z.x - tr.x, z.y - tr.y) < 2.6) damage(z, Math.max(500, z.maxHp * 1.2) * dt, false, tr.by); }
    }
    if (tr.on <= 0) tr.cd = Math.max(tr.cd, 0.01);
  } else if (tr.cd > 0) tr.cd = Math.max(0, tr.cd - dt);
}
function blood(z, n) {
  const fire = z.type === 'hound';
  for (let i = 0; i < n; i++) parts.push({ x: z.x, y: z.y, z: z.h * (0.5 + Math.random() * 0.4), vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2, vz: Math.random() * 2, life: 0.6 + Math.random() * 0.4, c: fire ? (Math.random() < 0.5 ? '#ff7a00' : '#ffd21a') : (Math.random() < 0.6 ? '#7a0d0d' : '#4b7a1c'), s: 0.04 + Math.random() * 0.04 });
}
function sparkle(x, y, h, c, n, spd = 1.5) {
  for (let i = 0; i < n; i++) parts.push({ x, y, z: h, vx: (Math.random() - 0.5) * spd, vy: (Math.random() - 0.5) * spd, vz: 1 + Math.random() * 2, life: 0.8 + Math.random() * 0.6, c, s: 0.035, g: -0.5 });
}
function dirt(x, y, n) {
  for (let i = 0; i < n; i++) parts.push({ x: x + (Math.random() - 0.5) * 0.5, y: y + (Math.random() - 0.5) * 0.5, z: 0.02, vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.5) * 1.6, vz: 1.5 + Math.random() * 2.5, life: 0.7 + Math.random() * 0.5, c: DIRT[Math.random() < 0.5 ? 0 : 1], s: 0.05 + Math.random() * 0.05 });
}
function startReload() {
  const g = P.guns[P.cur], st = stat(g);
  if (P.reloading > 0 || g.mag >= st.mag || g.res <= 0) return;
  P.reloading = WEAP[g.id].reload * (P.perks.quick ? 0.5 : 1);
  play('reload', 0.7, P.perks.quick ? 1.4 : 1);
}
function finishReload() {
  const g = P.guns[P.cur], st = stat(g);
  const n = Math.min(st.mag - g.mag, g.res); g.mag += n; g.res -= n;
}
function swapGun(i) {
  if (P.guns.length < 2) return;
  const n = i === undefined ? (P.cur + 1) % P.guns.length : i;
  if (n === P.cur || n >= P.guns.length) return;
  P.cur = n; P.reloading = 0; P.swap = 0.35;
}
function giveGun(id) {
  const w = WEAP[id];
  const have = P.guns.findIndex(g => g.id === id);
  if (have >= 0) { const g = P.guns[have], st = stat(g); g.mag = st.mag; g.res = st.res; P.cur = have; }
  else if (P.guns.length < 2) { P.guns.push({ id, mag: w.mag, res: w.res, up: false }); P.cur = P.guns.length - 1; }
  else P.guns[P.cur] = { id, mag: w.mag, res: w.res, up: false };
  P.reloading = 0; P.swap = 0.35;
}
function hurt(n) {
  rumble(220, 0.8, 0.5);
  if (P.hp <= 0 || P.down || P.dead) return;
  P.hp -= n; P.lastHurt = time; hurtFlash = 1;
  play('hurt', 0.8, 0.9 + Math.random() * 0.2);
  if (P.hp <= 0) {
    if (P.perks.revive) {
      delete P.perks.revive; updatePerksHud();
      P.hp = P.maxHp; white = 0.8; showMsg('SECOND WIND', 'Back on your feet. Don\'t waste it.', 2.4);
      for (const z of zombies) if (!z.dead && Math.hypot(z.x - P.x, z.y - P.y) < 3.5) { const a = Math.atan2(z.y - P.y, z.x - P.x); tryMove(z, Math.cos(a) * 2.5, Math.sin(a) * 2.5, 0.22); }
    } else if (NET.role !== 'solo') goDown(); else die();
  }
}
function genOn(p) {
  if (p.on && p.counted) return;
  p.on = true; p.counted = true; gensOn++; playAt('generator', p.x, p.y, 1); sparkle(p.x, p.y, 0.9, '#ffd21a', 14);
  if (gensOn >= 3 && NET.role !== 'client') setTimeout(powerOn, 900);
  else if (gensOn < 3) showMsg((CUR.id === 'shuttle' ? 'POWER CELL ' : 'GENERATOR ') + gensOn + ' / 3', '', 1.8);
  updateObjective();
}
function powerOn() { if (power) return; power = true; buildLight(); play('power', 1); flicker = 1.2; showMsg('POWER RESTORED', CUR.txt.power, 3.5); cgHappy(); updateObjective(); }
function openDoor(d) {
  if (d.open) return;
  const before = openRooms();
  d.open = true; for (const [x, y] of d.tiles) map[y][x] = 0;
  play('door', 0.9); computeFlow(true); buildMini();
  const nr = d.link.find(r => !before.has(r));
  if (nr) showMsg(ZONE[nr].toUpperCase(), '', 1.8);
}
function shootSkull(s, remote, how) {
  how = how || 'shot';
  const q = CUR.quest || 'shoot', sks = props.filter(p => p.t === 'skull');
  if (q === 'knife' && how !== 'knife') { if (time > frozeMsgT) { frozeMsgT = time + 4; showMsg('FROZEN SOLID', 'Bullets bounce off. Try a blade.', 1.8); } return; }
  if (NET.role === 'client' && !remote) { netSend({ t: 'skull', i: props.indexOf(s), k: how }); if (q !== 'order') s.shot = true; return; }
  if (s.shot) return;
  if (q === 'order' && sks.indexOf(s) !== skullsShot) { // wrong skull: they all go dark again
    for (const k of sks) k.shot = false; skullsShot = 0; play('empty', 0.9, 0.6); sparkle(s.x, s.y, 0.4, '#e3261b', 18);
    showMsg('WRONG ORDER', 'The skulls go dark. Start again with the brightest.', 2.2); updateObjective(); return;
  }
  s.shot = true; skullsShot++;
  play('egg', 0.9); sparkle(s.x, s.y, 0.4, '#7dff6a', 24);
  if (skullsShot >= 3) { eggDone = true; showMsg('THE SKULLS ARE PLEASED', CUR.txt.egg, 3.5); cgHappy(); sparkle(pedestal.x, pedestal.y, 0.5, '#86f7e4', 30); }
  else showMsg('SKULL ' + skullsShot + ' / 3', '', 1.8);
  updateObjective();
}

/* ---------- interaction ---------- */
function nearestUse() {
  let best = null, bd = 9;
  const fx = Math.cos(P.a), fy = Math.sin(P.a);
  const consider = (o, x, y, reach) => {
    const dx = x - P.x, dy = y - P.y, d = Math.hypot(dx, dy);
    if (d > reach) return;
    const dot = (dx * fx + dy * fy) / (d || 1);
    if (d > 0.9 && dot < 0.3) return;
    const score = d - dot * 0.5;
    if (score < bd) { bd = score; best = o; }
  };
  for (const d of DOORS) if (!d.open) { const [x, y] = doorCenter(d); consider({ k: 'door', d }, x, y, 1.9); }
  if (!P.down) for (const m of Object.values(NET.players)) if (m.down && !m.dead) consider({ k: 'revive', m }, m.x, m.y, 1.4);
  for (const p of props) {
    if (p.t === 'buy') consider({ k: 'buy', p }, p.x, p.y, 1.5);
    else if (p.t === 'gen' && !p.on) consider({ k: 'gen', p }, p.x, p.y, 1.5);
    else if (p.t === 'perk' && !P.perks[p.perk]) consider({ k: 'perk', p }, p.x, p.y, 1.5);
    else if (p.t === 'crate' && p.st !== 'roll' && (p.st !== 'ready' || p.owner === NET.id)) consider({ k: 'crate', p }, p.x, p.y, 1.6);
    else if (p.t === 'forge' && !P.guns[P.cur].up) consider({ k: 'forge', p }, p.x, p.y, 1.6);
    else if (p.t === 'pedestal' && eggDone && !zapperClaimed) consider({ k: 'ped', p }, p.x, p.y, 1.5);
    else if (p.t === 'trap') consider({ k: 'trap', p }, p.x, p.y, 1.5);
  }
  return best;
}
function useLabel(u) {
  if (!u) return '';
  const cant = c => P.points < c ? ' (need ' + c + ')' : '';
  switch (u.k) {
    case 'door': { const s = openRooms(); const to = u.d.link.find(r => !s.has(r)) || u.d.link[1]; return 'Open gate to ' + ZONE[to] + ' — ' + u.d.cost + cant(u.d.cost); }
    case 'buy': { const w = WEAP[u.p.w]; const own = P.guns.find(g => g.id === u.p.w); const ac = own && own.up ? w.ammo * 3 : w.ammo; return own ? 'Ammo for ' + stat(own).name + ' — ' + ac + cant(ac) : 'Buy ' + w.name + ' — ' + w.cost + cant(w.cost); }
    case 'gen': return CUR.txt.gen;
    case 'perk': { const k = PERKS[u.p.perk]; return (k.power && !power) ? k.name + ' — needs power' : 'Drink ' + k.name + ' — ' + k.cost + cant(k.cost) + ' · ' + k.desc; }
    case 'crate': return u.p.st === 'ready' ? 'Take ' + WEAP[u.p.show].name : 'Mystery crate — ' + u.p.cost + cant(u.p.cost);
    case 'forge': return power ? 'Forge your ' + WEAP[P.guns[P.cur].id].name + ' — ' + u.p.cost + cant(u.p.cost) : 'The Forge — needs power';
    case 'ped': return 'Take the Zapper';
    case 'trap': return !power ? u.p.name + ' — needs power' : u.p.on > 0 ? u.p.name + ' — running' : u.p.cd > 0 ? u.p.name + ' — ready in ' + Math.ceil(u.p.cd) + 's' : 'Start the ' + u.p.name.toLowerCase() + ' — ' + u.p.cost + cant(u.p.cost);
    case 'revive': return reviving ? 'Reviving ' + u.m.name + '… ' + Math.ceil(reviving.t * 10) / 10 + 's' : 'Revive ' + u.m.name;
  }
  return '';
}
function doUse() {
  const u = nearestUse(); if (!u) return;
  const pay = c => { if (P.points < c) { play('empty', 0.5); return false; } P.points -= c; return true; };
  switch (u.k) {
    case 'door': {
      if (!pay(u.d.cost)) return;
      openDoor(u.d); if (NET.role === 'client') netSend({ t: 'door', i: DOORS.indexOf(u.d) });
      break;
    }
    case 'revive': {
      if (P.down) return;
      reviving = { id: u.m.id, t: 2.5 }; break;
    }
    case 'buy': {
      const w = WEAP[u.p.w], own = P.guns.find(g => g.id === u.p.w);
      if (own) { const ac = own.up ? w.ammo * 3 : w.ammo; if (!pay(ac)) return; const st = stat(own); own.mag = st.mag; own.res = st.res; }
      else { if (!pay(w.cost)) return; giveGun(u.p.w); }
      play('buy', 0.8); break;
    }
    case 'gen':
      if (NET.role === 'client') { netSend({ t: 'gen', i: props.indexOf(u.p) }); u.p.on = true; break; }
      genOn(u.p); break;
    case 'perk': {
      const k = PERKS[u.p.perk];
      if (k.power && !power) { play('empty', 0.5); return; }
      if (!pay(k.cost)) return;
      P.perks[u.p.perk] = true; play('drink', 0.9);
      if (u.p.perk === 'iron') { P.maxHp = BASE_HP * 2; P.hp = P.maxHp; }
      updatePerksHud(); showMsg(k.name.toUpperCase(), k.desc, 2);
      break;
    }
    case 'crate':
      if (u.p.st === 'ready') { if (u.p.owner !== NET.id) return; giveGun(u.p.show); u.p.st = 'idle'; u.p.show = null; play('buy', 0.6, 1.3); if (NET.role === 'client') netSend({ t: 'crateTake' }); break; }
      if (u.p.st === 'ready') return;
      if (!pay(u.p.cost)) return;
      if (NET.role === 'client') { netSend({ t: 'crate' }); u.p.st = 'roll'; break; }
      u.p.owner = NET.id; u.p.st = 'roll'; u.p.timer = 2.7; play('crate', 0.9); sparkle(u.p.x, u.p.y, 0.5, '#ff4fd8', 20);
      break;
    case 'forge': {
      if (!power) { play('empty', 0.5); return; }
      if (!pay(u.p.cost)) return;
      const g = P.guns[P.cur]; g.up = true; const st = stat(g); g.mag = st.mag; g.res = st.res;
      P.swap = 1.2; play('forge', 1); sparkle(u.p.x, u.p.y, 0.8, '#b14bff', 40, 2.5); white = 0.3;
      setTimeout(() => showMsg(st.name.toUpperCase(), 'Forged. More damage, more ammo.', 2.4), 900);
      break;
    }
    case 'trap':
      if (!power || u.p.on > 0 || u.p.cd > 0) { play('empty', 0.5); return; }
      if (!pay(u.p.cost)) return;
      if (NET.role === 'client') { netSend({ t: 'trap' }); u.p.on = u.p.kind === 'purge' ? 1.2 : 20; u.p.cd = 40; break; }
      activateTrap(); break;
    case 'ped':
      zapperClaimed = true; giveGun('zapper'); play('egg', 1, 0.8); showMsg('THE ZAPPER', 'Pierces everything in a line.', 2.5); updateObjective();
      break;
  }
}

/* ---------- HUD ---------- */
const hudCache = {};
function setHud(id, v, html) { if (hudCache[id] === v) return; hudCache[id] = v; if (html) $(id).innerHTML = v; else $(id).textContent = v; }
function showMsg(t, sub, dur) { $('msg').innerHTML = esc(t) + (sub ? '<small>' + esc(sub) + '</small>' : ''); $('msg').style.opacity = 1; msgT = dur; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function updateObjective() {
  let h;
  if (!power) h = '<b>Mission: restore power</b>' + (CUR.id === 'shuttle' ? 'Power cells' : 'Generators') + ' started: ' + gensOn + ' / 3';
  else if (!eggDone) h = '<b>Mission: ???</b>' + (skullsShot ? 'Skulls silenced: ' + skullsShot + ' / 3' : (CUR.txt.quest || 'Something glows out there. Shoot it.'));
  else if (!zapperClaimed) h = '<b>Mission: claim your reward</b>Return to ' + ZONE.A + '.';
  else h = '<b>Mission: survive</b>Best so far: round ' + Math.max(round, store.get('best', 0));
  setHud('obj', h, true);
}
function updatePerksHud() {
  $('perks').innerHTML = Object.keys(P.perks).map(k => '<span style="background:' + PERKS[k].col + '">' + PERKS[k].tag + '</span>').join('');
}
let miniBase = null;
function buildMini() {
  miniBase = document.createElement('canvas'); miniBase.width = MW * 3; miniBase.height = MH * 3;
  const g = miniBase.getContext('2d'), open = openRooms();
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = map[y][x];
    g.fillStyle = t === 3 ? '#ffd21a' : t ? '#55504a' : ground[y * MW + x] ? CUR.mini[1] : (open.has(roomAt(x, y)) ? CUR.mini[0] : '#121212');
    g.fillRect(x * 3, y * 3, 3, 3);
  }
}
function drawMini() {
  const m = $('mini'), g = m.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(miniBase, 0, 0, 120, 120);
  const s = 3;
  const dot = (x, y, c, r) => { g.fillStyle = c; g.fillRect(x * s - r, y * s - r, r * 2, r * 2); };
  for (const p of props) {
    if (p.t === 'gen' && !p.on) dot(p.x, p.y, '#ffd21a', 2.5);
    else if (p.t === 'perk') dot(p.x, p.y, PERKS[p.perk].col, 2);
    else if (p.t === 'forge') dot(p.x, p.y, '#b14bff', 2.5);
    else if (p.t === 'crate') dot(p.x, p.y, '#ff4fd8', 2);
    else if (p.t === 'pedestal' && eggDone && !zapperClaimed) dot(p.x, p.y, '#86f7e4', 2.5);
  }
  for (const z of zombies) if (!z.dead && z.rise > 0.3) dot(z.x, z.y, z.type === 'hound' ? '#ff7a00' : '#e3261b', 1.5);
  for (const m of Object.values(NET.players)) if (!m.dead && m.rx !== undefined) dot(m.rx, m.ry, m.down ? '#ff6b5b' : '#7ff0e0', 2.5);
  g.save(); g.translate(P.x * s, P.y * s); g.rotate(P.a);
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(5, 0); g.lineTo(-3, -3.5); g.lineTo(-3, 3.5); g.closePath(); g.fill(); g.stroke(); g.restore();
}
function hud(dt) {
  setHud('pts', P.points + '<small>points</small>', true);
  const g = P.guns[P.cur], st = stat(g);
  setHud('ammo', '<div class="n">' + g.mag + ' / ' + g.res + '</div><div class="w"' + (g.up ? ' style="color:#d79bff"' : '') + '>' + esc(st.name) + (P.reloading > 0 ? ' · reloading' : '') + '</div>', true);
  const lbl = useLabel(nearestUse());
  const pr = $('prompt');
  if (lbl) { setHud('prompt', (inputMode === 'touch' ? 'USE: ' : inputMode === 'pad' ? 'X: ' : 'E: ') + lbl); pr.style.display = 'block'; } else pr.style.display = 'none';
  if (inputMode === 'touch') $('bUse').style.display = lbl ? 'grid' : 'none';
  let b = '';
  if (insta > 0) b += '<span>INSTA-KILL ' + Math.ceil(insta) + '</span>';
  if (dbl > 0) b += '<span style="color:#ffd21a">DOUBLE POINTS ' + Math.ceil(dbl) + '</span>';
  setHud('buffs', b, true);
  headT = Math.max(0, headT - dt);
  $('cross').className = (SET.cross === 'plus' ? '' : SET.cross) + (hitT > 0 ? ' hit' : '') + (headT > 0 ? ' head' : '');
  $('cross').style.opacity = P.sprint ? 0.2 : (P.ads > 0.9 && P.guns[P.cur].id === 'sniper') ? 0 : 1;
  hurtFlash = Math.max(0, hurtFlash - dt * 1.5);
  const low = 1 - P.hp / P.maxHp;
  $('hurt').style.opacity = Math.min(1, Math.max(hurtFlash, low > 0.5 ? (low - 0.4) * 1.2 : 0)).toFixed(2);
  const sf = P.perks.legs ? 1 : P.stam / STAM;
  $('stam').style.opacity = sf < 0.99 ? 1 : 0;
  $('stam').firstChild.style.width = (sf * 100).toFixed(0) + '%';
  $('stam').firstChild.style.background = P.winded ? '#e3261b' : '';
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').style.opacity = 0; }
  drawMini();
}

/* ---------- update ---------- */
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
function update(dt) {
  time += dt;
  let turn = turnIn; turnIn = 0;
  if (keys.ArrowLeft) turn -= 2.4 * dt;
  if (keys.ArrowRight) turn += 2.4 * dt;
  P.a = wrap(P.a + turn);
  if (SET.lookY) { let pi = pitchIn; if (keys.PageUp) pi += 0.9 * dt; if (keys.PageDown) pi -= 0.9 * dt; P.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, (P.pitch || 0) + pi * (SET.invY ? -1 : 1))); } else P.pitch = 0;
  pitchIn = 0;
  // movement input
  let f = moveY + padMY + (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  let s = moveX + padMX + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
  const dx = Math.cos(P.a), dy = Math.sin(P.a);
  if (P.dead) { f = s = 0; }
  if (P.down) { f *= 0.22; s *= 0.22; slideReq = false; }
  // sprint
  if (f <= 0.3 && sprintLock) { sprintLock = false; $('bSprint').classList.remove('on'); }
  const wantSprint = (keys.ShiftLeft || keys.ShiftRight || (SET.autoSprint && (moveY > 0.88 || padMY > 0.93)) || sprintLock) && f > 0.5 && !firing && !padFiring && P.knifeT <= 0 && !adsIn;
  if (P.winded && P.stam > STAM * 0.35) P.winded = false;
  P.sprint = wantSprint && !P.down && P.slideT <= 0 && (P.perks.legs || (!P.winded && P.stam > 0));
  if (P.sprint && P.reloading > 0) P.reloading = Math.max(P.reloading, 0.01);
  if (P.sprint && !P.perks.legs) { P.stam -= dt; if (P.stam <= 0) { P.stam = 0; P.winded = true; play('breath', 0.7); } }
  else if (!P.sprint) P.stam = Math.min(STAM, P.stam + dt * (P.winded ? 0.6 : 0.9));
  // slide
  if (slideReq) {
    slideReq = false;
    if (P.slideT <= 0 && P.slideCd <= 0 && f > 0.3) {
      P.slideT = 0.7; P.sspd = P.sprint ? 8.2 : 6.6; P.sdx = dx; P.sdy = dy; P.sprint = false;
      if (!P.perks.legs) P.stam = Math.max(0, P.stam - 0.6);
      play('slide', 0.8, 0.95 + Math.random() * 0.1);
    }
  }
  let mvx, mvy;
  if (P.slideT > 0) {
    P.slideT -= dt;
    const sp = P.sspd * (0.4 + 0.6 * Math.max(0, P.slideT) / 0.7);
    mvx = P.sdx * sp * dt; mvy = P.sdy * sp * dt;
    if (Math.random() < dt * 20) dirt(P.x + P.sdx * 0.6, P.y + P.sdy * 0.6, 1);
    if (P.slideT <= 0) P.slideCd = 0.3;
  } else {
    P.slideCd = Math.max(0, P.slideCd - dt);
    const spd = (P.sprint ? 5.4 : 3.3) * (P.perks.legs ? 1.1 : 1) * ((P.ads || 0) > 0.5 ? 0.62 : 1) * dt;
    mvx = (dx * f - dy * s) * spd; mvy = (dy * f + dx * s) * spd;
  }
  const ox = P.x, oy = P.y;
  tryMove(P, mvx, mvy, 0.24);
  pushFromProps(P, 0.24);
  const moved = Math.hypot(P.x - ox, P.y - oy);
  P.cz += ((P.down || P.dead ? 0.32 : P.slideT > 0 ? CZ_SLIDE : CZ) - P.cz) * Math.min(1, dt * 14);
  if (P.slideT <= 0) {
    P.bob += moved * (P.sprint ? 3.4 : 3.1);
    P.stepAcc += moved;
    if (P.stepAcc > (P.sprint ? 1.35 : 1.05)) { P.stepAcc = 0; play('step', P.sprint ? 0.35 : 0.22, 0.85 + Math.random() * 0.3); }
  }
  // weapon timers
  const wantAds = (adsIn || padAds) && !P.sprint && !P.down && P.reloading <= 0 && P.swap <= 0;
  P.ads = Math.max(0, Math.min(1, (P.ads || 0) + (wantAds ? 1 : -1) * dt * 7));
  P.kick = Math.max(0, (P.kick || 0) - dt * (0.5 + (P.kick || 0) * 5));
  P.cd -= dt; P.swap = Math.max(0, P.swap - dt); P.recoil = Math.max(0, P.recoil - dt * 7); P.flash -= dt;
  P.knifeCd -= dt; P.knifeT = Math.max(0, P.knifeT - dt);
  if (knifeReq) { knifeReq = false; knife(); }
  if (P.reloading > 0 && !P.sprint) { P.reloading -= dt; if (P.reloading <= 0) { P.reloading = 0; finishReload(); } }
  if ((firing || padFiring) && !P.dead) fire();
  downTick(dt);
  if (!P.down && !P.dead && time - P.lastHurt > 3.5 && P.hp < P.maxHp) P.hp = Math.min(P.maxHp, P.hp + 45 * dt);
  computeFlow(false);
  netTick(dt);
  if (NET.role === 'client') { clientWorld(dt); trapTick(dt); worldTail(dt); return; }
  // round flow
  if (toSpawn > 0) {
    spawnT -= dt;
    const alive = zombies.filter(z => !z.dead).length;
    const np = Math.max(1, allPlayers().length);
    if (spawnT <= 0 && alive < (houndRound ? 8 + 2 * (np - 1) : 24 + 6 * (np - 1))) {
      if (spawnZombie()) toSpawn--;
      spawnT = houndRound ? Math.max(0.6, 2 - round * 0.04) : Math.max(0.35, 2.1 - round * 0.12);
    }
  } else if (!zombies.some(z => !z.dead)) {
    if (breakT === 0) {
      breakT = 8;
      if (houndRound && lastKill) { drops.push({ k: 'max', x: lastKill[0], y: lastKill[1], t: 30 }); }
      if (round > store.get('best', 0)) store.set('best', round);
      updateObjective();
    }
    breakT -= dt; if (breakT <= 0.001) { nextRound(); if (P.dead || P.down) respawn(); }
  }
  trapTick(dt);
  // zombies
  groanBudget = Math.min(2, groanBudget + dt * 0.8);
  for (const z of zombies) {
    if (z.flashT > 0) z.flashT -= dt;
    z.hitA = (z.hitA || 0) - dt; z.atkA = (z.atkA || 0) - dt;
    if (z.dead) { z.dead += dt; continue; }
    if (z.rise < 1) { z.rise = Math.min(1, z.rise + dt * 0.75); if (Math.random() < dt * 25) dirt(z.x, z.y, 1); continue; }
    z.ph += dt * z.spd * 5;
    const tgt = nearestTarget(z); if (!tgt) continue;
    const ddx = tgt.x - z.x, ddy = tgt.y - z.y, d = Math.hypot(ddx, ddy);
    // safety net: a zombie that is stuck, or one of the last few left far away, comes back up near the players
    z.chk = (z.chk || 0) + dt;
    if (z.chk >= 1) {
      const moved = Math.hypot(z.x - (z.lx ?? z.x), z.y - (z.ly ?? z.y)); z.lx = z.x; z.ly = z.y; z.chk = 0;
      z.stuck = (moved < 0.3 && d > 2 && !z.fuse) ? (z.stuck || 0) + 1 : 0;
      const last = toSpawn === 0 && zombies.filter(o => !o.dead).length <= 3;
      z.far = (last && d > 13) ? (z.far || 0) + 1 : 0;
      // progress check over 3 s: jittering in a crowd against a prop counts as stuck too
      if (z.ax === undefined) { z.ax = z.x; z.ay = z.y; z.at = 0; }
      z.at++;
      if (z.ghost > 0) z.ghost--;
      if (z.at >= 3) { const net = Math.hypot(z.x - z.ax, z.y - z.ay); z.slow = (net < 1.2 && d > 2 && !z.fuse) ? (z.slow || 0) + 1 : 0; if (z.slow) z.ghost = 3; z.ax = z.x; z.ay = z.y; z.at = 0; }
      if (z.stuck >= 4 || z.far >= 8 || z.slow >= 3) { z.slow = 0; const sp = spawnPoint(6, 11); if (sp) { z.x = sp[0]; z.y = sp[1]; z.stuck = z.far = 0; z.lx = z.x; z.ly = z.y; z.ax = undefined; if (z.type === 'hound') sparkle(z.x, z.y, 0.3, '#ff7a00', 18, 3); else { z.rise = 0; mounds.push({ x: z.x, y: z.y, t: 8 }); playAt('dig', z.x, z.y, 0.9); } continue; } }
    }
    let tx = tgt.x, ty = tgt.y;
    const zt = (z.y | 0) * MW + (z.x | 0), flow = getFlow(tgt.x, tgt.y), ftile = (tgt.y | 0) * MW + (tgt.x | 0);
    if (d > 1.2 && zt !== ftile) {
      const cx = z.x | 0, cy = z.y | 0; let best = flow[zt], bx = cx, by = cy;
      for (let oy2 = -1; oy2 <= 1; oy2++) for (let ox2 = -1; ox2 <= 1; ox2++) {
        if (!ox2 && !oy2) continue;
        const nx = cx + ox2, ny = cy + oy2; if (!passZ(nx, ny)) continue;
        if (ox2 && oy2 && (!passZ(cx + ox2, cy) || !passZ(cx, cy + oy2))) continue;
        const v = flow[ny * MW + nx]; if (v >= 0 && (best < 0 || v < best)) { best = v; bx = nx; by = ny; }
      }
      tx = bx + 0.5; ty = by + 0.5;
    }
    let mx = tx - z.x, my = ty - z.y; const ml = Math.hypot(mx, my) || 1;
    mx /= ml; my /= ml;
    for (const o of zombies) {
      if (o === z || o.dead) continue;
      const ox3 = z.x - o.x, oy3 = z.y - o.y, od = Math.hypot(ox3, oy3), min = z.r + o.r;
      if (od < min && od > 0.001) { mx += ox3 / od * (min - od) * 4; my += oy3 / od * (min - od) * 4; }
    }
    const zs = z.spd * (storm ? 0.85 : 1) * (z.fuse ? 0.4 : 1);
    if (d > 0.62) { tryMove(z, mx * zs * dt, my * zs * dt, 0.22); pushFromProps(z, z.r * 0.8, true); }
    if (z.type === 'bloater') { // waddles up and bursts
      if (!z.fuse && d < 1.15) { z.fuse = 0.75; playAt('groan2', z.x, z.y, 0.9, 0.6); }
      if (z.fuse) { z.fuse -= dt; z.flashT = Math.sin(time * 40) > 0 ? 0.05 : 0; z.atkA = 0.2; if (z.fuse <= 0) { z.hp = 0; z.dead = 0.001; blood(z, 16); explode(z.x, z.y, 2.3, z.maxHp * 0.6, 55); } }
      continue;
    }
    z.atk -= dt;
    if (d < 1.4 && z.atk <= 0.3 && z.atkA <= 0) z.atkA = 0.45;
    if (d < 0.8 && z.atk <= 0) { z.atk = z.cd; z.atkA = 0.35; if (tgt.id === NET.id || !tgt.id) hurt(z.dmg); else netTo(tgt.id, { t: 'hurt', n: z.dmg }); }
    z.groanT -= dt;
    if (z.groanT <= 0) {
      z.groanT = (z.type === 'hound' ? 1.5 : 3) + Math.random() * 5;
      if (d < 14 && groanBudget >= 1) { groanBudget--; playAt(z.type === 'hound' ? 'hound' : z.type === 'brute' ? 'brute' : (z.type === 'runner' || Math.random() < 0.3 ? 'groan2' : 'groan1'), z.x, z.y, z.type === 'brute' ? 0.6 : 0.5, 0.85 + Math.random() * 0.3); }
    }
    if (z.type === 'hound' && Math.random() < dt * 10) parts.push({ x: z.x, y: z.y, z: 0.4, vx: 0, vy: 0, vz: 1.2, life: 0.4, c: Math.random() < 0.5 ? '#ff7a00' : '#ffd21a', s: 0.05, g: 0 });
  }
  zombies = zombies.filter(z => !z.dead || z.dead < 0.6);
  for (const m of mounds) m.t -= dt; mounds = mounds.filter(m => m.t > 0);
  for (const d of drops) { d.t -= dt; for (const t of allPlayers()) if (d.t > 0 && !t.down && Math.hypot(d.x - t.x, d.y - t.y) < 0.7) { d.t = 0; takeDrop(d.k); netBroadcast({ t: 'drop', k: d.k }); } }
  drops = drops.filter(d => d.t > 0);
  insta = Math.max(0, insta - dt); dbl = Math.max(0, dbl - dt);
  if (crate.st === 'roll') {
    crate.timer -= dt;
    if (Math.floor(crate.timer * 9) !== crate.lastT) { crate.lastT = Math.floor(crate.timer * 9); crate.show = CRATE_POOL[Math.random() * CRATE_POOL.length | 0][0]; }
    if (crate.timer <= 0) {
      const own = crate.owner === NET.id ? P.guns.map(g => g.id) : ((NET.players[crate.owner] || {}).guns || []);
      crate.show = crateRoll(own);
      crate.st = 'ready'; crate.timer = 9;
    }
  } else if (crate.st === 'ready') { crate.timer -= dt; if (crate.timer <= 0) { crate.st = 'idle'; crate.show = null; } }
  worldTail(dt);
}
function worldTail(dt) {
  for (const p of parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vz += (p.g !== undefined ? p.g : -9) * dt; p.z += p.vz * dt; if (p.z < 0) { p.z = 0; p.vx *= 0.5; p.vy *= 0.5; p.vz = 0; } }
  parts = parts.filter(p => p.life > 0);
  if (parts.length > 600) parts.splice(0, parts.length - 600);
  if (power && !eggDone && Math.random() < dt * 3) for (const sk of props) if (sk.t === 'skull' && !sk.shot && Math.random() < 0.4) sparkle(sk.x, sk.y, 0.35, '#7dff6a', 1);
  if (eggDone && !zapperClaimed && Math.random() < dt * 6) sparkle(pedestal.x, pedestal.y, 0.3, '#86f7e4', 1);
  if (power && Math.random() < dt * 4) sparkle(forge.x, forge.y, 1.0, '#b14bff', 1, 0.6);
  for (const b of beams) b.t -= dt; beams = beams.filter(b => b.t > 0);
  hitT -= dt; flicker = Math.max(0, flicker - dt); white = Math.max(0, white - dt * 1.8);
}
function takeDrop(k) {
  play('buy', 0.7, 1.4);
  if (k === 'max') { for (const g of P.guns) g.res = stat(g).res; showMsg('MAX AMMO', '', 1.8); }
  if (k === 'insta') { insta = 20; showMsg('INSTA-KILL', '', 1.8); }
  if (k === 'dbl') { dbl = 25; showMsg('DOUBLE POINTS', '', 1.8); }
  if (k === 'nuke') { showMsg('KABOOM', '+400', 1.8); P.points += 400; white = 0.7; for (const z of zombies) if (!z.dead) { z.dead = 0.001; blood(z, 6); } }
}

/* ---------- render ---------- */
function render() {
  const fogK = (power ? 0.85 : 1.15) * (storm ? 1.75 : 1);
  const flashBoost = (P.flash > 0 ? 2 : 0) + (flicker > 0 && Math.random() < 0.4 ? -6 : 0);
  const bobY = P.slideT > 0 ? 0 : Math.sin(P.bob) * 2.5 * (P.sprint ? 1.6 : 1);
  horizon = Math.max(1, Math.min(H - 2, (H / 2 + bobY + ((P.pitch || 0) + (P.kick || 0)) * H) | 0));
  const cz = P.cz;
  const dirX = Math.cos(P.a), dirY = Math.sin(P.a), plX = -dirY * K, plY = dirX * K;
  // sky panorama
  const sky = ART.sky || IMG.sky, fov = 2 * Math.atan(K);
  const sw = sky.width * fov / (Math.PI * 2);
  let sx = ((P.a - fov / 2) / (Math.PI * 2)) * sky.width; sx = ((sx % sky.width) + sky.width) % sky.width;
  const skyTop = horizon - H * 0.62;
  const first = Math.min(sw, sky.width - sx);
  ctx.drawImage(sky, sx, 0, first, sky.height, 0, skyTop, W * first / sw, H * 0.62);
  if (first < sw) ctx.drawImage(sky, 0, 0, sw - first, sky.height, W * first / sw, skyTop, W * (sw - first) / sw + 1, H * 0.62);
  if (skyTop > 0) { ctx.fillStyle = ART.skyTop || '#0b0b1c'; ctx.fillRect(0, 0, W, skyTop + 1); }
  // floor
  const rdx0 = dirX - plX, rdy0 = dirY - plY, rdx1 = dirX + plX, rdy1 = dirY + plY;
  const buf = floorBuf, GT = ART.gtex || [ART.grass, ART.road, ART.road], grass = GT[0], TM = TS - 1;
  const fr = FOG[0], fg = FOG[1], fb = FOG[2];
  for (let y = horizon + 1; y < H; y++) {
    const d = cz * H * VS / (y - horizon);
    const base = Math.max(0, 1 - d * fogK / WALL_LV * (1 / 0.96)) + (flashBoost > 0 ? 0.08 : 0);
    let fx = P.x + d * rdx0, fy = P.y + d * rdy0;
    const stx = d * (rdx1 - rdx0) / W, sty = d * (rdy1 - rdy0) / W;
    let o = y * W;
    for (let x = 0; x < W; x++, o++, fx += stx, fy += sty) {
      const cx = fx | 0, cy = fy | 0;
      const ti = (cx >= 0 && cy >= 0 && cx < MW && cy < MH) ? cy * MW + cx : 0;
      const tex = GT[ground[ti]] || grass;
      const c = tex[(((fy * TS * 0.5) | 0) & TM) * TS + (((fx * TS * 0.5) | 0) & TM)];
      let b = base + light[ti]; if (b > 1) b = 1;
      const bi = (b * 256) | 0, ib = 256 - bi;
      buf[o] = 0xff000000 | ((((c >> 16) & 255) * bi + fb * ib) >> 8) << 16 | ((((c >> 8) & 255) * bi + fg * ib) >> 8) << 8 | (((c & 255) * bi + fr * ib) >> 8);
    }
  }
  ctx.putImageData(floorImg, 0, 0, 0, horizon + 1, W, H - horizon - 1);
  // walls
  const TEX = ART.TEX;
  for (let x = 0; x < W; x++) {
    const cam = 2 * x / W - 1, rdx = dirX + plX * cam, rdy = dirY + plY * cam;
    let mx = P.x | 0, my = P.y | 0, px = mx, py = my;
    const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
    let sxs, sys, sdx, sdy, side = 0, t = 4;
    if (rdx < 0) { sxs = -1; sdx = (P.x - mx) * ddx; } else { sxs = 1; sdx = (mx + 1 - P.x) * ddx; }
    if (rdy < 0) { sys = -1; sdy = (P.y - my) * ddy; } else { sys = 1; sdy = (my + 1 - P.y) * ddy; }
    for (let i = 0; i < 90; i++) {
      px = mx; py = my;
      if (sdx < sdy) { sdx += ddx; mx += sxs; side = 0; } else { sdy += ddy; my += sys; side = 1; }
      if (mx < 0 || my < 0 || mx >= MW || my >= MH) { t = 4; break; }
      t = map[my][mx]; if (t) break;
    }
    const perp = Math.max(0.05, side === 0 ? sdx - ddx : sdy - ddy);
    zbuf[x] = perp;
    const unit = H * VS / perp, top = horizon - (WH - cz) * unit;
    let wx = side === 0 ? P.y + perp * rdy : P.x + perp * rdx; wx -= Math.floor(wx);
    let tx = (wx * TEX) | 0;
    if (side === 0 && rdx > 0) tx = TEX - tx - 1;
    if (side === 1 && rdy < 0) tx = TEX - tx - 1;
    const li = (px >= 0 && py >= 0 && px < MW && py < MH) ? light[py * MW + px] : 0;
    let lv = ((perp * fogK) | 0) + side - flashBoost - ((li * WALL_LV) | 0);
    lv = lv < 0 ? 0 : lv >= WALL_LV ? WALL_LV - 1 : lv;
    ctx.drawImage((ART.walls[t] || ART.walls[4])[lv], tx, 0, 1, TEX, x, top, 1, WH * unit);
  }
  // sprites
  const invDet = 1 / (plX * dirY - dirX * plY);
  const list = [];
  const push = (x, y, arr, h, lift, opt) => {
    const rx = x - P.x, ry = y - P.y;
    const ty = invDet * (-plY * rx + plX * ry);
    if (ty < 0.2 || ty > 22) return;
    const tx = invDet * (dirY * rx - dirX * ry);
    if (Math.abs(tx / ty) > 1.6) return;
    list.push(Object.assign({ ty, tx, arr, h, lift, li: light[(y | 0) * MW + (x | 0)] || 0 }, opt));
  };
  for (const m of mounds) push(m.x, m.y, ART.mound, 0.16, 0, { fade: Math.min(1, m.t / 2) });
  for (const z of zombies) {
    const vis = z.dead ? Math.max(0, 1 - z.dead / 0.55) : z.rise;
    const bob = z.dead ? 0 : Math.abs(Math.sin(z.ph)) * (z.type === 'hound' ? 0.07 : 0.035);
    const zf = ART.zf[z.type];
    if (zf) {
      const fi = z.dead ? 3 : z.rise < 1 ? 2 : z.atkA > 0 ? 2 : z.hitA > 0 ? 3 : (Math.floor(z.ph / Math.PI) & 1);
      push(z.x, z.y, zf.arr[fi], z.h * zf.ratio, bob * 0.6, { vis, flash: z.flashT > 0 ? zf.flash[fi] : null, sway: z.dead || z.rise < 1 ? 0 : Math.sin(z.ph) * 0.015, glow: z.type === 'hound' ? 4 : 0 });
    } else push(z.x, z.y, ART['z_' + z.type], z.h, bob, { vis, flash: z.flashT > 0 ? ART['z_' + z.type + '_f'] : null, sway: z.dead || z.rise < 1 ? 0 : Math.sin(z.ph) * 0.04, glow: z.type === 'hound' ? 4 : 0 });
  }
  for (const p of props) {
    switch (p.t) {
      case 'gen': push(p.x, p.y, ART.p_generator, 0.55, 0, { glow: p.on ? 2 : 0 }); break;
      case 'perk': push(p.x, p.y, ART['v_' + p.perk], 1.05, 0, { glow: power || p.perk === 'revive' ? 4 : 0 }); break;
      case 'forge': push(p.x, p.y, ART.p_forge, 1.05, 0, { glow: power ? 4 : 0 }); break;
      case 'crate': push(p.x, p.y, ART.p_crate, 0.5, 0, { glow: 3 }); if (p.show) push(p.x, p.y, ART[WEAP[p.show].img] || ART.g_smg, 0.4, 0.55 + Math.sin(time * 3) * 0.04, { full: true }); break;
      case 'buy': push(p.x, p.y, ART[WEAP[p.w].img], 0.38, 0.42 + Math.sin(time * 2 + p.x) * 0.04, { full: true }); break;
      case 'skull': if (power && !p.shot && !eggDone) {
        const nextUp = CUR.quest === 'order' && props.filter(k => k.t === 'skull').indexOf(p) === skullsShot;
        push(p.x, p.y, ART.p_skull, nextUp ? 0.4 : 0.32, nextUp ? 0.04 + Math.sin(time * 6) * 0.03 : 0, { full: CUR.quest !== 'order' || nextUp, glow: nextUp ? 8 : 0 });
      } break;
      case 'trap': push(p.x, p.y, p.kind === 'fire' ? ART.p_barrel : ART.p_generator, p.kind === 'fire' ? 0.62 : 0.55, 0, { glow: power && !p.cd ? 5 : 1 }); break;
      case 'pedestal': if (eggDone && !zapperClaimed) push(p.x, p.y, ART.g_zapper, 0.45, 0.35 + Math.sin(time * 2.5) * 0.06, { full: true }); break;
      case 'tree': push(p.x, p.y, ART.tree || ART.p_tree, 2.6, 0, {}); break;
      case 'car': push(p.x, p.y, ART.car || ART.p_car, CUR.id === 'shuttle' ? 0.8 : 0.95, 0, {}); break;
      case 'barrel': push(p.x, p.y, ART.p_barrel, 0.62, 0, { glow: 2 }); break;
      case 'lamp': push(p.x, p.y, ART.p_lamp, 2.3, 0, { glow: power ? 6 : 0 }); break;
    }
  }
  if (ART.mate) for (const m of Object.values(NET.players)) {
    if (m.dead || m.rx === undefined) continue;
    const fr = m.down ? 3 : m.f ? 2 : m.mv ? (Math.floor(time * 3.2) & 1) : 0;
    push(m.rx, m.ry, (charFrames(m.ch) || ART.mate)[fr], 0.95, 0, { glow: 3, name: m.name + (m.down ? ' (DOWN)' : '') });
  }
  for (const d of drops) push(d.x, d.y, [ART.drops[d.k]], 0.38, 0.2 + Math.sin(time * 4) * 0.06, { full: true, blink: d.t < 5 });
  list.sort((a, b) => b.ty - a.ty);
  for (const s of list) {
    if (s.blink && Math.sin(time * 20) > 0) continue;
    const lv = s.full ? 0 : Math.max(0, Math.min(SPR_LV - 1, ((s.ty * fogK * SPR_LV / WALL_LV) | 0) - (s.glow || 0) - (flashBoost > 0 ? 2 : 0) - ((s.li * SPR_LV) | 0)));
    const img = s.flash || s.arr[Math.min(lv, s.arr.length - 1)];
    const unit = H * VS / s.ty, hp = s.h * unit, wp = hp * img.width / img.height;
    const scrX = (W / 2) * (1 + s.tx / s.ty) + (s.sway || 0) * unit;
    const bottom = horizon + (cz - s.lift) * unit;
    const vis = s.vis === undefined ? 1 : s.vis;
    if (vis <= 0) continue;
    const dh = hp * vis, dtop = bottom - dh, srcH = img.height * vis;
    const x0 = scrX - wp / 2, x1 = x0 + wp;
    if (s.fade !== undefined) ctx.globalAlpha = s.fade;
    let cx = Math.max(0, Math.ceil(x0)); const end = Math.min(W - 1, Math.floor(x1));
    while (cx <= end) {
      while (cx <= end && s.ty >= zbuf[cx]) cx++;
      if (cx > end) break;
      let rx = cx; while (rx <= end && s.ty < zbuf[rx]) rx++;
      const sx0 = (cx - x0) / wp * img.width, sx1 = (rx - x0) / wp * img.width;
      ctx.drawImage(img, sx0, 0, Math.max(1, sx1 - sx0), srcH, cx, dtop, rx - cx, dh);
      cx = rx;
    }
    ctx.globalAlpha = 1;
    if (s.name) { const c0 = scrX | 0; if (c0 >= 0 && c0 < W && s.ty < zbuf[c0] && s.ty < 14) { ctx.font = '700 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.6)'; const tw = ctx.measureText(s.name).width; ctx.fillRect(c0 - tw / 2 - 3, dtop - 13, tw + 6, 11); ctx.fillStyle = s.name.includes('DOWN') ? '#ff6b5b' : '#7ff0e0'; ctx.fillText(s.name, c0, dtop - 4); ctx.textAlign = 'start'; } }
  }
  // particles
  for (const p of parts) {
    const rx = p.x - P.x, ry = p.y - P.y;
    const ty = invDet * (-plY * rx + plX * ry); if (ty < 0.45) continue;
    const tx = invDet * (dirY * rx - dirX * ry);
    const px = ((W / 2) * (1 + tx / ty)) | 0; if (px < 0 || px >= W || ty > zbuf[px]) continue;
    const unit = H * VS / ty, sz = Math.min(5, Math.max(1, p.s * unit));
    const py = horizon + (cz - p.z) * unit;
    ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.c;
    ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
  }
  ctx.globalAlpha = 1;
  if (storm) { ctx.strokeStyle = 'rgba(235,245,255,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < 70; i++) { const x = (Math.random() * W) | 0, y = (Math.random() * H) | 0; ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 4); } ctx.stroke(); ctx.fillStyle = 'rgba(220,232,245,0.18)'; ctx.fillRect(0, 0, W, H); }
  let scoped = false;
  if (P.ads > 0.02) { // aim down sights: zoom the view
    const zoomMax = P.guns[P.cur].id === 'sniper' ? 2.1 : 1.35, z = 1 + (zoomMax - 1) * P.ads, sw = W / z, sh = H / z;
    if (!zcv || zcv.width !== W || zcv.height !== H) { zcv = document.createElement('canvas'); zcv.width = W; zcv.height = H; }
    zcv.getContext('2d').drawImage(cv, 0, 0); ctx.drawImage(zcv, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, W, H);
    if (P.guns[P.cur].id === 'sniper' && P.ads > 0.9) { // scope view
      scoped = true;
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(W / 2, H / 2, H * 0.44, 0, Math.PI * 2, true); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(W / 2 - H * 0.44, H / 2); ctx.lineTo(W / 2 + H * 0.44, H / 2); ctx.moveTo(W / 2, H / 2 - H * 0.44); ctx.lineTo(W / 2, H / 2 + H * 0.44); ctx.stroke();
    }
  }
  if (!scoped) drawGun();
  if (white > 0) { ctx.fillStyle = 'rgba(255,250,235,' + Math.min(0.85, white) + ')'; ctx.fillRect(0, 0, W, H); }
}
function drawGun() {
  if (P.dead) return;
  const g = P.guns[P.cur], w = WEAP[g.id], img = gunImg(g.id, g.up);
  const sc = Math.min(w.gw * W / img.width, w.gh * H / img.height);
  const dw = img.width * sc, dh = img.height * sc;
  let ox = Math.cos(P.bob * 0.5) * 5, oy = Math.abs(Math.sin(P.bob * 0.5)) * 5, rot = 0;
  oy += P.recoil * 10; ox += P.recoil * 2;
  if (P.reloading > 0) { const rl = w.reload * (P.perks.quick ? 0.5 : 1), k = Math.sin(Math.min(1, 1 - P.reloading / rl) * Math.PI); oy += k * dh * 0.55; ox -= k * 12; }
  if (P.swap > 0) oy += Math.min(1, P.swap / 0.35) * dh * 0.8;
  if (P.sprint) { oy += dh * 0.28; ox += W * 0.06; rot = 0.35; }
  if (P.slideT > 0) { rot = -0.12; oy += 6; }
  if (P.knifeT > 0) oy += dh * 0.5;
  const gx = w.gx + (0.5 - w.gx) * (P.ads || 0); oy -= (P.ads || 0) * dh * 0.06;
  const x = W * gx - dw / 2 + ox, y = H - dh + dh * 0.08 + oy;
  const mzx = x + dw * w.mx, mzy = y + dh * w.my;
  for (const b of beams) {
    ctx.strokeStyle = 'rgba(134,247,228,' + (b.t / 0.12) + ')'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(mzx, mzy); ctx.lineTo(W / 2, H / 2); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  }
  if (P.flash > 0) {
    const r = 18 + Math.random() * 10;
    ctx.fillStyle = g.id === 'zapper' ? '#86f7e4' : g.up ? '#d79bff' : '#ffd21a'; ctx.strokeStyle = '#0d0c0b'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 14; i++) { const rr = i % 2 ? r * 0.45 : r, a = i / 14 * Math.PI * 2 + Math.random() * 0.2; ctx.lineTo(mzx + Math.cos(a) * rr, mzy + Math.sin(a) * rr * 0.8); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mzx, mzy, r * 0.3, 0, Math.PI * 2); ctx.fill();
  }
  if (rot) { ctx.save(); ctx.translate(x + dw / 2, y + dh); ctx.rotate(rot); ctx.drawImage(img, -dw / 2, -dh, dw, dh); ctx.restore(); }
  else ctx.drawImage(img, x, y, dw, dh);
  if (P.knifeT > 0) { // knife slash
    const k = 1 - P.knifeT / 0.28;
    ctx.strokeStyle = 'rgba(255,255,255,' + (1 - k) + ')'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(W * 0.5, H * 0.75, H * 0.35, -2.6 + k * 1.6, -1.6 + k * 1.6); ctx.stroke();
    ctx.strokeStyle = '#0d0c0b'; ctx.lineWidth = 2; ctx.stroke();
  }
}

/* ---------- loop ---------- */
let last = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
  pollPad(dt);
  if (state === 'play' || (state === 'paused' && NET.role !== 'solo')) { if (state === 'paused') { firing = false; padFiring = false; moveX = moveY = padMX = padMY = 0; keys = {}; } update(dt); render(); hud(dt); if (SET.fps) { fpsN++; fpsT += dt; if (fpsT >= 0.5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' fps'; fpsN = 0; fpsT = 0; } } }
}

/* ---------- screens ---------- */
function screenRaw(id) { for (const s of document.querySelectorAll('.scr')) if (s.id !== 'rot') s.classList.toggle('on', s.id === id); }
function startGame(idx, mapId) {
  if (CG.adActive) { CG.pendingStart = [idx, mapId]; return; }
  lockLandscape(); initAudio(); stopMenuMusic(); flowCache.clear(); setMap(mapId || pickedMap()); newGame(); state = 'play';
  P.down = P.dead = false; reviving = null; NET.overSent = false;
  if (typeof idx === 'number') { P.x = CUR.spawn[0] + (idx % 2) * 0.9; P.y = CUR.spawn[1] + (idx >> 1) * 0.9; }
  screen(null); $('hud').style.display = 'block'; $('touch').style.display = inputMode === 'touch' ? 'block' : 'none';
  startAmbient(); lockMouse(); cgPlay(true);
}
function lockMouse() {
  if (inputMode !== 'kb') return;
  try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
}
function pause() {
  if (state !== 'play') return;
  state = 'paused'; pausedAt = performance.now(); firing = false; padFiring = false; adsIn = false; $('bAim').classList.remove('on'); keys = {}; screen('pause'); cgPlay(false);
  $('pauseInfo').textContent = 'Round ' + round + ' · ' + P.points + ' points · ' + P.kills + ' kills';
  if (AC && NET.role === 'solo') AC.suspend().catch(() => {});
}
function resume() { state = 'play'; screen(null); if (AC) AC.resume().catch(() => {}); lockMouse(); last = performance.now(); cgPlay(true); }
function die() {
  state = 'dead'; firing = false; keys = {};
  const best = Math.max(store.get('best', 0), round); store.set('best', best);
  $('overTxt').textContent = 'You survived ' + round + (round === 1 ? ' round' : ' rounds') + ' · ' + P.kills + ' kills · best: round ' + best;
  const earned = P.kills * 2 + (round - 1) * 20 + skullsShot * 30 + (eggDone ? 250 : 0) + (power ? 100 : 0);
  setCoins(coins() + earned); $('overCoins').textContent = '+' + earned + ' coins · ' + coins() + ' total';
  P.deadRound = round; round = 0;
  play('gameover', 1); cgPlay(false);
  try { document.exitPointerLock(); } catch (_) {}
  setTimeout(() => {
    screen('over'); $('hud').style.display = 'none'; $('touch').style.display = 'none';
    if (!CG.on) return;
    const btns = ['bAgain', 'bTitle'].map($); btns.forEach(b => b.disabled = true);
    cgMidgame(() => btns.forEach(b => b.disabled = false)); // ad break between games, buttons wait for it
  }, 900);
}
function payout() {
  if (round < 1) return 0;
  const earned = P.kills * 2 + (round - 1) * 20 + skullsShot * 30 + (eggDone ? 250 : 0) + (power ? 100 : 0);
  if (round > store.get('best', 0)) store.set('best', round);
  setCoins(coins() + earned); round = 0; return earned;
}
function quitGame() { const e = payout(); netLeave(); toTitle(); if (e) showToast('+' + e + ' coins from that game'); }
function toTitle() {
  state = 'title'; screen('title'); $('hud').style.display = 'none'; $('touch').style.display = 'none'; cgPlay(false);
  if (ambSrc) { try { ambSrc.stop(); } catch (_) {} ambSrc = null; }
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
  startMenuMusic();
  refreshLobby();
}
function showBest() { const b = store.get('best', 0); $('best').textContent = b ? 'Best: round ' + b : 'Best: —'; }
/* landscape: if a touch device is held upright, rotate the whole game 90° and remap touches */
let rotated = false;
const vw = () => rotated ? innerHeight : innerWidth, vh = () => rotated ? innerWidth : innerHeight;
const pt = e => rotated ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
function checkRotate() {
  rotated = isTouch && innerHeight > innerWidth;
  const b = document.body.style;
  document.body.classList.toggle('rot', rotated);
  if (rotated) { b.position = 'fixed'; b.top = b.left = '0'; b.width = innerHeight + 'px'; b.height = innerWidth + 'px'; b.transformOrigin = '0 0'; b.transform = 'translateX(' + innerWidth + 'px) rotate(90deg)'; }
  else { b.position = b.top = b.left = b.width = b.height = b.transformOrigin = b.transform = ''; }
}
function lockLandscape() { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (_) {} }

/* ---------- input ---------- */
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state === 'play') {
    if (e.code === 'KeyR') startReload();
    if (e.code === 'KeyE' || e.code === 'KeyF') doUse();
    if (e.code === 'KeyQ') swapGun();
    if (e.code === 'Digit1') swapGun(0);
    if (e.code === 'Digit2') swapGun(1);
    if (e.code === 'KeyC' || e.code === 'ControlLeft') slideReq = true;
    if (e.code === 'KeyV') knifeReq = true;
    if (e.code === 'KeyP' || e.code === 'Escape') pause();
    if (e.code === 'Space') firing = true;
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'ControlLeft') e.preventDefault();
  } else if (state === 'paused' && (e.code === 'KeyP' || e.code === 'Enter' || (e.code === 'Escape' && $('pause').classList.contains('on') && performance.now() - pausedAt > 400))) resume();
});
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Space') firing = false; });
let mouseDown = false;
cv.addEventListener('mousedown', e => {
  if (state !== 'play' || inputMode === 'touch') return;
  if (document.pointerLockElement !== cv) lockMouse();
  if (e.button === 0) { firing = true; mouseDown = true; }
  if (e.button === 2) adsIn = true;
  if (e.button === 1) { e.preventDefault(); knifeReq = true; }
});
addEventListener('mouseup', e => { if (e.button === 0) { firing = false; mouseDown = false; } if (e.button === 2) adsIn = false; });
addEventListener('mousemove', e => {
  if (state !== 'play' || inputMode === 'touch') return;
  if (document.pointerLockElement === cv || mouseDown) { turnIn += e.movementX * 0.0024 * SET.lookMouse; pitchIn -= e.movementY * 0.0019 * SET.lookMouse; }
});
let wasLocked = false;
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === cv;
  if (wasLocked && !locked && state === 'play' && inputMode === 'kb') pause();
  wasLocked = locked;
});
addEventListener('blur', () => { if (state === 'play') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointerup', () => { if (AC && AC.state === 'suspended' && state === 'play') AC.resume().catch(() => {}); }, true);

(function touchSetup() {
  const zone = $('stickZone'), look = $('lookZone'), stick = $('stick'), knob = $('knob');
  let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0;
  zone.addEventListener('pointerdown', e => {
    if (sid !== null) return; sid = e.pointerId; const q = pt(e); sx = q.x; sy = q.y;
    stick.style.display = 'block'; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; knob.style.transform = '';
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault();
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== sid) return;
    const q = pt(e); let dx = q.x - sx, dy = q.y - sy; const l = Math.hypot(dx, dy), R = 50;
    if (l > R) { dx = dx / l * R; dy = dy / l * R; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    knob.style.background = (SET.autoSprint && -dy / R > 0.88) ? '#86f7e4' : '';
    moveX = dx / R; moveY = -dy / R;
    if (Math.abs(moveX) < 0.15) moveX = 0; if (Math.abs(moveY) < 0.15) moveY = 0;
  });
  const endStick = e => { if (e.pointerId !== sid) return; sid = null; moveX = moveY = 0; stick.style.display = 'none'; };
  zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);
  look.addEventListener('pointerdown', e => { if (lid !== null) return; lid = e.pointerId; const q0 = pt(e); lx = q0.x; ly = q0.y; try { look.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); });
  look.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; const q = pt(e); turnIn += (q.x - lx) * 0.0068 * SET.lookTouch; pitchIn -= (q.y - ly) * 0.003 * SET.lookTouch; lx = q.x; ly = q.y; });
  const endLook = e => { if (e.pointerId === lid) lid = null; };
  look.addEventListener('pointerup', endLook); look.addEventListener('pointercancel', endLook);
  const btn = (id, down, up) => {
    const b = $(id);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (_) {} if (editing) return edDown(e, b); down(); });
    if (up) { b.addEventListener('pointerup', e => { if (!editing) up(e); }); b.addEventListener('pointercancel', e => { if (!editing) up(e); }); }
  };
  btn('bFire', () => { if (state === 'play') firing = true; }, () => { firing = false; });
  btn('bRel', () => state === 'play' && startReload());
  btn('bSwap', () => state === 'play' && swapGun());
  btn('bUse', () => state === 'play' && doUse());
  btn('bSlide', () => { if (state === 'play') slideReq = true; });
  btn('bKnife', () => { if (state === 'play') knifeReq = true; });
  btn('bAim', () => { if (state === 'play') { adsIn = !adsIn; $('bAim').classList.toggle('on', adsIn); } });
  btn('bPause', () => pause());
  btn('bSprint', () => { if (state === 'play') { sprintLock = !sprintLock; $('bSprint').classList.toggle('on', sprintLock); } });
})();

/* UI wiring lives in the lobby section below */
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 150));

/* ---------- lobby, skins, settings, layout editor ---------- */
function screen(id) { screenRaw(id); }
const coins = () => store.get('coins', 400);
function setCoins(n) { store.set('coins', n); for (const id of ['coinsTop', 'coinsArm']) $(id).textContent = n.toLocaleString(); }
const SKINS = [
  { id: 'default', name: 'Factory', cost: 0, tier: 'Standard' },
  { id: 'crimson', name: 'Crimson', cost: 300, tier: 'Rare', col: [215, 40, 35] },
  { id: 'toxic', name: 'Toxic', cost: 400, tier: 'Rare', col: [95, 230, 70] },
  { id: 'arctic', name: 'Arctic', cost: 500, tier: 'Rare', col: [150, 215, 255] },
  { id: 'gold', name: 'Gold Rush', cost: 1500, tier: 'Legendary', art: true },
  { id: 'neon', name: 'Neon Oni', cost: 2500, tier: 'Mythic', art: true }
];
const SKIN_W = ['pistol', 'smg', 'shotgun', 'zapper'];
const skinsFor = w => SKINS.filter(k => !k.art || IMG[WEAP[w].img + '_' + k.id]);
let EQ = Object.assign({}, store.get('skins', {}));
let OWNED = new Set(store.get('owned', []));
const skinCache = {};
function recolor(src, col) {
  return perm(src, (p, i) => {
    if (p[i + 3] < 10) return;
    const r = p[i], g = p[i + 1], b = p[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0, lum = mx / 255;
    if (sat < 0.32 && lum > 0.09) {
      const k = Math.min(1.25, (r + g + b) / 765 * 2.1);
      p[i] = Math.min(255, r * 0.15 + col[0] * k * 0.85); p[i + 1] = Math.min(255, g * 0.15 + col[1] * k * 0.85); p[i + 2] = Math.min(255, b * 0.15 + col[2] * k * 0.85);
    }
  });
}
function gunImg(id, up) {
  const sid = EQ[id] || 'default', key = id + ':' + sid + ':' + (up ? 1 : 0);
  if (skinCache[key]) return skinCache[key];
  const w = WEAP[id], sk = SKINS.find(k => k.id === sid) || SKINS[0];
  let img = IMG[w.img];
  if (sk.art && IMG[w.img + '_' + sid]) img = IMG[w.img + '_' + sid];
  else if (sk.col) img = recolor(IMG[w.img], sk.col);
  if (up) img = tinted(img, '#b14bff', 0.28);
  return (skinCache[key] = img);
}
function skinPreview(id, sid) { const keep = EQ[id]; EQ[id] = sid; const im = gunImg(id, false); EQ[id] = keep; return im; }
function drawFit(cvs, img) {
  const g = cvs.getContext('2d'); g.clearRect(0, 0, cvs.width, cvs.height);
  const sc = Math.min(cvs.width / img.width, cvs.height / img.height) * 0.94;
  g.drawImage(img, (cvs.width - img.width * sc) / 2, cvs.height - img.height * sc, img.width * sc, img.height * sc);
}
let stageIdx = 0;
function refreshLobby() {
  showBest(); setCoins(coins());
  const c = charDef(pickedChar()), img = charImg(c.id);
  if (img) drawFit($('stageChar'), img);
  $('stName').textContent = c.name;
  $('stSkin').textContent = c.sub;
  if (window.__lobby3d) window.__lobby3d.refreshChar();
}
function stepChar(d) { const i = CHARS.findIndex(c => c.id === pickedChar()); charChoice = CHARS[(i + d + CHARS.length) % CHARS.length].id; store.set('char', charChoice); refreshLobby(); }
$('stPrev').addEventListener('click', () => stepChar(-1));
$('stNext').addEventListener('click', () => stepChar(1));

let armW = 'pistol';
function renderArmory() {
  setCoins(coins());
  $('armTabs').innerHTML = SKIN_W.map(w => '<button data-w="' + w + '" class="' + (w === armW ? 'on' : '') + '">' + esc(WEAP[w].name) + '</button>').join('');
  const list = skinsFor(armW), cur = EQ[armW] || 'default';
  $('armGrid').innerHTML = list.map(k => {
    const own = k.cost === 0 || OWNED.has(armW + ':' + k.id), eq = cur === k.id;
    const btn = eq ? '<button disabled>Equipped</button>' : own ? '<button data-eq="' + k.id + '">Equip</button>' : '<button class="buy" data-buy="' + k.id + '"' + (coins() < k.cost ? ' disabled' : '') + '>Buy · ' + k.cost + ' coins</button>';
    return '<div class="card' + (eq ? ' eq' : '') + '"><canvas width="200" height="200" data-pv="' + k.id + '"></canvas><b>' + esc(k.name) + '</b><span class="tier">' + k.tier + '</span>' + btn + '</div>';
  }).join('');
  for (const c of document.querySelectorAll('#armGrid canvas')) drawFit(c, skinPreview(armW, c.dataset.pv));
}
$('armTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { armW = b.dataset.w; renderArmory(); } });
$('armGrid').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.buy) {
    const k = SKINS.find(x => x.id === b.dataset.buy); if (coins() < k.cost) return;
    setCoins(coins() - k.cost); OWNED.add(armW + ':' + k.id); store.set('owned', [...OWNED]);
    EQ[armW] = k.id; play('buy', 0.8);
  } else if (b.dataset.eq) EQ[armW] = b.dataset.eq;
  store.set('skins', EQ); renderArmory(); refreshLobby();
});

const SET_UI = [
  ['h', 'Controls'],
  ['s', 'lookY', 'Look up and down', 'Off keeps the camera level, like before', [[true, 'On'], [false, 'Off']]],
  ['s', 'invY', 'Invert up/down look', 'For flight-style controls', [[false, 'Off'], [true, 'On']]],
  ['r', 'lookTouch', 'Touch look speed', 'Phones and tablets', 0.3, 3, 0.05],
  ['r', 'lookMouse', 'Mouse look speed', 'Desktop', 0.3, 3, 0.05],
  ['s', 'autoSprint', 'Auto-sprint', 'Push the stick fully forward. Off adds a SPRINT button', [[true, 'On'], [false, 'Off']]],
  ['r', 'btnOp', 'Button opacity', '', 0.25, 1, 0.05],
  ['h', 'Controller'],
  ['r', 'lookPad', 'Controller look speed', 'Right stick', 0.3, 3, 0.05],
  ['s', 'rumble', 'Vibration', 'Rumble when you shoot or get hit', [[true, 'On'], [false, 'Off']]],
  ['h', 'Display'],
  ['s', 'gfx', 'Graphics', 'Higher is sharper, lower runs faster', [['low', 'Low'], ['med', 'Medium'], ['high', 'High']]],
  ['s', 'cross', 'Crosshair', '', [['plus', 'Cross'], ['dot', 'Dot'], ['ring', 'Ring']]],
  ['s', 'ccol', 'Crosshair colour', '', [['#ffffff', 'White'], ['#ffd21a', 'Yellow'], ['#7dff6a', 'Green'], ['#86f7e4', 'Cyan'], ['#ff4fd8', 'Pink']]],
  ['s', 'fps', 'Show FPS', '', [[true, 'On'], [false, 'Off']]],
  ['h', 'Sound'],
  ['r', 'vol', 'Master volume', '', 0, 1, 0.05],
  ['r', 'amb', 'Ambience', 'Wind, crickets, crows', 0, 1, 0.05],
  ['r', 'mus', 'Menu music', 'Plays on the main menu', 0, 1, 0.05]
];
const fmt = (k, v) => k === 'vol' || k === 'amb' || k === 'mus' || k === 'btnOp' ? Math.round(v * 100) + '%' : (+v).toFixed(2) + '×';
function renderSettings() {
  $('setList').innerHTML = SET_UI.map((r, i) => {
    if (r[0] === 'h') return '<h3>' + r[1] + '</h3>';
    const lab = '<label for="set_' + r[1] + '">' + r[2] + (r[3] ? '<small>' + r[3] + '</small>' : '') + '</label>';
    if (r[0] === 'r') return lab + '<div style="display:flex;align-items:center"><input type="range" id="set_' + r[1] + '" data-k="' + r[1] + '" min="' + r[4] + '" max="' + r[5] + '" step="' + r[6] + '" value="' + SET[r[1]] + '"><span class="val" id="v_' + r[1] + '">' + fmt(r[1], SET[r[1]]) + '</span></div>';
    return lab + '<div class="seg" data-k="' + r[1] + '">' + r[4].map(([v, t], j) => '<button data-j="' + j + '" class="' + (SET[r[1]] === v ? 'on' : '') + '"' + (r[1] === 'ccol' ? ' style="border-bottom-color:' + v + ';border-bottom-width:6px"' : '') + '>' + t + '</button>').join('') + '</div>';
  }).join('');
}
$('setList').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  SET[k] = +e.target.value; $('v_' + k).textContent = fmt(k, SET[k]); saveSet(false);
});
$('setList').addEventListener('click', e => {
  const b = e.target.closest('.seg button'); if (!b) return;
  const k = b.parentNode.dataset.k, row = SET_UI.find(r => r[1] === k);
  SET[k] = row[4][+b.dataset.j][0]; saveSet(k === 'gfx'); renderSettings();
});
function saveSet(resizeToo) { store.set('settings', SET); applySet(); if (resizeToo) resize(); }
function applySet() {
  document.documentElement.style.setProperty('--cc', SET.ccol);
  document.documentElement.style.setProperty('--bo', SET.btnOp);
  cgAudio();
  if (ambGain) ambGain.gain.value = SET.amb;
  if (menuGain && AC) { menuGain.gain.cancelScheduledValues(AC.currentTime); menuGain.gain.value = SET.mus; }
  $('fps').style.display = SET.fps ? 'block' : 'none';
  $('bSprint').style.display = SET.autoSprint ? 'none' : 'grid';
}
$('bResetSet').addEventListener('click', () => { SET = Object.assign({}, DEF_SET); saveSet(true); renderSettings(); });

/* layout editor */
const BTN_IDS = ['bFire', 'bRel', 'bSwap', 'bKnife', 'bAim', 'bSlide', 'bSprint', 'bUse', 'bPause'];
let LAYOUT = store.get('layout', {}), edT = null, edSelId = null, edBack = 'title', drag = null;
function applyLayout(L) {
  for (const id of BTN_IDS) {
    const el = $(id), l = L[id];
    el.style.left = el.style.top = el.style.right = el.style.bottom = el.style.transform = '';
    if (l) { el.style.left = (l.x * 100) + '%'; el.style.top = (l.y * 100) + '%'; el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.transform = 'translate(-50%,-50%) scale(' + (l.s || 1) + ')'; }
  }
}
function captureBtn(id) {
  if (edT[id]) return edT[id];
  const r = $(id).getBoundingClientRect();
  const c = pt({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  return (edT[id] = { x: c.x / vw(), y: c.y / vh(), s: 1 });
}
function selectBtn(id) {
  edSelId = id;
  for (const b of BTN_IDS) $(b).classList.toggle('sel', b === id);
  $('edSel').textContent = $(id).dataset.n; $('edSize').value = (edT[id] && edT[id].s) || 1;
}
function edDown(e, b) {
  const l = captureBtn(b.id); applyLayout(edT); selectBtn(b.id);
  const q = pt(e); drag = { id: b.id, dx: q.x - l.x * vw(), dy: q.y - l.y * vh(), pid: e.pointerId };
}
addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pid) return;
  const l = edT[drag.id];
  const q = pt(e);
  l.x = Math.min(0.98, Math.max(0.02, (q.x - drag.dx) / vw()));
  l.y = Math.min(0.97, Math.max(0.03, (q.y - drag.dy) / vh()));
  applyLayout(edT);
});
addEventListener('pointerup', () => { drag = null; });
function openEditor(back) {
  edBack = back; editing = true; edT = JSON.parse(JSON.stringify(LAYOUT)); edSelId = null;
  firing = false; screen(null);
  $('editor').classList.add('on'); document.body.classList.add('editing'); $('touch').style.display = 'block'; $('touch').classList.add('edit'); $('touch').style.zIndex = 8; $('edBar').style.zIndex = 9;
  $('edOp').value = SET.btnOp; $('edSel').textContent = 'Tap a button'; applyLayout(edT);
  for (const b of BTN_IDS) $(b).classList.remove('sel');
}
function closeEditor() {
  editing = false; drag = null;
  $('editor').classList.remove('on'); document.body.classList.remove('editing'); $('touch').classList.remove('edit'); $('touch').style.zIndex = '';
  for (const b of BTN_IDS) $(b).classList.remove('sel');
  $('bUse').style.display = 'none'; applySet();
  if (edBack === 'pause') { screen('pause'); $('touch').style.display = inputMode === 'touch' ? 'block' : 'none'; }
  else { $('touch').style.display = 'none'; screen(edBack); }
}
$('edSize').addEventListener('input', e => { if (!edSelId) return; captureBtn(edSelId).s = +e.target.value; applyLayout(edT); });
$('edOp').addEventListener('input', e => { SET.btnOp = +e.target.value; document.documentElement.style.setProperty('--bo', SET.btnOp); });
$('edReset').addEventListener('click', () => { edT = {}; applyLayout(edT); $('edSize').value = 1; SET.btnOp = 1; $('edOp').value = 1; document.documentElement.style.setProperty('--bo', 1); });
$('edCancel').addEventListener('click', () => { SET = Object.assign({}, DEF_SET, store.get('settings', {})); applyLayout(LAYOUT); closeEditor(); });
$('edSave').addEventListener('click', () => { LAYOUT = edT; store.set('layout', LAYOUT); store.set('settings', SET); applyLayout(LAYOUT); closeEditor(); });

/* map picker */
let mapChoice = null; // kept in memory too, for browsers that block storage
function pickedMap() { const m = mapChoice || store.get('map', 'town'); return MAPS[m] ? m : 'town'; }
function renderMapPick() {
  $('mapPick').innerHTML = MAP_ORDER.map(id => '<button data-map="' + id + '" class="' + (id === pickedMap() ? 'on' : '') + '"><b>' + esc(MAPS[id].name) + '</b><span>' + esc(MAPS[id].blurb) + '</span></button>').join('');
  $('bPlay').querySelector('small').textContent = 'SOLO OR CO-OP · ' + MAPS[pickedMap()].short;
}
$('mapPick').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; mapChoice = b.dataset.map; store.set('map', mapChoice); renderMapPick(); });
/* navigation */
let backTo = 'title';
const go = (id, from) => { backTo = from; screen(id); };
for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => screen(backTo));
$('bPlay').addEventListener('click', () => { renderMapPick(); $('callsign').value = store.get('name', 'Survivor' + (10 + Math.random() * 89 | 0)); $('coopNote').style.display = coopSupported() ? 'none' : ''; for (const b of ['bHost', 'bJoin']) $(b).disabled = !coopSupported(); showRoom(null); backTo = 'title'; });
$('bSolo').addEventListener('click', () => { netLeave(); startGame(); });
$('bHost').addEventListener('click', hostRoom);
$('bJoin').addEventListener('click', () => { showRoom('join'); $('roomStatus2').textContent = ''; setTimeout(() => $('joinCode').focus(), 50); });
$('bJoinGo').addEventListener('click', joinRoom);
$('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
$('bRoomStart').addEventListener('click', hostStart);
$('bInvite').addEventListener('click', () => {
  const link = cgInviteLink(NET.code); if (!link) return;
  const ok = () => showToast('Invite link copied'), no = () => showToast(link);
  try { navigator.clipboard.writeText(link).then(ok, no); } catch (_) { no(); }
});
for (const b of document.querySelectorAll('[data-leave]')) b.addEventListener('click', () => { netLeave(); showRoom(null); });
$('bAgain').addEventListener('click', () => { if (NET.role === 'client') { showToast('Waiting for the host to start again…'); return; } if (NET.role === 'host') hostStart(); else startGame(); });
$('bTitle').addEventListener('click', () => { netLeave(); toTitle(); });
$('bQuit').addEventListener('click', () => go('confirm', 'pause'));
$('bConfNo').addEventListener('click', () => screen('pause'));
$('bConfYes').addEventListener('click', quitGame);
$('bRestart').addEventListener('click', () => { if (NET.role === 'client') { showToast('Only the host can restart'); return; } payout(); if (NET.role === 'host') hostStart(); else startGame(); });
$('hudPause').addEventListener('click', e => { e.stopPropagation(); pause(); });
$('bExit').addEventListener('click', () => {
  try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (_) {}
  try { window.close(); } catch (_) {}
  setTimeout(() => showToast('To leave, close this tab or switch apps. Your progress is saved.'), 150);
});
$('bResume').addEventListener('click', resume);
$('bArmory').addEventListener('click', () => { renderArmory(); go('armory', 'title'); });
$('bSettings').addEventListener('click', () => { renderSettings(); go('settings', 'title'); });
$('bControls').addEventListener('click', () => openEditor('title'));
$('bHelp').addEventListener('click', () => go('help', 'title'));
$('bPauseSet').addEventListener('click', () => { renderSettings(); go('settings', 'pause'); });
$('bPauseCtl').addEventListener('click', () => openEditor('pause'));
$('bEditFromSet').addEventListener('click', () => openEditor(backTo === 'pause' ? 'pause' : 'title'));

$('bFull').addEventListener('click', () => {
  const el = document.documentElement;
  try { const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); if (p && p.then) p.then(lockLandscape, () => {}); } catch (_) {}
});
$('hangar').style.backgroundImage = 'url(assets/img/hangar.jpg)';
const TIPS = ['Tip: slide out of a sprint to cover the most ground.', 'Tip: headshots do double damage and pay 50 extra on the kill.', 'Tip: pop a Bloater inside a crowd and let it do the work.', 'Tip: hold right click, LT or tap Aim to zoom in and tighten your spread.', 'Tip: knife kills pay 70 extra points.', 'Tip: every 5th round the hounds come. Stay near open ground.', 'Tip: the Forge upgrades whatever gun is in your hands.', 'Tip: you can move and resize every button in Controls.'];
$('loadTip').textContent = TIPS[Math.random() * TIPS.length | 0];


/* ---------- co-op networking (PeerJS / WebRTC, host-authoritative, up to 4 players) ---------- */
const NET = { role: 'solo', peer: null, conns: {}, host: null, id: 'me', name: '', players: {}, zid: 1, sendT: 0, snapT: 0, code: '', lobby: [], overSent: false };
const ZT = ['walker', 'runner', 'brute', 'hound', 'bloater'];
const ZDEF = { walker: { h: 0.92, r: 0.27, spd: 1 }, runner: { h: 0.88, r: 0.25, spd: 2.4 }, brute: { h: 1.22, r: 0.38, spd: 1.1 }, hound: { h: 0.62, r: 0.28, spd: 3.8 } };
let reviving = null;
const zmap = new Map();
function coopSupported() {
  if (!window.Peer || typeof RTCPeerConnection === 'undefined') return false;
  try { const pc = new RTCPeerConnection(); pc.close(); return true; } catch (_) { return false; }
}
function peerOpts() {
  const q = new URLSearchParams(location.search).get('peer');
  if (!q) return { debug: 0 };
  const [host, port] = q.split(':');
  return { host, port: +port || 9000, path: '/', secure: false, debug: 0 };
}
function callsign() { return ($('callsign') && $('callsign').value.trim().slice(0, 14)) || store.get('name', 'Survivor'); }
function allPlayers() {
  const me = { id: NET.id, x: P.x, y: P.y, down: P.down || P.dead, name: NET.name };
  return [me, ...Object.values(NET.players).map(m => ({ id: m.id, x: m.x, y: m.y, down: m.down || m.dead, name: m.name }))];
}
function targets() { return allPlayers().filter(t => !t.down); }
function nearestTarget(z) {
  let best = null, bd = 1e9;
  for (const t of targets()) { const d = (t.x - z.x) ** 2 + (t.y - z.y) ** 2; if (d < bd) { bd = d; best = t; } }
  return best;
}
function netSend(m) { if (NET.role === 'client' && NET.host && NET.host.open) try { NET.host.send(m); } catch (_) {} }
function netTo(id, m) {
  if (id === NET.id) { onMsg(m, NET.id); return; }
  const c = NET.conns[id]; if (c && c.open) try { c.send(m); } catch (_) {}
}
function netBroadcast(m) { if (NET.role !== 'host') return; for (const c of Object.values(NET.conns)) if (c.open) try { c.send(m); } catch (_) {} }

function goDown() {
  P.down = true; P.hp = 0; P.bleed = 30; P.sprint = false; reviving = null;
  showMsg("YOU'RE DOWN", 'Hold on. A teammate can revive you.', 3); white = 0.4;
}
function getRevived() {
  if (!P.down) return;
  P.down = false; P.hp = Math.round(P.maxHp * 0.5); P.lastHurt = time; showMsg('REVIVED', 'Back in the fight.', 1.8); play('drink', 0.6, 1.3);
}
function respawn() {
  P.down = false; P.dead = false; P.hp = BASE_HP; P.maxHp = BASE_HP; P.perks = {}; updatePerksHud();
  const mate = Object.values(NET.players).find(m => !m.down && !m.dead);
  if (mate) { P.x = mate.x; P.y = mate.y; } else { P.x = CUR.spawn[0]; P.y = CUR.spawn[1]; }
  showMsg('BACK IN', 'You respawned for the new round.', 2);
}
function downTick(dt) {
  if (P.down) {
    P.bleed -= dt;
    if (P.bleed <= 0) { P.down = false; P.dead = true; showMsg('BLED OUT', "You'll respawn next round.", 3); }
  }
  if (reviving) {
    const m = NET.players[reviving.id];
    if (!m || !m.down || P.down || Math.hypot(m.x - P.x, m.y - P.y) > 1.6) reviving = null;
    else { reviving.t -= dt; if (reviving.t <= 0) { const id = reviving.id; reviving = null; if (NET.role === 'host') netTo(id, { t: 'revived' }); else netSend({ t: 'revive', to: id }); addPoints(100); showMsg('REVIVED ' + m.name.toUpperCase(), '+100', 1.6); } }
  }
  if (NET.role === 'host' && state === 'play' && !NET.overSent && allPlayers().every(t => t.down)) {
    NET.overSent = true; netBroadcast({ t: 'over' }); die();
  }
}

/* host: snapshot of the shared world, ~12 times a second */
function snapshot() {
  const bits = arr => arr.reduce((b, v, i) => b | (v ? 1 << i : 0), 0);
  const gens = props.filter(p => p.t === 'gen'), skulls = props.filter(p => p.t === 'skull');
  return {
    t: 's', r: round, hr: houndRound ? 1 : 0,
    z: zombies.map(z => [z.id, ZT.indexOf(z.type), Math.round(z.x * 100), Math.round(z.y * 100), Math.round(Math.min(1, z.rise) * 100), z.dead ? 1 : 0, z.atkA > 0 ? 1 : 0, z.hitA > 0 ? 1 : 0, Math.round(z.spd * 10)]),
    d: bits(DOORS.map(d => d.open)), g: bits(gens.map(p => p.on)), pw: power ? 1 : 0, sk: bits(skulls.map(p => p.shot)), egg: eggDone ? 1 : 0,
    cr: [crate.st, crate.show, crate.owner || null],
    tr: (tp => tp ? [+tp.on.toFixed(1), Math.ceil(tp.cd)] : null)(props.find(p => p.t === 'trap')), st: storm ? 1 : 0,
    dr: drops.map(d => [d.k, Math.round(d.x * 100), Math.round(d.y * 100), Math.round(d.t)]),
    ins: Math.ceil(insta), db: Math.ceil(dbl),
    pl: [[NET.id, NET.name, Math.round(P.x * 100), Math.round(P.y * 100), +P.a.toFixed(2), P.down ? 1 : 0, P.dead ? 1 : 0, P.guns[P.cur].id, (firing || padFiring) && !P.sprint ? 1 : 0, pickedChar()],
      ...Object.values(NET.players).map(m => [m.id, m.name, Math.round(m.x * 100), Math.round(m.y * 100), m.a, m.down ? 1 : 0, m.dead ? 1 : 0, m.gun, m.f ? 1 : 0, m.ch])]
  };
}
function setPlayer(id, name, x, y, a, down, dead, gun, f, ch) {
  let m = NET.players[id];
  if (!m) { m = NET.players[id] = { id, rx: x, ry: y, fireT: 0 }; }
  if (down && !m.down && !dead) showMsg(name.toUpperCase() + ' IS DOWN', 'Get to them and revive.', 2.2);
  m.mv = Math.hypot(x - m.x, y - m.y) > 0.01;
  Object.assign(m, { name, x, y, a, down: !!down, dead: !!dead, gun, f: !!f, ch: CHARS.some(c => c.id === ch) ? ch : 'foreman', seen: performance.now() });
}
/* client: apply the host's snapshot */
function applySnap(m) {
  if (m.r !== round) {
    round = m.r; houndRound = !!m.hr; roundFx();
    if (P.dead || P.down) respawn();
  }
  const seen = new Set();
  for (const a of m.z) {
    const id = a[0]; seen.add(id);
    let z = zmap.get(id);
    if (!z) {
      const type = ZT[a[1]], D = ZDEF[type];
      z = { id, type, x: a[2] / 100, y: a[3] / 100, h: D.h, r: D.r, spd: a[8] / 10, rise: a[4] / 100, dead: 0, ph: Math.random() * 6, flashT: 0, hitA: 0, atkA: 0, groanT: 2 + Math.random() * 4 };
      zombies.push(z); zmap.set(id, z);
      if (type === 'hound') { white = 0.35; sparkle(z.x, z.y, 0.3, '#ff7a00', 18, 3); playAt('hound', z.x, z.y, 1); }
      else if (z.rise < 0.4) { mounds.push({ x: z.x, y: z.y, t: 8 }); playAt('dig', z.x, z.y, 0.9); }
    }
    z.tx = a[2] / 100; z.ty = a[3] / 100; z.trise = a[4] / 100;
    if (a[5] && !z.dead) { z.dead = 0.001; playAt('zdeath', z.x, z.y, 0.8, 0.9 + Math.random() * 0.2); blood(z, 12); }
    if (a[6]) z.atkA = 0.3;
    if (a[7] && z.hitA <= 0) { z.flashT = 0.08; z.hitA = 0.16; }
  }
  for (const z of zombies) if (!seen.has(z.id) && !z.dead) z.dead = 0.001;
  DOORS.forEach((d, i) => { if (m.d & (1 << i)) openDoor(d); });
  props.filter(p => p.t === 'gen').forEach((p, i) => { if ((m.g & (1 << i)) && !p.counted) genOn(p); });
  if (m.pw && !power) powerOn();
  props.filter(p => p.t === 'skull').forEach((p, i) => { if ((m.sk & (1 << i)) && !p.synced) { p.synced = true; p.shot = true; sparkle(p.x, p.y, 0.4, '#7dff6a', 24); play('egg', 0.7); } else if (!(m.sk & (1 << i)) && p.shot) { p.shot = false; p.synced = false; } });
  { const tr = props.find(p => p.t === 'trap'); if (tr && m.tr) { tr.on = m.tr[0]; tr.cd = m.tr[1]; } }
  storm = !!m.st;
  skullsShot = props.filter(p => p.t === 'skull' && p.shot).length;
  if (m.egg && !eggDone) { eggDone = true; showMsg('THE SKULLS ARE PLEASED', CUR.txt.egg, 3.5); updateObjective(); }
  const [st, show, owner] = m.cr;
  if (st === 'roll' && crate.st !== 'roll') { play('crate', 0.8); sparkle(crate.x, crate.y, 0.5, '#ff4fd8', 20); }
  crate.st = st; crate.owner = owner; if (st !== 'roll') crate.show = show;
  drops = m.dr.map(d => ({ k: d[0], x: d[1] / 100, y: d[2] / 100, t: d[3] }));
  insta = m.ins; dbl = m.db;
  const ids = new Set();
  for (const p of m.pl) { if (p[0] === NET.id) continue; ids.add(p[0]); setPlayer(p[0], p[1], p[2] / 100, p[3] / 100, p[4], p[5], p[6], p[7], p[8], p[9]); }
  for (const id of Object.keys(NET.players)) if (!ids.has(id)) delete NET.players[id];
}
/* client: smooth the host's zombies between snapshots */
function clientWorld(dt) {
  groanBudget = Math.min(2, groanBudget + dt * 0.8);
  for (const z of zombies) {
    if (z.flashT > 0) z.flashT -= dt;
    z.hitA = (z.hitA || 0) - dt; z.atkA = (z.atkA || 0) - dt;
    if (z.dead) { z.dead += dt; continue; }
    if (z.trise !== undefined) z.rise += (z.trise - z.rise) * Math.min(1, dt * 8);
    if (z.rise < 1 && Math.random() < dt * 25) dirt(z.x, z.y, 1);
    const ox = z.x, oy = z.y;
    if (z.tx !== undefined) { z.x += (z.tx - z.x) * Math.min(1, dt * 10); z.y += (z.ty - z.y) * Math.min(1, dt * 10); }
    z.ph += Math.hypot(z.x - ox, z.y - oy) * 5;
    z.groanT -= dt;
    if (z.groanT <= 0) { z.groanT = 3 + Math.random() * 5; const d = Math.hypot(P.x - z.x, P.y - z.y); if (d < 14 && groanBudget >= 1) { groanBudget--; playAt(z.type === 'hound' ? 'hound' : z.type === 'brute' ? 'brute' : 'groan1', z.x, z.y, 0.5, 0.85 + Math.random() * 0.3); } }
    if (z.type === 'hound' && Math.random() < dt * 10) parts.push({ x: z.x, y: z.y, z: 0.4, vx: 0, vy: 0, vz: 1.2, life: 0.4, c: Math.random() < 0.5 ? '#ff7a00' : '#ffd21a', s: 0.05, g: 0 });
  }
  zombies = zombies.filter(z => { const keep = !z.dead || z.dead < 0.6; if (!keep) zmap.delete(z.id); return keep; });
  for (const mo of mounds) mo.t -= dt; mounds = mounds.filter(mo => mo.t > 0);
  if (crate.st === 'roll' && Math.random() < dt * 9) crate.show = CRATE_POOL[Math.random() * CRATE_POOL.length | 0][0];
}
/* every frame for both roles */
function netTick(dt) {
  if (NET.role === 'solo') return;
  for (const m of Object.values(NET.players)) {
    m.rx += (m.x - m.rx) * Math.min(1, dt * 12); m.ry += (m.y - m.ry) * Math.min(1, dt * 12);
    if (m.f && !m.down && !m.dead) { m.fireT -= dt; if (m.fireT <= 0) { const w = WEAP[m.gun] || WEAP.pistol; playAt(w.snd, m.x, m.y, 0.45, 0.95 + Math.random() * 0.1); m.fireT = w.rate; } }
  }
  NET.sendT -= dt;
  if (NET.role === 'client' && NET.sendT <= 0) {
    NET.sendT = 1 / 15;
    netSend({ t: 'st', x: Math.round(P.x * 100), y: Math.round(P.y * 100), a: +P.a.toFixed(2), down: P.down ? 1 : 0, dead: P.dead ? 1 : 0, gun: P.guns[P.cur].id, f: (firing || padFiring) && !P.sprint ? 1 : 0, ch: pickedChar() });
  }
  if (NET.role === 'host' && NET.sendT <= 0) { NET.sendT = 1 / 12; netBroadcast(snapshot()); }
}
/* messages */
function onMsg(m, from) {
  if (!m || typeof m !== 'object') return;
  if (NET.role === 'host') {
    switch (m.t) {
      case 'hello': {
        if (Object.keys(NET.conns).length > 3 && !NET.lobby.find(l => l.id === from)) return;
        NET.lobby = NET.lobby.filter(l => l.id !== from); NET.lobby.push({ id: from, name: String(m.name || 'Survivor').slice(0, 14) });
        lobbyUpdate(); break;
      }
      case 'st': if (state === 'play' || state === 'paused') { const n = (NET.lobby.find(l => l.id === from) || {}).name || 'Survivor'; setPlayer(from, n, m.x / 100, m.y / 100, m.a, m.down, m.dead, m.gun, m.f, m.ch); } break;
      case 'hit': { const z = zombies.find(z => z.id === m.id); if (z && !z.dead) damage(z, Math.min(+m.d || 0, 40000), !!m.m, from, !!m.h); break; }
      case 'boomAt': if (typeof m.x === 'number' && typeof m.y === 'number') explode(m.x, m.y, Math.min(3, +m.r || 2), Math.min(+m.d || 0, 40000), 0, from); break;
      case 'trap': activateTrap(from); break;
      case 'door': if (DOORS[m.i]) openDoor(DOORS[m.i]); break;
      case 'gen': if (props[m.i] && props[m.i].t === 'gen') genOn(props[m.i]); break;
      case 'skull': if (props[m.i] && props[m.i].t === 'skull' && !props[m.i].shot && power) shootSkull(props[m.i], true, m.k === 'knife' ? 'knife' : 'shot'); break;
      case 'boom': if (NET.role === 'client' && typeof m.x === 'number') boomFx(m.x, m.y, Math.min(3, +m.r || 2)); break;
      case 'crate': if (crate.st === 'idle') { crate.owner = from; crate.st = 'roll'; crate.timer = 2.7; play('crate', 0.8); sparkle(crate.x, crate.y, 0.5, '#ff4fd8', 20); } else netTo(from, { t: 'pts', n: crate.cost }); break;
      case 'crateTake': if (crate.owner === from) { crate.st = 'idle'; crate.show = null; } break;
      case 'revive': if (m.to === NET.id) getRevived(); else netTo(m.to, { t: 'revived' }); break;
    }
  } else {
    switch (m.t) {
      case 's': if (state === 'play' || state === 'paused') applySnap(m); break;
      case 'pts': P.points += m.n; if (m.k) P.kills++; break;
      case 'hurt': hurt(m.n); break;
      case 'drop': takeDrop(m.k); break;
      case 'revived': getRevived(); break;
      case 'over': if (state === 'play' || state === 'paused') die(); break;
      case 'lobby': NET.lobby = m.list; NET.hostMap = MAPS[m.map] ? m.map : 'town'; lobbyUpdate(); break;
      case 'start': NET.players = {}; zmap.clear(); startGame(m.idx, MAPS[m.map] ? m.map : 'town'); break;
      case 'full': showToast('That room is full (4 players).'); netLeave(); break;
    }
  }
}

/* lobby flow */
function hostRoom() {
  netLeave();
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  NET.code = Array.from({ length: 4 }, () => A[Math.random() * A.length | 0]).join('');
  NET.name = callsign(); store.set('name', NET.name);
  NET.role = 'host'; NET.lobby = [];
  $('roomCode').textContent = NET.code; $('roomStatus').textContent = 'Opening room…'; showRoom('host');
  const peer = NET.peer = new Peer('deadshift-' + NET.code, peerOpts());
  peer.on('open', id => { NET.id = id; $('roomStatus').textContent = 'Share the code. Friends join from Play → Join co-op.'; lobbyUpdate(); $('bInvite').style.display = CG.on ? '' : 'none'; });
  peer.on('connection', c => {
    c.on('open', () => {
      if (Object.keys(NET.conns).length >= 3 || state === 'play') { try { c.send({ t: 'full' }); } catch (_) {} setTimeout(() => c.close(), 300); return; }
      NET.conns[c.peer] = c;
    });
    c.on('data', d => onMsg(d, c.peer));
    c.on('close', () => { delete NET.conns[c.peer]; delete NET.players[c.peer]; NET.lobby = NET.lobby.filter(l => l.id !== c.peer); lobbyUpdate(); if (state === 'play') showToast('A player left the game'); });
  });
  peer.on('error', e => { $('roomStatus').textContent = e.type === 'unavailable-id' ? 'Code clash, try again.' : 'Connection problem: ' + (e.type || 'unknown'); });
}
function joinRoom() {
  const code = $('joinCode').value.trim().toUpperCase();
  if (code.length !== 4) { $('roomStatus2').textContent = 'Enter the 4-letter code.'; return; }
  netLeave();
  NET.name = callsign(); store.set('name', NET.name);
  NET.role = 'client'; NET.code = code;
  $('roomStatus2').textContent = 'Connecting…';
  const peer = NET.peer = new Peer(peerOpts());
  peer.on('open', id => {
    NET.id = id;
    const c = NET.host = peer.connect('deadshift-' + code, { reliable: true });
    const t = setTimeout(() => { if (!c.open) $('roomStatus2').textContent = 'No room with that code. Check it and try again.'; }, 8000);
    c.on('open', () => { clearTimeout(t); c.send({ t: 'hello', name: NET.name }); $('roomStatus2').textContent = 'Connected. Waiting for the host to start…'; });
    c.on('data', d => onMsg(d, 'host'));
    c.on('close', () => { if (NET.role !== 'client') return; showToast('Lost connection to the host'); if (state === 'play' || state === 'paused') quitGame(); NET.role = 'solo'; lobbyUpdate(); });
  });
  peer.on('error', e => { $('roomStatus2').textContent = e.type === 'peer-unavailable' ? 'No room with that code.' : 'Connection problem: ' + (e.type || 'unknown'); });
}
function netLeave() {
  try { if (NET.peer) NET.peer.destroy(); } catch (_) {}
  Object.assign(NET, { role: 'solo', peer: null, conns: {}, host: null, id: 'me', players: {}, lobby: [] });
  zmap.clear();
}
function lobbyUpdate() {
  const list = NET.role === 'host' ? [{ id: NET.id, name: NET.name + ' (host)' }, ...NET.lobby] : NET.lobby;
  if (NET.role === 'host') netBroadcast({ t: 'lobby', list, map: pickedMap() });
  const html = list.map(l => '<li>' + esc(l.name) + '</li>').join('') || '<li style="opacity:.6">Nobody yet</li>';
  $('roomList').innerHTML = html; $('roomList2').innerHTML = html;
  if (NET.role === 'client' && NET.hostMap) $('roomMap2').textContent = 'Map: ' + MAPS[NET.hostMap].name;
  $('roomMap').textContent = 'Map: ' + MAPS[pickedMap()].name;
  $('bRoomStart').disabled = NET.role !== 'host';
}
function hostStart() {
  if (NET.role !== 'host') return;
  NET.players = {};
  NET.lobby.forEach((l, i) => netTo(l.id, { t: 'start', idx: i + 1, map: pickedMap() }));
  startGame(0, pickedMap());
}
function showRoom(which) {
  screen('coop');
  $('coopPick').style.display = which ? 'none' : '';
  $('coopHost').style.display = which === 'host' ? '' : 'none';
  $('coopJoin').style.display = which === 'join' ? '' : 'none';
}

/* ---------- controller (Gamepad API) ---------- */
let padMX = 0, padMY = 0, padFiring = false, padPrev = [], padGp = null, padBlocked = false, navT = 0, padCount = 0, padNames = [], padLive = '';
function rumble(ms, strong, weak) {
  if (!SET.rumble || inputMode !== 'pad' || !padGp || !padGp.vibrationActuator) return;
  try { const p = padGp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); if (p && p.catch) p.catch(() => {}); } catch (_) {}
}
function getPads() {
  if (!navigator.getGamepads || padBlocked) return [];
  let list;
  try { list = navigator.getGamepads(); } catch (_) { padBlocked = true; return []; }
  return [...(list || [])].filter(g => g && g.connected);
}
/* Normalise any pad to the standard layout: 17 buttons (Xbox order) + 4 axes (LX, LY, RX, RY).
   Handhelds like the Legion Go can show up as several devices, or with a non-standard mapping
   (D-input), so every connected pad is read and merged. */
const XPAD = new Map(); // pad -> which trigger axes have shown their -1 resting value
function readPad(g) {
  const bv = i => { const b = g.buttons[i]; return b ? (typeof b === 'object' ? (b.pressed ? Math.max(b.value, 1) : b.value) : b) : 0; };
  const b = new Array(17).fill(0), a = [0, 0, 0, 0], A = g.axes || [];
  if (g.mapping === 'standard') {
    for (let i = 0; i < 17; i++) b[i] = bv(i);
    for (let i = 0; i < 4; i++) a[i] = A[i] || 0;
  } else {
    a[0] = A[0] || 0; a[1] = A[1] || 0;
    // xpad-style pads (the Legion Go on Linux/SteamOS, Firefox): 11 buttons, axes LX LY LT RX RY RT + D-pad.
    // Remember the layout once seen, so pressing a trigger can't flip the pad into the other layout mid-game.
    const key = g.index + '|' + g.id;
    if (!XPAD.has(key) && ((g.buttons.length === 11 && A.length === 8) || (A.length >= 6 && (A[2] || 0) < -0.5 && (A[5] || 0) < -0.5))) XPAD.set(key, {});
    const xp = XPAD.get(key);
    if (xp) {
      for (let i = 0; i < 6; i++) b[i] = bv(i);                // A B X Y LB RB
      b[8] = bv(6); b[9] = bv(7); b[16] = bv(8); b[10] = bv(9); b[11] = bv(10); // View, Menu, Home, L3, R3
      a[2] = A[3] || 0; a[3] = A[4] || 0;
      // triggers rest at -1, but some browsers report 0 until the trigger is first touched
      const trig = i => { const v = A[i] || 0; if (v < -0.5) xp[i] = true; return xp[i] ? Math.max(0, Math.min(1, (v + 1) / 2)) : Math.max(0, v); };
      b[6] = trig(2); b[7] = trig(5);
      if (A.length >= 8) { b[14] = A[6] < -0.5 ? 1 : 0; b[15] = A[6] > 0.5 ? 1 : 0; b[12] = A[7] < -0.5 ? 1 : 0; b[13] = A[7] > 0.5 ? 1 : 0; }
    } else {
      for (let i = 0; i < 12; i++) b[i] = bv(i);
      a[2] = A[2] || 0; a[3] = A[3] || 0;
      // Chrome on Windows puts a D-input hat (D-pad) on axis 9: -1 = up, clockwise in steps of 2/7, ~1.29 = centred
      const h = A[9];
      if (A.length > 9 && h >= -1.01 && h <= 1.01) {
        const d = Math.round((h + 1) * 3.5) % 8;
        b[12] = (d === 7 || d === 0 || d === 1) ? 1 : 0; b[15] = (d >= 1 && d <= 3) ? 1 : 0;
        b[13] = (d >= 3 && d <= 5) ? 1 : 0; b[14] = (d >= 5 && d <= 7) ? 1 : 0;
      }
    }
    // some D-input pads report Back/Start at 8/9 as standard; L3/R3 at 10/11
  }
  return { b, a };
}
function getPad() {
  const pads = getPads(); padCount = pads.length; padNames = pads.map(g => g.id + (g.mapping === 'standard' ? '' : ' (generic)'));
  if (!pads.length) return null;
  const out = { b: new Array(17).fill(0), a: [0, 0, 0, 0], gp: null };
  let bestT = -1;
  for (const g of pads) {
    const r = readPad(g);
    for (let i = 0; i < 17; i++) out.b[i] = Math.max(out.b[i], r.b[i]);
    for (let i = 0; i < 4; i++) if (Math.abs(r.a[i]) > Math.abs(out.a[i])) out.a[i] = r.a[i];
    if (g.vibrationActuator && (g.timestamp || 0) > bestT) { bestT = g.timestamp || 0; out.gp = g; }
  }
  return out;
}
function padNavTargets() {
  const root = editing ? null : [...document.querySelectorAll('.scr.on')].pop();
  if (!root) return [];
  return [...root.querySelectorAll('button:not([disabled]), input[type=range]')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; });
}
function padFocus(el) {
  for (const x of document.querySelectorAll('.pf')) x.classList.remove('pf');
  if (!el) return; el.classList.add('pf'); try { el.focus({ preventScroll: false }); } catch (_) {} el.scrollIntoView({ block: 'nearest' });
}
function padMove(dx, dy) {
  const els = padNavTargets(); if (!els.length) return;
  let cur = document.querySelector('.pf');
  if (!cur || !els.includes(cur)) { padFocus(els.includes($('bPlay')) && !$('bPlay').disabled ? $('bPlay') : els[0]); return; }
  if (cur.type === 'range' && dx) { const st = +cur.step || 0.05; cur.value = Math.min(+cur.max, Math.max(+cur.min, +cur.value + dx * st * 2)); cur.dispatchEvent(new Event('input', { bubbles: true })); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bs = 1e9;
  for (const el of els) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const px = (bx - ax) * dx + (by - ay) * dy; if (px <= 4) continue;
    const off = Math.abs(dx ? by - ay : bx - ax);
    const sc = px + off * 2.2; if (sc < bs) { bs = sc; best = el; }
  }
  if (best) padFocus(best);
}
function pollPad(dt) {
  const gp = getPad(); padGp = gp && gp.gp;
  if (!gp) { padMX = padMY = 0; padFiring = false; padAds = false; padLive = ''; return; }
  const B = i => gp.b[i] > 0.45;
  const P_ = i => B(i) && !padPrev[i];
  const dz = v => Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86;
  const ax = i => dz(gp.a[i] || 0);
  const NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right', 'Home'];
  padLive = gp.b.map((v, i) => v > 0.45 ? NAMES[i] : '').filter(Boolean).concat(Math.hypot(gp.a[0], gp.a[1]) > 0.5 ? ['L-stick'] : [], Math.hypot(gp.a[2], gp.a[3]) > 0.5 ? ['R-stick'] : []).join(' ');
  if (padLive) setInput('pad');
  if (state === 'play' && !editing) {
    padMX = ax(0); padMY = -ax(1);
    const rx = ax(2);
    turnIn += Math.sign(rx) * Math.pow(Math.abs(rx), 1.5) * 3.4 * SET.lookPad * dt;
    const ry = ax(3);
    pitchIn -= Math.sign(ry) * Math.pow(Math.abs(ry), 1.5) * 1.6 * SET.lookPad * dt;
    padFiring = B(7); padAds = B(6);
    if (P_(1) || P_(4)) slideReq = true;                 // B or LB: slide
    if (P_(5) || P_(11)) knifeReq = true;                // RB or R3: knife
    if (P_(2)) { if (nearestUse()) doUse(); else startReload(); } // X: use, else reload
    if (P_(3)) swapGun();                                // Y: swap
    if (P_(10)) { sprintLock = !sprintLock; }            // L3: sprint
    // LT (held): aim down sights, read in update()
    if (P_(9) || P_(8)) pause();                         // Menu / View: pause
  } else {
    padMX = padMY = 0; padFiring = false;
    let dx = (B(15) ? 1 : 0) - (B(14) ? 1 : 0), dy = (B(13) ? 1 : 0) - (B(12) ? 1 : 0);
    if (!dx && !dy) { const sx = gp.a[0] || 0, sy = gp.a[1] || 0; if (Math.abs(sx) > 0.6) dx = Math.sign(sx); else if (Math.abs(sy) > 0.6) dy = Math.sign(sy); }
    navT -= dt;
    if ((dx || dy) && navT <= 0) { padMove(dx, dy); navT = 0.2; } else if (!dx && !dy) navT = 0;
    if (P_(0)) { const f = document.querySelector('.pf'); if (f && f.type !== 'range') f.click(); else if (!f) padMove(0, 1); }
    if (P_(1)) {
      const back = [...document.querySelectorAll('.scr.on [data-back]')].pop();
      if (editing) $('edCancel').click(); else if (back) back.click(); else if (state === 'paused') resume(); else if ($('over').classList.contains('on')) $('bTitle').click();
    }
    if (P_(9)) { if (state === 'paused') resume(); else if ($('title').classList.contains('on') && !$('bPlay').disabled) $('bPlay').click(); else if ($('over').classList.contains('on')) $('bAgain').click(); }
  }
  padPrev = gp.b.map((_, i) => B(i));
}
function padStatusText() {
  if (!navigator.getGamepads) return 'This browser has no controller support. Try Chrome or Edge.';
  if (padBlocked) return 'Controllers are blocked here. Open the game from its website link.';
  if (!padCount) return 'No controller found yet. Press any button on it (browsers hide controllers until a button is pressed).';
  return 'Found: ' + padNames.join(' + ') + (padLive ? '  ·  Pressed: ' + padLive : '  ·  Press buttons to test');
}
setInterval(() => {
  for (const id of ['padStat', 'lobPad']) { const el = $(id); if (el && el.offsetParent !== null) el.textContent = (id === 'lobPad' ? '🎮 ' : '') + (id === 'lobPad' && padCount ? 'Controller ready' + (padLive ? ' · ' + padLive : '') : padStatusText()); }
  const lp = $('lobPad'); if (lp) lp.style.display = (inputMode === 'touch' && !padCount) ? 'none' : '';
}, 150);
addEventListener('gamepadconnected', () => { setInput('pad'); if (state !== 'play') showToast('Controller connected'); });
function showToast(t) {
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'chip'; document.body.appendChild(el); }
  el.textContent = t; el.style.opacity = 1; clearTimeout(el._t); el._t = setTimeout(() => el.style.opacity = 0, 2200);
}
/* ---------- boot ---------- */
if (inputMode === 'touch') document.body.classList.add('touch');
resize(); showBest(); applySet(); applyLayout(LAYOUT);
Promise.all([...IMG_NAMES.map(loadImg), ...SKIN_IMGS.map(loadImg), ...ZFRAMES.map(loadImg), ...MATE.map(loadImg), ...CHAR_IMGS.map(loadImg), ...SND_NAMES.map(loadSnd)]).then(() => {
  buildArt();
  $('loading').classList.add('done'); $('bPlay').disabled = false; cgLoaded();
  CG.ready.then(() => { if (CG.inviteCode && coopSupported()) { $('bPlay').click(); showRoom('join'); $('joinCode').value = CG.inviteCode; joinRoom(); } });
  renderMapPick(); refreshLobby();
  requestAnimationFrame(frame);
});

window.__ds = { get P() { return P; }, get zombies() { return zombies; }, get state() { return state; }, get round() { return round; }, props: () => props, get doors() { return DOORS; }, doUse, startGame, setFiring: v => firing = v, give: id => giveGun(id), slide: () => slideReq = true, knife: () => knifeReq = true, get power() { return power; }, setPower: () => { power = true; buildLight(); }, nextRound: () => { zombies = []; toSpawn = 0; round = 4; nextRound(); }, move: (x, y) => { moveX = x; moveY = y; }, hurtMe: n => hurt(n), get net() { return NET; }, msg: (m, from) => onMsg(m, from), snap: () => snapshot(), get map() { return CUR.id; }, get cg() { return CG; },
  t: { openDoor, pass, get menuOn() { return !!menuSrc; }, buildPropBlock, get pblock() { return pblock; }, crateRoll, stat, forgeMul, explode, activateTrap, shootSkull, spawnZombie, nextRound, fire, knife, setRound: n => { round = n; }, get storm() { return storm; }, get skullsShot() { return skullsShot; }, get toSpawn() { return toSpawn; }, get eggDone() { return eggDone; }, WEAP, setAds: v => { adsIn = v; } } };
})();
