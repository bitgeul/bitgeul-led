// ===== sequence.js — '내 애니메이션': 여러 효과를 순서대로 잇는 단계(step) 정의·검증·시간 계산 =====
// 모든 계산은 시간 t 기반(일시정지 즉시 멈춤, 동영상 녹화 가능).
import { speedDps, blockFx, effectHeadroom } from './effects.js';

export const STEP_GROUPS = [
  { id: 'enter', n: '등장' }, { id: 'hold', n: '유지' }, { id: 'move', n: '이동' }, { id: 'exit', n: '퇴장' },
];
/** g: 묶음, n: 이름, auto: '끝까지(한 바퀴)' 길이 지원, fx: 강도 사용 */
export const STEP_TYPES = {
  in_right: { g: 'enter', n: '오른쪽에서 들어오기', auto: true },
  in_left: { g: 'enter', n: '왼쪽에서 들어오기', auto: true },
  in_top: { g: 'enter', n: '위에서 떨어지기', auto: true },
  in_bottom: { g: 'enter', n: '아래에서 올라오기', auto: true },
  in_zoom: { g: 'enter', n: '확대되며 등장', auto: true },
  in_fade: { g: 'enter', n: '페이드 인', auto: true },
  in_type: { g: 'enter', n: '타자기 등장', auto: true },
  in_pop: { g: 'enter', n: '한 글자씩 튀어나오기', auto: true },
  hold: { g: 'hold', n: '가운데 정지' },
  blink: { g: 'hold', n: '깜빡임' },
  wave: { g: 'hold', n: '물결', fx: true },
  jump: { g: 'hold', n: '통통 점프', fx: true },
  shake: { g: 'hold', n: '흔들림', fx: true },
  pulse: { g: 'hold', n: '펄스·줌', fx: true },
  flicker: { g: 'hold', n: '네온 깜빡임', fx: true },
  swing: { g: 'hold', n: '시소', fx: true },
  flip: { g: 'hold', n: '뒤집기', fx: true },
  scroll_left: { g: 'move', n: '왼쪽으로 흐르기', auto: true },
  scroll_right: { g: 'move', n: '오른쪽으로 흐르기', auto: true },
  scroll_up: { g: 'move', n: '위로 흐르기', auto: true },
  scroll_down: { g: 'move', n: '아래로 흐르기', auto: true },
  bounce: { g: 'move', n: '좌우 왕복', auto: true },
  out_left: { g: 'exit', n: '왼쪽으로 나가기', auto: true },
  out_right: { g: 'exit', n: '오른쪽으로 나가기', auto: true },
  out_up: { g: 'exit', n: '위로 날아가기', auto: true },
  out_down: { g: 'exit', n: '아래로 떨어지기', auto: true },
  out_zoom: { g: 'exit', n: '축소되며 사라짐', auto: true },
  out_fade: { g: 'exit', n: '페이드 아웃', auto: true },
  out_scatter: { g: 'exit', n: '흩어지기', auto: true, fx: true },
};
export const STEP_COLORS = { keep: '그대로', solid: '단색', rainbow: '무지개', flow: '색 흐름' };
export const MAX_STEPS = 20;
const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

export function newStep(type = 'hold') {
  const T = STEP_TYPES[type] || STEP_TYPES.hold;
  return { type: STEP_TYPES[type] ? type : 'hold', dur: T.auto ? 0 : 2, speed: 5, strength: 50, color: 'keep', colorVal: '#ffffff', blink: false };
}

