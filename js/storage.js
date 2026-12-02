// ===== storage.js — 기본값, 정규화, localStorage / IndexedDB 저장소 =====
import { normalizeSeq } from './sequence.js';

export const APP_VERSION = '1.3.0';

/* ---------- 메시지(보드) 설정 기본값 ----------
 * 칸 나누기: 첫째 칸(0번)의 설정은 예전처럼 맨 위 필드에 그대로 있고,
 * 둘째·셋째 칸은 zones 배열에 '칸 설정(ZONE_KEYS)'만 담는다. → 예전 데이터(칸 없음)는 그대로 한 칸 보드.
 */
export const DEFAULTS = Object.freeze({
  mode: 'text',            // text | clock | countdown
  text: '안녕하세요! 😊',
  clockSeconds: true, clock24: true, clockDate: false,
  countdownMin: 5, countdownSec: 0, countdownEnd: '시간 종료!',

  font: 'Black Han Sans',
  weight: 5,               // 글자 굵기 1(아주 얇게)..9(아주 굵게), 5 = 글꼴 본래 굵기. (예전 bold:true는 normalize에서 굵기로 바뀜)
  italic: false,
  size: 80,                // 칸 높이 대비 %
  letterSpacing: 0,        // 글자 크기 대비 %
  lineHeight: 110,         // %

  motion: 'left',          // left right up down static bounce slide
  speed: 5,                // 1..10
  effect: 'none',          // none wave jump shake pulse fade flip swing flicker typewriter
  effectStrength: 50, effectSpeed: 40,
  blink: false, blinkRate: 2,
  anim: null,              // 내 애니메이션(시퀀스) — 있으면 움직임·글자 효과 대신 사용

  colorMode: 'solid',      // solid gradient rainbow flow perchar cycle
  color: '#ff3030',
  gradA: '#ff2d95', gradB: '#ffd400', gradC: '#00e5ff', gradStops: 2, gradAngle: 0,
  palette: 'neon', colorSpeed: 40,
  bgMode: 'solid', bg: '#000000', bg2: '#1b0036', bgAngle: 90,

  outline: false, outlineColor: '#ffffff', outlineWidth: 8,
  shadow: false, shadowColor: '#000000', shadowBlur: 25, shadowOffset: 6,

  particles: 'none',       // none hearts stars sparkle snow confetti
  particleAmount: 50,

  dot: 'circle',           // circle square none
  rows: 32, gap: 18, glow: 35,
  bgDots: false, bgDotLevel: 14, crisp: true, scanline: false,

  layout: 'single',        // single | tb(위·아래) | tmb(위·가운데·아래) | lr(좌·우) | tlr(위 + 아래 좌우)
  ratio1: 50, ratio2: 50,  // 칸 비율(%) — 레이아웃마다 의미가 다름(LAYOUTS 참고)
  divider: true, dividerColor: '#4a4a4a', dividerWidth: 1,
  zones: Object.freeze([]),
});

/** 칸마다 따로 가지는 설정. 나머지(배경·LED·칸 나누기)는 보드 전체 공용. */
export const ZONE_KEYS = Object.freeze(['mode', 'text', 'clockSeconds', 'clock24', 'clockDate', 'countdownMin', 'countdownSec', 'countdownEnd',
  'font', 'weight', 'italic', 'size', 'letterSpacing', 'lineHeight', 'motion', 'speed', 'effect', 'effectStrength', 'effectSpeed',
  'blink', 'blinkRate', 'anim', 'colorMode', 'color', 'gradA', 'gradB', 'gradC', 'gradStops', 'gradAngle', 'palette', 'colorSpeed',
  'outline', 'outlineColor', 'outlineWidth', 'shadow', 'shadowColor', 'shadowBlur', 'shadowOffset', 'particles', 'particleAmount']);
const ZONE_SET = new Set(ZONE_KEYS);
export const isZoneKey = (k) => ZONE_SET.has(k);

