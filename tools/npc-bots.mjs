// 🧪 테스트용 NPC: 진짜 접속자처럼 서버에 붙어서 운동장을 돌아다니고, 단체사진이 시작되면 자리에 가서 섭니다.
// 사용법 (로컬 서버가 켜져 있을 때):
//   node tools/npc-bots.mjs <방 이름> [인원 수=30] [서버 주소=ws://localhost:8787]
// 예) node tools/npc-bots.mjs test-npc 30
// 끝내려면 Ctrl+C (NPC들이 모두 나갑니다)
const [room = 'test-npc', countArg = '30', base = 'ws://localhost:8787'] = process.argv.slice(2);
const COUNT = Math.max(1, Math.min(100, parseInt(countArg, 10) || 30));
const NAMES = ['김하늘', '이서준', '박지우', '최민서', '정도윤', '강서연', '조하준', '윤지민', '장예준', '임수아', '한지호', '오채원', '서은우', '신다은', '권시우', '황유나', '안주원', '송하린', '류건우', '전서윤', '홍민준', '고아린', '문지안', '양태윤', '손예린', '배현우', '백지유', '허승민', '남궁별', '노을이', '유하람', '심나래', '구다온', '진새봄', '라온유', '하늬바', '마루한', '이든솔', '도담이', '가온누'];
const COLORS = ['#1d2b53', '#9e1b2c', '#1f5f3f', '#5b3fa8', '#2f7fbf', '#d6334a', '#b8862f'];
const WALK = 1.15;
const STAGE_H = 1.1;
// main.js의 단체사진 자리와 똑같이 계산
const PHOTO_ROWS = [
  { z: -17.5, y: STAGE_H, cap: 15 },
  { z: -18.55, y: STAGE_H + 0.85, cap: 15 },
  { z: -19.55, y: STAGE_H + 1.7, cap: 15 },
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
      const o = j === 0 ? 0 : Math.ceil(j / 2) * (j % 2 ? 1 : -1);
      out.push({ x: o * 0.56 + shift, y: row.y, z: row.z });
    }
    left -= k;
  });
  return out;
}
const rand = (a, b) => a + Math.random() * (b - a);
// 돌아다닐 곳: 운동장 가운데 넓은 곳 (트리 주변은 피함)
function randomSpot() {
  for (;;) {
    const x = rand(-12, 12), z = rand(-11, 16);
    if (Math.hypot(x, z - 1) > 4.6) return { x, z };
  }
}

const bots = [];
function startBot(i) {
  const ws = new WebSocket(`${base}/ws?room=${encodeURIComponent(room)}`);
  const start = randomSpot();
  const b = { ws, id: null, x: start.x, z: start.z, y: 0, r: 0, target: randomSpot(), wait: 0, lockUntil: 0 };
  bots.push(b);
  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ t: 'join', name: NAMES[i % NAMES.length] + (i >= NAMES.length ? i : ''), role: 'grad', char: Math.random() < 0.5 ? 'girl' : 'boy', color: COLORS[i % COLORS.length], uid: 'npc' + room.replace(/[^a-zA-Z0-9]/g, '') + i, x: b.x, z: b.z, r: 0 }));
  });
  ws.addEventListener('message', (ev) => {
    let m;
    try {
      m = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (m.t === 'welcome') b.id = m.id;
    if (m.t === 'gphoto' && b.id) {
      // 단체사진: 내 자리로 순간이동 → 촬영 끝날 때까지 가만히, 가끔 하트·브이
      const idx = m.ids.indexOf(b.id), s = photoSlots(m.ids.length)[idx];
      if (!s) return;
      Object.assign(b, { x: s.x, z: s.z, y: s.y, r: 0, lockUntil: Date.now() + ((m.wait || 8) + 3) * 1000 });
      send(b, 0);
      setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'emote', e: Math.random() < 0.5 ? 'heart' : 'v' })), rand(2000, 6000));
    }
  });
  ws.addEventListener('close', () => console.log(`NPC ${i} 연결 끊김`));
}
function send(b, moving) {
  if (b.ws.readyState !== 1 || !b.id) return;
  b.ws.send(JSON.stringify({ t: 'm', x: b.x, y: b.y, z: b.z, r: b.r, a: moving ? 1 : 0 }));
}
// 200ms마다 걷기 (실제 화면과 같은 전송 횟수)
setInterval(() => {
  const now = Date.now(), dt = 0.2;
  for (const b of bots) {
    if (!b.id) continue;
    if (now < b.lockUntil) continue;
    if (b.y > 0) b.y = 0; // 사진 끝나면 바닥으로
    if (b.wait > 0) {
      b.wait -= dt;
      send(b, false);
      continue;
    }
    const dx = b.target.x - b.x, dz = b.target.z - b.z, d = Math.hypot(dx, dz);
    if (d < 0.2) {
      b.target = randomSpot();
      b.wait = rand(0.5, 4); // 잠깐 멈춰 서 있기
      continue;
    }
    const step = Math.min(d, WALK * dt);
    b.x += (dx / d) * step;
    b.z += (dz / d) * step;
    b.r = Math.atan2(dx, dz);
    send(b, true);
  }
}, 200);
for (let i = 0; i < COUNT; i++) setTimeout(() => startBot(i), i * 120);
console.log(`NPC ${COUNT}명이 방 "${room}"에 들어갑니다 (${base}). Ctrl+C로 끝내기`);
process.on('SIGINT', () => {
  for (const b of bots) b.ws.close();
  setTimeout(() => process.exit(0), 300);
});
