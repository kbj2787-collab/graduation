import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
// 모델은 meshopt로 압축되어 있음 → 모든 로더에 압축 해제기를 붙여서 씀
const gltfLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// 👀 캐릭터 눈 모양 (0 = 모델 원래 눈 · 1 점눈 · 2 별빛 눈 · 3 초롱 눈 · 4 방긋 눈) — 주소에 ?eye=2 처럼 붙이면 미리보기
const EYE_STYLE = +(new URLSearchParams(location.search).get('eye') ?? 0) || 0;
const _eyeTexCache = {};
function eyeArtTexture(style) {
  if (_eyeTexCache[style]) return _eyeTexCache[style];
  const tex = canvasTexture(128, 128, (g, w) => {
    g.clearRect(0, 0, w, w);
    const star = (cx, cy, r) => {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 4, rr = i % 2 ? r * 0.32 : r;
        g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      g.closePath();
      g.fill();
    };
    if (style === 1) {
      // 점눈: 작고 까만 타원 + 작은 반짝
      g.fillStyle = '#1e1a1c';
      g.beginPath();
      g.ellipse(64, 70, 20, 27, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(57, 58, 6.5, 0, Math.PI * 2);
      g.fill();
    } else if (style === 2) {
      // 별빛 눈: 남색 눈 + ✦ 별 반짝
      const gr = g.createLinearGradient(0, 30, 0, 110);
      gr.addColorStop(0, '#151d3d');
      gr.addColorStop(1, '#3f5fb0');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(64, 68, 27, 35, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      star(54, 54, 14);
      g.beginPath();
      g.arc(76, 86, 4.5, 0, Math.PI * 2);
      g.fill();
    } else if (style === 3) {
      // 초롱 눈: 진한 눈 + 위 속눈썹 선 + 반짝 두 개
      g.fillStyle = '#231a18';
      g.beginPath();
      g.ellipse(64, 70, 25, 32, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#231a18';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(64, 74, 34, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(55, 58, 9, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(73, 82, 4.5, 0, Math.PI * 2);
      g.fill();
    } else {
      // 방긋 눈: 항상 웃는 반달 ∩
      g.strokeStyle = '#2a1d18';
      g.lineWidth = 11;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(64, 82, 24, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
    }
  });
  _eyeTexCache[style] = tex;
  return tex;
}
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CONFIG } from './config.js';

const FONT = `'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif`;
const DECO = `${CONFIG.decoFont}, ${FONT}`; // 손글씨 (학교 건물 현수막에만 사용)
try {
  await Promise.race([Promise.all([document.fonts.load(`700 40px Pretendard`), document.fonts.load(`700 40px ${CONFIG.decoFont}`, '졸업초등학교')]), new Promise((r) => setTimeout(r, 2500))]);
} catch {}

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const ROOM = (new URLSearchParams(location.search).get('room') || 'main').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'main';

// ---------------------------------------------------------------- 운동장 치수
const HALL = { w: 36, d: 44, h: 40 }; // 운동장 (울타리 안쪽)
const HX = HALL.w / 2, HZ = HALL.d / 2;
// 학교 건물 위 현수막 (월드 좌표) — 단체사진에 글씨가 다 나오도록 카메라가 이걸 기준으로 줌아웃
// 🏫 Meshy 학교 모델: 가로 40m로 키우고, 현수막 빈 판 앞면이 z = -24.9에 오도록
const SCHOOL_S = 40 / 1.903;
const SCHOOL_Z = -24.9 - 0.2098 * SCHOOL_S; // 모델 원점이 놓이는 z
const SCHOOL_FLOOR = 0.3696; // 모델 원본에서 바닥까지 (y 최솟값의 반대)
// 모델 위 빈 판 자리 (정면 직교 사진에서 잰 값 × 크기) — 2차 학교 모델 기준
const BANNER = { w: 0.5291 * SCHOOL_S, h: 0.099 * SCHOOL_S, y: (0.0065 + SCHOOL_FLOOR) * SCHOOL_S, z: -24.9 + 0.02 };
const SCHOOL_PLATE = { w: 0.2769 * SCHOOL_S, h: 0.0552 * SCHOOL_S, y: (-0.1573 + SCHOOL_FLOOR) * SCHOOL_S, z: SCHOOL_Z + 0.2156 * SCHOOL_S + 0.02 };
const SCHOOL_CLOCK = { r: 0.0742 * SCHOOL_S, y: (0.1941 + SCHOOL_FLOOR) * SCHOOL_S, z: SCHOOL_Z + 0.1807 * SCHOOL_S + 0.02 };
const STAGE = { x: 6, zFront: -17, h: 1.1 }; // 구령대
const STAIRS = [-4.2, 4.2], STAIR_W = 1.8, STAIR_DEPTH = 1.6, STAIR_STEPS = 4;
const PODIUM_SPOT = { x: 0, z: -19.4 };
// 교탁 뒤 작은 단 [높이, z 시작, z 끝] — 뒤에서 계단으로 올라감 (옆은 높아서 못 올라감)
const PODIUM_STEP_W = 1.2;
const PODIUM_STEPS = [[0.5, -19.75, -18.95], [0.25, -20.15, -19.75]];
// 📸 단체사진 때만 나타나는 임시 단상 (구령대 위 뒤쪽 2칸) — 그동안 교탁 · 교탁 계단은 숨김
const PHOTO_RISER_W = 10;
const PHOTO_RISER = [[0.85, -19.05, -18.05], [1.7, -20.05, -19.05]]; // 앞줄 이름표 위로 뒷줄 얼굴이 보이는 높이
const podiumParts = [], riserParts = [];
let photoRiser = false;
// 🏆 시상대 블록 (2등 · 1등 · 3등)
const AWARD_BLOCKS = [{ rank: 1, x: 10.2, z: 13.6, h: 0.42, w: 1.6 }]; // 시상대 1개 (w = 지름)
const R = 0.3; // 캐릭터 반지름
const WALK = 1.15; // 걷는 속도 (m/s) — 작은 캐릭터 기준 (운동장이 넓어서 조금 빠르게)
const WALK_ANIM = 2.7; // 종종걸음 발 구르는 빠르기 (클수록 발을 빨리 구름)
// 아기 걸음: 걷기 애니메이션의 다리 움직임 중 얼마만큼만 남길지 (0 = 완전히 차렷, 1 = 원래 동작)
const TODDLE = {
  thigh: 0.3, // 허벅지 앞뒤 흔들림 → 보폭
  knee: 0.0, // 무릎 굽힘 (0이면 무릎을 쭉 편 채로)
  foot: 0.35, // 발목
  sway: 0.06, // 몸이 좌우로 기우뚱하는 정도 (라디안)
  bob: 0.015, // 걸음마다 통통 튀는 높이 (m)
};
// 팔 포즈: 팔이 가리킬 방향 (캐릭터 기준 x=왼쪽, y=위, z=앞). 애니메이션 위에 덧씌움
const POSES = {
  // 팔이 짧고 머리가 커서, 위로 올리면 머리에 가려짐 → 턱 아래 앞쪽으로 쏙 내밀고 살랑살랑
  v: (t) => ({ RightArm: [-0.45, 0.55, 1], RightForeArm: [-0.3 + Math.sin(t * 8) * 0.25, 1, 0.6] }),
  clap: (t) => {
    const o = 0.35 + Math.sin(t * 15) * 0.3; // 손이 모였다 벌어졌다
    return { LeftArm: [-o, -0.2, 1], RightArm: [o, -0.2, 1], LeftForeArm: [-o, 0, 1], RightForeArm: [o, 0, 1] };
  },
};
const CHILD = { LeftArm: 'LeftForeArm', RightArm: 'RightForeArm', LeftForeArm: 'LeftHand', RightForeArm: 'RightHand' };
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _qI = new THREE.Quaternion();

// ---------------------------------------------------------------- 렌더러
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
// 해상도: 처음엔 최대 1.5배 (태블릿 1.25배) · 느린 기기면 adaptQuality가 자동으로 낮춤
let pixelRatio = Math.min(devicePixelRatio, isTouch ? 1.25 : 1.5);
renderer.setPixelRatio(pixelRatio);
const PR_MAX = pixelRatio, PR_MIN = Math.min(1, PR_MAX);
const quality = { t: 0, n: 0, warm: 0, last: performance.now() };
function adaptQuality() {
  // 실제 시간으로 잼 (한 프레임이 0.25초 넘게 걸리면 창이 가려졌거나 멈춘 것 → 이번 구간은 버림)
  const now = performance.now(), gap = (now - quality.last) / 1000;
  quality.last = now;
  if (gap > 0.25) return void (quality.t = quality.n = 0);
  quality.warm += gap;
  if (quality.warm < 8) return; // 처음 8초는 모델 불러오느라 느릴 수 있어서 판단하지 않음
  quality.t += gap;
  quality.n++;
  if (quality.t < 3) return;
  const fps = quality.n / quality.t;
  quality.t = quality.n = 0;
  // 3초 평균이 30fps 아래면 해상도를 한 단계 낮추고, 55fps 넘게 여유 있으면 다시 올림
  // 화질 지키기: 화면 원래 선명도(1배)보다 흐리게는 절대 안 내림 → 고해상도 화면에서만 1.5 → 1.25 → 1
  const next = fps < 30 ? Math.max(PR_MIN, pixelRatio - 0.25) : fps > 55 ? Math.min(PR_MAX, pixelRatio + 0.25) : pixelRatio;
  if (next !== pixelRatio) {
    pixelRatio = next;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(innerWidth, innerHeight);
  }
}
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0d1230');
scene.fog = new THREE.Fog('#262c55', 26, 110);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 300);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// 달빛(푸른빛) + 축제 불빛(따스한 빛)
scene.add(new THREE.HemisphereLight('#a9b8ff', '#f0ecff', 0.75));
const moonLight = new THREE.DirectionalLight('#aebfff', 0.5);
moonLight.position.set(-15, 25, -10);
scene.add(moonLight);
const warmFill = new THREE.DirectionalLight('#ffcf9a', 0.75);
warmFill.position.set(6, 10, 18);
scene.add(warmFill);

// ---------------------------------------------------------------- 공용 도우미
const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPHERE = new THREE.SphereGeometry(1, 20, 14);
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts }));
  return matCache.get(key);
}
function box(parent, size, pos, material, rotY = 0) {
  const m = new THREE.Mesh(BOX, material);
  m.scale.set(...size);
  m.position.set(...pos);
  m.rotation.y = rotY;
  parent.add(m);
  return m;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function foldedPlane(w, h, folds, depth) {
  const geo = new THREE.PlaneGeometry(w, h, folds * 8, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * folds * Math.PI * 2) * depth);
  geo.computeVertexNormals();
  return geo;
}
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
function dampAngle(a, b, k, dt) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
}

// ---------------------------------------------------------------- 충돌 / 바닥 높이
const colliders = [];
const addCollider = (cx, cz, w, d) => colliders.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 });

// n개 칸을 영역 안에 가장 크게 넣는 배치 → { cols, rows, s(배율) }
function fitGrid(n, aw, ah, cw, ch, maxS = 1) {
  let best = { cols: 1, rows: n, s: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols), sc = Math.min(aw / (cols * cw), ah / (rows * ch), maxS);
    if (sc > best.s) best = { cols, rows, s: sc };
  }
  return best;
}
function rawHeight(x, z) {
  if (photoRiser && Math.abs(x) <= PHOTO_RISER_W / 2) for (const [h, z0, z1] of PHOTO_RISER) if (z >= z0 && z < z1) return STAGE.h + h;
  if (!photoRiser && Math.abs(x) <= PODIUM_STEP_W / 2) for (const [h, z0, z1] of PODIUM_STEPS) if (z >= z0 && z < z1) return STAGE.h + h;
  if (z <= STAGE.zFront && Math.abs(x) <= STAGE.x) return STAGE.h;
  if (z > STAGE.zFront && z < STAGE.zFront + STAIR_DEPTH) {
    for (const cx of STAIRS) {
      if (Math.abs(x - cx) <= STAIR_W / 2) {
        const k = Math.ceil((STAGE.zFront + STAIR_DEPTH - z) / (STAIR_DEPTH / STAIR_STEPS));
        return (STAGE.h * clamp(k, 1, STAIR_STEPS)) / STAIR_STEPS;
      }
    }
  }
  for (const b of AWARD_BLOCKS) if (Math.hypot(x - b.x, z - b.z) <= b.w / 2) return b.h;
  return 0;
}
function groundHeight(x, z) {
  const o = R * 0.85;
  return Math.max(rawHeight(x, z), rawHeight(x + o, z), rawHeight(x - o, z), rawHeight(x, z + o), rawHeight(x, z - o));
}
function resolveColliders(p) {
  for (const b of colliders) {
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= R * R) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x = cx + (dx / d) * R;
      p.z = cz + (dz / d) * R;
    } else {
      const l = p.x - b.x0, r = b.x1 - p.x, f = p.z - b.z0, k = b.z1 - p.z, m = Math.min(l, r, f, k);
      if (m === l) p.x = b.x0 - R;
      else if (m === r) p.x = b.x1 + R;
      else if (m === f) p.z = b.z0 - R;
      else p.z = b.z1 + R;
    }
  }
  p.x = clamp(p.x, -HX + R, HX - R);
  p.z = clamp(p.z, -HZ + R, HZ - R);
}

// ---------------------------------------------------------------- 운동장 만들기
const hall = new THREE.Group();
scene.add(hall);
const seats = [];
let chairMeshes = [];
let clockTex, drawClock;
let schoolPlateTex = null, schoolBannerTex = null, schoolEmblemTex = null, photoPanelTex = null, gateSignTex = null; // 방장이 학교 이름을 바꾸면 다시 그림

// ---------------------------------------------------------------- ❄️ 눈 오는 밤의 초등학교 운동장
// 반짝이 전구 (점 두 겹: 작은 심지 + 부드러운 번짐) — 모두 한 번에 그림
const glowTex = canvasTexture(128, 128, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, w, w);
});
const bulbPos = [], bulbCol = [];
const BULB_COLORS = ['#ffd27a', '#ffb35c', '#fff1c9', '#ff8f8f', '#9fd0ff', '#b9f5a8'].map((c) => new THREE.Color(c));
function addBulb(x, y, z, color) {
  const c = color ? new THREE.Color(color) : BULB_COLORS[bulbPos.length / 3 % BULB_COLORS.length | 0];
  bulbPos.push(x, y, z);
  bulbCol.push(c.r, c.g, c.b);
}
let bulbGlow, bulbCore;
function finishBulbs() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bulbPos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(bulbCol, 3));
  const common = { map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
  bulbGlow = new THREE.Points(geo, new THREE.PointsMaterial({ ...common, size: 0.75, opacity: 0.55 }));
  bulbCore = new THREE.Points(geo, new THREE.PointsMaterial({ ...common, size: 0.16, opacity: 1 }));
  hall.add(bulbGlow, bulbCore);
}
// 늘어진 전구줄 (a → b, 가운데가 sag 만큼 처짐)
function lightString(a, b, sag, step = 0.45) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(2, Math.round(len / step));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t);
    pts.push(p);
    if (i > 0 && i < n) addBulb(p.x, p.y - 0.06, p.z);
  }
  hall.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#2b2b33' })));
}
function warmLight(x, y, z, intensity = 22, dist = 16) {
  const l = new THREE.PointLight('#ffb766', intensity, dist, 1.6);
  l.position.set(x, y, z);
  hall.add(l);
  return l;
}
const snowM = mat('#f4f7ff', { roughness: 0.95 });

function pineTree(x, z, s = 1, lights = false) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.scale.setScalar(s);
  hall.add(grp);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.8, 8), mat('#5b3b26'));
  trunk.position.y = 0.4;
  grp.add(trunk);
  for (let i = 0; i < 4; i++) {
    const r = 1.5 - i * 0.32, y = 0.9 + i * 0.75;
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, 1.3, 9), mat('#1f4a38', { roughness: 0.9 }));
    c.position.y = y + 0.4;
    grp.add(c);
    const sn = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, 0.5, 9), snowM);
    sn.position.y = y + 0.86;
    grp.add(sn);
  }
  if (lights) {
    grp.updateMatrixWorld(true);
    for (let k = 0; k < 26; k++) {
      const t = k / 26, a = t * Math.PI * 7, r = 1.45 - t * 1.25;
      const v = grp.localToWorld(new THREE.Vector3(Math.cos(a) * r, 0.9 + t * 2.9, Math.sin(a) * r));
      addBulb(v.x, v.y, v.z);
    }
  }
  addCollider(x, z, 0.7 * s, 0.7 * s);
  return grp;
}

function snowman(x, z, ry = 0) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = ry;
  hall.add(grp);
  [[0.42, 0.38], [0.3, 0.95], [0.22, 1.38]].forEach(([r, y]) => {
    const b = new THREE.Mesh(SPHERE, snowM);
    b.scale.setScalar(r);
    b.position.y = y;
    grp.add(b);
  });
  for (const ex of [-0.08, 0.08]) {
    const e = new THREE.Mesh(SPHERE, mat('#222'));
    e.scale.setScalar(0.03);
    e.position.set(ex, 1.45, 0.2);
    grp.add(e);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 8), mat('#ff8a3d'));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.38, 0.3);
  grp.add(nose);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 18), mat('#c0392b'));
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.18;
  grp.add(scarf);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 14), mat('#1d2b53'));
  hat.position.y = 1.66;
  grp.add(hat);
  addCollider(x, z, 0.8, 0.8);
}

function buildHall() {
  // 밤하늘 (위는 짙은 남색, 지평선은 따뜻한 보랏빛)
  const skyGeo = new THREE.SphereGeometry(120, 32, 16);
  const cols = [], p = skyGeo.attributes.position;
  const top = new THREE.Color('#070b24'), mid = new THREE.Color('#1c2552'), hor = new THREE.Color('#5a4a78');
  for (let i = 0; i < p.count; i++) {
    const t = clamp(p.getY(i) / 120, -1, 1);
    const c = t > 0.25 ? mid.clone().lerp(top, (t - 0.25) / 0.75) : hor.clone().lerp(mid, clamp((t + 0.05) / 0.3, 0, 1));
    cols.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  // 별
  const stars = [];
  for (let i = 0; i < 500; i++) {
    const a = rand(0, Math.PI * 2), e = rand(0.15, 1.45);
    stars.push(Math.cos(a) * Math.cos(e) * 110, Math.sin(e) * 110, Math.sin(a) * Math.cos(e) * 110);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
  // 달
  const moonSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#fff6d8', fog: false, depthWrite: false }));
  moonSp.position.set(-45, 55, -85);
  moonSp.scale.setScalar(26);
  scene.add(moonSp);
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), new THREE.MeshBasicMaterial({ color: '#fff9e6', fog: false }));
  moonDisc.position.copy(moonSp.position);
  moonDisc.lookAt(0, 0, 0);
  scene.add(moonDisc);

  // 눈 덮인 바닥
  const snowTex = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#e8eefc';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.9)' : 'rgba(170,185,225,0.25)';
      const r = Math.random() * 2.2;
      g.beginPath();
      g.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
      g.fill();
    }
  });
  snowTex.wrapS = snowTex.wrapT = THREE.RepeatWrapping;
  snowTex.repeat.set(40, 40);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ map: snowTex, roughness: 0.92, color: '#f2f5ff' }));
  ground.rotation.x = -Math.PI / 2;
  hall.add(ground);
  // 눈에 살짝 비치는 트랙 선 (운동장 느낌)
  for (const r of [10.5, 11.6]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.09, 96), new THREE.MeshBasicMaterial({ color: '#b9c6e8', transparent: true, opacity: 0.55 }));
    ring.rotation.x = -Math.PI / 2;
    ring.scale.set(1.05, 1.45, 1);
    ring.position.set(0, 0.006, 1);
    hall.add(ring);
  }

  // 학교 건물 (구령대 뒤, 창문마다 따스한 불빛)
  const school = new THREE.Group();
  school.position.set(0, 0, -HZ - 6);
  hall.add(school);
  // 모델을 불러오기 전까지 보이는 임시 모양
  const oldSchool = new THREE.Group();
  school.add(oldSchool);
  const wallM = mat('#efe1c4', { roughness: 0.9 });
  box(oldSchool, [44, 10.6, 8], [0, 5.3, -2], wallM);
  box(oldSchool, [44.8, 0.6, 8.8], [0, 10.9, -2], snowM); // 지붕 눈
  for (const y of [3.55, 7.1]) box(oldSchool, [44.2, 0.22, 0.5], [0, y, 2.15], mat('#d9c9a6'));
  for (const y of [3.7, 7.25]) box(oldSchool, [44.2, 0.08, 0.45], [0, y, 2.2], snowM); // 층마다 쌓인 눈
  const winTex = canvasTexture(2048, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cols = 18, rows = 3, ww = w / cols, wh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c === 8 || c === 9) continue; // 가운데 현관 자리
        const x = c * ww + ww * 0.14, y = r * wh + wh * 0.2, iw = ww * 0.72, ih = wh * 0.58;
        const lit = Math.random() < 0.72;
        const grd = g.createLinearGradient(0, y, 0, y + ih);
        grd.addColorStop(0, lit ? '#ffe3a1' : '#2d3765');
        grd.addColorStop(1, lit ? '#ffb85c' : '#1d2448');
        g.fillStyle = '#7a6a55';
        g.fillRect(x - 5, y - 5, iw + 10, ih + 10);
        g.fillStyle = grd;
        g.fillRect(x, y, iw, ih);
        g.fillStyle = '#7a6a55';
        g.fillRect(x + iw / 2 - 2, y, 4, ih);
        g.fillRect(x, y + ih * 0.45, iw, 4);
        if (lit && Math.random() < 0.5) {
          // 창가 장식 (별, 눈사람 그림 등)
          g.font = `${ih * 0.32}px 'Segoe UI Emoji','Apple Color Emoji',sans-serif`;
          g.textAlign = 'center';
          g.fillText(['⭐', '❄️', '🎄', '🎓', '⛄'][(r * cols + c) % 5], x + iw / 4, y + ih * 0.38);
        }
      }
    }
  });
  const wins = new THREE.Mesh(new THREE.PlaneGeometry(44, 10.4), new THREE.MeshBasicMaterial({ map: winTex, transparent: true, toneMapped: false }));
  wins.position.set(0, 5.3, 2.02);
  oldSchool.add(wins);
  // 가운데 현관 + 시계탑
  box(oldSchool, [6.4, 14, 9], [0, 7, -1.5], mat('#f6ead2', { roughness: 0.85 }));
  box(oldSchool, [7.2, 0.6, 9.8], [0, 14.3, -1.5], snowM);
  box(oldSchool, [3.6, 3.2, 0.2], [0, 1.6, 3.05], mat('#5b3b26'));
  const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 2.7), new THREE.MeshBasicMaterial({ color: '#ffcf7a', toneMapped: false }));
  doorGlow.position.set(0, 1.4, 3.17);
  oldSchool.add(doorGlow);
  // 금박 색 (가로로 빛이 지나가는 느낌) — 현수막 · 이름판 공통
  const goldFoil = (g, x0, x1) => {
    const gg = g.createLinearGradient(x0, 0, x1, 0);
    [['#b8862f', 0], ['#f6e2a0', 0.22], ['#c99a3e', 0.5], ['#f8e6a8', 0.78], ['#b8862f', 1]].forEach(([c, t]) => gg.addColorStop(t, c));
    return gg;
  };
  // 학교 이름판
  const drawPlate = (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#1b2550';
    roundRect(g, 0, 0, w, h, 30);
    g.fill();
    g.strokeStyle = goldFoil(g, 0, w);
    g.lineWidth = 5;
    roundRect(g, 14, 14, w - 28, h - 28, 20);
    g.stroke();
    g.fillStyle = '#ffe3a1';
    g.font = `800 112px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(CONFIG.schoolName, w / 2, h / 2 + 6, w - 60);
  };
  const nameTex = (schoolPlateTex = canvasTexture(1024, 192, drawPlate));
  nameTex.userData.draw = drawPlate;
  const namePlate = new THREE.Mesh(new THREE.PlaneGeometry(SCHOOL_PLATE.w, SCHOOL_PLATE.h), new THREE.MeshBasicMaterial({ map: nameTex, toneMapped: false }));
  namePlate.position.set(0, SCHOOL_PLATE.y, SCHOOL_PLATE.z - school.position.z);
  school.add(namePlate);
  // 졸업 현수막
  // 졸업 현수막: 남색 벨벳 바탕 + 금박 테두리 · 월계수 · 금박 글씨 (문구는 방장이 정함, 아래 줄은 회차)
  const drawBanner = (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#24305e');
    bg.addColorStop(1, '#141b3a');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const glow = g.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, w * 0.42);
    glow.addColorStop(0, 'rgba(255,214,140,0.2)');
    glow.addColorStop(1, 'rgba(255,214,140,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
    const G = goldFoil(g, 0, w);
    // 금박 테두리 (굵은 줄 + 가는 줄) · 네 모서리 마름모
    g.strokeStyle = G;
    g.lineWidth = 12;
    g.strokeRect(26, 26, w - 52, h - 52);
    g.lineWidth = 3;
    g.strokeRect(52, 52, w - 104, h - 104);
    const diamond = (cx, cy, r) => {
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.PI / 4);
      g.fillStyle = G;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.fillStyle = '#18204a';
      g.fillRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84);
      g.restore();
    };
    for (const [cx, cy] of [[52, 52], [w - 52, 52], [52, h - 52], [w - 52, h - 52]]) diamond(cx, cy, 17);
    // 본문 (길면 글씨를 줄여서 한 줄에)
    const text = CONFIG.bannerText;
    let size = 168;
    g.font = `800 ${size}px ${FONT}`;
    while (g.measureText(text).width > w - 620 && size > 80) {
      size -= 6;
      g.font = `800 ${size}px ${FONT}`;
    }
    const tw = g.measureText(text).width, ty = h * 0.42;
    // 월계수 가지 (글씨 양옆, 바깥으로 휘어 오름)
    const laurel = (cx, sd) => {
      g.save();
      g.translate(cx, h * 0.5);
      g.scale(sd * 1.3, 1.3);
      const P = (t) => [(1 - t) * (1 - t) * -10 + 2 * (1 - t) * t * 75 + t * t * 38, (1 - t) * (1 - t) * 100 + 2 * (1 - t) * t * 40 + t * t * -118];
      g.strokeStyle = '#d9ad52';
      g.lineWidth = 4;
      g.beginPath();
      for (let k = 0; k <= 20; k++) g[k ? 'lineTo' : 'moveTo'](...P(k / 20));
      g.stroke();
      for (let i = 0; i < 8; i++) {
        const t = 0.08 + i * 0.12, [x, y] = P(t), [x2, y2] = P(t + 0.01), an = Math.atan2(y2 - y, x2 - x);
        for (const side of [-1, 1]) {
          g.save();
          g.translate(x, y);
          g.rotate(an + side * 0.8);
          g.beginPath();
          g.ellipse(19, 0, 21, 7.5, 0, 0, Math.PI * 2);
          g.fillStyle = side > 0 ? '#f3d68a' : '#c99a3e';
          g.fill();
          g.restore();
        }
      }
      g.restore();
    };
    const lx = Math.min(tw / 2 + 60, w / 2 - 200);
    laurel(w / 2 - lx, -1);
    laurel(w / 2 + lx, 1);
    // 금박 글씨 (그림자로 살짝 도드라지게)
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tg = g.createLinearGradient(0, ty - size / 2, 0, ty + size / 2);
    tg.addColorStop(0, '#fff4c8');
    tg.addColorStop(0.55, '#f0cb6c');
    tg.addColorStop(1, '#c08c34');
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 18;
    g.shadowOffsetY = 6;
    g.fillStyle = tg;
    g.fillText(text, w / 2, ty);
    g.shadowColor = 'transparent';
    // 아래 줄: 회차 + 양옆 금줄
    const sub = CONFIG.ceremonyTitle;
    g.font = `700 58px ${FONT}`;
    g.fillStyle = '#ead9ae';
    const sy = h * 0.765, sw2 = g.measureText(sub).width / 2;
    g.fillText(sub, w / 2, sy);
    g.strokeStyle = G;
    g.lineWidth = 3;
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(w / 2 + sd * (sw2 + 32), sy);
      g.lineTo(w / 2 + sd * (sw2 + 250), sy);
      g.stroke();
      diamond(w / 2 + sd * (sw2 + 258), sy, 7);
    }
  };
  const bannerTex = (schoolBannerTex = canvasTexture(2048, 512, drawBanner));
  bannerTex.userData.draw = drawBanner;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(BANNER.w, BANNER.h), new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false }));
  banner.position.set(0, BANNER.y, BANNER.z - school.position.z);
  school.add(banner);
  // 시계 (실제 시간)
  const cc = document.createElement('canvas');
  cc.width = cc.height = 256;
  clockTex = new THREE.CanvasTexture(cc);
  clockTex.colorSpace = THREE.SRGBColorSpace;
  drawClock = () => {
    const g = cc.getContext('2d'), now = new Date();
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = '#fffbea';
    g.beginPath();
    g.arc(128, 128, 120, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = '#1d2b53';
    g.stroke();
    g.fillStyle = '#1d2b53';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.fillRect(128 + Math.sin(a) * 96 - 4, 128 - Math.cos(a) * 96 - 4, 8, 8);
    }
    const hand = (a, len, w) => {
      g.lineWidth = w;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(128, 128);
      g.lineTo(128 + Math.sin(a) * len, 128 - Math.cos(a) * len);
      g.stroke();
    };
    const m = now.getMinutes(), h = now.getHours() % 12;
    hand(((h + m / 60) / 12) * Math.PI * 2, 55, 10);
    hand((m / 60) * Math.PI * 2, 85, 6);
    clockTex.needsUpdate = true;
  };
  drawClock();
  setInterval(drawClock, 20000);
  const clock = new THREE.Mesh(new THREE.CircleGeometry(SCHOOL_CLOCK.r, 40), new THREE.MeshBasicMaterial({ map: clockTex, transparent: true, toneMapped: false }));
  clock.position.set(0, SCHOOL_CLOCK.y, SCHOOL_CLOCK.z - school.position.z);
  school.add(clock);
  // 처마 따라 전구
  school.updateMatrixWorld(true);
  const wingZ = SCHOOL_Z + 0.158 * SCHOOL_S + 0.2 - school.position.z, towerX = 0.1665 * SCHOOL_S + 0.3, wingX = 0.94 * SCHOOL_S;
  for (const y of [(0.1303 + SCHOOL_FLOOR) * SCHOOL_S, (-0.0221 + SCHOOL_FLOOR) * SCHOOL_S, (-0.1888 + SCHOOL_FLOOR) * SCHOOL_S]) {
    const a = school.localToWorld(new THREE.Vector3(-wingX, y, wingZ)), b = school.localToWorld(new THREE.Vector3(-towerX, y, wingZ));
    lightString([a.x, a.y, a.z], [b.x, b.y, b.z], 0.25, 0.55);
    lightString([-b.x, b.y, b.z], [-a.x, a.y, a.z], 0.25, 0.55);
  }
  warmLight(0, 5, -HZ - 1, 30, 22);
  // 🏫 Meshy로 만든 학교 모델 불러오기 (금속 느낌은 빼고, 밤에도 잘 보이게 텍스처가 은은하게 빛나도록)
  gltfLoader()
    .loadAsync('./models/school.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(SCHOOL_S);
      m.position.set(0, SCHOOL_FLOOR * SCHOOL_S, SCHOOL_Z - school.position.z);
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.side = THREE.FrontSide;
        mt.metalness = 0;
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
      });
      school.add(m);
      school.remove(oldSchool);
    })
    .catch((e) => console.warn('학교 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));

  // 구령대 (단상) — 졸업식 무대
  const stageM = mat('#d8d2c6', { roughness: 0.8 });
  const sd = HZ + STAGE.zFront;
  box(hall, [STAGE.x * 2, STAGE.h, sd], [0, STAGE.h / 2, -HZ + sd / 2], stageM);
  box(hall, [STAGE.x * 2 + 0.1, 0.08, sd + 0.1], [0, STAGE.h + 0.02, -HZ + sd / 2], snowM);
  box(hall, [STAGE.x * 2 + 0.02, 0.18, 0.04], [0, STAGE.h - 0.12, STAGE.zFront + 0.02], mat('#9e1b2c'));
  for (const cx of STAIRS) {
    for (let i = 0; i < STAIR_STEPS; i++) {
      const h = (STAGE.h * (i + 1)) / STAIR_STEPS, dz = STAIR_DEPTH / STAIR_STEPS;
      box(hall, [STAIR_W, h, dz], [cx, h / 2, STAGE.zFront + STAIR_DEPTH - (i + 0.5) * dz], stageM);
      box(hall, [STAIR_W, 0.04, dz], [cx, h + 0.01, STAGE.zFront + STAIR_DEPTH - (i + 0.5) * dz], snowM);
    }
  }
  // 연단
  const podium = new THREE.Group();
  podium.position.set(0, STAGE.h, PODIUM_SPOT.z + 0.85);
  hall.add(podium);
  podiumParts.push(podium);
  box(podium, [1.2, 0.8, 0.6], [0, 0.4, 0], mat('#6b3f1f', { roughness: 0.5 }));
  box(podium, [1.3, 0.06, 0.7], [0, 0.83, -0.02], mat('#4a2a12', { roughness: 0.5 }));
  box(podium, [1.32, 0.06, 0.72], [0, 0.88, -0.02], snowM);
  // Meshy 교탁 (원본: 가로 1.89 · 윗면 y = 0.429 · 바닥 y = -0.770 · 앞면 +z, 마이크 · 꽃 · 리본 · 학사모 월계수 포함)
  const POD_S = 0.9 / 1.2; // 윗면 높이 0.9m (예전 교탁과 같게 → 뒤 발판에 서면 얼굴이 보임)
  gltfLoader()
    .loadAsync('./models/stage.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(POD_S);
      m.position.y = 0.77 * POD_S;
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
      });
      podium.clear();
      podium.add(m);
    })
    .catch((e) => console.warn('교탁 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
  // 교탁 뒤 작은 단: 뒤쪽 계단(0.25) → 발판(0.5). 올라서면 교탁 위로 얼굴이 보임
  for (const [h, z0, z1] of PODIUM_STEPS) {
    podiumParts.push(box(hall, [PODIUM_STEP_W, h, z1 - z0], [0, STAGE.h + h / 2, (z0 + z1) / 2], mat('#8a5a3a', { roughness: 0.6 })));
    podiumParts.push(box(hall, [PODIUM_STEP_W + 0.04, 0.03, z1 - z0], [0, STAGE.h + h + 0.015, (z0 + z1) / 2], snowM));
  }
  for (const [h, z0, z1] of PHOTO_RISER) {
    const rb = box(hall, [PHOTO_RISER_W, h, z1 - z0], [0, STAGE.h + h / 2, (z0 + z1) / 2], mat('#9e1b2c', { roughness: 0.7 }));
    const re = box(hall, [PHOTO_RISER_W + 0.04, 0.03, z1 - z0], [0, STAGE.h + h + 0.015, (z0 + z1) / 2], mat('#e8c25a', { metalness: 0.3, roughness: 0.4 }));
    rb.visible = re.visible = false;
    riserParts.push(rb, re);
  }
  addCollider(0, PODIUM_SPOT.z + 0.85, 1.45, 0.75);
  // 구령대 위 아치 전구
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), mat('#2b2b33', { metalness: 0.5 }));
    pole.position.set(s * (STAGE.x - 0.2), STAGE.h + 1.8, STAGE.zFront + 0.25);
    hall.add(pole);
  }
  lightString([-(STAGE.x - 0.2), STAGE.h + 3.55, STAGE.zFront + 0.25], [STAGE.x - 0.2, STAGE.h + 3.55, STAGE.zFront + 0.25], 0.7, 0.35);
  warmLight(0, STAGE.h + 3, STAGE.zFront + 1, 20, 12);

  // 화환
  [-8.4, -7.0, 7.0, 8.4].forEach((x, i) => wreath(x, STAGE.zFront + 0.6, CONFIG.wreaths[i % CONFIG.wreaths.length]));

  // 가운데 큰 크리스마스(졸업) 트리 + 별
  const TREE = { x: 0, z: 1 };
  // 🎄 Meshy로 만든 크리스마스 트리 (키 7.7m · 모델 원본 높이 1.903, 바닥 y = -0.952)
  // 불러오기 전까지는 예전 나무 모양을 임시로 보여 주고, 불러오면 바꿔 끼움
  const TREE_S = 7.7 / 1.903;
  const tempTree = pineTree(TREE.x, TREE.z, 1.75, false);
  // 새 트리 모양(아래 넓고 위로 좁아지는 원뿔)을 따라 나선형 전구
  for (let k = 0; k < 44; k++) {
    const t = k / 44, a = t * Math.PI * 12, r = 2.55 * (1 - t) + 0.35;
    addBulb(TREE.x + Math.cos(a) * r, 1.25 + t * 5.5, TREE.z + Math.sin(a) * r);
  }
  gltfLoader()
    .loadAsync('./models/tree.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(TREE_S);
      m.position.set(TREE.x, 0.952 * TREE_S, TREE.z);
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.18;
        mt.needsUpdate = true;
      });
      hall.add(m);
      hall.remove(tempTree);
    })
    .catch((e) => console.warn('트리 모델을 불러오지 못했어요 (임시 나무로 보여요)', e));
  // 꼭대기 금별 주변 은은한 빛 (별 모양은 모델에 있음)
  addBulb(TREE.x, 7.35, TREE.z, '#fff1a8');
  warmLight(TREE.x, 3.5, TREE.z + 2.2, 26, 16);
  // 트리 꼭대기 → 가로등으로 퍼지는 전구줄 (축제 느낌)
  const LAMPS = [[-12, -8], [12, -8], [-12, 3], [12, 3], [-12, 14], [12, 14]];
  LAMPS.forEach(([x, z]) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 10), mat('#24242c', { metalness: 0.6, roughness: 0.4 }));
    pole.position.set(x, 2.1, z);
    hall.add(pole);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.38, 6), new THREE.MeshBasicMaterial({ color: '#ffd38a', toneMapped: false }));
    head.position.set(x, 4.35, z);
    hall.add(head);
    box(hall, [0.55, 0.08, 0.55], [x, 4.58, z], snowM);
    addBulb(x, 4.35, z, '#ffd38a');
    addCollider(x, z, 0.3, 0.3);
    lightString([TREE.x, 6.6, TREE.z], [x, 4.4, z], 0.9, 0.5);
  });
  lightString([-12, 4.4, -8], [-12, 4.4, 3], 0.7);
  lightString([-12, 4.4, 3], [-12, 4.4, 14], 0.7);
  lightString([12, 4.4, -8], [12, 4.4, 3], 0.7);
  lightString([12, 4.4, 3], [12, 4.4, 14], 0.7);
  for (const [x, z] of [[-12, -8], [12, -8], [-12, 14], [12, 14]]) warmLight(x, 3.8, z, 18, 14);

  // 울타리 (눈 쌓인 초록 펜스) + 교문
  const fenceM = mat('#3f6b4a', { roughness: 0.7 });
  const fenceSide = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 2);
    const ang = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      box(hall, [0.1, 1.1, 0.1], [x, 0.55, z], fenceM);
      box(hall, [0.16, 0.08, 0.16], [x, 1.14, z], snowM);
    }
    for (const y of [0.45, 0.95]) box(hall, [0.05, 0.06, len], [(x0 + x1) / 2, y, (z0 + z1) / 2], fenceM, ang);
    box(hall, [0.1, 0.05, len], [(x0 + x1) / 2, 1.0, (z0 + z1) / 2], snowM, ang);
  };
  const FX = HX + 0.3, FZ = HZ + 0.3;
  fenceSide(-FX, -HZ, -FX, FZ);
  fenceSide(FX, -HZ, FX, FZ);
  fenceSide(-FX, FZ, -3.4, FZ);
  fenceSide(3.4, FZ, FX, FZ);
  // 🚪 교문: Meshy 모델 (원본 가로 1.904 · 높이 1.12 · 바닥 y = -0.559 · 기둥 가운데 x = ±0.79)
  // 현판(가운데 걸린 빈 판): 가로 0.9 · 세로 0.25 · 가운데 y = 0.02 · 앞뒤 면 z ≈ ±0.015 → 글씨는 투명 판으로 겹쳐 그림
  // 모델 앞면(리본 · 종 달린 쪽)이 운동장 안쪽을 보게 180° 돌림
  const GATE_S = 4.5;
  const gateY = (0.02 + 0.559) * GATE_S;
  const oldGate = new THREE.Group();
  hall.add(oldGate);
  for (const s of [-1, 1]) {
    box(oldGate, [0.9, 2.4, 0.9], [s * 3.4, 1.2, FZ], mat('#a2614a', { roughness: 0.9 }));
    box(oldGate, [1.05, 0.2, 1.05], [s * 3.4, 2.5, FZ], snowM);
    addBulb(s * 0.798 * GATE_S, (0.309 + 0.559) * GATE_S, FZ, '#ffd38a'); // 기둥 위 등불
  }
  const drawGate = (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#7a2a1e';
    g.font = `800 ${Math.round(h * 0.4)}px ${FONT}`;
    g.fillText('🎓 졸업을 축하해요!', w / 2, h * 0.4, w * 0.9);
    g.fillStyle = '#1d2b53';
    g.font = `700 ${Math.round(h * 0.2)}px ${FONT}`;
    g.fillText(`${CONFIG.schoolName} ${CONFIG.ceremonyTitle}`, w / 2, h * 0.78, w * 0.85);
  };
  gateSignTex = canvasTexture(1024, 256, drawGate);
  gateSignTex.userData.draw = drawGate;
  for (const inside of [true, false]) {
    const gs = new THREE.Mesh(new THREE.PlaneGeometry(0.8 * GATE_S, 0.2 * GATE_S), new THREE.MeshBasicMaterial({ map: gateSignTex, transparent: true, depthWrite: false, toneMapped: false }));
    gs.position.set(0, gateY, FZ + (inside ? -0.035 : 0.035) * GATE_S);
    gs.rotation.y = inside ? Math.PI : 0; // 안쪽 글씨는 운동장(-z) 쪽을 봄
    hall.add(gs);
  }
  gltfLoader()
    .loadAsync('./models/gate.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(GATE_S);
      m.rotation.y = Math.PI;
      m.position.set(0, 0.559 * GATE_S, FZ);
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
      });
      hall.add(m);
      hall.remove(oldGate);
    })
    .catch((e) => console.warn('교문 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));

  // 울타리 밖 소나무 숲 + 운동장 가장자리 나무
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1, z = -HZ + 2 + (i >> 1) * 3.6;
    pineTree(side * (HX + rand(2.5, 5)), z + rand(-1, 1), rand(1.1, 1.8), i % 3 === 0);
  }
  for (let i = 0; i < 12; i++) pineTree(rand(-30, 30), HZ + rand(4, 10), rand(1.2, 2), i % 4 === 0);
  pineTree(-HX + 1.2, -HZ + 1.5, 1.1, true);
  pineTree(HX - 1.2, -HZ + 1.5, 1.1, true);

  // 눈사람
  snowman(-15, -3, 0.6);
  snowman(15.2, 8.5, -0.7);
  snowman(-10, 19.5, 0.4);
  snowman(15, -12, -0.6);
  // 눈 더미
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(SPHERE, snowM);
    const sx = rand(0.6, 1.6);
    m.scale.set(sx, rand(0.2, 0.45), rand(0.5, 1.2));
    m.position.set((i % 2 ? 1 : -1) * (HX - rand(0.3, 1.2)), 0, rand(-HZ + 2, HZ - 2));
    hall.add(m);
  }


  photoZone();
  buildGuestbook();
  buildBooths();
  finishBulbs();
}

// ---------------------------------------------------------------- ❄️ 내리는 눈
const SNOW_N = isTouch ? 1400 : 2600, SNOW_W = 44, SNOW_H = 20;
const snowGeo = new THREE.BufferGeometry();
const snowArr = new Float32Array(SNOW_N * 3), snowSpd = new Float32Array(SNOW_N);
for (let i = 0; i < SNOW_N; i++) {
  snowArr.set([rand(-SNOW_W / 2, SNOW_W / 2), rand(0, SNOW_H), rand(-SNOW_W / 2, SNOW_W / 2)], i * 3);
  snowSpd[i] = rand(0.5, 1.15);
}
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowArr, 3));
const snowPts = new THREE.Points(snowGeo, new THREE.PointsMaterial({ map: glowTex, color: '#ffffff', size: 0.11, transparent: true, depthWrite: false, opacity: 0.95 }));
snowPts.frustumCulled = false;
scene.add(snowPts);
function updateSnow(dt, center) {
  const t = performance.now() / 1000, a = snowArr;
  snowPts.position.set(Math.round(center.x), 0, Math.round(center.z));
  for (let i = 0; i < SNOW_N; i++) {
    const k = i * 3;
    a[k + 1] -= snowSpd[i] * dt;
    a[k] += Math.sin(t * 0.7 + i) * 0.18 * dt;
    if (a[k + 1] < 0) {
      a[k + 1] += SNOW_H;
      a[k] = rand(-SNOW_W / 2, SNOW_W / 2);
      a[k + 2] = rand(-SNOW_W / 2, SNOW_W / 2);
    }
  }
  snowGeo.attributes.position.needsUpdate = true;
  if (bulbGlow) bulbGlow.material.opacity = 0.5 + Math.sin(t * 2.1) * 0.08;
}

// ---------------------------------------------------------------- 👣 눈 위 발자국 (2~3초 뒤 사라짐)
const FP_MAX = 700, FP_LIFE = 2.6;
const fpTex = canvasTexture(64, 128, (g, w, h) => {
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(w / 2, h * 0.62, w * 0.36, h * 0.3, 0, 0, Math.PI * 2); // 앞꿈치 (아래쪽 = 앞)
  g.fill();
  g.beginPath();
  g.ellipse(w / 2, h * 0.2, w * 0.28, h * 0.15, 0, 0, Math.PI * 2); // 뒤꿈치
  g.fill();
});
const fpGeo = new THREE.PlaneGeometry(0.1, 0.17).rotateX(-Math.PI / 2);
const fpAlpha = new THREE.InstancedBufferAttribute(new Float32Array(FP_MAX), 1);
fpAlpha.setUsage(THREE.DynamicDrawUsage);
fpGeo.setAttribute('aAlpha', fpAlpha);
const fpMat = new THREE.MeshBasicMaterial({ map: fpTex, color: '#8090b8', transparent: true, depthWrite: false });
fpMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vFpA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFpA = aAlpha;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFpA;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= vFpA;');
};
const fpMesh = new THREE.InstancedMesh(fpGeo, fpMat, FP_MAX);
fpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
fpMesh.frustumCulled = false;
fpMesh.renderOrder = 1;
const fpBorn = new Float32Array(FP_MAX).fill(-99);
const _fpM = new THREE.Matrix4(), _fpQ = new THREE.Quaternion(), _fpS = new THREE.Vector3(1, 1, 1), _fpP = new THREE.Vector3(), _fpY = new THREE.Vector3(0, 1, 0);
{
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < FP_MAX; i++) fpMesh.setMatrixAt(i, zero);
}
scene.add(fpMesh);
let fpNext = 0;
const fpTrack = new WeakMap();
function addFootprint(x, y, z, ry, side, sc = 1) {
  const i = fpNext;
  fpNext = (fpNext + 1) % FP_MAX;
  _fpP.set(x + Math.cos(ry) * side * 0.05, y + 0.012, z - Math.sin(ry) * side * 0.05);
  _fpQ.setFromAxisAngle(_fpY, ry);
  _fpS.setScalar(sc);
  fpMesh.setMatrixAt(i, _fpM.compose(_fpP, _fpQ, _fpS));
  fpBorn[i] = performance.now() / 1000;
  fpMesh.instanceMatrix.needsUpdate = true;
}
function updateFootprints() {
  const now = performance.now() / 1000;
  const avs = [];
  if (me.joined && me.sitting == null) avs.push(me.avatar);
  for (const r of remotes.values()) if (r.a !== 3) avs.push(r.avatar);
  for (const a of avs) {
    const p = a.root.position;
    let s = fpTrack.get(a);
    if (!s) {
      fpTrack.set(a, { x: p.x, z: p.z, acc: 0, side: 1 });
      continue;
    }
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    s.x = p.x;
    s.z = p.z;
    if (d > 1) continue; // 순간이동은 발자국 없음
    s.acc += d;
    if (s.acc >= 0.16) {
      s.acc = 0;
      s.side = -s.side;
      addFootprint(p.x, p.y, p.z, a.root.rotation.y, s.side);
      stepSound(a);
    }
  }
  const arr = fpAlpha.array;
  for (let i = 0; i < FP_MAX; i++) {
    const age = now - fpBorn[i];
    arr[i] = age > FP_LIFE ? 0 : age < FP_LIFE - 1 ? 0.6 : 0.6 * (FP_LIFE - age);
  }
  fpAlpha.needsUpdate = true;
}

// 방명록 보드 (구령대 앞 왼쪽, 정면을 바라보는 게시판) — 최근 메시지를 포스트잇처럼 보여줌
function buildGuestbook() {
  const grp = new THREE.Group();
  grp.position.set(GB_WALL.x, 0, GB_WALL.z);
  grp.rotation.y = GB_WALL.ry;
  hall.add(grp);
  // 게시판: Meshy 모델 (코르크판 + 호랑가시 장식 · 리본 · 종). 쪽지는 투명 판으로 코르크 위에 겹쳐 그림
  // 모델 원본: 가로 1.904 · 높이 1.283 · 바닥 y = -0.64 · 코르크 앞면 z = -0.0232 (쪽지 영역 가로 1.642 · 세로 0.75, 가운데 y = -0.006)
  const GB_S = 2.9;
  const oldGB = new THREE.Group(); // 모델을 불러오기 전까지 보이는 임시 모양
  grp.add(oldGB);
  const wood = mat('#6b4423', { roughness: 0.6 });
  box(oldGB, [4.4, 3.0, 0.08], [0, 2.0, -0.1], wood); // 나무 테두리
  for (const px of [-2.25, 2.25]) box(oldGB, [0.14, 3.6, 0.14], [px, 1.8, -0.14], wood); // 다리
  box(oldGB, [4.6, 0.08, 0.3], [0, 3.55, -0.1], snowM); // 위에 쌓인 눈
  gbCanvas = document.createElement('canvas');
  gbCanvas.width = 1600;
  gbCanvas.height = Math.round((1600 * 0.75) / 1.642);
  gbTex = new THREE.CanvasTexture(gbCanvas);
  gbTex.colorSpace = THREE.SRGBColorSpace;
  gbTex.anisotropy = 8;
  gbMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.642 * GB_S, 0.75 * GB_S), new THREE.MeshBasicMaterial({ map: gbTex, transparent: true, depthWrite: false, toneMapped: false }));
  gbMesh.position.set(0, (-0.006 + 0.64) * GB_S, -0.0232 * GB_S + 0.02);
  grp.add(gbMesh);
  gltfLoader()
    .loadAsync('./models/guestbook.glb')
    .then((gl) => {
      const m = gl.scene;
      m.scale.setScalar(GB_S);
      m.position.set(0, 0.64 * GB_S, 0);
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
      });
      grp.add(m);
      grp.remove(oldGB);
      gbClear = true; // 이제 배경은 모델의 코르크판 → 글씨와 쪽지만 그림
      drawGuestbook(gbEntries);
    })
    .catch((e) => console.warn('게시판 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
  const mark = canvasTexture(512, 160, (g, w, h) => {
    g.fillStyle = 'rgba(29,43,83,0.6)';
    roundRect(g, 0, 0, w, h, 40);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '800 60px ' + FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('✍️ 방명록', w / 2, h / 2 + 4);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ map: mark, transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.order = 'YXZ';
  m.rotation.set(-Math.PI / 2, GB_WALL.ry, 0);
  m.position.set(GB_SPOT.x, 0.02, GB_SPOT.z);
  hall.add(m);
  const gbSide = Math.abs(Math.sin(GB_WALL.ry)) > 0.5;
  addCollider(GB_WALL.x, GB_WALL.z, gbSide ? 0.5 : 5.5, gbSide ? 5.5 : 0.5);
  drawGuestbook([]);
}

// 방명록 쪽지 디자인 6가지 (쪽지마다 정해진 것 → 게시판과 감상 화면에서 같은 모양)
const NOTE_STYLES = [
  { bg: ['#fff7cf', '#ffe98f'], tape: '#ff9ec4', ink: '#6b4a12', sticker: '⭐' },
  { bg: ['#ffe6ee', '#ffc4d6'], tape: '#8fd3ff', ink: '#8a2f52', sticker: '💖' },
  { bg: ['#e2f4ff', '#bfe3ff'], tape: '#ffd36b', ink: '#1f4f7a', sticker: '❄️' },
  { bg: ['#e6f9de', '#c4ecb4'], tape: '#ffadc8', ink: '#2f6a2a', sticker: '🌷' },
  { bg: ['#f1e8ff', '#d9c6ff'], tape: '#9fe3c9', ink: '#4f2f8a', sticker: '🎓' },
  { bg: ['#fff0e0', '#ffd5ab'], tape: '#b9a8ff', ink: '#7a4214', sticker: '🎄' },
];
const noteSeed = (e) => hash(String(e.id || e.ts) + e.name);
const noteStyle = (e) => NOTE_STYLES[noteSeed(e) % NOTE_STYLES.length];
const noteRot = (e) => ((noteSeed(e) % 7) - 3) * 1.1; // 도(°) 단위로 살짝 기울기
function wrapLines(g, text, maxW, maxLines) {
  const lines = [];
  let cur = '';
  for (const ch of [...text]) {
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
      continue;
    }
    if (g.measureText(cur + ch).width > maxW) {
      lines.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
  }
  return lines;
}
function drawNoteCard(g, e, w, h) {
  const st = noteStyle(e), x = -w / 2, y = -h / 2;
  g.save();
  g.shadowColor = 'rgba(70,35,10,0.35)';
  g.shadowBlur = 18;
  g.shadowOffsetY = 8;
  const grd = g.createLinearGradient(0, y, 0, y + h);
  grd.addColorStop(0, st.bg[0]);
  grd.addColorStop(1, st.bg[1]);
  g.fillStyle = grd;
  roundRect(g, x, y, w, h, 24);
  g.fill();
  g.restore();
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 3;
  g.setLineDash([10, 8]);
  roundRect(g, x + 11, y + 11, w - 22, h - 22, 16);
  g.stroke();
  g.restore();
  // 마스킹 테이프
  g.save();
  g.translate(0, y + 4);
  g.rotate(-0.06);
  g.globalAlpha = 0.88;
  g.fillStyle = st.tape;
  g.fillRect(-60, -17, 120, 34);
  g.globalAlpha = 0.35;
  g.fillStyle = '#fff';
  for (let k = -60; k < 60; k += 15) g.fillRect(k, -17, 6, 34);
  g.restore();
  // 이름
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = st.ink;
  g.font = '800 31px ' + FONT;
  g.fillText('💌 ' + e.name, x + 28, y + 54, w - 96);
  // 줄노트 + 본문
  g.strokeStyle = 'rgba(0,0,0,0.07)';
  g.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    const ly = y + 118 + k * 37;
    g.beginPath();
    g.moveTo(x + 26, ly);
    g.lineTo(x + w - 26, ly);
    g.stroke();
  }
  g.fillStyle = st.ink;
  g.font = '600 27px ' + FONT;
  wrapLines(g, e.text, w - 60, 4).forEach((l, k) => g.fillText(l, x + 30, y + 102 + k * 37));
  // 스티커
  g.textAlign = 'center';
  g.font = "42px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
  g.fillText(st.sticker, x + w - 36, y + h - 34);
}
const NOTE_COLORS = ['#fff3a8', '#ffd6e0', '#cdeffd', '#d9f7c9', '#ffe2b8', '#e5dbff'];
let gbClear = false; // 게시판 모델을 불러오면 true → 배경 없이 글씨·쪽지만
function drawGuestbook(list) {
  if (!gbCanvas) return;
  const g = gbCanvas.getContext('2d'), W = gbCanvas.width, H = gbCanvas.height;
  g.clearRect(0, 0, W, H);
  if (!gbClear) {
    g.fillStyle = '#c89b6a';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(120,80,40,0.25)' : 'rgba(255,230,190,0.2)';
      g.fillRect(Math.random() * W, Math.random() * H, 3, 3);
    }
  }
  g.fillStyle = '#5a2e14';
  g.font = '800 50px ' + FONT;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('✍️ 방명록 · 졸업 축하 메시지를 남겨주세요', W / 2, 100); // 위쪽 리본·종 장식 아래로
  const show = list.slice(-150).reverse();
  if (!show.length) {
    g.fillStyle = 'rgba(29,43,83,0.7)';
    g.font = '600 48px ' + FONT;
    g.fillText('아직 메시지가 없어요. 첫 번째 축하를 남겨보세요!', W / 2, H / 2);
  }
  // 쪽지 350×270 (+ 간격). 처음엔 원래 크기, 많아지면 줄여서 모두 보이게
  const nw = 350, nh = 270, top = 140;
  const L = fitGrid(show.length, W - 40, H - top - 20, nw + 34, nh + 30, 1);
  const cellW = (nw + 34) * L.s, cellH = (nh + 30) * L.s, ox = (W - L.cols * cellW) / 2;
  show.forEach((e, i) => {
    const c = i % L.cols, r = Math.floor(i / L.cols);
    g.save();
    g.translate(ox + c * cellW + cellW / 2, top + r * cellH + cellH / 2);
    g.scale(L.s, L.s);
    g.rotate((noteRot(e) * Math.PI) / 180);
    drawNoteCard(g, e, nw, nh);
    g.restore();
  });
  gbTex.needsUpdate = true;
}

// 의자 크기 (캐릭터가 작아서 의자도 작고 낮게)
const CHAIR_S = 0.68;
function buildChairs() {
  const g = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  const frame = mergeGeometries([
    g(0.04, 0.45, 0.04, -0.22, 0.225, 0.2),
    g(0.04, 0.45, 0.04, 0.22, 0.225, 0.2),
    g(0.04, 0.95, 0.04, -0.22, 0.475, -0.22),
    g(0.04, 0.95, 0.04, 0.22, 0.475, -0.22),
  ]);
  const cushion = mergeGeometries([g(0.5, 0.07, 0.48, 0, 0.45, 0), g(0.5, 0.42, 0.06, 0, 0.74, -0.23)]);
  const frameMesh = new THREE.InstancedMesh(frame, mat('#3a3a40', { metalness: 0.4, roughness: 0.5 }), seats.length);
  const cushionMesh = new THREE.InstancedMesh(cushion, new THREE.MeshStandardMaterial({ roughness: 0.85 }), seats.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  const colors = { grad: '#2b4a8b', guest: '#7a2e2e', stage: '#b8862f' };
  seats.forEach((s, i) => {
    q.setFromAxisAngle(up, s.ry);
    M.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(CHAIR_S, CHAIR_S, CHAIR_S));
    frameMesh.setMatrixAt(i, M);
    cushionMesh.setMatrixAt(i, M);
    cushionMesh.setColorAt(i, c.set(colors[s.kind]));
  });
  frameMesh.computeBoundingSphere();
  cushionMesh.computeBoundingSphere();
  hall.add(frameMesh, cushionMesh);
  chairMeshes = [cushionMesh, frameMesh];
}

function verticalText(text, color) {
  return canvasTexture(64, 512, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const chars = [...text.replace(/\s/g, '')];
    const size = Math.min(48, (h - 30) / chars.length);
    g.font = `700 ${size}px ${FONT}`;
    chars.forEach((ch, i) => g.fillText(ch, w / 2, 20 + size / 2 + i * size));
  });
}

function wreath(x, z, from) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  hall.add(grp);
  const legM = mat('#5b4a3a');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.75, 6), legM);
    leg.position.set(Math.sin(a) * 0.16, 0.85, Math.cos(a) * 0.16 - 0.06);
    leg.rotation.set(Math.cos(a) * 0.1, 0, -Math.sin(a) * 0.1);
    grp.add(leg);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 10, 28), mat('#2f6b3a'));
  ring.position.y = 1.8;
  grp.add(ring);
  const fc = ['#ffffff', '#ffd1dc', '#ff8fab', '#ffe066', '#f9f5e7', '#ff6b6b'];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const f = new THREE.Mesh(SPHERE, mat(fc[k % fc.length], { roughness: 0.6 }));
    f.scale.setScalar(rand(0.07, 0.1));
    f.position.set(Math.cos(a) * 0.42 + rand(-0.05, 0.05), 1.8 + Math.sin(a) * 0.42 + rand(-0.05, 0.05), 0.1);
    grp.add(f);
  }
  const ribbons = [
    ['축 졸 업', '#9e1b2c'],
    [from, '#1d2b53'],
  ];
  ribbons.forEach(([t, col], i) => {
    const tex = verticalText(t, col);
    const rb = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 1.2), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    rb.position.set(i ? -0.12 : 0.12, 1.05, 0.14);
    grp.add(rb);
  });
  addCollider(x, z, 0.6, 0.5);
}

function balloons(x, z) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  hall.add(grp);
  const cols = ['#f4c542', '#ffffff', '#1d2b53', '#ff8fab', '#7ec8e3', '#f4c542'];
  const pts = [];
  cols.forEach((c, i) => {
    const b = new THREE.Mesh(SPHERE, mat(c, { roughness: 0.3, metalness: 0.1 }));
    b.scale.set(0.3, 0.36, 0.3);
    const a = (i / cols.length) * Math.PI * 2;
    b.position.set(Math.cos(a) * 0.32, 2.5 + (i % 3) * 0.35, Math.sin(a) * 0.32);
    grp.add(b);
    pts.push(new THREE.Vector3(b.position.x, b.position.y - 0.36, b.position.z), new THREE.Vector3(0, 0.15, 0));
  });
  grp.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#999' })));
  box(grp, [0.2, 0.15, 0.2], [0, 0.075, 0], mat('#d4a73c', { metalness: 0.5 }));
  addCollider(x, z, 0.4, 0.4);
}

function garlands() {
  const pos = [], col = [], line = [];
  const palette = ['#f4c542', '#1d2b53', '#ffffff', '#9e1b2c', '#7ec8e3'].map((c) => new THREE.Color(c));
  for (const z of [-9, -1, 7, 15]) {
    const N = 30;
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = -HX + t * HALL.w, y = 8.8 - 1.5 * Math.sin(Math.PI * t);
      if (i < N) {
        const tn = (i + 1) / N, xn = -HX + tn * HALL.w, yn = 8.8 - 1.5 * Math.sin(Math.PI * tn);
        line.push(new THREE.Vector3(x, y, z), new THREE.Vector3(xn, yn, z));
        const mx = (x + xn) / 2, my = (y + yn) / 2;
        pos.push(mx - 0.28, my, z, mx + 0.28, my, z, mx, my - 0.6, z);
        const c = palette[i % palette.length];
        for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hall.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  hall.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: '#777' })));
}

function sign(x, z, text, color) {
  const tex = canvasTexture(512, 160, (g, w, h) => {
    g.fillStyle = '#fffaf0';
    roundRect(g, 0, 0, w, h, 24);
    g.fill();
    g.fillStyle = color;
    roundRect(g, 10, 10, w - 20, h - 20, 18);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `800 64px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4, w - 40);
  });
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  hall.add(grp);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 8), mat('#888', { metalness: 0.6 }));
  post.position.y = 0.8;
  grp.add(post);
  box(grp, [0.4, 0.04, 0.4], [0, 0.02, 0], mat('#555'));
  for (const ry of [0, Math.PI]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.47), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    b.position.set(0, 1.85, ry ? -0.01 : 0.01);
    b.rotation.y = ry;
    grp.add(b);
  }
  addCollider(x, z, 1.5, 0.2);
}

// 포토존 발판 / 방명록 위치 (나중에 Meshy 모델로 바꿀 자리 — 벽 쪽)
// 구령대 앞 양옆 (정면에서 봤을 때 구령대를 가리지 않게), 둘 다 입구 쪽(+z)을 바라봄
const PHOTO_WALL = { x: -11, z: -14.5 }; // 포토존 벽 (구령대 앞 왼쪽)
const PHOTO_SPOT = { x: PHOTO_WALL.x, z: PHOTO_WALL.z + 1.7 };
const GB_WALL = { x: -15.2, z: 15.3, ry: Math.PI / 2 }; // 방명록 보드 (교문 왼쪽 · 운동장 가운데를 봄)
const GB_SPOT = { x: GB_WALL.x + Math.sin(GB_WALL.ry) * 1.5, z: GB_WALL.z + Math.cos(GB_WALL.ry) * 1.5 };
let gbMesh = null, gbCanvas = null, gbTex = null;

// ---------------------------------------------------------------- ✋ 손에 드는 소품 (문방구)
// 팔은 못 움직이니까 손 위치에 소품을 꽂아 줌. 모양은 간단히 (나중에 Meshy 모델로 바꿀 수 있게)
const SHOP_ITEMS = [
  ['lolly', '🍭', '막대사탕', '알록달록 빙글빙글 왕 막대사탕'],
  ['sparkler', '🎇', '불꽃막대', '타닥타닥 작은 불꽃이 반짝반짝 튀어요'],
  ['balloon', '🎈', '풍선', '걸으면 둥실둥실 뒤따라와요'],
];
// 소품 색깔 8가지 [이름, 색] — 문방구에서 받을 때 랜덤
const ITEM_COLORS = [['빨간', '#ff5a6e'], ['노란', '#ffcf4a'], ['하늘색', '#6ec6ff'], ['초록', '#7fe08a'], ['보라', '#b98cff'], ['분홍', '#ff8fc8'], ['주황', '#ff9a4a'], ['민트', '#5ee0c8']];
const itemColor = (c) => ITEM_COLORS[(((c | 0) % ITEM_COLORS.length) + ITEM_COLORS.length) % ITEM_COLORS.length];
// 막대사탕: 색마다 소용돌이 무늬 따로 (고른 색 + 흰색 + 어울리는 색)
const lollyCache = {};
function lollyMats(c) {
  if (lollyCache[c]) return lollyCache[c];
  const main = itemColor(c)[1], accent = itemColor(c + 3)[1];
  const swirl = canvasTexture(256, 256, (g, w) => {
    const cols = [main, '#ffffff', accent, '#ffffff'];
    for (let i = 0; i < 32; i++) {
      g.fillStyle = cols[i % cols.length];
      g.beginPath();
      g.moveTo(w / 2, w / 2);
      g.arc(w / 2, w / 2, w / 2, (i / 32) * Math.PI * 2, ((i + 1) / 32) * Math.PI * 2 + 0.02);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.lineWidth = 9;
    g.beginPath();
    for (let a = 0; a < Math.PI * 7; a += 0.05) {
      const r = (a / (Math.PI * 7)) * (w / 2 - 6);
      g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r);
    }
    g.stroke();
  });
  return (lollyCache[c] = {
    side: new THREE.MeshStandardMaterial({ color: main, roughness: 0.3, emissive: main, emissiveIntensity: 0.25 }),
    face: new THREE.MeshStandardMaterial({ map: swirl, roughness: 0.25, emissive: '#ffffff', emissiveMap: swirl, emissiveIntensity: 0.35 }),
  });
}
const propCache = {};
function propRes() {
  if (propCache.ready) return propCache;
  Object.assign(propCache, {
    ready: true,
    stickGeo: new THREE.CylinderGeometry(0.007, 0.007, 0.24, 6),
    candyGeo: new THREE.CylinderGeometry(0.075, 0.075, 0.028, 28),
    wireGeo: new THREE.CylinderGeometry(0.0035, 0.0035, 0.34, 5),
    coatGeo: new THREE.CylinderGeometry(0.009, 0.009, 0.24, 6),
    stringGeo: new THREE.CylinderGeometry(0.0025, 0.0025, 0.55, 4),
    knotGeo: new THREE.ConeGeometry(0.02, 0.03, 8),
    stickM: mat('#fffaf0', { roughness: 0.6 }),
    wireM: mat('#9aa3ad', { metalness: 0.7, roughness: 0.35 }),
    coatM: mat('#4a4744', { roughness: 0.9 }),
    stringM: new THREE.MeshBasicMaterial({ color: '#f4f4f4' }),
    balloonM: {},
  });
  return propCache;
}
function balloonMat(color) {
  const P = propRes();
  return (P.balloonM[color] ||= new THREE.MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.05, emissive: color, emissiveIntensity: 0.28 }));
}
// c: 색 번호 (ITEM_COLORS)
function makeProp(item, c = 0) {
  const P = propRes();
  const obj = new THREE.Group();
  const prop = { obj, t: Math.random() * 6, update() {}, dispose() {} };
  if (item === 'lolly') {
    // 손에서 위로 쭉 뻗은 막대 + 빙글빙글 사탕 (바깥쪽으로 살짝 기울여 듦)
    const tilt = new THREE.Group();
    tilt.rotation.set(0.15, 0, 0.28);
    obj.add(tilt);
    const st = new THREE.Mesh(P.stickGeo, P.stickM);
    st.position.y = 0.1;
    const LM = lollyMats(c);
    const candy = new THREE.Mesh(P.candyGeo, [LM.side, LM.face, LM.face]);
    candy.rotation.x = Math.PI / 2;
    candy.position.y = 0.27;
    tilt.add(st, candy);
    prop.update = (dt) => {
      prop.t += dt;
      tilt.rotation.z = 0.28 + Math.sin(prop.t * 2.2) * 0.04;
    };
  } else if (item === 'sparkler') {
    // 철사 막대 (아래 손잡이) + 윗부분 불꽃 약 → 끝에서 작은 불꽃이 타닥타닥
    const tilt = new THREE.Group();
    tilt.rotation.set(0.55, 0, 0.22);
    obj.add(tilt);
    const wire = new THREE.Mesh(P.wireGeo, P.wireM);
    wire.position.y = 0.13;
    const coat = new THREE.Mesh(P.coatGeo, P.coatM);
    coat.position.y = 0.19;
    const tip = new THREE.Object3D();
    tip.position.y = 0.31;
    const sparkC = new THREE.Color(itemColor(c)[1]);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: sparkC.clone().lerp(new THREE.Color('#ffffff'), 0.35), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    glow.scale.setScalar(0.16);
    glow.renderOrder = 13;
    tip.add(glow);
    tilt.add(wire, coat, tip);
    let emit = 0, crackle = 0;
    prop.update = (dt, speed, av) => {
      prop.t += dt;
      glow.scale.setScalar(0.12 + Math.random() * 0.09);
      glow.material.opacity = 0.75 + Math.random() * 0.25;
      tip.getWorldPosition(_v1);
      emit += dt * 110;
      while (emit >= 1) {
        emit--;
        spawnSpark(_v1.x, _v1.y, _v1.z, sparkC);
      }
      // 내 불꽃막대만 아주 작게 타닥타닥 소리
      if (av === me.avatar && (crackle -= dt) <= 0) {
        crackle = rand(0.04, 0.13);
        noiseHit(rand(0.02, 0.045), rand(4200, 7600), 3, rand(0.012, 0.025), 'bandpass');
      }
    };
    prop.dispose = () => glow.material.dispose();
  } else if (item === 'balloon') {
    // 손에서 실이 올라가고 그 끝에 풍선. 걸으면 뒤로 기울고 둥실둥실 흔들림
    const color = itemColor(c)[1];
    const pivot = new THREE.Group();
    obj.add(pivot);
    const str = new THREE.Mesh(P.stringGeo, P.stringM);
    str.position.y = 0.275;
    const knot = new THREE.Mesh(P.knotGeo, balloonMat(color));
    knot.position.y = 0.56;
    const ball = new THREE.Mesh(SPHERE, balloonMat(color));
    ball.scale.set(0.15, 0.18, 0.15);
    ball.position.y = 0.73;
    pivot.add(str, knot, ball);
    let lean = 0;
    prop.update = (dt, speed) => {
      prop.t += dt;
      const target = -0.45 * Math.min(1, (speed || 0) / WALK);
      lean += (target - lean) * (1 - Math.exp(-2.5 * dt)); // 천천히 따라오게
      pivot.rotation.x = lean + Math.sin(prop.t * 1.7) * 0.05;
      pivot.rotation.z = 0.12 + Math.sin(prop.t * 1.2 + 1) * 0.07;
      ball.rotation.y = Math.sin(prop.t * 0.8) * 0.4;
    };
  }
  return prop;
}

// 불꽃막대 불티: 모든 불꽃막대가 함께 쓰는 입자 하나 (가볍게)
const SPARK_N = 900;
let sparkPts = null, sparkHead = 0;
const sparkVel = new Float32Array(SPARK_N * 3), sparkLife = new Float32Array(SPARK_N), sparkMax = new Float32Array(SPARK_N), sparkBase = new Float32Array(SPARK_N * 3).fill(1);
const _sparkGold = new THREE.Color('#ffb347');
function spawnSpark(x, y, z, color = _sparkGold) {
  if (!sparkPts) {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(SPARK_N * 3).fill(-999), c = new Float32Array(SPARK_N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    sparkPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.03, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sparkPts.frustumCulled = false;
    sparkPts.renderOrder = 13;
    scene.add(sparkPts);
  }
  const i = sparkHead;
  sparkHead = (sparkHead + 1) % SPARK_N;
  const pos = sparkPts.geometry.attributes.position.array;
  pos[i * 3] = x;
  pos[i * 3 + 1] = y;
  pos[i * 3 + 2] = z;
  // 사방으로 짧게 튀는 불티
  const th = Math.random() * Math.PI * 2, ph = Math.acos(rand(-0.6, 1)), sp = rand(0.5, 1.5);
  sparkVel[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
  sparkVel[i * 3 + 1] = Math.cos(ph) * sp;
  sparkVel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
  sparkLife[i] = sparkMax[i] = rand(0.18, 0.42);
  sparkBase[i * 3] = color.r;
  sparkBase[i * 3 + 1] = color.g;
  sparkBase[i * 3 + 2] = color.b;
}
function updateSparks(dt) {
  if (!sparkPts) return;
  const pos = sparkPts.geometry.attributes.position.array, col = sparkPts.geometry.attributes.color.array;
  for (let i = 0; i < SPARK_N; i++) {
    if (sparkLife[i] <= 0) continue;
    sparkLife[i] -= dt;
    if (sparkLife[i] <= 0) {
      pos[i * 3 + 1] = -999;
      continue;
    }
    sparkVel[i * 3 + 1] -= 2.2 * dt;
    pos[i * 3] += sparkVel[i * 3] * dt;
    pos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
    pos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
    const k = sparkLife[i] / sparkMax[i], wv = 0.8 * k * k, cv = 0.25 + 0.9 * k; // 흰빛 → 고른 색으로 사그라듦
    col[i * 3] = sparkBase[i * 3] * cv + wv;
    col[i * 3 + 1] = sparkBase[i * 3 + 1] * cv + wv;
    col[i * 3 + 2] = sparkBase[i * 3 + 2] * cv + wv;
  }
  sparkPts.geometry.attributes.position.needsUpdate = true;
  sparkPts.geometry.attributes.color.needsUpdate = true;
}

// ---------------------------------------------------------------- 🎪 축제 부스들
// 소원 풍등 · 학사모 던지기 · 시상대 · 타임캡슐 · 추억 저장소 · 문방구
// (모양은 간단히 — 나중에 Meshy 모델로 바꿀 수 있게 위치만 잡아 둠)
const BOOTHS = []; // { key, title, x, z, r, prompt, act }
let boothMeshes = [];
function floorMark(x, z, emoji, text, color, size = 1.4) {
  const tex = canvasTexture(512, 512, (g, w) => {
    g.strokeStyle = color;
    g.lineWidth = 22;
    g.setLineDash([40, 22]);
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2 - 20, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(29,43,83,0.55)';
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2 - 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = "110px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
    g.fillText(emoji, w / 2, w / 2 - 60);
    g.font = '800 52px ' + FONT;
    g.fillText(text, w / 2, w / 2 + 70, w - 90);
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(x, 0.015, z);
  hall.add(disc);
  return disc;
}
function signTex(text, color) {
  return canvasTexture(768, 200, (g, w, h) => {
    g.fillStyle = '#fffaf0';
    roundRect(g, 0, 0, w, h, 36);
    g.fill();
    g.fillStyle = color;
    roundRect(g, 10, 10, w - 20, h - 20, 28);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '800 78px ' + FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4, w - 40);
  });
}
// 노점 부스: 앞쪽(로컬 +z)으로 손님이 옴. ry로 방향 지정
function stall(o) {
  const grp = new THREE.Group();
  grp.position.set(o.x, 0, o.z);
  grp.rotation.y = o.ry;
  hall.add(grp);
  const cream = mat('#f6e9cf', { roughness: 0.8 });
  const colM = mat(o.color, { roughness: 0.6 });
  const white = mat('#ffffff', { roughness: 0.6 });
  const parts = [];
  parts.push(box(grp, [2.4, 0.85, 0.8], [0, 0.425, 0], cream));
  parts.push(box(grp, [2.5, 0.07, 0.9], [0, 0.88, 0.02], colM));
  box(grp, [2.42, 0.22, 0.02], [0, 0.6, 0.41], colM);
  box(grp, [2.4, 1.7, 0.06], [0, 1.7, -0.4], cream);
  for (const [px, pz] of [[-1.17, -0.38], [1.17, -0.38], [-1.17, 0.38], [1.17, 0.38]]) box(grp, [0.08, 2.5, 0.08], [px, 1.25, pz], mat('#8a5a3a'));
  for (let i = 0; i < 8; i++) {
    const st = box(grp, [0.32, 0.05, 1.3], [-1.12 + i * 0.32, 2.5, 0.22], i % 2 ? white : colM);
    st.rotation.x = 0.22;
  }
  const sn = box(grp, [2.62, 0.07, 1.26], [0, 2.56, 0.2], snowM);
  sn.rotation.x = 0.22;
  const tex = signTex(o.title, o.color);
  for (const back of [false, true]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.6), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    s.position.set(0, 3.08, back ? 0.18 : 0.22);
    if (back) s.rotation.y = Math.PI;
    grp.add(s);
    parts.push(s);
  }
  grp.updateMatrixWorld(true);
  if (!o.noBulbs)
    for (let i = 0; i <= 10; i++) {
      const v = grp.localToWorld(new THREE.Vector3(-1.2 + i * 0.24, 2.3 - (i % 2) * 0.05, 0.86));
      addBulb(v.x, v.y, v.z);
    }
  parts.forEach((p) => (p.userData.boothKey = o.key));
  boothMeshes.push(...parts);
  const front = grp.localToWorld(new THREE.Vector3(0, 0, o.front || 1.55));
  floorMark(front.x, front.z, o.emoji, o.markText, o.color);
  const side = Math.abs(Math.sin(o.ry)) > 0.5;
  const [cw, cd] = o.size || [2.6, 1.0];
  addCollider(o.x, o.z, side ? cd : cw, side ? cw : cd);
  BOOTHS.push({ key: o.key, title: o.title, x: front.x, z: front.z, r: 1.4, prompt: o.prompt, act: o.act });
  return grp;
}
function boothAt() {
  if (!me.joined || me.sitting != null) return null;
  let best = null, bd = Infinity;
  for (const b of BOOTHS) {
    const d = Math.hypot(me.x - b.x, me.z - b.z);
    if (d < b.r && d < bd) (bd = d), (best = b);
  }
  return best;
}
function nearBooth() {
  return boothAt()?.key === 'lantern';
}

// 시상대 블록 (높이는 rawHeight에서도 사용)
// 시상대에 올라가면 랜덤으로 받는 칭호 (이름 위에 달고 다님 · 다시 올라가면 다른 상)
const AWARD_TITLES = ['급식 클리어상', '웃음 제조기상', '친절 대마왕상', '쉬는 시간 축구왕상', '미래의 대통령상', '분위기 메이커상', '독서왕상', '청소 달인상', '장기자랑 스타상', '최고의 짝꿍상', '발표왕상', '그림 천재상', '댄스 신동상', '인사성 최고상', '아이디어 뱅크상', '우정 부자상', '지각 제로상', '햇살 미소상', '노래 요정상', '수학 천재상', '배려왕상', '줄넘기 달인상', '받아쓰기 백점상', '정리정돈상', '응원 단장상', '개그 장인상', '우주 최강 귀요미상', '다정다감상', '꿈나무상', '용감한 도전상'];
// 금색 별 + 가운데 '상' (시상대 패 · 뒤쪽 큰 별에 씀)
let awardStarTex = null;
function starTexture() {
  if (awardStarTex) return awardStarTex;
  awardStarTex = canvasTexture(256, 256, (g, w) => {
    const star = (r1, r2) => {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? r2 : r1;
        g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + 8 + Math.sin(a) * r);
      }
      g.closePath();
    };
    star(122, 52);
    g.fillStyle = '#fffaf0';
    g.fill();
    star(108, 45);
    const grd = g.createLinearGradient(0, 0, 0, w);
    grd.addColorStop(0, '#ffe7a0');
    grd.addColorStop(1, '#e0a52c');
    g.fillStyle = grd;
    g.fill();
    g.fillStyle = '#9e1b2c';
    g.font = `800 78px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('상', w / 2, w / 2 + 16);
  });
  return awardStarTex;
}

function buildBooths() {
  // 🏮 소원 풍등
  // 모델 원본: 가로 1.67 · 높이 1.903 · 깊이 0.91 · 바닥 y = -0.952 · 앞면 +z (간판 '소원 풍등' · 매달린 풍등 · 진열 풍등 포함)
  const LAN_S = 3.2 / 1.903; // 높이 3.2m (가로 약 2.8m)
  const lanternStall = stall({ key: 'lantern', x: -12.5, z: -0.5, ry: Math.PI / 2, title: '🏮 소원 풍등', color: '#e8742c', emoji: '🏮', markText: '풍등 날리기', prompt: '🏮 소원 풍등 날리기', act: () => openBalloon(), noBulbs: true, front: 1.7, size: [2.9, 1.6] });
  // 매달린 풍등 3개 · 진열대 위 종이 풍등 3개가 은은하게 빛나게 (모델 그림 자리에 맞춤)
  lanternStall.updateMatrixWorld(true);
  [[290, 520, '#ff9ec4'], [440, 510, '#ffc25c'], [600, 525, '#ff9a6b'], [292, 660, '#fff1c9'], [435, 660, '#fff1c9'], [578, 660, '#fff1c9']].forEach(([px, py, c]) => {
    const v = lanternStall.localToWorld(new THREE.Vector3(px * 0.002 - 0.9, 1 - py * 0.002 + 0.952, 0.12).multiplyScalar(LAN_S));
    addBulb(v.x, v.y, v.z, c);
  });
  gltfLoader()
    .loadAsync('./models/lanternshop.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(LAN_S);
      m.position.y = 0.952 * LAN_S;
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
        o.userData.boothKey = 'lantern';
        boothMeshes.push(o);
      });
      // 임시 모양(나무 가판대) 치우고 모델로 바꾸기
      boothMeshes = boothMeshes.filter((b) => !lanternStall.children.includes(b));
      lanternStall.clear();
      lanternStall.add(m);
    })
    .catch((e) => console.warn('풍등 가게 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));

  // 🕰️ 타임캡슐
  // 모델 원본: 가로 1.746 · 높이 1.903 · 깊이 0.84 · 바닥 y = -0.952 · 앞면 +z (간판 '타임캡슐' · 캡슐 · 편지봉투 · 리본 포함)
  const CAPS_S = 3.2 / 1.903; // 높이 3.2m (가로 약 2.9m)
  const cap = stall({ key: 'capsule', x: -12.5, z: 9, ry: Math.PI / 2, title: '🕰️ 타임캡슐', color: '#2f7fbf', emoji: '🕰️', markText: '미래의 나에게', prompt: '🕰️ 타임캡슐에 편지 묻기 · 열어보기', act: () => openCapsule(), noBulbs: true, front: 1.6, size: [3.0, 1.5] });
  // 처마 밑 전구줄 (모델 그림의 전구 자리에 맞춰 반짝이게)
  cap.updateMatrixWorld(true);
  [[200, 388], [258, 398], [322, 393], [378, 380], [500, 380], [558, 398], [632, 400], [698, 388]].forEach(([px, py]) => {
    const v = cap.localToWorld(new THREE.Vector3(px * 0.002 - 0.9, 1 - py * 0.002 + 0.952, 0.2).multiplyScalar(CAPS_S));
    addBulb(v.x, v.y, v.z, '#ffe9a8');
  });
  gltfLoader()
    .loadAsync('./models/capsule.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(CAPS_S);
      m.position.y = 0.952 * CAPS_S;
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
        o.userData.boothKey = 'capsule';
        boothMeshes.push(o);
      });
      // 임시 모양(나무 가판대 · 은색 캡슐) 치우고 모델로 바꾸기
      boothMeshes = boothMeshes.filter((b) => !cap.children.includes(b));
      cap.clear();
      cap.add(m);
    })
    .catch((e) => console.warn('타임캡슐 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.8, 18), mat('#c9d2de', { metalness: 0.7, roughness: 0.3 }));
  body.rotation.z = Math.PI / 2;
  body.position.set(0.3, 1.15, 0);
  cap.add(body);
  for (const s of [-1, 1]) {
    const end = new THREE.Mesh(SPHERE, mat('#c9d2de', { metalness: 0.7, roughness: 0.3 }));
    end.scale.setScalar(0.22);
    end.position.set(0.3 + s * 0.4, 1.15, 0);
    cap.add(end);
  }
  const mound = new THREE.Mesh(SPHERE, mat('#8a6a4a', { roughness: 1 }));
  mound.scale.set(0.7, 0.25, 0.5);
  mound.position.set(-12.5, 0, 11.3);
  hall.add(mound);

  // 🎨 추억 저장소 (그림판으로 추억 그리기) — 옆에 갤러리판 (buildGallery)
  // 모델 원본: 가로 1.903 · 높이 1.818 · 깊이 0.78 · 바닥 y = -0.908 · 앞면 +z (간판 '추억 저장소' · 이젤 · 팔레트 · 사진줄 포함)
  const MEM_S = 3.1 / 1.818; // 높이 3.1m (가로 약 3.2m)
  const ga = stall({ key: 'memory', x: 12.5, z: 9, ry: -Math.PI / 2, title: '🎨 추억 저장소', color: '#7b4dd6', emoji: '🎨', markText: '추억 그리기', prompt: '🎨 추억 그림 그리기 · 고치기', act: () => openDraw(), noBulbs: true, front: 1.6, size: [3.3, 1.4] });
  // 처마 밑 전구줄 (모델 그림의 전구 자리에 맞춰 반짝이게)
  ga.updateMatrixWorld(true);
  [[262, 348], [350, 365], [418, 362], [482, 348], [536, 357], [594, 370], [660, 365], [722, 348]].forEach(([px, py]) => {
    const v = ga.localToWorld(new THREE.Vector3(px * 0.002 - 0.952, 0.91 - py * 0.002 + 0.908, 0.25).multiplyScalar(MEM_S));
    addBulb(v.x, v.y, v.z, '#ffe9a8');
  });
  gltfLoader()
    .loadAsync('./models/memory.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(MEM_S);
      m.position.y = 0.908 * MEM_S;
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
        o.userData.boothKey = 'memory';
        boothMeshes.push(o);
      });
      // 임시 모양(나무 가판대 · 이젤 소품) 치우고 모델로 바꾸기
      boothMeshes = boothMeshes.filter((b) => !ga.children.includes(b));
      ga.clear();
      ga.add(m);
    })
    .catch((e) => console.warn('추억 저장소 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
  // 진열대 위 작은 이젤 + 팔레트 + 크레파스 통
  const easelWood = mat('#8a5a3a', { roughness: 0.7 });
  for (const sx of [-0.18, 0.18]) {
    const leg = box(ga, [0.04, 0.9, 0.04], [sx - 0.45, 1.32, 0.05], easelWood);
    leg.rotation.z = sx > 0 ? -0.12 : 0.12;
  }
  box(ga, [0.5, 0.38, 0.03], [-0.45, 1.45, 0.1], mat('#fffdf6'));
  const doodle = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshBasicMaterial({ map: canvasTexture(128, 96, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.font = "64px 'Segoe UI Emoji','Apple Color Emoji',sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🏫', w / 2, h / 2 + 4); }), toneMapped: false }));
  doodle.position.set(-0.45, 1.45, 0.12);
  ga.add(doodle);
  const pal = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 20), mat('#e8c897'));
  pal.position.set(0.35, 0.93, 0.15);
  ga.add(pal);
  ['#e04a5a', '#f4c542', '#2f7fbf', '#3a9a5b', '#7b4dd6'].forEach((c, i) => {
    const d = new THREE.Mesh(SPHERE, mat(c, { roughness: 0.4 }));
    d.scale.set(0.035, 0.015, 0.035);
    d.position.set(0.35 + Math.cos(i * 1.2) * 0.12, 0.95, 0.15 + Math.sin(i * 1.2) * 0.12);
    ga.add(d);
  });
  const crayonCup = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.16, 14), mat('#2f7fbf'));
  crayonCup.position.set(0.8, 1.0, 0.05);
  ga.add(crayonCup);

  // 🍭 문방구 — 막대사탕 · 불꽃막대 · 풍선을 골라 손에 들고 다니기
  // 모델 원본: 가로 1.81 · 높이 1.903 · 깊이 0.98 · 바닥 y = -0.952 · 앞면 +z (간판 '문방구' · 사탕병 · 색연필 · 풍선은 모델에 포함)
  const SHOP_S = 3.2 / 1.903; // 높이 3.2m (가로 약 3m)
  const shop = stall({ key: 'shop', x: 8.6, z: 18.6, ry: -Math.PI / 2, title: '🍭 문방구', color: '#23a08a', emoji: '🍭', markText: '소품 고르기', prompt: '🍭 문방구에서 손에 들 소품 고르기', act: () => openShop(), noBulbs: true, front: 1.7, size: [3.1, 1.7] });
  // 처마 밑 전구줄 (모델 그림의 전구 자리에 맞춰 반짝이게)
  shop.updateMatrixWorld(true);
  [[118, 370], [180, 400], [240, 400], [302, 395], [358, 372], [418, 395], [484, 403], [552, 395], [622, 370]].forEach(([px, py]) => {
    const v = shop.localToWorld(new THREE.Vector3((px / 950) * 1.9 - 0.95, 0.96 - (py / 960) * 1.92 + 0.952, 0.42).multiplyScalar(SHOP_S));
    addBulb(v.x, v.y, v.z, '#ffe9a8');
  });
  gltfLoader()
    .loadAsync('./models/shop.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(SHOP_S);
      m.position.y = 0.952 * SHOP_S;
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
        o.userData.boothKey = 'shop';
        boothMeshes.push(o);
      });
      // 임시 모양(나무 가판대 · 진열 소품) 치우고 모델로 바꾸기
      boothMeshes = boothMeshes.filter((b) => !shop.children.includes(b));
      shop.clear();
      shop.add(m);
    })
    .catch((e) => console.warn('문방구 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.22, 16), new THREE.MeshStandardMaterial({ color: '#dff4ff', transparent: true, opacity: 0.45, roughness: 0.1 }));
  cup.position.set(-0.75, 1.03, 0.05);
  shop.add(cup);
  for (let i = 0; i < 5; i++) {
    const l = makeProp('lolly', i * 3).obj;
    l.position.set(-0.75 + (i - 2) * 0.05, 0.98, 0.05 + (i % 2) * 0.04);
    l.rotation.z = (i - 2) * 0.2 - 0.28;
    l.scale.setScalar(0.9);
    shop.add(l);
  }
  const sbox = box(shop, [0.4, 0.14, 0.24], [0.05, 0.99, 0.05], mat('#e04a5a', { roughness: 0.7 }));
  sbox.rotation.y = 0.15;
  for (let i = 0; i < 6; i++) {
    const s = makeProp('sparkler').obj;
    s.children[0].rotation.set(0, 0, 0);
    s.children[0].children[2].clear(); // 진열용은 불을 안 붙임
    s.position.set(-0.08 + i * 0.05, 0.92, 0.05);
    s.rotation.z = (i - 2.5) * 0.08;
    shop.add(s);
  }
  for (let i = 0; i < 4; i++) {
    const b = makeProp('balloon', i * 2 + 1).obj;
    b.position.set(0.85, 0.92, 0.05);
    b.children[0].rotation.set(rand(-0.15, 0.15), 0, (i - 1.5) * 0.22);
    shop.add(b);
  }

  // 🎁 트리 밑 선물 더미 — E를 누르면 따뜻한 말 쪽지 뽑기
  const GIFT_COLS = [['#e04a5a', '#f4d35e'], ['#2f7fbf', '#ffffff'], ['#3a9a5b', '#ff8f8f'], ['#f4c542', '#c0392b'], ['#c084fc', '#ffffff'], ['#ff8fab', '#ffffff'], ['#ffffff', '#e04a5a']];
  // 트리를 빙 둘러 세 겹으로 (안쪽 · 가운데 · 바깥쪽) 풍성하게 30개
  const GIFT_RINGS = [[1.5, 8], [1.95, 10], [2.45, 12]];
  const giftSpots = [];
  GIFT_RINGS.forEach(([r, n], ri) => { for (let k = 0; k < n; k++) giftSpots.push([((k + (ri % 2) * 0.5) / n) * Math.PI * 2, r]); });
  for (let i = 0; i < giftSpots.length; i++) {
    const a = giftSpots[i][0] + rand(-0.12, 0.12), r = giftSpots[i][1] + rand(-0.12, 0.12), s = rand(0.26, 0.48);
    const [bc, rc] = GIFT_COLS[i % GIFT_COLS.length];
    const g = new THREE.Group();
    g.position.set(Math.cos(a) * r, 0, 1 + Math.sin(a) * r);
    g.rotation.y = rand(0, Math.PI);
    hall.add(g);
    const body = box(g, [s, s * 0.8, s], [0, s * 0.4, 0], mat(bc, { roughness: 0.5 }));
    box(g, [s + 0.01, s * 0.8 + 0.01, s * 0.16], [0, s * 0.4, 0], mat(rc, { roughness: 0.4 }));
    box(g, [s * 0.16, s * 0.8 + 0.01, s + 0.01], [0, s * 0.4, 0], mat(rc, { roughness: 0.4 }));
    for (const sd of [-1, 1]) {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(s * 0.16, s * 0.05, 6, 12), mat(rc));
      bow.position.set(sd * s * 0.12, s * 0.86, 0);
      bow.rotation.set(0, Math.PI / 2, sd * 0.6);
      g.add(bow);
    }
    body.userData.boothKey = 'gift';
    boothMeshes.push(body);
    giftBoxes.push(g);
    // 작은 상자는 큰 상자 위에 하나씩 더 쌓기
    if (i % 3 === 0) {
      const t = new THREE.Group();
      t.position.set(rand(-0.05, 0.05), s * 0.8, rand(-0.05, 0.05));
      t.rotation.y = rand(0, Math.PI);
      g.add(t);
      const s2 = s * 0.6, [bc2, rc2] = GIFT_COLS[(i + 3) % GIFT_COLS.length];
      box(t, [s2, s2 * 0.8, s2], [0, s2 * 0.4, 0], mat(bc2, { roughness: 0.5 }));
      box(t, [s2 + 0.01, s2 * 0.8 + 0.01, s2 * 0.16], [0, s2 * 0.4, 0], mat(rc2));
      box(t, [s2 * 0.16, s2 * 0.8 + 0.01, s2 + 0.01], [0, s2 * 0.4, 0], mat(rc2));
    }
  }
  addCollider(0, 1, 5.2, 5.2); // 바깥쪽 선물까지 (사람이 상자 사이로 들어가지 않게)
  BOOTHS.push({ key: 'gift', title: '트리 밑 선물', x: 0, z: 1, r: 3.6, prompt: '🎁 트리 밑 선물 하나 열어보기', act: () => openGift() });

  // 🎓 학사모 던지기 광장 (트리 왼쪽 원형 마당)
  const CAP = { x: -6.8, z: 16.4 }; // 교문 왼쪽 (한 바퀴의 마지막)
  const ringTex = canvasTexture(512, 512, (g, w) => {
    g.strokeStyle = '#f3d27a';
    g.lineWidth = 16;
    g.setLineDash([36, 20]);
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2 - 12, 0, Math.PI * 2);
    g.stroke();
  });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(CAP.x, 0.014, CAP.z);
  hall.add(ring);
  floorMark(CAP.x, CAP.z, '🎓', '학사모 던지기', '#f3d27a', 1.5);
  sign(CAP.x - 2.7, CAP.z - 0.8, '🎓 학사모 던지기', '#1d2b53');
  BOOTHS.push({ key: 'cap', title: '학사모 던지기', x: CAP.x, z: CAP.z, r: 2.2, prompt: '🎓 학사모 던지기! (다 같이 던지면 더 멋져요)', act: () => doEmote('cap') });

  // 🏆 시상대 (트리 오른쪽) — 별 '상' 단상. 올라가면 랜덤 칭호를 받아 이름 위에 달고 다님
  const AB = AWARD_BLOCKS[0], aR = AB.w / 2;
  // 모델을 불러오기 전까지 보이는 임시 모양
  const oldAw = new THREE.Group();
  hall.add(oldAw);
  const awRed = mat('#b3263a', { roughness: 0.5 }), awGold = mat('#e8c25a', { metalness: 0.5, roughness: 0.35 });
  const awBody = new THREE.Mesh(new THREE.CylinderGeometry(aR, aR * 1.04, AB.h - 0.06, 8), awRed);
  awBody.rotation.y = Math.PI / 8; // 팔각형 면이 정면(앞 · 옆)을 보게
  awBody.position.set(AB.x, (AB.h - 0.06) / 2, AB.z);
  oldAw.add(awBody);
  const awTop = new THREE.Mesh(new THREE.CylinderGeometry(aR + 0.03, aR + 0.03, 0.06, 8), awGold);
  awTop.rotation.y = Math.PI / 8;
  awTop.position.set(AB.x, AB.h - 0.03, AB.z);
  oldAw.add(awTop);
  const awSnow = new THREE.Mesh(new THREE.CylinderGeometry(aR - 0.05, aR - 0.05, 0.02, 8), snowM);
  awSnow.rotation.y = Math.PI / 8;
  awSnow.position.set(AB.x, AB.h + 0.005, AB.z);
  oldAw.add(awSnow);
  // 네 면에 별 '상' 패
  const awFace = aR * Math.cos(Math.PI / 8) * 1.04 + 0.012;
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: starTexture(), transparent: true, alphaTest: 0.05, toneMapped: false }));
    p.position.set(AB.x + Math.sin(a) * awFace, (AB.h - 0.06) / 2, AB.z + Math.cos(a) * awFace);
    p.rotation.y = a;
    oldAw.add(p);
  }
  // 뒤쪽 큰 별 (막대 위, 앞뒤 양면) + 반짝이 전구
  const awPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 8), awGold);
  awPole.position.set(AB.x - aR - 0.35, 1.1, AB.z);
  oldAw.add(awPole);
  for (const side of [1, -1]) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: starTexture(), transparent: true, alphaTest: 0.05, toneMapped: false }));
    st.position.set(AB.x - aR - 0.35 + side * -0.01, 2.45, AB.z);
    st.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    oldAw.add(st);
  }
  // Meshy 모델 원본: 높이 1.904 · 바닥 y = -0.952 · 단 윗면 y = -0.704 · 단 가운데 x = 0.093 · 별 막대 x = -0.35 (별이 +z를 봄)
  // → 90° 돌려서 별이 정면(+x, 처음 들어오는 쪽)을 보게, 막대는 단 옆(+z)에
  const AW_S = AB.h / 0.248; // 단 높이를 발판 높이(0.42m)에 맞춤
  const starPos = new THREE.Vector3(AB.x - 0.08, (0.672 + 0.952) * AW_S, AB.z - (0.093 + 0.35) * AW_S); // 별은 운동장 가운데 쪽(-x)을 봄
  addBulb(starPos.x, starPos.y, starPos.z, '#ffd27a');
  addCollider(AB.x, starPos.z, 0.2, 0.2);
  gltfLoader()
    .loadAsync('./models/award.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(AW_S);
      m.rotation.y = -Math.PI / 2;
      m.position.set(AB.x, 0.952 * AW_S, AB.z - 0.093 * AW_S);
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.25;
        mt.needsUpdate = true;
      });
      hall.add(m);
      hall.remove(oldAw);
    })
    .catch((e) => console.warn('시상대 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
}

// ---------------------------------------------------------------- 🎓 학사모 던지기}

// ---------------------------------------------------------------- 🎓 학사모 던지기
const caps = [];
const capGeo = mergeGeometries([new THREE.BoxGeometry(0.3, 0.02, 0.3), new THREE.CylinderGeometry(0.1, 0.11, 0.08, 14).translate(0, -0.05, 0)]);
let tossTimes = [];
const capBursts = [];
// 별 모양 반짝이 (가운데 하얗게 빛나는 다섯 꼭지 별)
const capStarTex = canvasTexture(64, 64, (g, w) => {
  const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.25)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, w);
  g.fillStyle = '#ffffff';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 7 : 22;
    g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
});
const capRingTex = canvasTexture(128, 128, (g, w) => {
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 7;
  g.shadowColor = '#fff';
  g.shadowBlur = 12;
  g.beginPath();
  g.arc(w / 2, w / 2, w / 2 - 14, 0, Math.PI * 2);
  g.stroke();
});
const CAP_STAR_COLS = ['#ffd84a', '#fff6d0', '#9fd8ff', '#ffb3d9', '#ffe08a'];
// 가까이 있을 때만 크게 들리게
function capVol(pos) {
  return clamp(1 - listenerDist(pos) / 22, 0, 1);
}
function capBurst(pos) {
  const N = 70, arr = new Float32Array(N * 3), col = new Float32Array(N * 3), vel = [];
  for (let i = 0; i < N; i++) {
    arr.set([pos.x, pos.y, pos.z], i * 3);
    const u = rand(-0.6, 1), a = rand(0, Math.PI * 2), r = Math.sqrt(1 - u * u), sp = rand(1.6, 3.2);
    vel.push(Math.cos(a) * r * sp, u * sp, Math.sin(a) * r * sp);
    const c = new THREE.Color(CAP_STAR_COLS[i % CAP_STAR_COLS.length]);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: capStarTex, size: 0.22, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false;
  scene.add(pts);
  const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: capRingTex, color: '#ffe9a8', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.position.copy(pos);
  scene.add(ring);
  capBursts.push({ pts, vel, ring, t: 0 });
  // 팡! + 맑게 올라가는 종소리
  const v = capVol(pos);
  if (v > 0) {
    noiseHit(0.16 * v, 1600, 0.9, 0.09);
    tone(270, 0.05 * v, 0.18, 0, 'sine', 90);
    [1568, 1976, 2349, 3136].forEach((f, i) => tone(f, 0.05 * v, 0.7, 0.05 + i * 0.06, 'triangle'));
    for (let k = 0; k < 6; k++) noiseHit(0.025 * v, rand(5000, 8000), 3, 0.03, 'bandpass', 0.25 + k * 0.08);
  }
}
function updateCapBursts(dt) {
  for (let i = capBursts.length - 1; i >= 0; i--) {
    const b = capBursts[i];
    b.t += dt;
    const a = b.pts.geometry.attributes.position.array, drag = Math.exp(-2.2 * dt);
    for (let j = 0; j < b.vel.length; j += 3) {
      b.vel[j] *= drag;
      b.vel[j + 1] = b.vel[j + 1] * drag - 1.2 * dt;
      b.vel[j + 2] *= drag;
      a[j] += b.vel[j] * dt;
      a[j + 1] += b.vel[j + 1] * dt;
      a[j + 2] += b.vel[j + 2] * dt;
    }
    b.pts.geometry.attributes.position.needsUpdate = true;
    const life = b.t / 1.6;
    b.pts.material.opacity = Math.max(0, 1 - life * life) * (life > 0.35 ? 0.55 + Math.random() * 0.45 : 1); // 끝으로 갈수록 반짝반짝
    b.pts.material.size = 0.22 * (1 - life * 0.4);
    const rk = Math.min(1, b.t / 0.5);
    b.ring.scale.setScalar(0.3 + rk * 2.4);
    b.ring.material.opacity = 1 - rk;
    if (b.t > 1.6) {
      scene.remove(b.pts, b.ring);
      b.pts.geometry.dispose();
      b.pts.material.dispose();
      b.ring.material.dispose();
      capBursts.splice(i, 1);
    }
  }
}
function tossCap(avatar) {
  const p = avatar.root.position;
  const g = new THREE.Group();
  g.add(new THREE.Mesh(capGeo, mat('#1b1b22', { roughness: 0.6 })));
  const tassel = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.02), mat('#f4c542'));
  tassel.position.set(0.13, -0.05, 0.13);
  g.add(tassel);
  g.position.set(p.x, p.y + (avatar.height || 1) + 0.1, p.z);
  scene.add(g);
  caps.push({ g, vx: rand(-0.5, 0.5), vy: rand(5.2, 6.2), vz: rand(-0.5, 0.5), spin: rand(5, 9), t: 0, landed: 0, peak: false, trail: 0 });
  // 휘익~ (위로 휙 올라가는 바람 소리)
  const v = capVol(g.position);
  if (v > 0) {
    tone(420, 0.04 * v, 0.4, 0, 'sine', 1300);
    noiseHit(0.07 * v, 1800, 0.7, 0.35, 'bandpass');
  }
  const now = performance.now();
  tossTimes = tossTimes.filter((t) => now - t < 2500);
  tossTimes.push(now);
  if (tossTimes.length === 3) toast('🎓 다 같이 학사모 던지기! 축하해요!');
}
function updateCaps(dt) {
  updateCapBursts(dt);
  for (let i = caps.length - 1; i >= 0; i--) {
    const c = caps[i];
    c.t += dt;
    if (!c.landed) {
      c.vy -= 9 * dt;
      c.g.position.x += c.vx * dt;
      c.g.position.y += c.vy * dt;
      c.g.position.z += c.vz * dt;
      c.g.rotation.y += c.spin * dt;
      c.g.rotation.x = Math.sin(c.t * 6) * 0.4;
      // 올라가는 동안 금빛 반짝이 꼬리
      if (!c.peak) {
        c.trail += dt * 90;
        while (c.trail >= 1) {
          c.trail--;
          spawnSpark(c.g.position.x, c.g.position.y - 0.05, c.g.position.z);
        }
      }
      if (!c.peak && c.vy < 0) {
        c.peak = true;
        capBurst(c.g.position);
      }
      const gy = groundHeight(c.g.position.x, c.g.position.z) + 0.06;
      if (c.vy < 0 && c.g.position.y <= gy) {
        c.g.position.y = gy;
        c.g.rotation.x = 0;
        c.landed = c.t;
        // 눈 위에 폭 떨어짐
        spawnPuff(c.g.position.x, gy + 0.05, c.g.position.z, 12);
        const v = capVol(c.g.position);
        if (v > 0) noiseHit(0.08 * v, 520, 1, 0.12);
      }
    } else if (c.t - c.landed > 2.5) {
      scene.remove(c.g);
      caps.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- 🎆 불꽃놀이
const fireworks = [];
const fwFlash = new THREE.PointLight('#ffffff', 0, 45, 1.4);
fwFlash.position.set(0, 16, -15);
scene.add(fwFlash);
// 불꽃 종류 (실제 불꽃축제처럼 크게 · 천천히 · 고급스럽게)
//  chrys 국화: 크게 둥글게 퍼지다가 끝에서 색이 바뀜 · pistil 심국화: 안쪽에 다른 색 심
//  kamuro 금빛 버들: 금색 불티가 천천히 흘러내리며 반짝 · ring 이중 고리 · palm 야자수: 굵은 줄기 몇 가닥
//  glitter 반짝이: 피날레용 잘게 반짝이는 은빛
const FW_PALETTE = [['#ffd27a', '#fff6e0'], ['#ff5a5a', '#ffd27a'], ['#6ec6ff', '#ffffff'], ['#8dff9a', '#ffd27a'], ['#ff7ad9', '#ffffff'], ['#b08cff', '#ffd27a'], ['#ffb347', '#ff6b6b']];
const FWK = {
  chrys: { n: 420, sp: [9, 11], dur: 5.4, size: 1.05, g: 1.0, drag: 0.95, shift: true },
  pistil: { n: 460, sp: [9, 10.5], dur: 5.4, size: 1.0, g: 1.0, drag: 0.95, core: true },
  kamuro: { n: 380, sp: [7.5, 9], dur: 8, size: 0.85, g: 1.5, drag: 1.2, cols: ['#ffcf6b', '#ffa94d'], twinkle: true, slowFade: true },
  ring: { n: 300, sp: [9.5, 10.5], dur: 5, size: 1.05, g: 0.5, drag: 0.95, double: true },
  palm: { n: 260, sp: [8, 10.5], dur: 6, size: 1.15, g: 1.7, drag: 0.85, cols: ['#ffe6a8', '#fff4d6'], palm: true },
  glitter: { n: 320, sp: [4, 10], dur: 3.4, size: 0.6, g: 0.9, drag: 1.3, cols: ['#fff1c4', '#ffffff'], twinkle: true },
};
function launchFirework(x0, z0, tx, tz, ty, kind = 'chrys') {
  const rocket = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffe2a8', blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  rocket.scale.setScalar(0.8);
  rocket.position.set(x0, 1.2, z0);
  scene.add(rocket);
  // 올라가는 꼬리 (지나온 자리에 작아지는 빛)
  const tail = [];
  for (let i = 0; i < 7; i++) {
    const t = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb35c', blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: 0.7 * (1 - i / 7) }));
    t.scale.setScalar(0.65 * (1 - i / 8));
    t.position.copy(rocket.position);
    scene.add(t);
    tail.push(t);
  }
  const from = new THREE.Vector3(x0, 1.2, z0);
  fireworks.push({ kind: 'rocket', bk: kind, obj: rocket, tail, hist: [], from, to: new THREE.Vector3(tx ?? rand(-12, 12), ty ?? rand(21, 27), tz ?? rand(-28, -16)), t: 0, dur: rand(2.0, 2.6) });
  sfx.whistle(clamp(1 - listenerDist(from) / 60, 0.15, 1));
}
function burst(pos, kind = 'chrys') {
  const K = FWK[kind] || FWK.chrys;
  const N = K.n, arr = new Float32Array(N * 3), vel = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const pair = K.cols || FW_PALETTE[Math.floor(Math.random() * FW_PALETTE.length)];
  const c1 = new THREE.Color(pair[0]), c2 = new THREE.Color(pair[1]);
  const sp = rand(K.sp[0], K.sp[1]);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-1.2, 1.2), rand(0, 6.28), rand(-0.6, 0.6)));
  const v = new THREE.Vector3();
  const arms = K.palm
    ? Array.from({ length: 9 }, () => {
        const u = rand(-0.15, 1), a = rand(0, Math.PI * 2), r = Math.sqrt(1 - u * u);
        return new THREE.Vector3(Math.cos(a) * r, u, Math.sin(a) * r);
      })
    : null;
  for (let i = 0; i < N; i++) {
    let c = c1;
    if (arms) {
      v.copy(arms[i % arms.length]).multiplyScalar(sp * rand(0.3, 1));
      v.x += rand(-0.25, 0.25);
      v.z += rand(-0.25, 0.25);
    } else if (kind === 'ring') {
      const inner = K.double && i % 3 === 0, a = (i / N) * Math.PI * 2 * 3;
      v.set(Math.cos(a), Math.sin(a), 0).applyQuaternion(q).multiplyScalar(sp * (inner ? 0.55 : 1) * rand(0.97, 1));
      if (inner) c = c2;
    } else {
      const u = rand(-1, 1), a = rand(0, Math.PI * 2), r = Math.sqrt(1 - u * u);
      let m = kind === 'glitter' ? sp * rand(0.3, 1) : sp * rand(0.9, 1);
      if (K.core && i % 4 === 0) (m *= 0.45), (c = c2);
      v.set(Math.cos(a) * r, u, Math.sin(a) * r).multiplyScalar(m);
    }
    arr.set([pos.x, pos.y, pos.z], i * 3);
    vel.set([v.x, v.y, v.z], i * 3);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex, size: K.size, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pts.frustumCulled = false;
  scene.add(pts);
  fwFlash.color.copy(c1);
  fwFlash.position.copy(pos);
  fwFlash.intensity = 110;
  fireworks.push({ kind: 'burst', obj: pts, vel, t: 0, dur: K.dur, K, shiftTo: K.shift ? c2 : null });
  const d = listenerDist(pos);
  const vol = clamp(1 - d / 90, 0.3, 1), delay = Math.min(0.8, d / 343);
  sfx.boom(vol, delay);
  // 금빛 버들 · 반짝이는 뒤이어 지지직 반짝이는 소리
  if (K.twinkle) for (let k = 0; k < 10; k++) noiseHit(0.05 * vol, rand(3500, 6000), 1.2, 0.05, 'bandpass', delay + 0.8 + k * rand(0.12, 0.25));
}
function updateFireworks(dt) {
  fwFlash.intensity = Math.max(0, fwFlash.intensity - 140 * dt);
  for (let i = fireworks.length - 1; i >= 0; i--) {
    const f = fireworks[i];
    f.t += dt;
    if (f.kind === 'rocket') {
      const k = Math.min(1, f.t / f.dur), e = 1 - Math.pow(1 - k, 2);
      f.obj.position.lerpVectors(f.from, f.to, e);
      f.obj.position.x += Math.sin(f.t * 30) * 0.03;
      f.hist.unshift(f.obj.position.clone());
      if (f.hist.length > 14) f.hist.pop();
      f.tail.forEach((t, j) => t.position.copy(f.hist[Math.min(f.hist.length - 1, j * 2 + 1)]));
      if (k >= 1) {
        scene.remove(f.obj);
        f.obj.material.dispose();
        for (const t of f.tail) scene.remove(t), t.material.dispose();
        fireworks.splice(i, 1);
        burst(f.to, f.bk);
      }
    } else {
      const K = f.K, a = f.obj.geometry.attributes.position.array, v = f.vel, drag = Math.exp(-K.drag * dt);
      for (let j = 0; j < a.length; j += 3) {
        v[j] *= drag;
        v[j + 1] = v[j + 1] * drag - K.g * dt;
        v[j + 2] *= drag;
        a[j] += v[j] * dt;
        a[j + 1] += v[j + 1] * dt;
        a[j + 2] += v[j + 2] * dt;
      }
      f.obj.geometry.attributes.position.needsUpdate = true;
      const life = f.t / f.dur;
      // 국화: 절반쯤 지나면 색이 바뀜
      if (f.shiftTo && life > 0.5) {
        const c = f.obj.geometry.attributes.color.array;
        for (let j = 0; j < c.length; j += 3) (c[j] = f.shiftTo.r), (c[j + 1] = f.shiftTo.g), (c[j + 2] = f.shiftTo.b);
        f.obj.geometry.attributes.color.needsUpdate = true;
        f.shiftTo = null;
      }
      const fade = K.slowFade ? 1 - life * life * life : 1 - life * life;
      f.obj.material.opacity = Math.max(0, fade) * (K.twinkle && life > 0.25 ? 0.45 + Math.random() * 0.55 : 1);
      f.obj.material.size = K.size * (1 - life * 0.35);
      if (f.t > f.dur) {
        scene.remove(f.obj);
        f.obj.geometry.dispose();
        f.obj.material.dispose();
        fireworks.splice(i, 1);
      }
    }
  }
}
// ---------------------------------------------------------------- 🏆 시상대 (누가 올라가면 모두에게 상 이름이 보임)
function updateAwards() {
  if (!me.joined) return;
  const b = AWARD_BLOCKS[0];
  const on = me.sitting == null && Math.hypot(me.x - b.x, me.z - b.z) < b.w / 2 && me.y > b.h - 0.08;
  if (on === me.onAward) return;
  me.onAward = on;
  if (!on) return; // 내려왔다가 다시 올라가면 새 칭호
  let t;
  do t = AWARD_TITLES[Math.floor(Math.random() * AWARD_TITLES.length)];
  while (t === me.title && AWARD_TITLES.length > 1);
  me.title = t;
  me.avatar.setTitle(t);
  net?.send({ t: 'title', title: t });
  spawnConfetti(me.x, me.y + (me.avatar.height || 1) + 0.5, me.z);
  sfx.sparkle();
  rallyMark('award');
  toast(`🏆 ${me.name}님은 「${t}」 수상! 이름 위에 달고 다녀요 (다시 올라가면 다른 상)`);
}

// ---------------------------------------------------------------- 🕰️ 타임캡슐
function openCapsule() {
  if (!me.joined) return;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  $('capsuleModal').classList.remove('hidden');
  $('capsuleList').textContent = '불러오는 중…';
  net?.send({ t: 'capsule_list' });
  setTimeout(() => $('capsuleText').focus(), 50);
}
function closeCapsule() {
  $('capsuleModal').classList.add('hidden');
  canvas.focus();
}
function renderCapsules(list, count) {
  $('capsuleCount').textContent = `(지금까지 모두 ${count}개가 묻혔어요)`;
  const box = $('capsuleList');
  box.replaceChildren();
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'gb-empty';
    p.textContent = '아직 묻은 타임캡슐이 없어요.';
    box.append(p);
  }
  const fmt = (t) => new Date(t).toLocaleDateString('ko-KR');
  for (const c of [...list].reverse()) {
    const d = document.createElement('div');
    d.className = 'capsule-item' + (c.text ? ' open' : '');
    const b = document.createElement('b');
    b.textContent = c.text ? `🔓 ${fmt(c.ts)}에 묻은 편지` : `🔒 ${fmt(c.openAt)}에 열려요`;
    const p = document.createElement('p');
    p.textContent = c.text || `${fmt(c.ts)}에 묻었어요. 그날까지 꼭꼭 잠겨 있어요!`;
    d.append(b, p);
    box.append(d);
  }
}
$('capsuleClose').onclick = closeCapsule;
$('capsuleModal').addEventListener('pointerdown', (e) => e.target === $('capsuleModal') && closeCapsule());
$('capsuleForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('capsuleText').value.trim();
  if (!text) return;
  if (!net || !net.ws || net.ws.readyState !== 1) return toast('서버에 연결된 뒤에 묻을 수 있어요');
  net.send({ t: 'capsule', text, years: +$('capsuleYears').value });
  rallyMark('capsule');
  $('capsuleText').value = '';
});

// ---------------------------------------------------------------- 🎁 트리 밑 선물: 따뜻한 말 쪽지
const giftBoxes = [], giftPops = [];
const WARM_NOTES = [
  '넌 최고야! 👍',
  '앞으로도 다 잘될 거야 🍀',
  '너는 세상에서 제일 빛나는 보석이야 💎',
  '네가 있어서 우리 반이 더 따뜻했어 ☀️',
  '6년 동안 정말 수고 많았어. 멋지다! 🎓',
  '너의 웃음은 모두를 행복하게 해 😊',
  '어디를 가든 너는 잘 해낼 거야 💪',
  '네 꿈을 응원해! 꼭 이루어질 거야 🌟',
  '넌 생각보다 훨씬 더 대단한 사람이야 ✨',
  '힘들 땐 언제든 쉬어 가도 괜찮아 🫶',
  '너랑 친구라서 정말 좋았어 🤝',
  '너는 존재만으로도 소중해 💖',
  '오늘의 너도, 내일의 너도 응원할게 📣',
  '실수해도 괜찮아. 그게 바로 성장이야 🌱',
  '중학교에서도 반짝반짝 빛날 거야 🌈',
  '너의 다정함은 최고의 재능이야 🌷',
  '넌 할 수 있어. 늘 그래 왔잖아! 🚀',
  '네가 걷는 길마다 꽃길이길 바라 🌸',
  '세상에 너 같은 사람은 딱 한 명뿐이야 🦄',
  '졸업 축하해! 앞으로의 모든 날을 응원해 🎉',
];
let lastGift = 0, lastNote = -1;
function openGift() {
  if (performance.now() - lastGift < 1500) return;
  lastGift = performance.now();
  // 상자 하나가 통통 튀어 오르고 → 쪽지
  const g = giftBoxes[Math.floor(Math.random() * giftBoxes.length)];
  if (g) giftPops.push({ g, t: 0, y0: g.position.y });
  if (g) spawnConfetti(g.position.x, 0.8, g.position.z);
  doEmote('gacha');
  sfx.sparkle();
  let i;
  do i = Math.floor(Math.random() * WARM_NOTES.length);
  while (i === lastNote && WARM_NOTES.length > 1);
  lastNote = i;
  setTimeout(() => {
    $('giftText').textContent = WARM_NOTES[i];
    $('giftFrom').textContent = `— ${CONFIG.schoolName} 트리 밑에서, ${me.name}에게`;
    $('giftModal').classList.remove('hidden');
  }, 650);
}
// 🍭 문방구: 하나 골라 손에 들기 (모두에게 보임)
function openShop() {
  const box = $('shopItems');
  box.replaceChildren();
  for (const [key, ic, name, desc] of SHOP_ITEMS) {
    const b = document.createElement('button');
    b.className = 'shop-item' + (me.item === key ? ' on' : '');
    b.innerHTML = `<span class="shop-ic"></span><b></b><small></small>`;
    b.children[0].textContent = ic;
    b.children[1].textContent = me.item === key ? `${name} (들고 있어요)` : name;
    b.children[2].textContent = desc;
    b.onclick = () => holdItem(key);
    box.append(b);
  }
  $('shopDrop').disabled = !me.item;
  $('shopModal').classList.remove('hidden');
}
function holdItem(key) {
  let c = Math.floor(Math.random() * ITEM_COLORS.length);
  if (key && key === me.item && c === me.itemC) c = (c + 1 + Math.floor(Math.random() * (ITEM_COLORS.length - 1))) % ITEM_COLORS.length;
  me.item = key || null;
  me.itemC = c;
  me.avatar?.setItem(me.item, false, c);
  net?.send({ t: 'hold', item: me.item, c });
  if (me.item) rallyMark('shop');
  $('shopModal').classList.add('hidden');
  canvas.focus();
  if (me.item) {
    const it = SHOP_ITEMS.find((x) => x[0] === key);
    sfx.sparkle();
    spawnPuff(me.x, me.y + 0.5, me.z, 18);
    toast(`${it[1]} ${itemColor(c)[0]} ${it[2]}${key === 'sparkler' ? '를' : '을'} 받았어요!`);
  } else toast('🫳 빈손이 되었어요');
}
$('shopDrop').onclick = () => holdItem(null);
$('shopClose').onclick = () => {
  $('shopModal').classList.add('hidden');
  canvas.focus();
};
function updateGiftPops(dt) {
  for (let i = giftPops.length - 1; i >= 0; i--) {
    const p = giftPops[i];
    p.t += dt;
    const k = p.t / 0.7;
    p.g.position.y = p.y0 + Math.sin(Math.min(1, k) * Math.PI) * 0.5;
    p.g.rotation.y += dt * 8 * (1 - Math.min(1, k));
    const sq = 1 + Math.sin(Math.min(1, k) * Math.PI * 2) * 0.12;
    p.g.scale.set(sq, 2 - sq, sq);
    if (k >= 1) {
      p.g.position.y = p.y0;
      p.g.scale.set(1, 1, 1);
      giftPops.splice(i, 1);
    }
  }
}
$('giftClose').onclick = () => {
  $('giftModal').classList.add('hidden');
  canvas.focus();
};
$('giftAgain').onclick = () => {
  $('giftModal').classList.add('hidden');
  lastGift = 0;
  openGift();
};

function updateActivities(dt) {
  updateGiftPops(dt);
  updateCaps(dt);
  updateFireworks(dt);
  updateAwards();
  updateFootprints();
}


function photoZone() {
  // 바닥 발판: 여기 서면 5초 뒤 사진 찰칵
  const mark = canvasTexture(512, 512, (g, w) => {
    g.strokeStyle = '#f3d27a';
    g.lineWidth = 22;
    g.setLineDash([40, 22]);
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2 - 20, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(29,43,83,0.55)';
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2 - 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = "110px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
    g.fillText('📸', w / 2, w / 2 - 60);
    g.font = '800 56px ' + FONT;
    g.fillText('여기 서세요', w / 2, w / 2 + 70);
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: mark, transparent: true, depthWrite: false, toneMapped: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(PHOTO_SPOT.x, 0.02, PHOTO_SPOT.z);
  hall.add(disc);

  // 포토월: Meshy 모델 (남색 별빛 판 + 파스텔 풍선 아치) — 글씨는 투명 판으로 위에 겹쳐 그림
  // 모델 원본: 가로 1.903 · 높이 1.472 · 바닥 y = -0.7365 · 남색 판 앞면 z = -0.017 (가로 1.546 · 세로 0.987, 가운데 y = -0.044)
  const PZ_S = 4.3 / 1.4717; // 높이 4.3m
  const dots = Array.from({ length: 160 }, () => [Math.random(), Math.random(), rand(2, 6), rand(0.3, 0.9)]);
  let textOnly = false; // 모델을 불러오면 배경은 모델 것을 쓰고 글씨만 그림
  const drawPhoto = (g, w, h) => {
    g.clearRect(0, 0, w, h);
    if (!textOnly) {
      const grd = g.createLinearGradient(0, 0, w, h);
      grd.addColorStop(0, '#1d2b53');
      grd.addColorStop(1, '#3b2a6b');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      dots.forEach(([x, y, r, al], i) => {
        g.fillStyle = ['#f3d27a', '#ffffff', '#ff8fab'][i % 3];
        g.globalAlpha = al;
        g.beginPath();
        g.arc(x * w, y * h, r, 0, Math.PI * 2);
        g.fill();
      });
      g.globalAlpha = 1;
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(10,12,40,0.55)';
    g.shadowBlur = 14;
    g.fillStyle = '#f3d27a';
    g.font = `800 ${Math.round(h * 0.15)}px ${FONT}`;
    g.fillText('Happy', w / 2, h * 0.36, w * 0.6);
    g.fillText('Graduation', w / 2, h * 0.52, w * 0.62);
    g.fillStyle = '#fff';
    g.font = `700 ${Math.round(h * 0.064)}px ${FONT}`;
    g.fillText(`🎓 ${CONFIG.schoolName} ${CONFIG.ceremonyTitle}`, w / 2, h * 0.71, w * 0.62);
    g.font = `500 ${Math.round(h * 0.045)}px ${FONT}`;
    g.fillText('📸 포토존', w / 2, h * 0.82);
    g.shadowBlur = 0;
  };
  const tex = (photoPanelTex = canvasTexture(1280, 817, drawPhoto));
  tex.userData.draw = drawPhoto;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.546 * PZ_S, 0.987 * PZ_S), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  panel.position.set(PHOTO_WALL.x, (-0.044 + 0.7365) * PZ_S, PHOTO_WALL.z - 0.017 * PZ_S + 0.02);
  hall.add(panel);
  addCollider(PHOTO_WALL.x, PHOTO_WALL.z, 5.4, 0.5);
  // 모델을 불러오기 전까지 보이는 임시 모양 (뒷판 · 다리 · 풍선 아치)
  const oldPZ = new THREE.Group();
  hall.add(oldPZ);
  const wallM = mat('#2b2350', { roughness: 0.7 });
  box(oldPZ, [4.7, 3.1, 0.12], [PHOTO_WALL.x, panel.position.y, PHOTO_WALL.z - 0.1], wallM);
  for (const dx of [-2.25, 2.25]) box(oldPZ, [0.14, 3.6, 0.14], [PHOTO_WALL.x + dx, 1.8, PHOTO_WALL.z - 0.1], wallM);
  const cols = ['#f4c542', '#ffffff', '#ff8fab', '#7ec8e3'];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26, an = Math.PI * t;
    const bl = new THREE.Mesh(SPHERE, mat(cols[i % 4], { roughness: 0.3 }));
    bl.scale.setScalar(0.22);
    bl.position.set(PHOTO_WALL.x - Math.cos(an) * 2.5, 0.3 + Math.sin(an) * 3.6, PHOTO_WALL.z + 0.21);
    oldPZ.add(bl);
  }
  gltfLoader()
    .loadAsync('./models/photozone.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(PZ_S);
      m.position.set(PHOTO_WALL.x, 0.7365 * PZ_S, PHOTO_WALL.z);
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.25;
        mt.needsUpdate = true;
      });
      hall.add(m);
      hall.remove(oldPZ);
      textOnly = true;
      drawPhoto(tex.image.getContext('2d'), tex.image.width, tex.image.height);
      tex.needsUpdate = true;
    })
    .catch((e) => console.warn('포토존 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
}

buildHall();

// ---------------------------------------------------------------- 캐릭터
// 입장할 때 고르는 3D 캐릭터들. Meshy에서 리깅 + 애니메이션을 넣어 받은 파일입니다.
// 각 캐릭터마다 내 캐릭터용 고화질(.glb)과 다른 사람용 가벼운 버전(-lod.glb)이 있습니다.
// 뼈대 없는 Meshy 정지 모델 → 코드에서 "발만" 움직이는 간단한 뼈대를 직접 만들어 붙임
// legTop: 키의 몇 % 아래(신발/다리)를 발로 움직일지 — 가운 밑단 바로 아래로 맞춤
const CHARACTERS = {
  girl: {
    name: '여학생', icon: '👧', file: 'char-girl', height: 0.95, autoRig: true, oneFile: true, noMip: true, legTop: 0.095,
    // 눈 위치 (텍스처의 갈색 눈동자 색으로 찾은 값, 키 0.95m 기준) — 눈꺼풀을 덮어 깜빡임 표현
    eyes: { x: 0.086, y: 0.587, z: 0.223, w: 0.115, h: 0.11, turn: 0.35 }, skin: [0.989, 0.813, 0.689],
  },
  boy: {
    name: '남학생', icon: '👦', file: 'char-boy', height: 0.95, autoRig: true, oneFile: true, noMip: true, legTop: 0.12,
    eyes: { x: 0.088, y: 0.599, z: 0.203, w: 0.1, h: 0.11, turn: 0.35 }, skin: [0.991, 0.766, 0.637],
  },
};
const DEFAULT_CHAR = 'girl';
// 동작 이름 (캐릭터별로 clips에서 바꿀 수 있음)
const CLIP = {
  idle: 'Idle',
  walk: 'penguin_walk', // 아장아장 종종걸음
  sit: 'Chair_Sit_Idle_F',
  sitClap: 'Sitting_Clap',
  wave: 'Wave_One_Hand',
};
const IN_PLACE = new Set(['walking_2_inplace', 'walking_2', 'penguin_walk', 'toddle_walk2', 'Walking', 'Running']);
const SEAT_TOP = 0.485 * CHAIR_S; // 의자 좌판 높이
const charCache = new Map();
const findHips = (root) => {
  let h = null;
  root.traverse((o) => {
    if (!h && /Hips$/.test(o.name)) h = o;
  });
  return h;
};

async function loadCharFile(url, opts = {}) {
  const g = await gltfLoader().loadAsync(url);
  g.scene.traverse((o) => {
    if (o.isMesh) {
      o.material.metalness = 0; // 환경맵 없이 금속 표현이면 어둡게 보임
      // Meshy 리메시 텍스처는 작은 조각들이 빈틈없이 붙어 있어서, 축소판(밉맵)을 쓰면
      // 옆 조각 색(흰 숄 등)이 섞여 검은 가운에 흰 선이 생김 → 축소판을 쓰지 않음
      const t = o.material.map;
      if (t && opts.noMip) {
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
        t.needsUpdate = true;
      }
      o.frustumCulled = false; // 애니메이션으로 움직여도 잘리지 않게
    }
  });
  // 걷기가 앞으로 미끄러지지 않도록 엉덩이의 수평 이동(루트 모션)을 제거
  for (const clip of g.animations) {
    if (!IN_PLACE.has(clip.name)) continue;
    for (const tr of clip.tracks) {
      if (!/Hips.position$/.test(tr.name)) continue;
      const v = tr.values;
      for (let i = 0; i < v.length; i += 3) {
        v[i] = v[0];
        v[i + 2] = v[2];
      }
    }
  }
  return { scene: g.scene, clips: Object.fromEntries(g.animations.map((c) => [c.name, c])) };
}

// 다른 캐릭터에서 뽑아낸 "앉은 자세"를 이 캐릭터 뼈에 맞게 옮겨서 1프레임짜리 동작으로 만듦
async function loadSitPose(file, scene) {
  const data = await (await fetch(`./models/${file}`)).json();
  const san = (n) => THREE.PropertyBinding.sanitizeNodeName(n);
  const restT = {};
  let hipsY = null;
  scene.traverse((o) => {
    restT[san(o.name)] = o.quaternion;
    if (/Hips$/.test(o.name)) hipsY = o.position.y;
  });
  const tracks = [];
  const q = new THREE.Quaternion(), inv = new THREE.Quaternion();
  for (const [name, p] of Object.entries(data.pose)) {
    const bone = san(name);
    if (!restT[bone]) continue;
    if (p.rotation && data.rest[name]) {
      // 기본 자세에서 얼마나 돌았는지만 옮겨 담기: rest(내 뼈) × rest(원본)⁻¹ × 자세
      inv.fromArray(data.rest[name]).invert();
      q.fromArray(p.rotation).premultiply(inv).premultiply(restT[bone]);
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, [0], q.toArray()));
    }
    if (p.translation && /Hips$/.test(bone) && hipsY) {
      const r = hipsY / data.hipsRestY; // 엉덩이 높이 비율만큼 맞춤
      tracks.push(new THREE.VectorKeyframeTrack(`${bone}.position`, [0], p.translation.map((v) => v * r)));
    }
  }
  return new THREE.AnimationClip('sit_pose', 1, tracks); // 길이 0이면 반복 재생 시 계산 오류가 나서 1초로
}

// 뼈대 없는 모델에 "몸 + 왼발 + 오른발" 3개짜리 뼈대를 만들어 붙임
// 키의 legTop 아래 정점(신발)은 발 뼈를 따라 움직이고, 그 위는 몸에 고정
function buildAutoRig(scene, def) {
  let mesh = null;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (o.isMesh && !mesh) mesh = o;
  });
  const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  const H = def.height;
  geo.scale(H / (bb.max.y - bb.min.y), H / (bb.max.y - bb.min.y), H / (bb.max.y - bb.min.y));
  const top = H * def.legTop, soft = H * 0.02;
  const pos = geo.attributes.position, n = pos.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  let lx = 0, ln = 0, rx = 0, rn = 0, fz = 0, fn = 0;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const w = clamp((top - y) / soft, 0, 1); // 신발=1, 가운=0, 경계는 부드럽게
    si[i * 4 + 1] = x >= 0 ? 1 : 2; // +x = 캐릭터의 왼쪽 (앞이 +z)
    sw[i * 4] = 1 - w;
    sw[i * 4 + 1] = w;
    if (y < top - soft) {
      if (x >= 0) (lx += x), ln++;
      else (rx += x), rn++;
      fz += pos.getZ(i);
      fn++;
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return { geo, material: mesh.material, H, top, lx: lx / ln, rx: rx / rn, fz: fz / fn, hands: findHands(geo, mesh.material.map, def, H) };
}

// 손 위치 찾기: 가운 옆 낮은 곳에서 텍스처가 피부색인 정점들의 가운데 (소품을 손에 들려주려고)
// 반환: { L: [x,y,z], R: [x,y,z] } — +x가 캐릭터의 왼손
function findHands(geo, map, def, H) {
  const fallback = { L: [0.24 * H, 0.26 * H, 0.03], R: [-0.24 * H, 0.26 * H, 0.03] };
  try {
    const img = map && map.image, uv = geo.attributes.uv;
    if (!img || !uv || !def.skin) return fallback;
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const sk = def.skin.map((v) => v * 255);
    const pos = geo.attributes.position, S = { L: [0, 0, 0, 0], R: [0, 0, 0, 0] };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (y > H * 0.4 || y < H * def.legTop + H * 0.03 || Math.abs(x) < H * 0.12) continue;
      const u = ((uv.getX(i) % 1) + 1) % 1, v = ((uv.getY(i) % 1) + 1) % 1;
      const px = Math.min(c.width - 1, (u * c.width) | 0), py = Math.min(c.height - 1, ((map.flipY ? 1 - v : v) * c.height) | 0);
      const k = (py * c.width + px) * 4;
      if (Math.hypot(d[k] - sk[0], d[k + 1] - sk[1], d[k + 2] - sk[2]) > 55) continue;
      const s = x >= 0 ? S.L : S.R;
      s[0] += x;
      s[1] += y;
      s[2] += pos.getZ(i);
      s[3]++;
    }
    const out = {};
    for (const side of ['L', 'R']) {
      const s = S[side];
      out[side] = s[3] > 20 ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : fallback[side];
    }
    return out;
  } catch (e) {
    return fallback;
  }
}

// 캐릭터 준비: 크기 맞추기 → 없는 동작 빌려오기 → 앉는 높이 계산
async function prepareChar(key, hi) {
  const def = CHARACTERS[key] || CHARACTERS[DEFAULT_CHAR];
  const src = await loadCharFile(`./models/${def.file}${hi || def.oneFile ? '' : '-lod'}.glb`, { noMip: def.noMip });
  if (def.rigProc) {
    const bb = new THREE.Box3().setFromObject(src.scene);
    src.height = bb.max.y - bb.min.y;
    src.rigProc = true;
    src.eyes = def.eyes;
    src.skin = def.skin;
    return src;
  }
  if (def.autoRig) {
    src.rig = buildAutoRig(src.scene, def);
    src.height = def.height;
    src.sitY = SEAT_TOP - def.height * (def.legTop + 0.01) + 0.005; // 가운 밑단이 의자 좌판에 닿게
    src.sitZ = -0.03;
    src.eyes = def.eyes;
    src.skin = def.skin;
    return src;
  }
  const names = { ...CLIP, ...(def.clips || {}) };
  src.clipMap = {};
  for (const [k, n] of Object.entries(names)) if (src.clips[n]) src.clipMap[k] = src.clips[n];
  if (def.sitPose && !src.clipMap.sit) src.clipMap.sit = await loadSitPose(def.sitPose, src.scene);
  let bb = new THREE.Box3().setFromObject(src.scene);
  let scale = 1;
  if (def.height) {
    scale = def.height / (bb.max.y - bb.min.y);
    src.scene.scale.multiplyScalar(scale);
    src.scene.updateMatrixWorld(true);
    bb = new THREE.Box3().setFromObject(src.scene);
  }
  src.height = bb.max.y - bb.min.y;
  src.toddle = def.toddle !== false;
  src.still = !!def.still;
  // 서 있기 동작이 없으면: 걷기 동작 중 두 발이 가장 가까이 모인 순간을 찾아 그 자세로 서 있기
  if (!src.clipMap.idle && src.clipMap.walk) {
    const tmp = SkeletonUtils.clone(src.scene);
    const mx = new THREE.AnimationMixer(tmp);
    const act = mx.clipAction(src.clipMap.walk).play();
    const feet = [];
    tmp.traverse((o) => /(Left|Right)Foot$/.test(o.name) && feet.push(o));
    const dur = src.clipMap.walk.duration;
    let best = 0, bestD = Infinity;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < 40 && feet.length === 2; i++) {
      act.time = (i / 40) * dur;
      mx.update(0);
      tmp.updateMatrixWorld(true);
      const d = feet[0].getWorldPosition(a).distanceTo(feet[1].getWorldPosition(b));
      if (d < bestD) (bestD = d), (best = act.time);
    }
    mx.stopAllAction();
    src.clipMap.idle = src.clipMap.walk.clone();
    src.idleTime = best;
  }
  // 발이 미끄러지지 않게: 이동 속도 ÷ 동작 본래 속도 만큼 걷기 동작을 빠르게 재생
  src.walkAnim = def.strideSpeed ? WALK / (def.strideSpeed * scale) : def.walkAnim || WALK_ANIM;
  // 앉기 동작의 엉덩이 높이/위치를 재서 의자 좌판에 딱 맞게 앉도록 자동 보정
  src.sitY = 0;
  src.sitZ = 0;
  if (src.clipMap.sit) {
    const tmp = SkeletonUtils.clone(src.scene);
    const mx = new THREE.AnimationMixer(tmp);
    mx.clipAction(src.clipMap.sit).play();
    mx.update(0);
    tmp.updateMatrixWorld(true);
    const hips = findHips(tmp);
    if (hips) {
      const p = hips.getWorldPosition(new THREE.Vector3());
      src.sitY = SEAT_TOP + 0.03 - p.y;
      src.sitZ = p.z;
    }
    mx.stopAllAction();
  }
  return src;
}
// key: 캐릭터 이름, hi: 내 캐릭터면 true (고화질), 아니면 가벼운 버전
function getChar(key, hi) {
  if (!CHARACTERS[key]) key = DEFAULT_CHAR;
  const id = key + (hi ? '' : '-lod');
  if (!charCache.has(id)) {
    charCache.set(
      id,
      prepareChar(key, hi).catch((e) => {
        console.warn('캐릭터 모델을 불러오지 못했어요', id, e);
        return hi ? null : getChar(key, true);
      }),
    );
  }
  return charCache.get(id);
}

const SKIN = ['#f1c9a5', '#e8b58f', '#d9a07a', '#f5d6bd', '#c98d66'];
const HAIR = ['#1f1a17', '#2e2018', '#4a3020', '#191919', '#6b4a2b'];
const ROLE_ICON = { grad: '🎓', teacher: '👩‍🏫', guest: '💐' };
function hash(s) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

function makeLabel(text, color = '#0f172a') {
  const font = `700 40px ${FONT}`;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 44;
  c.width = w;
  c.height = 64;
  g.font = font;
  g.globalAlpha = 0.85;
  g.fillStyle = color;
  roundRect(g, 0, 0, w, 64, 30);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set((w / 64) * 0.18, 0.18, 1); // 작은 캐릭터에 맞춘 이름표 크기
  sp.renderOrder = 10;
  return sp;
}

function makeBubble(text) {
  const font = `600 34px ${FONT}`, maxW = 440, lh = 44;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = font;
  const lines = [];
  let cur = '';
  for (const ch of [...text]) {
    if (g.measureText(cur + ch).width > maxW) {
      lines.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) lines.push(cur);
  if (lines.length > 4) {
    lines.length = 4;
    lines[3] = lines[3].slice(0, -1) + '…';
  }
  const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 44;
  const h = lines.length * lh + 30 + 18;
  c.width = w;
  c.height = h;
  g.font = font;
  g.fillStyle = '#fff';
  roundRect(g, 0, 0, w, h - 18, 22);
  g.fill();
  g.beginPath();
  g.moveTo(w / 2 - 14, h - 19);
  g.lineTo(w / 2 + 14, h - 19);
  g.lineTo(w / 2, h);
  g.fill();
  g.fillStyle = '#1b1f2a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, w / 2, 15 + lh / 2 + i * lh));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const s = 0.0038;
  sp.scale.set(w * s, h * s, 1);
  sp.center.set(0.5, 0);
  sp.renderOrder = 11;
  return sp;
}

const shadowTex = canvasTexture(64, 64, (g) => {
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,.45)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
});
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
const shadowGeo = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);

class Avatar {
  constructor({ name, role, color, char = DEFAULT_CHAR, local = false }) {
    this.role = role;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.t = Math.random() * 10;
    this.phase = 0;
    this.emote = null;
    this.fx = [];
    this.model = true;
    this.sitY = -0.27;
    this.sitZ = 0;
    this.height = 0.9;
    // 모델은 비동기로 불러오고, 실패하면 기본 블록 캐릭터로 대체
    getChar(char, local).then((src) => {
      if (this.disposed) return;
      if (src && src.rigProc) this.buildRigProc(src);
      else if (src && src.rig) this.buildAutoRigged(src);
      else if (src) this.buildAnimated(src);
      else {
        this.model = false;
        this.buildBlocky(name, role, color);
      }
    });

    this.shadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadow.position.y = 0.02;
    this.root.add(this.shadow);

    this.labelText = `${ROLE_ICON[role] || ''} ${name}`;
    this.labelColor = color;
    this.label = makeLabel(this.labelText, color);
    this.root.add(this.label);
    this.setTop(1.1);
    this.bubble = null;
    this.bubbleT = 0;
  }

  // 우정 도장을 찍은 친구는 이름표 옆에 🤝
  setStamped(on) {
    if (this.stamped === on) return;
    this.stamped = on;
    const y = this.label.position.y;
    this.root.remove(this.label);
    this.label.material.map.dispose();
    this.label.material.dispose();
    this.label = makeLabel(this.labelText + (on ? ' 🤝' : ''), this.labelColor);
    this.label.position.y = y;
    this.root.add(this.label);
  }

  // 🏆 칭호: 이름표 위에 '🏆 ○○상'
  setTitle(text) {
    if (this.titleSp) {
      this.root.remove(this.titleSp);
      this.titleSp.material.dispose();
      this.titleSp = null;
    }
    this.title = text || null;
    if (text) {
      const tex = emojiTexture('🏆 ' + text, true);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.renderOrder = 13;
      const hgt = 0.15;
      sp.scale.set((hgt * tex.image.width) / tex.image.height, hgt, 1);
      this.root.add(sp);
      this.titleSp = sp;
    }
    this.setTop(this.topY ?? this.label.position.y);
  }
  setTop(top) {
    this.topY = top;
    this.label.position.y = top;
    if (this.titleSp) this.titleSp.position.y = top + 0.17;
    this.bubbleY = top + 0.15 + (this.titleSp ? 0.17 : 0);
    if (this.bubble) this.bubble.position.y = this.bubbleY;
  }

  // 발만 움직이는 캐릭터 만들기
  buildAutoRigged(src) {
    const R = src.rig;
    const body = new THREE.Bone(), lf = new THREE.Bone(), rf = new THREE.Bone();
    lf.position.set(R.lx, R.top, R.fz);
    rf.position.set(R.rx, R.top, R.fz);
    body.add(lf, rf);
    const mesh = new THREE.SkinnedMesh(R.geo, R.material);
    mesh.add(body);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([body, lf, rf]));
    mesh.frustumCulled = false;
    this.body.add(mesh);
    this.feet = [lf, rf];
    this.footRest = [lf.position.clone(), rf.position.clone()];
    this.proc = true;
    this.walkPh = 0;
    this.H = R.H;
    this.height = src.height;
    this.sitY = src.sitY;
    this.sitZ = src.sitZ;
    this.setTop(src.height + 0.16);
    if (src.eyes) this.buildEyelids(src.eyes, src.skin);
    this.hands = R.hands;
    if (this.item) this.setItem(this.item, true, this.itemC); // 모델보다 먼저 들고 있던 소품을 손 위치에 다시 맞춤
  }

  // ✋ 손에 드는 소품 (문방구): lolly 막대사탕 · sparkler 불꽃막대 · balloon 풍선 · null 빈손
  setItem(item, force, c = 0) {
    if (this.item === item && this.itemC === c && !force) return;
    this.itemC = c;
    if (this.prop) {
      this.body.remove(this.prop.obj);
      this.prop.dispose?.();
      this.prop = null;
    }
    this.item = item || null;
    if (!this.item) return;
    const H = this.height || 0.95;
    const hand = (this.hands && this.hands.R) || [-0.24 * H, 0.26 * H, 0.03];
    this.prop = makeProp(this.item, c);
    this.prop.obj.position.set(hand[0], hand[1], hand[2] + 0.02);
    this.body.add(this.prop.obj);
  }

  // 눈꺼풀: 피부색 타원이 위에서 아래로 내려와 눈을 덮음 + 감은 눈 선(‿) / 웃는 눈(^^)
  buildEyelids(e, skin) {
    // 가장자리를 부드럽게 흐리는 알파 그림 → 눈꺼풀 원 테두리가 볼에 티 나지 않게
    const soft = canvasTexture(64, 64, (g2) => {
      const grd = g2.createRadialGradient(32, 32, 25, 32, 32, 32);
      grd.addColorStop(0, '#fff');
      grd.addColorStop(1, '#000');
      g2.fillStyle = grd;
      g2.fillRect(0, 0, 64, 64);
    });
    soft.colorSpace = THREE.NoColorSpace;
    const skinM = new THREE.MeshStandardMaterial({ roughness: 0.85, alphaMap: soft, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    skinM.color.setRGB(skin[0], skin[1], skin[2], THREE.SRGBColorSpace);
    const lineM = new THREE.MeshBasicMaterial({ color: '#3a2418' });
    // 눈꺼풀: 실제 크기(웃을 때 최대 크기)로 만들고 얼굴 곡면처럼 뒤로 휘게 → 비스듬히 봐도 눈이 비치지 않음
    const LW = e.w * 1.08 * 1.3, LH = e.h * 1.08 * 1.35;
    const lidGeo = new THREE.CircleGeometry(0.5, 32, 0, Math.PI * 2).translate(0, -0.5, 0);
    {
      const p = lidGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) * LW, y = p.getY(i) * LH, yc = y + LH / 2;
        p.setXYZ(i, x, y, -(x * x) / (2 * 0.22) - (yc * yc) / (2 * 0.3));
      }
      lidGeo.computeVertexNormals();
    }
    // 눈 선(‿, ^)도 실제 크기로 만들고 얼굴 곡면을 따라 휘게 → 옆에서 봐도 얼굴 밖으로 튀어나오지 않음
    const bentArc = (rw, rh, flip, yoff) => {
      const g2 = new THREE.TorusGeometry(0.42, 0.07, 6, 24, Math.PI);
      if (flip) g2.rotateZ(Math.PI);
      g2.scale(rw, rh, rw * 0.4).translate(0, yoff, 0.003);
      const p = g2.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        p.setZ(i, p.getZ(i) - (x * x) / (2 * 0.22) - (y * y) / (2 * 0.3));
      }
      return g2;
    };
    const closedGeo = bentArc(e.w * 0.8, e.h * 0.3, true, e.h * 0.05);
    const smileGeo = bentArc(e.w * 0.75, e.h * 0.5, false, -e.h * 0.02);
    // 👀 우리만의 눈: 원래 눈(모델 그림)을 피부색 패치로 덮고 그 위에 새 눈을 그림 (얼굴 곡면을 따라 휨)
    const bend = (geo) => {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        p.setZ(i, p.getZ(i) - (x * x) / (2 * 0.22) - (y * y) / (2 * 0.3));
      }
      geo.computeVertexNormals();
      return geo;
    };
    const coverGeo = EYE_STYLE ? bend(new THREE.CircleGeometry(0.5, 32).scale(e.w * 1.42, e.h * 1.4, 1)) : null;
    const artGeo = EYE_STYLE ? bend(new THREE.PlaneGeometry(1, 1, 8, 8).scale(e.w * 1.25, e.h * 1.25, 1).translate(0, 0, 0.0015)) : null;
    const artTex = EYE_STYLE ? eyeArtTexture(EYE_STYLE) : null;
    this.eyes = [];
    for (const side of [1, -1]) {
      const g = new THREE.Group();
      g.position.set(side * e.x, e.y, e.z + 0.006);
      g.rotation.y = side * e.turn; // 둥근 얼굴 곡면을 따라 바깥쪽으로 살짝
      const sM = skinM.clone(), lM = lineM.clone(); // 눈마다 따로 (보는 각도에 따라 따로 흐려지게)
      lM.transparent = true;
      const lid = new THREE.Mesh(lidGeo, sM);
      lid.position.y = e.h / 2;
      lid.scale.set(1 / 1.3, 0.0001, 1);
      const closed = new THREE.Mesh(closedGeo, lM); // 감은 눈 ‿
      const smile = new THREE.Mesh(smileGeo, lM); // 웃는 눈 ^
      closed.visible = smile.visible = false;
      g.add(lid, closed, smile);
      let cover = null, art = null, cM = null, aM = null;
      if (EYE_STYLE) {
        cM = skinM.clone();
        cover = new THREE.Mesh(coverGeo, cM);
        aM = new THREE.MeshBasicMaterial({ map: artTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, toneMapped: false });
        art = new THREE.Mesh(artGeo, aM);
        // 그리는 순서: 피부 패치 → 새 눈 → 눈꺼풀(깜빡임) → 눈 선
        cover.renderOrder = 1;
        art.renderOrder = 2;
        lid.renderOrder = 3;
        closed.renderOrder = smile.renderOrder = 4;
        g.add(cover, art);
      }
      this.body.add(g);
      this.eyes.push({ g, lid, closed, smile, sM, lM, cover, art, cM, aM, h: e.h, w: e.w });
    }
    this.blinkIn = 1 + Math.random() * 3;
    this.blinkT = -1;
  }

  // 깜빡임(2~5초마다 0.16초) · 하트/브이 때는 웃는 눈
  updateEyes(dt, smiling) {
    if (!this.eyes) return;
    let close = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      close = Math.sin(Math.min(1, this.blinkT / 0.16) * Math.PI);
      if (this.blinkT >= 0.16) (this.blinkT = -1), (this.blinkIn = 2 + Math.random() * 3);
    } else if ((this.blinkIn -= dt) <= 0) this.blinkT = 0;
    if (smiling) close = 1;
    for (const E of this.eyes) {
      // 옆에서 비스듬히 볼수록 덧그린 눈꺼풀·눈 선을 흐리게 (옆모습에서 떠 보이지 않게)
      E.g.getWorldPosition(_v1);
      _v2.set(0, 0, 1).applyQuaternion(E.g.getWorldQuaternion(_q3));
      const facing = _v2.dot(_v3.subVectors(camera.position, _v1).normalize());
      const a = clamp((facing - 0.35) / 0.25, 0, 1);
      E.sM.opacity = a;
      E.lM.opacity = a;
      if (E.cover) {
        // 새 눈은 옆모습에서도 덜 흐려지게 (원래 눈이 비치지 않도록)
        const a2 = clamp((facing - 0.12) / 0.2, 0, 1);
        E.cM.opacity = a2;
        E.aM.opacity = a2;
        E.art.visible = !smiling && a2 > 0.01;
      }
      // 웃을 땐 눈꺼풀을 더 크게 → 가장자리로 눈동자가 비쳐 움직이는 것처럼 보이지 않게
      E.lid.scale.x = smiling ? 1 : 1 / 1.3; // 지오메트리가 웃을 때 크기 기준
      E.lid.position.y = (E.h / 2) * (smiling ? 1.2 : 1);
      E.lid.scale.y = Math.max(0.0001, close * (smiling ? 1 : 1 / 1.35));
      E.lid.visible = close > 0.01 && a > 0.01;
      E.closed.visible = close > 0.85 && !smiling && a > 0.01;
      E.smile.visible = smiling && a > 0.01;
    }
  }

  // ── 뼈대 있는 캐릭터: Meshy 동작 대신 뼈를 코드로 조금씩 움직임 (치비 체형에 맞게 작고 귀엽게) ──
  buildRigProc(src) {
    const inst = SkeletonUtils.clone(src.scene);
    this.body.add(inst);
    this.B = {};
    inst.traverse((o) => {
      const m = o.name.match(/(Hips|Spine2|Head|LeftArm|LeftForeArm|LeftHand|RightArm|RightForeArm|RightHand|LeftUpLeg|LeftLeg|LeftFoot|RightUpLeg|RightLeg|RightFoot)$/);
      if (m) this.B[m[1]] = o;
    });
    this.rest = new Map();
    inst.traverse((o) => o.isBone && this.rest.set(o, o.quaternion.clone()));
    this.dirs = {};
    this.rigp = true;
    this.H = src.height;
    this.height = src.height;
    this.walkPh = 0;
    this.bp = { rx: 0, rz: 0, y: 0 };
    this.setTop(src.height + 0.16);
    // 앉은 자세를 한 번 적용해 보고 허벅지 아래가 의자 좌판에 닿는 높이 계산
    this.root.updateMatrixWorld(true);
    const r0 = this.root.position.y;
    this.poseBones(this.rigTargets(0, true, 0), 1);
    const thigh = this.B.LeftUpLeg.getWorldPosition(new THREE.Vector3()).y - r0;
    this.sitY = SEAT_TOP + 0.01 - (thigh - this.H * 0.05);
    this.sitZ = 0.06;
    this.dirs = {};
    if (src.eyes) this.buildEyelids(src.eyes, src.skin);
  }

  // 각 뼈가 가리킬 방향 (캐릭터 기준: x=왼쪽, y=위, z=앞). 팔·다리 길이가 짧아서 작은 각도만 씀
  rigTargets(dt, sitting, speed) {
    const T = {};
    const arm = (side, a, f) => {
      const k = side === 'Left' ? 1 : -1;
      T[side + 'Arm'] = [a[0] * k, a[1], a[2]];
      T[side + 'ForeArm'] = [f[0] * k, f[1], f[2]];
    };
    if (sitting) {
      // 무릎 위에 손 얹고 다리는 앞으로 → 아래로
      for (const [side, k] of [['Left', 1], ['Right', -1]]) {
        T[side + 'UpLeg'] = [0.12 * k, -0.15, 1];
        T[side + 'Leg'] = [0.04 * k, -1, 0.2];
      }
      arm('Left', [0.3, -1, 0.75], [0.15, -0.6, 1]);
      arm('Right', [0.3, -1, 0.75], [0.15, -0.6, 1]);
    } else {
      const w = Math.min(1, speed / WALK);
      const s1 = Math.sin(this.walkPh), A = 0.42 * w;
      // 아장아장: 무릎을 편 채 다리를 앞뒤로 짧게
      T.LeftUpLeg = [0.03, -1, s1 * A];
      T.LeftLeg = [0.03, -1, s1 * A];
      T.RightUpLeg = [-0.03, -1, -s1 * A];
      T.RightLeg = [-0.03, -1, -s1 * A];
      // 팔은 A-포즈에서 몸 옆으로 내리고, 걸을 때 다리와 반대로 살짝
      arm('Left', [0.42, -1, -s1 * 0.3 * w], [0.32, -1, 0.1 - s1 * 0.3 * w]);
      arm('Right', [0.42, -1, s1 * 0.3 * w], [0.32, -1, 0.1 + s1 * 0.3 * w]);
    }
    const e = this.emo;
    if (e) {
      const t = e.t;
      if (e.type === 'v') {
        arm('Right', [0.55, 0.8, 0.35], [0.1, 1, 0.45 + Math.sin(t * 9) * 0.15]); // 오른손 얼굴 옆으로 ✌
      } else if (e.type === 'heart') {
        arm('Left', [0.35, 1, 0.2], [-0.8, 0.6, 0.25]); // 두 손을 머리 위로 모아 하트
        arm('Right', [0.35, 1, 0.2], [-0.8, 0.6, 0.25]);
      } else if (e.type === 'wave') {
        arm('Right', [0.75, 0.65, 0.25], [0.25 + Math.sin(t * 11) * 0.55, 1, 0.25]); // 손 흔들기
      } else if (e.type === 'photo') {
        arm('Left', [0.3, 0.15, 1], [-0.55, 0.75, 0.55]); // 두 손으로 카메라 들고 얼굴 앞
        arm('Right', [0.3, 0.15, 1], [-0.55, 0.75, 0.55]);
      }
    }
    return T;
  }

  // 매 프레임: 기본 자세로 되돌린 뒤 목표 방향으로 부드럽게 돌림 (누적되지 않음)
  poseBones(T, k) {
    for (const [b, q] of this.rest) b.quaternion.copy(q);
    this.root.updateMatrixWorld(true);
    const order = ['LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'];
    const child = { LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand' };
    for (const name of order) {
      const t = T[name];
      if (!t || !this.B[name] || !this.B[child[name]]) continue;
      const d = (this.dirs[name] ||= new THREE.Vector3(t[0], t[1], t[2]).normalize());
      d.lerp(_v2.set(t[0], t[1], t[2]).normalize(), k).normalize();
      this.aim(this.B[name], this.B[child[name]], [d.x, d.y, d.z], 1);
    }
  }

  updateRigProc(dt, speed, sitting) {
    if (!sitting && speed > 0.05) this.walkPh += dt * (6 + speed * 6); // 빠르고 짧은 종종걸음
    const bp = this.bp;
    const k = 1 - Math.exp(-14 * dt);
    if (sitting) {
      bp.rz *= 1 - k;
      bp.rx += (-0.06 - bp.rx) * k;
      bp.y *= 1 - k;
    } else {
      const w = Math.min(1, speed / WALK);
      bp.rz = Math.sin(this.walkPh) * 0.05 * w;
      bp.y = Math.abs(Math.cos(this.walkPh)) * this.H * 0.01 * w;
      bp.rx *= 1 - k;
    }
    this.updateProcEmote(dt); // 몸짓·눈·효과 (공통)
    this.poseBones(this.rigTargets(dt, sitting, speed), 1 - Math.exp(-12 * dt));
  }

  // 아장아장: 두 발이 번갈아 살짝 들리며 앞으로 종종, 몸은 좌우로 살짝 기우뚱
  updateProc(dt, speed, sitting) {
    const H = this.H;
    const bp = (this.bp ||= { rx: 0, rz: 0, y: 0 }); // 기본 자세 (걷기·앉기) — 이모트 효과는 이 위에 더함
    const A = H * 0.05; // 한 발이 앞뒤로 움직이는 폭 (보폭의 절반)
    const lift = H * 0.03; // 발 드는 높이
    const k = 1 - Math.exp(-14 * dt);
    if (sitting) {
      // 의자에 앉으면 인형처럼 두 발을 앞으로 쭉
      this.feet.forEach((f, i) => {
        f.position.lerp(this.footRest[i], k);
        f.rotation.x += (-Math.PI / 2 - f.rotation.x) * k;
      });
      bp.rz *= 1 - k;
      bp.rx += (-0.07 - bp.rx) * k; // 등받이에 살짝 기대기
      bp.y *= 1 - k;
    } else if (speed > 0.05) {
      this.walkPh += (dt * speed) / (A * 0.7); // 디딘 발이 몸 속도만큼 뒤로 가도록 → 미끄러짐 최소화
      this.feet.forEach((f, i) => {
        const ph = this.walkPh + i * Math.PI;
        const r = this.footRest[i];
        f.position.set(r.x, r.y + Math.max(0, Math.cos(ph)) * lift, r.z + Math.sin(ph) * A);
        f.rotation.x += (-Math.max(0, Math.cos(ph)) * 0.25 - f.rotation.x) * k; // 들 때 발끝 살짝
      });
      const w = Math.min(1, speed / WALK);
      bp.rz = Math.sin(this.walkPh) * 0.05 * w;
      bp.y = Math.abs(Math.cos(this.walkPh)) * H * 0.008 * w;
    } else {
      this.feet.forEach((f, i) => {
        f.position.lerp(this.footRest[i], k);
        f.rotation.x *= 1 - k;
      });
      bp.rz *= 1 - k;
      bp.y *= 1 - k;
    }
    if (!sitting) bp.rx *= 1 - k;
    this.updateProcEmote(dt);
  }

  // 이모트: 팔이 가운과 붙어 있어 들 수 없으므로 → 몸짓 + 귀여운 효과로 표현 (모두에게 보임)
  updateProcEmote(dt) {
    const e = this.emo;
    const bp = this.bp;
    let ox = 0, oz = 0, oy = 0, twist = 0; // 이모트 몸짓 (매 프레임 새로 계산해서 누적되지 않음)
    if (e) {
      e.t += dt;
      const p = e.t / e.dur;
      const env = Math.min(1, e.t / 0.2, (e.dur - e.t) / 0.3); // 부드럽게 시작/끝
      if (p >= 1) this.emo = null;
      else if (e.type === 'heart') {
        oy = Math.abs(Math.sin(e.t * 9)) * this.H * 0.035 * env;
        oz = Math.sin(e.t * 6) * 0.07 * env;
        if (e.t - (e.last || -1) > 0.28 && e.t < e.dur - 0.6) {
          e.last = e.t;
          this.addFx('💗', { y: this.height * 0.85, x: rand(-0.12, 0.12), size: rand(0.12, 0.18), dur: 1.4, rise: 0.5, wobble: 1 });
        }
      } else if (e.type === 'photo') {
        ox = 0.12 * env; // 카메라 쪽으로 살짝 숙이기
        if (!e.flashed && e.t > 0.55) {
          e.flashed = true;
          this.addFx('✨', { y: this.height * 0.62, z: 0.32, size: 0.5, dur: 0.35, pop: true });
          this.addFx('찰칵!', { y: this.height + 0.32, size: 0.16, dur: 1.0, text: true, rise: 0.12 });
          if (this === me.avatar) flashScreen();
        }
      } else if (e.type === 'dance') {
        // 💃 춤: 박자에 맞춰 통통 뛰고 좌우로 흔들며 몸을 돌림 (팔 없이 몸 전체로)
        const b = e.t * 7.5;
        oy = Math.abs(Math.sin(b)) * this.H * 0.06 * env;
        oz = Math.sin(b) * 0.14 * env;
        twist = Math.sin(b * 0.5) * 0.55 * env;
        if (e.t - (e.last || -1) > 0.45 && e.t < e.dur - 0.5) {
          e.last = e.t;
          this.addFx(Math.random() < 0.5 ? '🎵' : '🎶', { y: this.height * 0.9, x: rand(-0.25, 0.25), size: rand(0.14, 0.2), dur: 1.3, rise: 0.45, wobble: 1 });
        }
      } else if (e.type === 'jump') {
        // 🦘 깡충깡충 두 번 (몸 전체가 뜀) · 착지할 때 반짝
        const hop = (e.t % 0.8) / 0.8;
        oy = Math.sin(hop * Math.PI) * this.H * 0.3;
        ox = -Math.sin(hop * Math.PI * 2) * 0.06;
        if (hop > 0.9 && e.t - (e.last || -1) > 0.5) {
          e.last = e.t;
          this.addFx('✨', { y: 0.15, size: 0.3, dur: 0.4, pop: true });
        }
      } else if (e.type === 'thumb') {
        ox = Math.max(0, Math.sin(e.t * 7)) * 0.1 * env; // 끄덕끄덕
        oy = Math.abs(Math.sin(e.t * 5)) * this.H * 0.012 * env;
      } else if (e.type === 'v') {
        oz = 0.16 * env; // 고개 갸웃
        oy = Math.abs(Math.sin(e.t * 5)) * this.H * 0.015 * env;
      }
    }
    this.updateEyes(dt, false); // 브이·하트 때 웃는 눈은 뺌 (옆에서 보면 얼굴에서 떠 보여서) — 깜빡임만
    this.body.rotation.set(bp.rx + ox, twist, bp.rz + oz);
    this.body.position.y = bp.y + oy;
    // 떠다니는 효과 갱신
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      const q = f.t / f.dur;
      if (q >= 1) {
        this.root.remove(f.sp);
        f.sp.material.dispose();
        this.fx.splice(i, 1);
        continue;
      }
      f.sp.position.y = f.y + (f.rise || 0) * q;
      if (f.wobble) f.sp.position.x = f.x + Math.sin(f.t * 5 + f.seed) * 0.05;
      const s = f.pop ? f.size * (0.4 + q * 1.6) : f.size * Math.min(1, f.t / 0.15);
      f.sp.scale.set(s * f.aspect, s, 1);
      f.sp.material.opacity = f.pop ? 1 - q : Math.min(1, (1 - q) * 3);
    }
  }

  // 이모지/글자를 머리 근처에 띄우기 (캐릭터를 따라다님)
  addFx(content, o) {
    const tex = emojiTexture(content, o.text);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.renderOrder = 12;
    const f = { sp, t: 0, x: o.x || 0, y: o.y, seed: Math.random() * 6, aspect: tex.image.width / tex.image.height, ...o };
    sp.position.set(f.x, f.y, o.z || 0);
    this.root.add(sp);
    this.fx.push(f);
  }

  buildAnimated(src) {
    const inst = SkeletonUtils.clone(src.scene);
    this.body.add(inst);
    this.height = src.height;
    this.sitY = src.sitY;
    this.sitZ = src.sitZ;
    this.setTop(src.height + 0.16);
    this.bones = {};
    // 아기 걸음용: 다리 뼈의 기본(차렷) 자세를 기억해 둠
    this.legs = [];
    this.root.updateMatrixWorld(true); // 기본 자세에서 발목 높이 측정 (캐릭터 발바닥 기준)
    const ankles = [];
    inst.traverse((o) => {
      const m = o.name.match(/(Left|Right)(UpLeg|Leg|Foot)$/);
      if (!m) return;
      this.legs.push({ b: o, rest: o.quaternion.clone(), part: m[2] });
      if (m[2] === 'Foot') {
        ankles.push(o);
        this.ankleRestY = o.getWorldPosition(_v1).y - this.root.position.y;
      }
    });
    this.ankles = ankles;
    inst.traverse((o) => {
      const m = o.name.match(/(LeftArm|RightArm|LeftForeArm|RightForeArm|LeftHand|RightHand)$/);
      if (m) this.bones[m[1]] = o;
    });
    this.mixer = new THREE.AnimationMixer(inst);
    this.actions = {};
    for (const [key, clip] of Object.entries(src.clipMap)) this.actions[key] = this.mixer.clipAction(clip);
    this.toddleOn = src.toddle;
    this.still = src.still;
    this.idleTime = src.idleTime ?? null;
    this.walkAnim = src.walkAnim;
    this.cur = null;
    this.emoteT = 0;
    this.play('idle', 0);
    this.mixer.setTime(Math.random() * 3); // 모두 똑같이 움직이지 않도록 시작 시점을 섞음
  }

  // 동작 전환: 이전 동작은 서서히 빠지고 새 동작이 서서히 들어옴 (크로스페이드)
  play(key, fade = 0.25, once = false) {
    const a = this.actions[key] || this.actions.idle;
    if (!a) return;
    if (a === this.cur) {
      if (once) a.reset().play();
      return;
    }
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a;
  }

  updateAnimated(dt, speed, sitting) {
    if (this.rigp) return this.updateRigProc(dt, speed, sitting);
    if (this.proc) return this.updateProc(dt, speed, sitting);
    if (!this.mixer) return; // 아직 모델을 불러오는 중
    this.lastSitting = sitting;
    if (this.emoteT > 0) {
      this.emoteT -= dt;
      const interrupted = (!sitting && speed > 0.1) || this.emoteSitting !== sitting;
      if (this.emoteT > 0 && !interrupted) {
        this.mixer.update(dt);
        this.toddle(sitting);
        return this.applyPose(dt);
      }
      this.emoteT = 0;
    }
    const base = sitting ? 'sit' : speed > 0.1 ? 'walk' : 'idle';
    this.play(base, sitting || this.prevBase === 'sit' ? 0.35 : 0.2);
    this.prevBase = base;
    // 이동 속도에 맞춰 종종걸음 속도를 조절 (발 미끄러짐 줄이기)
    if (base === 'walk') this.cur.timeScale = clamp(speed / WALK, 0.3, 1.2) * this.walkAnim;
    else this.cur.timeScale = 1;
    // 가만히 모드: 걷기 외에는 한 자세로 멈춰 있기
    if (base === 'idle' && this.idleTime != null) (this.cur.time = this.idleTime), (this.cur.timeScale = 0);
    else if (this.still && base === 'sit') (this.cur.time = 0), (this.cur.timeScale = 0);
    this.mixer.update(dt);
    this.toddle(sitting);
    this.applyPose(dt);
  }

  // 걷기 애니메이션에서 다리 움직임을 줄여 무릎을 편 채 종종종 걷게 만듦
  toddle(sitting) {
    if (!this.toddleOn) return;
    const wa = this.actions.walk;
    const w = !sitting && wa ? wa.getEffectiveWeight() : 0;
    if (w < 0.001) {
      this.body.rotation.z *= 0.8;
      this.body.position.y *= 0.8;
      return;
    }
    for (const L of this.legs) {
      const keep = L.part === 'UpLeg' ? TODDLE.thigh : L.part === 'Leg' ? TODDLE.knee : TODDLE.foot;
      _q1.copy(L.b.quaternion);
      L.b.quaternion.copy(L.rest).slerp(_q1, 1 - w * (1 - keep));
    }
    // 걸음에 맞춰 좌우로 기우뚱 + 살짝 통통
    const ph = (wa.time / wa.getClip().duration) * Math.PI * 2;
    this.body.rotation.z = Math.sin(ph) * TODDLE.sway * w;
    let y = Math.abs(Math.sin(ph)) * TODDLE.bob * w;
    // 무릎을 펴면 발이 바닥 아래로 들어갈 수 있어서, 가장 낮은 발이 바닥에 닿도록 몸을 올려줌
    if (this.ankleRestY != null && this.ankles.length) {
      this.body.position.y = 0;
      this.body.updateMatrixWorld(true);
      const base = this.root.position.y;
      let low = Infinity;
      for (const a of this.ankles) low = Math.min(low, a.getWorldPosition(_v1).y - base);
      y += Math.max(0, this.ankleRestY - low) * w;
    }
    this.body.position.y = y;
  }

  // 애니메이션 위에 팔 포즈를 살짝 얹기 (브이, 서서 박수) — 작은 동작이라 직접 만듦
  applyPose(dt) {
    const p = this.pose;
    if (!p) return;
    p.t += dt;
    const w = Math.min(1, p.t / 0.25, (p.dur - p.t) / 0.3);
    if (w <= 0) {
      this.pose = null;
      return;
    }
    this.root.updateMatrixWorld(true);
    for (const [bone, dir] of Object.entries(POSES[p.type](p.t))) {
      const b = this.bones[bone], c = this.bones[CHILD[bone]];
      if (b && c) this.aim(b, c, dir, w);
    }
  }

  // 뼈(b)가 자식 뼈(c) 쪽으로 향하는 방향을 원하는 방향(dir)으로 돌림
  aim(b, c, dir, w) {
    const cur = _v3.subVectors(c.getWorldPosition(_v1), b.getWorldPosition(_v2)).normalize();
    const want = _v1.set(dir[0], dir[1], dir[2]).normalize().transformDirection(this.root.matrixWorld);
    _q1.setFromUnitVectors(cur, want);
    _q1.copy(_qI.identity().slerp(_q1, w));
    b.getWorldQuaternion(_q2).premultiply(_q1);
    b.parent.getWorldQuaternion(_q3).invert();
    b.quaternion.copy(_q3.multiply(_q2));
    b.updateMatrixWorld(true);
  }

  buildBlocky(name, role, color) {
    const hsh = hash(name || 'x');
    const skinM = mat(SKIN[hsh % SKIN.length]);
    const hairM = mat(HAIR[(hsh >> 3) % HAIR.length], { roughness: 0.9 });
    let topC, botC;
    if (role === 'grad') [topC, botC] = [color, '#2a2a33'];
    else if (role === 'teacher') [topC, botC] = ['#3b3f4a', '#2d3038'];
    else [topC, botC] = [color, '#3a4a66'];
    const topM = mat(topC, { roughness: 0.8 }), botM = mat(botC), shoeM = mat('#1b1b1f');

    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(0.12 * s, 0.85, 0);
      this.body.add(hip);
      box(hip, [0.17, 0.44, 0.19], [0, -0.22, 0], role === 'grad' ? topM : botM);
      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);
      box(knee, [0.15, 0.38, 0.17], [0, -0.19, 0], botM);
      box(knee, [0.16, 0.08, 0.27], [0, -0.39, 0.04], shoeM);
      this.legs.push({ hip, knee });
    }
    box(this.body, [0.48, 0.64, 0.28], [0, 1.15, 0], topM);
    if (role === 'grad') {
      const stoleM = mat('#d4a73c', { roughness: 0.5, metalness: 0.2 });
      box(this.body, [0.08, 0.55, 0.02], [-0.11, 1.17, 0.145], stoleM);
      box(this.body, [0.08, 0.55, 0.02], [0.11, 1.17, 0.145], stoleM);
    } else if (role === 'teacher') {
      box(this.body, [0.15, 0.55, 0.02], [0, 1.18, 0.142], mat('#ffffff'));
      box(this.body, [0.06, 0.42, 0.025], [0, 1.15, 0.152], mat(color));
    }
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(0.31 * s, 1.42, 0);
      this.body.add(sh);
      box(sh, [0.13, 0.52, 0.15], [0, -0.26, 0], topM);
      const hand = new THREE.Mesh(SPHERE, skinM);
      hand.scale.setScalar(0.075);
      hand.position.set(0, -0.57, 0);
      sh.add(hand);
      sh.userData.s = s;
      this.arms.push(sh);
    }
    const head = (this.head = new THREE.Group());
    head.position.set(0, 1.68, 0);
    this.body.add(head);
    const skull = new THREE.Mesh(SPHERE, skinM);
    skull.scale.setScalar(0.21);
    head.add(skull);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM);
    hair.scale.setScalar(0.225);
    hair.position.set(0, 0.02, -0.02);
    hair.rotation.x = -0.25;
    head.add(hair);
    const eyeM = mat('#1b1b1f');
    box(head, [0.035, 0.05, 0.02], [-0.075, 0.02, 0.198], eyeM);
    box(head, [0.035, 0.05, 0.02], [0.075, 0.02, 0.198], eyeM);
    box(head, [0.07, 0.014, 0.02], [0, -0.08, 0.196], mat('#a0524d'));
    const blush = mat('#f4a6a6', { roughness: 1 });
    box(head, [0.05, 0.025, 0.01], [-0.12, -0.04, 0.18], blush);
    box(head, [0.05, 0.025, 0.01], [0.12, -0.04, 0.18], blush);

    if (role === 'grad') {
      const cap = (this.cap = new THREE.Group());
      cap.position.set(0, 0.17, 0);
      head.add(cap);
      const capM = mat('#141418', { roughness: 0.6 });
      const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.1, 18), capM);
      cap.add(sk);
      box(cap, [0.52, 0.03, 0.52], [0, 0.065, 0], capM, Math.PI / 4);
      const btn = new THREE.Mesh(SPHERE, mat('#d4a73c'));
      btn.scale.setScalar(0.025);
      btn.position.y = 0.085;
      cap.add(btn);
      box(cap, [0.18, 0.012, 0.012], [0.09, 0.083, 0], mat('#d4a73c'));
      box(cap, [0.02, 0.18, 0.02], [0.18, -0.01, 0], mat('#f3d27a'));
    }
  }

  say(text) {
    this.clearBubble();
    this.bubble = makeBubble(text);
    this.bubble.position.y = this.bubbleY;
    this.root.add(this.bubble);
    this.bubbleT = 7;
  }
  clearBubble() {
    if (!this.bubble) return;
    this.root.remove(this.bubble);
    this.bubble.material.map.dispose();
    this.bubble.material.dispose();
    this.bubble = null;
  }
  playEmote(type) {
    if (this.proc || this.rigp) {
      const dur = { heart: 2.4, photo: 1.8, v: 2.0, wave: 2.4, dance: 3.6, jump: 1.6, thumb: 2.0 }[type];
      if (!dur) return;
      this.emo = { type, t: 0, dur };
      if (type === 'photo') this.addFx('📸', { y: this.height * 0.6, z: 0.28, size: 0.2, dur: 1.6 });
      if (type === 'thumb') this.addFx('👍', { y: this.height * 0.72, x: -0.46, z: 0.05, size: 0.22, dur: 1.9 });
      if (type === 'v' && !this.rigp) this.addFx('✌️', { y: this.height * 0.7, x: -0.46, z: 0.05, size: 0.18, dur: 1.9 }); // 머리 옆 바깥쪽 (얼굴·모자에 겹치지 않게)
      return;
    }
    if (this.model) {
      if (!this.mixer) return;
      const sitting = !!this.lastSitting;
      if (type === 'clap' && sitting && this.actions.sitClap) {
        this.play('sitClap', 0.2, true);
        this.emoteT = Math.min(3.3, this.actions.sitClap.getClip().duration);
        this.emoteSitting = true;
      } else if (type === 'wave' && !sitting && this.actions.wave) {
        this.play('wave', 0.2, true);
        this.emoteT = 2.6;
        this.emoteSitting = false;
      } else if (type === 'wave' || type === 'clap' || type === 'v' || type === 'cap') {
        this.pose = { type: type === 'clap' ? 'clap' : 'v', t: 0, dur: 2.2 };
      }
      return;
    }
    const dur = { clap: 3, wave: 2.4, cap: 1.8, confetti: 1.4 }[type] || 2;
    this.emote = { type, t: 0, dur };
  }
  dispose() {
    this.disposed = true;
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
    }
    this.clearBubble();
    this.setItem(null);
    this.label.material.map.dispose();
    this.label.material.dispose();
  }

  update(dt, speed, sitting) {
    this.t += dt;
    if (this.model) this.updateAnimated(dt, speed, sitting);
    else this.updateBlocky(dt, speed, sitting);
    if (this.prop) this.prop.update(dt, speed, this);
    this.shadow.position.y = sitting ? -this.sitY + 0.02 : 0.02 - this.root.position.y + (this.groundY ?? this.root.position.y);
    if (this.bubble) {
      this.bubbleT -= dt;
      if (this.bubbleT <= 0) this.clearBubble();
      else this.bubble.material.opacity = Math.min(1, this.bubbleT);
    }
  }

  updateBlocky(dt, speed, sitting) {
    const k = 14;
    const [L0, L1] = this.legs;
    let arm = [
      { x: 0, z: 0 },
      { x: 0, z: 0 },
    ];
    let bodyY = 0;

    if (sitting) {
      for (const l of this.legs) {
        l.hip.rotation.x = damp(l.hip.rotation.x, -Math.PI / 2, k, dt);
        l.knee.rotation.x = damp(l.knee.rotation.x, Math.PI / 2, k, dt);
      }
      arm = [
        { x: -0.6, z: 0.1 },
        { x: -0.6, z: -0.1 },
      ];
    } else if (speed > 0.1) {
      this.phase += dt * (4 + speed * 1.6);
      const sw = Math.min(1, speed / 3) * (speed > 4.5 ? 0.9 : 0.6);
      const s = Math.sin(this.phase);
      L0.hip.rotation.x = damp(L0.hip.rotation.x, s * sw, 20, dt);
      L1.hip.rotation.x = damp(L1.hip.rotation.x, -s * sw, 20, dt);
      L0.knee.rotation.x = damp(L0.knee.rotation.x, Math.max(0, -s) * sw * 1.4, 20, dt);
      L1.knee.rotation.x = damp(L1.knee.rotation.x, Math.max(0, s) * sw * 1.4, 20, dt);
      arm = [
        { x: -s * sw * 0.9, z: 0 },
        { x: s * sw * 0.9, z: 0 },
      ];
      bodyY = Math.abs(Math.cos(this.phase)) * 0.05;
    } else {
      for (const l of this.legs) {
        l.hip.rotation.x = damp(l.hip.rotation.x, 0, k, dt);
        l.knee.rotation.x = damp(l.knee.rotation.x, 0, k, dt);
      }
      const br = Math.sin(this.t * 1.8) * 0.03;
      arm = [
        { x: br, z: -0.06 },
        { x: br, z: 0.06 },
      ];
    }

    // 이모트
    let capY = 0.17, capRX = 0, capRY = 0;
    const e = this.emote;
    if (e) {
      e.t += dt;
      const p = e.t / e.dur;
      if (p >= 1) this.emote = null;
      else if (e.type === 'clap') {
        const c = 0.5 + 0.13 * Math.sin(e.t * 26);
        arm = [
          { x: -1.25, z: c },
          { x: -1.25, z: -c },
        ];
      } else if (e.type === 'wave') {
        arm[1] = { x: 0, z: 2.6 + 0.35 * Math.sin(e.t * 11) };
      } else {
        const up = Math.sin(Math.min(1, p * 3) * Math.PI * 0.5);
        arm = [
          { x: 0, z: -2.7 * up },
          { x: 0, z: 2.7 * up },
        ];
        if (e.type === 'cap' && this.cap) {
          capY = 0.17 + 3.2 * 4 * p * (1 - p);
          capRY = p * 12;
          capRX = Math.sin(p * Math.PI) * 0.6;
        }
        if (!sitting && e.type !== 'cap') bodyY = Math.abs(Math.sin(p * Math.PI * 2)) * 0.18;
      }
    }
    this.arms.forEach((a, i) => {
      a.rotation.x = damp(a.rotation.x, arm[i].x, 18, dt);
      a.rotation.z = damp(a.rotation.z, arm[i].z, 18, dt);
    });
    if (this.cap) {
      this.cap.position.y = capY;
      this.cap.rotation.set(capRX, capRY, 0);
    }
    this.body.position.y = damp(this.body.position.y, bodyY, 20, dt);
  }
}

// ---------------------------------------------------------------- 이모지 효과
const emojiCache = new Map();
function emojiTexture(content, isText) {
  const key = content + (isText ? 't' : '');
  if (emojiCache.has(key)) return emojiCache.get(key);
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const font = isText ? `800 72px ${FONT}` : `96px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(content).width) + (isText ? 48 : 16);
  c.width = w;
  c.height = 120;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (isText) {
    g.fillStyle = '#fff';
    roundRect(g, 0, 10, w, 100, 50);
    g.fill();
    g.fillStyle = '#1d2b53';
  }
  g.fillText(content, w / 2, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  emojiCache.set(key, t);
  return t;
}
function flashScreen() {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:30;pointer-events:none;opacity:.85;transition:opacity .45s';
  document.body.append(d);
  requestAnimationFrame(() => requestAnimationFrame(() => (d.style.opacity = 0)));
  setTimeout(() => d.remove(), 600);
}

// ---------------------------------------------------------------- 꽃가루
const bursts = [];
const CONF_COLORS = ['#f4c542', '#ff8fab', '#7ec8e3', '#ffffff', '#9be38a', '#c084fc'].map((c) => new THREE.Color(c));
function spawnConfetti(x, y, z) {
  const N = 220, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), vel = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos.set([x + rand(-0.2, 0.2), y, z + rand(-0.2, 0.2)], i * 3);
    const a = rand(0, Math.PI * 2), sp = rand(0.5, 3.2);
    vel.set([Math.cos(a) * sp, rand(4, 8), Math.sin(a) * sp], i * 3);
    const c = CONF_COLORS[i % CONF_COLORS.length];
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.08, vertexColors: true, transparent: true }));
  scene.add(pts);
  bursts.push({ pts, vel, t: 0 });
}
function updateConfetti(dt) {
  for (let b = bursts.length - 1; b >= 0; b--) {
    const B = bursts[b];
    B.t += dt;
    const p = B.pts.geometry.attributes.position, a = p.array, v = B.vel;
    for (let i = 0; i < a.length; i += 3) {
      v[i + 1] = Math.max(v[i + 1] - 9 * dt, -0.9);
      v[i] *= 0.985;
      v[i + 2] *= 0.985;
      a[i] += (v[i] + Math.sin(B.t * 6 + i) * 0.3) * dt;
      a[i + 1] = Math.max(0.02, a[i + 1] + v[i + 1] * dt);
      a[i + 2] += v[i + 2] * dt;
    }
    p.needsUpdate = true;
    B.pts.material.opacity = clamp(8 - B.t, 0, 1);
    if (B.t > 8) {
      scene.remove(B.pts);
      B.pts.geometry.dispose();
      B.pts.material.dispose();
      bursts.splice(b, 1);
    }
  }
}

// ---------------------------------------------------------------- UI
let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.style.opacity = 0), 2200);
}
function logChat(name, text, sys = false) {
  const el = document.createElement('div');
  if (sys) {
    el.className = 'sys';
    el.textContent = text;
  } else {
    const b = document.createElement('b');
    b.textContent = name;
    el.append(b, document.createTextNode(text));
  }
  const log = $('chatlog');
  log.append(el);
  while (log.children.length > 40) log.firstChild.remove();
}
let announceTimer;
function announce(name, text) {
  $('anwho').textContent = `🎤 ${name}님의 단상 발언`;
  $('anmsg').textContent = text;
  const a = $('announce');
  a.classList.remove('hidden');
  a.style.opacity = 1;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    a.style.opacity = 0;
    setTimeout(() => a.classList.add('hidden'), 400);
  }, 9000);
}

// 입장 화면
$('jschool').textContent = `${CONFIG.schoolName} · ${CONFIG.ceremonyTitle}`;
$('hudtitle').textContent = `🏫 ${CONFIG.schoolName} 운동장${ROOM !== 'main' ? ` (${ROOM})` : ''}`;
const COLORS = ['#1d2b53', '#111827', '#7a1f2b', '#1f5f3f', '#5b3b8c', '#2563eb', '#db6d8c', '#c2862b'];
const saved = JSON.parse(localStorage.getItem('grad-profile') || '{}');
let pickRole = saved.role || 'grad', pickColor = saved.color || COLORS[0], pickChar = CHARACTERS[saved.char] ? saved.char : DEFAULT_CHAR;
[...$('chars').children].forEach((b) => {
  b.classList.toggle('on', b.dataset.char === pickChar);
  b.onclick = () => {
    pickChar = b.dataset.char;
    [...$('chars').children].forEach((x) => x.classList.toggle('on', x === b));
    getChar(pickChar, true); // 고르는 순간 미리 불러오기
  };
});
getChar(pickChar, true);
$('nameinput').value = saved.name || '';
const sw = $('swatches');
COLORS.forEach((c) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.style.background = c;
  b.onclick = () => {
    pickColor = c;
    [...sw.children].forEach((x) => x.classList.toggle('on', x === b));
  };
  if (c === pickColor) b.classList.add('on');
  sw.append(b);
});
pickRole = 'grad'; // 학부모·선생님 선택은 없음 — 모두 졸업생
[...$('roles').querySelectorAll('[data-role]')].forEach((b) => {
  b.classList.toggle('on', b.dataset.role === pickRole);
  b.onclick = () => {
    pickRole = b.dataset.role;
    [...$('roles').children].forEach((x) => x.classList.toggle('on', x === b));
  };
});
$('joinform').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('nameinput').value.trim().slice(0, 12);
  if (!name) return;
  localStorage.setItem('grad-profile', JSON.stringify({ name, role: pickRole, color: pickColor, char: pickChar }));
  start(name, pickRole, pickColor, pickChar);
});
$('share').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    toast('초대 링크를 복사했어요 🔗');
  } catch {
    prompt('이 링크를 공유하세요', location.href);
  }
};

// ---------------------------------------------------------------- 게임 상태
const me = { id: null, joined: false, x: 0, y: 0, z: 19.5, ry: Math.PI, vy: 0, groundY: 0, speed: 0, sitting: null, sitTime: 0, avatar: null };
const remotes = new Map();
const seatOwner = new Map(); // seat -> remote id
const cam = { yaw: 0, pitch: 0.3, dist: 3.2, target: new THREE.Vector3(0, 2, 0) };
const keys = {};
let net = null;
let atPodium = false;

async function start(name, role, color, char = DEFAULT_CHAR) {
  if (me.joined || me.starting) return; // 입장 버튼 중복 클릭 방지
  me.starting = true;
  me.name = name;
  me.role = role;
  me.color = color;
  me.x = rand(-3, 3);
  me.z = 19.5;
  me.char = char;
  $('enter').textContent = '캐릭터 불러오는 중…';
  await getChar(char, true); // 내 캐릭터는 다 불러온 뒤 입장 (앉기 높이 계산에 필요)
  me.avatar = new Avatar({ name, role, color, char, local: true });
  scene.add(me.avatar.root);
  me.joined = true;
  cam.target.set(me.x, 1.5, me.z);
  $('join').classList.add('hidden');
  ['hud', 'bar', 'rallyBtn', 'friendBtn'].forEach((id) => $(id).classList.remove('hidden'));
  if (!isTouch) {
    $('help').classList.remove('hidden');
    foldLater($('help'));
  }
  logChat('', isTouch ? '왼쪽 화면을 끌어서 이동, 오른쪽을 끌어서 시점을 돌려요.' : '눈 내리는 운동장 축제! 풍등 · 학사모 · 시상대 · 타임캡슐 · 추억 저장소 · 문방구 · 눈사람을 둘러보세요 (4번은 춤추기!)', true);
  net = new Net();
  net.connect();
  canvas.focus();
}

function seatFree(i) {
  return !seatOwner.has(i);
}
function nearestSeat() {
  let best = -1, bd = 1.7;
  seats.forEach((s, i) => {
    if (!seatFree(i) || Math.abs(s.y - me.groundY) > 0.5) return;
    const d = Math.hypot(s.x - me.x, s.z - me.z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}
function sitOn(i) {
  const s = seats[i];
  if (!s || !me.joined) return;
  if (!seatFree(i)) return toast('이미 다른 사람이 앉아 있어요');
  me.sitting = i;
  me.sitTime = performance.now();
  // 앉기 동작의 엉덩이 위치가 의자 좌판 가운데에 오도록 (모델마다 자동 계산된 값)
  const back = me.avatar.model ? me.avatar.sitZ + 0.04 : 0.1;
  me.x = s.x - Math.sin(s.ry) * back;
  me.z = s.z - Math.cos(s.ry) * back;
  me.y = s.y + me.avatar.sitY;
  me.groundY = s.y;
  me.ry = s.ry;
  me.vy = 0;
  cam.yaw = s.ry + Math.PI;
  net?.send({ t: 'sit', seat: i });
  sendMove(true);
  updateSitLabel();
}
function standUp(send = true) {
  if (me.sitting == null) return;
  const s = seats[me.sitting];
  me.sitting = null;
  me.x = s.x + Math.sin(s.ry) * 0.72;
  me.z = s.z + Math.cos(s.ry) * 0.72;
  me.groundY = groundHeight(me.x, me.z);
  me.y = me.groundY;
  if (send) net?.send({ t: 'stand' });
  sendMove(true);
  updateSitLabel();
}
function toggleSit() {
  if (me.sitting != null) return standUp();
  const i = nearestSeat();
  if (i >= 0) sitOn(i);
  else toast('가까운 빈 의자로 가거나, 의자를 클릭해 주세요');
}
function updateSitLabel() {
  $('sitlabel').textContent = me.sitting != null ? '일어서기' : '앉기';
}
function doEmote(e) {
  if (!me.joined) return;
  me.avatar.playEmote(e);
  if (e === 'confetti') spawnConfetti(me.x, me.y + (me.avatar.height || 1.6) + 0.5, me.z);
  if (e === 'cap') tossCap(me.avatar);
  if (e === 'gacha') me.avatar.addFx('🎁', { y: (me.avatar.height || 1) + 0.45, size: 0.3, dur: 1.4, rise: 0.3 });
  net?.send({ t: 'emote', e });
}
function sendChat(text) {
  text = text.trim().slice(0, 200);
  if (!text) return;
  me.avatar.say(text);
  logChat(me.name, text);
  if (atPodium) announce(me.name, text);
  net?.send({ t: 'chat', text, podium: atPodium });
}

// ---------------------------------------------------------------- 네트워크
class Net {
  constructor() {
    this.ws = null;
    this.retry = 0;
    this.stopped = false;
  }
  status(state, text) {
    $('netdot').className = 'dot ' + state;
    $('nettext').textContent = text;
  }
  connect() {
    if (location.protocol === 'file:') return this.status('off', '혼자 보기 (서버 없음)');
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${encodeURIComponent(ROOM)}`;
    this.status('', '연결 중…');
    let ws;
    try {
      ws = this.ws = new WebSocket(url);
    } catch {
      return this.reconnect();
    }
    ws.onopen = () => {
      this.retry = 0;
      this.send({ t: 'join', name: me.name, role: me.role, color: me.color, char: me.char, uid: myUid, hostKey: localStorage.getItem('grad-host:' + ROOM) || undefined, x: me.x, z: me.z, r: me.ry });
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      onMessage(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      me.id = null;
      this.reconnect();
    };
  }
  reconnect() {
    if (this.stopped) return;
    this.status('off', '연결 끊김 · 다시 연결 중');
    const delay = Math.min(8000, 1000 * 2 ** this.retry++);
    setTimeout(() => this.connect(), delay);
  }
  send(o) {
    if (this.ws && this.ws.readyState === 1 && (me.id || o.t === 'join')) this.ws.send(JSON.stringify(o));
  }
}

function addRemote(p) {
  if (p.id === me.id) return;
  removeRemote(p.id);
  const avatar = new Avatar(p);
  avatar.root.position.set(p.x, p.y, p.z);
  avatar.root.rotation.y = p.r;
  scene.add(avatar.root);
  remotes.set(p.id, { avatar, uid: p.uid, name: p.name, tx: p.x, ty: p.y, tz: p.z, tr: p.r, a: p.a, seat: p.seat });
  if (p.uid && myStamps.has(p.uid)) avatar.setStamped(true);
  if (p.item) avatar.setItem(p.item, false, p.itemC || 0);
  if (p.title) avatar.setTitle(p.title);
  if (p.seat != null) seatOwner.set(p.seat, p.id);
}
function removeRemote(id) {
  const r = remotes.get(id);
  if (!r) return;
  scene.remove(r.avatar.root);
  r.avatar.dispose();
  if (r.seat != null && seatOwner.get(r.seat) === id) seatOwner.delete(r.seat);
  remotes.delete(id);
}
function updateCount() {
  $('count').textContent = remotes.size + 1;
}

function onMessage(m) {
  switch (m.t) {
    case 'gb':
      gbEntries.push(m.entry);
      drawGuestbook(gbEntries);
      if (!$('gbModal').classList.contains('hidden')) renderGbList();
      if (m.entry.name !== me.name) logChat('', '✍️ ' + m.entry.name + '님이 방명록을 남겼어요', true);
      break;
    case 'gphoto':
      startGroupPhoto(m);
      break;
    case 'fw_show':
      startFwShow(m);
      break;
    case 'school':
      setSchoolName(m.name, m.no);
      toast('🏫 「' + CONFIG.schoolName + ' ' + CONFIG.ceremonyTitle + '」(으)로 바뀌었어요');
      break;
    case 'banner':
      setBannerText(m.text);
      toast('🎀 현수막이 「' + m.text + '」(으)로 바뀌었어요');
      break;
    case 'capsule_ok':
      toast('🕰️ 타임캡슐을 묻었어요! ' + m.years + '년 뒤에 열 수 있어요');
      net.send({ t: 'capsule_list' });
      break;
    case 'capsule_err':
      toast(m.msg);
      break;
    case 'capsules':
      renderCapsules(m.list || [], m.count || 0);
      break;
    case 'balloon':
      spawnBalloon(m.b);
      if (m.b.name !== me.name) logChat('', '🏮 ' + m.b.name + '님이 소원 풍등을 날렸어요', true);
      break;
    case 'stamped':
      onStamped(m.other);
      break;
    case 'welcome': {
      myStamps = new Map((m.stamps || []).map((x) => [x.uid, x.name]));
      setTimeout(() => (myStamps.size >= 3 ? rallyMark('friends') : renderRally()), 0);
      updateFriendBtn();
      (m.balloons || []).forEach(spawnBalloon);
      gbEntries = m.guestbook || [];
      drawGuestbook(gbEntries);
      me.id = m.id;
      for (const id of [...remotes.keys()]) removeRemote(id);
      seatOwner.clear();
      m.players.forEach(addRemote);
      net.status('on', '실시간 연결됨');
      if (m.schoolName || m.gradNo) setSchoolName(m.schoolName || CONFIG.schoolName, m.gradNo);
      if (!me.greeted) (me.greeted = true), logChat('', `🎓 ${CONFIG.schoolName} ${CONFIG.ceremonyTitle}에 오신 걸 환영해요!`, true); // 방장이 정한 학교 이름을 받은 뒤 인사
      if (m.bannerText) setBannerText(m.bannerText);
      onHostWelcome(m);
      updateCount();
      if (me.item) net.send({ t: 'hold', item: me.item, c: me.itemC || 0 });
      setSnowmen(m.snowmen);
      if (m.mgTop) for (const k of ['flake', 'bell']) (mgTop[k] = m.mgTop[k] || []), redrawMgBoard(k);
      setSlides(m.slides);
      setDraws(m.draws);
      if (me.title) net.send({ t: 'title', title: me.title });
      if (me.sitting != null) {
        if (seatOwner.has(me.sitting)) standUp(false);
        else net.send({ t: 'sit', seat: me.sitting });
      }
      sendMove(true);
      break;
    }
    case 'join':
      addRemote(m.p);
      updateCount();
      logChat('', `👋 ${m.p.name}님이 입장했어요`, true);
      break;
    case 'leave': {
      const r = remotes.get(m.id);
      if (r) logChat('', `${r.name}님이 나갔어요`, true);
      removeRemote(m.id);
      updateCount();
      break;
    }
    case 'ms':
      for (const [id, x, y, z, r, a] of m.l) {
        if (id === me.id) continue;
        const p = remotes.get(id);
        if (!p) continue;
        const at = p.avatar.root.position;
        Object.assign(p, { tx: x, ty: y, tz: z, tr: r, a, sp: Math.hypot(x - at.x, z - at.z) / 0.24 });
      }
      break;
    case 'sit': {
      const p = remotes.get(m.id);
      if (!p) break;
      if (p.seat != null && seatOwner.get(p.seat) === m.id) seatOwner.delete(p.seat);
      p.seat = m.seat;
      seatOwner.set(m.seat, m.id);
      if (me.sitting === m.seat) {
        standUp(false);
        toast('다른 사람이 먼저 앉았어요');
      }
      break;
    }
    case 'stand': {
      const p = remotes.get(m.id);
      if (p && p.seat != null) {
        if (seatOwner.get(p.seat) === m.id) seatOwner.delete(p.seat);
        p.seat = null;
      }
      break;
    }
    case 'sitFail':
      if (me.sitting === m.seat) {
        standUp(false);
        toast('이미 다른 사람이 앉아 있어요');
      }
      break;
    case 'chat': {
      const p = remotes.get(m.id);
      if (!p) break;
      p.avatar.say(m.text);
      logChat(p.name, m.text);
      if (m.podium) announce(p.name, m.text);
      break;
    }
    case 'title': {
      const r = remotes.get(m.id);
      if (!r) break;
      r.avatar.setTitle(m.title);
      spawnConfetti(r.tx, r.ty + (r.avatar.height || 1) + 0.5, r.tz);
      logChat('', `🏆 ${r.name}님이 「${m.title}」을 받았어요!`, true);
      break;
    }
    case 'snowman_new':
      addMiniSnow(m.sm, true);
      if (m.sm.uid !== myUid) logChat('', `⛄ ${m.sm.name}님이 눈사람을 만들었어요!`, true);
      else if (m.redo) toast('⛄ 눈사람을 새로 만들었어요!');
      break;
    case 'mg_top':
      mgTop[m.game] = m.list || [];
      redrawMgBoard(m.game);
      if (m.game === 'bell') ringWorldBells();
      if (m.who && m.who !== me.name) logChat('', `${m.game === 'bell' ? '🔔' : '❄️'} ${m.who}님이 ${MG_INFO[m.game].mark} ${m.score}점!`, true);
      break;
    case 'snowman_dup':
      toast('⛄ 눈사람은 한 사람당 하나예요!');
      break;
    case 'slides':
      setSlides(m.ids);
      break;
    case 'draws':
      setDraws(m.list);
      break;
    case 'hold': {
      remotes.get(m.id)?.avatar.setItem(m.item, false, m.c || 0);
      break;
    }
    case 'emote': {
      const p = remotes.get(m.id);
      if (!p) break;
      p.avatar.playEmote(m.e);
      if (m.e === 'confetti') spawnConfetti(p.tx, p.ty + (p.avatar.height || 1.6) + 0.5, p.tz);
      if (m.e === 'cap') tossCap(p.avatar);
      if (m.e === 'gacha') p.avatar.addFx('🎁', { y: (p.avatar.height || 1) + 0.45, size: 0.3, dur: 1.4, rise: 0.3 });
      break;
    }
    case 'wiped':
      // 선생님이 방 기록을 모두 지움 → 이 기기의 도장도 비우고 새로 시작
      localStorage.removeItem('grad-rally:' + ROOM);
      net.stopped = true;
      toast('🧹 선생님이 방 기록을 모두 지웠어요. 새로 시작할게요!');
      setTimeout(() => location.reload(), 1800);
      break;
    case 'full':
      net.stopped = true;
      net.status('off', '운동장이 가득 찼어요');
      toast('운동장 정원이 가득 찼어요. 잠시 후 다시 들어와 주세요.');
      break;
  }
}

let lastSent = { x: 0, y: 0, z: 0, r: 0, a: -1 }, sendTimer = 0;
function animCode() {
  if (me.sitting != null) return 3;
  return me.speed > 0.1 ? 1 : 0;
}
function sendMove(force = false) {
  if (!net || !me.id) return;
  const s = { x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), r: +me.ry.toFixed(2), a: animCode() };
  const changed = force || Math.abs(s.x - lastSent.x) > 0.01 || Math.abs(s.z - lastSent.z) > 0.01 || Math.abs(s.y - lastSent.y) > 0.01 || Math.abs(s.r - lastSent.r) > 0.02 || s.a !== lastSent.a;
  if (!changed) return;
  lastSent = s;
  net.send({ t: 'm', ...s });
}

// ---------------------------------------------------------------- 방명록
let gbEntries = [];
function nearGuestbook() {
  return me.joined && me.sitting == null && Math.hypot(me.x - GB_SPOT.x, me.z - GB_SPOT.z) < 2.2;
}
function renderGbList() {
  const list = $('gbList');
  list.replaceChildren();
  if (!gbEntries.length) {
    const p = document.createElement('p');
    p.className = 'gb-empty';
    p.textContent = '아직 메시지가 없어요. 첫 번째 축하를 남겨보세요!';
    list.append(p);
  }
  for (const e of [...gbEntries].reverse()) {
    const d = document.createElement('div');
    d.className = 'gb-item';
    const n = document.createElement('b');
    n.textContent = e.name;
    const t = document.createElement('span');
    t.textContent = new Date(e.ts).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const p = document.createElement('p');
    p.textContent = e.text;
    d.append(n, t, p);
    list.append(d);
  }
}
// 내가 쓴 방명록이 있는지 (예전 쪽지는 기기 ID가 없어서 이름으로)
function myGb() {
  return gbEntries.some((e) => (e.uid ? e.uid === myUid : e.name === me.name));
}
// 🗒️ 방명록 감상 화면: 친구들 쪽지를 예쁜 카드 벽으로
function openGbView() {
  if (!me.joined) return;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  const wall = $('gbWall');
  wall.replaceChildren();
  $('gbViewCount').textContent = gbEntries.length + '개의 마음';
  if (!gbEntries.length) {
    const p = document.createElement('p');
    p.className = 'wall-empty';
    p.textContent = '아직 쪽지가 없어요. 첫 번째 축하를 남겨 보세요!';
    wall.append(p);
  }
  [...gbEntries].reverse().forEach((e, i) => {
    const st = noteStyle(e), mine = e.uid ? e.uid === myUid : e.name === me.name;
    const card = document.createElement('article');
    card.className = 'note-card' + (mine ? ' mine' : '');
    card.style.cssText = `--a:${st.bg[0]};--b:${st.bg[1]};--tape:${st.tape};--ink:${st.ink};--rot:${noteRot(e)}deg;--d:${Math.min(i, 24) * 40}ms`;
    const tape = document.createElement('i');
    const name = document.createElement('b');
    name.textContent = '💌 ' + e.name;
    const p = document.createElement('p');
    p.textContent = e.text;
    const foot = document.createElement('footer');
    const t = document.createElement('time');
    t.textContent = new Date(e.ts).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const stk = document.createElement('span');
    stk.textContent = st.sticker;
    foot.append(t, stk);
    card.append(tape, name, p, foot);
    if (mine) {
      const me2 = document.createElement('em');
      me2.textContent = '내 쪽지';
      card.append(me2);
    }
    wall.append(card);
  });
  $('gbView').classList.remove('hidden');
}
function closeGbView() {
  $('gbView').classList.add('hidden');
  canvas.focus();
}
$('gbViewClose').onclick = closeGbView;
$('gbViewWrite').onclick = () => {
  closeGbView();
  openGbForm();
};
$('gbView').addEventListener('pointerdown', (e) => e.target === $('gbView') && closeGbView());
// 게시판 앞에서 E · 게시판 클릭: 이미 썼으면 감상 화면, 아니면 쓰기
function openGuestbook() {
  if (!me.joined) return;
  if (myGb()) return openGbView();
  openGbForm();
}
function openGbForm() {
  if (!me.joined) return;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  renderGbList();
  $('gbModal').classList.remove('hidden');
  setTimeout(() => $('gbText').focus(), 50);
}
function closeGuestbook() {
  $('gbModal').classList.add('hidden');
  canvas.focus();
}
$('gbClose').onclick = closeGuestbook;
$('gbModal').addEventListener('pointerdown', (e) => e.target === $('gbModal') && closeGuestbook());
$('gbForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('gbText').value.trim();
  if (!text) return;
  if (!net || !net.ws || net.ws.readyState !== 1) return toast('서버에 연결된 뒤에 남길 수 있어요');
  net.send({ t: 'gb_add', text });
  rallyMark('gb');
  $('gbText').value = '';
  toast('✍️ 방명록에 남겼어요');
  // 쓰고 나면 친구들 쪽지 사이에 내 쪽지가 붙은 모습 보여 주기
  closeGuestbook();
  setTimeout(openGbView, 400);
});

// ---------------------------------------------------------------- 포토존 (5초 뒤 자동 촬영 → 이미지 저장)
const photo = { active: false, done: false, t: 0 };
function updatePhotoZone(dt) {
  const inZone = me.sitting == null && Math.hypot(me.x - PHOTO_SPOT.x, me.z - PHOTO_SPOT.z) < 0.75;
  const el = $('photoCount');
  if (!inZone) {
    photo.active = photo.done = false;
    el.classList.add('hidden');
    return;
  }
  if (photo.done) return;
  if (!photo.active) Object.assign(photo, { active: true, t: 5 });
  if (me.speed < 0.05) me.ry = dampAngle(me.ry, 0, 6, dt); // 카메라 쪽(입구 쪽)을 보도록
  photo.t -= dt;
  el.classList.remove('hidden');
  el.querySelector('b').textContent = Math.max(1, Math.ceil(photo.t));
  if (photo.t <= 0) {
    photo.done = true;
    el.classList.add('hidden');
    takePhoto();
    rallyMark('photo');
  }
}
function takePhoto() {
  // 포토존 벽을 배경으로 정면에서 찍는 카메라
  const W = renderer.domElement.width, H = renderer.domElement.height;
  const pc = new THREE.PerspectiveCamera(40, W / H, 0.1, 300);
  pc.position.set(PHOTO_SPOT.x, 1.05, PHOTO_SPOT.z + 3.0);
  pc.lookAt(PHOTO_SPOT.x, 1.0, PHOTO_SPOT.z - 0.6);
  renderer.render(scene, pc);
  const dataUrl = renderer.domElement.toDataURL('image/png'); // 같은 프레임 안에서 바로 읽어야 함
  flashScreen();
  const shot = new Image();
  shot.onload = () => {
    // 아래쪽에 학교 이름·날짜 띠를 붙인 사진으로
    const bar = Math.round(H * 0.09);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H + bar;
    const g = c.getContext('2d');
    g.drawImage(shot, 0, 0);
    g.fillStyle = '#fffaf0';
    g.fillRect(0, H, W, bar);
    g.fillStyle = '#1d2b53';
    g.font = '800 ' + Math.round(bar * 0.38) + 'px ' + FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🎓 ' + CONFIG.schoolName + ' ' + CONFIG.ceremonyTitle + ' · ' + new Date().toLocaleDateString('ko-KR'), W / 2, H + bar / 2, W - 40);
    c.toBlob((blob) => savePhoto(blob, c.toDataURL('image/jpeg', 0.7)), 'image/png');
  };
  shot.src = dataUrl;
}
function savePhoto(blob, preview) {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  const name = '졸업식_포토_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click(); // 자동 저장 (휴대폰은 다운로드 → 갤러리/사진 앱에서 볼 수 있음)
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  $('photoImg').src = preview;
  $('photoPreview').classList.remove('hidden');
  $('photoShare').onclick = async () => {
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '졸업식 사진' });
      } catch {}
    } else toast('사진이 다운로드 폴더에 저장되었어요');
  };
  toast('📸 찰칵! 사진이 저장되었어요');
}
$('photoClose').onclick = () => $('photoPreview').classList.add('hidden');

// ---------------------------------------------------------------- 🏮 소원 풍등 (5분 동안 천장에)
const BALLOON_LIFE = 5 * 60 * 1000;
const balloonMap = new Map();
const lanternGeo = new THREE.CylinderGeometry(0.2, 0.15, 0.42, 12, 1, true);
const lanternHitGeo = new THREE.SphereGeometry(0.8, 8, 6);
const lanternHitMat = new THREE.MeshBasicMaterial({ visible: false });
// 풍등마다 고정된 랜덤 값 (id가 비슷해도 값이 고르게 흩어지도록 섞는 해시)
function seeded(id, k) {
  let h = 2166136261;
  for (const ch of id + ':' + k) (h ^= ch.charCodeAt(0)), (h = Math.imul(h, 16777619));
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
// 풍등 색 12가지: 다홍 · 주황 · 노랑 · 연두 · 초록 · 청록 · 하늘 · 파랑 · 보라 · 자홍 · 분홍 · 크림 (풍등마다 하나, 모두에게 같은 색)
const LANTERN_COLORS = ['#ff4f6d', '#ff9f43', '#ffd93d', '#a0e426', '#4cd47a', '#00c9c8', '#62c6ff', '#4d7dff', '#9b5de5', '#f15bb5', '#ff9ad5', '#fff1c9'];
// 소원 없이 떠오르는 풍등: 10초마다 하나씩 풍등 부스에서 (시계 기준이라 모두 같은 하늘)
const AMBIENT_EVERY = 10000, AMBIENT_LIFE = 150 * 1000;
let ambientK = 0;
function spawnAmbientLanterns() {
  const booth = BOOTHS.find((x) => x.key === 'lantern');
  if (!booth) return;
  const k = Math.floor(Date.now() / AMBIENT_EVERY);
  if (!ambientK) ambientK = k - Math.floor(AMBIENT_LIFE / AMBIENT_EVERY);
  for (; ambientK < k; ambientK++) {
    const id = 'amb' + (ambientK + 1);
    spawnBalloon({ id, ts: (ambientK + 1) * AMBIENT_EVERY, x: booth.x - 1.4 + seeded(id, 'a') * 0.6, z: booth.z + (seeded(id, 'b') - 0.5) * 2, ambient: true, life: AMBIENT_LIFE });
  }
}
function spawnBalloon(b) {
  const life = b.life || BALLOON_LIFE;
  if (balloonMap.has(b.id) || Date.now() - b.ts > life) return;
  const g = new THREE.Group();
  const lc = LANTERN_COLORS[Math.floor(seeded(b.id, 'c') * LANTERN_COLORS.length)];
  const paper = new THREE.Mesh(lanternGeo, new THREE.MeshBasicMaterial({ color: lc, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
  const flame = new THREE.Mesh(SPHERE, new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, toneMapped: false }));
  flame.scale.setScalar(0.06);
  flame.position.y = -0.16;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(lc).lerp(new THREE.Color('#ffd9a0'), 0.15), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  glow.scale.setScalar(1.6);
  const hit = new THREE.Mesh(lanternHitGeo, lanternHitMat);
  hit.userData.balloon = b;
  // 소원 글씨 (풍등 위에 붙어서 같이 움직임 · 멀리 있어도 읽히게 화면 크기 고정)
  const label = b.ambient ? new THREE.Sprite(new THREE.SpriteMaterial({ visible: false })) : makeBubble('🏮 ' + b.name + ' · ' + b.text);
  label.material.sizeAttenuation = false;
  label.material.depthTest = false;
  label.material.fog = false;
  label.scale.multiplyScalar(0.16);
  label.position.y = 0.4;
  label.renderOrder = 20;
  label.visible = false;
  g.add(paper, flame, glow, hit, label);
  scene.add(g);
  const from = new THREE.Vector3(b.x, 0.9, b.z);
  const to = new THREE.Vector3(b.x + (seeded(b.id, 'x') - 0.5) * 14, 11 + seeded(b.id, 'y') * 9, b.z + (seeded(b.id, 'z') - 0.5) * 14);
  if (b.ambient) to.set((seeded(b.id, 'x') - 0.5) * 16, 14 + seeded(b.id, 'y') * 10, 2 + (seeded(b.id, 'z') - 0.5) * 16); // 운동장 가운데 하늘로 모여듦
  balloonMap.set(b.id, { g, m: hit, paper, flame, glow, label, labelUntil: b.ambient ? 0 : b.ts + 5000, b, life, from, to, ph: seeded(b.id, 'p') * 6 });
}
function updateBalloons(dt) {
  spawnAmbientLanterns();
  const now = Date.now(), t = performance.now() / 1000;
  for (const [id, B] of balloonMap) {
    const age = (now - B.b.ts) / 1000;
    if (age * 1000 > B.life) {
      scene.remove(B.g);
      B.paper.material.dispose();
      B.flame.material.dispose();
      B.glow.material.dispose();
      B.label.material.map?.dispose();
      B.label.material.dispose();
      balloonMap.delete(id);
      continue;
    }
    const k = Math.min(1, age / (B.b.ambient ? 55 : 30)); // 천천히 밤하늘로 (빈 풍등은 더 느긋하게)
    const e = 1 - Math.pow(1 - k, 2.2);
    B.g.position.lerpVectors(B.from, B.to, e);
    B.g.position.x += Math.sin(t * 0.4 + B.ph) * 0.35 * e;
    B.g.position.z += Math.cos(t * 0.33 + B.ph) * 0.35 * e;
    B.g.position.y += Math.sin(t * 0.9 + B.ph) * 0.12;
    B.g.rotation.z = Math.sin(t * 0.7 + B.ph) * 0.08;
    const flick = 1 + Math.sin(t * 9 + B.ph * 3) * 0.06 + Math.sin(t * 23 + B.ph) * 0.03;
    B.glow.scale.setScalar(1.6 * flick);
    const fade = Math.min(1, (B.life / 1000 - age) / 5, age < 0 ? 0 : 1); // 마지막 5초 동안 사라짐
    B.paper.material.opacity = 0.95 * fade;
    B.flame.material.opacity = fade;
    B.glow.material.opacity = 0.9 * fade;
    const left = (B.labelUntil - now) / 1000;
    B.label.visible = left > 0;
    if (left > 0) B.label.material.opacity = Math.min(1, left / 0.6);
  }
}
function showBalloonMsg(b) {
  if (b.ambient) return; // 소원 없는 풍등
  const B = balloonMap.get(b.id);
  if (B) B.labelUntil = Date.now() + 3000; // 누르면 3초 동안 소원 글씨
}
function openBalloon() {
  if (!me.joined) return;
  if (!nearBooth()) return toast('🏮 학사모 던지기 옆 소원 풍등 부스에 가서 날릴 수 있어요');
  Object.keys(keys).forEach((k) => (keys[k] = false));
  $('balloonModal').classList.remove('hidden');
  setTimeout(() => $('balloonText').focus(), 50);
}
function closeBalloon() {
  $('balloonModal').classList.add('hidden');
  canvas.focus();
}
$('balloonClose').onclick = closeBalloon;
$('balloonModal').addEventListener('pointerdown', (e) => e.target === $('balloonModal') && closeBalloon());
$('balloonForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('balloonText').value.trim();
  if (!text) return;
  if (!net || !net.ws || net.ws.readyState !== 1) return toast('서버에 연결된 뒤에 날릴 수 있어요');
  net.send({ t: 'balloon', text });
  rallyMark('lantern');
  $('balloonText').value = '';
  closeBalloon();
  toast('🏮 소원 풍등을 날렸어요! (5분 동안 밤하늘에 떠 있어요)');
});

// ---------------------------------------------------------------- 🤝 우정 도장 (기기 ID로 다음 접속에도 유지)
let myUid = localStorage.getItem('grad-uid');
if (!/^[a-zA-Z0-9]{8,24}$/.test(myUid || '')) {
  myUid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()) + Date.now()).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  localStorage.setItem('grad-uid', myUid);
}
let myStamps = new Map(); // uid → 이름
function nearestFriend() {
  if (!me.joined || me.sitting != null) return null;
  let best = null, bd = 1.8;
  for (const [id, r] of remotes) {
    const d = Math.hypot(r.avatar.root.position.x - me.x, r.avatar.root.position.z - me.z);
    if (d < bd) (bd = d), (best = { id, r });
  }
  return best;
}
function tryStamp() {
  const f = nearestFriend();
  if (!f) return toast('친구 가까이 가서 F(또는 아래 안내)를 눌러 우정 도장을 찍어요');
  if (myStamps.has(f.r.uid)) return toast(f.r.name + '님과는 이미 우정 도장을 찍었어요 🤝');
  net?.send({ t: 'stamp', target: f.id });
}
function onStamped(o) {
  const isNew = !myStamps.has(o.uid);
  myStamps.set(o.uid, o.name);
  const r = remotes.get(o.id);
  if (r) {
    r.avatar.setStamped(true);
    r.avatar.addFx('🤝', { y: (r.avatar.height || 1) + 0.45, size: 0.3, dur: 1.4, rise: 0.3 });
  }
  me.avatar.addFx('🤝', { y: (me.avatar.height || 1) + 0.45, size: 0.3, dur: 1.4, rise: 0.3 });
  if (isNew) toast('🤝 ' + o.name + '님과 우정 도장을 찍었어요! 우정 도감 ' + myStamps.size + '번째 친구');
  if (myStamps.size >= 3) rallyMark('friends');
  renderRally();
  updateFriendBtn(isNew);
  if (!$('stampModal').classList.contains('hidden')) renderStampCard();
}
function renderStampCard() {
  $('stampCount').textContent = myStamps.size + '명';
  updateFriendBtn();
  const box = $('stampList');
  box.replaceChildren();
  const names = [...myStamps.values()];
  const slots = Math.max(8, Math.ceil((names.length + 1) / 4) * 4); // 빈 칸도 보여서 모으는 재미
  for (let i = 0; i < slots; i++) {
    const d = document.createElement('div');
    d.className = 'stamp-item' + (names[i] ? '' : ' empty');
    const no = document.createElement('small');
    no.textContent = 'No.' + String(i + 1).padStart(2, '0');
    const ic = document.createElement('i');
    ic.textContent = names[i] ? '🤝' : '?';
    const sp = document.createElement('span');
    sp.textContent = names[i] || '???';
    d.append(no, ic, sp);
    box.append(d);
  }
}
function saveStampCard() {
  const names = [...myStamps.values()];
  const cols = 4, rows = Math.max(1, Math.ceil(names.length / cols));
  const W = 1000, H = 330 + rows * 190 + 80;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fffaf0';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#d4a73c';
  g.lineWidth = 14;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1d2b53';
  g.font = '800 64px ' + FONT;
  g.fillText('🤝 우정 도장 카드', W / 2, 110);
  g.font = '600 34px ' + FONT;
  g.fillStyle = '#7a5a1c';
  g.fillText(me.name + ' · ' + CONFIG.schoolName + ' ' + CONFIG.ceremonyTitle + ' · ' + names.length + '명', W / 2, 190, W - 80);
  names.forEach((n, i) => {
    const x = 140 + (i % cols) * 240, y = 330 + Math.floor(i / cols) * 190;
    g.fillStyle = 'rgba(158,27,44,0.1)';
    g.beginPath();
    g.arc(x, y, 78, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#9e1b2c';
    g.lineWidth = 6;
    g.stroke();
    g.font = "58px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
    g.fillText('🤝', x, y - 14);
    g.fillStyle = '#9e1b2c';
    g.font = '800 28px ' + FONT;
    g.fillText(n, x, y + 42, 150);
  });
  c.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '우정도장카드_' + me.name + '.png';
    document.body.append(a);
    a.click();
    a.remove();
    toast('🤝 도장 카드를 이미지로 저장했어요');
  }, 'image/png');
}
function updateFriendBtn(isNew) {
  $('friendCount').textContent = myStamps.size + '명';
  if (isNew) {
    $('friendBtn').classList.add('new');
    setTimeout(() => $('friendBtn').classList.remove('new'), 2400);
  }
}
$('friendBtn').onclick = () => {
  renderStampCard();
  $('stampModal').classList.remove('hidden');
};
$('stampClose').onclick = () => $('stampModal').classList.add('hidden');
$('stampSave').onclick = saveStampCard;
$('stampModal').addEventListener('pointerdown', (e) => e.target === $('stampModal') && $('stampModal').classList.add('hidden'));

// ================================================================ 🎪 축제 기능 (v5)
// ---------------------------------------------------------------- 🔊 소리 (파일 없이 Web Audio로 만듦)
const SOUND_KEY = 'grad-sound';
const soundPref = Object.assign({ on: true, music: 0.5, sfx: 0.8 }, JSON.parse(localStorage.getItem(SOUND_KEY) || '{}'));
const au = { ctx: null, master: null, music: null, sfx: null, amb: null, rev: null, started: false, stepBudget: 0 };
function saveSound() {
  localStorage.setItem(SOUND_KEY, JSON.stringify(soundPref));
}
function applySound() {
  if (!au.ctx) return;
  const t = au.ctx.currentTime;
  au.master.gain.setTargetAtTime(soundPref.on ? 1 : 0, t, 0.1);
  au.music.gain.setTargetAtTime(soundPref.music * 0.55, t, 0.1);
  au.sfx.gain.setTargetAtTime(soundPref.sfx, t, 0.1);
  au.amb.gain.setTargetAtTime(soundPref.sfx * 0.6, t, 0.1);
  $('soundBtn').textContent = soundPref.on ? '🔊' : '🔇';
}
function audioStart() {
  if (au.started) return applySound();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  au.started = true;
  const ctx = (au.ctx = new AC());
  au.master = ctx.createGain();
  au.master.connect(ctx.destination);
  // 잔향 (오르골 소리를 포근하게)
  const ir = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6);
  }
  au.rev = ctx.createConvolver();
  au.rev.buffer = ir;
  const revGain = ctx.createGain();
  revGain.gain.value = 0.35;
  au.rev.connect(revGain).connect(au.master);
  au.music = ctx.createGain();
  au.music.connect(au.master);
  au.music.connect(au.rev);
  au.sfx = ctx.createGain();
  au.sfx.connect(au.master);
  au.amb = ctx.createGain();
  au.amb.connect(au.master);
  // 바람 소리: 걸러낸 잡음 + 천천히 세졌다 약해짐
  const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  au.noise = nb;
  const wind = ctx.createBufferSource();
  wind.buffer = nb;
  wind.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 420;
  bp.Q.value = 0.5;
  const wg = ctx.createGain();
  wg.gain.value = 0.05;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lg = ctx.createGain();
  lg.gain.value = 0.035;
  lfo.connect(lg).connect(wg.gain);
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = 0.05;
  const lg2 = ctx.createGain();
  lg2.gain.value = 180;
  lfo2.connect(lg2).connect(bp.frequency);
  wind.connect(bp).connect(wg).connect(au.amb);
  wind.start();
  lfo.start();
  lfo2.start();
  musicLoop();
  applySound();
}
// 편안한 연말 · 졸업 힐링 음악 (자동 연주)
// 따뜻한 패드 + 낮은 베이스 + 피아노 아르페지오 + 첼레스타 멜로디 + 아주 작은 방울 소리
// 진행: Fmaj7 → G → Em7 → Am7 → Dm7 → G7 → Cmaj7 → Cadd9 (뭉클하게 올라갔다 포근하게 마무리)
const PROG = [
  [53, 57, 60, 64],
  [55, 59, 62, 67],
  [52, 55, 59, 62],
  [57, 60, 64, 67],
  [50, 53, 57, 60],
  [55, 59, 62, 65],
  [48, 52, 55, 59],
  [48, 52, 55, 62],
];
const SCALE = [0, 2, 4, 5, 7, 9, 11];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const ARP = [0, 1, 2, 3, 2, 1, 2, 3];
let musicStep = 0, musicNext = 0, melodyNote = 76;
function musicLoop() {
  const ctx = au.ctx, eighth = 60 / 64 / 2; // 느린 8분음표
  if (!musicNext) musicNext = ctx.currentTime + 0.4;
  while (musicNext < ctx.currentTime + 0.5) {
    const bar = Math.floor(musicStep / 8) % PROG.length, pos = musicStep % 8, ch = PROG[bar];
    const loop = Math.floor(musicStep / (8 * PROG.length));
    const t = musicNext;
    if (pos === 0) {
      pad(ch, t, eighth * 8);
      pluck(mtof(ch[0] - 12), t, 0.13, 3.6, 'triangle');
    }
    if (pos === 4) pluck(mtof(ch[0] - 12 + (bar % 2 ? 7 : 0)), t, 0.06, 2.6, 'triangle');
    // 피아노 아르페지오 (두 번째 바퀴부터 조금 더 풍성하게)
    if (pos % 2 === 0 || loop > 0) pluck(mtof(ch[ARP[pos]] + 12), t, pos % 2 ? 0.028 : 0.045, 2.4, 'piano');
    // 첼레스타 멜로디: 센박엔 화음 음, 여린박엔 음계 안에서 한두 칸씩
    const strong = pos === 0 || pos === 4;
    if (loop > 0 || bar >= 4 ? Math.random() < (strong ? 0.75 : pos === 6 ? 0.4 : 0.12) : strong && Math.random() < 0.5) {
      const cands = [];
      for (let n = 69; n <= 86; n++) if (strong ? ch.some((c) => c % 12 === n % 12) : SCALE.includes(n % 12)) cands.push(n);
      const near = cands.filter((n) => Math.abs(n - melodyNote) <= (strong ? 5 : 3) && n !== melodyNote);
      melodyNote = near.length ? near[Math.floor(Math.random() * near.length)] : melodyNote;
      pluck(mtof(melodyNote), t, 0.075, 3.2, 'celesta');
    }
    // 연말 느낌: 뒷부분 마디에 아주 작게 방울 소리
    if (bar >= 4 && (pos === 2 || pos === 6) && loop % 2 === 1) jingle(t);
    musicStep++;
    musicNext += eighth;
  }
  setTimeout(musicLoop, 150);
}
function pad(notes, when, dur) {
  const ctx = au.ctx;
  if (!au.padFilter) {
    au.padFilter = ctx.createBiquadFilter();
    au.padFilter.type = 'lowpass';
    au.padFilter.frequency.value = 950;
    au.padFilter.Q.value = 0.4;
    au.padFilter.connect(au.music);
  }
  for (const n of notes) {
    for (const det of [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(n);
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(0.011, when + 1.4);
      g.gain.setValueAtTime(0.011, when + dur - 0.2);
      g.gain.linearRampToValueAtTime(0, when + dur + 1.6);
      o.connect(g).connect(au.padFilter);
      o.start(when);
      o.stop(when + dur + 1.7);
    }
  }
}
function jingle(when) {
  const ctx = au.ctx;
  for (let k = 0; k < 3; k++) {
    const s = ctx.createBufferSource();
    s.buffer = au.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 7200 + k * 600;
    f.Q.value = 3;
    const g = ctx.createGain();
    const t = when + k * 0.045;
    g.gain.setValueAtTime(0.03, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    s.connect(f).connect(g).connect(au.music);
    s.start(t, Math.random() * 2);
    s.stop(t + 0.2);
  }
}
function pluck(freq, when, vol, decay, kind = 'sine') {
  const ctx = au.ctx;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(vol, when + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  g.connect(au.music);
  const parts = {
    box: [[1, 1], [2, 0.32], [3.01, 0.12], [4.2, 0.05]],
    piano: [[1, 1], [2, 0.35], [3, 0.12], [4.02, 0.04]],
    celesta: [[1, 1], [4, 0.16], [2, 0.08]],
  }[kind] || [[1, 1]];
  for (const [mul, amp] of parts) {
    const o = ctx.createOscillator();
    o.type = kind === 'triangle' ? 'triangle' : 'sine';
    o.frequency.value = freq * mul;
    const og = ctx.createGain();
    og.gain.value = amp;
    o.connect(og).connect(g);
    o.start(when);
    o.stop(when + decay + 0.05);
  }
}
function noiseHit(vol, f, q, dur, type = 'bandpass', when = 0) {
  if (!au.ctx || !soundPref.on) return;
  const ctx = au.ctx, t = ctx.currentTime + when;
  const s = ctx.createBufferSource();
  s.buffer = au.noise;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.value = f;
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g).connect(au.sfx);
  s.start(t, Math.random() * 2);
  s.stop(t + dur + 0.02);
}
// 뽀드득 발소리 (아래 snowCrunch) — 부드럽게 커지는 잡음 조각을 겹쳐 만듦
let crunchSide = 0;
function softNoise(vol, f, q, attack, dur, when, type = 'bandpass', toF) {
  const ctx = au.ctx, t = ctx.currentTime + when;
  const s = ctx.createBufferSource();
  s.buffer = au.noise;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, t);
  if (toF) fl.frequency.exponentialRampToValueAtTime(toF, t + dur);
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g).connect(au.sfx);
  s.start(t, Math.random() * 2);
  s.stop(t + dur + 0.03);
}
// 실제 눈 밟는 소리(ASMR 영상)를 분석해서 맞춘 모양:
//  · 소리 대부분이 600Hz~2.4kHz (중간 높이), 4.8kHz 이상은 거의 없음 → 날카롭지 않은 '뿌득'
//  · 한 걸음 = 살짝 눌리는 소리 → 거칠고 큰 '뽀드' → 조금 작은 두 번째 '득' → 낮은 여운
//  · 크게 나는 부분 안에서도 알갱이가 잘게 부서져 소리가 거칠게 떨림
// 게임 걸음이 빨라서 길이는 영상보다 조금 짧게
function crunchBurst(t, dur, vol, center, p) {
  // 몸통: 넓은 대역 잡음이 아래로 살짝 내려가며
  softNoise(vol, center * p, 1.0, 0.012, dur, t, 'bandpass', center * 0.72 * p);
  // 알갱이: 4~8ms마다 짧게 부서지는 소리 (가운데가 가장 큼)
  let w = 0;
  while (w < dur * 0.85) {
    const env = Math.sin(Math.min(1, (w + 0.004) / (dur * 0.85)) * Math.PI);
    softNoise(vol * 0.7 * env * rand(0.35, 1.2), rand(900, 2600) * p, 1.6, 0.002, rand(0.006, 0.012), t + w);
    w += rand(0.004, 0.008);
  }
}
function snowCrunch(v = 1) {
  if (!au.ctx || !soundPref.on) return;
  crunchSide ^= 1;
  const p = rand(0.9, 1.12) * (crunchSide ? 1 : 0.94); // 왼발 · 오른발 살짝 다르게
  const L = rand(0.8, 1.0);
  // 살짝 눌리는 소리
  softNoise(0.045 * v, 1100 * p, 0.9, 0.045, 0.08 * L, 0, 'bandpass');
  // 뽀드: 거칠고 큰 첫 부서짐
  const m = 0.06 * L;
  crunchBurst(m, 0.1 * L, 0.2 * v, 1500, p);
  // 득: 조금 작은 두 번째 부서짐 (가끔은 한 번만)
  const s2 = m + 0.1 * L + rand(0.005, 0.02);
  if (Math.random() < 0.85) crunchBurst(s2, 0.065 * L, 0.13 * v * rand(0.7, 1), 1300, p);
  // 낮은 여운
  softNoise(0.04 * v, 520 * p, 0.8, 0.01, 0.09 * L, s2 + 0.04 * L, 'lowpass');
}
function tone(freq, vol, dur, when = 0, type = 'sine', toFreq) {
  if (!au.ctx || !soundPref.on) return;
  const ctx = au.ctx, t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(au.sfx);
  o.start(t);
  o.stop(t + dur + 0.05);
}
const sfx = {
  step(v = 1) {
    snowCrunch(v);
  },
  chime() {
    tone(1318.5, 0.12, 1.2);
    tone(1046.5, 0.1, 1.4, 0.18);
  },
  sparkle() {
    [0, 0.07, 0.14, 0.21].forEach((w, i) => tone([1568, 1760, 2093, 2637][i], 0.07, 0.6, w));
  },
  whistle(v) {
    tone(700, 0.035 * v, 1.2, 0, 'sine', 1600);
  },
  boom(v, delay) {
    tone(70, 0.5 * v, 1.4, delay, 'sine', 32);
    noiseHit(0.35 * v, 900, 0.4, 1.1, 'lowpass', delay);
    noiseHit(0.08 * v, 5000, 0.5, 0.9, 'highpass', delay + 0.15);
  },
  clink() {
    tone(2093, 0.09, 0.5);
    tone(2637, 0.06, 0.45, 0.02);
  },
  whoosh() {
    noiseHit(0.12, 1200, 0.7, 0.22);
  },
  thud(v = 1) {
    noiseHit(0.3 * v, 380, 0.8, 0.18, 'lowpass');
  },
  bell() {
    // 딩동댕동 (학교 종 느낌)
    [659.3, 523.3, 587.3, 392].forEach((f, i) => tone(f, 0.12, 1.4, i * 0.42, 'sine'));
  },
};
function listenerDist(p) {
  return camera.position.distanceTo(p);
}
let stepSoundT = 0;
function stepSound(a) {
  const now = performance.now();
  if (a === me.avatar) return sfx.step(1);
  if (now - stepSoundT < 70) return;
  const d = Math.hypot(a.root.position.x - me.x, a.root.position.z - me.z);
  if (d < 5) {
    stepSoundT = now;
    sfx.step(0.35 * (1 - d / 5));
  }
}
$('soundBtn').onclick = () => $('soundPanel').classList.toggle('hidden');
$('soundOn').onchange = (e) => {
  soundPref.on = e.target.checked;
  saveSound();
  audioStart();
  applySound();
};
$('soundMusic').oninput = (e) => {
  soundPref.music = +e.target.value;
  saveSound();
  applySound();
};
$('soundSfx').oninput = (e) => {
  soundPref.sfx = +e.target.value;
  saveSound();
  applySound();
};
$('soundOn').checked = soundPref.on;
$('soundMusic').value = soundPref.music;
$('soundSfx').value = soundPref.sfx;
$('enter').addEventListener('click', () => {
  soundPref.on = true;
  saveSound();
  $('soundOn').checked = true;
});
$('enterQuiet').onclick = () => {
  soundPref.on = false;
  saveSound();
  $('soundOn').checked = false;
  $('joinform').requestSubmit();
};
$('joinform').addEventListener('submit', () => audioStart());

// ================================================================ 🎮 트리 둘레 미니게임: ❄️ 눈송이 받기 · 🔔 종울리기
// 운동장에는 기록판 (오늘의 최고 기록 3명) · 게임은 눈사람 만들기처럼 창에서 (휴대폰 · 컴퓨터 모두 같은 조작)
const MG_SPOTS = { flake: { x: -8, z: 3 }, bell: { x: 13, z: -4.5 } }; // 종울리기: 추억 갤러리와 추억 상영관 사이
const MG_INFO = {
  flake: { title: '❄️ 눈송이 받기', emoji: '❄️', mark: '눈송이 받기', color: '#3aa0e8', prompt: '❄️ 눈송이 받기 게임 하기' },
  bell: { title: '🔔 종울리기', emoji: '🔔', mark: '종울리기', color: '#d9a43a', prompt: '🔔 종울리기 리듬 게임 하기' },
};
const mgTop = { flake: [], bell: [] };
const mgBoards = {};
const mgBells = []; // 3D 종 (누가 연주를 마치면 흔들림)
const mgFlakes = []; // 3D 눈송이 · 별 장식
let mgClock = 0;
function drawMgBoard(game, g, w, h) {
  const info = MG_INFO[game];
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#fffaf0';
  roundRect(g, 0, 0, w, h, 22);
  g.fill();
  g.strokeStyle = info.color;
  g.lineWidth = 10;
  roundRect(g, 8, 8, w - 16, h - 16, 16);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1b2550';
  g.font = `800 34px ${FONT}`;
  g.fillText(`🏆 ${info.mark} 기록`, w / 2, 52, w - 40);
  const list = mgTop[game] || [];
  if (!list.length) {
    g.fillStyle = '#777';
    g.font = `600 24px ${FONT}`;
    g.fillText('아직 기록이 없어요', w / 2, 140);
    g.fillText('첫 도전자가 되어 보세요!', w / 2, 178);
    return;
  }
  list.slice(0, 3).forEach((r, i) => {
    const y = 112 + i * 54;
    g.textAlign = 'left';
    g.font = "28px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
    g.fillText(['🥇', '🥈', '🥉'][i], 30, y);
    g.fillStyle = '#1b2550';
    g.font = `700 27px ${FONT}`;
    g.fillText(r.name, 78, y, 170);
    g.textAlign = 'right';
    g.fillStyle = '#c0392b';
    g.font = `800 27px ${FONT}`;
    g.fillText(r.score + '점', w - 28, y);
  });
}
function redrawMgBoard(game) {
  const t = mgBoards[game];
  if (!t) return;
  drawMgBoard(game, t.image.getContext('2d'), t.image.width, t.image.height);
  t.needsUpdate = true;
}
function makeBell(ribbon) {
  const pivot = new THREE.Group();
  const prof = [[0, 0], [0.17, 0], [0.165, 0.03], [0.13, 0.1], [0.11, 0.2], [0.09, 0.27], [0.05, 0.3], [0, 0.31]].map(([r, y]) => new THREE.Vector2(r, y));
  const gold = new THREE.MeshStandardMaterial({ color: '#e8c25a', roughness: 0.35, metalness: 0.2, emissive: '#6b4a10', emissiveIntensity: 0.4, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), gold);
  body.position.y = -0.36;
  const clap = new THREE.Mesh(SPHERE, gold);
  clap.scale.setScalar(0.04);
  clap.position.y = -0.37;
  const bow = new THREE.Mesh(SPHERE, mat(ribbon, { roughness: 0.5 }));
  bow.scale.set(0.1, 0.05, 0.04);
  bow.position.y = -0.03;
  pivot.add(body, clap, bow);
  return pivot;
}
function buildMgStations() {
  for (const game of ['flake', 'bell']) {
    const p = MG_SPOTS[game], info = MG_INFO[game];
    const grp = new THREE.Group();
    grp.position.set(p.x, 0, p.z);
    grp.rotation.y = Math.atan2(0 - p.x, 1 - p.z); // 트리를 바라봄
    hall.add(grp);
    if (game === 'bell') {
      // 나무 기둥 하나에 금빛 종 하나
      const wood = mat('#8a5a3a', { roughness: 0.7 });
      box(grp, [0.11, 1.95, 0.11], [0, 0.975, 0], wood);
      box(grp, [0.62, 0.08, 0.09], [0.27, 1.9, 0], wood);
      box(grp, [0.17, 0.05, 0.17], [0, 1.97, 0], snowM);
      box(grp, [0.36, 0.05, 0.36], [0, 0.025, 0], snowM);
      const b = makeBell('#d6334a');
      b.scale.setScalar(1.45);
      b.position.set(0.48, 1.86, 0);
      grp.add(b);
      mgBells.push({ b, t: 9, ph: 0 });
    } else {
      // 눈 더미 + 커다란 눈송이 오너먼트 (천천히 빙글)
      for (const [dx, dz, sz] of [[-0.25, -0.1, 0.45], [0.32, 0.08, 0.32], [0.05, 0.3, 0.22]]) {
        const pile = new THREE.Mesh(SPHERE, snowM);
        pile.scale.set(sz, sz * 0.55, sz);
        pile.position.set(dx, 0, dz);
        grp.add(pile);
      }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture('❄️'), transparent: true, depthWrite: false }));
      sp.scale.setScalar(0.85);
      sp.position.set(0, 1.25, 0);
      grp.add(sp);
      mgFlakes.push({ sp, y0: 1.25, ph: 0 });
    }
    // 🏆 기록 입간판 (작게 · 옆에)
    const tex = canvasTexture(384, 288, (g, w, h) => drawMgBoard(game, g, w, h));
    mgBoards[game] = tex;
    const sign = new THREE.Group();
    sign.position.set(-1.3, 0, 0.15);
    sign.rotation.y = 0.35;
    grp.add(sign);
    const wood2 = mat('#6b4423', { roughness: 0.7 });
    for (const sd of [1, -1]) {
      const pan = new THREE.Group();
      pan.position.set(0, 0.44, 0.1 * sd);
      pan.rotation.x = -0.22 * sd;
      sign.add(pan);
      box(pan, [0.82, 0.88, 0.03], [0, 0, 0], wood2);
      if (sd > 0) {
        const bm = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.555), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        bm.position.set(0, 0.08, 0.02);
        pan.add(bm);
      }
    }
    box(sign, [0.86, 0.04, 0.08], [0, 0.88, 0], snowM);
    grp.updateMatrixWorld(true);
    const oc = grp.localToWorld(new THREE.Vector3(game === 'bell' ? 0.2 : 0, 0, 0));
    addCollider(oc.x, oc.z, 0.8, 0.8);
    const sc = grp.localToWorld(new THREE.Vector3(-1.3, 0, 0.15));
    addCollider(sc.x, sc.z, 0.7, 0.7);
    const front = grp.localToWorld(new THREE.Vector3(0, 0, 1.3));
    floorMark(front.x, front.z, info.emoji, info.mark, info.color);
    BOOTHS.push({ key: 'mg_' + game, title: info.title, x: front.x, z: front.z, r: 1.4, prompt: info.prompt, act: () => openMg(game) });
  }
}
function updateMgWorld(dt) {
  mgClock += dt;
  for (const m of mgBells) {
    m.t += dt;
    m.b.rotation.z = Math.sin(m.t * 9 + m.ph) * 0.45 * Math.exp(-m.t * 1.6) + Math.sin(mgClock * 1.2 + m.ph) * 0.04;
  }
  for (const f of mgFlakes) {
    f.sp.position.y = f.y0 + Math.sin(mgClock * 1.5 + f.ph) * 0.08;
    f.sp.material.rotation = mgClock * 0.45 + f.ph; // 천천히 빙글
  }
}
function ringWorldBells() {
  mgBells.forEach((m) => (m.t = 0));
}
// 맑은 종소리 (기본음 + 배음 · 잔향)
function bellTone(freq, vol = 0.16, when = 0) {
  if (!au.ctx || !soundPref.on) return;
  const ctx = au.ctx, t = ctx.currentTime + when;
  for (const [mul, v, d] of [[1, 1, 2.2], [2, 0.35, 1.2], [2.76, 0.22, 0.8], [5.4, 0.1, 0.35]]) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * mul, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * v, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g);
    g.connect(au.sfx);
    if (au.rev) g.connect(au.rev);
    o.start(t);
    o.stop(t + d + 0.05);
  }
}

// ---- 게임 창 (공통)
const MGW = 400, MGH = 520;
const mgc = $('mgCanvas'), mgx = mgc.getContext('2d');
const MG_SNOW = Array.from({ length: 70 }, () => ({ x: Math.random() * MGW, y: Math.random() * MGH, r: 0.8 + Math.random() * 2.2, s: 12 + Math.random() * 30 }));
const MG = { game: null, phase: 'ready', run: false, last: 0, t: 0, endT: 0, fx: [], btns: [], keys: { l: false, r: false }, ptr: null };
const mgBest = (game) => +localStorage.getItem('grad-mg-best:' + game) || 0;
const EMOJI_FONT = "'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";
function openMg(game) {
  if (!me.joined) return;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  const looping = MG.run; // 이미 돌고 있으면 루프를 또 만들지 않음 (두 배 빨라지는 것 방지)
  Object.assign(MG, { game, phase: 'ready', run: true, last: performance.now(), t: 0, fx: [], btns: [], ptr: null, keys: { l: false, r: false } });
  $('mgTitle').textContent = MG_INFO[game].title;
  $('mgPads').classList.toggle('on', game === 'bell');
  $('mgPads').replaceChildren(); // 곡을 고르면 종 개수만큼 생김
  $('mgHelp').textContent = game === 'flake' ? '← → 키나 마우스 · 손가락으로 움직여요 · ❄️ +1  ⭐ +3  🎁 +5 · 🧊 얼음은 피해요!' : '음표가 종에 닿는 순간 숫자 키 1~5 (또는 아래 종 버튼)를 눌러요 · 어려운 곡일수록 종이 많아져요!';
  $('mgModal').classList.remove('hidden');
  if (!looping) requestAnimationFrame(mgLoop);
}
function closeMg() {
  MG.run = false;
  $('mgModal').classList.add('hidden');
  canvas.focus();
}
function mgRetry() {
  if (MG.game === 'flake') flakeStart(MG.f.lv);
  else bellStart(MG.b.songIdx);
}
function mgFx(text, x, y, color, size = 26) {
  MG.fx.push({ text, x, y, color, size, t: 0 });
}
function mgFinish(score) {
  MG.phase = 'end';
  MG.endT = 0;
  MG.final = score;
  const best = mgBest(MG.game);
  MG.newBest = score > best;
  if (MG.newBest) localStorage.setItem('grad-mg-best:' + MG.game, score);
  net?.send({ t: 'mg_score', game: MG.game, score });
  rallyMark(MG.game);
  sfx.sparkle();
}
function mgLoop(now) {
  if (!MG.run) return;
  const dt = Math.min(0.05, (now - MG.last) / 1000);
  MG.last = now;
  MG.t += dt;
  if (MG.phase === 'end') MG.endT += dt;
  for (const s of MG_SNOW) {
    s.y += s.s * dt;
    if (s.y > MGH) (s.y = -4), (s.x = Math.random() * MGW);
  }
  MG.btns = [];
  if (MG.game === 'flake') flakeFrame(dt);
  else bellFrame(dt);
  const g = mgx;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = MG.fx.length - 1; i >= 0; i--) {
    const f = MG.fx[i];
    f.t += dt;
    if (f.t > 0.9) {
      MG.fx.splice(i, 1);
      continue;
    }
    g.globalAlpha = 1 - f.t / 0.9;
    g.font = `800 ${f.size}px ${FONT}`;
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(10,14,40,.55)';
    g.strokeText(f.text, f.x, f.y - f.t * 40);
    g.fillStyle = f.color;
    g.fillText(f.text, f.x, f.y - f.t * 40);
  }
  g.globalAlpha = 1;
  requestAnimationFrame(mgLoop);
}
function mgSky(g, a = '#141b3a', b = '#3a4a86') {
  const gr = g.createLinearGradient(0, 0, 0, MGH);
  gr.addColorStop(0, a);
  gr.addColorStop(1, b);
  g.fillStyle = gr;
  g.fillRect(0, 0, MGW, MGH);
  g.fillStyle = 'rgba(255,246,214,.9)';
  g.beginPath();
  g.arc(MGW - 58, 78, 20, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  for (const s of MG_SNOW) {
    g.globalAlpha = 0.3 + s.r / 5;
    g.beginPath();
    g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}
function mgPanel(g, x, y, w, h) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.35)';
  g.shadowBlur = 20;
  g.fillStyle = 'rgba(255,253,246,.97)';
  roundRect(g, x, y, w, h, 22);
  g.fill();
  g.restore();
  g.strokeStyle = '#e8c25a';
  g.lineWidth = 4;
  roundRect(g, x + 6, y + 6, w - 12, h - 12, 17);
  g.stroke();
}
function mgButton(g, x, y, w, h, text, color, fn) {
  g.fillStyle = color;
  roundRect(g, x, y, w, h, 16);
  g.fill();
  g.fillStyle = 'rgba(0,0,0,.12)';
  roundRect(g, x, y + h - 6, w, 6, 3);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `800 ${h < 48 ? 17 : 20}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + h / 2, w - 16);
  MG.btns.push({ x, y, w, h, fn });
}
function mgPill(g, x, y, text, align) {
  g.font = `800 18px ${FONT}`;
  const w = g.measureText(text).width + 26, x0 = align === 'right' ? x - w : x;
  g.fillStyle = 'rgba(10,14,40,.55)';
  roundRect(g, x0, y - 16, w, 32, 16);
  g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x0 + w / 2, y + 1);
}
function drawMgEnd(g, title, lines) {
  mgPanel(g, 40, 104, 320, 316);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1b2550';
  g.font = `800 30px ${FONT}`;
  g.fillText(title, MGW / 2, 150, 280);
  g.fillStyle = '#c0392b';
  g.font = `800 58px ${FONT}`;
  g.fillText(MG.final + '점', MGW / 2, 212);
  g.fillStyle = MG.newBest ? '#d4880f' : '#666';
  g.font = `700 18px ${FONT}`;
  g.fillText(MG.newBest ? '🎉 내 최고 기록 달성!' : `내 최고 기록 ${mgBest(MG.game)}점`, MGW / 2, 256);
  g.fillStyle = '#444';
  g.font = `600 16px ${FONT}`;
  lines.forEach((l, i) => g.fillText(l, MGW / 2, 286 + i * 24, 280));
  mgButton(g, 62, 344, 132, 50, '다시 하기', '#2f7fbf', () => MG.endT > 0.4 && mgRetry());
  mgButton(g, 206, 344, 132, 50, '그만하기', '#8a8f9e', closeMg);
}
function mgPoint(e) {
  const r = mgc.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * MGW) / r.width, y: ((e.clientY - r.top) * MGH) / r.height };
}
mgc.addEventListener('pointerdown', (e) => {
  audioStart();
  const p = mgPoint(e);
  for (const b of MG.btns) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b.fn();
  if (MG.phase !== 'play') return;
  if (MG.game === 'flake') {
    MG.ptr = p.x;
    mgc.setPointerCapture?.(e.pointerId);
  } else bellPress(Math.min(MG.b.n - 1, Math.floor(p.x / (MGW / MG.b.n))));
});
mgc.addEventListener('pointermove', (e) => {
  if (MG.game === 'flake' && MG.phase === 'play' && (e.buttons || e.pointerType === 'mouse')) MG.ptr = mgPoint(e).x;
});
$('mgClose').onclick = closeMg;
$('mgModal').addEventListener('pointerdown', (e) => e.target === $('mgModal') && closeMg());
function mgKey(e, down) {
  if (down && e.key === 'Escape') return closeMg();
  const c = e.code;
  if (MG.game === 'flake') {
    if (c === 'ArrowLeft' || c === 'KeyA') MG.keys.l = down;
    if (c === 'ArrowRight' || c === 'KeyD') MG.keys.r = down;
    if (c.startsWith('Arrow')) e.preventDefault();
  }
  if (!down || e.repeat) return;
  if (c === 'Space' || c === 'Enter') {
    e.preventDefault();
    if (MG.phase === 'ready') MG.game === 'flake' ? flakeStart(0) : bellStart(0);
    else if (MG.phase === 'end' && MG.endT > 0.6) mgRetry();
    return;
  }
  if (MG.game === 'bell') {
    const n = MG.b?.n || 3;
    let lane = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyG: 4 }[c];
    if (n === 3 && lane == null) lane = { ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2 }[c];
    if (lane != null) {
      e.preventDefault();
      bellPress(lane);
    }
  }
}
addEventListener('keyup', (e) => MG.run && mgKey(e, false));

// ---- ❄️ 눈송이 받기: 30초 · 바구니로 받기 · 얼음은 피하기 · 10개 연속마다 보너스
const FL_ITEMS = { flake: ['❄️', 1, 30], star: ['⭐', 3, 30], gift: ['🎁', 5, 34], ice: ['🧊', -3, 30] };
// 쉬움: 천천히 · 얼음 적게 · 바구니 넓게 / 어려움: 빠르게 · 얼음 많이 · 바구니 좁게 (최종 점수에 난이도 배수)
const FL_LEVELS = [
  { name: '쉬움', speed: 0.8, spawn: 1.25, ice: 0.5, reach: 44, mult: 1, color: '#3aa76d' },
  { name: '보통', speed: 1, spawn: 1, ice: 1, reach: 36, mult: 1.3, color: '#3a7fd8' },
  { name: '어려움', speed: 1.3, spawn: 0.8, ice: 1.6, reach: 30, mult: 1.6, color: '#e0525e' },
];
function flakeStart(lv = 0) {
  MG.phase = 'play';
  MG.fx = [];
  MG.f = { lv, x: MGW / 2, items: [], spawn: 0.5, time: 30, score: 0, combo: 0, maxCombo: 0, stun: 0, caught: 0 };
}
function drawKid(g, x, y, stun) {
  g.save();
  g.translate(x + (stun > 0 ? Math.sin(MG.t * 60) * 2.5 : 0), y);
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.beginPath();
  g.ellipse(0, 2, 26, 6, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1d2b53';
  g.beginPath();
  g.moveTo(-22, 0);
  g.quadraticCurveTo(-24, -32, -14, -40);
  g.lineTo(14, -40);
  g.quadraticCurveTo(24, -32, 22, 0);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(-8, -40);
  g.lineTo(0, -31);
  g.lineTo(8, -40);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffe0c2';
  g.beginPath();
  g.arc(0, -56, 17, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2a1a12';
  g.beginPath();
  g.arc(0, -59, 17.5, Math.PI * 1.05, Math.PI * 1.95);
  g.fill();
  if (stun > 0) {
    g.strokeStyle = '#2a1a12';
    g.lineWidth = 2;
    for (const sx of [-6, 6]) {
      g.beginPath();
      g.moveTo(sx - 3, -55);
      g.lineTo(sx + 3, -52);
      g.stroke();
    }
  } else {
    g.fillStyle = '#2a1a12';
    for (const sx of [-6, 6]) {
      g.beginPath();
      g.arc(sx, -54, 2.3, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = 'rgba(255,120,140,.5)';
  for (const sx of [-10, 10]) {
    g.beginPath();
    g.arc(sx, -49, 3, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#111';
  g.beginPath();
  g.moveTo(-24, -72);
  g.lineTo(0, -81);
  g.lineTo(24, -72);
  g.lineTo(0, -64);
  g.closePath();
  g.fill();
  g.strokeStyle = '#e8c25a';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, -72);
  g.lineTo(16, -68);
  g.lineTo(16, -58);
  g.stroke();
  // 바구니 (가슴 앞)
  g.fillStyle = '#c98a4a';
  roundRect(g, -27, -36, 54, 18, 6);
  g.fill();
  g.strokeStyle = '#a06a32';
  g.lineWidth = 2;
  for (let k = -18; k <= 18; k += 9) {
    g.beginPath();
    g.moveTo(k, -35);
    g.lineTo(k, -19);
    g.stroke();
  }
  g.strokeStyle = '#a06a32';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, -36, 22, Math.PI, 0);
  g.stroke();
  if (stun > 0) {
    g.font = `28px ${EMOJI_FONT}`;
    g.textAlign = 'center';
    g.fillText('🥶', 30, -82);
  }
  g.restore();
}
function flakeFrame(dt) {
  const g = mgx;
  mgSky(g);
  g.fillStyle = '#eef3ff';
  g.beginPath();
  g.moveTo(0, MGH - 46);
  g.quadraticCurveTo(MGW * 0.3, MGH - 70, MGW * 0.6, MGH - 50);
  g.quadraticCurveTo(MGW * 0.85, MGH - 36, MGW, MGH - 54);
  g.lineTo(MGW, MGH);
  g.lineTo(0, MGH);
  g.fill();
  if (MG.phase === 'ready') {
    drawKid(g, MGW / 2, MGH - 40, 0);
    mgPanel(g, 40, 70, 320, 300);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#1b2550';
    g.font = `800 30px ${FONT}`;
    g.fillText('❄️ 눈송이 받기', MGW / 2, 116);
    g.fillStyle = '#444';
    g.font = `600 17px ${FONT}`;
    ['30초 동안 하늘에서 떨어지는 걸 받아요', '❄️ +1   ⭐ +3   🎁 +5', '🧊 얼음에 맞으면 꽁꽁! (-3점)', '10개 연속으로 받으면 보너스!'].forEach((l, i) => g.fillText(l, MGW / 2, 160 + i * 30));
    g.fillStyle = '#888';
    g.font = `600 15px ${FONT}`;
    g.fillText(`난이도를 골라 시작해요 · 내 최고 기록 ${mgBest('flake')}점`, MGW / 2, 282, 290);
    FL_LEVELS.forEach((L, i) => mgButton(g, 54 + i * 100, 300, 92, 52, L.name, L.color, () => flakeStart(i)));
    return;
  }
  const f = MG.f, L = FL_LEVELS[f.lv];
  if (MG.phase === 'play') {
    f.time -= dt;
    const sp = 330;
    if (f.stun > 0) f.stun -= dt;
    else {
      const dir = (MG.keys.r ? 1 : 0) - (MG.keys.l ? 1 : 0);
      if (dir) f.x += dir * sp * dt;
      else if (MG.ptr != null) f.x += clamp(MG.ptr - f.x, -sp * 1.3 * dt, sp * 1.3 * dt);
    }
    f.x = clamp(f.x, 30, MGW - 30);
    const el = 30 - f.time;
    f.spawn -= dt;
    if (f.spawn <= 0) {
      f.spawn = Math.max(0.2, (0.58 - el * 0.011) * L.spawn) * rand(0.7, 1.2);
      const r = Math.random();
      const type = r < 0.035 ? 'gift' : r < 0.18 ? 'star' : r < 0.18 + (0.13 + el * 0.004) * L.ice ? 'ice' : 'flake';
      f.items.push({ type, x: rand(24, MGW - 24), y: -24, vy: ((type === 'ice' ? 165 : 120) + el * 5 + rand(0, 50)) * L.speed, ph: rand(0, 6) });
    }
    const catchY = MGH - 40 - 32;
    for (let i = f.items.length - 1; i >= 0; i--) {
      const it = f.items[i];
      it.y += it.vy * dt;
      if (it.type === 'flake') it.x += Math.sin(MG.t * 2.2 + it.ph) * 26 * dt;
      if (it.y > catchY - 18 && it.y < catchY + 14 && Math.abs(it.x - f.x) < L.reach && f.stun <= 0) {
        f.items.splice(i, 1);
        if (it.type === 'ice') {
          f.stun = 0.9;
          f.score = Math.max(0, f.score - 3);
          f.combo = 0;
          mgFx('-3 꽁꽁!', it.x, catchY - 30, '#7fc8ff');
          sfx.thud(0.8);
          continue;
        }
        f.combo++;
        f.caught++;
        f.maxCombo = Math.max(f.maxCombo, f.combo);
        const pts = FL_ITEMS[it.type][1] + Math.floor(f.combo / 10);
        f.score += pts;
        mgFx('+' + pts, it.x, catchY - 30, it.type === 'flake' ? '#ffffff' : '#ffd98a');
        if (it.type === 'flake') tone(784 * Math.pow(2, Math.min(f.combo, 12) / 12), 0.07, 0.35);
        else sfx.chime();
        if (f.combo % 10 === 0) mgFx(`콤보 ${f.combo}! 이제 +${f.combo / 10} 보너스`, MGW / 2, MGH / 2 - 40, '#ffd98a', 26);
        continue;
      }
      if (it.y > MGH + 30) {
        f.items.splice(i, 1);
        if (it.type !== 'ice') f.combo = 0;
      }
    }
    if (f.time <= 0) {
      f.time = 0;
      mgFinish(Math.round(f.score * L.mult));
    }
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const it of f.items) {
    g.font = `${FL_ITEMS[it.type][2]}px ${EMOJI_FONT}`;
    g.fillText(FL_ITEMS[it.type][0], it.x, it.y);
  }
  drawKid(g, f.x, MGH - 40, f.stun);
  mgPill(g, 14, 26, `❄️ ${f.score}점`, 'left');
  mgPill(g, MGW - 14, 26, `${L.name} · ⏱ ${Math.ceil(f.time)}초`, 'right');
  if (f.combo >= 3 && MG.phase === 'play') {
    g.fillStyle = '#ffd98a';
    g.font = `800 20px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(`콤보 ${f.combo}`, MGW / 2, 28);
  }
  if (MG.phase === 'end') drawMgEnd(g, `🎉 시간 끝! · ${L.name}`, [`받은 개수 ${f.caught}개 · 최고 콤보 ${f.maxCombo}`, L.mult > 1 ? `${L.name} 보너스 ×${L.mult} (원래 ${f.score}점)` : '']);
}

// ---- 🔔 종울리기: 음표가 종에 닿을 때 누르면 그 음이 울려서 노래가 완성됨
// 노래는 저작권 걱정 없는 전래 곡: 반짝반짝 작은별 · 석별의 정 (Auld Lang Syne)
const BELL_SONGS = [
  { name: '반짝반짝 작은별', icon: '🌟', level: '쉬움', bpm: 96, mult: 1, color: '#3aa76d', notes: 'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2 G4 G4 F4 F4 E4 E4 D4:2 G4 G4 F4 F4 E4 E4 D4:2 C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2' },
  { name: '환희의 송가', icon: '🎓', level: '쉬움', bpm: 100, mult: 1, color: '#2f7fbf', notes: 'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:0.5 D4:2 E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:0.5 C4:2' },
  { name: '징글벨', icon: '🎄', level: '보통', bpm: 108, mult: 1.15, color: '#d6334a', notes: 'E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4 F4 F4 F4:1.5 F4:0.5 F4 E4 E4 E4:0.5 E4:0.5 E4 D4 D4 E4 D4:2 G4:2 E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4 F4 F4 F4:1.5 F4:0.5 F4 E4 E4 E4:0.5 E4:0.5 G4 G4 F4 D4 C4:4' },
  { name: 'We Wish You a Merry Christmas', icon: '🎄', level: '보통', bpm: 100, mult: 1.15, color: '#2f9e8f', notes: 'G3 C4 C4:0.5 D4:0.5 C4:0.5 B3:0.5 A3 A3 A3 D4 D4:0.5 E4:0.5 D4:0.5 C4:0.5 B3 G3 G3 E4 E4:0.5 F4:0.5 E4:0.5 D4:0.5 C4 A3 G3:0.5 G3:0.5 A3 D4 B3 C4:2' },
  { name: '석별의 정', icon: '🎓', level: '어려움', bpm: 88, mult: 1.3, color: '#8a5ad6', notes: 'G3 C4:1.5 C4:0.5 C4 E4 D4:1.5 C4:0.5 D4 E4:0.5 D4:0.5 C4:1.5 C4:0.5 E4 G4 A4:3 A4 G4:1.5 E4:0.5 E4 C4 D4:1.5 C4:0.5 D4 E4:0.5 D4:0.5 C4:1.5 A3:0.5 A3 G3 C4:3' },
];
// 난이도에 따라 종 개수: 쉬움 3개 · 보통 4개 · 어려움 5개
BELL_SONGS.forEach((song) => (song.lanes = { 쉬움: 3, 보통: 4, 어려움: 5 }[song.level] || 3));
const BELL_HIT = 392, BELL_TRAVEL = 1.7, BELL_LEAD = 2.2;
const BELL_COL5 = ['#e0525e', '#f08a3c', '#3aa76d', '#3a7fd8', '#8a5ad6'];
const BELL_BASE5 = [523.3, 587.3, 659.3, 784, 880];
const bellCol = (i, n) => BELL_COL5[n === 3 ? [0, 2, 3][i] : i];
const laneX = (i, n) => (MGW * (i + 0.5)) / n;
const noteFreq = (n) => {
  const m = /^([A-G])(\d)$/.exec(n);
  const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (+m[2] + 1) * 12;
  return 440 * Math.pow(2, (semi - 69) / 12);
};
// 화면 아래 종 버튼 (곡의 종 개수만큼)
function setPads(n) {
  const box = $('mgPads');
  box.replaceChildren();
  box.style.gridTemplateColumns = `repeat(${Math.max(1, n)}, 1fr)`;
  for (let i = 0; i < n; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '🔔 ' + (i + 1);
    btn.style.background = bellCol(i, n);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audioStart();
      bellPress(i);
    });
    box.append(btn);
  }
}
function bellStart(idx) {
  const song = BELL_SONGS[idx];
  const n = song.lanes;
  const raw = song.notes.split(' ').map((t) => {
    const [nm, d] = t.split(':');
    return { n: nm, d: d ? +d : 1 };
  });
  // 낮은 음 → 왼쪽 종, 높은 음 → 오른쪽 종 (자주 나오는 음까지 고려해 종마다 고르게 나눔)
  const freqs = raw.map((r) => noteFreq(r.n));
  const pitches = [...new Set(freqs)].sort((p, q) => p - q);
  const laneOf = new Map();
  let below = 0;
  for (const p of pitches) {
    const cnt = freqs.filter((x) => x === p).length;
    laneOf.set(p, Math.min(n - 1, Math.floor(((below + cnt / 2) / freqs.length) * n)));
    below += cnt;
  }
  let beat = 0, prevF = 0, prevLane = 0;
  const notes = raw.map((r) => {
    const fr = noteFreq(r.n);
    // 같은 음이 이어지면 바로 옆 종으로 (끝 종이면 반대쪽 옆으로)
    let lane = laneOf.get(fr);
    if (fr === prevF) lane = prevLane + 1 < n ? prevLane + 1 : prevLane - 1;
    prevF = fr;
    prevLane = lane;
    const o = { t: BELL_LEAD + (beat * 60) / song.bpm, f: fr, lane, done: false };
    beat += r.d;
    return o;
  });
  MG.phase = 'play';
  MG.fx = [];
  MG.b = { song, songIdx: idx, n, notes, songT: 0, score: 0, combo: 0, maxCombo: 0, perfect: 0, good: 0, miss: 0, swing: Array(n).fill(9), judge: null };
  setPads(n);
}
function bellPress(lane) {
  if (MG.game !== 'bell' || MG.phase !== 'play') return;
  const b = MG.b;
  if (lane < 0 || lane >= b.n) return;
  b.swing[lane] = 0;
  let hit = null;
  for (const n of b.notes) {
    if (n.t - b.songT > 0.25) break;
    if (n.done || n.lane !== lane) continue;
    if (Math.abs(b.songT - n.t) <= 0.2 && (!hit || Math.abs(b.songT - n.t) < Math.abs(b.songT - hit.t))) hit = n;
  }
  if (!hit) return bellTone(BELL_BASE5[lane], 0.05);
  hit.done = true;
  const perfect = Math.abs(b.songT - hit.t) <= 0.09;
  b.combo++;
  b.maxCombo = Math.max(b.maxCombo, b.combo);
  if (perfect) b.perfect++;
  else b.good++;
  b.score += (perfect ? 100 : 60) + Math.min(b.combo, 30) * 2;
  bellTone(hit.f * 2, 0.17);
  b.judge = { text: perfect ? '완벽해요!' : '좋아요!', color: perfect ? '#ffd98a' : '#9fe3c9', t: 0 };
  mgFx(perfect ? '✨' : '♪', laneX(lane, b.n), BELL_HIT - 70, '#fff', 30);
}
function drawBell2D(g, x, y, col, ang, glow, sc = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.scale(sc, sc);
  if (glow > 0) {
    g.shadowColor = '#ffe9a8';
    g.shadowBlur = 34 * glow;
  }
  const gr = g.createLinearGradient(-34, 0, 34, 0);
  gr.addColorStop(0, '#b8862f');
  gr.addColorStop(0.42, '#f6e2a0');
  gr.addColorStop(1, '#b8862f');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(-7, 6);
  g.quadraticCurveTo(-27, 12, -28, 46);
  g.quadraticCurveTo(-30, 58, -38, 64);
  g.lineTo(38, 64);
  g.quadraticCurveTo(30, 58, 28, 46);
  g.quadraticCurveTo(27, 12, 7, 6);
  g.closePath();
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = '#8a6a2a';
  g.beginPath();
  g.arc(0, 68, 7, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(0, 4);
  g.lineTo(-18, -6);
  g.lineTo(-16, 12);
  g.closePath();
  g.moveTo(0, 4);
  g.lineTo(18, -6);
  g.lineTo(16, 12);
  g.closePath();
  g.fill();
  g.beginPath();
  g.arc(0, 4, 5, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
function bellFrame(dt) {
  const g = mgx;
  mgSky(g, '#1a1f45', '#3b2f5e');
  // 나무 들보 + 솔잎 장식
  g.fillStyle = '#6b4423';
  g.fillRect(0, BELL_HIT - 22, MGW, 12);
  g.fillStyle = '#2f6b45';
  for (let x = 6; x < MGW; x += 22) {
    g.beginPath();
    g.arc(x, BELL_HIT - 22, 9, 0, Math.PI * 2);
    g.fill();
  }
  if (MG.phase === 'ready') {
    for (let i = 0; i < 3; i++) drawBell2D(g, laneX(i, 3), BELL_HIT - 16, bellCol(i, 3), Math.sin(MG.t * 2 + i) * 0.08, 0);
    mgPanel(g, 24, 34, 352, 384);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#1b2550';
    g.font = `800 28px ${FONT}`;
    g.fillText('🔔 종울리기', MGW / 2, 74);
    g.fillStyle = '#555';
    g.font = `600 15px ${FONT}`;
    g.fillText('노래를 고르고, 음표가 종에 닿을 때 눌러요', MGW / 2, 104);
    BELL_SONGS.forEach((song, i) => mgButton(g, 40, 124 + i * 52, 320, 44, `${song.icon} ${song.name} · ${song.level} · 종 ${song.lanes}개`, song.color, () => bellStart(i)));
    g.fillStyle = '#888';
    g.font = `600 14px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(`내 최고 기록 ${mgBest('bell')}점`, MGW / 2, 398);
    return;
  }
  const b = MG.b, n = b.n;
  const sc = n >= 5 ? 0.78 : n === 4 ? 0.9 : 1; // 종이 많으면 조금 작게
  if (MG.phase === 'play') {
    b.songT += dt;
    for (const nt of b.notes)
      if (!nt.done && b.songT - nt.t > 0.2) {
        nt.done = true;
        b.miss++;
        b.combo = 0;
        b.judge = { text: '앗, 놓쳤어요', color: '#ff9eb0', t: 0 };
      }
    if (b.songT > b.notes[b.notes.length - 1].t + 1.4) {
      const acc = (b.perfect + b.good * 0.6) / b.notes.length;
      b.grade = acc >= 0.95 ? 'S' : acc >= 0.85 ? 'A' : acc >= 0.7 ? 'B' : 'C';
      mgFinish(Math.round(b.score * b.song.mult));
    }
  }
  // 음표 길 (은은한 빛줄기)
  const lw = Math.min(60, MGW / n - 14);
  for (let i = 0; i < n; i++) {
    const gr = g.createLinearGradient(0, 0, 0, BELL_HIT);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(1, 'rgba(255,233,168,.16)');
    g.fillStyle = gr;
    g.fillRect(laneX(i, n) - lw / 2, 0, lw, BELL_HIT - 20);
  }
  // 떨어지는 음표
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const nr = n >= 5 ? 16 : 19;
  for (const nt of b.notes) {
    if (nt.done) continue;
    const k = (nt.t - b.songT) / BELL_TRAVEL;
    if (k > 1.05) break;
    const y = BELL_HIT - 30 - k * (BELL_HIT + 10);
    const x = laneX(nt.lane, n);
    g.fillStyle = bellCol(nt.lane, n);
    g.beginPath();
    g.arc(x, y, nr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `800 ${nr + 1}px ${FONT}`;
    g.fillText('♪', x, y + 1);
  }
  // 종 (누르면 흔들리고 반짝)
  for (let i = 0; i < n; i++) {
    b.swing[i] += dt;
    const sw = b.swing[i];
    drawBell2D(g, laneX(i, n), BELL_HIT - 16, bellCol(i, n), Math.sin(sw * 14) * 0.35 * Math.exp(-sw * 4), Math.max(0, 1 - sw * 3), sc);
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.font = `800 16px ${FONT}`;
    g.fillText(String(i + 1), laneX(i, n), BELL_HIT + 76);
  }
  // 판정 글자
  if (b.judge) {
    b.judge.t += dt;
    if (b.judge.t < 0.7) {
      g.globalAlpha = 1 - b.judge.t / 0.7;
      g.fillStyle = b.judge.color;
      g.font = `800 34px ${FONT}`;
      g.fillText(b.judge.text, MGW / 2, 210 - b.judge.t * 20);
      g.globalAlpha = 1;
    }
  }
  mgPill(g, 14, 26, `🔔 ${b.score}점`, 'left');
  mgPill(g, MGW - 14, 26, b.combo >= 2 ? `콤보 ${b.combo}` : b.song.name, 'right');
  const total = b.notes[b.notes.length - 1].t + 1.4;
  g.fillStyle = 'rgba(255,255,255,.18)';
  roundRect(g, 20, 52, MGW - 40, 6, 3);
  g.fill();
  g.fillStyle = '#ffd98a';
  roundRect(g, 20, 52, Math.max(6, (MGW - 40) * Math.min(1, b.songT / total)), 6, 3);
  g.fill();
  if (MG.phase === 'end')
    drawMgEnd(g, `${b.song.name} · ${b.grade}등급 ${'★'.repeat({ S: 3, A: 3, B: 2, C: 1 }[b.grade])}`, [`완벽 ${b.perfect} · 좋아요 ${b.good} · 놓침 ${b.miss}`, b.song.mult > 1 ? `${b.song.level} 곡 보너스 ×${b.song.mult}` : '']);
}

// ---------------------------------------------------------------- 접히는 창 (조작법 · 선생님 진행판)
function foldLater(el) {
  el.classList.remove('mini');
  clearTimeout(el._fold);
  el._fold = setTimeout(() => el.classList.add('mini'), 5000);
}
for (const id of ['help', 'hostPanel']) {
  const el = $(id);
  el.querySelector('.fold-head').onclick = () => {
    clearTimeout(el._fold);
    el.classList.toggle('mini');
  };
}
// ---------------------------------------------------------------- 📜 졸업장 도장 (운동장 활동을 한 번씩 다 하면 졸업장)
const RALLY = [
  ['shop', '🍭', '문방구', '입구 오른쪽 문방구에서 소품을 하나 골라 들어 보세요'],
  ['award', '🏆', '시상대', '문방구 옆 시상대에 올라가 상을 받아 보세요'],
  ['memory', '🎨', '추억 그림', '추억 저장소에서 그림을 그려 걸어 보세요'],
  ['bell', '🔔', '종울리기', '추억 갤러리 옆 종울리기에서 리듬 게임을 해 보세요'],
  ['photo', '📸', '포토존', '구령대 왼쪽 포토존 발판에 서서 사진을 찍어 보세요'],
  ['snow', '⛄', '눈사람', '트리 뒤쪽 눈사람 만들기에서 나만의 눈사람을 완성해 보세요'],
  ['gift', '🎁', '트리 선물', '트리 밑에서 선물을 하나 열어 보세요'],
  ['flake', '❄️', '눈송이', '트리 왼쪽 눈송이 마당에서 눈송이 받기 게임을 해 보세요'],
  ['lantern', '🏮', '소원 풍등', '풍등 가게에서 소원 풍등을 날려 보세요'],
  ['capsule', '🕰️', '타임캡슐', '타임캡슐 부스에서 미래의 나에게 편지를 묻어 보세요'],
  ['gb', '✍️', '방명록', '방명록 게시판에 축하 쪽지를 써 보세요'],
  ['cap', '🎓', '학사모', '교문 옆 학사모 던지기 마당에서 학사모를 던져 보세요'],
  ['friends', '🤝', '친구 3명', '친구 3명과 우정 도장을 찍어 보세요 (F키)'],
];
const RALLY_KEY = 'grad-rally:' + ROOM;
const rally = new Set(JSON.parse(localStorage.getItem(RALLY_KEY) || '[]').filter((k) => RALLY.some((r) => r[0] === k)));
function renderRally() {
  $('rallyCount').textContent = `${rally.size}/${RALLY.length}`;
  // 퀘스트 창: 아직 안 한 것 4개까지 작은 글씨로 · 나머지는 '+N개 더'
  const box = $('rallyQuests');
  box.replaceChildren();
  const left = RALLY.filter(([k]) => !rally.has(k));
  const line = (cls, text) => {
    const d = document.createElement('div');
    d.className = 'q ' + cls;
    d.textContent = text;
    box.append(d);
  };
  if (!left.length) line('all', '🎉 도장을 다 모았어요! 눌러서 졸업장 받기');
  const show = innerWidth < 720 ? 2 : 4; // 휴대폰은 2개만 (화면을 덜 가리게)
  for (const [k, ic, , how] of left.slice(0, show)) line(k === left[0][0] ? 'next' : '', `${ic} ${how}${k === 'friends' ? ` · ${Math.min(myStamps.size, 3)}/3` : ''}`);
  if (left.length > show) line('more', `+${left.length - show}개 더 · 눌러서 전체 보기`);
  $('rallyBtn').classList.toggle('done', rally.size === RALLY.length);
}
function rallyMark(k) {
  const r = RALLY.find((x) => x[0] === k);
  if (!r || rally.has(k)) return;
  rally.add(k);
  localStorage.setItem(RALLY_KEY, JSON.stringify([...rally]));
  renderRally();
  sfx.sparkle();
  toast(`📜 도장 쾅! ${r[1]} ${r[2]} (${rally.size}/${RALLY.length})`);
  if (rally.size === RALLY.length) setTimeout(() => openRally(true), 1400);
}
function openRally(celebrate) {
  const box = $('rallyList');
  box.replaceChildren();
  for (const [k, ic, name, how] of RALLY) {
    const d = document.createElement('div');
    d.className = 'rally-item' + (rally.has(k) ? ' on' : '');
    d.title = how;
    const i = document.createElement('i');
    i.textContent = rally.has(k) ? ic : '?';
    const s = document.createElement('span');
    s.textContent = name;
    d.append(i, s);
    box.append(d);
  }
  const left = RALLY.length - rally.size;
  const next = RALLY.find(([k]) => !rally.has(k));
  $('rallyMsg').textContent = left ? `도장 ${left}개 더 모으면 졸업장을 받아요! · 다음 추천: ${next[1]} ${next[3]}` : '🎉 도장을 모두 모았어요! 졸업장을 받아 가세요';
  $('rallyCert').disabled = !!left;
  $('rallyModal').classList.remove('hidden');
  if (celebrate) {
    spawnConfetti(me.x, me.y + 1.6, me.z);
    sfx.bell();
  }
}
function makeCertificate() {
  const W = 1060, H = 1500;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fffdf6');
  bg.addColorStop(1, '#f6ecd4');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const gold = g.createLinearGradient(0, 0, W, 0);
  [['#b8862f', 0], ['#f1d892', 0.25], ['#c99a3e', 0.5], ['#f1d892', 0.75], ['#b8862f', 1]].forEach(([col, t]) => gold.addColorStop(t, col));
  g.strokeStyle = gold;
  g.lineWidth = 22;
  g.strokeRect(32, 32, W - 64, H - 64);
  g.lineWidth = 3;
  g.strokeRect(66, 66, W - 132, H - 132);
  for (const [cx, cy] of [[66, 66], [W - 66, 66], [66, H - 66], [W - 66, H - 66]]) {
    g.save();
    g.translate(cx, cy);
    g.rotate(Math.PI / 4);
    g.fillStyle = gold;
    g.fillRect(-16, -16, 32, 32);
    g.restore();
  }
  // 가운데 은은한 학교 문양 (워터마크)
  g.save();
  g.globalAlpha = 0.06;
  g.strokeStyle = '#1b2550';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(W / 2, 760, 250, 0, Math.PI * 2);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = "240px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
  g.fillText('🎓', W / 2, 770);
  g.restore();
  g.textBaseline = 'middle';
  // 번호
  g.textAlign = 'left';
  g.fillStyle = '#5a4a2a';
  g.font = `600 28px ${FONT}`;
  g.fillText(`제 ${String((hash(String(myUid)) % 900) + 100)} 호`, 120, 150);
  // 제목
  g.textAlign = 'center';
  g.fillStyle = '#1b2550';
  g.font = `800 112px ${FONT}`;
  g.letterSpacing = '36px';
  g.fillText('졸업장', W / 2 + 18, 300);
  g.letterSpacing = '0px';
  // 성명
  g.textAlign = 'left';
  g.fillStyle = '#333';
  g.font = `600 36px ${FONT}`;
  g.fillText('성   명', 170, 455);
  g.fillStyle = '#1b2550';
  g.font = `800 52px ${FONT}`;
  g.fillText(me.name, 350, 452);
  // 수여 문장 + 응원 (낱말 단위로 줄바꿈 → 낱말 중간에서 안 끊김)
  g.fillStyle = '#2e2e2e';
  g.font = `500 34px ${FONT}`;
  const para = (text, y) => {
    const lines = [];
    let cur = '';
    for (const w of text.split(' ')) {
      const t = cur ? cur + ' ' + w : w;
      if (cur && g.measureText(t).width > W - 340) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => g.fillText(l, 170, y + i * 60));
    return y + lines.length * 60;
  };
  let y = para(`위 사람은 ${CONFIG.schoolName}에서 6년 동안의 초등학교 과정을 성실하게 모두 마쳤으므로 이 졸업장을 수여합니다.`, 575);
  y = para('친구들과 함께 웃고 배우며 씩씩하게 자라 온 지난 시간을 진심으로 자랑스럽게 생각합니다.', y + 28);
  para('앞으로 어렵고 힘든 일이 찾아오더라도 지금처럼 용기 있게 이겨 내며 멋지게 꿈을 펼쳐 나가기를 온 마음으로 응원합니다.', y + 28);
  // 날짜 · 학교장 · 직인
  g.textAlign = 'center';
  g.fillStyle = '#333';
  g.font = `600 38px ${FONT}`;
  g.letterSpacing = '4px';
  g.fillText(new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }), W / 2, 1180);
  g.letterSpacing = '0px';
  g.fillStyle = '#1b2550';
  g.font = `800 56px ${FONT}`;
  const chief = `${CONFIG.schoolName}장`;
  g.fillText(chief, W / 2 - 40, 1300);
  const sw = g.measureText(chief).width;
  g.save();
  g.translate(W / 2 - 40 + sw / 2 + 80, 1298);
  g.rotate(-0.08);
  g.strokeStyle = 'rgba(200,30,40,0.85)';
  g.lineWidth = 7;
  g.strokeRect(-58, -58, 116, 116);
  g.lineWidth = 2;
  g.strokeRect(-48, -48, 96, 96);
  g.fillStyle = 'rgba(200,30,40,0.85)';
  g.font = `800 30px ${FONT}`;
  const nm = CONFIG.schoolName.replace('초등학교', '').slice(0, 3);
  g.fillText(nm + '초', 0, -17);
  g.fillText('학교장', 0, 22);
  g.restore();
  g.fillStyle = '#8a6a2a';
  g.font = `600 26px ${FONT}`;
  g.fillText(`${CONFIG.schoolName} ${CONFIG.ceremonyTitle}`, W / 2, H - 120);
  c.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '졸업장_' + me.name + '.png';
    document.body.append(a);
    a.click();
    a.remove();
    $('photoImg').src = c.toDataURL('image/jpeg', 0.8);
    $('photoPreview').classList.remove('hidden');
    $('photoShare').onclick = async () => {
      const file = new File([blob], a.download, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: '졸업장' });
        } catch {}
      } else toast('졸업장이 다운로드 폴더에 저장되었어요');
    };
    toast('📜 졸업장을 저장했어요!');
  }, 'image/png');
}
$('rallyBtn').onclick = () => openRally(false);
$('rallyBtn').onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openRally(false));
$('rallyClose').onclick = () => $('rallyModal').classList.add('hidden');
$('rallyCert').onclick = () => {
  $('rallyModal').classList.add('hidden');
  makeCertificate();
};
// 선물 열기 · 학사모 던지기는 누르는 순간이 활동 → 바로 도장 (나머지는 실제로 끝냈을 때)
for (const b of BOOTHS) {
  if (b.key !== 'gift' && b.key !== 'cap') continue;
  const f = b.act;
  b.act = () => {
    f();
    rallyMark(b.key);
  };
}
renderRally();

// ---------------------------------------------------------------- 👩‍🏫 방장(선생님) 진행판: 단체사진 · 불꽃놀이
function setLabel(av, text) {
  av.labelText = text;
  const s = !!av.stamped;
  av.stamped = undefined;
  av.setStamped(s);
}
function onHostWelcome(m) {
  me.host = !!m.host;
  if (m.hostKey) localStorage.setItem('grad-host:' + ROOM, m.hostKey);
  $('hostPanel').classList.toggle('hidden', !me.host);
  if (me.host && !$('hostPanel').dataset.shown) {
    $('hostPanel').dataset.shown = '1';
    foldLater($('hostPanel'));
  }
  if (me.host) {
    me.role = 'teacher';
    setLabel(me.avatar, `👩‍🏫 ${me.name}`);
    $('hudtitle').textContent = '🏫 운동장 · 👩‍🏫 내가 방장(선생님)';
    $('schoolInput').value = schoolPart(CONFIG.schoolName);
    $('gradNoInput').value = (CONFIG.ceremonyTitle.match(/\d+/) || [''])[0];
    $('bannerInput').value = CONFIG.bannerText;
  }
}
$('hostPhoto').onclick = () => {
  net?.send({ t: 'host_photo' });
  toast('📸 단체사진을 시작해요! (15초에 한 번)');
};
$('hostFw').onclick = () => {
  net?.send({ t: 'host_fw' });
  toast('🎆 불꽃놀이를 시작해요! (30초에 한 번)');
};
$('hostWipe').onclick = () =>
  armConfirm($('hostWipe'), '정말요? 한 번 더 누르면 모두 지워져요', () => {
    if (!net || !net.ws || net.ws.readyState !== 1) return toast('서버에 연결된 뒤에 지울 수 있어요');
    net.send({ t: 'host_wipe' });
  });
// 방 이름이 없는 첫 주소: 선생님은 새 방 만들기, 학생은 선생님이 준 링크로
if (ROOM === 'main') {
  document.body.classList.add('lobby');
  $('joinNote').textContent = '지금은 누구나 들어와 보는 구경용 운동장이에요. 우리 반과 함께하려면 선생님이 준 링크로 들어와 주세요';
}
$('newRoom').onclick = (e) => {
  e.preventDefault();
  const code = 'class-' + Math.random().toString(36).slice(2, 7);
  location.href = location.pathname + '?room=' + code;
};

// 단체사진: 앞줄은 구령대 앞쪽, 뒷줄은 임시 단상 위 (줄마다 반 칸씩 엇갈려 얼굴이 가려지지 않게)
const PHOTO_ROWS = [
  { z: -17.5, y: STAGE.h, cap: 15 },
  { z: -18.55, y: STAGE.h + 0.85, cap: 15 },
  { z: -19.55, y: STAGE.h + 1.7, cap: 15 },
  { z: -16.2, y: 0, cap: 20 },
  { z: -15.4, y: 0, cap: 22 },
  { z: -14.6, y: 0, cap: 24 },
];
function photoSlots(n) {
  const out = [];
  let left = n;
  PHOTO_ROWS.forEach((row, ri) => {
    if (left <= 0) return;
    const k = Math.min(row.cap, left);
    const shift = ri % 2 ? 0.28 : 0;
    for (let j = 0; j < k; j++) {
      // 가운데부터 좌우로 번갈아 채우기
      const o = j === 0 ? 0 : Math.ceil(j / 2) * (j % 2 ? 1 : -1);
      out.push({ x: o * 0.56 + shift, y: row.y, z: row.z });
    }
    left -= k;
  });
  return out;
}
function setPhotoStage(on) {
  photoRiser = on;
  // 단체사진 동안은 🏆 칭호를 숨기고 이름표만
  for (const a of [me.avatar, ...[...remotes.values()].map((r) => r.avatar)]) if (a?.titleSp) a.titleSp.visible = !on;
  podiumParts.forEach((m) => (m.visible = !on));
  riserParts.forEach((m) => (m.visible = on));
}
const gphoto = { active: false, t: 0, phase: '' };
function startGroupPhoto(m) {
  if (!me.joined) return;
  const idx = m.ids.indexOf(me.id);
  if (idx < 0) return;
  const s = photoSlots(m.ids.length)[idx];
  if (!s) return;
  if (cinema.on) toggleCinema();
  document.querySelectorAll('#balloonModal,#capsuleModal,#drawModal,#galleryModal,#artLight,#gbView,#slideModal,#snowGame,#mgModal,#giftModal,#shopModal,#gbModal,#stampModal,#rallyModal,#travelMenu').forEach((el) => el.classList.add('hidden'));
  walkTarget = null;
  setPhotoStage(true);
  me.x = s.x;
  me.z = s.z;
  me.y = me.groundY = groundHeight(s.x, s.z);
  me.vy = me.vx = me.vz = me.speed = 0;
  me.ry = 0;
  sendMove(true);
  Object.assign(cam, { yaw: 0, pitch: 0.18, dist: 7 });
  Object.assign(gphoto, { active: true, t: m.wait || 8, phase: 'count', n: m.ids.length });
  sfx.bell();
  logChat('', `📸 ${m.by} 선생님이 단체사진을 찍어요! 구령대에 모였어요`, true);
}
function updateGroupPhoto(dt) {
  if (!gphoto.active) return;
  gphoto.t -= dt;
  const el = $('photoCount');
  if (gphoto.phase === 'count') {
    el.classList.remove('hidden');
    el.querySelector('b').textContent = Math.max(1, Math.ceil(gphoto.t));
    el.querySelector('span').textContent = '📸 단체사진! 자리에서 움직일 수 없어요 · 1 하트 · 2 브이로 포즈!';
    if (gphoto.t <= 0) {
      el.classList.add('hidden');
      shootPhoto(groupCam(), '단체사진', '졸업식_단체사진_');
      Object.assign(gphoto, { phase: 'hold', t: 1.5 });
    }
  } else if (gphoto.t <= 0) {
    gphoto.active = false;
    setPhotoStage(false);
    el.querySelector('span').textContent = '📸 5초 후 사진이 찍힙니다! 포즈를 취해 보세요';
    toast('📸 단체사진 완성! 이제 움직일 수 있어요');
  }
}
function groupCam() {
  // 모인 인원에 맞춰 카메라 거리 조절 (적으면 가까이, 많으면 멀리)
  const W = renderer.domElement.width, H = renderer.domElement.height;
  const slots = photoSlots(Math.max(1, gphoto.n || 1));
  const wid = Math.max(...slots.map((s) => Math.abs(s.x))) + 0.6;
  const z0 = Math.min(...slots.map((s) => s.z)), z1 = Math.max(...slots.map((s) => s.z));
  const cz = (z0 + z1) / 2, cy = slots.some((s) => s.y > 0) ? STAGE.h + 0.45 : 0.5;
  const aspect = W / H, fov = 40;
  const pc = new THREE.PerspectiveCamera(fov, aspect, 0.1, 300);
  // 사진에 꼭 들어가야 할 곳: 모인 사람들(발끝 ~ 뒷줄 이름표) + 학교 건물 위 현수막 글씨 전체
  const top = Math.max(...slots.map((s) => s.y)) + 1.3, low = Math.min(...slots.map((s) => s.y)) - 0.05;
  const must = [
    [-wid, low, z1 + 0.3], [wid, low, z1 + 0.3], [-wid, top, z0], [wid, top, z0],
    [-BANNER.w / 2, BANNER.y - BANNER.h / 2, BANNER.z], [BANNER.w / 2, BANNER.y - BANNER.h / 2, BANNER.z],
    [-BANNER.w / 2, BANNER.y + BANNER.h / 2, BANNER.z], [BANNER.w / 2, BANNER.y + BANNER.h / 2, BANNER.z],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const look = new THREE.Vector3(0, (low + BANNER.y + BANNER.h / 2) / 2, (cz + BANNER.z) / 2);
  // 가까이에서부터 조금씩 물러나며 모두 화면 안(가장자리 여백 6%)에 들어오는 첫 거리로 (= 줌아웃)
  for (let d = 4; d <= 40; d += 0.25) {
    pc.position.set(0, cy + 1 + d * 0.12, z1 + d);
    pc.lookAt(look);
    pc.updateMatrixWorld(true);
    if (must.every((p) => {
      const q = p.clone().project(pc);
      return Math.abs(q.x) < 0.94 && Math.abs(q.y) < 0.94 && q.z < 1;
    })) break;
  }
  return pc;
}
// 화면 그대로 찍어서 아래에 학교 이름 띠를 붙여 저장
function shootPhoto(pc, label, prefix = '졸업식_사진_') {
  const W = renderer.domElement.width, H = renderer.domElement.height;
  renderer.render(scene, pc);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  flashScreen();
  tone(2400, 0.05, 0.08);
  noiseHit(0.15, 3000, 0.7, 0.08);
  const shot = new Image();
  shot.onload = () => {
    const bar = Math.round(H * 0.09);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H + bar;
    const g = c.getContext('2d');
    g.drawImage(shot, 0, 0);
    g.fillStyle = '#fffaf0';
    g.fillRect(0, H, W, bar);
    g.fillStyle = '#1d2b53';
    g.font = '800 ' + Math.round(bar * 0.38) + 'px ' + FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`🎓 ${CONFIG.schoolName} ${CONFIG.ceremonyTitle} · ${label} · ${new Date().toLocaleDateString('ko-KR')}`, W / 2, H + bar / 2, W - 40);
    c.toBlob((blob) => {
      const d = new Date(), p = (n) => String(n).padStart(2, '0');
      const name = prefix + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      $('photoImg').src = c.toDataURL('image/jpeg', 0.7);
      $('photoPreview').classList.remove('hidden');
      $('photoShare').onclick = async () => {
        const file = new File([blob], name, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: label });
          } catch {}
        } else toast('사진이 다운로드 폴더에 저장되었어요');
      };
      toast('📸 찰칵! 사진이 저장되었어요');
    }, 'image/png');
  };
  shot.src = dataUrl;
}

// 🎆 불꽃놀이 쇼 (약 90초)
let fwShow = null;
function startFwShow(m) {
  fwShow = { t: 0, dur: m.dur || 90, next: 1.5, n: 0 };
  sfx.bell();
  toast(`🎆 ${m.by} 선생님이 불꽃놀이를 시작했어요! 하늘을 보세요`);
  logChat('', '🎆 불꽃놀이가 시작됐어요! 위쪽 "🌌 하늘 바라보기"를 눌러 보세요', true);
}
// 진행: 처음엔 한 발씩 크게 → 가끔 양쪽 대칭 두 발 → 마지막 15초 피날레 → 금빛 버들 일제 발사로 마무리
const FW_MAIN = ['chrys', 'pistil', 'kamuro', 'ring', 'chrys', 'palm', 'pistil', 'kamuro'];
function fwShell(x, kind) {
  launchFirework(x * 0.6 + rand(-1, 1), rand(-31, -27), x, rand(-28, -18), rand(21, 27), kind);
}
function updateFwShow(dt) {
  if (!fwShow) return;
  fwShow.t += dt;
  const T = fwShow.t, D = fwShow.dur, ph = T / D;
  if (T > D) {
    fwShow = null;
    return;
  }
  fwShow.next -= dt;
  if (fwShow.next > 0) return;
  if (ph < 0.83) {
    fwShow.next = rand(3.0, 4.6); // 한 발 한 발 여유 있게
    const kind = FW_MAIN[fwShow.n++ % FW_MAIN.length];
    if (Math.random() < 0.22) {
      const x = rand(7, 12); // 양쪽 대칭으로 같은 불꽃 두 발
      fwShell(-x, kind);
      fwShell(x, kind);
    } else fwShell(rand(-9, 9), kind);
  } else if (D - T > 5) {
    fwShow.next = rand(0.6, 1.0); // 피날레
    const r = Math.random();
    fwShell(rand(-13, 13), r < 0.45 ? 'kamuro' : r < 0.7 ? 'glitter' : 'chrys');
  } else {
    fwShow.next = 99; // 마지막: 금빛 버들 다섯 발 동시에
    for (let i = -2; i <= 2; i++) fwShell(i * 6, 'kamuro');
  }
}

// ---------------------------------------------------------------- 🖱️ 바닥 클릭으로 걷기 + 🗺️ 빠른 이동
let walkTarget = null;
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const walkMarker = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.2, 24), new THREE.MeshBasicMaterial({ color: '#ffd38a', transparent: true, depthWrite: false, toneMapped: false }));
walkMarker.rotation.x = -Math.PI / 2;
walkMarker.visible = false;
scene.add(walkMarker);
function clickWalk(ray) {
  if (gphoto.active || me.sitting != null) return;
  const hit = new THREE.Vector3();
  if (!ray.intersectPlane(_groundPlane, hit)) return;
  const d = Math.hypot(hit.x - me.x, hit.z - me.z);
  if (d > 30 || d < 0.2) return;
  walkTarget = { x: clamp(hit.x, -HX + R, HX - R), z: clamp(hit.z, -HZ + R, HZ - R), deadline: performance.now() + (d / WALK * 1.6 + 1.5) * 1000 };
  walkMarker.position.set(walkTarget.x, groundHeight(walkTarget.x, walkTarget.z) + 0.02, walkTarget.z);
  walkMarker.visible = true;
  walkMarker.userData.t = 0;
}
function updateWalkMarker(dt) {
  if (!walkMarker.visible) return;
  walkMarker.userData.t += dt;
  const t = walkMarker.userData.t;
  walkMarker.scale.setScalar(1 + Math.sin(t * 6) * 0.15);
  walkMarker.material.opacity = walkTarget ? 0.9 : Math.max(0, 0.9 - t);
  if (!walkTarget && walkMarker.material.opacity <= 0) walkMarker.visible = false;
}
function travelPlaces() {
  const b = (k) => BOOTHS.find((x) => x.key === k);
  const list = [
    ['🎄', '트리 · 선물', 0, 4.6, Math.PI],
    ['🎤', '구령대', 0, -15.2, Math.PI],
    ['📸', '포토존', PHOTO_SPOT.x, PHOTO_SPOT.z + 1.2, Math.PI],
    ['✍️', '방명록', GB_SPOT.x + Math.sin(GB_WALL.ry) * 0.6, GB_SPOT.z + Math.cos(GB_WALL.ry) * 0.6, GB_WALL.ry + Math.PI],
    ['🏆', '시상대', AWARD_BLOCKS[0].x - 1.3, AWARD_BLOCKS[0].z, Math.PI / 2],
    ['🚪', '교문', 0, 19.5, Math.PI],
    ['⛄', '눈사람 만들기', SNOWMAN.x, SNOWMAN.z + 1.4, Math.PI],
    ['🎞️', '추억 상영관', SCREEN.x + Math.sin(SCREEN.ry) * 5, SCREEN.z + Math.cos(SCREEN.ry) * 5, SCREEN.ry + Math.PI],
  ];
  for (const [k, ic, name] of [['mg_flake', '❄️', '눈송이 받기'], ['mg_bell', '🔔', '종울리기'], ['lantern', '🏮', '소원 풍등'], ['cap', '🎓', '학사모 던지기'], ['capsule', '🕰️', '타임캡슐'], ['memory', '🎨', '추억 저장소'], ['shop', '🍭', '문방구']]) {
    const bb = b(k);
    if (bb) list.push([ic, name, bb.x, bb.z, null]);
  }
  return list;
}
function openTravel() {
  if (!me.joined) return;
  if (gphoto.active) return toast('단체사진 촬영 중에는 이동할 수 없어요');
  const box = $('travelList');
  box.replaceChildren();
  for (const [ic, name, x, z, ry] of travelPlaces()) {
    const btn = document.createElement('button');
    btn.textContent = `${ic} ${name}`;
    btn.onclick = () => {
      $('travelMenu').classList.add('hidden');
      spawnPuff(me.x, me.y + 0.4, me.z, 40);
      me.x = x;
      me.z = z;
      me.groundY = me.y = groundHeight(x, z);
      me.vx = me.vz = me.speed = 0;
      if (ry != null) me.ry = ry;
      walkTarget = null;
      resolveColliders(me);
      sendMove(true);
      spawnPuff(me.x, me.y + 0.4, me.z, 40);
      sfx.whoosh();
      canvas.focus();
    };
    box.append(btn);
  }
  $('travelMenu').classList.remove('hidden');
}
$('travelbtn').onclick = openTravel;
$('travelClose').onclick = () => $('travelMenu').classList.add('hidden');

// ---------------------------------------------------------------- 순간이동할 때 눈가루
const puffs = [];
function spawnPuff(x, y, z, n = 26) {
  const arr = new Float32Array(n * 3), vel = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr.set([x, y, z], i * 3);
    vel.set([rand(-1.6, 1.6), rand(0.5, 2.6), rand(-1.6, 1.6)], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex, color: '#ffffff', size: 0.12, transparent: true, depthWrite: false }));
  scene.add(pts);
  puffs.push({ pts, vel, t: 0 });
}
function updatePuffs(dt) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i];
    f.t += dt;
    const a = f.pts.geometry.attributes.position.array, v = f.vel;
    for (let j = 0; j < a.length; j += 3) {
      v[j + 1] -= 6 * dt;
      a[j] += v[j] * dt;
      a[j + 1] += v[j + 1] * dt;
      a[j + 2] += v[j + 2] * dt;
    }
    f.pts.geometry.attributes.position.needsUpdate = true;
    f.pts.material.opacity = Math.max(0, 1 - f.t / 0.7);
    if (f.t > 0.7) {
      scene.remove(f.pts);
      f.pts.geometry.dispose();
      f.pts.material.dispose();
      puffs.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- 🌌 불꽃놀이 하늘 바라보기 (캐릭터 눈높이에서 하늘을 둘러봄)
const skyView = { on: false, yaw: 0, pitch: 0.6 };
function toggleSkyView(force) {
  const on = force ?? !skyView.on;
  if (on === skyView.on) return;
  if (on && (gphoto.active || !me.joined)) return;
  skyView.on = on;
  if (on) {
    if (cinema.on) toggleCinema();
    skyView.yaw = 0; // 학교 쪽 하늘
    skyView.pitch = 0.6;
    walkTarget = null;
    toast('🌌 화면을 드래그해서 하늘의 불꽃·풍등을 둘러보세요 · Esc로 돌아가기');
  }
  if (me.avatar) me.avatar.root.visible = !on;
  document.body.classList.toggle('skyview', on);
  $('skyBtn').textContent = on ? '↩ 원래 시점으로' : '🌌 하늘 바라보기';
}
$('skyBtn').onclick = () => toggleSkyView();
function updateSkyView() {
  $('skyBtn').classList.toggle('hidden', !me.joined || cinema.on);
  $('skyBtn').classList.toggle('pulse', !!fwShow && !skyView.on); // 불꽃놀이 중엔 반짝반짝
  if (!skyView.on) return;
  const eye = me.y + (me.avatar?.height || 1) * 0.85, cp = Math.cos(skyView.pitch);
  camera.position.set(me.x, eye, me.z);
  camera.lookAt(me.x - Math.sin(skyView.yaw) * cp, eye + Math.sin(skyView.pitch), me.z - Math.cos(skyView.yaw) * cp);
}

// ---------------------------------------------------------------- 🏫 방장이 학교 이름 바꾸기 (건물 이름판 · 현수막에 바로 반영)
// name: 전체 학교 이름 (예: 초곡초등학교), no: 몇 회 졸업식 (예: 40) → CONFIG.ceremonyTitle = '제 40회 졸업식'
const schoolPart = (name) => name.replace(/(초등학교|초)$/, '');
function setSchoolName(name, no) {
  const title = no ? `제 ${no}회 졸업식` : CONFIG.ceremonyTitle;
  if (!name || (name === CONFIG.schoolName && title === CONFIG.ceremonyTitle)) return;
  CONFIG.schoolName = name;
  CONFIG.ceremonyTitle = title;
  if (no) $('gradNoInput').value = no;
  for (const tex of [schoolPlateTex, schoolBannerTex, schoolEmblemTex, photoPanelTex, gateSignTex]) {
    if (!tex) continue;
    const c = tex.image;
    tex.userData.draw(c.getContext('2d'), c.width, c.height);
    tex.needsUpdate = true;
  }
  $('jschool').textContent = `${CONFIG.schoolName} · ${CONFIG.ceremonyTitle}`;
  if (!me.host) $('hudtitle').textContent = `🏫 ${CONFIG.schoolName} 운동장${ROOM !== 'main' ? ` (${ROOM})` : ''}`;
  $('schoolInput').value = schoolPart(name);
}
// 🎀 현수막 문구 (방장이 원하는 글씨)
function redrawSchoolTex() {
  for (const tex of [schoolPlateTex, schoolBannerTex, schoolEmblemTex, photoPanelTex]) {
    if (!tex) continue;
    const c = tex.image;
    tex.userData.draw(c.getContext('2d'), c.width, c.height);
    tex.needsUpdate = true;
  }
}
function setBannerText(text) {
  if (!text || text === CONFIG.bannerText) return;
  CONFIG.bannerText = text;
  redrawSchoolTex();
  $('bannerInput').value = text;
}
$('bannerForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('bannerInput').value.trim().slice(0, 20);
  if (!text) return toast('현수막에 쓸 글씨를 적어 주세요');
  net?.send({ t: 'host_banner', text });
  $('bannerInput').blur();
  canvas.focus();
});
// 예쁜 글씨체를 다 받은 뒤 이름판·현수막을 다시 그리기
document.fonts?.load(`80px ${CONFIG.decoFont}`, '졸업초등학교').then(redrawSchoolTex).catch(() => {});
$('schoolForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const part = schoolPart($('schoolInput').value.trim()).slice(0, 8);
  if (!part) return toast('학교 이름을 적어 주세요');
  const no = parseInt($('gradNoInput').value, 10);
  if ($('gradNoInput').value && !(no >= 1 && no <= 300)) return toast('졸업식 회차는 1~300 사이 숫자로 적어 주세요');
  net?.send({ t: 'host_school', name: part + '초등학교', no: no || undefined });
  $('schoolInput').blur();
  canvas.focus();
});

// ---------------------------------------------------------------- 🎬 감상 모드 (UI 숨기고 천천히 둘러보기) + 📸 사진 모드
const cinema = { on: false, t: 0 };
function toggleCinema() {
  cinema.on = !cinema.on;
  cinema.t = 0;
  document.body.classList.toggle('cinema', cinema.on);
  if (cinema.on) toast('🎬 감상 모드 · P 사진 찍기 · H 또는 Esc로 나가기');
}
function snapPhoto() {
  if (!me.joined) return;
  shootPhoto(camera, cinema.on ? '감상 사진' : '추억 사진');
}
$('cinemaExit').onclick = toggleCinema;
$('cinemaSnap').onclick = snapPhoto;
$('snapbtn').onclick = snapPhoto;
function updateCinemaCam(dt) {
  if (!cinema.on) return;
  cinema.t += dt;
  const a = cinema.t * 0.045 + 0.4;
  const r = 15 + Math.sin(cinema.t * 0.1) * 2.5;
  camera.position.set(Math.sin(a) * r, 3.2 + Math.sin(cinema.t * 0.13) * 1.2, 1 + Math.cos(a) * r * 1.1);
  camera.lookAt(0, fwShow ? 7.5 : 3.2, -3);
}

// ---------------------------------------------------------------- 매 프레임
// ---------------------------------------------------------------- ⛄ 나만의 미니 눈사람 (타이밍 미니게임 → 내 옆에 생김, 한 사람당 1개)
// 게이지 바의 바늘이 초록 칸에 왔을 때 멈추기 × 3번: 아래 눈덩이 → 위 눈덩이 → 얼굴과 소품
// 소품은 랜덤: 모자(털모자 · 중절모 · 귀마개) · 목도리 · 장갑 색깔
const SNOW_SPOTS = [{ x: 0, z: -7.2 }]; // 눈사람 만들기 (트리 뒤쪽 · 미니게임 3곳 중 하나)
const SNOWMAN = SNOW_SPOTS[0];
const snowKey = (uid, spot) => uid + ':' + (spot || 0);
const SNOW_COLORS = [['파란', '#2f6fd8'], ['빨간', '#d6334a'], ['초록', '#3a9a5b'], ['노란', '#f4c542'], ['보라', '#9b6bff'], ['분홍', '#ff7fbf']];
const HAT_NAMES = ['털모자', '중절모', '귀마개'];
const miniSnow = new Map(); // uid → { grp, sm }
function buildSnowman() {
  SNOW_SPOTS.forEach((p, i) => buildSnowBooth(p, i));
}
function buildSnowBooth(SNOWMAN, spot) {
  // 부스: 눈 더미 + 작은 삽 + 발판
  for (const [dx, dz, sz] of [[-0.6, -0.4, 0.5], [0.3, -0.6, 0.38], [0.8, 0.1, 0.3]]) {
    const pile = new THREE.Mesh(SPHERE, snowM);
    pile.scale.set(sz, sz * 0.55, sz);
    pile.position.set(SNOWMAN.x + dx, 0, SNOWMAN.z + dz);
    scene.add(pile);
  }
  const shovel = new THREE.Group();
  box(shovel, [0.04, 0.9, 0.04], [0, 0.45, 0], mat('#8a5a3a'));
  box(shovel, [0.26, 0.3, 0.03], [0, 0.05, 0], mat('#d6334a', { metalness: 0.3 }));
  shovel.position.set(SNOWMAN.x + 0.3, 0.3, SNOWMAN.z - 0.6);
  shovel.rotation.z = 0.35;
  scene.add(shovel);
  addCollider(SNOWMAN.x, SNOWMAN.z - 0.3, 1.6, 1.0);
  floorMark(SNOWMAN.x, SNOWMAN.z + 1.4, '⛄', '눈사람 만들기', '#6ec6ff');
  BOOTHS.push({
    key: 'snowman',
    title: '⛄ 눈사람 만들기',
    x: SNOWMAN.x,
    z: SNOWMAN.z + 1.4,
    r: 1.3,
    get prompt() {
      return mySnow(spot) ? '⛄ 여기 눈사람 다시 만들기 (원래 눈사람은 사라져요)' : '⛄ 나만의 눈사람 만들기 (미니게임)';
    },
    act: () => openSnowGame(spot),
  });
}
// 3D 미니 눈사람 (키 약 0.7m, 주인공보다 작게)
function makeMiniSnow(sm) {
  const grp = new THREE.Group();
  grp.position.set(sm.x, 0, sm.z);
  grp.rotation.y = sm.ry || 0;
  const coal = mat('#222', { roughness: 0.8 });
  const ball = (r, y) => {
    const m = new THREE.Mesh(SPHERE, snowM);
    m.scale.set(r, r * 0.92, r);
    m.position.y = y;
    grp.add(m);
  };
  ball(0.22, 0.2);
  ball(0.16, 0.5);
  const hy = 0.5; // 얼굴(위 눈덩이) 중심
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(SPHERE, coal);
    e.scale.setScalar(0.018);
    e.position.set(sx * 0.055, hy + 0.04, 0.145);
    grp.add(e);
    const ck = new THREE.Mesh(SPHERE, mat('#ff9fb0', { roughness: 0.8 }));
    ck.scale.set(0.022, 0.014, 0.01);
    ck.position.set(sx * 0.09, hy - 0.005, 0.13);
    grp.add(ck);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.1, 8), mat('#ff8a2a', { roughness: 0.6 }));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, hy, 0.19);
  grp.add(nose);
  for (let i = 0; i < 2; i++) {
    const bt = new THREE.Mesh(SPHERE, coal);
    bt.scale.setScalar(0.018);
    bt.position.set(0, 0.24 - i * 0.09, 0.205);
    grp.add(bt);
  }
  // 팔(나뭇가지) + 장갑
  const gc = sm.g >= 0 ? mat(SNOW_COLORS[sm.g][1], { roughness: 0.8 }) : null;
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.26, 5), mat('#6b4423'));
    arm.position.set(sx * 0.26, 0.33, 0);
    arm.rotation.z = sx * -1.0;
    grp.add(arm);
    if (gc) {
      const mit = new THREE.Mesh(SPHERE, gc);
      mit.scale.set(0.035, 0.04, 0.03);
      mit.position.set(sx * 0.37, 0.4, 0);
      grp.add(mit);
    }
  }
  // 목도리
  if (sm.s >= 0) {
    const sc = mat(SNOW_COLORS[sm.s][1], { roughness: 0.8 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.03, 8, 20), sc);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.38;
    grp.add(ring);
    const tail = box(grp, [0.05, 0.14, 0.02], [0.07, 0.31, 0.13], sc);
    tail.rotation.z = 0.2;
  }
  // 모자
  const hc = mat(SNOW_COLORS[sm.hc][1], { roughness: 0.75 });
  if (sm.h === 0) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hc);
    cap.position.y = hy + 0.06;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.04, 16), mat('#ffffff', { roughness: 0.9 }));
    rim.position.y = hy + 0.07;
    const pom = new THREE.Mesh(SPHERE, mat('#ffffff', { roughness: 0.9 }));
    pom.scale.setScalar(0.04);
    pom.position.y = hy + 0.22;
    grp.add(cap, rim, pom);
  } else if (sm.h === 1) {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.015, 18), hc);
    brim.position.y = hy + 0.12;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.14, 18), hc);
    crown.position.y = hy + 0.19;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.107, 0.107, 0.03, 18), mat('#222'));
    band.position.y = hy + 0.14;
    grp.add(brim, crown, band);
  } else {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.012, 6, 20, Math.PI), hc);
    arc.position.y = hy;
    for (const sx of [-1, 1]) {
      const muff = new THREE.Mesh(SPHERE, hc);
      muff.scale.set(0.03, 0.05, 0.05);
      muff.position.set(sx * 0.155, hy, 0);
      grp.add(muff);
    }
    grp.add(arc);
  }
  const lb = makeLabel('⛄ ' + sm.name, '#2f6fd8');
  lb.scale.multiplyScalar(0.8);
  lb.position.y = 0.95;
  grp.add(lb);
  scene.add(grp);
  addCollider(sm.x, sm.z, 0.45, 0.45);
  grp.userData.col = colliders[colliders.length - 1];
  return grp;
}
function removeMiniSnow(key) {
  const old = miniSnow.get(key);
  if (!old) return;
  scene.remove(old.grp);
  const ci = colliders.indexOf(old.grp.userData.col);
  if (ci >= 0) colliders.splice(ci, 1);
  miniSnow.delete(key);
}
function addMiniSnow(sm, pop) {
  const key = snowKey(sm.uid, sm.spot);
  if (miniSnow.has(key)) {
    if (!pop) return;
    removeMiniSnow(key); // 다시 만들기 → 원래 눈사람은 사라짐
  }
  const grp = makeMiniSnow(sm);
  miniSnow.set(key, { grp, sm });
  if (pop) {
    spawnPuff(sm.x, 0.5, sm.z, 30);
    grp.scale.setScalar(0.01);
    grp.userData.grow = 0;
  }
}
function setSnowmen(list) {
  for (const key of [...miniSnow.keys()]) removeMiniSnow(key); // 부딪힘 칸도 같이 치움
  (list || []).forEach((sm) => addMiniSnow(sm, false));
}
function updateSnowman(dt) {
  for (const { grp } of miniSnow.values()) {
    if (grp.userData.grow == null) continue;
    grp.userData.grow = Math.min(1, grp.userData.grow + dt * 2.2);
    const k = grp.userData.grow, e = 1 + Math.sin(k * Math.PI) * 0.25; // 뿅 하고 커짐
    grp.scale.setScalar(k * e);
    if (k >= 1) grp.scale.setScalar(1), (grp.userData.grow = null);
  }
}
// 내 옆 빈자리 찾기 (부스 · 다른 눈사람 · 장애물과 겹치지 않게)
function findSnowSpot() {
  const free = (x, z) => {
    if (Math.abs(x) > 16 || z < -14 || z > 19.5 || rawHeight(x, z) > 0) return false;
    for (const c of colliders) if (x > c.x0 - 0.35 && x < c.x1 + 0.35 && z > c.z0 - 0.35 && z < c.z1 + 0.35) return false;
    for (const b of BOOTHS) if (Math.hypot(x - b.x, z - b.z) < 1.1) return false;
    for (const { sm } of miniSnow.values()) if (Math.hypot(x - sm.x, z - sm.z) < 0.8) return false;
    return Math.hypot(x - me.x, z - me.z) > 0.6;
  };
  for (const r of [0.9, 1.3, 1.8, 2.4, 3.1, 4, 5]) {
    for (let i = 0; i < 16; i++) {
      const a = me.ry + Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
      const x = me.x + Math.sin(a) * r, z = me.z + Math.cos(a) * r;
      if (free(x, z)) return { x, z };
    }
  }
  return { x: me.x + 1, z: me.z };
}

// 🎮 미니게임
const sg = { stage: 0, pos: 0, dir: 1, speed: 0.8, zone: [0.4, 0.62], run: false, last: 0, acc: null, done: false };
const SG_STEPS = ['아래 눈덩이', '위 눈덩이', '얼굴과 소품'];
function mySnow(spot) {
  return miniSnow.get(snowKey(myUid, spot));
}
function openSnowGame(spot) {
  if (!me.joined) return;
  sg.spot = spot || 0;
  if (mySnow(sg.spot)) toast('⛄ 다시 만들면 여기서 만든 원래 눈사람은 사라져요');
  Object.keys(keys).forEach((k) => (keys[k] = false));
  Object.assign(sg, { stage: 0, pos: 0, dir: 1, speed: 0.75, run: true, last: performance.now(), done: false });
  sg.acc = { h: Math.floor(Math.random() * 3), hc: Math.floor(Math.random() * 6), s: Math.random() < 0.85 ? Math.floor(Math.random() * 6) : -1, g: Math.random() < 0.8 ? Math.floor(Math.random() * 6) : -1 };
  newZone();
  drawSnowPreview();
  $('sgMsg').textContent = '바늘이 초록 칸에 왔을 때 멈춰요!';
  $('sgHit').disabled = false;
  $('snowGame').classList.remove('hidden');
  requestAnimationFrame(sgLoop);
}
function newZone() {
  const w = [0.24, 0.18, 0.13][sg.stage] || 0.13; // 단계마다 칸이 좁아짐
  const a = 0.1 + Math.random() * (0.8 - w);
  sg.zone = [a, a + w];
  $('sgZone').style.left = a * 100 + '%';
  $('sgZone').style.width = w * 100 + '%';
  $('sgStep').textContent = `${sg.stage + 1}단계 · ${SG_STEPS[sg.stage]}`;
}
function sgLoop(now) {
  if (!sg.run) return;
  const dt = Math.min(0.05, (now - sg.last) / 1000);
  sg.last = now;
  if (!sg.done) {
    sg.pos += sg.dir * sg.speed * dt;
    if (sg.pos > 1) (sg.pos = 1), (sg.dir = -1);
    if (sg.pos < 0) (sg.pos = 0), (sg.dir = 1);
    $('sgNeedle').style.left = sg.pos * 100 + '%';
  }
  requestAnimationFrame(sgLoop);
}
function snowHit() {
  if (!sg.run || sg.done) return;
  if (sg.pos >= sg.zone[0] && sg.pos <= sg.zone[1]) {
    sg.stage++;
    sfx.step(1.2);
    sfx.chime();
    drawSnowPreview();
    if (sg.stage >= 3) return finishSnow();
    $('sgMsg').textContent = ['', '좋아요! 이번엔 위 눈덩이!', '거의 다 왔어요! 얼굴을 꾸며요!'][sg.stage];
    sg.speed += 0.3; // 점점 빨라짐
    newZone();
  } else {
    $('sgMsg').textContent = '앗, 아쉬워요! 다시 한 번!';
    const bar = $('sgBar');
    bar.classList.remove('shake');
    void bar.offsetWidth;
    bar.classList.add('shake');
    sfx.whoosh();
  }
}
function finishSnow() {
  sg.done = true;
  $('sgHit').disabled = true;
  const a = sg.acc;
  const parts = [`${SNOW_COLORS[a.hc][0]} ${HAT_NAMES[a.h]}`];
  if (a.s >= 0) parts.push(`${SNOW_COLORS[a.s][0]} 목도리`);
  if (a.g >= 0) parts.push(`${SNOW_COLORS[a.g][0]} 장갑`);
  $('sgMsg').textContent = '⛄ 완성! ' + parts.join(' · ');
  sfx.sparkle();
  const p = findSnowSpot();
  const ry = Math.atan2(me.x - p.x, me.z - p.z); // 나를 바라보게
  net?.send({ t: 'snowman_make', x: p.x, z: p.z, ry, spot: sg.spot, ...a });
  rallyMark('snow');
  setTimeout(() => {
    sg.run = false;
    $('snowGame').classList.add('hidden');
    canvas.focus();
    toast('⛄ 내 옆에 나만의 눈사람이 생겼어요!');
  }, 1800);
}
function closeSnowGame() {
  sg.run = false;
  $('snowGame').classList.add('hidden');
  canvas.focus();
}
$('sgHit').onclick = snowHit;
$('sgClose').onclick = closeSnowGame;
// 미리보기 (2D): 단계마다 쌓이고, 마지막에 얼굴과 소품
function drawSnowPreview() {
  const c = $('sgPreview'), g = c.getContext('2d'), W = c.width, H = c.height, a = sg.acc;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#eaf2ff';
  g.beginPath();
  g.ellipse(W / 2, H - 22, 90, 16, 0, 0, Math.PI * 2);
  g.fill();
  const circle = (x, y, r, fill, ghost) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    if (ghost) {
      g.setLineDash([6, 6]);
      g.strokeStyle = '#9fb4d6';
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
    } else {
      g.fillStyle = fill;
      g.fill();
      g.strokeStyle = '#c9d6ea';
      g.lineWidth = 2;
      g.stroke();
    }
  };
  const bx = W / 2, by = H - 70, ty = H - 150;
  circle(bx, by, 52, '#fff', sg.stage < 1);
  circle(bx, ty, 38, '#fff', sg.stage < 2);
  if (sg.stage < 3) return;
  const col = (i) => SNOW_COLORS[i][1];
  // 팔 + 장갑
  g.strokeStyle = '#6b4423';
  g.lineWidth = 4;
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.moveTo(bx + sx * 45, by - 22);
    g.lineTo(bx + sx * 85, by - 48);
    g.stroke();
    if (a.g >= 0) circle(bx + sx * 88, by - 50, 9, col(a.g));
  }
  // 얼굴
  g.fillStyle = '#222';
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.arc(bx + sx * 12, ty - 8, 4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#ff8a2a';
  g.beginPath();
  g.moveTo(bx, ty);
  g.lineTo(bx + 26, ty + 4);
  g.lineTo(bx, ty + 8);
  g.fill();
  g.fillStyle = '#ff9fb0';
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.ellipse(bx + sx * 22, ty + 8, 6, 4, 0, 0, Math.PI * 2);
    g.fill();
  }
  // 목도리
  if (a.s >= 0) {
    g.fillStyle = col(a.s);
    g.fillRect(bx - 36, ty + 28, 72, 12);
    g.fillRect(bx + 10, ty + 34, 12, 30);
  }
  // 모자
  g.fillStyle = col(a.hc);
  if (a.h === 0) {
    g.beginPath();
    g.arc(bx, ty - 20, 36, Math.PI, 0);
    g.fill();
    g.fillStyle = '#fff';
    g.fillRect(bx - 38, ty - 24, 76, 9);
    g.beginPath();
    g.arc(bx, ty - 58, 9, 0, Math.PI * 2);
    g.fill();
  } else if (a.h === 1) {
    g.fillRect(bx - 40, ty - 32, 80, 6);
    g.fillRect(bx - 24, ty - 74, 48, 44);
    g.fillStyle = '#222';
    g.fillRect(bx - 24, ty - 40, 48, 7);
  } else {
    g.strokeStyle = col(a.hc);
    g.lineWidth = 5;
    g.beginPath();
    g.arc(bx, ty, 40, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    for (const sx of [-1, 1]) circle(bx + sx * 38, ty - 4, 11, col(a.hc));
  }
}

// ---------------------------------------------------------------- 🎞️ 추억 상영관 (선생님이 올린 사진이 빔 스크린에 슬라이드로)
// 사진은 서버(방)에 저장 · 화면은 시계 기준 6초마다 다음 장 → 모두가 같은 사진을 봄
const SCREEN = { x: 11, z: -14.5, ry: -0.25 }; // 구령대 앞 오른쪽 (원래 포토존 자리) · 살짝 가운데를 봄
const SLIDE_SEC = 6;
const slides = { ids: [], cache: new Map(), canvas: null, tex: null, idx: -1, prev: null, cur: null, fade: 1 };
function buildScreen() {
  const grp = new THREE.Group();
  grp.position.set(SCREEN.x, 0, SCREEN.z);
  grp.rotation.y = SCREEN.ry;
  scene.add(grp);
  // 모델 원본: 가로 1.904 · 높이 1.708 · 바닥 y = -0.854 · 앞면 +z (화면 앞면 z ≈ 0.02)
  // 사진 자리: 금테 안쪽 · 전구줄 아래 (y -0.402 ~ 0.404) → 16:9로 가운데
  const CIN_S = 6 / 1.904; // 가로 6m
  const sh = 0.8 * CIN_S, sw = (sh * 16) / 9;
  slides.canvas = document.createElement('canvas');
  slides.canvas.width = 1280;
  slides.canvas.height = 720;
  slides.tex = new THREE.CanvasTexture(slides.canvas);
  slides.tex.colorSpace = THREE.SRGBColorSpace;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: slides.tex, toneMapped: false }));
  scr.position.set(0, (0.001 + 0.854) * CIN_S, 0.03 * CIN_S);
  grp.add(scr);
  // 모델을 불러오기 전까지 보이는 임시 모양 (테두리 · 다리 · 제목판)
  const oldCin = new THREE.Group();
  grp.add(oldCin);
  const dark = mat('#1b1f2a', { roughness: 0.6 });
  box(oldCin, [5.6, 3.0, 0.12], [0, scr.position.y, -0.08], dark);
  for (const sx of [-2.7, 2.7]) box(oldCin, [0.12, 4.4, 0.12], [sx, 2.2, -0.12], dark);
  const tt = canvasTexture(640, 110, (g, w, h) => {
    g.fillStyle = 'rgba(29,43,83,.85)';
    roundRect(g, 0, 0, w, h, 40);
    g.fill();
    g.fillStyle = '#ffd27a';
    g.font = `800 56px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🎞️ 우리들의 추억 상영관', w / 2, h / 2 + 4);
  });
  const title = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.45), new THREE.MeshBasicMaterial({ map: tt, transparent: true, toneMapped: false }));
  title.position.set(0, 4.9, 0);
  oldCin.add(title);
  grp.updateMatrixWorld(true);
  // 화면 위 전구줄 (모델 그림의 전구 자리에 맞춰 반짝이게)
  [[183, 180], [242, 195], [305, 190], [360, 170], [414, 188], [476, 196], [538, 188], [592, 170], [646, 190], [708, 196], [767, 180]].forEach(([px, py]) => {
    const v = grp.localToWorld(new THREE.Vector3(px * 0.002 - 0.952, 0.854 - py * 0.002 + 0.854, 0.07).multiplyScalar(CIN_S));
    addBulb(v.x, v.y, v.z, '#ffe9a8');
  });
  for (const sx of [-2.7, 0, 2.7]) {
    const v = grp.localToWorld(new THREE.Vector3(sx, 0, 0));
    addCollider(v.x, v.z, 0.5, 0.5);
  }
  gltfLoader()
    .loadAsync('./models/cinema.glb')
    .then((g) => {
      const m = g.scene;
      m.scale.setScalar(CIN_S);
      m.position.y = 0.854 * CIN_S;
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
      });
      grp.add(m);
      grp.remove(oldCin);
    })
    .catch((e) => console.warn('상영관 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
  drawSlide();
}
function slideImg(id) {
  if (!slides.cache.has(id)) {
    const im = new Image();
    im.onload = () => (im.ready = true);
    im.src = `./slide?room=${encodeURIComponent(ROOM)}&id=${encodeURIComponent(id)}`;
    slides.cache.set(id, im);
  }
  return slides.cache.get(id);
}
function drawFit(g, im, a) {
  const W = 1280, H = 720, sc = Math.min(W / im.naturalWidth, H / im.naturalHeight);
  const w = im.naturalWidth * sc, h = im.naturalHeight * sc;
  g.globalAlpha = a;
  g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
  g.globalAlpha = 1;
}
function drawSlide() {
  const g = slides.canvas.getContext('2d'), W = 1280, H = 720;
  g.fillStyle = '#0f1932'; // 상영관 모델 화면의 남색과 맞춤
  g.fillRect(0, 0, W, H);
  if (!slides.ids.length) {
    g.fillStyle = '#ffd27a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 64px ${FONT}`;
    g.fillText('🎞️ 추억 상영관', W / 2, H / 2 - 50);
    g.fillStyle = '#c9cfe0';
    g.font = `600 38px ${FONT}`;
    g.fillText('선생님이 사진을 올리면 여기서 슬라이드로 보여요', W / 2, H / 2 + 40);
  } else {
    if (slides.prev?.ready && slides.fade < 1) drawFit(g, slides.prev, 1 - slides.fade);
    if (slides.cur?.ready) drawFit(g, slides.cur, slides.fade);
    g.fillStyle = 'rgba(0,0,0,.45)';
    roundRect(g, W - 150, H - 62, 130, 44, 22);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `700 26px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${slides.idx + 1} / ${slides.ids.length}`, W - 85, H - 39);
  }
  slides.tex.needsUpdate = true;
}
function setSlides(ids) {
  slides.ids = ids || [];
  if ($('slideModal') && !$('slideModal').classList.contains('hidden')) renderSlideManager();
  slides.idx = -1;
  slides.prev = slides.cur = null;
  if (slides.canvas) drawSlide();
}
function updateSlides(dt) {
  if (!slides.canvas || !slides.ids.length) return;
  const n = slides.ids.length, idx = Math.floor(Date.now() / 1000 / SLIDE_SEC) % n;
  if (idx !== slides.idx) {
    slides.idx = idx;
    slides.prev = slides.cur;
    slides.cur = slideImg(slides.ids[idx]);
    slideImg(slides.ids[(idx + 1) % n]); // 다음 장 미리 받아 두기
    slides.fade = 0;
  }
  if (!slides.cur || !slides.cur.ready || slides.fade >= 1) return; // 받는 중이거나 이미 다 그림
  slides.fade = Math.min(1, slides.fade + dt / 0.8);
  drawSlide();
}
// 선생님: 사진 올리기 (휴대폰 사진도 1280px JPEG로 줄여서 보냄)
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * sc);
  c.height = Math.round(bmp.height * sc);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  for (const q of [0.82, 0.7, 0.55, 0.4]) {
    const url = c.toDataURL('image/jpeg', q);
    if (url.length < 850000) return url;
  }
  return null;
}
$('slideFiles').addEventListener('change', async (e) => {
  const files = [...e.target.files].filter((f) => f.type.startsWith('image/'));
  e.target.value = '';
  if (!files.length) return;
  if (!net || !net.ws || net.ws.readyState !== 1) return toast('서버에 연결된 뒤에 올릴 수 있어요');
  let sent = 0;
  for (const f of files) {
    if (slides.ids.length + sent >= 30) {
      toast('🎞️ 사진은 30장까지 올릴 수 있어요');
      break;
    }
    try {
      const data = await shrinkImage(f);
      if (!data) continue;
      net.send({ t: 'slide_add', data });
      sent++;
      toast(`🎞️ 사진 올리는 중… (${sent}/${files.length})`);
      await new Promise((r) => setTimeout(r, 250));
    } catch (err) {
      console.warn('사진을 읽지 못했어요', err);
    }
  }
  if (sent) toast(`🎞️ 사진 ${sent}장을 추억 상영관에 올렸어요`);
  canvas.focus();
});
// 지우기 같은 되돌릴 수 없는 버튼: 한 번 누르면 "한 번 더 누르면 …"으로 바뀌고, 3초 안에 또 누르면 실행
// (브라우저 확인창 confirm()은 앱 안 브라우저 등에서 막혀서 늘 "취소"가 되는 경우가 있어 쓰지 않음)
function armConfirm(btn, armedText, action) {
  if (btn.dataset.armed) {
    clearTimeout(+btn.dataset.armed);
    delete btn.dataset.armed;
    btn.textContent = btn.dataset.label;
    btn.classList.remove('armed');
    return action();
  }
  btn.dataset.label = btn.textContent;
  btn.textContent = armedText;
  btn.classList.add('armed');
  btn.dataset.armed = setTimeout(() => {
    delete btn.dataset.armed;
    btn.textContent = btn.dataset.label;
    btn.classList.remove('armed');
  }, 3000);
}
// 🎞️ 사진 관리 창: 한 장씩 빼기 · ◀▶ 순서 바꾸기 · 더 넣기 · 모두 지우기
function renderSlideManager() {
  $('slideCount').textContent = slides.ids.length + ' / 30장';
  const list = $('slideList');
  list.replaceChildren();
  if (!slides.ids.length) {
    const p = document.createElement('p');
    p.className = 'gb-empty';
    p.textContent = '아직 올린 사진이 없어요. "사진 더 넣기"로 올려 보세요.';
    list.append(p);
  }
  slides.ids.forEach((id, i) => {
    const card = document.createElement('div');
    card.className = 'slide-item';
    const im = document.createElement('img');
    im.src = `./slide?room=${encodeURIComponent(ROOM)}&id=${encodeURIComponent(id)}`;
    im.alt = i + 1 + '번 사진';
    const no = document.createElement('b');
    no.textContent = i + 1;
    const bar = document.createElement('div');
    const btn = (txt, label, fn, dis) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      b.setAttribute('aria-label', label);
      b.disabled = !!dis;
      b.onclick = fn;
      bar.append(b);
      return b;
    };
    const move = (d) => {
      const ids = [...slides.ids];
      [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
      setSlides(ids);
      renderSlideManager();
      net?.send({ t: 'slide_order', ids });
    };
    btn('◀', '앞으로', () => move(-1), i === 0);
    btn('▶', '뒤로', () => move(1), i === slides.ids.length - 1);
    const del = btn('🗑️ 빼기', '이 사진 빼기', () => armConfirm(del, '한 번 더!', () => net?.send({ t: 'slide_del', id })));
    del.className = 'del';
    card.append(im, no, bar);
    list.append(card);
  });
}
function openSlideManager() {
  renderSlideManager();
  $('slideModal').classList.remove('hidden');
}
$('slideManage').onclick = openSlideManager;
$('slideClose').onclick = () => {
  $('slideModal').classList.add('hidden');
  canvas.focus();
};
$('slideClear').onclick = () => {
  if (!slides.ids.length) return toast('올린 사진이 없어요');
  armConfirm($('slideClear'), '한 번 더 누르면 모두 지워져요', () => {
    if (!net || !net.ws || net.ws.readyState !== 1) return toast('서버에 연결된 뒤에 지울 수 있어요');
    net.send({ t: 'slide_clear' });
    toast('🎞️ 추억 상영관 사진을 모두 지웠어요');
  });
};

// ---------------------------------------------------------------- 🎨 추억 저장소 (그림판) + 🖼️ 갤러리판
// 한 사람(기기)당 그림 1장. 다시 저장하면 바뀌고, "내 그림 내리기"로 없앨 수 있음. 그림은 방 서버에 저장
const DRAW_COLORS = ['#1b1f2a', '#e04a5a', '#ff8a2a', '#f4c542', '#3a9a5b', '#6ec6ff', '#2f7fbf', '#7b4dd6', '#ff8fab', '#8a5a3a'];
const drawPadState = { color: DRAW_COLORS[0], size: 10, eraser: false, undo: [], drawing: false, last: null, dirty: false };
const padCanvas = $('drawPad'), padG = padCanvas.getContext('2d');
let draws = []; // [{ uid, name, title, v }]
function padClear() {
  padG.fillStyle = '#ffffff';
  padG.fillRect(0, 0, padCanvas.width, padCanvas.height);
}
function padPos(e) {
  const r = padCanvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * padCanvas.width, y: ((e.clientY - r.top) / r.height) * padCanvas.height };
}
function padLine(a, b) {
  padG.strokeStyle = drawPadState.eraser ? '#ffffff' : drawPadState.color;
  padG.lineWidth = drawPadState.eraser ? drawPadState.size * 2.2 : drawPadState.size;
  padG.lineCap = padG.lineJoin = 'round';
  padG.beginPath();
  padG.moveTo(a.x, a.y);
  padG.lineTo(b.x + 0.01, b.y);
  padG.stroke();
}
padCanvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  padCanvas.setPointerCapture(e.pointerId);
  drawPadState.undo.push(padG.getImageData(0, 0, padCanvas.width, padCanvas.height));
  if (drawPadState.undo.length > 20) drawPadState.undo.shift();
  drawPadState.drawing = true;
  drawPadState.dirty = true;
  drawPadState.last = padPos(e);
  padLine(drawPadState.last, drawPadState.last);
});
padCanvas.addEventListener('pointermove', (e) => {
  if (!drawPadState.drawing) return;
  const p = padPos(e);
  padLine(drawPadState.last, p);
  drawPadState.last = p;
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) padCanvas.addEventListener(ev, () => (drawPadState.drawing = false));
DRAW_COLORS.forEach((c, i) => {
  const b = document.createElement('button');
  b.className = 'draw-color' + (i === 0 ? ' on' : '');
  b.style.background = c;
  b.setAttribute('aria-label', '색 ' + (i + 1));
  b.onclick = () => {
    drawPadState.color = c;
    drawPadState.eraser = false;
    document.querySelectorAll('.draw-color, #drawEraser').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
  };
  $('drawColors').append(b);
});
document.querySelectorAll('.draw-sizes button').forEach((b) => {
  b.onclick = () => {
    drawPadState.size = +b.dataset.size;
    document.querySelectorAll('.draw-sizes button').forEach((x) => x.classList.toggle('on', x === b));
  };
});
$('drawEraser').onclick = () => {
  drawPadState.eraser = true;
  document.querySelectorAll('.draw-color').forEach((x) => x.classList.remove('on'));
  $('drawEraser').classList.add('on');
};
$('drawUndo').onclick = () => {
  const d = drawPadState.undo.pop();
  if (d) padG.putImageData(d, 0, 0);
};
$('drawWipe').onclick = () => {
  drawPadState.undo.push(padG.getImageData(0, 0, padCanvas.width, padCanvas.height));
  padClear();
  drawPadState.dirty = true;
};
const drawUrl = (d) => `./draw?room=${encodeURIComponent(ROOM)}&uid=${encodeURIComponent(d.uid)}&v=${d.v}`;
function myDraw() {
  return draws.find((d) => d.uid === myUid);
}
function openDraw() {
  if (!me.joined) return;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  drawPadState.undo = [];
  drawPadState.dirty = false;
  padClear();
  const mine = myDraw();
  $('drawTitle').value = mine ? mine.title : '';
  $('drawDelete').classList.toggle('hidden', !mine);
  $('drawSave').textContent = mine ? '🖼️ 고친 그림으로 바꾸기' : '🖼️ 갤러리에 전시하기';
  if (mine) {
    // 내 그림을 불러와서 이어 그리기 (다시 그리려면 "새로 그리기")
    const im = new Image();
    im.onload = () => padG.drawImage(im, 0, 0, padCanvas.width, padCanvas.height);
    im.src = drawUrl(mine);
  }
  $('drawModal').classList.remove('hidden');
}
function closeDraw() {
  $('drawModal').classList.add('hidden');
  canvas.focus();
}
$('drawClose').onclick = closeDraw;
$('drawSave').onclick = () => {
  if (!myDraw() && !drawPadState.dirty) return toast('🎨 먼저 추억을 그려 주세요!');
  if (!net || !net.ws || net.ws.readyState !== 1) return toast('서버에 연결된 뒤에 저장할 수 있어요');
  let data = padCanvas.toDataURL('image/jpeg', 0.85);
  if (data.length > 580000) data = padCanvas.toDataURL('image/jpeg', 0.6);
  net.send({ t: 'draw_save', data, title: $('drawTitle').value.trim().slice(0, 20) });
  rallyMark('memory');
  closeDraw();
  sfx.sparkle();
  toast('🖼️ 추억 그림을 갤러리에 전시했어요!');
};
$('drawDelete').onclick = () => {
  if (!myDraw()) return;
  armConfirm($('drawDelete'), '한 번 더 누르면 내려가요', () => {
    net?.send({ t: 'draw_del' });
    closeDraw();
    toast('🗑️ 내 그림을 갤러리에서 내렸어요');
  });
};

// 🖼️ 갤러리판: 저장소 옆에 세워 두고, 모든 그림을 한 판에 (적을 땐 크게, 많아지면 작게)
const GALLERY = { x: 15, z: 3.5 };
const gallery = { mesh: null, canvas: null, tex: null, page: -1, dirty: true, imgs: new Map() };
function buildGallery() {
  const grp = new THREE.Group();
  grp.position.set(GALLERY.x, 0, GALLERY.z);
  grp.rotation.y = -Math.PI / 2; // 운동장 안쪽(왼쪽)을 바라봄
  scene.add(grp);
  // 갤러리판: Meshy 모델 (나무 테두리 크림색 판 + 리본·종·전구 장식). 그림은 투명 판으로 크림 판 위에 겹쳐 그림
  // 모델 원본: 가로 1.903 · 높이 1.287 · 바닥 y = -0.6518 · 판 앞면 z = 0.0038 (그림 영역 가로 1.695 · 세로 0.749, 가운데 y = 0.0343)
  const GAL_S = 3.0;
  const oldGal = new THREE.Group(); // 모델을 불러오기 전까지 보이는 임시 모양
  grp.add(oldGal);
  const wood = mat('#6b4423', { roughness: 0.6 });
  box(oldGal, [4.8, 2.9, 0.1], [0, 2.05, -0.06], wood);
  for (const sx of [-2.3, 2.3]) box(oldGal, [0.14, 3.6, 0.14], [sx, 1.8, -0.1], wood);
  box(oldGal, [5.0, 0.08, 0.3], [0, 3.55, -0.06], snowM);
  gallery.canvas = document.createElement('canvas');
  gallery.canvas.width = 2048;
  gallery.canvas.height = Math.round((2048 * 0.749) / 1.695);
  gallery.tex = new THREE.CanvasTexture(gallery.canvas);
  gallery.tex.colorSpace = THREE.SRGBColorSpace;
  gallery.tex.anisotropy = 8;
  gallery.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.695 * GAL_S, 0.749 * GAL_S), new THREE.MeshBasicMaterial({ map: gallery.tex, transparent: true, depthWrite: false, toneMapped: false }));
  gallery.mesh.position.set(0, (0.0343 + 0.6518) * GAL_S, 0.0038 * GAL_S + 0.02);
  grp.add(gallery.mesh);
  gltfLoader()
    .loadAsync('./models/gallery.glb')
    .then((gl) => {
      const m = gl.scene;
      m.scale.setScalar(GAL_S);
      m.position.set(0, 0.6518 * GAL_S, 0);
      m.traverse((o) => {
        if (!o.isMesh) return;
        const mt = o.material;
        mt.metalness = 0; // 금속 재질이면 밤 조명에서 까맣게 보여서 뺌
        mt.metalnessMap = null;
        mt.emissive = new THREE.Color('#ffffff');
        mt.emissiveMap = mt.map;
        mt.emissiveIntensity = 0.22;
        mt.needsUpdate = true;
      });
      grp.add(m);
      grp.remove(oldGal);
      gallery.clear = true; // 이제 배경은 모델의 크림색 판 → 제목과 그림만 그림
      gallery.dirty = true;
    })
    .catch((e) => console.warn('갤러리판 모델을 불러오지 못했어요 (임시 모양으로 보여요)', e));
  grp.updateMatrixWorld(true);
  for (const sx of [-2.6, -1.3, 0, 1.3, 2.6]) {
    const v = grp.localToWorld(new THREE.Vector3(sx, 0, 0));
    addCollider(v.x, v.z, 0.5, 0.5);
  }
  const front = grp.localToWorld(new THREE.Vector3(0, 0, 1.6));
  floorMark(front.x, front.z, '🖼️', '추억 갤러리', '#7b4dd6', 1.2);
  drawGallery();
}
function galleryImg(d) {
  const key = d.uid + ':' + d.v;
  if (!gallery.imgs.has(key)) {
    const im = new Image();
    im.onload = () => ((im.ready = true), (gallery.dirty = true));
    im.src = drawUrl(d);
    gallery.imgs.set(key, im);
  }
  return gallery.imgs.get(key);
}
function drawGallery() {
  const g = gallery.canvas.getContext('2d'), W = gallery.canvas.width, H = gallery.canvas.height;
  g.clearRect(0, 0, W, H);
  if (!gallery.clear) {
    g.fillStyle = '#f3e7cf';
    g.fillRect(0, 0, W, H);
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#5a3a1e';
  g.font = `800 64px ${FONT}`;
  g.fillText('🖼️ 우리들의 추억 갤러리', W / 2, 62);
  if (!draws.length) {
    g.fillStyle = '#8a6a48';
    g.font = `600 48px ${FONT}`;
    g.fillText('옆 🎨 추억 저장소에서 그린 그림이 여기에 걸려요', W / 2, H / 2 + 30);
  } else {
    // 칸 하나 = 그림 + 아래 이름 (650×520). 처음엔 크게(최대 원래 크기), 많아지면 줄여서 모두 보이게
    const top = 115, aw = W - 60, ah = H - top - 20, CW = 650, CH = 520;
    const L = fitGrid(draws.length, aw, ah, CW, CH, 1);
    const cw = CW * L.s, chh = CH * L.s, ox = (W - L.cols * cw) / 2;
    draws.forEach((d, i) => {
      const cx = ox + (i % L.cols) * cw, cy = top + Math.floor(i / L.cols) * chh;
      const sd = hash(d.uid + 'p');
      g.save();
      g.translate(cx + cw / 2, cy + chh / 2);
      g.scale(L.s, L.s);
      g.rotate((((sd % 7) - 3) * 1.3 * Math.PI) / 180);
      const pw = 590, ph = 486, x = -pw / 2, y = -ph / 2;
      g.save();
      g.shadowColor = 'rgba(60,40,20,0.35)';
      g.shadowBlur = 20;
      g.shadowOffsetY = 8;
      g.fillStyle = '#fffdf8';
      roundRect(g, x, y, pw, ph, 10);
      g.fill();
      g.restore();
      const im = galleryImg(d), iw = pw - 44, ih = iw * (440 / 640);
      g.fillStyle = '#f1ede4';
      g.fillRect(x + 22, y + 22, iw, ih);
      if (im.ready) g.drawImage(im, x + 22, y + 22, iw, ih);
      // 마스킹 테이프
      g.save();
      g.translate(0, y + 2);
      g.rotate(((sd % 5) - 2) * 0.05);
      g.globalAlpha = 0.85;
      g.fillStyle = ['#ff9ec4', '#8fd3ff', '#ffd36b', '#9fe3c9', '#b9a8ff'][sd % 5];
      g.fillRect(-70, -18, 140, 36);
      g.restore();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#3a2a1a';
      g.font = `800 30px ${FONT}`;
      g.fillText(d.title || '나의 추억', 0, y + 22 + ih + 34, pw - 40);
      g.fillStyle = '#8a6a48';
      g.font = `600 24px ${FONT}`;
      g.fillText('— ' + d.name, 0, y + 22 + ih + 68, pw - 40);
      g.restore();
    });
  }
  gallery.tex.needsUpdate = true;
  gallery.dirty = false;
}
function updateGallery() {
  if (!gallery.canvas) return;
  if (gallery.dirty) drawGallery();
}
function setDraws(list) {
  draws = list || [];
  gallery.dirty = true;
  if (!$('galleryModal').classList.contains('hidden')) openGallery();
}
// 갤러리판을 누르면 모든 그림을 크게 보기
function openGallery() {
  Object.keys(keys).forEach((k) => (keys[k] = false));
  const box = $('galleryList');
  box.replaceChildren();
  $('galleryCount').textContent = draws.length + '점의 추억';
  if (!draws.length) {
    const p = document.createElement('p');
    p.className = 'wall-empty';
    p.textContent = '아직 걸린 그림이 없어요. 🎨 추억 저장소에서 첫 그림을 그려 보세요!';
    box.append(p);
  }
  const list = [...draws].reverse();
  list.forEach((d, i) => {
    const f = document.createElement('figure');
    f.className = 'art-frame' + (d.uid === myUid ? ' mine' : '');
    f.style.setProperty('--d', Math.min(i, 24) * 50 + 'ms');
    f.tabIndex = 0;
    const im = document.createElement('img');
    im.src = drawUrl(d);
    im.alt = d.title || '추억 그림';
    im.loading = 'lazy';
    const cap = document.createElement('figcaption');
    const tt = document.createElement('b');
    tt.textContent = d.title || '나의 추억';
    const nm = document.createElement('span');
    nm.textContent = d.name + (d.uid === myUid ? ' · 내 그림' : '');
    cap.append(tt, nm);
    f.append(im, cap);
    f.onclick = () => openArt(list, i);
    f.onkeydown = (e) => e.key === 'Enter' && openArt(list, i);
    box.append(f);
  });
  $('galleryModal').classList.remove('hidden');
}
// 🔍 그림 크게 보기 (◀ ▶로 넘기기)
const artView = { list: [], i: 0 };
function openArt(list, i) {
  artView.list = list;
  artView.i = i;
  showArt();
  $('artLight').classList.remove('hidden');
}
function showArt() {
  const d = artView.list[artView.i];
  if (!d) return;
  $('artImg').src = drawUrl(d);
  $('artTitle').textContent = d.title || '나의 추억';
  $('artName').textContent = '— ' + d.name;
  $('artCount').textContent = artView.i + 1 + ' / ' + artView.list.length;
}
function stepArt(k) {
  const n = artView.list.length;
  if (!n) return;
  artView.i = (artView.i + k + n) % n;
  showArt();
}
$('artPrev').onclick = () => stepArt(-1);
$('artNext').onclick = () => stepArt(1);
$('artClose').onclick = () => $('artLight').classList.add('hidden');
$('artLight').addEventListener('pointerdown', (e) => e.target === $('artLight') && $('artLight').classList.add('hidden'));
$('galleryClose').onclick = () => $('galleryModal').classList.add('hidden');

// 갤러리판 앞 바닥 표시 근처인지
const nearGallery = () => me.sitting == null && Math.hypot(me.x - (GALLERY.x - 1.6), me.z - GALLERY.z) < 2.2;
const autoSeen = { gb: false, gal: false };
const MODAL_IDS = ['mgModal', 'gbModal', 'gbView', 'galleryModal', 'artLight', 'drawModal', 'shopModal', 'giftModal', 'capsuleModal', 'balloonModal', 'snowGame', 'slideModal', 'stampModal', 'rallyModal', 'travelMenu', 'photoPreview'];
const anyModal = () => MODAL_IDS.some((id) => $(id) && !$(id).classList.contains('hidden'));
function updateAutoViews() {
  if (!me.joined || gphoto.active || skyView.on) return;
  const nGb = nearGuestbook();
  if (nGb && !autoSeen.gb && myGb() && !anyModal()) openGbView();
  autoSeen.gb = nGb;
  const nGal = nearGallery();
  if (nGal && !autoSeen.gal && myDraw() && !anyModal()) openGallery();
  autoSeen.gal = nGal;
}
function updateFestival(dt) {
  updateAutoViews();
  updateMgWorld(dt);
  updateGallery();
  updateSnowman(dt);
  updateSlides(dt);
  updateSparks(dt);
  updateGroupPhoto(dt);
  updateFwShow(dt);
  updatePuffs(dt);
  updateWalkMarker(dt);
  updateCinemaCam(dt);
  updateSkyView();
}

// ---------------------------------------------------------------- 입력
const chatInput = $('chatinput');
addEventListener('keydown', (e) => {
  if (!me.joined) return;
  if (document.activeElement === chatInput) {
    if (e.key === 'Escape') chatInput.blur();
    return;
  }
  if (skyView.on && e.key === 'Escape') {
    toggleSkyView(false);
    return;
  }
  for (const id of ['rallyModal', 'travelMenu']) {
    if (!$(id).classList.contains('hidden')) {
      if (e.key === 'Escape') $(id).classList.add('hidden');
      return;
    }
  }
  if (cinema.on && (e.key === 'Escape' || e.code === 'KeyH')) {
    toggleCinema();
    return;
  }
  if (!$('capsuleModal').classList.contains('hidden')) {
    if (e.key === 'Escape') closeCapsule();
    return;
  }
  if (!$('drawModal').classList.contains('hidden')) {
    if (e.key === 'Escape') closeDraw();
    return;
  }
  if (!$('artLight').classList.contains('hidden')) {
    if (e.key === 'Escape') $('artLight').classList.add('hidden');
    else if (e.key === 'ArrowLeft') stepArt(-1);
    else if (e.key === 'ArrowRight') stepArt(1);
    return;
  }
  if (!$('galleryModal').classList.contains('hidden')) {
    if (e.key === 'Escape') $('galleryModal').classList.add('hidden');
    return;
  }
  if (!$('gbView').classList.contains('hidden')) {
    if (e.key === 'Escape') closeGbView();
    return;
  }
  if (!$('slideModal').classList.contains('hidden')) {
    if (e.key === 'Escape') $('slideClose').click();
    return;
  }
  if (!$('mgModal').classList.contains('hidden')) {
    mgKey(e, true);
    return;
  }
  if (!$('snowGame').classList.contains('hidden')) {
    if (e.key === 'Escape') closeSnowGame();
    else if (e.code === 'Space' || e.key === 'Enter') e.preventDefault(), snowHit();
    return;
  }
  if (!$('giftModal').classList.contains('hidden')) {
    if (e.key === 'Escape' || e.key === 'Enter') $('giftClose').click();
    return;
  }
  if (!$('shopModal').classList.contains('hidden')) {
    if (e.key === 'Escape') $('shopClose').click();
    return;
  }
  if (!$('balloonModal').classList.contains('hidden')) {
    if (e.key === 'Escape') closeBalloon();
    return;
  }
  if (!$('gbModal').classList.contains('hidden')) {
    if (e.key === 'Escape') closeGuestbook();
    return;
  }
  if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    chatInput.focus();
    return;
  }
  keys[e.code] = true;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyE') nearGuestbook() ? openGuestbook() : nearGallery() ? openGallery() : boothAt()?.act();
  if (e.code === 'KeyF') tryStamp();
  if (e.code === 'Digit4') openBalloon();
  if (e.code === 'KeyP') snapPhoto();
  if (e.code === 'KeyM') openTravel();
  const em = { Digit1: 'heart', Digit2: 'v', Digit3: 'confetti', Digit4: 'dance', Digit5: 'jump', Digit6: 'thumb' }[e.code];
  if (em) doEmote(em);
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('blur', () => Object.keys(keys).forEach((k) => (keys[k] = false)));
$('chatform').addEventListener('submit', (e) => {
  e.preventDefault();
  sendChat(chatInput.value);
  chatInput.value = '';
  chatInput.blur();
  canvas.focus();
});
chatInput.addEventListener('focus', () => Object.keys(keys).forEach((k) => (keys[k] = false)));
document.querySelectorAll('#actions [data-emote]').forEach((b) => (b.onclick = () => doEmote(b.dataset.emote)));

// 마우스/터치: 왼쪽 터치 = 조이스틱, 그 외 드래그 = 시점, 짧은 클릭 = 의자 선택
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const drags = new Map();
const joyEl = $('joy'), joyKnob = joyEl.firstElementChild;
canvas.addEventListener('pointerdown', (e) => {
  canvas.focus();
  if (!me.joined) return;
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && joy.id === null) {
    Object.assign(joy, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    joyEl.style.left = e.clientX + 'px';
    joyEl.style.top = e.clientY + 'px';
    joyKnob.style.transform = '';
    joyEl.classList.remove('hidden');
  } else {
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0 });
  }
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === joy.id) {
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
    const len = Math.hypot(dx, dy), max = 50;
    if (len > max) {
      dx *= max / len;
      dy *= max / len;
    }
    joy.x = dx / max;
    joy.y = dy / max;
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    return;
  }
  const d = drags.get(e.pointerId);
  if (!d) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  d.x = e.clientX;
  d.y = e.clientY;
  d.moved += Math.abs(dx) + Math.abs(dy);
  const sens = e.pointerType === 'touch' ? 0.007 : 0.005;
  if (skyView.on) {
    // 화면을 아래로 끌면 하늘을 올려다봐요
    skyView.yaw += dx * sens;
    skyView.pitch = clamp(skyView.pitch + dy * sens, -0.3, 1.5);
    return;
  }
  cam.yaw -= dx * sens;
  cam.pitch = clamp(cam.pitch + dy * sens, -0.15, 1.25);
});
const raycaster = new THREE.Raycaster();
function endPointer(e) {
  if (e.pointerId === joy.id) {
    joy.id = null;
    joy.x = joy.y = 0;
    joyEl.classList.add('hidden');
    return;
  }
  const d = drags.get(e.pointerId);
  drags.delete(e.pointerId);
  if (!d || d.moved > 8 || e.type === 'pointercancel') return;
  // 클릭: 의자 선택
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const bHit = raycaster.intersectObjects([...balloonMap.values()].map((B) => B.m), false)[0];
  if (bHit) return showBalloonMsg(bHit.object.userData.balloon);
  if (gbMesh && raycaster.intersectObject(gbMesh, false).length) return openGuestbook();
  if (gallery.mesh && raycaster.intersectObject(gallery.mesh, false).length) return openGallery();
  const bk = raycaster.intersectObjects(boothMeshes, false)[0];
  if (bk) {
    const b = BOOTHS.find((x) => x.key === bk.object.userData.boothKey);
    if (b) return boothAt() === b ? b.act() : toast(b.title + ' 앞 발판에 서서 E를 눌러요');
  }
  clickWalk(raycaster.ray); // 빈 바닥을 누르면 그곳으로 걸어감
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.dist = clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 1.2, 12);
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------------------------------------------------------------- 이동
function canStep(x, z) {
  return groundHeight(x, z) - me.groundY <= 0.45;
}
function updateLocal(dt) {
  if (gphoto.active || skyView.on) {
    me.speed = me.vx = me.vz = 0; // 단체사진 촬영이 끝날 때까지 제자리 (이모트는 가능)
    return;
  }
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz += 1;
  if (keys.KeyS || keys.ArrowDown) iz -= 1;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  ix += joy.x;
  iz -= joy.y;
  let len = Math.hypot(ix, iz);
  if (len > 1) {
    ix /= len;
    iz /= len;
    len = 1;
  }

  if (me.sitting != null) {
    me.speed = me.vx = me.vz = 0;
    if (len > 0.3 && performance.now() - me.sitTime > 600) standUp();
    else return;
  }

  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
  let want = len > 0.05 ? WALK * len : 0; // 뛰기 없음: 아장아장 걷기만
  if (want > 0) walkTarget = null;
  else if (walkTarget) {
    // 바닥을 클릭한 곳까지 걸어가기
    const tx = walkTarget.x - me.x, tz = walkTarget.z - me.z, td = Math.hypot(tx, tz);
    if (td < 0.15 || performance.now() > walkTarget.deadline) walkTarget = null;
    else {
      dx = tx;
      dz = tz;
      want = WALK * Math.min(1, td / 0.5 + 0.35);
    }
  }
  const dl = Math.hypot(dx, dz) || 1;
  // 가속/감속: 바로 최고 속도가 되거나 뚝 멈추지 않고 부드럽게
  const k = want > 0 ? 9 : 12;
  me.vx = damp(me.vx || 0, (dx / dl) * want, k, dt);
  me.vz = damp(me.vz || 0, (dz / dl) * want, k, dt);
  me.speed = Math.hypot(me.vx, me.vz);
  // 키를 뗐을 때만 아주 느린 속도를 0으로 정리 (누르고 있을 땐 막 출발한 느린 속도도 살려야 함)
  if (want === 0 && me.speed < 0.02) me.speed = me.vx = me.vz = 0;
  if (me.speed > 0) {
    const total = me.speed * dt, steps = Math.ceil(total / 0.1);
    for (let i = 0; i < steps; i++) {
      const mx = (me.vx * dt) / steps, mz = (me.vz * dt) / steps;
      if (canStep(me.x + mx, me.z)) me.x += mx;
      else me.vx *= 0.5;
      if (canStep(me.x, me.z + mz)) me.z += mz;
      else me.vz *= 0.5;
      resolveColliders(me);
      me.groundY = groundHeight(me.x, me.z);
    }
    if (want > 0) me.ry = dampAngle(me.ry, Math.atan2(dx, dz), 10, dt);
  }
  me.groundY = groundHeight(me.x, me.z);
  if (me.y > me.groundY + 0.01) {
    me.vy -= 22 * dt;
    me.y = Math.max(me.groundY, me.y + me.vy * dt);
  } else {
    me.vy = 0;
    me.y = damp(me.y, me.groundY, 25, dt);
  }
}

// ---------------------------------------------------------------- 메인 루프
const clockT = new THREE.Clock();
const camPos = new THREE.Vector3();
let promptKey = '';
// 안내(프롬프트)를 누르면 그 행동 실행 (모바일에서도 도장 · 부스 이용 가능)
$('prompt').onclick = () => {
  if (!me.joined) return;
  if (me.sitting != null) return standUp();
  if (nearGuestbook()) return openGuestbook();
  if (nearGallery()) return openGallery();
  if (boothAt()) return boothAt().act();
  if (nearestFriend()) tryStamp();
};
function setPrompt(html) {
  if (html === promptKey) return;
  promptKey = html;
  const p = $('prompt');
  p.innerHTML = html;
  p.classList.toggle('hidden', !html);
}

function frame() {
  const dt = Math.min(clockT.getDelta(), 0.05);

  if (me.joined) {
    updateLocal(dt);
    const a = me.avatar;
    a.root.position.set(me.x, me.y, me.z);
    a.root.rotation.y = me.ry;
    a.groundY = me.sitting != null ? null : me.groundY;
    a.update(dt, me.speed, me.sitting != null);

    sendTimer += dt;
    if (sendTimer > 0.2) {
      sendTimer = 0;
      sendMove();
    }

    atPodium = me.sitting == null && me.groundY > 1 && Math.hypot(me.x - PODIUM_SPOT.x, me.z - PODIUM_SPOT.z) < 1.3;
    chatInput.classList.toggle('podium', atPodium);
    chatInput.placeholder = atPodium ? '🎤 단상 발언 — 모든 사람 화면에 크게 보여요' : 'Enter로 채팅 · 축하 메시지를 남겨보세요';
    const key = isTouch ? '' : '<kbd>E</kbd>';
    if (me.sitting != null) setPrompt(`${key}일어서기`);
    else if (atPodium) setPrompt('🎤 단상에 섰어요 · 채팅하면 모두에게 크게 보여요');
    else if (nearGuestbook()) setPrompt(`${key}방명록 쓰기 · 보기`);
    else if (nearGallery()) setPrompt(`${key}🖼️ 추억 갤러리 감상하기`);
    else if (boothAt()) setPrompt(key + boothAt().prompt);
    else if (nearestFriend() && !myStamps.has(nearestFriend().r.uid)) setPrompt(`${isTouch ? '' : '<kbd>F</kbd>'}${nearestFriend().r.name}님과 우정 도장 찍기 🤝`);
    else setPrompt('');

    updatePhotoZone(dt);
    updateBalloons(dt);

    // 카메라 (3인칭)
    const eye = me.avatar.model ? me.avatar.height * 0.7 : 1.55;
    const tgt = new THREE.Vector3(me.x, me.y + (me.sitting != null ? eye + 0.35 : eye), me.z);
    cam.target.lerp(tgt, 1 - Math.exp(-12 * dt));
    const cp = Math.cos(cam.pitch);
    camPos.set(
      cam.target.x + Math.sin(cam.yaw) * cp * cam.dist,
      cam.target.y + Math.sin(cam.pitch) * cam.dist,
      cam.target.z + Math.cos(cam.yaw) * cp * cam.dist,
    );
    camPos.x = clamp(camPos.x, -HX - 8, HX + 8);
    camPos.z = clamp(camPos.z, -HZ - 4, HZ + 8);
    camPos.y = clamp(camPos.y, 0.3, HALL.h - 0.3);
    camera.position.copy(camPos);
    camera.lookAt(cam.target);
  } else {
    // 입장 전: 운동장을 천천히 둘러보는 카메라
    cam.yaw += dt * 0.06;
    const t = new THREE.Vector3(0, 2.5, -5);
    camera.position.set(Math.sin(cam.yaw) * 14, 7, -5 + Math.cos(cam.yaw) * 16);
    camera.position.x = clamp(camera.position.x, -HX + 0.5, HX - 0.5);
    camera.position.z = clamp(camera.position.z, -HZ + 0.5, HZ - 0.5);
    camera.lookAt(t);
  }

  // 다른 사람들
  for (const p of remotes.values()) {
    const r = p.avatar.root, k = 1 - Math.exp(-10 * dt);
    const dist = Math.hypot(p.tx - r.position.x, p.tz - r.position.z);
    if (dist > 6) r.position.set(p.tx, p.ty, p.tz);
    else {
      const f = dist > 0.0001 ? Math.min(1, ((p.sp || 1.2) * dt) / dist) : 1;
      r.position.x += (p.tx - r.position.x) * f;
      r.position.y += (p.ty - r.position.y) * k;
      r.position.z += (p.tz - r.position.z) * f;
    }
    r.rotation.y = dampAngle(r.rotation.y, p.tr, 10, dt);
    p.avatar.groundY = p.a === 3 ? null : groundHeight(r.position.x, r.position.z);
    p.avatar.update(dt, p.a >= 1 && p.a < 3 ? WALK : 0, p.a === 3);
  }

  updateSnow(dt, me.joined ? cam.target : camera.position);
  updateActivities(dt);
  updateFestival(dt);
  updateConfetti(dt);
  renderer.render(scene, camera);
  if (!document.hidden) adaptQuality();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
buildSnowman();
buildMgStations();
buildScreen();
buildGallery();

// 디버그/테스트용
window.__grad = { me, remotes, seats, seatOwner, sitOn, standUp, sendChat, doEmote, cam, snowCrunch, THREE, scene, renderer, hall, giftBoxes, makeProp, makeMiniSnow }; // makeProp·makeMiniSnow·scene 등은 Meshy 참고 이미지 찍기용
