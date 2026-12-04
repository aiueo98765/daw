// グランド：ガラスのグランドピアノ（Three.js）。鳴った音で弦と鍵盤が光り、光の柱が立つ。鍵盤はクリックでも弾ける
import { h, bus, settings, clamp, toast, reducedMotion, midiName } from '../util.js';
import { icon } from '../ui/icons.js';
import { menu } from '../ui/overlay.js';
import { engine } from '../audio/engine.js';
import { detectChord } from '../theory.js';
import { state } from '../project.js';

const THEMES = {
  aqua: { name: 'アクア', a: 0x5fe3ff, b: 0x9b7bff, beam: 0x63d6ff, edge: 0x86ecff, glass: 0xc4ecff, floor: 0x3fb9ff, red: 0xff3248 },
  aurora: { name: 'オーロラ', a: 0x5dffb0, b: 0xff6ad5, beam: 0x7dffd0, edge: 0xa5ffe0, glass: 0xd6fff0, floor: 0x36e6a0, red: 0xff4fa0 },
  gold: { name: 'ゴールド', a: 0xffc46b, b: 0xff6a3d, beam: 0xffcf85, edge: 0xffdcaa, glass: 0xfff1da, floor: 0xffa53a, red: 0xff3b2f },
};
const LO = 21, HI = 108, N = 88;
const isBlack = (m) => [1, 3, 6, 8, 10].includes(m % 12);

let root, els = {}, ready = false, loading = null;
let THREE, Orbit, Composer, RenderPassC, BloomPass, OutPass;
let renderer, scene, camera, controls, composer, bloom, useBloom = true;
let G = {}; // シーンの部品
const S = { count: new Int16Array(128), press: new Float32Array(128), energy: new Float32Array(128), hit: new Float32Array(128), chordDirty: true };
let cinema = false, lidOn = true, lidA = 0.42, intro = 0, last = 0, ptrNotes = new Map();

export function mountGrand(el) {
  root = el;
  el.append(
    els.stage = h('div', { class: 'grand-stage' }),
    h('div', { class: 'grand-hud', 'aria-live': 'polite' },
      h('p', { class: 'eyebrow' }, 'GRAND'),
      els.chord = h('b', { class: 'grand-chord' }, '—'),
      els.notes = h('p', { class: 'grand-notes' }, 'クリック・タップ、パソコンのキーボード（A〜; ・Z/X でオクターブ）、MIDI 鍵盤で弾けます')),
    els.tools = h('div', { class: 'grand-tools', role: 'toolbar', 'aria-label': '表示の設定' }),
    els.load = h('div', { class: 'grand-load' }, h('i', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, 'ガラスを磨いています…')));
  bus.on('vis', onVis);
  bus.on('vis-reset', () => { S.count.fill(0); S.chordDirty = true; });
  return { show, hide, frame };
}

async function show() {
  if (ready) { resize(); return; }
  if (!loading) loading = init().catch((e) => {
    console.error(e);
    els.load.replaceChildren(h('span', {}, '3D を表示できませんでした（WebGL が使えないか、読み込みに失敗しました）。'), h('small', {}, String(e.message || e)));
  });
  await loading;
}
function hide() {
  for (const m of ptrNotes.values()) engine.noteOff('piano', m);
  ptrNotes.clear();
  if (controls) controls.enabled = true;
}

async function init() {
  const mods = await Promise.all([
    import('three'),
    import('three/addons/controls/OrbitControls.js'),
    import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
  ]);
  [THREE, { OrbitControls: Orbit }, { EffectComposer: Composer }, { RenderPass: RenderPassC }, { UnrealBloomPass: BloomPass }, { OutputPass: OutPass }] = mods;

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  els.stage.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', 'ガラスのグランドピアノ（ドラッグで回転・ホイールで拡大）');
  renderer.domElement.setAttribute('role', 'img');

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03050a);
  scene.fog = new THREE.Fog(0x03050a, 7, 15);
  G.pm = new THREE.PMREMGenerator(renderer);

  camera = new THREE.PerspectiveCamera(36, 1, 0.05, 60);
  controls = new Orbit(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 1.1;
  controls.maxDistance = 7;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotateSpeed = 0.55;
  controls.target.set(-0.05, 0.74, -0.78);
  camera.position.set(1.62, 1.78, 1.78);

  composer = new Composer(renderer);
  composer.addPass(new RenderPassC(scene, camera));
  bloom = new BloomPass(new THREE.Vector2(256, 256), 0.62, 0.45, 0.86);
  composer.addPass(bloom);
  composer.addPass(new OutPass());

  build();
  applyTheme(settings.get('grandTheme'));
  setQuality(settings.get('grandQuality'));
  tools();
  bindPointer();
  new ResizeObserver(resize).observe(els.stage);
  resize();
  intro = reducedMotion() ? 1 : 0;
  els.load.hidden = true;
  ready = true;
  if (location.search.includes('debug')) window.__grand = { G, scene, camera, renderer };
}

