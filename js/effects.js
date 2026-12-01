// ===== effects.js — 움직임, 글자 효과, 색상 모드, 배경 파티클 (모두 시간 t 기반이라 일시정지 시 즉시 멈춤) =====

/* ---------- 공통 유틸 ---------- */
export function hash(n) {
  n = (n | 0) ^ 0x9e3779b9;
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
const TAU = Math.PI * 2;
export const effRate = (s) => 0.25 + (s.effectSpeed / 100) * 2.75;   // Hz
export const colorRate = (s) => 0.1 + (s.colorSpeed / 100) * 1.9;
export const speedDps = (s, viewH) => viewH * 0.2 * s.speed;        // 초당 점(LED) 이동량

/* ---------- 움직임 ---------- */
/** 블록 좌상단 위치를 계산한다. view: 보이는 영역 {x0,y0,w,h} (점 단위) */
export function computeMotion(s, t, block, view, still) {
  const cx = view.x0 + (view.w - block.w) / 2;
  const cy = view.y0 + (view.h - block.h) / 2;
  const out = { x: cx, y: cy, loops: 0 };
  if (still) { if (block.w > view.w) out.x = view.x0 + view.w * 0.03; return out; }
  const v = speedDps(s, view.h), d = t * v;
  switch (s.motion) {
    case 'left': { const P = view.w + block.w; out.x = view.x0 + view.w - (d % P); out.loops = Math.floor(d / P); break; }
    case 'right': { const P = view.w + block.w; out.x = view.x0 - block.w + (d % P); out.loops = Math.floor(d / P); break; }
    case 'up': { const P = view.h + block.h; out.y = view.y0 + view.h - (d % P); out.loops = Math.floor(d / P); break; }
    case 'down': { const P = view.h + block.h; out.y = view.y0 - block.h + (d % P); out.loops = Math.floor(d / P); break; }
    case 'bounce': {
      const R = view.w - block.w, A = Math.abs(R);
      if (A < 0.5) { out.loops = Math.floor(t / 3); break; }
      const dd = d * 0.6, m = dd % (2 * A), p = m < A ? m : 2 * A - m;
      out.x = view.x0 + (R > 0 ? p : -p);
      out.loops = Math.floor(dd / (2 * A));
      break;
    }
    case 'slide': {
      const din = view.x0 + view.w - cx, dout = cx - (view.x0 - block.w);
      const Din = Math.max(0.3, (din / v) * 1.3), Hold = 2.5, Dout = Math.max(0.2, dout / v);
      const C = Din + Hold + Dout, m = t % C;
      out.loops = Math.floor(t / C);
      if (m < Din) { const p = m / Din; out.x = view.x0 + view.w - din * (1 - Math.pow(1 - p, 3)); }
      else if (m < Din + Hold) out.x = cx;
      else { const p = (m - Din - Hold) / Dout; out.x = cx - dout * p * p; }
      break;
    }
    default: out.loops = Math.floor(t / 3); // static
  }
  return out;
}

/** 이 효과가 위아래로 필요한 여유(글자 크기 대비)와 최대 확대율. 잘림 방지용 */
export function effectHeadroom(s) {
  const k = s.effectStrength / 100;
  switch (s.effect) {
    case 'wave': return { extra: 2 * 0.18 * k, scale: 1 };
    case 'jump': return { extra: 0.4 * k, scale: 1 };
    case 'shake': return { extra: 2 * 0.08 * k, scale: 1 };
    case 'pulse': return { extra: 0, scale: 1 + 0.22 * k };
    case 'swing': return { extra: 0.12 * k, scale: 1 };
    default: return { extra: 0, scale: 1 };
  }
}

/* ---------- 블록 단위 효과(펄스·페이드·시소) ---------- */
export function blockFx(s, t, still) {
  const k = s.effectStrength / 100, r = effRate(s);
  const o = { scale: 1, alpha: 1, rot: 0 };
  if (still) return o;
  if (s.effect === 'pulse') o.scale = 1 + 0.11 * k * (1 + Math.sin(TAU * r * t));
  else if (s.effect === 'fade') o.alpha = 1 - k * (0.5 + 0.5 * Math.cos(TAU * r * 0.5 * t));
  else if (s.effect === 'swing') o.rot = Math.sin(TAU * r * 0.6 * t) * 0.12 * k;
  return o;
}

/* ---------- 타자기 ---------- */
export function typewriterState(s, t, n) {
  const cps = 2 + effRate(s) * 4, typing = n / cps, C = typing + 2 + 0.4, m = t % C;
  const count = m < typing ? Math.floor(m * cps) : (m < typing + 2 ? n : 0);
  return { count, loops: Math.floor(t / C) };
}

/* ---------- 글자 단위 효과 ---------- */
const FX = { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, a: 1, on: true };
export function charFx(s, i, t, fontPx, still) {
  const o = FX; o.dx = 0; o.dy = 0; o.sx = 1; o.sy = 1; o.rot = 0; o.a = 1; o.on = true;
  if (still) return o;
  const k = s.effectStrength / 100, r = effRate(s);
  switch (s.effect) {
    case 'wave': o.dy = Math.sin(TAU * r * t - i * 0.7) * 0.18 * k * fontPx; break;
    case 'jump': { const v = Math.max(0, Math.sin(TAU * r * 0.8 * t - i * 0.55)); o.dy = -v * v * v * 0.4 * k * fontPx; break; }
    case 'shake': {
      const q = Math.floor(t * (8 + r * 10));
      o.dx = (hash(q * 131 + i * 7) - 0.5) * 0.16 * k * fontPx;
      o.dy = (hash(q * 197 + i * 13 + 5) - 0.5) * 0.16 * k * fontPx;
      break;
    }
    case 'flip': o.sx = Math.cos(TAU * r * 0.5 * t - i * 0.35); if (Math.abs(o.sx) < 0.04) o.sx = 0.04; break;
    case 'flicker': {
      const q = Math.floor(t * (6 + r * 8));
      const h = hash(q * 977 + i * 31), g = hash(Math.floor(t * 9) * 613);
      if (g < 0.04 * k) o.a = 0.25;                 // 간판 전체가 순간 깜빡
      else if (h < 0.10 * k) o.a = 0.12;            // 글자 하나가 꺼짐
      else if (h < 0.18 * k) o.a = 0.55;
      break;
    }
    default: break;
  }
  return o;
}

/* ---------- 색상 ---------- */
export const PALETTES = {
  neon: ['#ff2d95', '#00e5ff', '#ffe600', '#39ff14', '#b026ff'],
  pastel: ['#ffadad', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff'],
  fire: ['#ff1f00', '#ff6a00', '#ffb300', '#ffe600'],
  ocean: ['#00b4ff', '#00e5ff', '#1de9b6', '#3d5afe'],
  candy: ['#ff4fa3', '#ffe14d', '#7cf3ff', '#b388ff'],
  rgb: ['#ff0000', '#00ff00', '#0080ff'],
};
export function paletteOf(s) {
  if (s.palette === 'custom') return s.gradStops === 3 ? [s.gradA, s.gradB, s.gradC] : [s.gradA, s.gradB];
  return PALETTES[s.palette] || PALETTES.neon;
}

function angleGradient(ctx, x, y, w, h, deg, stops) {
  const a = (deg - 90) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
  const L = Math.abs(w / 2 * dx) + Math.abs(h / 2 * dy) || 1, cx = x + w / 2, cy = y + h / 2;
  const g = ctx.createLinearGradient(cx - dx * L, cy - dy * L, cx + dx * L, cy + dy * L);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

/**
 * 글자 채우기 방법을 만든다.
 * 반환: {fill: 블록 전체 스타일 또는 null, per(i, lx): 글자별 색 문자열}
 * lx: 블록 기준 글자 중심 x(점 단위)
 */
export function makeColorer(ctx, s, t, block, viewW, still) {
  const rate = colorRate(s), pal = paletteOf(s), span = Math.max(24, viewW * 0.9);
  switch (s.colorMode) {
    case 'gradient':
      return { fill: angleGradient(ctx, 0, 0, block.w, block.h, s.gradAngle, s.gradStops === 3 ? [s.gradA, s.gradB, s.gradC] : [s.gradA, s.gradB]), per: null };
    case 'rainbow':
      return { fill: null, per: (i, lx) => `hsl(${((lx / span) * 360) % 360},100%,55%)` };
    case 'flow': {
      const sh = still ? 0 : t * rate * 140;
      return { fill: null, per: (i, lx) => `hsl(${(((lx / span) * 360 - sh) % 360 + 360) % 360},100%,55%)` };
    }
    case 'perchar':
      return { fill: null, per: (i) => pal[i % pal.length] };
    case 'cycle': {
      const sh = still ? 0 : Math.floor(t * rate * 4);
      return { fill: null, per: (i) => pal[(i + sh) % pal.length] };
    }
    default:
      return { fill: s.color, per: null };
  }
}

/** 배경(단색/그라데이션). 검정 단색이면 칠하지 않는다(꺼진 LED가 보이도록). */
export function drawBackground(ctx, s, W, H) {
  if (s.bgMode === 'gradient') {
    ctx.fillStyle = angleGradient(ctx, 0, 0, W, H, s.bgAngle, [s.bg, s.bg2]);
    ctx.fillRect(0, 0, W, H);
  } else if (s.bg !== '#000000') {
    ctx.fillStyle = s.bg;
    ctx.fillRect(0, 0, W, H);
  }
}

/* ---------- 배경 파티클(점 그림) ---------- */
const BMP = {
  hearts: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  stars: ['..X..', '.XXX.', 'XXXXX', '.XXX.', '.X.X.'],
  snow: ['.X.', 'XXX', '.X.'],
};
const BMP_PTS = {};
for (const [k, rows] of Object.entries(BMP)) {
  const pts = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === 'X') pts.push(x, y); }));
  BMP_PTS[k] = { pts, w: rows[0].length, h: rows.length };
}
const P_COLORS = {
  hearts: ['#ff2d6f', '#ff5fa2', '#ff8fb8', '#ff3355'],
  stars: ['#ffe14d', '#fff3a6', '#ffd000', '#ffffff'],
  snow: ['#ffffff', '#dff4ff', '#c8e8ff'],
  confetti: ['#ff2d95', '#00e5ff', '#ffe600', '#39ff14', '#ff6a00', '#b026ff'],
  sparkle: ['#ffffff', '#fff6c2', '#ffe680'],
};

