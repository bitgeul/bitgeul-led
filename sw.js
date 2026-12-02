// ===== sw.js — 오프라인 캐시 =====
// 같은 github.io 주소에 다른 앱(폰 브릿지 등)이 있으므로 캐시 정리는 'bitgeul-'로 시작하는 것만.
// 앱 파일: 설치 시 미리 저장(precache), 이후 캐시 우선 + 백그라운드 갱신.
// 페이지 이동: 네트워크 우선(4초 안에 응답 없으면 캐시) → 새 버전이 다음 실행에 반영.
// Google Fonts: CSS·글꼴 파일 모두 캐시 우선(한 번 저장한 CSS와 그 안의 조각 주소가 어긋나지 않게).
const VERSION = 'bitgeul-v1.2.0';
const APP_CACHE = VERSION + '-app';
const FONT_CACHE = 'bitgeul-fonts-v1';

// tools/check-precache.mjs가 이 목록과 실제 파일을 비교한다(새 파일을 추가하면 여기에도 넣기)
const APP_FILES = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './js/app.js',
  './js/ui.js',
  './js/storage.js',
  './js/fonts.js',
  './js/effects.js',
  './js/renderer.js',
  './js/player.js',
  './js/templates.js',
  './js/export.js',
  './js/defaults.js',
  './js/sequence.js',
  './js/offline.js',
  './js/builder.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE)
    .then(c => c.addAll(APP_FILES.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bitgeul-') && k !== APP_CACHE && k !== FONT_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 설정 화면의 '오프라인 준비'가 앱 파일 저장 상태를 묻는다
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'status' || !e.ports || !e.ports[0]) return;
  e.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    const keys = new Set((await cache.keys()).map(r => r.url));
    const missing = APP_FILES.filter(f => !keys.has(new URL(f, self.registration.scope).href));
    e.ports[0].postMessage({ version: VERSION, total: APP_FILES.length, have: APP_FILES.length - missing.length, missing });
  })());
});

async function staleWhileRevalidate(cacheName, req, fresh = false) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  // fresh=true: HTTP 캐시를 건너뛰고 서버에 확인(304면 가벼움) → 업데이트가 다음 실행에 바로 반영
  const net = fetch(fresh ? new Request(req, { cache: 'no-cache' }) : req).then(res => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  return hit || (await net) || Response.error();
}
async function cacheFirst(cacheName, req) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  } catch { return Response.error(); }
}
const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(FONT_CACHE, req)); return; }
  if (url.origin !== self.location.origin) return;

  // 페이지 이동(공유 링크 #s=… 포함)은 index.html로
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const cached = async () => (await cache.match('./index.html')) || (await cache.match('./'));
      try {
        // navigate 요청은 init과 함께 쓸 수 없어 URL로 다시 요청. 느린 망이면 4초 뒤 저장본으로.
        const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
        const res = await ((await cached()) ? Promise.race([net, timeout(4000)]) : net);
        if (res && res.ok) { cache.put('./index.html', res.clone()); return res; }
        return (await cached()) || res;
      } catch {
        return (await cached()) || Response.error();
      }
    })());
    return;
  }
  e.respondWith(staleWhileRevalidate(APP_CACHE, req, true));
});