// ── 形 ──
function outlinePts() {
  const s = new THREE.Shape();
  s.moveTo(-0.78, 0);
  s.lineTo(-0.78, 1.82);
  s.bezierCurveTo(-0.78, 2.13, -0.55, 2.22, -0.3, 2.12);
  s.bezierCurveTo(0.02, 2.0, 0.22, 1.3, 0.5, 0.92);
  s.bezierCurveTo(0.66, 0.7, 0.78, 0.66, 0.78, 0.5);
  s.lineTo(0.78, 0);
  return dedupe(s.getPoints(40));
}
function dedupe(pts) {
  const out = [];
  for (const p of pts) if (!out.length || out[out.length - 1].distanceTo(p) > 1e-4) out.push(p);
  if (out.length > 2 && out[0].distanceTo(out[out.length - 1]) < 1e-4) out.pop();
  return out;
}
function inset(pts, d) {
  const n = pts.length;
  const sgn = THREE.ShapeUtils.area(pts) > 0 ? 1 : -1;
  return pts.map((b, i) => {
    const a = pts[(i - 1 + n) % n], c = pts[(i + 1) % n];
    const d1 = new THREE.Vector2(b.x - a.x, b.y - a.y).normalize(), d2 = new THREE.Vector2(c.x - b.x, c.y - b.y).normalize();
    const n1 = new THREE.Vector2(-d1.y, d1.x), n2 = new THREE.Vector2(-d2.y, d2.x);
    const nm = n1.clone().add(n2).normalize();
    const k = d * sgn / Math.max(0.4, nm.dot(n1));
    return new THREE.Vector2(b.x + nm.x * k, b.y + nm.y * k);
  });
}
function depthAt(pts, x) {
  let best = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) best = Math.max(best, a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y));
  }
  return best;
}
const flat = (geo, y) => { geo.rotateX(-Math.PI / 2); geo.translate(0, y, 0); return geo; };
const v3 = (x, y, d) => new THREE.Vector3(x, y, -d); // 形の座標（奥行き d）→ 3D