/** 단계 하나를 검증(모르는 종류면 null). dur 0 = 끝까지(한 바퀴) */
export function normalizeStep(st) {
  if (!st || typeof st !== 'object' || !STEP_TYPES[st.type]) return null;
  const T = STEP_TYPES[st.type];
  let dur = Math.round(num(st.dur, 0, 60, T.auto ? 0 : 2) * 10) / 10;
  if (!T.auto && dur < 0.2) dur = 2;
  if (T.auto && dur > 0 && dur < 0.2) dur = 0.2;
  return {
    type: st.type, dur,
    speed: Math.round(num(st.speed, 1, 10, 5)),
    strength: Math.round(num(st.strength, 0, 100, 50)),
    color: STEP_COLORS[st.color] ? st.color : 'keep',
    colorVal: typeof st.colorVal === 'string' && HEX.test(st.colorVal) ? st.colorVal.toLowerCase() : '#ffffff',
    blink: !!st.blink,
  };
}
/** 시퀀스 검증. 단계가 하나도 없으면 null. */
export function normalizeSeq(a) {
  if (!a || typeof a !== 'object' || !Array.isArray(a.steps)) return null;
  const steps = a.steps.slice(0, MAX_STEPS).map(normalizeStep).filter(Boolean);
  if (!steps.length) return null;
  return {
    id: typeof a.id === 'string' ? a.id.slice(0, 24) : '',
    name: (typeof a.name === 'string' && a.name.trim() ? a.name.trim() : '내 애니메이션').slice(0, 30),
    repeat: Math.round(num(a.repeat, 0, 99, 0)),
    trans: a.trans === 'smooth' ? 'smooth' : 'cut',
    steps,
  };
}

/* ---------- 기본 예시 ---------- */
const S = (type, o = {}) => ({ ...newStep(type), ...o });
export const BUILTIN_SEQS = [
  { id: 'b-wave', name: '등장→물결→퇴장', repeat: 0, trans: 'cut',
    steps: [S('in_right', { speed: 6 }), S('wave', { dur: 3, strength: 60, speed: 5 }), S('out_left', { speed: 6 })] },
  { id: 'b-blink', name: '깜빡 3번→왼쪽 흐르기', repeat: 0, trans: 'cut',
    steps: [S('blink', { dur: 1.8, speed: 4 }), S('scroll_left', { speed: 5 })] },
  { id: 'b-type', name: '타자기→네온→페이드 아웃', repeat: 0, trans: 'cut',
    steps: [S('in_type', { speed: 5 }), S('flicker', { dur: 2.5, strength: 70, speed: 5 }), S('out_fade', { speed: 5 })] },
  { id: 'b-drop', name: '떨어지기→점프→흩어지기', repeat: 0, trans: 'cut',
    steps: [S('in_top', { speed: 5 }), S('jump', { dur: 2.5, strength: 60, speed: 6 }), S('out_scatter', { speed: 4, strength: 60 })] },
  { id: 'b-party', name: '튀어나오기→무지개 펄스→줌 아웃', repeat: 0, trans: 'smooth',
    steps: [S('in_pop', { speed: 6 }), S('pulse', { dur: 2.5, strength: 70, speed: 6, color: 'rainbow' }), S('out_zoom', { speed: 6 })] },
].map(normalizeSeq);

/* ---------- 시간 계산 ---------- */
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeIn = (p) => p * p * p;
const easeOutBack = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
function easeOutBounce(p) {
  const n1 = 7.5625, d1 = 2.75;
  if (p < 1 / d1) return n1 * p * p;
  if (p < 2 / d1) { p -= 1.5 / d1; return n1 * p * p + 0.75; }
  if (p < 2.5 / d1) { p -= 2.25 / d1; return n1 * p * p + 0.9375; }
  p -= 2.625 / d1; return n1 * p * p + 0.984375;
}
const smooth = (p) => p * p * (3 - 2 * p);
const lerp = (a, b, w) => a + (b - a) * w;
const fxDur = (sp) => 0.3 + (10 - sp) * 0.15;     // 확대·페이드 등 '끝까지' 길이
const cps = (sp) => 2 + sp * 1.2;                  // 타자기 글자/초
const popGap = (sp) => 0.6 / (1 + sp * 0.3);       // 한 글자씩 간격
const POP = 0.35;
const clampD = (d) => Math.min(30, Math.max(0.25, d || 0.25));

/** 가로로 흐르는 단계가 있으면 글자를 화면 폭에 맞춰 줄이지 않는다 */
export const seqNeedsFit = (seq) => !seq.steps.some(st => st.type === 'scroll_left' || st.type === 'scroll_right');
/** 단계 효과가 필요한 위아래 여유·확대율(잘림 방지) */
export function seqHeadroom(seq) {
  let extra = 0, scale = 1;
  for (const st of seq.steps) {
    const h = effectHeadroom({ effect: st.type, effectStrength: st.strength });
    extra = Math.max(extra, h.extra); scale = Math.max(scale, h.scale);
    if (st.type === 'in_pop' || st.type === 'in_zoom') scale = Math.max(scale, 1.1);
  }
  return { extra, scale };
}
export const seqKey = (seq) => seq ? seq.steps.map(st => st.type + st.strength).join(',') : '';

