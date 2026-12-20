/* Dead Shift — 3D lobby garage (three.js). Falls back to a flat backdrop if WebGL or three.js is missing. */
(() => {
'use strict';
const wrap = document.getElementById('lob3d');
let R;
try {
  if (!window.THREE) throw 0;
  R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
} catch (_) { document.body.classList.add('no3d'); return; }
R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
R.outputEncoding = THREE.sRGBEncoding;
wrap.appendChild(R.domElement);

const S = new THREE.Scene();
S.background = new THREE.Color(0x0b0c14);
S.fog = new THREE.FogExp2(0x0b0c14, 0.075);
const C = new THREE.PerspectiveCamera(48, 1, 0.1, 80);
const TL = new THREE.TextureLoader();
const aniso = R.capabilities.getMaxAnisotropy();
function tex(name, rx, ry) {
  const t = TL.load('assets/img/' + name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); t.anisotropy = aniso; t.encoding = THREE.sRGBEncoding;
  return t;
}
const std = (map, o) => new THREE.MeshStandardMaterial(Object.assign({ map, roughness: 0.92, metalness: 0.05 }, o || {}));

// room
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), std(tex('t_road.png', 12, 12)));
floor.rotation.x = -Math.PI / 2; S.add(floor);
const back = new THREE.Mesh(new THREE.PlaneGeometry(30, 9), std(tex('w_brick.png', 9, 2.7)));
back.position.set(0, 4.5, -6.5); S.add(back);
const left = new THREE.Mesh(new THREE.PlaneGeometry(20, 9), std(tex('w_fence.png', 6, 2.7)));
left.position.set(-9, 4.5, 2); left.rotation.y = Math.PI / 2; S.add(left);
const right = new THREE.Mesh(new THREE.PlaneGeometry(20, 9), std(tex('w_shack.png', 6, 2.7)));
right.position.set(10, 4.5, 2); right.rotation.y = -Math.PI / 2; S.add(right);
const door = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), std(tex('w_door.png')));
door.position.set(1.4, 2.1, -6.45); S.add(door);

// turntable
const TX = 1.3;
const table = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.28, 64), new THREE.MeshStandardMaterial({ color: 0x1d1d25, metalness: 0.7, roughness: 0.35 }));
table.position.set(TX, 0.14, 0); S.add(table);
const ring = new THREE.Mesh(new THREE.TorusGeometry(1.37, 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffc629 }));
ring.rotation.x = Math.PI / 2; ring.position.set(TX, 0.29, 0); S.add(ring);
const glowC = document.createElement('canvas'); glowC.width = glowC.height = 128;
{ const g = glowC.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,198,41,.55)'); gr.addColorStop(1, 'rgba(255,198,41,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
const glow = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowC), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
glow.rotation.x = -Math.PI / 2; glow.position.set(TX, 0.01, 0); S.add(glow);

// the equipped gun, drawn by the game onto #stageGun
const gunCanvas = document.getElementById('stageGun');
const gunTex = new THREE.CanvasTexture(gunCanvas); gunTex.encoding = THREE.sRGBEncoding; gunTex.anisotropy = aniso;
const gun = new THREE.Mesh(new THREE.PlaneGeometry(1.9 * gunCanvas.width / gunCanvas.height, 1.9), new THREE.MeshBasicMaterial({ map: gunTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide }));
gun.position.set(TX, 1.35, 0); S.add(gun);

// sprites
function sprite(name, h, x, z, tint) {
  const m = new THREE.SpriteMaterial({ map: tex(name), color: tint || 0xaaaabb, fog: true, transparent: true, alphaTest: 0.3 });
  const s = new THREE.Sprite(m); s.position.set(x, h / 2, z); s.scale.set(h, h, 1);
  const img = new Image(); img.onload = () => { s.scale.set(h * img.width / img.height, h, 1); }; img.src = 'assets/img/' + name;
  S.add(s); return s;
}
sprite('p_car.png', 1.8, -4.6, -4.2);
sprite('p_lamp.png', 4.2, -2.6, -5.2);
sprite('p_barrel.png', 1.0, 4.1, -2.4, 0xc8c8d0);
sprite('p_barrel.png', 1.0, 4.9, -3.3, 0xc8c8d0);
sprite('p_forge.png', 2.1, 6.2, -1.6, 0xd0c8e0);
sprite('p_vending.png', 2.2, 7.4, -4.4, 0xd0c0c0);
sprite('p_generator.png', 1.1, -3.2, -1.8);
sprite('p_tree.png', 5.5, -7.4, -5.8, 0x8a8a9a);

