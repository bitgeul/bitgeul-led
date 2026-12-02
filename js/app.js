// ===== app.js — 화면 전환, 편집기 바인딩, 템플릿, 보관함, 플레이리스트, 설정 =====
import { DEFAULTS, normalize, store, uid, pushHistory, fontDB, effectiveDefaults, LAYOUTS, ZONE_KEYS, isZoneKey, pickZone, zoneCount, zonesOf, UD_KEYS, APP_VERSION } from './storage.js';
import { DEFAULT_GROUPS, managerGroups, KEY_LABEL, PALETTE_LABEL, valueText, isColorKey } from './defaults.js';
import { FONTS, customFonts, fontLabel, fontStack, weightCssInfo, weightName, fontInfo, loadBoardFonts, boardFamilies, loadAllFontCss, initCustomFonts, addCustomFont, removeCustomFont } from './fonts.js';
import { BUILTIN_SEQS, STEP_TYPES } from './sequence.js';
import { openBuilder } from './builder.js';
import { fontStatuses, queueFonts, cancelJobs, onJob, autoCacheFonts, allFontFamilies, totalFontMB, swStatus, storageInfo, requestPersist, fmtMB } from './offline.js';
import { LedRenderer, invalidateAll } from './renderer.js';
import { PALETTES } from './effects.js';
import { TEMPLATES } from './templates.js';
import { openPlayer, isOpen } from './player.js';
import { encodeShare, decodeShare, shareUrl, downloadBlob, canShareFile, shareFile, recordSupport, recordCanvas, videoExt } from './export.js';
import { $, $$, h, icon, toast, openSheet, closeSheet, askText, confirmSheet, infoSheet, menuSheet } from './ui.js';

/* ---------- 상태 ---------- */
let state = ensureZones(store.loadSettings());
let prefs = store.loadPrefs();
let tab = 'edit';
let libTab = 'saved';
let az = 0;   // 편집 중인 칸(0 = 첫째 칸 = 맨 위 필드)

/** 지금 편집 중인 칸의 설정(보드 공용 설정 포함). 편집기의 모든 컨트롤이 이 값을 보여 준다. */
function zv() {
  if (az > 0 && state.zones[az - 1] && zoneCount(state) > az) return { ...state, ...state.zones[az - 1] };
  return state;
}
const zoneName = (i = az, s = state) => (LAYOUTS[s.layout] || LAYOUTS.single).names[i] || `${i + 1}번 칸`;
/** 새 칸 = 내 기본값의 칸 설정 + 자리 이름 문구 */
function newZone(i, layout) {
  return { ...pickZone(effectiveDefaults()), anim: null, mode: 'text', text: LAYOUTS[layout].names[i] || `${i + 1}번 칸` };
}
/** 레이아웃에 필요한 칸 수만큼 zones를 채운다 */
function ensureZones(s) {
  const n = zoneCount(s);
  if (s.zones.length >= n - 1) return s;
  const zones = s.zones.slice();
  while (zones.length < n - 1) zones.push(newZone(zones.length + 1, s.layout));
  return normalize({ ...s, zones });
}

/* 보드 비율 = 이 휴대폰을 가로로 눕혔을 때 비율 → 미리보기가 실제 재생 화면과 같다 */
const ASPECT = (() => {
  const a = Math.max(screen.width, screen.height) / Math.max(1, Math.min(screen.width, screen.height));
  return Math.min(2.4, Math.max(1.6, a || 2.16));
})();
document.documentElement.style.setProperty('--board-aspect', ASPECT.toFixed(3));

const MOTION_LABEL = { left: '← 왼쪽', right: '→ 오른쪽', up: '↑ 위로', down: '↓ 아래로', static: '정지', bounce: '왕복', slide: '슬라이드' };
const EMOJIS = ['❤️', '💖', '✨', '🎉', '👏', '🔥', '⭐', '😍', '🙏', '🎂', '💍', '🚕', '✈️', '👍', '💪', '😂', '🌈', '🎵', '🍀', '💯', '🥳', '😭', '🫶', '⚡'];
const COLORS = ['#ff3030', '#ff6a00', '#ffb000', '#ffe600', '#b6ff00', '#39ff14', '#00ff9c', '#00e5ff',
  '#2f8bff', '#3d5afe', '#8a2be2', '#c026ff', '#ff2d95', '#ff7ab6', '#ffd1dc', '#fff1b8',
  '#ffffff', '#c8c8c8', '#8c8c8c', '#4a4a4a', '#7a0000', '#003a7a', '#004d1a', '#000000'];
const BG_COLORS = ['#000000', '#16001f', '#001a33', '#001f0d', '#2a0010', '#1f1400', '#222222', '#ffffff', '#ff3030', '#ffe600', '#00e5ff', '#ff2d95', '#2f8bff', '#39ff14'];

const zoneTitle = (s) => s.mode === 'clock' ? '시계' : s.mode === 'countdown' ? `카운트다운 ${s.countdownMin}분${s.countdownSec ? ' ' + s.countdownSec + '초' : ''}` :
  (s.text.split('\n')[0].trim().slice(0, 24) || '빈 문구');
const titleOf = (s) => zonesOf(s).map(zoneTitle).join(' / ').slice(0, 40);
const subOf = (s, at) => [zoneCount(s) > 1 ? `${LAYOUTS[s.layout].name} ${zoneCount(s)}칸` : '', fontLabel(s.font), s.anim ? '🎬 ' + s.anim.name : MOTION_LABEL[s.motion],
  at ? new Date(at).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' }) : ''].filter(Boolean).join(' · ');
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/* ---------- 미리보기 ---------- */
const preview = new LedRenderer($('#preview'), { maxDpr: 2 });
preview.setPrefs({ grid: prefs.grid });
preview.setSettings(state);
preview.setHighlight(zoneCount(state) > 1 ? az : -1);
const previewBox = $('#previewBox');
function syncPreviewActive() {
  if (tab === 'edit' && !isOpen() && document.visibilityState === 'visible') preview.start(); else preview.stop();
}
function togglePreviewPause() {
  preview.setPlaying(!preview.playing);
  previewBox.classList.toggle('paused', !preview.playing);
}
previewBox.addEventListener('click', (e) => {
  // 칸이 여러 개면 다른 칸을 누를 때 그 칸을 고르고, 지금 칸을 누르면 일시정지/재생
  if (zoneCount(state) > 1) {
    const i = preview.zoneAt(e.clientX, e.clientY);
    if (i !== az) { selectZone(i); toast(`‘${zoneName(i)}’을(를) 편집해요`, 1400); return; }
  }
  togglePreviewPause();
});
previewBox.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); togglePreviewPause(); } });
new ResizeObserver(([e]) => document.documentElement.style.setProperty('--preview-h', Math.round(e.contentRect.height + 12) + 'px')).observe($('.preview-sticky'));

/* ---------- 상태 변경 ---------- */
let saveTimer = 0, fontTimer = 0;
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.saveSettings(state), 300); }
/** 오프라인 대비: 한글 없는 영문 글꼴은 노토 산스로 한글을 그리므로 함께 저장 */
function neededFamilies(s) {
  const fams = boardFamilies(s);
  if (zonesOf(s).some(z => (fontInfo(z.font) || {}).t === '영문' || /^UserFont_/.test(z.font))) fams.push('Noto Sans KR');
  return [...new Set(fams)];
}
function scheduleFontLoad() {
  clearTimeout(fontTimer);
  fontTimer = setTimeout(() => {
    loadBoardFonts(state).then(invalidateAll);
    autoCacheFonts(['Black Han Sans', ...neededFamilies(state)]);
  }, 200);
}
/** 새 보드 설정을 적용(저장·미리보기·화면 갱신) */
function commit(next, { reset = false, force = false } = {}) {
  const prevV = zv();
  state = normalize(next);
  if (az >= zoneCount(state)) az = 0;
  scheduleSave();
  preview.setSettings(state);
  preview.setHighlight(zoneCount(state) > 1 ? az : -1);
  if (reset) preview.resetTime();
  const cur = zv();
  if (force || ['font', 'weight', 'italic', 'text', 'mode', 'countdownEnd', 'layout'].some(k => prevV[k] !== cur[k])) scheduleFontLoad();
  if (force || ['gradA', 'gradB', 'gradC'].some(k => prevV[k] !== cur[k])) buildSwatches();
  if (force || prevV.weight !== cur.weight || prevV.font !== cur.font) renderFontGrid();
  refresh(force);
}
/** 편집 값 바꾸기: 칸 설정은 지금 칸으로, 보드 설정(배경·LED·칸 나누기)은 보드 전체로 */
function set(patch) {
  const next = { ...state, zones: state.zones.map(z => ({ ...z })) };
  if (az > 0 && next.zones[az - 1]) {
    for (const [k, v] of Object.entries(patch)) {
      if (isZoneKey(k)) next.zones[az - 1][k] = v; else next[k] = v;
    }
  } else Object.assign(next, patch);
  commit(next);
}
function setAll(s) {
  az = 0;
  commit(ensureZones(normalize(s)), { reset: true, force: true });
}
function selectZone(i) {
  az = Math.max(0, Math.min(zoneCount(state) - 1, i));
  preview.setHighlight(zoneCount(state) > 1 ? az : -1);
  buildSwatches(); renderFontGrid(); refresh(true);
}
function setLayout(l) {
  if (!LAYOUTS[l] || l === state.layout) return;
  const L = LAYOUTS[l];
  // 칸이 작아지면 글자가 뭉개지므로 해상도(세로 점 수)를 필요한 만큼만 올린다(내리지는 않음)
  const minRows = L.n === 1 ? 0 : L.n === 2 ? 40 : 48;
  const rows = Math.max(state.rows, minRows), bumped = rows > state.rows;
  const next = ensureZones(normalize({ ...state, layout: l, rows, ratio1: L.r1 ? L.r1[1] : 50, ratio2: L.r2 ? L.r2[1] : 50 }));
  if (az >= L.n) az = 0;
  commit(next, { force: true });
  if (L.n > 1) toast(`${L.name} ${L.n}칸으로 나눴어요${bumped ? `(또렷하게 LED ${rows}줄로)` : ''}. 칸 버튼으로 칸마다 따로 편집해요`);
}