/** 단계 길이(초). c: {block:{w,h}, view, n(글자 수)} */
export function stepDuration(st, c) {
  const T = STEP_TYPES[st.type];
  if (!T.auto || st.dur > 0) return st.dur > 0 ? st.dur : 2;
  const b = c.block, v = c.view, cx = v.x0 + (v.w - b.w) / 2, cy = v.y0 + (v.h - b.h) / 2, sp = speedDps(st, v.h);
  switch (st.type) {
    case 'in_right': return clampD((v.x0 + v.w - cx) / sp * 1.6);
    case 'in_left': return clampD((cx - (v.x0 - b.w)) / sp * 1.6);
    case 'in_top': return clampD((cy - (v.y0 - b.h)) / sp * 2.4);
    case 'in_bottom': return clampD((v.y0 + v.h - cy) / sp * 1.6);
    case 'in_type': return clampD(c.n / cps(st.speed));
    case 'in_pop': return clampD(Math.max(0, c.n - 1) * popGap(st.speed) + POP);
    case 'scroll_left': case 'scroll_right': return clampD((v.w + b.w) / sp);
    case 'scroll_up': case 'scroll_down': return clampD((v.h + b.h) / sp);
    case 'bounce': { const A = Math.abs(v.w - b.w); return A < 0.5 ? 2 : clampD(2 * A / (sp * 0.6)); }
    case 'out_left': return clampD((cx - (v.x0 - b.w)) / sp * 1.4);
    case 'out_right': return clampD((v.x0 + v.w - cx) / sp * 1.4);
    case 'out_up': return clampD((cy - (v.y0 - b.h)) / sp * 1.4);
    case 'out_down': return clampD((v.y0 + v.h - cy) / sp * 1.6);
    case 'out_scatter': return fxDur(st.speed) * 1.4;
    default: return fxDur(st.speed); // in_zoom in_fade out_zoom out_fade
  }
}

const ONE = { sc: 1, a: 1, dx: 0, dy: 0 };
/**
 * 단계 하나의 u초 시점 장면.
 * 반환 frame: {x,y(블록 좌상단), scale, alpha, rot, tw(보일 글자 수), chr(글자별 변형 함수|null),
 *   scatter(0..1), fxS(글자 효과 설정|null), fxT, on(보임), st}
 */