function build() {
  const T = THREE;
  const outer = outlinePts();
  const inner = inset(outer, 0.034);
  G.edgeMat = new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false });
  G.glassHi = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transmission: 1, thickness: 0.05, ior: 1.45, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.55, side: T.DoubleSide, transparent: true });
  G.glassLo = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.14, clearcoat: 1, envMapIntensity: 0.7, side: T.DoubleSide, depthWrite: false });
  G.glassMeshes = [];
  const glass = (geo, edges = true) => {
    const m = new T.Mesh(geo, G.glassHi);
    G.glassMeshes.push(m);
    if (edges) m.add(new T.LineSegments(new T.EdgesGeometry(geo, 28), G.edgeMat));
    return m;
  };
  G.silver = new T.MeshStandardMaterial({ color: 0xdfe4ec, metalness: 1, roughness: 0.2, envMapIntensity: 1.3 });
  G.redMat = new T.MeshStandardMaterial({ color: 0xff2a3a, emissive: 0xff1428, emissiveIntensity: 0.9, metalness: 0.6, roughness: 0.3 });
  const piano = new T.Group();
  scene.add(piano);
  G.piano = piano;

  // 側板（リム）
  const rimShape = new T.Shape(outer);
  rimShape.holes.push(new T.Path(inner.slice().reverse()));
  const rimGeo = new T.ExtrudeGeometry(rimShape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 40 });
  piano.add(glass(flat(rimGeo, 0.56)));

  // 響板
  const sb = new T.Mesh(flat(new T.ShapeGeometry(new T.Shape(inner)), 0.62),
    new T.MeshPhysicalMaterial({ color: 0x0a1426, roughness: 0.25, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9, transparent: true, opacity: 0.82 }));
  piano.add(sb);

  // フレーム（銀）と赤い縁の丸穴
  const platePts = dedupe(inset(inner, 0.02).map((p) => new T.Vector2(p.x, Math.max(p.y, 0.2))));
  const plateShape = new T.Shape(platePts);
  const holes = [[-0.46, 1.5, 0.12], [-0.14, 1.12, 0.11], [0.2, 0.78, 0.09], [-0.5, 0.86, 0.1], [-0.27, 1.78, 0.075], [0.47, 0.45, 0.07], [-0.15, 0.5, 0.075]];
  for (const [x, y, r] of holes) { const p = new T.Path(); p.absarc(x, y, r, 0, Math.PI * 2, true); plateShape.holes.push(p); }
  const plateGeo = new T.ExtrudeGeometry(plateShape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 32 });
  piano.add(new T.Mesh(flat(plateGeo, 0.7), G.silver));
  G.rings = [];
  for (const [x, y, r] of holes) {
    const ring = new T.Mesh(new T.TorusGeometry(r, 0.007, 10, 56), G.redMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(v3(x, 0.719, y));
    piano.add(ring);
    G.rings.push(ring);
  }
  // 曲線の支柱
  const struts = [
    [[-0.7, 0.24], [-0.63, 1.0], [-0.56, 1.92]],
    [[-0.36, 0.24], [-0.31, 0.9], [-0.37, 1.65], [-0.46, 2.02]],
    [[0.0, 0.24], [-0.02, 0.78], [-0.14, 1.45], [-0.3, 1.98]],
    [[0.34, 0.24], [0.3, 0.6], [0.12, 1.12], [0.02, 1.42]],
    [[0.64, 0.24], [0.6, 0.48], [0.46, 0.84]],
  ];
  for (const s of struts) {
    const curve = new T.CatmullRomCurve3(s.map(([x, d]) => v3(x, 0.728, d)));
    piano.add(new T.Mesh(new T.TubeGeometry(curve, 64, 0.011, 10), G.silver));
  }
  const capo = new T.CatmullRomCurve3([v3(-0.73, 0.728, 0.2), v3(0, 0.728, 0.21), v3(0.73, 0.728, 0.2)]);
  piano.add(new T.Mesh(new T.TubeGeometry(capo, 32, 0.014, 10), G.silver));

  // 弦（本体＋光）
  const sGeo = new T.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2);
  G.strings = new T.InstancedMesh(sGeo, new T.MeshStandardMaterial({ color: 0xcfd6e0, metalness: 1, roughness: 0.3 }), N);
  G.glow = new T.InstancedMesh(sGeo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }), N);
  G.sx = new Float32Array(N); G.sLen = new Float32Array(N); G.sZ = new Float32Array(N); G.sR = new Float32Array(N);
  const bridge = [];
  const mtx = new T.Matrix4();
  for (let k = 0; k < N; k++) {
    const x = -0.7 + (k / (N - 1)) * 1.4;
    const end = Math.max(0.32, depthAt(inner, x) - 0.08);
    const len = end - 0.17;
    G.sx[k] = x; G.sLen[k] = len; G.sZ[k] = -(0.17 + len / 2); G.sR[k] = 0.0021 - (k / N) * 0.0013;
    mtx.compose(new T.Vector3(x, 0.765, G.sZ[k]), new T.Quaternion(), new T.Vector3(G.sR[k], G.sR[k], len));
    G.strings.setMatrixAt(k, mtx);
    G.glow.setMatrixAt(k, mtx);
    G.glow.setColorAt(k, new T.Color(0, 0, 0));
    if (k % 3 === 0 || k === N - 1) bridge.push(v3(x, 0.755, end - 0.025));
  }
  piano.add(G.strings, G.glow);
  G.bridgeMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, toneMapped: false });
  piano.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(bridge), 120, 0.006, 8), G.bridgeMat));

  // ハンマー
  G.hammers = new T.InstancedMesh(new T.BoxGeometry(0.011, 0.026, 0.022), new T.MeshStandardMaterial({ color: 0xeceff4, metalness: 0.2, roughness: 0.5, emissive: 0x000000 }), N);
  piano.add(G.hammers);

  // 鍵盤
  const W = 0.0232, X0 = -(52 * W) / 2 + W / 2;
  G.keyX = new Float32Array(128);
  let wi = 0;
  for (let m = LO; m <= HI; m++) if (!isBlack(m)) G.keyX[m] = X0 + W * wi++;
  for (let m = LO; m <= HI; m++) if (isBlack(m)) G.keyX[m] = G.keyX[m - 1] + W / 2 + ({ 1: -0.12, 3: 0.12, 6: -0.16, 8: 0, 10: 0.16 }[m % 12]) * W;
  const wGeo = new T.BoxGeometry(W - 0.0016, 0.022, 0.15).translate(0, -0.011, 0.075);
  const bGeo = new T.BoxGeometry(0.0128, 0.014, 0.094).translate(0, 0.007, 0.047);
  G.keys = []; G.keyMeshes = [];
  for (let m = LO; m <= HI; m++) {
    const black = isBlack(m);
    const mat = black
      ? new T.MeshPhysicalMaterial({ color: 0x07080c, roughness: 0.18, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0x000000 })
      : new T.MeshPhysicalMaterial({ color: 0xf4f6fa, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, emissive: 0x000000 });
    const pivot = new T.Group();
    pivot.position.set(G.keyX[m], black ? 0.72 : 0.72, -0.02);
    const mesh = new T.Mesh(black ? bGeo : wGeo, mat);
    mesh.userData.m = m;
    pivot.add(mesh);
    piano.add(pivot);
    G.keys[m] = { pivot, mesh, mat, black };
    G.keyMeshes.push(mesh);
  }
  // 鍵盤まわり（拍子木・口棒・譜面台）
  const kb = new T.Group();
  piano.add(kb);
  const keyslip = new T.BoxGeometry(1.25, 0.04, 0.012).translate(0, 0.69, 0.136);
  kb.add(glass(keyslip));
  for (const sx of [-1, 1]) {
    const cheek = new T.BoxGeometry(0.13, 0.11, 0.17).translate(sx * 0.705, 0.7, 0.06);
    kb.add(glass(cheek));
  }
  const keybed = new T.BoxGeometry(1.42, 0.03, 0.2).translate(0, 0.655, 0.05);
  kb.add(glass(keybed, false));
  const fall = new T.BoxGeometry(1.28, 0.07, 0.01);
  const fallM = glass(fall);
  fallM.position.set(0, 0.765, -0.045); fallM.rotation.x = -0.35;
  kb.add(fallM);
  const desk = glass(new T.BoxGeometry(0.72, 0.26, 0.01));
  desk.position.set(0, 0.99, -0.27); desk.rotation.x = -0.28;
  kb.add(desk);

  // 脚・ペダル
  for (const [x, d] of [[-0.66, 0.12], [0.66, 0.12], [-0.42, 1.92]]) {
    const leg = glass(new T.CylinderGeometry(0.036, 0.052, 0.56, 28));
    leg.position.copy(v3(x, 0.28, d));
    piano.add(leg);
    const ring = new T.Mesh(new T.TorusGeometry(0.05, 0.008, 10, 32), G.silver);
    ring.rotation.x = Math.PI / 2; ring.position.copy(v3(x, 0.02, d));
    piano.add(ring);
  }
  const lyre = glass(new T.BoxGeometry(0.2, 0.5, 0.03));
  lyre.position.set(0, 0.31, -0.05);
  piano.add(lyre);
  for (const px of [-0.05, 0, 0.05]) {
    const pd = new T.Mesh(new T.BoxGeometry(0.03, 0.012, 0.11), G.silver);
    pd.position.set(px, 0.06, 0.03);
    piano.add(pd);
  }

  // 屋根（ガラス）。蝶番は低音側の直線
  const lidShape = new T.Shape(outer.map((p) => new T.Vector2(p.x + 0.78, p.y)));
  const lidGeo = flat(new T.ExtrudeGeometry(lidShape, { depth: 0.012, bevelEnabled: false, curveSegments: 40 }), 0);
  G.lid = new T.Group();
  G.lid.position.set(-0.78, 0.905, 0);
  G.lid.add(glass(lidGeo));
  piano.add(G.lid);
  G.stick = glass(new T.CylinderGeometry(0.008, 0.008, 1, 10), false);
  piano.add(G.stick);

  // 床と光だまり
  const floor = new T.Mesh(new T.CircleGeometry(7, 72), new T.MeshStandardMaterial({ color: 0x060910, roughness: 0.32, metalness: 0.65, envMapIntensity: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const gc = document.createElement('canvas');
  gc.width = gc.height = 256;
  const g = gc.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(255,255,255,.5)'); grd.addColorStop(0.4, 'rgba(255,255,255,.16)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  G.pool = new T.Mesh(new T.PlaneGeometry(4.4, 4.4), new T.MeshBasicMaterial({ map: new T.CanvasTexture(gc), transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.32 }));
  G.pool.rotation.x = -Math.PI / 2; G.pool.position.set(0, 0.002, -0.9);
  scene.add(G.pool);

  // 灯り
  scene.add(new T.HemisphereLight(0x8fa8ff, 0x05060a, 0.35));
  const key = new T.DirectionalLight(0xffffff, 1.4);
  key.position.set(2, 4, 3);
  scene.add(key);
  // 色の付いた灯りは背面から弱く（正面に置くとガラスに白い映り込みが出る）
  G.lightA = new T.PointLight(0xffffff, 1.6, 6, 2); G.lightA.position.set(-1.6, 0.4, -2.8);
  G.lightB = new T.PointLight(0xffffff, 1.2, 6, 2); G.lightB.position.set(1.6, 0.3, -2.2);
  scene.add(G.lightA, G.lightB);

  // 光の柱
  const beamGeo = new T.CylinderGeometry(0.0075, 0.012, 1, 14, 1, true).translate(0, 0.5, 0);
  G.beamUni = { uColor: { value: new T.Color(0xffffff) } };
  G.beams = [];
  for (let i = 0; i < 40; i++) {
    const mat = new T.ShaderMaterial({
      uniforms: { uColor: G.beamUni.uColor, uI: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uI; varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 1.7) * uI; gl_FragColor = vec4(uColor * a * 0.85, a); }',
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.FrontSide, toneMapped: false,
    });
    const mesh = new T.Mesh(beamGeo, mat);
    mesh.visible = false;
    piano.add(mesh);
    G.beams.push({ mesh, mat, m: -1, i: 0, hgt: 0, held: false, age: 0 });
  }

  // 粒子
  const PN = 700;
  const pg = new T.BufferGeometry();
  G.pPos = new Float32Array(PN * 3); G.pVel = new Float32Array(PN * 3); G.pA = new Float32Array(PN); G.pS = new Float32Array(PN); G.pLife = new Float32Array(PN); G.pAge = new Float32Array(PN);
  pg.setAttribute('position', new T.BufferAttribute(G.pPos, 3));
  pg.setAttribute('aA', new T.BufferAttribute(G.pA, 1));
  pg.setAttribute('aS', new T.BufferAttribute(G.pS, 1));
  G.pUni = { uColor: { value: new T.Color(0xffffff) }, uScale: { value: 500 } };
  G.points = new T.Points(pg, new T.ShaderMaterial({
    uniforms: G.pUni,
    vertexShader: 'attribute float aA; attribute float aS; uniform float uScale; varying float vA; void main(){ vA = aA; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aS * uScale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA; gl_FragColor = vec4(uColor * a * 1.5, a); }',
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  G.points.frustumCulled = false;
  G.pNext = 0; G.PN = PN;
  piano.add(G.points);
}

// 映り込み用の暗いスタジオ（上にソフトボックス、左右にテーマ色の光）
function makeEnv(th) {
  const T = THREE;
  const env = new T.Scene();
  env.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.MeshBasicMaterial({ color: 0x070b14, side: T.BackSide })));
  const panel = (w, hh, color, k, pos) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, hh), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), side: T.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(7, 1.4, 0xffffff, 1.6, [0, 7, 0]);
  panel(3, 5, th.a, 1.3, [-7, 2, -2]);
  panel(3, 5, th.b, 1.1, [7, 2, 2]);
  panel(5, 0.8, 0xffe7c4, 0.8, [0, 1.2, 8]);
  const tex = G.pm.fromScene(env, 0.035).texture;
  env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return tex;
}

