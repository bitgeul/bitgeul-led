// ===== fonts.js — 구글 폰트 목록·로딩, 사용자 폰트(FontFace + IndexedDB) =====
import { fontDB, uid } from './storage.js';

import { zonesOf } from './storage.js';

/* f: CSS family, n: 표시 이름, t: 분류, q: Google Fonts 축 지정, w: [보통, 굵게] 굵기,
   kb: 오프라인 전체 저장 시 대략 크기(2026-12 Google Fonts woff2 기준 측정값) */
export const FONTS = [
  { f: 'Black Han Sans', n: '검은고딕', t: '한글', w: [400, 700], kb: 236 },
  { f: 'Noto Sans KR', n: '노토 산스', t: '한글', q: ':wght@500;900', w: [500, 900], kb: 3424 },
  { f: 'Do Hyeon', n: '도현', t: '한글', w: [400, 700], kb: 252 },
  { f: 'Jua', n: '주아', t: '한글', w: [400, 700], kb: 581 },
  { f: 'Gugi', n: '구기', t: '한글', w: [400, 700], kb: 260 },
  { f: 'Dongle', n: '동글', t: '한글', q: ':wght@400;700', w: [400, 700], kb: 1267 },
  { f: 'Sunflower', n: '선플라워', t: '한글', q: ':wght@500;700', w: [500, 700], kb: 360 },
  { f: 'Gowun Dodum', n: '고운돋움', t: '한글', w: [400, 700], kb: 1304 },
  { f: 'Nanum Myeongjo', n: '나눔명조', t: '한글', q: ':wght@400;800', w: [400, 800], kb: 2755 },
  { f: 'Song Myung', n: '송명', t: '한글', w: [400, 700], kb: 478 },
  { f: 'Nanum Gothic Coding', n: '나눔고딕코딩', t: '한글', q: ':wght@400;700', w: [400, 700], kb: 2096 },
  { f: 'Nanum Pen Script', n: '나눔펜', t: '손글씨', w: [400, 700], kb: 1280 },
  { f: 'Gaegu', n: '개구', t: '손글씨', q: ':wght@400;700', w: [400, 700], kb: 1131 },
  { f: 'Gamja Flower', n: '감자꽃', t: '손글씨', w: [400, 700], kb: 1026 },
  { f: 'Hi Melody', n: '하이멜로디', t: '손글씨', w: [400, 700], kb: 881 },
  { f: 'Single Day', n: '싱글데이', t: '손글씨', w: [400, 700], kb: 582 },
  { f: 'Poor Story', n: '푸어스토리', t: '손글씨', w: [400, 700], kb: 464 },
  { f: 'Yeon Sung', n: '연성', t: '손글씨', w: [400, 700], kb: 845 },
  { f: 'Stylish', n: '스타일리시', t: '한글', w: [400, 700], kb: 856 },
  { f: 'Dokdo', n: '독도', t: '붓글씨', w: [400, 700], kb: 628 },
  { f: 'East Sea Dokdo', n: '동해독도', t: '붓글씨', w: [400, 700], kb: 1077 },
  { f: 'Bungee', n: 'Bungee', t: '영문', w: [400, 700], kb: 28 },
  { f: 'Bebas Neue', n: 'Bebas Neue', t: '영문', w: [400, 700], kb: 14 },
  { f: 'Orbitron', n: 'Orbitron', t: '영문', q: ':wght@500;900', w: [500, 900], kb: 11 },
  { f: 'Press Start 2P', n: 'Press Start', t: '영문', w: [400, 700], kb: 16 },
  { f: 'VT323', n: 'VT323', t: '영문', w: [400, 700], kb: 17 },
  { f: 'Monoton', n: 'Monoton', t: '영문', w: [400, 700], kb: 24 },
  { f: 'Pacifico', n: 'Pacifico', t: '영문', w: [400, 700], kb: 79 },
  { f: 'system', n: '시스템 기본', t: '기본', w: [400, 800] },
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
export function fontWeight(family, bold) {
  const i = BY_FAMILY.get(family);
  if (i) return bold ? i.w[1] : i.w[0];
  return bold ? 700 : 400;
}
/** 캔버스용 font 문자열. */
export function fontCss(s, px) {
  return `${s.italic ? 'italic ' : ''}${fontWeight(s.font, s.bold)} ${px}px ${fontStack(s.font)}`;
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
  const sample = (text || s.text || '') + '가A0';
  await Promise.all([ensureFontCss(s.font), ensureFontCss('Noto Sans KR')]);
  if (!document.fonts || !document.fonts.load) return;
  const w = fontWeight(s.font, s.bold);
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