function stamp(ctx, bm, x, y, ps) {
  const p = bm.pts;
  for (let j = 0; j < p.length; j += 2) ctx.fillRect(x + p[j] * ps, y + p[j + 1] * ps, ps, ps);
}

/** view 기준으로 파티클을 그린다. snap=true이면 점 격자에 맞춘다. */
export function drawParticles(ctx, s, t, view, snap) {
  const kind = s.particles;
  if (kind === 'none') return;
  const ps = Math.max(1, Math.round(view.h / 30));
  const n = Math.min(70, Math.max(2, Math.round((s.particleAmount / 100) * (view.w * view.h) / 70)));
  const cols = P_COLORS[kind];
  const R = snap ? Math.round : (v) => v;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const r1 = hash(i * 7 + 1), r2 = hash(i * 7 + 2), r3 = hash(i * 7 + 3), r4 = hash(i * 7 + 4);
    ctx.fillStyle = cols[Math.floor(r4 * cols.length)];
    if (kind === 'hearts' || kind === 'stars') {
      const bm = BMP_PTS[kind], h = bm.h * ps, v = view.h * (0.12 + 0.22 * r2);
      const travel = view.h + h, y = view.y0 + view.h - ((t * v + r3 * travel) % travel);
      const x = view.x0 + r1 * (view.w - bm.w * ps) + Math.sin(t * (0.6 + r4) + r3 * 6) * 1.5 * ps;
      ctx.globalAlpha = 0.55 + 0.45 * Math.min(1, (y - view.y0) / (view.h * 0.5));
      stamp(ctx, bm, R(x), R(y), ps);
    } else if (kind === 'snow') {
      const bm = BMP_PTS.snow, small = r2 < 0.5, v = view.h * (0.06 + 0.1 * r2);
      const travel = view.h + 4 * ps, y = view.y0 - 3 * ps + ((t * v + r3 * travel) % travel);
      const x = view.x0 + r1 * view.w + Math.sin(t * (0.5 + r4) + i) * 2 * ps;
      ctx.globalAlpha = 0.8;
      if (small) ctx.fillRect(R(x), R(y), ps, ps); else stamp(ctx, bm, R(x), R(y), ps);
    } else if (kind === 'confetti') {
      const v = view.h * (0.12 + 0.18 * r2), travel = view.h + 4 * ps;
      const y = view.y0 - 2 * ps + ((t * v + r3 * travel) % travel);
      const x = view.x0 + r1 * view.w + Math.sin(t * (1.5 + r4 * 2) + i) * 1.5 * ps;
      const flip = Math.sin(t * (3 + r4 * 4) + i * 2) > 0;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(R(x), R(y), flip ? 2 * ps : ps, flip ? ps : 2 * ps);
    } else if (kind === 'sparkle') {
      const life = 0.8 + r2 * 1.2, ph = t / life + r3, cyc = Math.floor(ph), f = ph - cyc;
      const b = Math.pow(Math.sin(Math.PI * f), 3);
      if (b < 0.05) continue;
      const x = R(view.x0 + hash(i * 31 + cyc * 977) * view.w), y = R(view.y0 + hash(i * 53 + cyc * 541) * view.h);
      ctx.globalAlpha = b;
      ctx.fillRect(x, y, ps, ps);
      if (b > 0.5) {
        ctx.globalAlpha = (b - 0.5) * 1.4;
        ctx.fillRect(x - ps, y, ps, ps); ctx.fillRect(x + ps, y, ps, ps);
        ctx.fillRect(x, y - ps, ps, ps); ctx.fillRect(x, y + ps, ps, ps);
      }
    }
  }
  ctx.restore();
}

/* ---------- 시계·카운트다운 문구 ---------- */
const pad = (n) => String(n).padStart(2, '0');
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
export function clockText(s, now = new Date()) {
  let h = now.getHours();
  let pre = '';
  if (!s.clock24) { pre = h < 12 ? '오전 ' : '오후 '; h = h % 12 || 12; }
  let str = `${pre}${s.clock24 ? pad(h) : h}:${pad(now.getMinutes())}${s.clockSeconds ? ':' + pad(now.getSeconds()) : ''}`;
  if (s.clockDate) str = `${now.getMonth() + 1}월 ${now.getDate()}일 (${DAYS[now.getDay()]})\n` + str;
  return str;
}
export function countdownText(s, t) {
  const total = s.countdownMin * 60 + s.countdownSec;
  const left = Math.ceil(total - t);
  if (left <= 0) return { text: s.countdownEnd || '끝!', done: true };
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), sec = left % 60;
  return { text: h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`, done: false };
}
