// ===== offline.js — 오프라인 준비: 글꼴 전체 저장(모든 한글 조각), 앱 파일 상태, 저장소 보호 =====
// Google Fonts는 입력한 글자가 들어 있는 조각(unicode-range)만 내려받는다. 그래서 인터넷 없이
// 새 글자를 치면 글꼴이 비어 보일 수 있다. 여기서는 글꼴 CSS의 url(...)을 모두 찾아
// 서비스 워커와 같은 캐시(bitgeul-fonts-v1)에 전부 넣어 둔다.
// v1.3: 글자 굵기 조절을 위해 글꼴마다 실제로 있는 굵기를 모두 요청한다(fonts.js q). CSS 주소가 바뀌므로
// 새 주소로 전체 저장을 마치면 예전 주소의 CSS와 새 CSS가 쓰지 않는 조각만 지운다(이 앱 글꼴 캐시 안에서만).
import { FONTS, fontCssUrl } from './fonts.js';

export const FONT_CACHE = 'bitgeul-fonts-v1';
const hasCaches = () => typeof caches !== 'undefined';
const parseUrls = (css) => [...new Set([...css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map(m => m[2]).filter(u => /^https:\/\//.test(u)))];

/** 글꼴 캐시에 들어 있는 주소 집합 */
async function cachedSet(cache) { return new Set((await cache.keys()).map(r => r.url)); }

/**
 * 글꼴 하나의 저장 상태.
 * @returns {Promise<{state:'full'|'partial'|'none', have:number, total:number}>}
 */
export async function fontStatus(family, ctx) {
  const url = fontCssUrl(family);
  if (!url || !hasCaches()) return { state: 'none', have: 0, total: 0 };
  const cache = ctx ? ctx.cache : await caches.open(FONT_CACHE);
  const keys = ctx ? ctx.keys : await cachedSet(cache);
  if (!keys.has(url)) return { state: 'none', have: 0, total: 0 };
  const res = await cache.match(url, { ignoreVary: true });
  if (!res) return { state: 'none', have: 0, total: 0 };
  const urls = parseUrls(await res.text());
  const have = urls.filter(u => keys.has(u)).length;
  return { state: urls.length && have === urls.length ? 'full' : have ? 'partial' : 'none', have, total: urls.length };
}
/** 여러 글꼴 상태를 한 번에(캐시 목록은 한 번만 읽는다) */
export async function fontStatuses(families) {
  const out = {};
  if (!hasCaches()) { families.forEach(f => { out[f] = { state: 'none', have: 0, total: 0 }; }); return out; }
  const cache = await caches.open(FONT_CACHE), keys = await cachedSet(cache);
  for (const f of families) out[f] = await fontStatus(f, { cache, keys });
  return out;
}

/**
 * 글꼴 하나를 전체 저장. onProgress(done, total, bytes). signal: AbortSignal
 * 이미 저장된 조각은 건너뛴다.
 */
export async function downloadFont(family, { onProgress, signal, low = false } = {}) {
  const url = fontCssUrl(family);
  if (!url) return { total: 0, bytes: 0 };
  if (!hasCaches()) throw new Error('이 브라우저는 오프라인 저장(Cache Storage)을 지원하지 않아요.');
  const cache = await caches.open(FONT_CACHE);
  const opt = { mode: 'cors', credentials: 'omit', signal, ...(low ? { priority: 'low' } : {}) };
  let css = await cache.match(url, { ignoreVary: true });
  if (!css) {
    const res = await fetch(url, opt);
    if (!res.ok) throw new Error(`글꼴 정보를 받지 못했어요(${res.status})`);
    await cache.put(url, res.clone());
    css = res;
  }
  const urls = parseUrls(await css.text());
  const keys = await cachedSet(cache);
  const todo = urls.filter(u => !keys.has(u));
  let done = urls.length - todo.length, bytes = 0, i = 0;
  onProgress && onProgress(done, urls.length, bytes);
  const worker = async () => {
    while (i < todo.length) {
      if (signal && signal.aborted) throw new DOMException('취소', 'AbortError');
      const u = todo[i++];
      const res = await fetch(u, opt);
      if (!res.ok) throw new Error(`글꼴 파일을 받지 못했어요(${res.status})`);
      const buf = await res.clone().arrayBuffer();
      bytes += buf.byteLength;
      await cache.put(u, res);
      done++;
      onProgress && onProgress(done, urls.length, bytes);
    }
  };
  await Promise.all(Array.from({ length: low ? 2 : 4 }, worker));
  try { await pruneStale(family, cache); } catch { /* 정리 실패는 무시(다음 저장 때 다시) */ }
  return { total: urls.length, bytes };
}

const CSS_HOST = 'https://fonts.googleapis.com/css2?';
/** 같은 글꼴의 예전 CSS 주소(굵기 목록이 달랐던 것)와 그 CSS만 쓰던 조각 파일을 지운다. */
async function pruneStale(family, cache) {
  const url = fontCssUrl(family), fam = 'family=' + family.replace(/ /g, '+');
  const reqs = await cache.keys();
  const isCss = (u) => u.startsWith(CSS_HOST);
  const stale = reqs.filter(r => isCss(r.url) && r.url !== url && (r.url.includes(fam + ':') || r.url.includes(fam + '&')));
  if (!stale.length) return;
  const keep = new Set();
  for (const r of reqs) {
    if (!isCss(r.url) || stale.includes(r)) continue;
    const res = await cache.match(r, { ignoreVary: true });
    if (res) parseUrls(await res.text()).forEach(u => keep.add(u));
  }
  if (!keep.size) return;   // 새 CSS를 아직 못 읽었으면 지우지 않는다
  for (const r of stale) {
    const res = await cache.match(r, { ignoreVary: true });
    const urls = res ? parseUrls(await res.text()) : [];
    for (const u of urls) if (!keep.has(u)) await cache.delete(u);
    await cache.delete(r);
  }
}

/* ---------- 작업 줄(한 번에 하나씩) ---------- */
let job = null;               // {family, ctrl, done, total}
const listeners = new Set();
export const onJob = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(job); } catch { /* 무시 */ } });
export const currentJob = () => job;
let chain = Promise.resolve();

/** 글꼴 목록을 차례로 저장. 반환: {ok:[], failed:[], cancelled} */
export function queueFonts(families, { low = false, label = '' } = {}) {
  const ctrl = new AbortController();
  const run = async () => {
    const result = { ok: [], failed: [], cancelled: false };
    for (let k = 0; k < families.length; k++) {
      const f = families[k];
      if (ctrl.signal.aborted) { result.cancelled = true; break; }
      job = { family: f, ctrl, done: 0, total: 0, index: k, count: families.length, label, low };
      emit();
      try {
        await downloadFont(f, { signal: ctrl.signal, low, onProgress: (d, t) => { job.done = d; job.total = t; emit(); } });
        result.ok.push(f);
      } catch (e) {
        if (e && e.name === 'AbortError') { result.cancelled = true; break; }
        result.failed.push(f);
      }
    }
    job = null; emit();
    return result;
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  p.cancel = () => ctrl.abort();
  return p;
}
export function cancelJobs() { if (job) job.ctrl.abort(); }

/** 인터넷이 될 때 기본 글꼴·지금 쓰는 글꼴을 조용히 전체 저장(데이터 절약 모드면 안 함) */
let autoTimer = 0;
const autoDone = new Set();
export function autoCacheFonts(families) {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(async () => {
    if (!hasCaches() || !navigator.onLine) return;
    if (navigator.connection && navigator.connection.saveData) return;
    const want = [...new Set(families)].filter(f => fontCssUrl(f) && !autoDone.has(f));
    if (!want.length) return;
    const st = await fontStatuses(want);
    const todo = want.filter(f => st[f].state !== 'full');
    want.forEach(f => autoDone.add(f));
    if (todo.length) queueFonts(todo, { low: true, label: 'auto' });
  }, 4000);
}

export const allFontFamilies = () => FONTS.filter(f => f.f !== 'system').map(f => f.f);
export const totalFontMB = () => FONTS.reduce((a, f) => a + (f.kb || 0), 0) / 1024;

/* ---------- 앱 파일(서비스 워커) 상태 ---------- */
export function swStatus() {
  return new Promise((resolve) => {
    const c = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!c) { resolve(null); return; }
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 3000);
    ch.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data); };
    c.postMessage({ type: 'status' }, [ch.port2]);
  });
}

/* ---------- 저장소 ---------- */
export async function storageInfo() {
  const out = { usage: null, quota: null, persisted: null };
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); out.usage = e.usage; out.quota = e.quota; } } catch { /* 무시 */ }
  try { if (navigator.storage && navigator.storage.persisted) out.persisted = await navigator.storage.persisted(); } catch { /* 무시 */ }
  return out;
}
/** 브라우저에게 '이 앱 데이터는 지우지 말아 달라'고 요청. true/false/null(지원 안 함) */
export async function requestPersist() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch { /* 무시 */ }
  return null;
}
export const fmtMB = (b) => b == null ? '?' : b >= 1024 * 1024 * 1024 ? (b / 1024 / 1024 / 1024).toFixed(1) + 'GB' : (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0) + 'MB';
