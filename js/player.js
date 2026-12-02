// ===== player.js — 전체 화면 전광판(재생) + 플레이리스트 =====
import { LedRenderer } from './renderer.js';
import { loadBoardFonts } from './fonts.js';
import { store } from './storage.js';

const $ = (id) => document.getElementById(id);
const el = {
  player: $('player'), stage: $('stage'), board: $('board'), dim: $('dim'), hud: $('hud'), flash: $('flash'),
  title: $('hudTitle'), note: $('hudNote'), close: $('hudClose'), play: $('hudPlay'), prev: $('hudPrev'), next: $('hudNext'),
  restart: $('hudRestart'), slower: $('hudSlower'), faster: $('hudFaster'), speed: $('hudSpeed'), bright: $('hudBright'),
  mirror: $('hudMirror'), rotate: $('hudRotate'), theme: $('themeColor'),
};

let renderer = null;
let open = false, items = [], idx = 0, loopAll = true, onClose = null, onSpeed = null;
let hudTimer = 0, cursorTimer = 0, flashTimer = 0, wake = null, wasFullscreen = false;
let rotMode = 'cw';            // cw(90°) | ccw(-90°) | off — 세로 화면일 때만 적용
let orientationLocked = false;
let prefs = store.loadPrefs();
let notes = [];
let hintShownThisSession = false;
let oldTheme = '';

/* ---------- HUD 표시/숨김 ---------- */
function showHud() {
  el.hud.classList.add('show'); el.hud.setAttribute('aria-hidden', 'false');
  armHud();
}
function hideHud() {
  el.hud.classList.remove('show'); el.hud.setAttribute('aria-hidden', 'true');
  clearTimeout(hudTimer);
  if (el.hud.contains(document.activeElement)) document.activeElement.blur();
}
function armHud() { clearTimeout(hudTimer); hudTimer = setTimeout(hideHud, 3000); }
function flash(msg, ms = 2600) {
  el.flash.textContent = msg; el.flash.classList.add('show');
  clearTimeout(flashTimer); flashTimer = setTimeout(() => el.flash.classList.remove('show'), ms);
}
function armCursor() {
  el.player.classList.remove('nocursor');
  clearTimeout(cursorTimer);
  cursorTimer = setTimeout(() => el.player.classList.add('nocursor'), 2000);
}

/* ---------- 화면 방향(가로 고정 실패 시 CSS 회전) ---------- */
function layoutStage() {
  if (!open) return 0;
  const vw = window.innerWidth, vh = window.innerHeight;
  const portrait = vh > vw;
  const rot = portrait && rotMode !== 'off' ? (rotMode === 'ccw' ? -90 : 90) : 0;
  const st = el.stage.style;
  st.width = (rot ? vh : vw) + 'px';
  st.height = (rot ? vw : vh) + 'px';
  st.transform = rot === 90 ? `translateX(${vw}px) rotate(90deg)` : rot === -90 ? `translateY(${vh}px) rotate(-90deg)` : 'none';
  return rot;
}
function cycleRotate() {
  rotMode = rotMode === 'cw' ? 'ccw' : rotMode === 'ccw' ? 'off' : 'cw';
  const portrait = window.innerHeight > window.innerWidth;
  layoutStage();
  if (!portrait) flash('지금은 가로 화면이에요. 휴대폰을 세로로 들었을 때 적용돼요.', 1800);
  else flash(rotMode === 'off' ? '세로 화면으로 보여줘요' : rotMode === 'cw' ? '오른쪽으로 돌려서 보여줘요' : '왼쪽으로 돌려서 보여줘요', 1400);
}

/* ---------- 화면 켜짐 유지 ---------- */
async function acquireWake() {
  if (!prefs.keepAwake || !open) return;
  if (!('wakeLock' in navigator)) { notes.push('이 브라우저는 화면 켜짐 유지를 지원하지 않아요. 휴대폰 설정에서 화면 자동 꺼짐 시간을 늘려 주세요.'); return; }
  try {
    wake = await navigator.wakeLock.request('screen');
    wake.addEventListener('release', () => { wake = null; });
  } catch { notes.push('화면 켜짐 유지를 켜지 못했어요(절전 모드일 수 있어요).'); }
}
function releaseWake() { if (wake) { wake.release().catch(() => {}); wake = null; } }
document.addEventListener('visibilitychange', () => {
  if (!open) return;
  if (document.visibilityState === 'visible') { if (!wake) acquireWake(); renderer && renderer.start(); }
  else renderer && renderer.stop();
});