/** 레이아웃: n 칸 수, names 칸 이름, r1/r2 비율 이름·기본값 */
export const LAYOUTS = {
  single: { n: 1, name: '한 칸', names: ['전체'] },
  tb: { n: 2, name: '위·아래', names: ['위 칸', '아래 칸'], r1: ['위 칸 높이', 50] },
  tmb: { n: 3, name: '위·가운데·아래', names: ['위 칸', '가운데 칸', '아래 칸'], r1: ['위 칸 높이', 33], r2: ['아래 칸 높이', 33] },
  lr: { n: 2, name: '좌·우', names: ['왼쪽 칸', '오른쪽 칸'], r1: ['왼쪽 칸 너비', 50] },
  tlr: { n: 3, name: '위 + 아래 좌우', names: ['위 칸', '왼쪽 아래', '오른쪽 아래'], r1: ['위 칸 높이', 50], r2: ['왼쪽 아래 너비', 50] },
};
export const zoneCount = (s) => (LAYOUTS[s.layout] || LAYOUTS.single).n;

const ENUMS = {
  mode: ['text', 'clock', 'countdown'],
  motion: ['left', 'right', 'up', 'down', 'static', 'bounce', 'slide'],
  effect: ['none', 'wave', 'jump', 'shake', 'pulse', 'fade', 'flip', 'swing', 'flicker', 'typewriter'],
  colorMode: ['solid', 'gradient', 'rainbow', 'flow', 'perchar', 'cycle'],
  palette: ['neon', 'pastel', 'fire', 'ocean', 'candy', 'rgb', 'custom'],
  bgMode: ['solid', 'gradient'],
  particles: ['none', 'hearts', 'stars', 'sparkle', 'snow', 'confetti'],
  dot: ['circle', 'square', 'none'],
  layout: Object.keys(LAYOUTS),
};
const RANGES = {
  countdownMin: [0, 999], countdownSec: [0, 59],
  weight: [1, 9], size: [20, 100], letterSpacing: [-10, 80], lineHeight: [70, 200],
  speed: [1, 10], effectStrength: [0, 100], effectSpeed: [0, 100], blinkRate: [0.5, 6],
  gradStops: [2, 3], gradAngle: [0, 360], colorSpeed: [0, 100], bgAngle: [0, 360],
  outlineWidth: [1, 30], shadowBlur: [0, 100], shadowOffset: [0, 30],
  particleAmount: [5, 100], rows: [12, 96], gap: [0, 60], glow: [0, 100], bgDotLevel: [0, 40],
  ratio1: [15, 85], ratio2: [15, 85], dividerWidth: [1, 3],
};
const HEX = /^#[0-9a-f]{6}$/i;
const INTS = new Set(['weight']);

/* ---------- 예전 데이터 호환: bold(굵게 켬/끔) → weight(굵기 1~9) ----------
 * v1.2까지는 '굵게'만 있었다. 켜면 글꼴의 굵은 굵기(fonts.js w[1])를 썼고, 굵은 굵기가 없는
 * 글꼴은 브라우저가 가짜 굵게를 그렸다. 그때 모습에 가장 가까운 굵기로 옮긴다.
 * (저장 항목·최근 사용·플레이리스트·공유 링크·내 기본값·칸 설정이 모두 normalize를 거친다) */
const OLD_BOLD_LEVEL = { 'Noto Sans KR': 9, Orbitron: 9, 'Nanum Myeongjo': 9, system: 9, Dongle: 8, 'Nanum Gothic Coding': 8, Gaegu: 8 };
export const BOLD_LEVEL = 7;
function migrate(src, fontFallback = DEFAULTS.font) {
  if (!src || typeof src !== 'object' || 'weight' in src || src.bold !== true) return src;
  const font = typeof src.font === 'string' ? src.font : fontFallback;
  return { ...src, weight: OLD_BOLD_LEVEL[font] || BOLD_LEVEL };
}
const SPECIAL = new Set(['anim', 'zones']);
const SCALAR_KEYS = Object.keys(DEFAULTS).filter(k => !SPECIAL.has(k));