/* ---------- 바인딩: data-* 속성 ↔ 상태 ---------- */
const PCT = new Set(['size', 'letterSpacing', 'lineHeight', 'effectStrength', 'effectSpeed', 'colorSpeed', 'particleAmount', 'gap', 'glow', 'bgDotLevel', 'outlineWidth', 'shadowBlur', 'shadowOffset', 'ratio1', 'ratio2']);
function fmt(k, v) {
  if (PCT.has(k)) return v + '%';
  if (k === 'gradAngle' || k === 'bgAngle') return v + '°';
  if (k === 'blinkRate') return v + '회/초';
  if (k === 'rows') return v + '줄';
  if (k === 'weight') return weightName(v);
  return String(v);
}
function rangeFill(el) {
  const min = Number(el.min || 0), max = Number(el.max || 100);
  el.style.setProperty('--p', ((Number(el.value) - min) / (max - min) * 100) + '%');
}
function evalShow(expr, V = zv()) {
  return expr.split('&').every(part => {
    const m = part.match(/^(!?)(\w+)(?:(!?=)(.+))?$/);
    if (!m) return true;
    const [, neg, key, op, vals] = m, v = V[key];
    if (!op) return neg ? !v : !!v;
    const hit = vals.split('|').includes(String(v));
    return op === '=' ? hit : !hit;
  });
}
const ta = $('#textInput');
function refresh(force = false) {
  const V = zv();
  for (const el of $$('[data-bind]')) {
    const k = el.dataset.bind, v = V[k];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (force || document.activeElement !== el || el.type === 'range') el.value = v;
    if (el.type === 'range') rangeFill(el);
  }
  for (const el of $$('[data-out]')) el.textContent = fmt(el.dataset.out, V[el.dataset.out]);
  for (const seg of $$('[data-seg]')) {
    const k = seg.dataset.seg;
    for (const b of seg.querySelectorAll('[data-val]')) { const on = String(V[k]) === b.dataset.val; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }
  for (const el of $$('[data-switch]')) el.setAttribute('aria-checked', String(!!V[el.dataset.switch]));
  for (const el of $$('[data-swatch]')) el.style.background = V[el.dataset.swatch];
  for (const el of $$('[data-motion-quick]')) { const on = !V.anim && V.motion === el.dataset.motionQuick; el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); }
  for (const box of $$('[data-swatches]')) { const v = V[box.dataset.swatches]; for (const b of box.querySelectorAll('[data-c]')) b.classList.toggle('on', b.dataset.c === v); }
  for (const el of $$('[data-show]')) el.classList.toggle('is-hidden', !evalShow(el.dataset.show, V));
  for (const el of $$('[data-dim]')) el.classList.toggle('is-dim', evalShow(el.dataset.dim, V));
  for (const el of $$('.font-card[data-font]')) el.classList.toggle('on', el.dataset.font === V.font);
  for (const el of $$('[data-layout]')) { const on = state.layout === el.dataset.layout; el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); }
  if (force || document.activeElement !== ta) { if (ta.value !== V.text) ta.value = V.text; }
  $('#charCount').textContent = `${[...V.text].length}/500`;
  renderZoneUI(V);
  renderAnimList(V);
}

/* ---------- 칸 나누기 UI ---------- */
function zoneDot(z) {
  if (z.colorMode === 'solid') return { background: z.color };
  if (z.colorMode === 'gradient') return { background: `linear-gradient(90deg, ${z.gradA}, ${z.gradB})` };
  return { background: 'conic-gradient(#ff3030, #ffe600, #39ff14, #00e5ff, #c026ff, #ff3030)' };
}
let zoneSig = '';
function renderZoneUI(V) {
  const n = zoneCount(state), L = LAYOUTS[state.layout] || LAYOUTS.single;
  const box = $('#zoneChips');
  box.hidden = n < 2;
  const zs = zonesOf(state);
  const sig = [state.layout, az, ...zs.map(z => z.colorMode + z.color + z.gradA + z.gradB + z.mode + (z.anim ? 1 : 0))].join('|');
  if (sig !== zoneSig) {
    zoneSig = sig;
    box.replaceChildren(...(n < 2 ? [] : zs.map((z, i) => h('button', {
      type: 'button', role: 'tab', class: 'zchip' + (i === az ? ' on' : ''), 'aria-selected': String(i === az), 'aria-label': `${L.names[i]} 편집`,
      onclick: () => selectZone(i),
    }, h('i', { class: 'zdot', style: zoneDot(z) }), h('span', {}, L.names[i]),
      z.mode === 'clock' ? icon('clock', 'zico') : z.anim ? icon('film', 'zico') : null))));
  }
  if (L.r1) $('#r1Label').textContent = L.r1[0];
  if (L.r2) $('#r2Label').textContent = L.r2[0];
  const note = $('#zoneNote');
  note.hidden = n < 2;
  if (n > 1) note.textContent = `‘${zoneName()}’ 칸을 편집 중이에요 · 배경·LED·칸 크기는 모든 칸이 같이 써요`;
}

// 클릭 위임
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.closest('#player') || b.closest('#sheet')) return;
  const seg = b.closest('[data-seg]');
  if (seg && b.dataset.val !== undefined) {
    const k = seg.dataset.seg, raw = b.dataset.val;
    const patch = { [k]: typeof DEFAULTS[k] === 'number' ? Number(raw) : raw };
    if (k === 'mode' && raw !== 'text' && ['left', 'right', 'up', 'down'].includes(zv().motion)) patch.motion = 'static';
    if (k === 'motion' && zv().anim) { patch.anim = null; toast('내 애니메이션을 끄고 기본 움직임으로 바꿨어요'); }
    set(patch); return;
  }
  if (b.dataset.switch) { set({ [b.dataset.switch]: !zv()[b.dataset.switch] }); return; }
  if (b.dataset.step) { set({ [b.dataset.step]: zv()[b.dataset.step] + Number(b.dataset.delta) }); return; }
  if (b.dataset.motionQuick) {
    const patch = { motion: b.dataset.motionQuick };
    if (zv().anim) { patch.anim = null; toast('내 애니메이션을 끄고 기본 움직임으로 바꿨어요'); }
    set(patch); return;
  }
  if (b.dataset.layout) { setLayout(b.dataset.layout); return; }
  if (b.dataset.advJump) { showAdv(b.dataset.advJump); $('.adv').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (b.dataset.colorSheet) { colorSheet(b.dataset.colorSheet); return; }
  if (b.dataset.c && b.closest('[data-swatches]')) {
    const k = b.closest('[data-swatches]').dataset.swatches;
    set(k === 'color' ? { color: b.dataset.c, colorMode: 'solid' } : { [k]: b.dataset.c }); return;
  }
  if (b.dataset.tab) { showTab(b.dataset.tab); return; }
  if (b.dataset.adv) { showAdv(b.dataset.adv); return; }
  if (b.dataset.lib) { showLib(b.dataset.lib); return; }
  if (b.dataset.prefSwitch) { setPref(b.dataset.prefSwitch, !prefs[b.dataset.prefSwitch]); return; }
  if (b.dataset.defSave) { saveGroupAsDefault(b.dataset.defSave); return; }
  if (b.dataset.defLoad) { loadGroupDefaults(b.dataset.defLoad); return; }
});
// 입력 위임
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.closest('#player')) return;
  if (el.dataset.bind) {
    const k = el.dataset.bind;
    if (typeof DEFAULTS[k] === 'number') { if (el.value === '') return; set({ [k]: Number(el.value) }); }
    else set({ [k]: el.value });
    return;
  }
  if (el.dataset.pref) { setPref(el.dataset.pref, Number(el.value)); return; }
});

