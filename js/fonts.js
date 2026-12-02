// ===== fonts.js — 구글 폰트 목록·로딩, 사용자 폰트(FontFace + IndexedDB) =====
import { fontDB, uid, zonesOf } from './storage.js';

/* f: CSS family, n: 표시 이름, t: 분류, q: Google Fonts 축 지정(실제로 있는 굵기를 모두 요청),
   ws: 실제로 있는 굵기(없으면 [400]), base: '보통'(굵기 5)일 때 쓰는 굵기(없으면 400),
   kb: 오프라인 전체 저장 시 대략 크기(2026-12 Google Fonts woff2 기준 측정값)
   굵기 확인: 2026-12 fonts.googleapis.com/css2 에 굵기별로 요청해 200/400 응답으로 확인.
   Noto Sans KR·Orbitron은 가변 글꼴이라 굵기 범위를 요청해도 파일이 같다(크기 그대로). */
const ALL_W = [100, 200, 300, 400, 500, 600, 700, 800, 900];
export const FONTS = [
  { f: 'Black Han Sans', n: '검은고딕', t: '한글', kb: 236 },
  { f: 'Noto Sans KR', n: '노토 산스', t: '한글', q: ':wght@100..900', ws: ALL_W, base: 500, kb: 3424 },
  { f: 'Do Hyeon', n: '도현', t: '한글', kb: 252 },
  { f: 'Jua', n: '주아', t: '한글', kb: 581 },
  { f: 'Gugi', n: '구기', t: '한글', kb: 260 },
  { f: 'Dongle', n: '동글', t: '한글', q: ':wght@300;400;700', ws: [300, 400, 700], kb: 1876 },
  { f: 'Sunflower', n: '선플라워', t: '한글', q: ':wght@300;500;700', ws: [300, 500, 700], base: 500, kb: 548 },
  { f: 'Gowun Dodum', n: '고운돋움', t: '한글', kb: 1304 },
  { f: 'Nanum Myeongjo', n: '나눔명조', t: '한글', q: ':wght@400;700;800', ws: [400, 700, 800], kb: 4143 },
  { f: 'Song Myung', n: '송명', t: '한글', kb: 478 },
  { f: 'Nanum Gothic Coding', n: '나눔고딕코딩', t: '한글', q: ':wght@400;700', ws: [400, 700], kb: 2096 },
  { f: 'Nanum Pen Script', n: '나눔펜', t: '손글씨', kb: 1280 },
  { f: 'Gaegu', n: '개구', t: '손글씨', q: ':wght@300;400;700', ws: [300, 400, 700], kb: 1803 },
  { f: 'Gamja Flower', n: '감자꽃', t: '손글씨', kb: 1026 },
  { f: 'Hi Melody', n: '하이멜로디', t: '손글씨', kb: 881 },
  { f: 'Single Day', n: '싱글데이', t: '손글씨', kb: 582 },
  { f: 'Poor Story', n: '푸어스토리', t: '손글씨', kb: 464 },
  { f: 'Yeon Sung', n: '연성', t: '손글씨', kb: 845 },
  { f: 'Stylish', n: '스타일리시', t: '한글', kb: 856 },
  { f: 'Dokdo', n: '독도', t: '붓글씨', kb: 628 },
  { f: 'East Sea Dokdo', n: '동해독도', t: '붓글씨', kb: 1077 },
  { f: 'Bungee', n: 'Bungee', t: '영문', kb: 28 },
  { f: 'Bebas Neue', n: 'Bebas Neue', t: '영문', kb: 14 },
  { f: 'Orbitron', n: 'Orbitron', t: '영문', q: ':wght@400..900', ws: [400, 500, 600, 700, 800, 900], base: 500, kb: 11 },
  { f: 'Press Start 2P', n: 'Press Start', t: '영문', kb: 16 },
  { f: 'VT323', n: 'VT323', t: '영문', kb: 17 },
  { f: 'Monoton', n: 'Monoton', t: '영문', kb: 24 },
  { f: 'Pacifico', n: 'Pacifico', t: '영문', kb: 79 },
  // 시스템 기본 = 대체 글꼴 맨 앞의 노토 산스(가변 100~900)
  { f: 'system', n: '시스템 기본', t: '기본', ws: ALL_W },
];
const BY_FAMILY = new Map(FONTS.map(x => [x.f, x]));