/** 단순 값(문자·숫자·참거짓) 필드만 검증해서 out에 넣는다. */
function normScalars(out, src, keys) {
  for (const k of keys) {
    if (!(k in src)) continue;
    const def = DEFAULTS[k], v = src[k];
    if (ENUMS[k]) { if (ENUMS[k].includes(v)) out[k] = v; continue; }
    if (typeof def === 'boolean') { out[k] = !!v; continue; }
    if (typeof def === 'number') {
      const n = Number(v);
      if (Number.isFinite(n)) { const [a, b] = RANGES[k] || [-1e9, 1e9]; out[k] = Math.min(b, Math.max(a, INTS.has(k) ? Math.round(n) : n)); }
      continue;
    }
    if (typeof def === 'string') {
      if (typeof v !== 'string') continue;
      if (HEX.test(def)) { if (HEX.test(v)) out[k] = v.toLowerCase(); continue; }
      out[k] = k === 'text' ? v.slice(0, 500) : v.slice(0, 80);
    }
  }
  return out;
}
/** 칸 설정만 뽑는다(빠진 값은 base에서). */
export function pickZone(s, base = DEFAULTS) {
  const z = {};
  for (const k of ZONE_KEYS) z[k] = k in s ? s[k] : base[k];
  return z;
}
/** 둘째·셋째 칸 설정 검증 */
export function normalizeZone(src, base = DEFAULTS) {
  const z = pickZone(base);
  if (!src || typeof src !== 'object') return z;
  src = migrate(src, base.font);
  normScalars(z, src, ZONE_KEYS.filter(k => k !== 'anim'));
  z.anim = normalizeSeq(src.anim);
  return z;
}

/** 어떤 객체든 유효한 설정으로 바꾼다(누락 필드는 기본값). */
export function normalize(src) {
  const s = { ...DEFAULTS, zones: [] };
  if (!src || typeof src !== 'object') return s;
  src = migrate(src);
  normScalars(s, src, SCALAR_KEYS);
  s.anim = normalizeSeq(src.anim);
  s.zones = Array.isArray(src.zones) ? src.zones.slice(0, 2).map(z => normalizeZone(z)) : [];
  return s;
}

/** 각 칸의 '그릴 설정'(보드 공용 설정 + 칸 설정). 0번은 s 자신. 모자란 칸은 기본값으로 채운다. */
export function zonesOf(s) {
  const n = zoneCount(s), out = [s];
  for (let i = 1; i < n; i++) {
    const z = (s.zones && s.zones[i - 1]) || { ...pickZone(DEFAULTS), text: ' ' };
    out.push({ ...s, ...z, zones: [] });
  }
  return out;
}

function diffZone(z) {
  const out = {};
  for (const k of ZONE_KEYS) {
    if (k === 'anim') { if (z.anim) out.anim = z.anim; continue; }
    if (z[k] !== DEFAULTS[k]) out[k] = z[k];
  }
  return out;
}
/**
 * 기본값과 다른 값만 남긴다(공유 링크·저장 용량 절약).
 * keepZones=false(기본)면 지금 레이아웃에서 안 쓰는 칸은 버린다.
 */
export function diffFromDefaults(s, keepZones = false) {
  const out = {};
  for (const k of SCALAR_KEYS) if (s[k] !== DEFAULTS[k]) out[k] = s[k];
  if (s.anim) out.anim = s.anim;
  const zs = (s.zones || []).slice(0, keepZones ? 2 : zoneCount(s) - 1).map(diffZone);
  if (zs.length) out.zones = zs;
  return out;
}

/* ---------- 내 기본값(사용자 지정 기본값) ---------- */
/** 알려진 키만, 유효한 값으로, 공장 기본값과 다른 것만 남긴다. */
/* 칸 나누기·내 애니메이션은 기본값으로 저장하지 않는다(새 칸은 내 기본값의 칸 설정으로 만들어진다). */
const NO_UD = new Set(['anim', 'zones', 'layout', 'ratio1', 'ratio2', 'divider', 'dividerColor', 'dividerWidth']);
export const UD_KEYS = Object.freeze(Object.keys(DEFAULTS).filter(k => !NO_UD.has(k)));
export function cleanUserDefaults(src) {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  src = migrate(src);
  const n = normalize(src);
  for (const k of UD_KEYS) if (k in src && n[k] !== DEFAULTS[k]) out[k] = n[k];
  return out;
}
/** 실제로 쓰이는 기본값 = 공장 기본값 + 내 기본값. (공유 링크·저장 압축은 계속 공장 기본값 DEFAULTS 기준) */
export function effectiveDefaults() {
  return normalize({ ...DEFAULTS, ...store.loadUserDefaults() });
}