/* ---------- 문구 입력 + 이모지 ---------- */
let caret = null;
const rememberCaret = () => { caret = [ta.selectionStart, ta.selectionEnd]; };
['keyup', 'click', 'select', 'blur'].forEach(ev => ta.addEventListener(ev, rememberCaret));
ta.addEventListener('input', () => { rememberCaret(); set({ text: ta.value }); });
$('#emojiRow').append(...EMOJIS.map(em => h('button', {
  type: 'button', 'aria-label': `${em} 넣기`,
  onclick: () => {
    const [s, e] = caret || [ta.value.length, ta.value.length];
    ta.setRangeText(em, s, e, 'end');
    caret = [s + em.length, s + em.length];
    set({ text: ta.value });
  },
}, em)));

/* ---------- 색 시트 ---------- */
const COLOR_TITLES = { color: '글자색', bg: '배경색', bg2: '배경 두 번째 색', gradA: '첫째 색', gradB: '둘째 색', gradC: '셋째 색', outlineColor: '외곽선 색', shadowColor: '그림자 색', dividerColor: '구분선 색' };
const DIV_COLORS = ['#4a4a4a', '#2a2a2a', '#8c8c8c', '#ffffff', '#ffb224', '#ff3030', '#00e5ff', '#39ff14', '#ff2d95', '#2f8bff'];
function colorSheet(key) {
  const V = zv();
  const apply = (c) => {
    const patch = { [key]: c };
    if (key === 'color') patch.colorMode = 'solid';
    if (key === 'bg') patch.bgMode = 'solid';
    set(patch);
    for (const b of grid.querySelectorAll('button')) b.classList.toggle('on', b.dataset.c === c);
    picker.value = c; hex.textContent = c.toUpperCase();
  };
  const grid = h('div', { class: 'color-grid' }, (key === 'bg' ? [...BG_COLORS, ...COLORS.filter(c => !BG_COLORS.includes(c))].slice(0, 24) : COLORS).map(c =>
    h('button', { type: 'button', 'data-c': c, 'aria-label': c, class: V[key] === c ? 'on' : '', style: { background: c }, onclick: () => { apply(c); closeSheet(''); } })));
  const picker = h('input', { type: 'color', value: V[key], 'aria-label': '직접 고르기' });
  picker.addEventListener('input', () => apply(picker.value));
  const hex = h('b', {}, V[key].toUpperCase());
  const custom = h('label', { class: 'color-custom' }, picker, h('div', {}, h('div', { class: 'hint' }, '직접 고르기'), hex));
  const note = key === 'color' && V.colorMode !== 'solid' ? h('p', { class: 'hint' }, '색을 고르면 단색 모드로 바뀌어요.') : null;
  const zn = isZoneKey(key) && zoneCount(state) > 1 ? ` · ${zoneName()}` : '';
  openSheet({ title: (COLOR_TITLES[key] || '색 선택') + zn, body: [grid, custom, note], actions: [{ label: '완료', value: 'ok', kind: 'primary' }] });
}
function buildSwatches() {
  for (const box of $$('[data-swatches]')) {
    const k = box.dataset.swatches, list = k === 'bg' ? BG_COLORS : k === 'dividerColor' ? DIV_COLORS : COLORS.slice(0, 16).concat(['#ffffff']);
    box.replaceChildren(
      h('button', { type: 'button', class: 'custom', 'aria-label': '직접 색 고르기', onclick: () => colorSheet(k) }, icon('plus')),
      ...[...new Set(list)].map(c => h('button', { type: 'button', 'data-c': c, 'aria-label': c, style: { background: c } })));
  }
  $('#paletteChips').replaceChildren(...Object.keys(PALETTE_LABEL).map(p => {
    const V = zv();
    const cols = p === 'custom' ? ['gradA', 'gradB', 'gradC'].map(k => V[k]) : PALETTES[p];
    return h('button', { class: 'chip', 'data-val': p }, h('span', { style: { display: 'inline-flex', gap: '2px' } },
      cols.slice(0, 4).map(c => h('i', { style: { width: '8px', height: '8px', borderRadius: '50%', background: c, display: 'inline-block' } }))), PALETTE_LABEL[p]);
  }));
}

/* ---------- 글꼴 ---------- */
let fontsCssRequested = false;
function renderFontGrid() {
  const grid = $('#fontGrid');
  const sampleFor = (t) => t === '영문' ? 'LED Board' : '빛글 전광판';
  const lvl = zv().weight;
  // 글꼴 카드 견본도 지금 굵기로: 실제 굵기 + (모자라면) 같은 색 외곽선으로 덧그리기. 얇게 깎기는 전광판에서만 보인다
  const wStyle = (fam) => { const w = weightCssInfo(fam, lvl); return { fontWeight: String(w.css), webkitTextStroke: w.grow ? `${w.grow.toFixed(3)}em currentColor` : '' }; };
  const cards = [
    h('button', { type: 'button', class: 'font-card add', onclick: () => $('#fontFile').click(), 'aria-label': '내 폰트 파일 추가' }, icon('plus'), '내 폰트 추가'),
    ...customFonts.map(c => h('div', { class: 'font-cell', style: { position: 'relative' } },
      h('button', { type: 'button', class: 'font-card', 'data-font': c.family, style: { width: '100%' }, onclick: () => set({ font: c.family }) },
        h('span', { class: 'sample', style: { fontFamily: fontStack(c.family), ...wStyle(c.family) } }, '빛글 ABC'),
        h('span', { class: 'name' }, c.name, h('em', {}, '내 폰트'))),
      h('button', { type: 'button', class: 'del', 'aria-label': `${c.name} 폰트 삭제`, onclick: () => deleteFont(c) }, icon('trash')))),
    ...FONTS.map(f => h('button', { type: 'button', class: 'font-card', 'data-font': f.f, onclick: () => set({ font: f.f }), 'aria-label': `${f.n} 글꼴` },
      h('span', { class: 'sample', style: { fontFamily: fontStack(f.f), ...wStyle(f.f) } }, sampleFor(f.t)),
      h('span', { class: 'name' }, f.n, h('em', {}, f.t)))),
  ];
  grid.replaceChildren(...cards);
  refresh();
}
async function deleteFont(c) {
  if (!await confirmSheet('폰트 삭제', `‘${c.name}’ 폰트를 이 기기에서 지울까요? 이 폰트를 쓰는 문구는 기본 글꼴로 보여요.`, '삭제', true)) return;
  await removeCustomFont(c.id);
  const ud = store.loadUserDefaults();
  if (ud.font === c.family) { delete ud.font; store.saveUserDefaults(ud); onUserDefaultsChanged(); } // 지운 폰트가 내 기본값이면 공장값으로
  const fb = effectiveDefaults().font;
  commit({ ...state, font: state.font === c.family ? fb : state.font, zones: state.zones.map(z => (z.font === c.family ? { ...z, font: fb } : z)) });
  renderFontGrid(); invalidateAll();
  toast('폰트를 지웠어요');
}
$('#fontFile').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  toast('폰트를 불러오는 중…');
  try {
    const fam = await addCustomFont(file);
    renderFontGrid();
    set({ font: fam });
    invalidateAll();
    toast('내 폰트를 추가했어요');
  } catch (err) { infoSheet('폰트를 추가하지 못했어요', err.message || String(err)); }
});

