// ===== sw.js — 오프라인 캐시 =====
// 앱 파일: 설치 시 미리 저장(precache), 이후 캐시 우선 + 백그라운드 갱신.
// Google Fonts: CSS는 stale-while-revalidate, 글꼴 파일(gstatic)은 캐시 우선.
const VERSION = 'bitgeul-v1.1.1';
const APP_CACHE = VERSION + '-app';
const FONT_CACHE = 'bitgeul-fonts-v1';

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
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  } catch { return Response.error(); }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com') { e.respondWith(staleWhileRevalidate(FONT_CACHE, req)); return; }
  if (url.hostname === 'fonts.gstatic.com') { e.respondWith(cacheFirst(FONT_CACHE, req)); return; }
  if (url.origin !== self.location.origin) return;

  // 페이지 이동(공유 링크 #s=… 포함)은 index.html로
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      try {
        const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }); // navigate 요청은 init과 함께 쓸 수 없어 URL로 다시 요청
        if (res && res.ok) cache.put('./index.html', res.clone());
        return res;
      } catch {
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }
  e.respondWith(staleWhileRevalidate(APP_CACHE, req, true));
});