/* ---------- 항목 표시 ---------- */
function current() { return items[idx]; }
function applyItem() {
  const it = current();
  renderer.setSettings(it.s);
  renderer.resetTime();
  el.speed.textContent = it.s.speed;
  el.title.textContent = items.length > 1 ? `${idx + 1}/${items.length} · ${it.name || ''}` : (it.name || '');
  el.prev.disabled = el.next.disabled = items.length < 2;
}
function step(d) {
  if (items.length < 2) { if (!loopAll && d > 0) close(); else renderer.resetTime(); return; }
  let n = idx + d;
  if (n >= items.length) { if (!loopAll) { close(); return; } n = 0; }
  if (n < 0) n = items.length - 1;
  idx = n; applyItem();
}
function onFrame(r) {
  const it = current();
  if (!it || !it.n) return;
  // 'loop'(횟수): 렌더러의 loops = 모든 칸이 마친 바퀴 수의 최솟값. 내 애니메이션은 시퀀스 한 바퀴 = 1회
  const done = it.mode === 'loop' ? r.loops >= it.n : r.t >= it.n;
  if (done) step(1);
}

function setPlaying(p) {
  renderer.setPlaying(p);
  el.play.innerHTML = `<svg><use href="#i-${p ? 'pause' : 'play'}"/></svg>`;
  el.play.setAttribute('aria-label', p ? '일시정지' : '재생');
}
function setSpeed(d) {
  const it = current();
  const clamp = (n) => Math.min(10, Math.max(1, n));
  const v = clamp(it.s.speed + d);
  // 칸 나누기: 모든 칸의 속도를 같이 올리고 내린다(내 애니메이션은 단계별 속도를 쓴다)
  it.s = { ...it.s, speed: v, zones: (it.s.zones || []).map(z => ({ ...z, speed: clamp(z.speed + d) })) };
  renderer.setSettings(it.s);
  el.speed.textContent = v;
  if (items.length === 1 && onSpeed) onSpeed(it.s);
}
function setBright(v) {
  el.bright.value = v;
  el.bright.style.setProperty('--p', ((v - 10) / 90 * 100) + '%');
  el.dim.style.opacity = String(1 - v / 100);
}
function setMirror(m) {
  prefs.mirror = m;
  el.board.classList.toggle('mirror', m);
  el.mirror.setAttribute('aria-pressed', String(m));
  store.savePrefs({ ...store.loadPrefs(), mirror: m });
}

/* ---------- 열기/닫기 ---------- */
/**
 * @param {{items:Array<{s:object,name?:string,mode?:'sec'|'loop',n?:number}>, loop?:boolean, onClose?:Function, onSpeed?:Function}} opt
 * 반드시 사용자 탭(클릭) 이벤트 안에서 호출해야 전체 화면이 된다.
 */