// background zombies that shamble around
const zTypes = ['z_walker', 'z_runner', 'z_brute'];
const zombies = zTypes.map((t, i) => {
  const frames = [0, 1].map(f => tex(t + '_' + f + '.png'));
  const m = new THREE.SpriteMaterial({ map: frames[0], color: 0x8f8fa0, fog: true, transparent: true, alphaTest: 0.3 });
  const s = new THREE.Sprite(m); const h = t === 'z_brute' ? 2.5 : 2.0;
  s.scale.set(h * 0.62, h, 1);
  const img = new Image(); img.onload = () => s.scale.set(h * img.width / img.height, h, 1); img.src = 'assets/img/' + t + '_0.png';
  S.add(s);
  return { s, frames, h, x: -7 + i * 6, z: -4.3 - (i % 2) * 0.8, v: (i % 2 ? -1 : 1) * (0.35 + i * 0.08), t: Math.random() * 2 };
});

// lights
S.add(new THREE.HemisphereLight(0x3a4170, 0x16120e, 0.65));
const spot = new THREE.SpotLight(0xffdcae, 3.2, 22, 0.42, 0.55, 1.2);
spot.position.set(TX, 7.5, 3); spot.target = table; S.add(spot);
const red = new THREE.PointLight(0xff3b2f, 2.4, 9, 1.6); red.position.set(-2.8, 3.4, -5.6); S.add(red);
const purple = new THREE.PointLight(0xb14bff, 2.2, 7, 1.6); purple.position.set(6.2, 1.9, -0.8); S.add(purple);
const warm = new THREE.PointLight(0xffc070, 1.6, 8, 1.6); warm.position.set(-2.6, 4, -4.6); S.add(warm);

// dust
const N = 420, pos = new Float32Array(N * 3);
for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.3) * 14; pos[i * 3 + 1] = Math.random() * 6; pos[i * 3 + 2] = (Math.random() - 0.5) * 10; }
const dustG = new THREE.BufferGeometry(); dustG.setAttribute('position', new THREE.BufferAttribute(pos, 3));
const dust = new THREE.Points(dustG, new THREE.PointsMaterial({ color: 0xffe9c0, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false }));
S.add(dust);

// camera and pointer parallax
const look = new THREE.Vector3(TX - 0.6, 1.15, 0);
let px = 0, py = 0;
addEventListener('pointermove', e => { px = e.clientX / innerWidth - 0.5; py = e.clientY / innerHeight - 0.5; });

let w0 = 0, h0 = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const title = document.getElementById('title');
  const loading = !document.getElementById('loading').classList.contains('done');
  if (document.hidden || !(title.classList.contains('on') || loading)) { last = now; return; }
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  const w = wrap.clientWidth || innerWidth, h = wrap.clientHeight || innerHeight;
  if (w !== w0 || h !== h0) { w0 = w; h0 = h; R.setSize(w, h, false); C.aspect = w / h; C.fov = w / h < 1.4 ? 58 : 48; C.updateProjectionMatrix(); }
  C.position.set(0.4 + Math.sin(t * 0.18) * 0.35 + px * 0.5, 1.75 + py * 0.25, 5.8 + Math.cos(t * 0.15) * 0.25);
  C.lookAt(look);
  gun.rotation.y = Math.sin(t * 0.7) * 0.55;
  gun.position.y = 1.35 + Math.sin(t * 1.4) * 0.05;
  table.rotation.y += dt * 0.3;
  red.intensity = 2.4 * (Math.random() < 0.03 ? 0.2 : 1);
  for (const z of zombies) {
    z.x += z.v * dt; z.t += dt;
    if (z.x > 8) z.v = -Math.abs(z.v); if (z.x < -8) z.v = Math.abs(z.v);
    z.s.position.set(z.x, z.h / 2 + Math.abs(Math.sin(z.t * 3)) * 0.04, z.z);
    z.s.material.map = z.frames[Math.floor(z.t / 0.42) & 1];
  }
  const p = dustG.attributes.position.array;
  for (let i = 0; i < N; i++) { p[i * 3 + 1] -= dt * 0.08; p[i * 3] += Math.sin(t + i) * dt * 0.03; if (p[i * 3 + 1] < 0) p[i * 3 + 1] = 6; }
  dustG.attributes.position.needsUpdate = true;
  R.render(S, C);
}
requestAnimationFrame(frame);
window.__lobby3d = { refreshGun() { gunTex.needsUpdate = true; } };
})();