/* ---------- 고급 설정 탭 ---------- */
function showAdv(name) {
  for (const b of $$('[data-adv]')) { const on = b.dataset.adv === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  for (const p of $$('[data-panel]')) p.classList.toggle('on', p.dataset.panel === name);
  if (name === 'anim') { animSig = ''; renderAnimList(zv()); }
  store.set('adv', name);
  if (name === 'font' && !fontsCssRequested) { fontsCssRequested = true; loadAllFontCss(); }
}

/* ---------- 화면 전환 ---------- */
function showTab(name) {
  tab = name;
  for (const s of $$('.screen')) s.classList.toggle('active', s.id === 'scr-' + name);
  for (const b of $$('.tabbar [data-tab]')) { const on = b.dataset.tab === name; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  if (name === 'templates') renderTemplates();
  if (name === 'library') renderLibrary();
  if (name === 'settings') renderSettings();
  window.scrollTo(0, 0);
  syncPreviewActive();
}

/* ---------- 썸네일(정지 장면) ---------- */
const thumbCanvas = document.createElement('canvas');
const TW = 320, TH = Math.round(320 / ASPECT);
const thumbR = new LedRenderer(thumbCanvas, { width: TW, height: TH });
let thumbChain = Promise.resolve();
function drawThumb(target, s) {
  thumbChain = thumbChain.then(async () => {
    await loadBoardFonts(s);
    thumbR.setPrefs({ grid: prefs.grid });
    thumbR.setSettings(s);
    thumbR.renderStill(0.6);
    target.getContext('2d').drawImage(thumbCanvas, 0, 0, target.width, target.height);
  }).catch(() => {});
}
const thumbEl = (s, cls = 'thumb') => { const c = h('canvas', { class: cls, width: TW, height: TH, 'aria-hidden': 'true' }); drawThumb(c, s); return c; };

/* ---------- 재생 ---------- */
function play(items, loop = true, fromEditor = false) {
  preview.stop();
  openPlayer({
    items, loop,
    onClose: () => { syncPreviewActive(); if (tab === 'library') renderLibrary(); },
    onSpeed: fromEditor ? (s) => commit({ ...state, speed: s.speed, zones: state.zones.map((z, i) => ({ ...z, speed: s.zones[i] ? s.zones[i].speed : z.speed })) }) : null,
  });
}
function playSettings(s, name) { pushHistory(s); play([{ s, name: name || titleOf(s) }], true, s === state); }
$('#btnStart').addEventListener('click', () => playSettings(state));

/* ---------- 템플릿 ---------- */
let tplDone = false;
/** 템플릿 = 내 기본값 위에 템플릿 값을 덮어쓴 것(템플릿에 없는 항목은 내 기본값). 모드는 템플릿이 정하지 않으면 문구. */
const tplSettings = (t) => {
  const d = effectiveDefaults(), zd = { ...pickZone(d), mode: 'text', anim: null };
  return normalize({ ...d, mode: 'text', anim: null, ...t.s, zones: (t.s.zones || []).map(z => ({ ...zd, ...z })) });
};
function renderTemplates() {
  if (tplDone) return;
  tplDone = true;
  $('#tplGrid').replaceChildren(...TEMPLATES.map(t => {
    const s = tplSettings(t);
    return h('div', { class: 'tpl' },
      h('button', { type: 'button', class: 'tpl-open', 'aria-label': `${t.name} 템플릿 편집`, onclick: () => loadTemplate(t) }, thumbEl(s, '')),
      h('div', { class: 'tpl-body' },
        h('div', {}, h('b', {}, t.name), h('small', {}, t.tag)),
        h('button', { type: 'button', class: 'tpl-play', 'aria-label': `${t.name} 바로 재생`, onclick: () => playSettings(tplSettings(t), t.name) }, icon('play'))));
  }));
}
function loadTemplate(t) {
  setAll(tplSettings(t));
  showTab('edit');
  toast(`‘${t.name}’ 템플릿을 불러왔어요`);
}

/* ---------- 보관함 ---------- */
async function saveCurrent() {
  const name = await askText('보관함에 저장', titleOf(state), '이름');
  if (name === null) return;
  const lib = store.loadLibrary();
  lib.unshift({ id: uid(), name: name || titleOf(state), s: { ...state }, at: Date.now() });
  if (!store.saveLibrary(lib)) { infoSheet('저장하지 못했어요', '기기의 저장 공간이 부족해요. 안 쓰는 항목을 지운 뒤 다시 시도해 주세요.'); return; }
  toast('보관함에 저장했어요');
  if (tab === 'library') renderLibrary();
}
$('#btnSave').addEventListener('click', saveCurrent);
$('#btnSaveCurrent').addEventListener('click', saveCurrent);

function showLib(name) {
  libTab = name;
  for (const b of $$('[data-lib]')) { const on = b.dataset.lib === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  for (const p of $$('[data-libpanel]')) p.classList.toggle('on', p.dataset.libpanel === name);
}
function renderLibrary() {
  showLib(libTab);
  renderSaved(); renderRecent(); renderPlaylist();
}
function emptyEl(title, msg) { return h('li', { class: 'empty' }, h('b', {}, title), msg); }
function loadToEditor(s, label) { setAll(s); showTab('edit'); toast(`‘${label}’을(를) 불러왔어요`); }

function renderSaved() {
  const lib = store.loadLibrary();
  $('#libCount').textContent = lib.length ? String(lib.length) : '';
  const ul = $('#savedList');
  if (!lib.length) { ul.replaceChildren(emptyEl('아직 저장한 문구가 없어요', '편집 화면의 저장 버튼이나 위 버튼으로 지금 문구를 저장해 보세요.')); return; }
  ul.replaceChildren(...lib.map((it, i) => h('li', { class: 'item' },
    thumbEl(it.s),
    h('button', { type: 'button', class: 'meta', onclick: () => loadToEditor(it.s, it.name), 'aria-label': `${it.name} 편집기로 불러오기` }, h('b', {}, it.name), h('small', {}, subOf(it.s, it.at))),
    h('div', { class: 'acts' },
      h('button', { type: 'button', class: 'play', 'aria-label': `${it.name} 재생`, onclick: () => playSettings(it.s, it.name) }, icon('play')),
      h('button', { type: 'button', 'aria-label': `${it.name} 더 보기`, onclick: () => savedMenu(it, i) }, icon('more'))))));
}
async function savedMenu(it, i) {
  const lib = store.loadLibrary();
  const v = await menuSheet(it.name, [
    { label: '편집기로 불러오기', value: 'load', icon: 'edit' },
    { label: '이름 바꾸기', value: 'rename', icon: 'font' },
    { label: '복제', value: 'dup', icon: 'copy' },
    { label: '플레이리스트에 추가', value: 'pl', icon: 'list' },
    i > 0 && { label: '위로 이동', value: 'up', icon: 'up' },
    i < lib.length - 1 && { label: '아래로 이동', value: 'down', icon: 'down' },
    { label: '삭제', value: 'del', icon: 'trash', danger: true },
  ]);
  const idx = lib.findIndex(x => x.id === it.id);
  if (idx < 0 || !v) return;
  if (v === 'load') { loadToEditor(it.s, it.name); return; }
  if (v === 'rename') {
    const name = await askText('이름 바꾸기', it.name);
    if (!name) return;
    lib[idx].name = name;
  } else if (v === 'dup') lib.splice(idx + 1, 0, { ...it, id: uid(), name: it.name + ' 복사본', at: Date.now() });
  else if (v === 'pl') { addToPlaylist([it.id]); toast('플레이리스트에 추가했어요'); return; }
  else if (v === 'up' || v === 'down') { const j = v === 'up' ? idx - 1 : idx + 1; [lib[idx], lib[j]] = [lib[j], lib[idx]]; }
  else if (v === 'del') {
    if (!await confirmSheet('삭제할까요?', `‘${it.name}’을(를) 보관함에서 지워요. 되돌릴 수 없어요.`, '삭제', true)) return;
    lib.splice(idx, 1);
  }
  store.saveLibrary(lib);
  renderLibrary();
}

function renderRecent() {
  const list = store.loadHistory();
  const ul = $('#recentList');
  $('#btnClearRecent').hidden = !list.length;
  if (!list.length) { ul.replaceChildren(emptyEl('최근 재생한 문구가 없어요', '시작 버튼으로 전광판을 띄우면 여기에 최대 20개까지 남아요.')); return; }
  ul.replaceChildren(...list.map(it => h('li', { class: 'item' },
    thumbEl(it.s),
    h('button', { type: 'button', class: 'meta', onclick: () => loadToEditor(it.s, titleOf(it.s)) }, h('b', {}, titleOf(it.s)), h('small', {}, subOf(it.s, it.at))),
    h('div', { class: 'acts' },
      h('button', { type: 'button', class: 'play', 'aria-label': '재생', onclick: () => playSettings(it.s) }, icon('play')),
      h('button', { type: 'button', 'aria-label': '더 보기', onclick: () => recentMenu(it) }, icon('more'))))));
}
async function recentMenu(it) {
  const v = await menuSheet(titleOf(it.s), [
    { label: '편집기로 불러오기', value: 'load', icon: 'edit' },
    { label: '보관함에 저장', value: 'save', icon: 'save' },
    { label: '기록에서 지우기', value: 'del', icon: 'trash', danger: true },
  ]);
  if (v === 'load') loadToEditor(it.s, titleOf(it.s));
  else if (v === 'save') {
    const name = await askText('보관함에 저장', titleOf(it.s));
    if (name === null) return;
    const lib = store.loadLibrary();
    lib.unshift({ id: uid(), name: name || titleOf(it.s), s: it.s, at: Date.now() });
    store.saveLibrary(lib); toast('보관함에 저장했어요'); renderLibrary();
  } else if (v === 'del') { store.saveHistory(store.loadHistory().filter(x => x.id !== it.id)); renderRecent(); }
}
$('#btnClearRecent').addEventListener('click', async () => {
  if (!await confirmSheet('최근 기록 지우기', '최근 사용 목록을 모두 지울까요?', '지우기', true)) return;
  store.saveHistory([]); renderRecent();
});

/* ---------- 플레이리스트 ---------- */
function addToPlaylist(ids) {
  const pl = store.loadPlaylist();
  ids.forEach(ref => pl.items.push({ key: uid(), ref, mode: 'sec', n: 10 }));
  store.savePlaylist(pl);
}
function renderPlaylist() {
  const pl = store.loadPlaylist();
  const lib = new Map(store.loadLibrary().map(x => [x.id, x]));
  const valid = pl.items.filter(i => lib.has(i.ref));
  if (valid.length !== pl.items.length) { pl.items = valid; store.savePlaylist(pl); }
  $('#plLoop').setAttribute('aria-checked', String(pl.loop));
  const ul = $('#playList');
  if (!valid.length) { ul.replaceChildren(emptyEl('플레이리스트가 비어 있어요', '보관함에 저장한 문구를 추가하면 차례로 이어서 보여줘요.')); return; }
  const save = () => { store.savePlaylist(pl); renderPlaylist(); };
  ul.replaceChildren(...valid.map((it, i) => {
    const src = lib.get(it.ref);
    return h('li', { class: 'item pl-item' },
      thumbEl(src.s),
      h('div', { class: 'meta' }, h('b', {}, `${i + 1}. ${src.name}`), h('small', {}, subOf(src.s))),
      h('div', { class: 'acts' },
        h('button', { type: 'button', 'aria-label': '위로', disabled: i === 0, onclick: () => { [pl.items[i - 1], pl.items[i]] = [pl.items[i], pl.items[i - 1]]; save(); } }, icon('up')),
        h('button', { type: 'button', 'aria-label': '아래로', disabled: i === valid.length - 1, onclick: () => { [pl.items[i + 1], pl.items[i]] = [pl.items[i], pl.items[i + 1]]; save(); } }, icon('down')),
        h('button', { type: 'button', 'aria-label': '목록에서 빼기', onclick: () => { pl.items.splice(i, 1); save(); } }, icon('close'))),
      h('div', { class: 'pl-ctrl' },
        h('div', { class: 'mini-seg' },
          h('button', { type: 'button', class: it.mode === 'sec' ? 'on' : '', onclick: () => { it.mode = 'sec'; it.n = 10; save(); } }, '시간'),
          h('button', { type: 'button', class: it.mode === 'loop' ? 'on' : '', onclick: () => { it.mode = 'loop'; it.n = 2; save(); } }, '횟수')),
        h('div', { class: 'stepper' },
          h('button', { type: 'button', 'aria-label': '줄이기', onclick: () => { it.n = Math.max(1, it.n - (it.mode === 'sec' ? 5 : 1)); save(); } }, icon('minus')),
          h('b', {}, String(it.n)),
          h('button', { type: 'button', 'aria-label': '늘리기', onclick: () => { it.n = Math.min(it.mode === 'sec' ? 600 : 99, it.n + (it.mode === 'sec' ? 5 : 1)); save(); } }, icon('plus'))),
        h('span', { class: 'hint' }, it.mode === 'sec' ? '초 동안' : '번 반복')));
  }));
}
$('#plLoop').addEventListener('click', () => { const pl = store.loadPlaylist(); pl.loop = !pl.loop; store.savePlaylist(pl); renderPlaylist(); });
$('#btnPlAdd').addEventListener('click', async () => {
  const lib = store.loadLibrary();
  if (!lib.length) { infoSheet('보관함이 비어 있어요', '먼저 편집 화면에서 문구를 만들고 저장 버튼으로 보관함에 넣어 주세요.'); return; }
  const boxes = lib.map(it => h('label', {}, h('input', { type: 'checkbox', value: it.id }), it.name));
  const v = await openSheet({ title: '플레이리스트에 추가', body: h('div', { class: 'check-list' }, boxes), actions: [{ label: '취소', value: '' }, { label: '추가', value: 'ok', kind: 'primary' }] });
  if (v !== 'ok') return;
  const ids = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.value);
  if (!ids.length) { toast('추가할 항목을 골라 주세요'); return; }
  addToPlaylist(ids); renderPlaylist(); toast(`${ids.length}개를 추가했어요`);
});
$('#btnPlPlay').addEventListener('click', () => {
  const pl = store.loadPlaylist();
  const lib = new Map(store.loadLibrary().map(x => [x.id, x]));
  const items = pl.items.filter(i => lib.has(i.ref)).map(i => ({ s: lib.get(i.ref).s, name: lib.get(i.ref).name, mode: i.mode, n: i.n }));
  if (!items.length) { toast('플레이리스트가 비어 있어요'); return; }
  play(items, pl.loop);
});

/* ---------- 설정 ---------- */
function setPref(k, v) {
  prefs = { ...store.loadPrefs(), [k]: v };
  store.savePrefs(prefs);
  if (k === 'grid') { preview.setPrefs({ grid: v }); thumbR.setPrefs({ grid: v }); tplDone = false; }
  renderSettings();
}
function renderSettings() {
  prefs = store.loadPrefs();
  for (const el of $$('[data-pref]')) { el.value = prefs[el.dataset.pref]; rangeFill(el); }
  for (const el of $$('[data-pref-out]')) el.textContent = prefs[el.dataset.prefOut] + '%';
  for (const el of $$('[data-pref-switch]')) el.setAttribute('aria-checked', String(!!prefs[el.dataset.prefSwitch]));
  $('#wakeNote').textContent = 'wakeLock' in navigator ? '재생 중 화면이 꺼지지 않아요' : '이 브라우저는 지원하지 않아요 — 기기 설정에서 화면 꺼짐 시간을 늘려 주세요';
  $('#udInfo').textContent = udCountText();
  $('#dataInfo').textContent = `보관함 ${store.loadLibrary().length}개 · 최근 사용 ${store.loadHistory().length}개 · 내 폰트 ${customFonts.length}개 · 플레이리스트 ${store.loadPlaylist().items.length}개`;
  updateInstallUI();
  renderOffline();
}
async function resetEditor() {
  const n = Object.keys(store.loadUserDefaults()).length;
  const msg = `지금 편집 중인 문구와 스타일을 기본값으로 되돌릴까요? ${n ? `내 기본값 ${n}개가 적용되고 나머지는 공장 기본값이에요. ` : ''}보관함은 그대로예요.`;
  if (!await confirmSheet('편집 설정 초기화', msg, '되돌리기')) return;
  setAll(effectiveDefaults()); toast('기본값으로 되돌렸어요');
}
$('#btnResetEditor').addEventListener('click', resetEditor);

/* ---------- 내 기본값 ---------- */
const udCountText = (ud = store.loadUserDefaults()) => {
  const n = Object.keys(ud).length;
  return n ? `내 기본값 ${n}개 지정됨 · 나머지는 공장 기본값` : '모두 공장 기본값을 쓰고 있어요';
};
function onUserDefaultsChanged() {
  tplDone = false; // 템플릿 썸네일에 새 기본값 반영
  if (tab === 'settings') renderSettings();
}
/** keys의 지금 편집 값을 내 기본값으로 저장. */
function saveDefaultsFor(keys) {
  const ud = store.loadUserDefaults(), V = zv();
  for (const k of keys) if (UD_KEYS.includes(k)) ud[k] = V[k];
  const ok = store.saveUserDefaults(ud);
  onUserDefaultsChanged();
  return ok;
}
function saveGroupAsDefault(id) {
  const g = DEFAULT_GROUPS.find(x => x.id === id);
  if (!g) return;
  if (!saveDefaultsFor(g.keys)) { toast('저장하지 못했어요. 저장 공간을 확인해 주세요'); return; }
  toast(`‘${g.name}’ 탭 설정을 내 기본값으로 저장했어요`);
}
function loadGroupDefaults(id) {
  const g = DEFAULT_GROUPS.find(x => x.id === id);
  if (!g) return;
  const d = effectiveDefaults(), patch = {};
  for (const k of g.keys) patch[k] = d[k];
  set(patch);
  toast(`‘${g.name}’ 탭을 기본값으로 불러왔어요`);
}
async function saveAllAsDefault(ask = true) {
  if (ask && !await confirmSheet('지금 설정 전체를 기본값으로', '문구·글꼴·애니메이션·색상·LED·시계/타이머까지 지금 편집 중인 모든 설정을 내 기본값으로 저장할까요? 편집 설정 초기화나 템플릿의 빈 항목에 이 값이 쓰여요.', '저장')) return false;
  if (!saveDefaultsFor(UD_KEYS)) { toast('저장하지 못했어요. 저장 공간을 확인해 주세요'); return false; }
  toast('지금 설정 전체를 내 기본값으로 저장했어요');
  return true;
}

/** 기본값 관리 시트: 모든 항목의 기본값을 보고 하나씩 바꾸거나 공장값으로 되돌린다. */
function defaultsSheet() {
  const sum = h('p', { class: 'hint' });
  const list = h('div', { class: 'dm-list' });
  const valEls = (k, v) => [isColorKey(k) ? h('i', { class: 'swatch', style: { background: v } }) : null, h('span', {}, valueText(k, v))];
  const update = (fn) => {
    const ud = store.loadUserDefaults();
    fn(ud);
    if (!store.saveUserDefaults(ud)) toast('저장하지 못했어요. 저장 공간을 확인해 주세요');
    onUserDefaultsChanged();
    render();
  };
  const row = (k, ud, eff) => {
    const V = zv(), mine = k in ud, same = V[k] === eff[k], label = KEY_LABEL[k] || k;
    return h('div', { class: 'dm-row' + (mine ? ' mine' : ''), 'data-key': k },
      h('div', { style: { minWidth: '0' } },
        h('div', { class: 'k' }, h('span', {}, label), h('span', { class: 'dm-tag' + (mine ? ' mine' : '') }, mine ? '내 기본값' : '공장값')),
        h('div', { class: 'v' }, valEls(k, eff[k])),
        same ? null : h('span', { class: 'now' }, '지금 편집: ' + valueText(k, V[k]))),
      h('div', { class: 'dm-acts' },
        h('button', { type: 'button', 'data-dm': 'now', disabled: same, 'aria-label': `${label} 기본값을 지금 편집 값으로`,
          onclick: () => { update(ud2 => { ud2[k] = zv()[k]; }); toast(`‘${label}’ 기본값을 바꿨어요`); } }, '지금 값으로'),
        h('button', { type: 'button', 'data-dm': 'reset', disabled: !mine, 'aria-label': `${label} 기본값을 공장값으로`,
          onclick: () => { update(ud2 => { delete ud2[k]; }); toast(`‘${label}’을(를) 공장 기본값으로 되돌렸어요`); } }, '초기화')));
  };
  function render() {
    const ud = store.loadUserDefaults(), eff = effectiveDefaults(), top = list.scrollTop;
    sum.textContent = udCountText(ud);
    list.replaceChildren(...managerGroups().map(g => h('section', { class: 'dm-group' },
      h('h4', {}, g.name), h('div', { class: 'dm-rows' }, g.keys.map(k => row(k, ud, eff))))));
    list.scrollTop = top;
  }
  render();
  const foot = h('div', { class: 'dm-foot' },
    h('button', { type: 'button', class: 'btn-wide', id: 'dmAll', onclick: async () => { if (await saveAllAsDefault(false)) render(); } }, '전체를 지금 설정으로'),
    h('button', { type: 'button', class: 'btn-wide danger', id: 'dmFactory', onclick: async () => {
      const ok = await confirmSheet('모두 공장 기본값으로', '내가 지정한 기본값을 모두 지우고 공장 기본값으로 되돌릴까요? 지금 편집 중인 문구와 보관함은 그대로예요.', '되돌리기', true);
      if (ok) { store.saveUserDefaults({}); onUserDefaultsChanged(); toast('모두 공장 기본값으로 되돌렸어요'); }
      defaultsSheet(); // 확인 시트가 이 시트를 대신했으니 다시 연다
    } }, '모두 공장 기본값으로'));
  openSheet({ title: '내 기본값 관리', body: [sum, list, foot], actions: [{ label: '닫기', value: '' }] });
}
$('#btnDefaults').addEventListener('click', defaultsSheet);
$('#btnResetAll').addEventListener('click', async () => {
  if (!await confirmSheet('모든 데이터 초기화', '보관함, 최근 기록, 플레이리스트, 내 폰트, 설정을 모두 지워요. 되돌릴 수 없어요.', '모두 지우기', true)) return;
  store.clearAll();
  try { await fontDB.clear(); } catch { /* 무시 */ }
  location.reload();
});

/* ---------- 앱 설치 ---------- */
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; updateInstallUI(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('홈 화면에 설치했어요'); updateInstallUI(); });
function updateInstallUI() {
  const st = $('#installStatus');
  if (isStandalone()) st.textContent = '지금 설치된 앱으로 실행 중이에요 ✓ 브라우저 없이 따로 열리고, 오프라인 준비를 마치면 인터넷 없이도 써요.';
  else if (installEvt) st.textContent = '아래 버튼을 누르면 앱 서랍·홈 화면에 따로 열리는 앱으로 설치돼요.';
  else if (!window.isSecureContext) st.textContent = '설치하려면 https:// 주소로 열어야 해요. 지금 주소에서는 바로가기만 만들 수 있어요.';
  else if (isIOS) st.textContent = '아이폰은 사파리의 공유 버튼 → ‘홈 화면에 추가’로 설치해요.';
  else st.textContent = '브라우저 메뉴의 ‘홈 화면에 추가’ 또는 ‘앱 설치’로 설치할 수 있어요.';
}
$('#btnInstall').addEventListener('click', async () => {
  if (isStandalone()) { toast('이미 홈 화면 앱으로 실행 중이에요'); return; }
  if (installEvt) {
    try { await installEvt.prompt(); } catch { toast('설치 창을 열지 못했어요. 브라우저 메뉴의 ‘홈 화면에 추가’를 이용해 주세요'); return; }
    const { outcome } = await installEvt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    installEvt = null; updateInstallUI();
    toast(outcome === 'accepted' ? '설치를 시작했어요. 홈 화면을 확인해 보세요' : '설치를 취소했어요');
    return;
  }
  const steps = isIOS
    ? ['사파리 화면의 공유 버튼(네모에서 위로 화살표)을 누르세요.', '목록을 내려 ‘홈 화면에 추가’를 누르세요.', '오른쪽 위 ‘추가’를 누르면 끝! 아이폰은 사파리에서만 추가할 수 있어요.']
    : ['크롬 오른쪽 위 ⋮ 메뉴를 누르세요.', '‘앱 설치’를 누르세요(안 보이면 ‘홈 화면에 추가’ → ‘설치’).', '앱 서랍·홈 화면의 빛글 아이콘은 브라우저 없이 따로 열리고, 인터넷 없이도 동작해요. 삼성 인터넷은 메뉴 → 페이지 추가 → 홈 화면.'];
  const extra = !window.isSecureContext ? '지금 주소는 https가 아니라서 바로 설치 창을 띄울 수 없어요. ' : '이 브라우저는 설치 창을 바로 띄우지 못해요. ';
  infoSheet(isIOS ? '아이폰에서 홈 화면에 추가' : '홈 화면에 추가하는 방법',
    [h('p', { class: 'hint' }, extra + '아래 순서대로 추가해 주세요.'), h('ol', { class: 'guide-ol' }, steps.map(s => h('li', {}, s)))]);
});

/* ---------- 공유 링크 ---------- */
async function shareLink() {
  let url;
  try { url = shareUrl(await encodeShare(state)); } catch { toast('공유 링크를 만들지 못했어요'); return; }
  if (navigator.share) {
    try { await navigator.share({ title: '빛글 전광판', text: '내가 만든 전광판을 열어 보세요!', url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(url); toast('공유 링크를 복사했어요. 원하는 곳에 붙여 넣으세요'); return; } catch { /* 아래로 */ }
  }
  const input = h('input', { type: 'text', value: url, readonly: true, 'aria-label': '공유 링크' });
  openSheet({ title: '공유 링크', body: [h('p', { class: 'hint' }, '이 브라우저는 자동 복사를 지원하지 않아요. 아래 링크를 길게 눌러 복사하세요.'), input], actions: [{ label: '닫기', value: '' }] });
  setTimeout(() => input.select(), 80);
}
$('#btnShare').addEventListener('click', shareLink);
async function handleHash() {
  const t = location.hash.match(/^#tab=(edit|templates|library|settings)$/);
  if (t) { history.replaceState(null, '', location.pathname + location.search); showTab(t[1]); return; }
  const m = location.hash.match(/^#s=([A-Za-z0-9_-]+)/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  try { setAll(await decodeShare(m[1])); showTab('edit'); toast('공유받은 전광판을 불러왔어요'); }
  catch (e) { infoSheet('공유 링크를 열 수 없어요', (e && e.message) || '링크가 손상되었어요.'); }
}
window.addEventListener('hashchange', handleHash);

/* ---------- 이미지·동영상 저장 ---------- */
async function resultSheet(blob, name, title, mediaEl) {
  const shareable = canShareFile(blob, name);
  const kb = blob.size / 1024;
  const size = kb > 1024 ? (kb / 1024).toFixed(1) + 'MB' : Math.round(kb) + 'KB';
  const v = await openSheet({
    title, body: [mediaEl, h('p', { class: 'hint' }, `${name} · ${size}`)],
    actions: [{ label: '닫기', value: '' }, shareable && { label: '공유', value: 'share' }, { label: '저장', value: 'save', kind: 'primary' }].filter(Boolean),
  });
  if (v === 'save') { downloadBlob(blob, name); toast('파일을 내려받았어요(다운로드 폴더)'); }
  else if (v === 'share') { try { await shareFile(blob, name); } catch (e) { if (!e || e.name !== 'AbortError') { downloadBlob(blob, name); toast('공유하지 못해서 대신 내려받았어요'); } } }
}
const even = (n) => Math.round(n / 2) * 2;
async function exportImage() {
  const W = 1920, H = even(1920 / ASPECT);
  const c = document.createElement('canvas');
  const r = new LedRenderer(c, { width: W, height: H });
  r.setPrefs({ grid: prefs.grid }); r.setSettings(state);
  await loadBoardFonts(state);
  r.renderAt(preview.t);
  const blob = await r.toBlob();
  r.destroy();
  if (!blob) { toast('이미지를 만들지 못했어요'); return; }
  const img = h('img', { src: URL.createObjectURL(blob), alt: '저장할 이미지 미리보기', class: 'rec-canvas', style: { objectFit: 'contain' } });
  resultSheet(blob, `빛글-${stamp()}.png`, '이미지가 준비됐어요', img);
}
async function exportVideo() {
  const sup = recordSupport();
  if (!sup.ok) { infoSheet('동영상으로 저장할 수 없어요', sup.why); return; }
  const W = 1280, H = even(1280 / ASPECT);
  const canvas = h('canvas', { class: 'rec-canvas', width: W, height: H, 'aria-label': '녹화 화면' });
  const r = new LedRenderer(canvas, { width: W, height: H });
  r.setPrefs({ grid: prefs.grid }); r.setSettings(state);
  loadBoardFonts(state).then(() => r.renderAt(0.5));
  r.renderAt(0.5);
  let secs = 5, busy = false;
  const signal = { cancelled: false };
  const segBtns = [5, 10].map(n => h('button', { type: 'button', class: n === secs ? 'on' : '', onclick: () => { if (busy) return; secs = n; segBtns.forEach(b => b.classList.toggle('on', b.textContent === n + '초')); } }, n + '초'));
  const bar = h('i');
  const fmtNote = sup.mime.includes('mp4') ? 'MP4 파일로 저장돼요.' : 'WebM 파일로 저장돼요. (이 브라우저는 MP4 녹화를 지원하지 않아요. 대부분의 동영상 앱·SNS에서 재생돼요.)';
  const startBtn = h('button', { type: 'button', class: 'btn-wide primary' }, icon('video'), '녹화 시작');
  const status = h('p', { class: 'hint' }, fmtNote);
  startBtn.addEventListener('click', async () => {
    if (busy) return;
    busy = true; startBtn.disabled = true; startBtn.lastChild.textContent = '녹화 중…';
    try {
      const blob = await recordCanvas(r, secs, (p) => { bar.style.width = (p * 100) + '%'; }, signal);
      r.destroy();
      if (!blob || signal.cancelled) return;
      if (!blob.size) { infoSheet('녹화하지 못했어요', '녹화된 내용이 비어 있어요. 브라우저를 업데이트한 뒤 다시 시도해 주세요.'); return; }
      const video = h('video', { src: URL.createObjectURL(blob), class: 'rec-canvas', autoplay: true, loop: true, muted: true, playsInline: true });
      video.muted = true;
      resultSheet(blob, `빛글-${stamp()}.${videoExt(blob)}`, '동영상이 준비됐어요', video);
    } catch (e) {
      r.destroy();
      infoSheet('녹화하지 못했어요', '이 브라우저에서 녹화 중 문제가 생겼어요. ' + ((e && e.message) || ''));
    }
  });
  const done = openSheet({
    title: '동영상으로 저장',
    body: [canvas, h('div', { class: 'row' }, h('span', { class: 'lbl' }, '길이'), h('div', { class: 'mini-seg' }, segBtns)), h('div', { class: 'progress' }, bar), status, startBtn],
    actions: [{ label: '닫기', value: '' }],
  });
  done.then(() => { if (busy) signal.cancelled = true; else r.destroy(); });
}

$('#btnMore').addEventListener('click', async () => {
  const v = await menuSheet('저장·내보내기', [
    { label: '보관함에 저장', value: 'save', icon: 'save' },
    { label: '공유 링크 보내기', value: 'share', icon: 'link' },
    { label: '이미지(PNG)로 저장', value: 'png', icon: 'image' },
    { label: '동영상으로 저장', value: 'video', icon: 'video' },
    { label: '지금 설정 전체를 기본값으로', value: 'setdef', icon: 'check' },
    { label: '편집 설정 기본값으로', value: 'reset', icon: 'restart', danger: true },
  ]);
  if (v === 'save') saveCurrent();
  else if (v === 'share') shareLink();
  else if (v === 'png') exportImage();
  else if (v === 'video') exportVideo();
  else if (v === 'setdef') saveAllAsDefault();
  else if (v === 'reset') resetEditor();
});

/* ---------- 칸: 큰 레이아웃 고르기·스타일 복사 ---------- */
$('#layoutBig').replaceChildren(...Object.entries(LAYOUTS).filter(([k]) => k !== 'single').map(([k, L]) =>
  h('button', { type: 'button', class: 'layout-card', 'data-layout': k, 'aria-label': `${L.name} ${L.n}칸으로 나누기` },
    h('i', { class: 'ld ld-' + k }, Array.from({ length: L.n }, () => h('b'))), h('span', {}, `${L.name}`), h('small', {}, `${L.n}칸`))));
const STYLE_SKIP = new Set(['mode', 'text', 'clockSeconds', 'clock24', 'clockDate', 'countdownMin', 'countdownSec', 'countdownEnd']);
$('#btnZoneStyle').addEventListener('click', async () => {
  const n = zoneCount(state);
  if (n < 2) return;
  if (!await confirmSheet('스타일 복사', `‘${zoneName()}’의 글꼴·크기·색·움직임·효과·애니메이션을 다른 칸에도 똑같이 적용할까요? 각 칸의 문구는 그대로예요.`, '적용')) return;
  const V = zv(), style = {};
  for (const k of ZONE_KEYS) if (!STYLE_SKIP.has(k)) style[k] = V[k];
  const next = { ...state, ...style, zones: state.zones.map(z => ({ ...z, ...style })) };
  if (az > 0) for (const k of STYLE_SKIP) next[k] = state[k];
  commit(next, { force: true });
  toast('모든 칸에 같은 스타일을 적용했어요');
});

/* ---------- 내 애니메이션 ---------- */
let animSig = '';
const seqSummary = (q) => `${q.steps.length}단계${q.repeat ? ` · ${q.repeat}회` : ''} · ${q.steps.map(st => STEP_TYPES[st.type].n).join(' → ')}`;
function renderAnimList(V = zv()) {
  const box = $('#animList');
  if (!box) return;
  const mine = store.loadAnims(), cur = V.anim;
  const sig = JSON.stringify([cur, mine.map(a => a.id + a.name + a.steps.length), az]);
  if (sig === animSig) return;
  animSig = sig;
  const known = new Set([...BUILTIN_SEQS, ...mine].map(a => a.id));
  const row = (q, tag, kind) => {
    const on = q ? !!cur && cur.id === q.id && (kind !== 'board' || true) : !cur;
    return h('div', { class: 'anim-row' + (on ? ' on' : '') },
      h('button', { type: 'button', class: 'anim-pick', role: 'radio', 'aria-checked': String(on), onclick: () => pickSeq(q) },
        h('i', { class: 'anim-radio' }),
        h('span', { class: 'anim-txt' }, h('b', {}, q ? q.name : '사용 안 함'), h('small', {}, q ? seqSummary(q) : '위의 기본 움직임·글자 효과를 써요')),
        tag ? h('em', { class: 'anim-tag' }, tag) : null),
      q ? h('button', { type: 'button', class: 'anim-more', 'aria-label': `${q.name} 더 보기`, onclick: () => seqMenu(q, kind) }, icon('more')) : null);
  };
  box.replaceChildren(
    row(null),
    cur && !known.has(cur.id) ? row(cur, '이 보드', 'board') : null,
    ...mine.map(q => row(q, '', 'mine')),
    ...BUILTIN_SEQS.map(q => row(q, '예시', 'builtin')),
  );
}
function pickSeq(q) {
  set({ anim: q ? JSON.parse(JSON.stringify(q)) : null });
  preview.resetTime();
  if (q) toast(`‘${q.name}’을(를) ${zoneCount(state) > 1 ? zoneName() + '에 ' : ''}적용했어요`);
}
/** 보드 안의 같은 id 애니메이션을 새 내용으로 바꾼다 */
function replaceSeqInBoard(q) {
  const fix = (a) => (a && a.id === q.id ? JSON.parse(JSON.stringify(q)) : a);
  commit({ ...state, anim: fix(state.anim), zones: state.zones.map(z => ({ ...z, anim: fix(z.anim) })) });
}
async function editSeq(seq, asNew) {
  const res = await openBuilder({ seq: asNew && seq ? { ...seq, id: '', name: seq.name + ' 복사본' } : seq, base: zv(), prefs });
  animSig = '';
  if (!res) { refresh(); return; }
  const lib = store.loadAnims();
  let q = res.seq;
  const builtin = BUILTIN_SEQS.some(b => b.id === q.id);
  if (!q.id || asNew || builtin) { q = { ...q, id: 'a' + uid() }; lib.unshift(q); }
  else { const i = lib.findIndex(a => a.id === q.id); if (i >= 0) lib[i] = q; else lib.unshift(q); }
  if (!store.saveAnims(lib)) { infoSheet('저장하지 못했어요', '기기의 저장 공간이 부족해요.'); return; }
  replaceSeqInBoard(q);
  if (res.apply) pickSeq(q); else { toast(`‘${q.name}’을(를) 내 애니메이션에 저장했어요`); refresh(); }
}
async function seqMenu(q, kind) {
  const items = kind === 'builtin'
    ? [{ label: '적용', value: 'apply', icon: 'check' }, { label: '복제해서 편집', value: 'dup', icon: 'copy' }]
    : kind === 'board'
      ? [{ label: '편집', value: 'edit', icon: 'edit' }, { label: '내 애니메이션에 저장', value: 'keep', icon: 'save' }]
      : [{ label: '적용', value: 'apply', icon: 'check' }, { label: '편집', value: 'edit', icon: 'edit' }, { label: '이름 바꾸기', value: 'rename', icon: 'font' },
        { label: '복제', value: 'dup', icon: 'copy' }, { label: '삭제', value: 'del', icon: 'trash', danger: true }];
  const v = await menuSheet(q.name, items);
  animSig = '';
  if (v === 'apply') pickSeq(q);
  else if (v === 'edit') editSeq(q, false);
  else if (v === 'dup') editSeq(q, true);
  else if (v === 'keep') {
    const lib = store.loadAnims(), k = { ...q, id: 'a' + uid() };
    lib.unshift(k); store.saveAnims(lib);
    const fix = (a) => (a && a.id === q.id ? k : a);
    commit({ ...state, anim: fix(state.anim), zones: state.zones.map(z => ({ ...z, anim: fix(z.anim) })) });
    toast('내 애니메이션에 저장했어요');
  } else if (v === 'rename') {
    const name = await askText('이름 바꾸기', q.name);
    animSig = '';
    if (!name) { refresh(); return; }
    const lib = store.loadAnims(), i = lib.findIndex(a => a.id === q.id);
    if (i >= 0) { lib[i] = { ...lib[i], name: name.slice(0, 30) }; store.saveAnims(lib); replaceSeqInBoard(lib[i]); }
  } else if (v === 'del') {
    if (!await confirmSheet('애니메이션 삭제', `‘${q.name}’을(를) 내 애니메이션 목록에서 지울까요? 이미 저장한 보드에 들어간 애니메이션은 그대로 남아요.`, '삭제', true)) { animSig = ''; refresh(); return; }
    store.saveAnims(store.loadAnims().filter(a => a.id !== q.id));
    animSig = ''; refresh(); toast('삭제했어요');
  } else refresh();
}
$('#btnAnimNew').addEventListener('click', () => editSeq(null, false));

/* ---------- 오프라인 준비 ---------- */
const ST_LABEL = { full: '전체 저장됨', partial: '일부', none: '안 됨' };
let offBusy = false;
async function renderOffline() {
  if (offBusy) return;
  offBusy = true;
  try {
    const [sw, info] = await Promise.all([swStatus(), storageInfo()]);
    const swOk = !!sw && sw.have === sw.total;
    $('#offApp').textContent = sw ? (swOk ? `✓ 저장됨 · v${sw.version.replace(/^bitgeul-v/, '')}` : `${sw.have}/${sw.total}개 저장됨`)
      : !('serviceWorker' in navigator) ? '이 브라우저는 지원하지 않아요'
        : !window.isSecureContext ? 'https 주소에서만 저장돼요' : '준비 중… (한 번 새로고침하면 저장돼요)';
    $('#offApp').className = swOk ? 'ok' : '';
    $('#offPersist').textContent = info.persisted == null ? '지원 안 함' : info.persisted ? '✓ 켜짐' : '꺼짐';
    $('#offPersist').className = info.persisted ? 'ok' : '';
    $('#offUsage').textContent = info.usage == null ? '알 수 없음' : `${fmtMB(info.usage)}${info.quota ? ' / ' + fmtMB(info.quota) : ''}`;
    $('#btnPersist').hidden = !!info.persisted || info.persisted == null;

    const all = allFontFamilies(), st = await fontStatuses(all);
    const need = neededFamilies(state);
    const curOk = need.every(f => st[f] && st[f].state === 'full');
    $('#offCur').textContent = !need.length ? '시스템 글꼴(저장 필요 없음)' : need.map(f => `${fontLabel(f)} ${st[f] ? ST_LABEL[st[f].state] : '?'}`).join(' · ');
    $('#offCur').className = curOk ? 'ok' : '';
    $('#offBadge').hidden = !(swOk && curOk);
    const missing = all.filter(f => st[f].state !== 'full');
    const mb = FONTS.filter(f => missing.includes(f.f)).reduce((a, f) => a + (f.kb || 0), 0) / 1024;
    const btn = $('#btnFontAll');
    btn.lastChild.textContent = missing.length ? `전체 글꼴 저장 (약 ${Math.max(1, Math.round(mb))}MB${missing.length < all.length ? ' 남음' : ''})` : '모든 글꼴 저장됨 ✓';
    btn.classList.toggle('done', !missing.length);
    $('#offFonts').replaceChildren(...FONTS.filter(f => f.f !== 'system').map(f => {
      const x = st[f.f];
      return h('li', { class: 'off-font' },
        h('span', { class: 'n' }, h('b', {}, f.n), h('small', {}, `${f.t} · 약 ${f.kb >= 1024 ? (f.kb / 1024).toFixed(1) + 'MB' : f.kb + 'KB'}`)),
        h('em', { class: 'st st-' + x.state }, x.state === 'partial' ? `일부 ${x.have}/${x.total}` : ST_LABEL[x.state]),
        x.state === 'full' ? h('span', { class: 'ok-mark', 'aria-label': '저장됨' }, icon('check'))
          : h('button', { type: 'button', class: 'btn-mini', onclick: () => saveFonts([f.f]) }, '오프라인 저장'));
    }));
  } finally { offBusy = false; }
}
async function saveFonts(list) {
  if (!navigator.onLine) { toast('인터넷에 연결된 뒤 다시 시도해 주세요'); return; }
  requestPersist().then(() => tab === 'settings' && renderOffline());
  const r = await queueFonts(list, { label: 'user' });
  if (r.cancelled) toast('글꼴 저장을 취소했어요');
  else if (r.failed.length) toast(`${r.failed.length}개 글꼴을 저장하지 못했어요. 인터넷을 확인해 주세요`);
  else toast(list.length > 1 ? `글꼴 ${r.ok.length}개를 오프라인용으로 저장했어요` : `‘${fontLabel(list[0])}’을(를) 오프라인용으로 저장했어요`);
  if (tab === 'settings') renderOffline();
}
$('#btnFontAll').addEventListener('click', async () => {
  const st = await fontStatuses(allFontFamilies());
  const missing = allFontFamilies().filter(f => st[f].state !== 'full');
  if (!missing.length) { toast('모든 글꼴이 이미 저장돼 있어요'); return; }
  saveFonts(missing);
});
$('#offJobCancel').addEventListener('click', cancelJobs);
$('#btnPersist').addEventListener('click', async () => {
  const r = await requestPersist();
  toast(r ? '저장소 보호를 켰어요. 브라우저가 저장한 글꼴·데이터를 지우지 않아요' : r === false ? '브라우저가 아직 허용하지 않았어요. 앱을 설치하고 자주 쓰면 허용돼요' : '이 브라우저는 저장소 보호를 지원하지 않아요', 3200);
  renderOffline();
});
onJob((job) => {
  const box = $('#offJob');
  box.hidden = !job;
  if (!job) { if (tab === 'settings') renderOffline(); return; }
  const pct = job.total ? Math.round(job.done / job.total * 100) : 0;
  $('#offJobText').textContent = `${job.label === 'auto' ? '자동 저장' : '저장 중'} ${job.count > 1 ? `(${job.index + 1}/${job.count}) ` : ''}${fontLabel(job.family)} · ${pct}%`;
  $('#offJobBar').style.width = pct + '%';
});
window.addEventListener('online', () => { if (tab === 'settings') renderOffline(); scheduleFontLoad(); });
$('#appVer').textContent = APP_VERSION;

/* ---------- 시작 ---------- */
document.addEventListener('visibilitychange', () => { syncPreviewActive(); if (document.visibilityState === 'hidden') store.saveSettings(state); });
window.addEventListener('pagehide', () => store.saveSettings(state));

buildSwatches();
renderFontGrid();
showAdv(store.get('adv', 'font'));
refresh(true);
showTab('edit');
scheduleFontLoad();
handleHash();
initCustomFonts().then(() => { renderFontGrid(); invalidateAll(); });

if ('serviceWorker' in navigator && window.isSecureContext) {
  const hadController = !!navigator.serviceWorker.controller;
  // updateViaCache:'none' → sw.js는 HTTP 캐시 없이 확인해서 새 버전을 다음 실행에 바로 받는다
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => { /* 오프라인 캐시 없이 동작 */ });
  // 새 버전 서비스 워커가 자리 잡으면 바로 다시 불러온다.
  // (새 index.html + 예전 저장본 JS가 섞이면 새 버튼이 동작하지 않으므로, 한 번 새로 고쳐 모든 파일을 같은 버전으로 맞춘다)
  let reloading = false;
  const reloadNow = () => { if (reloading) return; reloading = true; location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { if (tab === 'settings') renderOffline(); return; }
    if (!isOpen()) { reloadNow(); return; }
    toast('새 버전을 받았어요. 전광판을 닫으면 적용돼요', 3500);
    const wait = setInterval(() => { if (!isOpen()) { clearInterval(wait); reloadNow(); } }, 500);
  });
}
if (isStandalone()) requestPersist(); // 설치된 앱: 브라우저가 저장 데이터를 지우지 않도록 요청(묻지 않고 처리됨)