export function openPlayer(opt) {
  if (open || !opt.items || !opt.items.length) return;
  prefs = store.loadPrefs();
  items = opt.items.map(i => ({ ...i, s: { ...i.s } }));
  idx = 0; loopAll = opt.loop !== false; onClose = opt.onClose || null; onSpeed = opt.onSpeed || null;
  notes = []; rotMode = prefs.lockLandscape ? 'cw' : 'off'; orientationLocked = false;
  open = true;

  // 1) 전체 화면 — 탭 이벤트 안에서 동기적으로 요청
  const root = document.documentElement;
  let fsP = null;
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  if (root.requestFullscreen) fsP = root.requestFullscreen({ navigationUI: 'hide' }).catch(() => null);
  else if (root.webkitRequestFullscreen) { try { root.webkitRequestFullscreen(); } catch { /* 무시 */ } }
  else if (!standalone) notes.push('이 브라우저는 전체 화면을 지원하지 않아요. 홈 화면에 앱을 추가해서 열면 화면 전체로 보여요.');

  // 2) 앱 UI 숨기고 검정 화면
  document.documentElement.classList.add('playing');
  document.body.classList.add('playing');
  oldTheme = el.theme.content; el.theme.content = '#000000';
  el.player.hidden = false;
  hideHud(); armCursor();
  setBright(prefs.brightness);
  setMirror(!!prefs.mirror);
  history.pushState({ player: true }, '');

  if (!renderer) {
    renderer = new LedRenderer(el.board, { maxDpr: 2 });
    renderer.onFrame = onFrame;
  }
  renderer.setPrefs({ grid: prefs.grid });
  layoutStage();
  applyItem();
  setPlaying(true);
  renderer.start();

  // 3) 글꼴 준비 후 다시 그리기 (재생은 바로 시작)
  Promise.all(items.map(i => loadBoardFonts(i.s))).then(() => renderer && renderer.invalidate());

  // 4) 가로 고정·화면 켜짐 → 안 되면 안내를 잠깐만 보여준다
  (async () => {
    if (fsP) { const r = await fsP; wasFullscreen = !!document.fullscreenElement; if (r === null && !document.fullscreenElement && !standalone) notes.push('전체 화면으로 바꾸지 못했어요.'); }
    if (prefs.lockLandscape) {
      try {
        if (screen.orientation && screen.orientation.lock) { await screen.orientation.lock('landscape'); orientationLocked = true; }
        else throw new Error('no-lock');
      } catch { /* 지원 안 됨 → CSS 회전 사용 */ }
    }
    await acquireWake();
    if (!open) return;
    layoutStage();
    const portrait = window.innerHeight > window.innerWidth;
    if (prefs.lockLandscape && !orientationLocked && portrait) notes.unshift('이 기기는 가로 고정을 지원하지 않아 화면을 돌려서 보여줘요. 휴대폰을 옆으로 눕혀 보세요.');
    el.note.textContent = notes.join(' ');
    // 재생 화면에는 글자와 배경만 보여야 하므로 안내는 자동으로 띄우지 않고, 화면을 탭했을 때 조작 메뉴 안에만 보여준다.
  })();
}

export function close(fromPop = false) {
  if (!open) return;
  open = false;
  hideHud(); clearTimeout(cursorTimer);
  el.flash.classList.remove('show');
  renderer.stop();
  releaseWake();
  try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch { /* 무시 */ }
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
  el.player.hidden = true;
  document.documentElement.classList.remove('playing');
  document.body.classList.remove('playing');
  el.theme.content = oldTheme || '#0a0b0f';
  wasFullscreen = false;
  if (!fromPop && history.state && history.state.player) history.back();
  if (onClose) onClose();
}
export const isOpen = () => open;

/* ---------- 이벤트 ---------- */
let downAt = null;
el.stage.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; armCursor(); });
el.stage.addEventListener('pointermove', armCursor);
el.stage.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12;
  downAt = null;
  if (moved) return;
  const onControl = e.target.closest('.hud-group, .hud-btn, input');
  if (onControl) { armHud(); return; }
  if (el.hud.classList.contains('show')) hideHud(); else showHud();
});
el.hud.addEventListener('input', armHud);
el.close.addEventListener('click', () => close());
el.play.addEventListener('click', () => setPlaying(!renderer.playing));
el.prev.addEventListener('click', () => step(-1));
el.next.addEventListener('click', () => step(1));
el.restart.addEventListener('click', () => renderer.resetTime());
el.slower.addEventListener('click', () => setSpeed(-1));
el.faster.addEventListener('click', () => setSpeed(1));
el.bright.addEventListener('input', () => setBright(Number(el.bright.value)));
el.mirror.addEventListener('click', () => setMirror(!prefs.mirror));
el.rotate.addEventListener('click', cycleRotate);

window.addEventListener('resize', () => { if (open) layoutStage(); });
if (screen.orientation) screen.orientation.addEventListener?.('change', () => { if (open) setTimeout(layoutStage, 60); });
window.addEventListener('popstate', () => { if (open) close(true); });
document.addEventListener('fullscreenchange', () => {
  if (!open) return;
  if (document.fullscreenElement) { wasFullscreen = true; setTimeout(layoutStage, 60); }
  else if (wasFullscreen) close();
});
document.addEventListener('keydown', (e) => {
  if (!open) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); }
  else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); setPlaying(!renderer.playing); }
  else if (e.key === 'ArrowUp' || e.key === '+') setSpeed(1);
  else if (e.key === 'ArrowDown' || e.key === '-') setSpeed(-1);
  else if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'm' || e.key === 'M') setMirror(!prefs.mirror);
});