/* 한글이 없는 영문 폰트는 노토 산스로, 이모지는 시스템 컬러 이모지로 대체된다 */
const FALLBACK = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';

/** 사용자 폰트: [{id, family, name}] */
export const customFonts = [];

export function fontInfo(family) {
  return BY_FAMILY.get(family) || customFonts.find(c => c.family === family) || null;
}
export function fontLabel(family) {
  const i = fontInfo(family);
  return i ? (i.n || i.name) : '기본 글꼴';
}
export function fontStack(family) {
  return family === 'system' || !family ? FALLBACK : `"${family}", ${FALLBACK}`;
}
/* ---------- 글자 굵기(1~9) ----------
 * 굵기 5 = 글꼴 본래 모습(base). 한 단계 = CSS 굵기 100.
 *  굵게(6~9): 글꼴에 실제 굵기가 있으면 목표 이하에서 가장 굵은 것을 쓰고, 모자라는 만큼은 렌더러가
 *    글자색으로 외곽을 덧그린다(stroke, grow em).
 *  얇게(1~4): 화면 방식마다 다르게 만든다(굵기 1 = 그 화면이 보여 줄 수 있는 가장 얇은 글자).
 *    - 점 모드: 보통 굵기(base)로 그린 뒤 LED 해상도에서 뼈대(획 가운데 1점 선)를 뽑는다(renderer.js thinDots).
 *      1 = 뼈대만(모든 획이 LED 1점), 2~4 = 뼈대를 조금씩 두껍게 되살린 모양.
 *    - 부드러운 화면: 가장 얇은 실제 굵기를 쓰고 안쪽으로 깎는다. 1이면 글꼴의 가장 가는 획(가로·세로 중
 *      얇은 쪽, thinStrokeEm)이 머리카락 두께(HAIR_EM)만 남을 때까지 깎고, 세로획은 가로 방향으로만 더 깎아(hx)
 *      세로획도 머리카락 쪽으로 맞춘다. 2~4는 그 깎는 양의 75/50/25%. 가는 획 기준이라 획이 통째로 사라지지 않는다.
 * 굵기가 하나뿐인 한글 디스플레이 글꼴·내 폰트는 400만 요청하므로 브라우저 가짜 굵게(synthetic bold)는 생기지 않는다. */
export const WEIGHT_NAMES = ['아주 얇게', '더 얇게', '얇게', '조금 얇게', '보통', '조금 굵게', '굵게', '더 굵게', '아주 굵게'];
export const weightName = (lvl) => WEIGHT_NAMES[Math.min(9, Math.max(1, Math.round(lvl || 5))) - 1];
const STEP_EM = 0.02;            // 한 단계(=CSS 100)만큼 덧그릴 선 굵기(글자 크기 대비). 실제 글꼴의 굵기 차이와 비슷하게 맞춤
export const HAIR_EM = 0.012;    // 부드러운 화면의 '아주 얇게'에서 남길 획 두께(글자 크기 대비). 렌더러가 화면 1.4px 이상으로 한 번 더 보장

function weightsOf(family) {
  const i = BY_FAMILY.get(family);
  return { ws: (i && i.ws) || [400], base: (i && i.base) || 400 };
}
/** 굵기 단계 → {css: 요청할 실제 굵기, res: 실제 굵기로 못 채운 단계 수(+굵게/-얇게)} */
export function weightCss(family, level = 5) {
  const lvl = Math.min(9, Math.max(1, Math.round(Number(level) || 5)));
  const { ws, base } = weightsOf(family);
  const T = base + (lvl - 5) * 100;
  let css;
  if (lvl >= 5) { const lo = ws.filter(w => w <= T); css = lo.length ? lo[lo.length - 1] : ws[0]; }
  else { const hi = ws.filter(w => w >= T); css = hi.length ? hi[0] : ws[ws.length - 1]; }
  return { css, res: (T - css) / 100 };
}
/** 미리보기 카드 등 CSS용: 실제 굵기 + 덧그릴 선 굵기(em) */
export function weightCssInfo(family, level) {
  return { css: weightCss(family, level).css, grow: weightGrowEm(family, level) };
}

/* 이미 획이 두꺼운 글꼴(검은고딕·Bungee 등)은 글자 속 빈 곳이 좁아 같은 양을 덧그리면 뭉개진다.
   획 두께에 따라 덧그리는 양을 줄인다: 획 0.10em 이하 = 100%, 0.16em 이상 = 45% */
