// ===== storage.js — 기본값, 정규화, localStorage / IndexedDB 저장소 =====

/* ---------- 메시지(보드) 설정 기본값 ---------- */
export const DEFAULTS = Object.freeze({
  mode: 'text',            // text | clock | countdown
  text: '안녕하세요! 😊',
  clockSeconds: true, clock24: true, clockDate: false,
  countdownMin: 5, countdownSec: 0, countdownEnd: '시간 종료!',

  font: 'Black Han Sans',
  bold: false, italic: false,
  size: 80,                // 보드 높이 대비 %
  letterSpacing: 0,        // 글자 크기 대비 %
  lineHeight: 110,         // %

  motion: 'left',          // left right up down static bounce slide
  speed: 5,                // 1..10
  effect: 'none',          // none wave jump shake pulse fade flip swing flicker typewriter
  effectStrength: 50, effectSpeed: 40,
  blink: false, blinkRate: 2,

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
});

const ENUMS = {
  mode: ['text', 'clock', 'countdown'],
  motion: ['left', 'right', 'up', 'down', 'static', 'bounce', 'slide'],
  effect: ['none', 'wave', 'jump', 'shake', 'pulse', 'fade', 'flip', 'swing', 'flicker', 'typewriter'],
  colorMode: ['solid', 'gradient', 'rainbow', 'flow', 'perchar', 'cycle'],
  palette: ['neon', 'pastel', 'fire', 'ocean', 'candy', 'rgb', 'custom'],
  bgMode: ['solid', 'gradient'],
  particles: ['none', 'hearts', 'stars', 'sparkle', 'snow', 'confetti'],
  dot: ['circle', 'square', 'none'],
};
const RANGES = {
  countdownMin: [0, 999], countdownSec: [0, 59],
  size: [20, 100], letterSpacing: [-10, 80], lineHeight: [70, 200],
  speed: [1, 10], effectStrength: [0, 100], effectSpeed: [0, 100], blinkRate: [0.5, 6],
  gradStops: [2, 3], gradAngle: [0, 360], colorSpeed: [0, 100], bgAngle: [0, 360],
  outlineWidth: [1, 30], shadowBlur: [0, 100], shadowOffset: [0, 30],
  particleAmount: [5, 100], rows: [12, 96], gap: [0, 60], glow: [0, 100], bgDotLevel: [0, 40],
};
const HEX = /^#[0-9a-f]{6}$/i;

/** 어떤 객체든 유효한 설정으로 바꾼다(누락 필드는 기본값). */
export function normalize(src) {
  const s = { ...DEFAULTS };
  if (!src || typeof src !== 'object') return s;
  for (const k of Object.keys(DEFAULTS)) {
    if (!(k in src)) continue;
    const def = DEFAULTS[k], v = src[k];
    if (ENUMS[k]) { if (ENUMS[k].includes(v)) s[k] = v; continue; }
    if (typeof def === 'boolean') { s[k] = !!v; continue; }
    if (typeof def === 'number') {
      const n = Number(v);
      if (Number.isFinite(n)) { const [a, b] = RANGES[k] || [-1e9, 1e9]; s[k] = Math.min(b, Math.max(a, n)); }
      continue;
    }
    if (typeof def === 'string') {
      if (typeof v !== 'string') continue;
      if (HEX.test(def)) { if (HEX.test(v)) s[k] = v.toLowerCase(); continue; }
      s[k] = k === 'text' ? v.slice(0, 500) : v.slice(0, 80);
    }
  }
  return s;
}

/** 기본값과 다른 값만 남긴다(공유 링크·저장 용량 절약). */
export function diffFromDefaults(s) {
  const out = {};
  for (const k of Object.keys(DEFAULTS)) if (s[k] !== DEFAULTS[k]) out[k] = s[k];
  return out;
}

/* ---------- 내 기본값(사용자 지정 기본값) ---------- */
/** 알려진 키만, 유효한 값으로, 공장 기본값과 다른 것만 남긴다. */
export function cleanUserDefaults(src) {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  const n = normalize(src);
  for (const k of Object.keys(DEFAULTS)) if (k in src && n[k] !== DEFAULTS[k]) out[k] = n[k];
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
  saveSettings: (s) => write('settings', diffFromDefaults(s)),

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

  get: read, set: write,
  clearAll() {
    try { Object.keys(localStorage).filter(k => k.startsWith(NS)).forEach(k => localStorage.removeItem(k)); } catch { /* 무시 */ }
  },
};

/** 최근 사용 기록에 추가(같은 문구·모드는 최신 설정으로 맨 위로 이동). */
export function pushHistory(s) {
  const list = store.loadHistory();
  const n = normalize(s);
  const sig = (x) => `${x.mode}|${x.mode === 'text' ? x.text : ''}`;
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