function applyTheme(id) {
  const th = THEMES[id] || THEMES.aqua;
  settings.set('grandTheme', THEMES[id] ? id : 'aqua');
  G.th = th;
  const T = THREE;
  if (scene.environment) scene.environment.dispose();
  scene.environment = makeEnv(th);
  G.ca = new T.Color(th.a); G.cb = new T.Color(th.b);
  G.edgeMat.color.set(th.edge);
  G.glassHi.color.set(th.glass);
  G.glassHi.attenuationColor = new T.Color(th.glass);
  G.glassHi.attenuationDistance = 2.2;
  G.glassLo.color.set(th.glass);
  G.beamUni.uColor.value.set(th.beam);
  G.pUni.uColor.value.set(th.beam);
  G.bridgeMat.color.set(th.a).multiplyScalar(1.4);
  G.pool.material.color.set(th.floor);
  G.lightA.color.set(th.a); G.lightB.color.set(th.b);
  G.redMat.color.set(th.red); G.redMat.emissive.set(th.red);
  G.baseCols = [];
  for (let k = 0; k < N; k++) G.baseCols.push(G.ca.clone().lerp(G.cb, k / (N - 1)));
  root.style.setProperty('--grand-a', '#' + new T.Color(th.a).getHexString());
  root.style.setProperty('--grand-b', '#' + new T.Color(th.b).getHexString());
}