const growFactor = (stem) => Math.min(1, Math.max(0.45, (0.22 - stem) / 0.12));
/** 미리보기 카드용 덧그리기 양(획 두께 반영) */
export function weightGrowEm(family, level, italic = false) {
  const { css, res } = weightCss(family, level);
  return res > 0 ? res * STEP_EM * growFactor(stemEm(family, css, italic)) : 0;
}

/* 글꼴의 세로획 두께(글자 크기 대비) — 굵게 덧그리는 양·점 모드 뼈대의 획 반폭에 쓴다. 한 번만 잰다(글꼴이 새로 로드되면 다시) */
const stemCache = new Map();
const planCache = new Map();
let stemCtx = null;
export function clearWeightCache() { stemCache.clear(); planCache.clear(); thinCache.clear(); }
function stemEm(family, css, italic) {
  const key = family + '|' + css + '|' + italic;
  let v = stemCache.get(key);
  if (v !== undefined) return v;
  v = 0.1;
  try {
    const PX = 120, W = 260;
    if (!stemCtx) { const c = document.createElement('canvas'); c.width = W; c.height = 1; stemCtx = c.getContext('2d', { willReadFrequently: true }); }
    const c = stemCtx;
    c.font = `${italic ? 'italic ' : ''}${css} ${PX}px ${fontStack(family)}`;
    c.textBaseline = 'alphabetic';
    let best = Infinity;
    // 한글 글꼴은 'ㅣ'와 'l', 영문·내 폰트는 'l'과 'I'(영문 글꼴의 'ㅣ'는 대체 글꼴로 그려져 엉뚱한 값이 나온다)
    const info = BY_FAMILY.get(family);
    const samples = info && info.t !== '영문' ? ['ㅣ', 'l'] : ['l', 'I'];
    for (const g of samples) {
      const m = c.measureText(g);
      const asc = m.actualBoundingBoxAscent || PX * 0.7, desc = m.actualBoundingBoxDescent || 0;
      // 글자의 세로 가운데 줄만 1px 높이 캔버스에 그려서 가장 긴 잉크 구간 = 획 두께
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, W, 1);
      c.fillStyle = '#fff';
      c.fillText(g, 20, (asc - desc) / 2 + 0.5);
      const d = c.getImageData(0, 0, W, 1).data;
      let run = 0, max = 0;
      for (let x = 0; x < W; x++) { if (d[x * 4 + 3] > 127) { run++; if (run > max) max = run; } else run = 0; }
      if (max > 0) best = Math.min(best, max / PX);
    }
    if (isFinite(best)) v = Math.max(0.02, best);
  } catch { /* 측정 실패: 기본값 */ }
  stemCache.set(key, v);
  return v;
}
/* 글꼴의 '가는 획' 두께(글자 크기 대비) — 부드러운 화면에서 얇게 깎을 한계를 정한다.
 * 낱자 'ㅣ'·'ㅡ'는 실제 글자 속 획보다 굵은 글꼴이 많아서, 보기 글자들을 그려 놓고 가로·세로로 잰
 * 잉크 구간 길이들의 하위 5%를 쓴다(획을 가로지른 길이가 짧은 쪽에 모이고, 그중 가는 획 쪽). 한 번만 잰다. */
const thinCache = new Map();
function thinStrokeEm(family, css, italic) {
  const key = family + '|' + css + '|' + italic;
  let v = thinCache.get(key);
  if (v !== undefined) return v;
  v = 0.06;
  try {
    const PX = 100, info = BY_FAMILY.get(family);
    const sample = info ? (info.t === '영문' ? 'HERBAND ok' : '빛글전광판한국') : 'HERBAND 빛글한국';
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const font = `${italic ? 'italic ' : ''}${css} ${PX}px ${fontStack(family)}`;
    c.font = font;
    const W = Math.ceil(c.measureText(sample).width) + 40, H = Math.ceil(PX * 1.6);
    c.canvas.width = W; c.canvas.height = H;
    c.font = font; c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
    c.fillText(sample, 20, PX * 1.15);
    const d = c.getImageData(0, 0, W, H).data, runs = [];
    for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x <= W; x++) { if (x < W && d[(y * W + x) * 4 + 3] > 127) r++; else { if (r >= 2) runs.push(r); r = 0; } } }
    for (let x = 0; x < W; x++) { let r = 0; for (let y = 0; y <= H; y++) { if (y < H && d[(y * W + x) * 4 + 3] > 127) r++; else { if (r >= 2) runs.push(r); r = 0; } } }
    if (runs.length > 20) { runs.sort((a, b) => a - b); v = Math.max(0.01, runs[Math.floor(runs.length * 0.05)] / PX); }
  } catch { /* 측정 실패: 기본값 */ }
  thinCache.set(key, v);
  return v;
}
/**
 * 렌더러용 굵기 계획. dot: 점 모드(LED 해상도에서 뼈대 뽑기)인지.
 * {css: 그릴 실제 굵기, grow: 덧그릴 선 굵기(em, 양쪽 합), shrink: 한쪽에서 깎을 양(em, 글자 간격 보정에도 씀. 점 모드 얇게는 0),
 *  thin: 0 또는 얇게 단계(1~4), stem: 기준 획 두께(em; 점 모드 = 세로획, 부드러운 화면 = 가장 가는 획)}
 */
