// ===== export.js — 공유 링크, PNG/동영상 저장, 다운로드·공유 도우미 =====
import { diffFromDefaults, normalize } from './storage.js';

/* ---------- base64url ---------- */
function b64u(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(str) {
  const b = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/* ---------- 공유 링크: 설정 → URL 해시 ---------- */
export async function encodeShare(s) {
  const bytes = new TextEncoder().encode(JSON.stringify(diffFromDefaults(s)));
  if ('CompressionStream' in window) {
    try { return 'z' + b64u(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch { /* 아래로 */ }
  }
  return 'j' + b64u(bytes);
}
export async function decodeShare(code) {
  const kind = code[0];
  let bytes = unb64u(code.slice(1));
  if (kind === 'z') {
    if (!('DecompressionStream' in window)) throw new Error('이 브라우저는 압축된 공유 링크를 열 수 없어요.');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  } else if (kind !== 'j') throw new Error('잘못된 공유 링크예요.');
  return normalize(JSON.parse(new TextDecoder().decode(bytes)));
}
export function shareUrl(code) {
  return location.href.split('#')[0] + '#s=' + code;
}

/* ---------- 파일 저장·공유 ---------- */
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function canShareFile(blob, name) {
  try { return !!(navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] })); }
  catch { return false; }
}
export async function shareFile(blob, name) {
  await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: '빛글 전광판' });
}

/* ---------- 동영상 녹화 ---------- */
export function recordSupport() {
  if (!('MediaRecorder' in window)) return { ok: false, why: '이 브라우저는 동영상 녹화(MediaRecorder)를 지원하지 않아요. 안드로이드 크롬 최신 버전에서 시도해 주세요.' };
  if (!HTMLCanvasElement.prototype.captureStream) return { ok: false, why: '이 브라우저는 캔버스 녹화(captureStream)를 지원하지 않아요.' };
  return { ok: true, mime: pickVideoMime() };
}
export function pickVideoMime() {
  const list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  try { return list.find(m => MediaRecorder.isTypeSupported(m)) || ''; } catch { return ''; }
}
/**
 * renderer의 캔버스를 seconds초 동안 녹화한다.
 * @returns {Promise<Blob>}
 */
export async function recordCanvas(renderer, seconds, onProgress, signal) {
  const stream = renderer.canvas.captureStream(30);
  const mime = pickVideoMime();
  let rec;
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined); }
  catch { rec = new MediaRecorder(stream); }
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(res => { rec.onstop = res; });
  renderer.resetTime(); renderer.setPlaying(true); renderer.start();
  rec.start(250);
  const t0 = performance.now();
  await new Promise(res => {
    const iv = setInterval(() => {
      const p = (performance.now() - t0) / 1000 / seconds;
      onProgress && onProgress(Math.min(1, p));
      if (p >= 1 || (signal && signal.cancelled)) { clearInterval(iv); res(); }
    }, 100);
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach(t => t.stop());
  renderer.stop();
  if (signal && signal.cancelled) return null;
  const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
  return new Blob(chunks, { type });
}
export const videoExt = (blob) => (blob.type.includes('mp4') ? 'mp4' : 'webm');