function setQuality(q) {
  settings.set('grandQuality', q);
  const hi = q === 'high';
  useBloom = hi;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, hi ? 2 : 1));
  for (const m of G.glassMeshes) m.material = hi ? G.glassHi : G.glassLo;
  resize();
}

function tools() {
  const tb = (ic, label, fn, pressed) => {
    const b = h('button', { class: 'gbtn', type: 'button', title: label, 'aria-label': label, html: icon(ic) });
    if (pressed != null) b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', () => fn(b));
    return b;
  };
  const theme = tb('palette', '色', (b) => menu(b, Object.entries(THEMES).map(([k, t]) => ({ label: t.name, active: settings.get('grandTheme') === k, onClick: () => applyTheme(k) }))));
  const cine = tb('cinema', 'ゆっくり回る', (b) => { cinema = !cinema; controls.autoRotate = cinema; b.setAttribute('aria-pressed', String(cinema)); b.classList.toggle('is-on', cinema); }, false);
  const lid = tb('cube', '屋根', (b) => { lidOn = !lidOn; b.setAttribute('aria-pressed', String(lidOn)); b.classList.toggle('is-on', lidOn); }, true);
  lid.classList.add('is-on');
  const qual = h('button', { class: 'gbtn gbtn--txt', type: 'button', title: '画質（重いときは LITE に）' }, settings.get('grandQuality') === 'high' ? 'HQ' : 'LITE');
  qual.addEventListener('click', () => { const q = settings.get('grandQuality') === 'high' ? 'low' : 'high'; setQuality(q); qual.textContent = q === 'high' ? 'HQ' : 'LITE'; });
  const reset = tb('follow', '視点を戻す', () => { intro = reducedMotion() ? 1 : 0.35; G.introFrom = camera.position.clone(); });
  const sus = h('button', { class: 'gbtn gbtn--txt', type: 'button', 'aria-pressed': 'false', title: 'サステイン（押している間ペダルを踏む。Shift でも）' }, 'PED');
  const pedal = (on) => { engine.sustain('piano', on); sus.classList.toggle('is-on', on); sus.setAttribute('aria-pressed', String(on)); };
  sus.addEventListener('pointerdown', (e) => { e.preventDefault(); pedal(true); });
  sus.addEventListener('pointerup', () => pedal(false));
  sus.addEventListener('pointerleave', () => sus.classList.contains('is-on') && pedal(false));
  G.pedal = pedal;
  els.tools.replaceChildren(sus, theme, cine, lid, qual, reset);
}