export function weightPlan(s, dot = false) {
  const key = s.font + '|' + s.weight + '|' + !!s.italic + '|' + (dot ? 'd' : 's');
  let p = planCache.get(key);
  if (p) return p;
  const lvl = Math.min(9, Math.max(1, Math.round(Number(s.weight) || 5)));
  if (lvl >= 5) {
    const { css, res } = weightCss(s.font, lvl);
    p = { css, grow: res > 0 ? res * STEP_EM * growFactor(stemEm(s.font, css, s.italic)) : 0, shrink: 0, thin: 0, stem: 0, hx: 0, sv: 0 };
  } else {
    if (dot) {
      // 뼈대는 보통 굵기의 또렷한 모양에서 뽑는다(가는 실제 굵기는 LED 해상도에서 흐려져 끊긴다).
      // 글자 간격은 보통 굵기 그대로 둔다(좁히면 굵은 원본 글자끼리 붙어서 뼈대가 이어져 버린다)
      const css = weightCss(s.font, 5).css, stem = stemEm(s.font, css, s.italic);
      p = { css, grow: 0, shrink: 0, thin: lvl, stem, hx: 0, sv: 0 };
    } else {
      const f = (5 - lvl) / 4;    // 깎는 비율: 1 → 1, 2 → 0.75, 3 → 0.5, 4 → 0.25
      const { css } = weightCss(s.font, lvl);
      const sv = stemEm(s.font, css, s.italic), stem = Math.min(sv, thinStrokeEm(s.font, css, s.italic));
      // 잰 값보다 조금 가는 획도 남도록 85%까지만 깎는 기준으로 삼는다.
      // hx: 세로획은 가는 획(주로 가로획)보다 굵으므로 그 차이만큼 가로 방향으로만 더 깎는다(세로획도 머리카락 쪽으로)
      p = { css, grow: 0, shrink: f * Math.max(0, stem * 0.85 - HAIR_EM) / 2, thin: lvl, stem: stem * 0.85,
        hx: f * Math.max(0, sv - stem) * 0.85 / 2, sv: sv * 0.85 };
    }
  }
  planCache.set(key, p);
  return p;
}
/** 캔버스용 font 문자열. */
export function fontCss(s, px, css = weightPlan(s).css) {
  return `${s.italic ? 'italic ' : ''}${css} ${px}px ${fontStack(s.font)}`;
}

/* ---------- Google Fonts CSS 지연 주입 ---------- */
/** 글꼴 CSS 주소(오프라인 저장과 화면 표시가 같은 주소를 써야 캐시가 맞는다) */
export function fontCssUrl(family) {
  const info = BY_FAMILY.get(family);
  if (!info || family === 'system') return '';
  return `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}${info.q || ''}&display=swap`;
}
const cssPromises = new Map();
export function ensureFontCss(family) {
  const info = BY_FAMILY.get(family);
  if (!info || family === 'system') return Promise.resolve();
  if (cssPromises.has(family)) return cssPromises.get(family);
  const p = new Promise(resolve => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.crossOrigin = 'anonymous';
    link.href = fontCssUrl(family);
    link.onload = () => resolve();
    link.onerror = () => resolve(); // 오프라인 등: 대체 글꼴로 그린다
    document.head.appendChild(link);
    setTimeout(resolve, 6000);
  });
  cssPromises.set(family, p);
  return p;
}
export function loadAllFontCss() { return Promise.all(FONTS.map(x => ensureFontCss(x.f))); }