export function evalStep(st, u, d, c) {
  const b = c.block, v = c.view, cx = v.x0 + (v.w - b.w) / 2, cy = v.y0 + (v.h - b.h) / 2;
  const p = d > 0 ? Math.min(1, Math.max(0, u / d)) : 1;
  const f = { x: cx, y: cy, scale: 1, alpha: 1, rot: 0, tw: Infinity, chr: null, scatter: 0, fxS: null, fxT: u, on: true, st };
  const sp = speedDps(st, v.h);
  switch (st.type) {
    case 'in_right': f.x = cx + (v.x0 + v.w - cx) * (1 - easeOut(p)); break;
    case 'in_left': f.x = cx - (cx - (v.x0 - b.w)) * (1 - easeOut(p)); break;
    case 'in_top': f.y = (v.y0 - b.h) + (cy - (v.y0 - b.h)) * easeOutBounce(p); break;
    case 'in_bottom': f.y = cy + (v.y0 + v.h - cy) * (1 - easeOut(p)); break;
    case 'in_zoom': f.scale = Math.max(0.02, easeOutBack(p)); f.alpha = Math.min(1, p * 3); break;
    case 'in_fade': f.alpha = p; break;
    case 'in_type': f.tw = Math.floor(p * c.n + 1e-6); break;
    case 'in_pop': {
      const gap = popGap(st.speed);
      f.chr = (i) => {
        const q = (u - i * gap) / POP;
        if (q <= 0) return null;
        if (q >= 1) return ONE;
        return { sc: Math.max(0.02, easeOutBack(q)), a: Math.min(1, q * 2.5), dx: 0, dy: 0 };
      };
      break;
    }
    case 'blink': f.on = Math.floor(u * (0.5 + st.speed * 0.4) * 2) % 2 === 0; break;
    case 'wave': case 'jump': case 'shake': case 'flicker': case 'flip':
      f.fxS = { effect: st.type, effectStrength: st.strength, effectSpeed: st.speed * 10 }; break;
    case 'pulse': case 'swing': {
      const bf = blockFx({ effect: st.type, effectStrength: st.strength, effectSpeed: st.speed * 10 }, u, false);
      f.scale = bf.scale; f.rot = bf.rot; break;
    }
    case 'scroll_left': { const P = v.w + b.w; f.x = v.x0 + v.w - ((u * sp) % P); break; }
    case 'scroll_right': { const P = v.w + b.w; f.x = v.x0 - b.w + ((u * sp) % P); break; }
    case 'scroll_up': { const P = v.h + b.h; f.y = v.y0 + v.h - ((u * sp) % P); break; }
    case 'scroll_down': { const P = v.h + b.h; f.y = v.y0 - b.h + ((u * sp) % P); break; }
    case 'bounce': {
      const R = v.w - b.w, A = Math.abs(R);
      if (A < 0.5) break;
      const dd = u * sp * 0.6 + A / 2, m = dd % (2 * A), q = m < A ? m : 2 * A - m;
      f.x = v.x0 + (R > 0 ? q : -q);
      break;
    }
    case 'out_left': f.x = cx - (cx - (v.x0 - b.w)) * easeIn(p); break;
    case 'out_right': f.x = cx + (v.x0 + v.w - cx) * easeIn(p); break;
    case 'out_up': f.y = cy - (cy - (v.y0 - b.h)) * easeIn(p); break;
    case 'out_down': f.y = cy + (v.y0 + v.h - cy) * p * p; break;
    case 'out_zoom': f.scale = Math.max(0.02, 1 - easeIn(p)); f.alpha = 1 - p * p; break;
    case 'out_fade': f.alpha = 1 - p; break;
    case 'out_scatter': f.scatter = p; break;
    default: break; // hold
  }
  if (st.blink && Math.floor(u * 4) % 2 === 1) f.on = false;
  return f;
}

/**
 * 시퀀스의 t초 시점 장면. repeat>0이면 그 횟수를 마친 뒤 마지막 장면에서 멈춘다.
 * 반환 {f(frame), loops(마친 바퀴 수), step(지금 단계 번호)}
 */
export function sequenceFrame(seq, t, c) {
  const durs = seq.steps.map(st => stepDuration(st, c));
  const total = durs.reduce((a, b) => a + b, 0) || 1;
  let m, loops, finished = false;
  if (seq.repeat > 0 && t >= seq.repeat * total) {
    finished = true; m = total - 1e-4;
    loops = seq.repeat + Math.floor((t - seq.repeat * total) / 3); // 재생목록이 멈추지 않도록 3초마다 1회로 계속 센다
  } else { loops = Math.floor(t / total); m = t - loops * total; }
  let k = 0, start = 0;
  while (k < durs.length - 1 && m >= start + durs[k]) { start += durs[k]; k++; }
  const u = m - start;
  const f = evalStep(seq.steps[k], u, durs[k], c);
  if (seq.trans === 'smooth' && !finished && (k > 0 || loops > 0)) {
    const T = Math.min(0.35, durs[k] * 0.4);
    if (u < T) {
      const pk = k > 0 ? k - 1 : durs.length - 1;
      const pf = evalStep(seq.steps[pk], durs[pk] - 1e-4, durs[pk], c);
      const w = smooth(u / T);
      f.x = lerp(pf.x, f.x, w); f.y = lerp(pf.y, f.y, w);
      f.scale = lerp(pf.scale, f.scale, w); f.alpha = lerp(pf.alpha, f.alpha, w); f.rot = lerp(pf.rot, f.rot, w);
    }
  }
  return { f, loops, step: k, total };
}