// ── 鍵盤をクリックで弾く（ドラッグでグリッサンド） ──
function bindPointer() {
  const ray = new THREE.Raycaster();
  const v = new THREE.Vector2();
  const hit = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(v, camera);
    const res = ray.intersectObjects(G.keyMeshes, false);
    if (!res.length) return null;
    // 黒鍵を優先
    const b = res.find((x) => isBlack(x.object.userData.m));
    const o = b || res[0];
    const local = o.object.worldToLocal(o.point.clone());
    return { m: o.object.userData.m, vel: clamp(0.45 + local.z * 3.4, 0.35, 1) };
  };
  els.stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const k = hit(e);
    if (!k) return;
    e.stopPropagation();
    e.preventDefault();
    controls.enabled = false;
    els.stage.setPointerCapture(e.pointerId);
    ptrNotes.set(e.pointerId, k.m);
    engine.noteOn('piano', k.m, k.vel);
  }, true);
  els.stage.addEventListener('pointermove', (e) => {
    if (!ptrNotes.has(e.pointerId)) return;
    const k = hit(e);
    const cur = ptrNotes.get(e.pointerId);
    if (k && k.m !== cur) {
      engine.noteOff('piano', cur);
      engine.noteOn('piano', k.m, k.vel * 0.9);
      ptrNotes.set(e.pointerId, k.m);
    }
  });
  const up = (e) => {
    if (!ptrNotes.has(e.pointerId)) return;
    engine.noteOff('piano', ptrNotes.get(e.pointerId));
    ptrNotes.delete(e.pointerId);
    if (!ptrNotes.size) controls.enabled = true;
  };
  els.stage.addEventListener('pointerup', up);
  els.stage.addEventListener('pointercancel', up);
}