function withTimeout(p, ms) { return Promise.race([p, new Promise(r => setTimeout(r, ms))]); }

/** 설정이 쓰는 글꼴(+한글 대체 글꼴)을 실제 글자에 맞춰 내려받는다. */
export async function loadFontsFor(s, text) {
  // 'ㅣlI…'는 굵기 계산용 획 두께 측정 글자(stemEm·thinStrokeEm) — 한글 글꼴은 글자 묶음별로 나눠 받으므로 함께 받아 둔다
  const sample = (text || s.text || '') + '가A0ㅣlIHERBANDok빛글전광판한국';
  await Promise.all([ensureFontCss(s.font), ensureFontCss('Noto Sans KR')]);
  if (!document.fonts || !document.fonts.load) return;
  const w = weightCss(s.font, s.weight).css;
  const style = s.italic ? 'italic ' : '';
  const jobs = [document.fonts.load(`${style}${w} 48px "Noto Sans KR"`, sample).catch(() => {})];
  if (s.font !== 'system') jobs.push(document.fonts.load(`${style}${w} 48px "${s.font}"`, sample).catch(() => {}));
  await withTimeout(Promise.all(jobs), 5000);
}

/** 보드의 모든 칸이 쓰는 글꼴을 내려받는다(칸 나누기 포함). */
export function loadBoardFonts(s) {
  return Promise.all(zonesOf(s).map(z => {
    const extra = z.mode === 'clock' ? '0123456789:오전후월일화수목금토()' : z.mode === 'countdown' ? '0123456789:' + z.countdownEnd : '';
    return loadFontsFor(z, (z.text || '') + extra);
  }));
}
/** 보드가 쓰는 구글 글꼴 이름들(중복 없이) */
export function boardFamilies(s) {
  return [...new Set(zonesOf(s).map(z => z.font))].filter(f => BY_FAMILY.has(f) && f !== 'system');
}

/* ---------- 사용자 폰트 ---------- */
const FONT_EXT = /\.(ttf|otf|woff2?)$/i;

async function register(rec) {
  const face = new FontFace(rec.family, rec.data);
  await face.load();
  document.fonts.add(face);
  if (!customFonts.some(c => c.id === rec.id)) customFonts.push({ id: rec.id, family: rec.family, name: rec.name });
}

/** 앱 시작 시 IndexedDB에 저장된 폰트를 다시 등록. */
export async function initCustomFonts() {
  try {
    const all = await fontDB.all();
    all.sort((a, b) => (a.at || 0) - (b.at || 0));
    for (const rec of all) { try { await register(rec); } catch { /* 손상된 파일은 건너뜀 */ } }
  } catch { /* IndexedDB 사용 불가 */ }
  return customFonts;
}

/** 파일을 폰트로 등록하고 저장. 성공 시 family 반환. */
export async function addCustomFont(file) {
  if (!FONT_EXT.test(file.name)) throw new Error('TTF, OTF, WOFF, WOFF2 파일만 추가할 수 있어요.');
  if (file.size > 30 * 1024 * 1024) throw new Error('30MB 이하의 폰트 파일만 추가할 수 있어요.');
  if (!('FontFace' in window)) throw new Error('이 브라우저는 폰트 추가(FontFace)를 지원하지 않아요.');
  const data = await file.arrayBuffer();
  const id = uid();
  const rec = { id, family: 'UserFont_' + id, name: file.name.replace(FONT_EXT, '').slice(0, 40), data, at: Date.now() };
  try { await register(rec); }
  catch { throw new Error('폰트 파일을 읽을 수 없어요. 손상되었거나 지원하지 않는 형식이에요.'); }
  try { await fontDB.put(rec); }
  catch { throw new Error('폰트는 이번만 쓸 수 있어요. 저장 공간(IndexedDB)을 사용할 수 없어요.'); }
  return rec.family;
}

export async function removeCustomFont(id) {
  const i = customFonts.findIndex(c => c.id === id);
  if (i >= 0) {
    const fam = customFonts[i].family;
    customFonts.splice(i, 1);
    if (document.fonts) for (const f of [...document.fonts]) if (f.family.replace(/"/g, '') === fam) document.fonts.delete(f);
  }
  try { await fontDB.remove(id); } catch { /* 무시 */ }
}