/* ---------- 앱 환경설정 ---------- */
export const PREF_DEFAULTS = Object.freeze({
  brightness: 100, keepAwake: true, grid: true, lockLandscape: true, hudSec: 3,
});

/* ---------- localStorage 래퍼 ---------- */
const NS = 'bitgeul.';
function read(key, fallback) {
  try { const raw = localStorage.getItem(NS + key); return raw == null ? fallback : JSON.parse(raw); }
  catch { return fallback; }
}
function write(key, val) {
  try { localStorage.setItem(NS + key, JSON.stringify(val)); return true; }
  catch { return false; }
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const store = {
  // 저장된 편집 상태는 공장 기본값 기준 차이만 담는다. 저장된 게 없으면(처음 실행) 내 기본값으로 시작.
  loadSettings() { const raw = read('settings', null); return raw ? normalize(raw) : effectiveDefaults(); },
  saveSettings: (s) => write('settings', diffFromDefaults(s, true)),

  // 내 기본값: 사용자가 바꾼 항목만 담은 부분 객체(공장 기본값과 같으면 빼고 저장)
  loadUserDefaults: () => cleanUserDefaults(read('userDefaults', {})),
  saveUserDefaults: (ud) => write('userDefaults', cleanUserDefaults(ud)),

  loadPrefs: () => ({ ...PREF_DEFAULTS, ...(read('prefs', {}) || {}) }),
  savePrefs: (p) => write('prefs', p),

  // 보관함: [{id, name, s, at}]
  loadLibrary() {
    const list = read('library', []);
    return Array.isArray(list) ? list.filter(i => i && i.id).map(i => ({ ...i, s: normalize(i.s) })) : [];
  },
  saveLibrary: (list) => write('library', list.map(i => ({ ...i, s: diffFromDefaults(i.s) }))),

  // 최근 사용: [{id, s, at}] 최대 20
  loadHistory() {
    const list = read('history', []);
    return Array.isArray(list) ? list.filter(i => i && i.id).map(i => ({ ...i, s: normalize(i.s) })) : [];
  },
  saveHistory: (list) => write('history', list.slice(0, 20).map(i => ({ ...i, s: diffFromDefaults(i.s) }))),

  // 플레이리스트: {items:[{key, ref, mode:'sec'|'loop', n}], loop}
  loadPlaylist() {
    const p = read('playlist', null);
    return p && Array.isArray(p.items) ? { loop: p.loop !== false, items: p.items.filter(i => i && i.ref) } : { loop: true, items: [] };
  },
  savePlaylist: (p) => write('playlist', p),

  // 내 애니메이션 보관함: [{id, name, repeat, trans, steps}]
  loadAnims() {
    const list = read('anims', []);
    return Array.isArray(list) ? list.map(normalizeSeq).filter(a => a && a.id) : [];
  },
  saveAnims: (list) => write('anims', list),

  get: read, set: write,
  clearAll() {
    try { Object.keys(localStorage).filter(k => k.startsWith(NS)).forEach(k => localStorage.removeItem(k)); } catch { /* 무시 */ }
  },
};

/** 최근 사용 기록에 추가(같은 문구·모드는 최신 설정으로 맨 위로 이동). */
export function pushHistory(s) {
  const list = store.loadHistory();
  const n = normalize(s);
  const sig = (x) => zonesOf(x).map(z => `${z.mode}|${z.mode === 'text' ? z.text : ''}`).join('\u0001') + '|' + x.layout;
  const rest = list.filter(i => sig(normalize(i.s)) !== sig(n));
  rest.unshift({ id: uid(), s: normalize(s), at: Date.now() });
  store.saveHistory(rest);
}

/* ---------- IndexedDB (사용자 폰트 파일) ---------- */
let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB 미지원')); return; }
    const req = indexedDB.open('bitgeul', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('fonts', { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbP;
}
function tx(mode, fn) {
  return db().then(d => new Promise((resolve, reject) => {
    const t = d.transaction('fonts', mode);
    const r = fn(t.objectStore('fonts'));
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  }));
}
export const fontDB = {
  all: () => tx('readonly', st => st.getAll()),
  put: (rec) => tx('readwrite', st => st.put(rec)),
  remove: (id) => tx('readwrite', st => st.delete(id)),
  clear: () => tx('readwrite', st => st.clear()),
};