function resize() {
  if (!renderer) return;
  const w = els.stage.clientWidth, hgt = els.stage.clientHeight;
  if (!w || !hgt) return;
  renderer.setSize(w, hgt, false);
  composer.setSize(w, hgt);
  composer.setPixelRatio(renderer.getPixelRatio());
  camera.aspect = w / hgt;
  camera.fov = w < 640 ? 48 : 36;
  camera.updateProjectionMatrix();
  G.pUni.uScale.value = (hgt * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
}

// ── 音を受け取る ──
function onVis(e) {
  if (e.m < LO || e.m > HI) return;
  if (e.on) {
    S.count[e.m]++;
    S.energy[e.m] = Math.max(S.energy[e.m], 0.55 + (e.v ?? 0.8) * 0.9);
    S.hit[e.m] = 1;
    if (ready) { beamOn(e.m, e.v ?? 0.8); emit(e.m, 6 + Math.round((e.v ?? 0.8) * 10)); }
  } else {
    S.count[e.m] = Math.max(0, S.count[e.m] - 1);
    if (!S.count[e.m] && ready) for (const b of G.beams) if (b.m === e.m) b.held = false;
  }
  S.chordDirty = true;
}

function beamOn(m, v) {
  let b = G.beams.find((x) => x.m === m) || G.beams.find((x) => x.i <= 0.01);
  if (!b) b = G.beams.reduce((a, x) => (x.age > a.age ? x : a));
  b.m = m; b.i = 0.55 + v * 0.65; b.hgt = 0.05; b.held = true; b.age = 0; b.v = v;
  b.mesh.position.set(G.keyX[m], 0.735, isBlack(m) ? 0.04 : 0.09);
  b.mesh.visible = true;
}

function emit(m, n) {
  const x = G.keyX[m], z = isBlack(m) ? 0.04 : 0.09;
  for (let j = 0; j < n; j++) {
    const i = G.pNext; G.pNext = (G.pNext + 1) % G.PN;
    G.pPos[i * 3] = x + (Math.random() - 0.5) * 0.02;
    G.pPos[i * 3 + 1] = 0.74 + Math.random() * 0.05;
    G.pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.04;
    G.pVel[i * 3] = (Math.random() - 0.5) * 0.06;
    G.pVel[i * 3 + 1] = 0.18 + Math.random() * 0.4;
    G.pVel[i * 3 + 2] = (Math.random() - 0.5) * 0.06 - 0.03;
    G.pLife[i] = 1 + Math.random() * 1.6;
    G.pAge[i] = 0;
    G.pS[i] = 0.006 + Math.random() * 0.012;
  }
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const mtx = () => G._m || (G._m = new THREE.Matrix4());

function frame(now) {
  if (!ready || root.hidden) return;
  const T = THREE;
  const t = (now || performance.now()) / 1000;
  const dt = clamp(t - (last || t), 0, 0.05);
  last = t;

  // 入場カメラ
  if (intro < 1) {
    intro = Math.min(1, intro + dt / 2.4);
    const from = G.introFrom || new T.Vector3(3.6, 3.4, 3.9);
    camera.position.lerpVectors(from, new T.Vector3(1.62, 1.78, 1.78), easeOut(intro));
    if (intro >= 1) G.introFrom = null;
  }
  controls.update();

  // 屋根
  const lt = lidOn ? 0.42 : 0;
  lidA += (lt - lidA) * (1 - Math.exp(-dt * 5));
  G.lid.rotation.z = lidA;
  G.lid.visible = lidA > 0.005 || lidOn;
  G.stick.visible = lidA > 0.03;
  if (G.stick.visible) {
    const top = new T.Vector3(-0.78 + 1.2 * Math.cos(lidA), 0.905 + 1.2 * Math.sin(lidA), -1.0);
    const bot = new T.Vector3(0.36, 0.9, -1.0);
    G.stick.position.copy(top).add(bot).multiplyScalar(0.5);
    G.stick.scale.set(1, top.distanceTo(bot), 1);
    G.stick.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), top.clone().sub(bot).normalize());
  }

  // 鍵盤・弦・ハンマー
  const M = mtx();
  const q = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3();
  const col = new T.Color();
  const sus = false;
  const wob = G.beamUni.uColor.value;
  for (let k = 0; k < N; k++) {
    const m = LO + k;
    const held = S.count[m] > 0;
    const target = held ? 1 : 0;
    S.press[m] += (target - S.press[m]) * (1 - Math.exp(-dt * (held ? 45 : 16)));
    S.energy[m] *= Math.exp(-dt * (held || sus ? 0.55 : 3.2));
    S.hit[m] *= Math.exp(-dt * 14);
    const key = G.keys[m];
    key.pivot.rotation.x = S.press[m] * 0.065;
    key.mat.emissive.copy(wob).multiplyScalar(S.press[m] * (key.black ? 0.9 : 0.45));
    const e = S.energy[m];
    const base = G.baseCols[k];
    col.copy(base).multiplyScalar(0.62 + e * 1.5).lerp(new T.Color(1, 1, 1), Math.min(0.6, e * 0.35));
    G.glow.setColorAt(k, col);
    const r = G.sR[k] * (4.2 + e * 4.5 * (1 + 0.3 * Math.sin(t * (40 + k))));
    pos.set(G.sx[k], 0.765, G.sZ[k]);
    scl.set(r, r, G.sLen[k]);
    q.identity();
    M.compose(pos, q, scl);
    G.glow.setMatrixAt(k, M);
    // ハンマー：打った瞬間に跳ねる
    const lift = S.hit[m] * 0.014 + S.press[m] * 0.004;
    q.setFromAxisAngle(new T.Vector3(1, 0, 0), -S.hit[m] * 0.5);
    pos.set(G.sx[k], 0.736 + lift, -0.2);
    scl.set(1, 1, 1);
    M.compose(pos, q, scl);
    G.hammers.setMatrixAt(k, M);
  }
  G.glow.instanceColor.needsUpdate = true;
  G.glow.instanceMatrix.needsUpdate = true;
  G.hammers.instanceMatrix.needsUpdate = true;

  // 光の柱
  for (const b of G.beams) {
    if (b.i <= 0.005) { b.mesh.visible = false; b.m = -1; continue; }
    b.age += dt;
    const goal = 0.55 + (b.v || 0.8) * 0.75;
    b.hgt += (goal - b.hgt) * (1 - Math.exp(-dt * 9));
    b.i *= Math.exp(-dt * (b.held ? 0.5 : 4.2));
    if (b.held) b.i = Math.max(b.i, 0.32);
    b.mat.uniforms.uI.value = b.i;
    b.mesh.scale.set(1 + (1 - Math.min(1, b.age * 3)) * 0.7, b.hgt, 1 + (1 - Math.min(1, b.age * 3)) * 0.7);
  }
  // 粒子
  const pp = G.pPos, pv = G.pVel;
  for (let i = 0; i < G.PN; i++) {
    if (G.pAge[i] >= G.pLife[i]) { G.pA[i] = 0; continue; }
    G.pAge[i] += dt;
    const lf = G.pAge[i] / G.pLife[i];
    pp[i * 3] += pv[i * 3] * dt + Math.sin(t * 3 + i) * 0.0006;
    pp[i * 3 + 1] += pv[i * 3 + 1] * dt;
    pp[i * 3 + 2] += pv[i * 3 + 2] * dt;
    pv[i * 3 + 1] *= 1 - dt * 0.4;
    G.pA[i] = Math.sin(Math.PI * Math.min(1, lf)) * 0.9;
  }
  G.points.geometry.attributes.position.needsUpdate = true;
  G.points.geometry.attributes.aA.needsUpdate = true;
  G.points.geometry.attributes.aS.needsUpdate = true;

  // 光だまりが鳴りに合わせて息をする
  let tot = 0;
  for (let m = LO; m <= HI; m++) tot += S.energy[m];
  G.pool.material.opacity = 0.2 + Math.min(0.22, tot * 0.02);
  for (const ring of G.rings) ring.material.emissiveIntensity = 0.7 + Math.min(1.2, tot * 0.05);

  if (S.chordDirty) {
    S.chordDirty = false;
    const held = [];
    for (let m = LO; m <= HI; m++) if (S.count[m] > 0) held.push(m);
    const p = state.project;
    const name = held.length ? detectChord(held, p ? p.key : 0, p ? p.mode : 'major') : '';
    els.chord.textContent = name || (held.length ? midiName(held[0]) : '—');
    els.chord.classList.toggle('is-idle', !held.length);
    if (held.length) els.notes.textContent = held.map(midiName).join('  ');
  }

  if (useBloom) composer.render(); else renderer.render(scene, camera);
}

export const grandApi = { pedal: (on) => G.pedal && G.pedal(on) };
