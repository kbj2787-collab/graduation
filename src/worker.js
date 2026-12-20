import { DurableObject } from "cloudflare:workers";

const MAX_PLAYERS = 150;
const ROLES = new Set(["grad", "teacher", "guest"]);
const EMOTES = new Set(["heart", "photo", "v", "clap", "wave", "cap", "confetti", "gacha", "dance", "jump", "thumb"]);
const HOLD_ITEMS = new Set(["lolly", "sparkler", "balloon"]);
const CHARS = new Set(["girl", "boy"]);
// 링크 · 전화번호 · 긴 숫자는 막기 (초등학생 대상)
const BLOCKED = /(https?:|www\.|\.com|\.kr|\.net|010|\d{4,})/i;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("WebSocket 연결이 필요합니다", { status: 426 });
      }
      const room =
        (url.searchParams.get("room") || "main").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "main";
      const stub = env.AUDITORIUM.get(env.AUDITORIUM.idFromName(room));
      return stub.fetch(request);
    }
    if (url.pathname === "/slide" || url.pathname === "/draw") {
      const room = (url.searchParams.get("room") || "main").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "main";
      const stub = env.AUDITORIUM.get(env.AUDITORIUM.idFromName(room));
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

const num = (v, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = (v) => Math.round(v * 100) / 100;

function cleanText(s, max) {
  return String(s ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

/** 강당 하나 = Durable Object 하나. 접속자 상태는 WebSocket attachment에 저장(휴면 후에도 유지). */
export class Auditorium extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.pending = new Map(); // id -> 최신 위치 (100ms마다 묶어서 전송)
    this.flushTimer = null;
    this.lastChat = new Map();
    this.lastEmote = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/slide") {
      // 🎞️ 추억 상영관 사진 (조각으로 나눠 저장한 JPEG를 이어서 돌려줌)
      const id = (url.searchParams.get("id") || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 16);
      const n = id && (await this.ctx.storage.get("slide:" + id + ":n"));
      if (!n) return new Response("없음", { status: 404 });
      const keys = Array.from({ length: n }, (_, i) => "slide:" + id + ":" + i);
      const got = await this.ctx.storage.get(keys);
      const b64 = keys.map((k) => got.get(k) || "").join("");
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      return new Response(bin, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
    }
    if (url.pathname === "/draw") {
      // 🎨 추억 그림 (한 사람당 1장)
      const uid = (url.searchParams.get("uid") || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 24);
      const n = uid && (await this.ctx.storage.get("draw:" + uid + ":n"));
      if (!n) return new Response("없음", { status: 404 });
      const keys = Array.from({ length: n }, (_, i) => "draw:" + uid + ":" + i);
      const got = await this.ctx.storage.get(keys);
      const bin = Uint8Array.from(atob(keys.map((k) => got.get(k) || "").join("")), (c) => c.charCodeAt(0));
      return new Response(bin, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    if (this.joined().length >= MAX_PLAYERS) {
      server.send(JSON.stringify({ t: "full" }));
      server.close(1013, "full");
    } else {
      const room = (url.searchParams.get("room") || "main").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "main";
      server.serializeAttachment({ room });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  att(ws) {
    try {
      return ws.deserializeAttachment();
    } catch {
      return null;
    }
  }

  joined(except) {
    const list = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const a = this.att(ws);
      if (a && a.id) list.push(a);
    }
    return list;
  }

  broadcast(msg, except) {
    const s = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const a = this.att(ws);
      if (!a || !a.id) continue;
      try {
        ws.send(s);
      } catch {}
    }
  }

  scheduleFlush() {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      if (!this.pending.size) return;
      const l = [...this.pending.values()];
      this.pending.clear();
      this.broadcast({ t: "ms", l });
    }, 100);
  }

  // 방명록: Durable Object 저장소에 영구 보관 (최근 300개)
  async guestbook() {
    return (await this.ctx.storage.get("guestbook")) || [];
  }

  // 소원 풍선: 5분 동안만 천장에 떠 있음
  async activeBalloons() {
    const now = Date.now();
    return ((await this.ctx.storage.get("balloons")) || []).filter((b) => now - b.ts < 5 * 60 * 1000);
  }
  // 🎮 미니게임 기록 (게임별 상위 10명)
  async mgTopOf(game) {
    return ((await this.ctx.storage.get("mgtop:" + game)) || []).map((x) => ({ name: x.name, score: x.score }));
  }
  // 우정 도장: 기기 ID(uid)별로 영구 저장
  async stampsOf(uid) {
    return (await this.ctx.storage.get("stamps:" + uid)) || [];
  }
  async addStamp(uid, other) {
    const list = await this.stampsOf(uid);
    const i = list.findIndex((s) => s.uid === other.uid);
    if (i >= 0) list[i].name = other.name; // 이름이 바뀌었으면 최신 이름으로
    else list.push({ uid: other.uid, name: other.name, ts: Date.now() });
    await this.ctx.storage.put("stamps:" + uid, list);
    return i < 0;
  }

  async webSocketMessage(ws, raw) {
    // 보통 메시지는 2천 자까지, 선생님 사진 올리기(slide_add)만 크게 허용
    if (typeof raw !== "string" || raw.length > (raw.startsWith('{"t":"slide_add"') || raw.startsWith('{"t":"draw_save"') ? 950000 : 2000)) return;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const a = this.att(ws);

    if (m.t === "join") {
      if (a && a.id) return;
      const p = {
        id: crypto.randomUUID().slice(0, 8),
        name: cleanText(m.name, 12) || "손님",
        role: ROLES.has(m.role) ? m.role : "guest",
        char: CHARS.has(m.char) ? m.char : "girl",
        color: /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : "#1d2b53",
        x: clamp(num(m.x, 0), -20, 20),
        y: 0,
        z: clamp(num(m.z, 19), -23, 23),
        r: num(m.r, Math.PI),
        a: 0,
        seat: null,
        uid: /^[a-zA-Z0-9]{8,24}$/.test(m.uid || "") ? m.uid : crypto.randomUUID().replace(/-/g, "").slice(0, 16),
      };
      let hostKey = await this.ctx.storage.get("hostKey");
      let newKey = null;
      // 방 이름이 없는 첫 주소(main)는 누구나 들어와 보는 구경용 운동장 → 방장을 만들지 않음
      // (학생이 첫 주소로 먼저 들어와 선생님 권한을 갖는 일을 막기 위해)
      const lobby = ((a && a.room) || "main") === "main";
      if (!hostKey && !lobby) {
        hostKey = newKey = crypto.randomUUID().replace(/-/g, "");
        await this.ctx.storage.put("hostKey", hostKey);
      }
      p.host = !!newKey || (!!hostKey && typeof m.hostKey === "string" && m.hostKey === hostKey);
      if (p.host) p.role = "teacher";
      ws.serializeAttachment(p);
      ws.send(JSON.stringify({ t: "welcome", id: p.id, host: p.host, hostKey: p.host ? hostKey : undefined, schoolName: (await this.ctx.storage.get("schoolName")) || undefined, bannerText: (await this.ctx.storage.get("bannerText")) || undefined, gradNo: (await this.ctx.storage.get("gradNo")) || undefined, snowmen: (await this.ctx.storage.get("snowmen")) || [], slides: (await this.ctx.storage.get("slides")) || [], draws: (await this.ctx.storage.get("draws")) || [], players: this.joined(ws), guestbook: await this.guestbook(), balloons: await this.activeBalloons(), stamps: await this.stampsOf(p.uid), mgTop: { flake: await this.mgTopOf("flake"), bell: await this.mgTopOf("bell") } }));
      this.broadcast({ t: "join", p }, ws);
      return;
    }
    if (!a || !a.id) return;

    switch (m.t) {
      case "m": {
        a.x = r2(clamp(num(m.x), -20, 20));
        a.y = r2(clamp(num(m.y), -1, 5));
        a.z = r2(clamp(num(m.z), -23, 23));
        a.r = r2(num(m.r));
        a.a = clamp(Math.trunc(num(m.a)), 0, 3);
        ws.serializeAttachment(a);
        this.pending.set(a.id, [a.id, a.x, a.y, a.z, a.r, a.a]);
        this.scheduleFlush();
        break;
      }
      case "sit": {
        const seat = Math.trunc(num(m.seat, -1));
        if (seat < 0 || seat > 999) return;
        const taken = this.joined(ws).some((p) => p.seat === seat);
        if (taken) {
          ws.send(JSON.stringify({ t: "sitFail", seat }));
          return;
        }
        a.seat = seat;
        ws.serializeAttachment(a);
        this.broadcast({ t: "sit", id: a.id, seat }, ws);
        break;
      }
      case "stand": {
        if (a.seat == null) return;
        a.seat = null;
        ws.serializeAttachment(a);
        this.broadcast({ t: "stand", id: a.id }, ws);
        break;
      }
      case "chat": {
        const text = cleanText(m.text, 200);
        if (!text) return;
        const now = Date.now();
        if (now - (this.lastChat.get(a.id) || 0) < 400) return;
        this.lastChat.set(a.id, now);
        this.broadcast({ t: "chat", id: a.id, text, podium: !!m.podium }, ws);
        break;
      }
      case "balloon": {
        const text = cleanText(m.text, 60);
        if (!text) return;
        const now = Date.now();
        if (now - (this.lastBalloon?.get(a.id) || 0) < 5000) return; // 5초에 한 번
        (this.lastBalloon ||= new Map()).set(a.id, now);
        const b = { id: crypto.randomUUID().slice(0, 8), name: a.name, color: a.color, text, x: a.x, z: a.z, ts: now };
        const list = (await this.activeBalloons()).slice(-150);
        list.push(b);
        await this.ctx.storage.put("balloons", list);
        this.broadcast({ t: "balloon", b });
        break;
      }
      case "stamp": {
        let target = null, tws = null;
        for (const s of this.ctx.getWebSockets()) {
          const t = this.att(s);
          if (t && t.id === m.target) (target = t), (tws = s);
        }
        if (!target || target.uid === a.uid) return;
        if (Math.hypot(target.x - a.x, target.z - a.z) > 3) return; // 가까이 있어야 찍을 수 있음
        await this.addStamp(a.uid, target);
        await this.addStamp(target.uid, a);
        try {
          ws.send(JSON.stringify({ t: "stamped", other: { uid: target.uid, name: target.name, id: target.id } }));
          tws.send(JSON.stringify({ t: "stamped", other: { uid: a.uid, name: a.name, id: a.id } }));
        } catch {}
        break;
      }
      case "capsule": {
        // 🕰️ 타임캡슐: 미래의 나에게 쓰는 편지 (정한 날이 지나야 열림)
        const text = cleanText(m.text, 300);
        const years = [1, 3, 5, 10].includes(m.years) ? m.years : 10;
        if (!text) return;
        const key = "capsule:" + a.uid;
        const list = (await this.ctx.storage.get(key)) || [];
        if (list.length >= 20) {
          try { ws.send(JSON.stringify({ t: "capsule_err", msg: "타임캡슐은 20개까지 묻을 수 있어요" })); } catch {}
          return;
        }
        const ts = Date.now();
        const openAt = new Date(ts);
        openAt.setFullYear(openAt.getFullYear() + years);
        list.push({ id: crypto.randomUUID().slice(0, 8), text, ts, openAt: openAt.getTime() });
        await this.ctx.storage.put(key, list);
        const count = ((await this.ctx.storage.get("capsule_count")) || 0) + 1;
        await this.ctx.storage.put("capsule_count", count);
        try { ws.send(JSON.stringify({ t: "capsule_ok", years, count })); } catch {}
        break;
      }
      case "capsule_list": {
        const now = Date.now();
        const list = ((await this.ctx.storage.get("capsule:" + a.uid)) || []).map((c) => ({ id: c.id, ts: c.ts, openAt: c.openAt, text: c.openAt <= now ? c.text : null }));
        const count = (await this.ctx.storage.get("capsule_count")) || 0;
        try { ws.send(JSON.stringify({ t: "capsules", list, count })); } catch {}
        break;
      }
      case "host_photo": {
        // 📸 단체사진: 모두 구령대로 모여서 촬영 (방장만)
        if (!a.host) return;
        const now = Date.now();
        if (now - (this.lastGroupPhoto || 0) < 15000) return;
        this.lastGroupPhoto = now;
        const list = this.joined();
        const ids = [a.id, ...list.filter((p) => p.id !== a.id).map((p) => p.id)];
        this.broadcast({ t: "gphoto", ids, by: a.name, wait: 8 });
        break;
      }
      case "host_fw": {
        // 🎆 불꽃놀이 쇼 (방장만, 약 90초)
        if (!a.host) return;
        const now = Date.now();
        if (now - (this.lastShow || 0) < 30000) return;
        this.lastShow = now;
        this.broadcast({ t: "fw_show", dur: 90, by: a.name });
        break;
      }
      case "host_school": {
        // 🏫 학교 이름 바꾸기 (방장만) — 저장해서 나중에 들어온 사람에게도 보임
        if (!a.host) return;
        // 학교 이름 + 몇 회 졸업식 (예: 초곡초등학교 · 40회)
        const name = cleanText(m.name, 12);
        if (!name || BLOCKED.test(name)) return;
        const no = Math.trunc(num(m.no, 0));
        await this.ctx.storage.put("schoolName", name);
        if (no >= 1 && no <= 300) await this.ctx.storage.put("gradNo", no);
        this.broadcast({ t: "school", name, no: (await this.ctx.storage.get("gradNo")) || undefined });
        break;
      }
      case "host_wipe": {
        // 🧹 방 기록 모두 지우기 (방장만): 방명록 · 그림 · 사진 · 편지 · 도장 · 눈사람 · 기록. 방장 권한과 학교 이름 · 현수막만 남김
        if (!a.host) return;
        const keep = {};
        for (const k of ["hostKey", "schoolName", "gradNo", "bannerText"]) {
          const v = await this.ctx.storage.get(k);
          if (v !== undefined) keep[k] = v;
        }
        await this.ctx.storage.deleteAll();
        await this.ctx.storage.put(keep);
        this.broadcast({ t: "wiped" });
        break;
      }
      case "host_banner": {
        // 🎀 학교 건물 위 현수막 문구 (방장만)
        if (!a.host) return;
        const text = cleanText(m.text, 20);
        if (!text || BLOCKED.test(text)) return;
        await this.ctx.storage.put("bannerText", text);
        this.broadcast({ t: "banner", text });
        break;
      }
      case "gb_add": {
        const text = cleanText(m.text, 120);
        if (!text) return;
        const now = Date.now();
        if (now - (this.lastGb?.get(a.id) || 0) < 3000) return; // 3초에 한 번
        (this.lastGb ||= new Map()).set(a.id, now);
        const entry = { id: crypto.randomUUID().slice(0, 8), uid: a.uid, name: a.name, color: a.color, text, ts: now };
        const list = await this.guestbook();
        list.push(entry);
        while (list.length > 300) list.shift();
        await this.ctx.storage.put("guestbook", list);
        this.broadcast({ t: "gb", entry });
        break;
      }
      case "snowman_make": {
        // ⛄ 나만의 미니 눈사람: 만들기 3곳마다 한 사람(기기)당 1개 · 같은 곳에서 다시 만들면 바꿈 · 방에 최대 600개
        const now = Date.now();
        if (now - (a.snowTs || 0) < 2000) return;
        a.snowTs = now;
        ws.serializeAttachment(a);
        const list = (await this.ctx.storage.get("snowmen")) || [];
        const int = (v, lo, hi) => clamp(Math.trunc(num(v, lo)), lo, hi);
        const spot = int(m.spot, 0, 2);
        const i = list.findIndex((x) => x.uid === a.uid && (x.spot || 0) === spot);
        if (i < 0 && list.length >= 600) return;
        const sm = { uid: a.uid, name: a.name, spot, x: r2(clamp(num(m.x), -17, 17)), z: r2(clamp(num(m.z), -21, 21)), ry: r2(num(m.ry)), h: int(m.h, 0, 2), hc: int(m.hc, 0, 5), s: int(m.s, -1, 5), g: int(m.g, -1, 5) };
        if (i >= 0) list[i] = sm;
        else list.push(sm);
        await this.ctx.storage.put("snowmen", list);
        this.broadcast({ t: "snowman_new", sm, redo: i >= 0 });
        break;
      }
      case "mg_score": {
        // 🎮 미니게임 점수: 한 사람당 최고 점수 하나 · 상위 10명만 보관 · 끝날 때마다 모두에게 알림
        const game = m.game === "flake" || m.game === "bell" ? m.game : null;
        if (!game) return;
        const now = Date.now();
        if (now - (a.mgTs || 0) < 5000) return;
        a.mgTs = now;
        ws.serializeAttachment(a);
        const score = clamp(Math.trunc(num(m.score)), 0, game === "flake" ? 2000 : 20000);
        const top = (await this.ctx.storage.get("mgtop:" + game)) || [];
        const i = top.findIndex((x) => x.uid === a.uid);
        if (i < 0) top.push({ uid: a.uid, name: a.name, score });
        else if (score > top[i].score) top[i] = { uid: a.uid, name: a.name, score };
        top.sort((p, q) => q.score - p.score);
        top.length = Math.min(top.length, 10);
        await this.ctx.storage.put("mgtop:" + game, top);
        this.broadcast({ t: "mg_top", game, list: top.map((x) => ({ name: x.name, score: x.score })), who: a.name, score });
        break;
      }
      case "draw_save": {
        // 🎨 추억 그림 저장/바꾸기 (한 사람당 1장, 방에 최대 60장)
        const now = Date.now();
        if (now - (a.drawTs || 0) < 3000) return;
        const data = typeof m.data === "string" ? m.data : "";
        const pre = "data:image/jpeg;base64,";
        if (!data.startsWith(pre) || data.length > 700000) return;
        const b64 = data.slice(pre.length);
        if (!/^[A-Za-z0-9+/=]+$/.test(b64)) return;
        let title = cleanText(m.title, 20);
        if (BLOCKED.test(title)) title = "";
        const list = (await this.ctx.storage.get("draws")) || [];
        const old = list.findIndex((d) => d.uid === a.uid);
        if (old < 0 && list.length >= 60) {
          try { ws.send(JSON.stringify({ t: "capsule_err", msg: "갤러리가 가득 찼어요 (60장)" })); } catch {}
          return;
        }
        a.drawTs = now;
        ws.serializeAttachment(a);
        const prevN = (await this.ctx.storage.get("draw:" + a.uid + ":n")) || 0;
        const CH = 100000, n = Math.ceil(b64.length / CH), put = {};
        for (let i = 0; i < n; i++) put["draw:" + a.uid + ":" + i] = b64.slice(i * CH, (i + 1) * CH);
        put["draw:" + a.uid + ":n"] = n;
        if (prevN > n) await this.ctx.storage.delete(Array.from({ length: prevN - n }, (_, i) => "draw:" + a.uid + ":" + (n + i)));
        await this.ctx.storage.put(put);
        if (old >= 0) list.splice(old, 1);
        list.push({ uid: a.uid, name: a.name, title, v: now });
        await this.ctx.storage.put("draws", list);
        this.broadcast({ t: "draws", list });
        break;
      }
      case "draw_del": {
        const list = (await this.ctx.storage.get("draws")) || [];
        const i = list.findIndex((d) => d.uid === a.uid);
        if (i < 0) return;
        const n = (await this.ctx.storage.get("draw:" + a.uid + ":n")) || 0;
        await this.ctx.storage.delete(["draw:" + a.uid + ":n", ...Array.from({ length: n }, (_, k) => "draw:" + a.uid + ":" + k)]);
        list.splice(i, 1);
        await this.ctx.storage.put("draws", list);
        this.broadcast({ t: "draws", list });
        break;
      }
      case "slide_add": {
        // 🎞️ 선생님만: JPEG 사진 한 장 (최대 30장)
        if (!a.host) return;
        const data = typeof m.data === "string" ? m.data : "";
        const pre = "data:image/jpeg;base64,";
        if (!data.startsWith(pre) || data.length > 900000) return;
        const ids = (await this.ctx.storage.get("slides")) || [];
        if (ids.length >= 30) return;
        const b64 = data.slice(pre.length);
        if (!/^[A-Za-z0-9+/=]+$/.test(b64)) return;
        const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
        const CH = 100000, put = {};
        const n = Math.ceil(b64.length / CH);
        for (let i = 0; i < n; i++) put["slide:" + id + ":" + i] = b64.slice(i * CH, (i + 1) * CH);
        put["slide:" + id + ":n"] = n;
        await this.ctx.storage.put(put);
        ids.push(id);
        await this.ctx.storage.put("slides", ids);
        this.broadcast({ t: "slides", ids });
        break;
      }
      case "slide_del": {
        // 🎞️ 선생님만: 사진 한 장 빼기
        if (!a.host) return;
        const ids = (await this.ctx.storage.get("slides")) || [];
        const id = String(m.id || "");
        const i = ids.indexOf(id);
        if (i < 0) return;
        const n = (await this.ctx.storage.get("slide:" + id + ":n")) || 0;
        await this.ctx.storage.delete(["slide:" + id + ":n", ...Array.from({ length: n }, (_, k) => "slide:" + id + ":" + k)]);
        ids.splice(i, 1);
        await this.ctx.storage.put("slides", ids);
        this.broadcast({ t: "slides", ids });
        break;
      }
      case "slide_order": {
        // 🎞️ 선생님만: 순서 바꾸기 (지금 사진들과 똑같은 목록일 때만)
        if (!a.host || !Array.isArray(m.ids)) return;
        const ids = (await this.ctx.storage.get("slides")) || [];
        const next = m.ids.map(String);
        if (next.length !== ids.length || new Set(next).size !== next.length || !next.every((id) => ids.includes(id))) {
          ws.send(JSON.stringify({ t: "slides", ids }));
          return;
        }
        await this.ctx.storage.put("slides", next);
        this.broadcast({ t: "slides", ids: next });
        break;
      }
      case "slide_clear": {
        if (!a.host) return;
        const ids = (await this.ctx.storage.get("slides")) || [];
        for (const id of ids) {
          const n = (await this.ctx.storage.get("slide:" + id + ":n")) || 0;
          await this.ctx.storage.delete(["slide:" + id + ":n", ...Array.from({ length: n }, (_, i) => "slide:" + id + ":" + i)]);
        }
        await this.ctx.storage.put("slides", []);
        this.broadcast({ t: "slides", ids: [] });
        break;
      }
      case "title": {
        // 🏆 시상대에서 받은 칭호 (이름 위에 달고 다님)
        const now = Date.now();
        if (now - (a.titleTs || 0) < 800) return;
        const title = cleanText(m.title, 16);
        if (!title || BLOCKED.test(title) || !title.endsWith("상")) return;
        a.title = title;
        a.titleTs = now;
        ws.serializeAttachment(a);
        this.broadcast({ t: "title", id: a.id, title }, ws);
        break;
      }
      case "hold": {
        // 문방구에서 고른 손에 드는 소품 (막대사탕 · 불꽃막대 · 풍선), 빈 값이면 내려놓기
        const item = HOLD_ITEMS.has(m.item) ? m.item : null;
        const c = clamp(Math.trunc(num(m.c, 0)), 0, 7); // 색 번호 (8가지)
        if (a.item === item && a.itemC === c) return;
        a.item = item;
        a.itemC = c;
        ws.serializeAttachment(a);
        this.broadcast({ t: "hold", id: a.id, item, c }, ws);
        break;
      }
      case "emote": {
        // 키를 마구 눌러도 방 전체가 막히지 않게 한 사람당 0.25초에 한 번
        const now = Date.now();
        if (!EMOTES.has(m.e) || now - (this.lastEmote.get(a.id) || 0) < 250) return;
        this.lastEmote.set(a.id, now);
        this.broadcast({ t: "emote", id: a.id, e: m.e }, ws);
        break;
      }
    }
  }

  leave(ws) {
    const a = this.att(ws);
    if (!a || !a.id) return;
    try {
      ws.serializeAttachment(null);
    } catch {}
    this.pending.delete(a.id);
    this.lastChat.delete(a.id);
    this.lastEmote.delete(a.id);
    this.broadcast({ t: "leave", id: a.id }, ws);
  }

  webSocketClose(ws) {
    this.leave(ws);
    try {
      ws.close(1000, "bye");
    } catch {}
  }

  webSocketError(ws) {
    this.leave(ws);
  }
}
