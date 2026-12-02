// ===== renderer.js — LED 도트 매트릭스 렌더러 (편집 미리보기·재생·녹화·썸네일 공용) =====
//
// 동작 방식(점 모드):
//  1) 저해상도 캔버스(1px = LED 1개)에 배경·파티클·글자를 그린다. 글자는 별도 캔버스(tx)에서
//     그린 뒤 '선명하게' 옵션이면 알파 임계값으로 켜짐/꺼짐을 뚜렷하게 만든다.
//  2) 메인 캔버스를 꺼진 LED 색(어두운 회색)으로 채우고, 저해상도 캔버스를
//     imageSmoothing 없이 확대해 그린다(픽셀 1개 → 칸 1개).
//  3) 미리 만든 '구멍 뚫린 검정 마스크'(원/사각 구멍 패턴)를 위에 덮어 점 모양을 만든다.
//  4) 빛 번짐: 글자 캔버스를 작은 캔버스에서 blur한 뒤 확대하여 'lighter'로 더한다.
//  점마다 arc()를 그리지 않으므로 화면 전체에 4~5번의 drawImage만으로 끝난다.
// '없음'(부드러운) 모드는 같은 장면을 고해상도에 바로 그린다.
// 칸 나누기: 같은 저해상도 캔버스를 정수 LED 줄/칸 경계로 나누고(점 격자는 하나라 끊김 없음),
//  칸마다 잘라내기(clip) 영역 안에서 자기 글자·움직임·파티클을 그린다.
// 글자 굵기(1~9): 글꼴의 실제 굵기를 먼저 쓰고(fonts.js weightPlan), 모자라는 만큼은
//  - 굵게(6~9): 글자색(단색·그라데이션·글자별 색)으로 글자 외곽을 둥글게 덧그린다(strokeText, lineJoin round).
//  - 얇게(1~4), 점 모드: 글자 모양의 '뼈대'(획 가운데를 지나는 점 1개 폭의 선)를 뽑는다(_drawThinDots → thinDots).
//    칸보다 조금 넓은 레이어에 보통 굵기(5)로 채우기만(외곽선·그림자·이모지 빼고) LED 해상도와 3배 해상도로 그린다.
//    3배 해상도 알파를 켜짐/꺼짐으로 나눠 Zhang-Suen 세선화(지울 때마다 이웃을 다시 확인 → 획이 끊기거나
//    통째로 사라지지 않고 ㅇ·ㅂ의 속 구멍도 유지)를 하고, 세선화가 줄여 버린 획 끝과 지워 버린 짧은 돌기
//    (ㅂ의 귀, ㅛ의 짧은 획)를 원래 모양을 따라 되살린 뒤(extendEnds), LED 격자로 내려 한 번 더 세선화 +
//    계단 모서리 정리 → 모든 획이 점 1개 폭으로 이어진다. 뼈대 점은 LED 해상도 원본에서 주변의 가장 진한
//    픽셀 색을 가져오므로 단색·그라데이션·글자별 색이 그대로 남는다.
//    굵기 2~4는 뼈대를 원래 획 폭에 비례해 넓힌 범위 안의 원래 픽셀만 남긴다(원래 모양 밖으로는 안 커짐).
//    외곽선은 결과 모양을 외곽선 두께만큼 넓힌 테두리 점으로, 그림자는 완성된 레이어를 그릴 때 한 번에.
//    이모지는 깎지 않고 위에 그대로 얹는다. 글자 간격은 보통 굵기 그대로(좁히면 원본 글자끼리 붙는다).
//    픽셀 반복은 칸 크기의 LED 격자(×9)에서만 돌고(보통 한 칸 1~2ms), 작업 버퍼는 렌더러가 한 번 만든 것을
//    계속 쓴다(프레임마다 새로 만드는 것은 getImageData 결과뿐).
//  - 얇게(1~4), 부드러운 화면: 글자 하나씩 작은 작업 영역에 채운 뒤, 같은 글자의 외곽선을 'destination-out'으로
//    그려 안쪽으로 깎는다(벡터라 가장자리가 깨끗함). 굵기 1은 글꼴의 가는 획(fonts.js thinStrokeEm의 85%)이
//    머리카락 두께(글자 크기의 1.2%, 최소 화면 1.4px)만 남을 때까지 깎으므로 획이 통째로 사라지지 않는다.
//    세로획은 가로획보다 굵으므로 그 차이만큼 가로 방향으로만 더 깎는다(hErode: 좌우로 옮긴 자기와 겹치는 부분만 남김).
//    글자마다 깎은 뒤 합치므로 겹치는 글자(필기체 이음·좁은 간격)가 서로를 파먹지 않는다.
//  외곽선·그림자는 굵기가 바뀐 모양을 따라간다(레이어를 쓸 때는 완성된 모양으로 그림자를 한 번에 만든다).

import { fontCss, weightPlan, clearWeightCache, HAIR_EM } from './fonts.js';
import { normalize, zonesOf } from './storage.js';
import {
  computeMotion, effectHeadroom, blockFx, charFx, typewriterState, makeColorer,
  drawBackground, drawParticles, clockText, countdownText, hash,
} from './effects.js';
import { sequenceFrame, seqNeedsFit, seqHeadroom, seqKey } from './sequence.js';

const mk = (w = 1, h = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const seg = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
export const graphemes = (str) => (seg ? Array.from(seg.segment(str), x => x.segment) : Array.from(str));

/* ---------- 글자 폭 측정(큰 기준 크기에서 측정 후 비례 축소) ---------- */
const REF = 200;
const mctx = mk().getContext('2d');
let measureCache = new Map();
function measureW(fontStr, g) {
  const key = fontStr + '\u0001' + g;
  let w = measureCache.get(key);
  if (w === undefined) {
    w = mctx.measureText(g).width;
    if (measureCache.size > 6000) measureCache = new Map();
    measureCache.set(key, w);
  }
  return w;
}
const FIT_MOTIONS = new Set(['static', 'slide', 'up', 'down']);
const HAS_FILTER = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/* 글꼴 파일이 늦게 도착하면 모든 렌더러를 다시 그린다 */
const ALL = new Set();
export function invalidateAll() { measureCache = new Map(); clearWeightCache(); ALL.forEach(r => { r.zst.forEach(z => { z.key = ''; }); r.invalidate(); }); }

/**
 * 칸 사각형(저해상도 캔버스의 정수 좌표). cols×rows 격자, 비율은 s.ratio1/2(%), 구분선 두께 d칸.
 * 반환 {zones:[{x,y,w,h}], dividers:[{x,y,w,h}]}
 */
export function zoneRects(s, cols, rows) {
  const d = s.divider && s.layout !== 'single' ? s.dividerWidth : 0;
  const r1 = s.ratio1 / 100, r2 = s.ratio2 / 100, MIN = 3;
  const cut = (total, r) => Math.min(total - d - MIN, Math.max(MIN, Math.round(total * r - d / 2)));
  const Z = [], D = [];
  switch (s.layout) {
    case 'tb': { const a = cut(rows, r1); Z.push({ x: 0, y: 0, w: cols, h: a }, { x: 0, y: a + d, w: cols, h: rows - a - d }); if (d) D.push({ x: 0, y: a, w: cols, h: d }); break; }
    case 'lr': { const a = cut(cols, r1); Z.push({ x: 0, y: 0, w: a, h: rows }, { x: a + d, y: 0, w: cols - a - d, h: rows }); if (d) D.push({ x: a, y: 0, w: d, h: rows }); break; }
    case 'tmb': {
      let a = Math.max(MIN, Math.round(rows * r1 - d / 2));
      let b = Math.round(rows * (1 - r2) - d / 2);           // 아래 구분선 위치
      a = Math.min(a, rows - 2 * d - 2 * MIN);
      b = Math.min(rows - d - MIN, Math.max(a + d + MIN, b));
      Z.push({ x: 0, y: 0, w: cols, h: a }, { x: 0, y: a + d, w: cols, h: b - a - d }, { x: 0, y: b + d, w: cols, h: rows - b - d });
      if (d) D.push({ x: 0, y: a, w: cols, h: d }, { x: 0, y: b, w: cols, h: d });
      break;
    }
    case 'tlr': {
      const a = cut(rows, r1), c = cut(cols, r2), y2 = a + d, h2 = rows - y2;
      Z.push({ x: 0, y: 0, w: cols, h: a }, { x: 0, y: y2, w: c, h: h2 }, { x: c + d, y: y2, w: cols - c - d, h: h2 });
      if (d) D.push({ x: 0, y: a, w: cols, h: d }, { x: c, y: y2, w: d, h: h2 });
      break;
    }
    default: Z.push({ x: 0, y: 0, w: cols, h: rows });
  }
  return { zones: Z, dividers: D };
}
const EMOJI = /\p{Extended_Pictographic}/u;
const NOFX = { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, a: 1, on: true };
if (typeof document !== 'undefined' && document.fonts && document.fonts.addEventListener) {
  document.fonts.addEventListener('loadingdone', invalidateAll);
}

export class LedRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{width?:number,height?:number,maxDpr?:number}} opts width/height를 주면 고정 해상도(녹화·이미지용)
   */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.fixed = opts.width ? { w: opts.width, h: opts.height } : null;
    this.maxDpr = opts.maxDpr || 2;
    this.lo = mk(); this.loCtx = this.lo.getContext('2d');
    this.tx = mk(); this.txCtx = this.tx.getContext('2d', { willReadFrequently: true });
    this.gl = mk(); this.glCtx = this.gl.getContext('2d');
    this.overlay = null; this.overlayKey = '';
    this.s = normalize({});
    this.zs = [this.s];          // 칸별 그릴 설정
    this.zst = [];               // 칸별 상태(배치 캐시, 시계 문구, 바퀴 수)
    this.prefs = { grid: true };
    this.t = 0; this.playing = true; this.active = false; this.dirty = true; this.still = false;
    this.raf = 0; this.last = 0; this.loops = 0;
    this.geo = null; this.rects = null;
    this.highlight = -1;         // 편집 미리보기에서만: 선택한 칸 테두리
    this.onFrame = null;
    this._tick = this._tick.bind(this);
    if (!this.fixed && 'ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => { this.geo = null; this.invalidate(); });
      this.ro.observe(canvas);
    }
    this._syncZones();
    ALL.add(this);
  }

  /* ----- 공개 API ----- */
  setSettings(s) { this.s = s; this._syncZones(); this.invalidate(); }
  setPrefs(p) { this.prefs = { ...this.prefs, ...p }; this.overlayKey = ''; this.invalidate(); }
  setPlaying(p) { this.playing = !!p; this.last = performance.now(); this.invalidate(); }
  setHighlight(i) { if (this.highlight !== i) { this.highlight = i; this.invalidate(); } }
  resetTime() { this.t = 0; this.loops = 0; this.zst.forEach(z => { z.clockStr = ''; }); this.invalidate(); }
  start() { this.active = true; this.invalidate(); }
  stop() { this.active = false; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  destroy() { this.stop(); if (this.ro) this.ro.disconnect(); ALL.delete(this); }
  invalidate() {
    this.dirty = true;
    if (this.active && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this._tick); }
  }
  /** 정지 장면(가운데, 효과 중립)을 시간 t로 한 번 그린다 — 썸네일용 */
  renderStill(t = 0.4) { this.still = true; const old = this.t; this.t = t; this.draw(); this.t = old; this.still = false; }
  renderAt(t) { const old = this.t; this.t = t; this.draw(); this.t = old; }
  /** 칸 i의 시퀀스 진행 상태 {step, loops} (편집기에서 지금 단계 표시용) */
  seqInfo(i = 0) { const z = this.zst[i]; return z ? { step: z.step, loops: z.loops } : null; }

  /** 화면 좌표(clientX/Y)가 몇 번 칸인지. 칸이 하나면 0 */
  zoneAt(clientX, clientY) {
    const g = this.geo, R = this.rects;
    if (!g || !R || R.zones.length < 2) return 0;
    const b = this.canvas.getBoundingClientRect();
    const px = (clientX - b.left) * this.canvas.width / b.width, py = (clientY - b.top) * this.canvas.height / b.height;
    const x = (px - g.ox) / g.cell, y = (py - g.oy) / g.cell;
    let best = 0, bd = Infinity;
    R.zones.forEach((r, i) => {
      const dx = Math.max(r.x - x, 0, x - (r.x + r.w)), dy = Math.max(r.y - y, 0, y - (r.y + r.h)), dd = dx * dx + dy * dy;
      if (dd < bd) { bd = dd; best = i; }
    });
    return best;
  }

  _syncZones() {
    this.zs = zonesOf(this.s);
    while (this.zst.length < this.zs.length) this.zst.push({ L: null, key: '', clockStr: '', cdDone: false, loops: 0, step: -1 });
    this.zst.length = this.zs.length;
  }

  _tick(now) {
    this.raf = 0;
    if (!this.active) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.playing) this.t += dt;
    if (this.playing || this.dirty) {
      this.dirty = false;
      this.draw();
      if (this.onFrame) this.onFrame(this);
    }
    if (this.playing || this.dirty) this.raf = requestAnimationFrame(this._tick);
  }

  /* ----- 크기·격자 ----- */
  _size() {
    let W, H;
    if (this.fixed) { W = this.fixed.w; H = this.fixed.h; }
    else {
      const dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
      W = Math.round(this.canvas.clientWidth * dpr); H = Math.round(this.canvas.clientHeight * dpr);
    }
    if (W < 2 || H < 2) return null;
    if (this.canvas.width !== W) this.canvas.width = W;
    if (this.canvas.height !== H) this.canvas.height = H;
    return { W, H };
  }
  _geometry(W, H) {
    const s = this.s, key = `${W}x${H}|${s.rows}|${s.dot}`;
    if (this.geo && this.geo.key === key) return this.geo;
    let g;
    if (s.dot === 'none') {
      const cell = H / s.rows, cols = Math.ceil(W / cell), rows = s.rows;
      g = { key, smooth: true, cell, cols, rows, ox: 0, oy: 0, view: { x0: 0, y0: 0, w: W / cell, h: H / cell } };
    } else {
      // 정수 칸 크기 + 화면을 꽉 채우도록 가장자리까지 점을 깐다(레터박스 없음)
      const cell = Math.max(2, Math.round(H / s.rows));
      const rows = Math.ceil(H / cell), cols = Math.ceil(W / cell);
      const ox = Math.floor((W - cols * cell) / 2), oy = Math.floor((H - rows * cell) / 2);
      g = { key, smooth: false, cell, cols, rows, ox, oy, view: { x0: -ox / cell, y0: -oy / cell, w: W / cell, h: H / cell } };
    }
    for (const c of [this.lo, this.tx]) { c.width = g.cols; c.height = g.rows; }
    this.gl.width = g.cols * 2; this.gl.height = g.rows * 2;
    this.geo = g; this.overlayKey = '';
    return g;
  }

  /* ----- 표시할 문구(칸별) ----- */
  _text(s, st) {
    st.cdDone = false;
    if (s.mode === 'clock') {
      if (this.playing || !st.clockStr || this.still) st.clockStr = clockText(s);
      return st.clockStr;
    }
    if (s.mode === 'countdown') {
      const r = countdownText(s, this.still ? 0 : this.t);
      st.cdDone = r.done;
      return r.text;
    }
    return s.text && s.text.trim() ? s.text.replace(/\r/g, '') : ' ';
  }

  /* ----- 글자 배치(실제 잉크 높이로 세로 가운데 정렬 → 아래가 잘리지 않음) ----- */
  _layout(s, st, text, view) {
    const seq = s.anim;
    const fit = this.still || (seq ? seqNeedsFit(seq) : FIT_MOTIONS.has(s.motion));
    const dotMode = !this.geo.smooth;
    const P = weightPlan(s, dotMode);
    const key = [text, s.font, s.weight, P.css, P.grow, P.shrink.toFixed(4), P.hx.toFixed(4), P.thin, dotMode, s.italic, s.size, s.letterSpacing, s.lineHeight, seq ? seqKey(seq) : s.effect + s.effectStrength,
      s.outline ? s.outlineWidth : 0, view.h.toFixed(2), fit ? view.w.toFixed(1) : '-', this.still].join('|');
    if (key === st.key && st.L) return st.L;

    const fstr = fontCss(s, REF, P.css);
    mctx.font = fstr;
    if ('letterSpacing' in mctx) mctx.letterSpacing = '0px';
    const ref = mctx.measureText('가Hg');
    const refAsc = ref.actualBoundingBoxAscent || REF * 0.8, refDesc = ref.actualBoundingBoxDescent || REF * 0.2;
    const pitch = (refAsc + refDesc) * s.lineHeight / 100;
    const ls = (s.letterSpacing / 100) * REF;
    // 굵기 보정: 덧그린 선(grow)만큼 글자 폭을 넓히고, 깎은 만큼(shrink) 조금 좁혀 글자 사이 간격을 유지한다
    const growR = P.grow * REF, extraAdv = growR - P.shrink * REF;

    let rawLines = text.split('\n');
    while (rawLines.length > 1 && !rawLines[rawLines.length - 1].trim()) rawLines.pop();
    let top = Infinity, bottom = -Infinity, maxW = 0, n = 0;
    const lines = rawLines.map((line, i) => {
      const gs = graphemes(line);
      let x = 0;
      const chars = gs.map((g) => { const w = Math.max(0, measureW(fstr, g) + extraAdv); const c = { g, x, w }; x += w + ls; return c; });
      const w = Math.max(0, x - (gs.length ? ls : 0));
      const base = i * pitch;
      if (line.trim()) {
        const m = mctx.measureText(line);
        top = Math.min(top, base - (m.actualBoundingBoxAscent || refAsc));
        bottom = Math.max(bottom, base + (m.actualBoundingBoxDescent || 0));
      }
      maxW = Math.max(maxW, w);
      n += gs.length;
      return { chars, w, base };
    });
    if (!isFinite(top)) { top = -refAsc; bottom = refDesc; }
    const inkH = Math.max(1, bottom - top);
    const head = seq ? seqHeadroom(seq) : effectHeadroom(s);
    const outlineExtra = s.outline ? REF * s.outlineWidth / 100 * 2 : 0;
    const refBlock = (rawLines.length - 1) * pitch + refAsc + refDesc;

    let k = (view.h * s.size / 100) / refBlock;
    // 덧그린 선은 위·아래로 growR/2씩 튀어나온다 → 세로 가운데 정렬·잘림 방지 계산에 포함
    const needH = (inkH + outlineExtra + growR) * head.scale + head.extra * REF;
    if (needH * k > view.h * 0.96) k = view.h * 0.96 / needH;
    if (fit && maxW > 0 && (maxW + outlineExtra) * k * head.scale > view.w * 0.94) {
      const kf = view.w * 0.94 / ((maxW + outlineExtra) * head.scale);
      const moving = seq ? !seqNeedsFit(seq) : !FIT_MOTIONS.has(s.motion);
      // 썸네일(정지 장면)은 너무 작아지지 않게 60%까지만 줄이고 나머지는 앞부분을 보여준다
      k = this.still && moving ? Math.max(kf, k * 0.6) : kf;
    }

    const pad = outlineExtra / 2, padY = pad + growR / 2;
    const L = {
      fontPx: REF * k, w: (maxW + outlineExtra) * k, h: (inkH + outlineExtra + growR) * k, n,
      gx: extraAdv / 2 * k,                       // 글자를 넓힌 칸 안에서 가운데에 그리기
      css: P.css, emoji: EMOJI.test(text),
      wt: { grow: P.grow, shrink: P.shrink, thin: P.thin, stem: P.stem, hx: P.hx, sv: P.sv },   // 글자 크기 대비(em) — 그릴 때 fontPx를 곱한다
      lines: lines.map(l => ({
        x0: ((maxW - l.w) / 2 + pad) * k, base: (l.base - top + padY) * k,
        chars: l.chars.map(c => ({ g: c.g, x: c.x * k, w: c.w * k })),
      })),
    };
    st.L = L; st.key = key;
    return L;
  }

  /* ----- 칸 하나의 이번 장면(frame) 계산: 위치·확대·투명도·글자 효과·색 ----- */
  _frame(s, st, L, view, t) {
    const still = this.still;
    if (s.anim && !still) {
      const r = sequenceFrame(s.anim, t, { block: L, view, n: L.n });
      st.loops = r.loops; st.step = r.step;
      const f = r.f, sp = f.st;
      f.colorS = sp.color === 'keep' ? s : { ...s, colorMode: sp.color, color: sp.colorVal };
      f.on = f.on && !(st.cdDone && Math.floor(t * 4) % 2 === 1);
      return f;
    }
    const pos = computeMotion(s, t, L, view, still);
    const bfx = blockFx(s, t, still);
    const tw = s.effect === 'typewriter' && !still ? typewriterState(s, t, L.n) : null;
    st.loops = (tw && s.motion === 'static') ? tw.loops : pos.loops;
    st.step = -1;
    const blinking = (s.blink || st.cdDone) && !still;
    return {
      x: pos.x, y: pos.y, scale: bfx.scale, alpha: bfx.alpha, rot: bfx.rot, tw: tw ? tw.count : Infinity,
      chr: null, scatter: 0, fxS: still ? null : s, fxT: t, colorS: s,
      on: !blinking || Math.floor(t * (s.blink ? s.blinkRate : 2) * 2) % 2 === 0,
    };
  }

  /* ----- 글자 그리기(점 단위 좌표) -----
   * r: 칸 사각형(점 단위). 굵기 보정에 레이어가 필요할 때 레이어 크기·위치를 정한다. */
  _drawText(ctx, scale, L, fr, t, view, r) {
    const s = fr.colorS, fp = L.fontPx, thin = L.wt.thin;
    const ow = s.outline ? s.outlineWidth / 100 * fp * 2 : 0;    // 외곽선 선 굵기(바깥으로 보이는 폭은 절반)
    if (thin && r && !this.geo.smooth) {                         // 점 모드 얇게: LED 격자에서 뼈대 뽑기
      this._drawThinDots(ctx, L, fr, t, view, r, ow);
      return fr.alpha;
    }
    const grow = L.wt.grow * fp;                                 // 점 단위
    let shrink = L.wt.shrink * fp, hx = 0;
    if (thin) {
      // 가장 가는 획이 머리카락 두께(글자 크기 비례, 최소 화면 1.4px)보다 얇아지지 않게 깎는 양을 묶는다
      const hair = Math.max(HAIR_EM * fp, 1.4 / this.geo.cell);
      shrink = Math.min(shrink, Math.max(0, (L.wt.stem * fp - hair) / 2));
      // 가로로만 더 깎는 양: 세로획(sv)이 머리카락보다 얇아지지 않게
      hx = Math.min(L.wt.hx * fp, Math.max(0, (L.wt.sv * fp - 2 * shrink - hair) / 2));
    }
    const doShrink = shrink * scale >= 0.12;
    if (hx * scale < 0.5) hx = 0;
    if (r && (doShrink || hx > 0 || (grow > 0 && s.shadow))) {
      this._drawLayered(ctx, scale, L, fr, t, view, r, grow, doShrink || hx > 0 ? shrink : 0, ow, hx);
      return fr.alpha;
    }
    // 바로 그리기: [외곽선] → [굵게 덧그리기] → 채우기. 그림자는 맨 처음 단계에만(예전과 같음)
    const passes = [];
    if (s.outline) passes.push({ kind: 'stroke', lw: ow + grow });
    if (grow > 0) passes.push({ kind: 'grow', lw: grow });
    passes.push({ kind: 'fill' });
    passes.forEach((p, pi) => {
      ctx.save();
      if (s.shadow && pi === 0) {
        ctx.shadowColor = s.shadowColor;
        ctx.shadowBlur = s.shadowBlur / 100 * fp * scale * 0.5;
        ctx.shadowOffsetX = ctx.shadowOffsetY = s.shadowOffset / 100 * fp * scale;
      }
      this._glyphPass(ctx, scale, 0, 0, L, fr, t, view, p);
      ctx.restore();
    });
    return fr.alpha;
  }

  /**
   * 글자 하나하나를 그리는 공용 반복(움직임·회전·글자 효과·타자기·글자별 색 모두 여기서).
   * (ox, oy): 대상 캔버스 원점의 픽셀 좌표(레이어에 그릴 때 사용).
   * p.kind: fill 채우기 | grow 글자색 덧그리기 | stroke 외곽선 | ofill 외곽선 색으로 채우기+선(p.lw)
   *         erode 글자색으로 채운 뒤 p.lw/2만큼 안쪽으로 깎아서 ctx에 얹기(p.S: 같은 크기의 작업 레이어)
   * p.emoji: 없으면 모든 글자, false = 이모지 빼고, true = 이모지만(점 모드 얇게에서 이모지는 깎지 않으려고)
   */
  _glyphPass(ctx, scale, ox, oy, L, fr, t, view, p) {
    const s = fr.colorS, still = this.still, fp = L.fontPx, kind = p.kind;
    ctx.setTransform(scale, 0, 0, scale, -ox, -oy);
    ctx.font = fontCss(s, fp, L.css);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const emo = p.emoji;    // undefined = 모두, false = 이모지 빼고, true = 이모지만
    const bx = fr.x, by = fr.y;
    ctx.translate(bx, by);
    const transformed = fr.scale !== 1 || fr.rot !== 0;
    if (transformed) {
      ctx.translate(L.w / 2, L.h / 2); ctx.rotate(fr.rot); ctx.scale(fr.scale, fr.scale); ctx.translate(-L.w / 2, -L.h / 2);
    }
    const col = (kind === 'fill' || kind === 'grow' || kind === 'erode') ? makeColorer(ctx, s, t, L, view.w, still) : null;
    const tw = fr.tw, gx = L.gx || 0;
    const cull = !transformed && !fr.chr;
    const minX = view.x0 - bx - fp, maxX = view.x0 + view.w - bx + fp;
    if (kind === 'stroke' || kind === 'ofill') { ctx.strokeStyle = ctx.fillStyle = s.outlineColor; ctx.lineWidth = p.lw; }
    else if (col.fill) { ctx.fillStyle = ctx.strokeStyle = col.fill; if (kind === 'grow') ctx.lineWidth = p.lw; }
    else if (kind === 'grow') ctx.lineWidth = p.lw;
    let sc = null, cw = 0;
    if (kind === 'erode') {
      sc = p.S.cx;
      sc.font = ctx.font; if ('letterSpacing' in sc) sc.letterSpacing = '0px';
      sc.textBaseline = 'alphabetic'; sc.textAlign = 'left'; sc.lineJoin = 'round'; sc.lineCap = 'round';
    }
    const CW = ctx.canvas.width, CH = ctx.canvas.height, plw = p.lw || 0, padX = fp * 0.6 + plw, top = fp * 1.25 + plw, bot = fp * 0.55 + plw;
    const paint = (g, x, y) => {
      if (kind === 'fill') ctx.fillText(g, x, y);
      else if (kind === 'ofill') { ctx.fillText(g, x, y); if (p.lw > 0) ctx.strokeText(g, x, y); }
      else if (kind === 'erode') {
        // 이 글자가 차지할 화면 영역(변환 적용)만 작업 레이어에서 쓴다
        const T = ctx.getTransform();
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [u, v] of [[x - padX, y - top], [x + cw + padX, y - top], [x - padX, y + bot], [x + cw + padX, y + bot]]) {
          const X = T.a * u + T.c * v + T.e, Y = T.b * u + T.d * v + T.f;
          if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
        }
        x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
        x1 = Math.min(CW, Math.ceil(x1)); y1 = Math.min(CH, Math.ceil(y1));
        if (x1 <= x0 || y1 <= y0) return;
        sc.setTransform(1, 0, 0, 1, 0, 0); sc.globalCompositeOperation = 'source-over'; sc.globalAlpha = 1;
        sc.clearRect(x0, y0, x1 - x0, y1 - y0);
        sc.setTransform(T);
        sc.globalAlpha = ctx.globalAlpha; sc.fillStyle = ctx.fillStyle;
        sc.fillText(g, x, y);
        if (!EMOJI.test(g)) {   // 컬러 이모지는 깎지 않는다(외곽선이 없는 그림 글자)
          if (p.lw > 0) {   // lineWidth 0은 무시되고 이전 값이 남으므로 아예 건너뛴다
            sc.globalAlpha = 1; sc.globalCompositeOperation = 'destination-out'; sc.lineWidth = p.lw;
            sc.strokeText(g, x, y);
          }
          if (p.hx > 0) hErode(sc, x0, y0, x1 - x0, y1 - y0, p.hx);
        }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
        ctx.drawImage(p.S, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
        ctx.restore();
      } else ctx.strokeText(g, x, y);
    };
    let gi = 0;
    for (const line of L.lines) {
      const y = line.base;
      for (const ch of line.chars) {
        const idx = gi++;
        if (idx >= tw) continue;
        const cx = line.x0 + ch.x;
        if (cull && (cx + ch.w < minX || cx > maxX)) continue;
        if (ch.g === ' ') continue;
        if (emo !== undefined && EMOJI.test(ch.g) !== emo) continue;
        const fx = fr.fxS ? charFx(fr.fxS, idx, fr.fxT, fp, still) : NOFX;
        if (!fx.on || fx.a <= 0.01) continue;
        let sc = 1, ca = 1, ddx = 0, ddy = 0;
        if (fr.chr) { const m = fr.chr(idx, cx + ch.w / 2 - L.w / 2, y - fp * 0.35 - L.h / 2, fp); if (!m) continue; sc = m.sc; ca = m.a; ddx = m.dx; ddy = m.dy; }
        const a = fr.alpha * fx.a * ca;
        if (a <= 0.01) continue;
        ctx.globalAlpha = Math.min(1, a);
        cw = ch.w;
        if (col && col.per) ctx.fillStyle = ctx.strokeStyle = col.per(idx, cx + ch.w / 2);
        if (fx.sx !== 1 || fx.sy !== 1 || fx.rot || sc !== 1) {
          const mx = cx + ch.w / 2, my = y - fp * 0.35;
          ctx.save();
          ctx.translate(mx + fx.dx + ddx, my + fx.dy + ddy); ctx.rotate(fx.rot); ctx.scale(fx.sx * sc, fx.sy * sc); ctx.translate(-mx, -my);
          paint(ch.g, cx + gx, y);
          ctx.restore();
        } else paint(ch.g, cx + gx + fx.dx + ddx, y + fx.dy + ddy);
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * 굵기 보정용 레이어(칸 크기 + 여백). 점 모드(저해상도)와 부드러운 화면(고해상도)은 따로 두고,
   * 필요한 크기보다 작을 때만 키운다(칸마다·프레임마다 캔버스를 다시 만들지 않게). 왼쪽 위 (w×h)만 쓴다.
   */
  _layer(i, w, h, hi, clear = true) {
    if (!this.layers) this.layers = [];
    const j = i + (hi ? 3 : 0);
    let c = this.layers[j];
    // 6·7번은 점 모드 얇게 전용(매 프레임 getImageData로 읽으므로 willReadFrequently)
    if (!c) { c = this.layers[j] = mk(w, h); c.cx = c.getContext('2d', j >= 6 ? { willReadFrequently: true } : undefined); }
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    const x = c.cx;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetX = x.shadowOffsetY = 0;
    x.imageSmoothingEnabled = true;
    if (clear) x.clearRect(0, 0, c.width, c.height);
    return c;
  }

  /**
   * 레이어로 그리기(얇게 깎기, 또는 굵게 + 그림자).
   * 완성된 글자 모양을 대상 캔버스에 한 번에 올리므로 그림자도 바뀐 모양 그대로 생긴다.
   */
  _drawLayered(ctx, scale, L, fr, t, view, r, grow, shrink, ow, hx = 0) {
    const s = fr.colorS, fp = L.fontPx, HX = hx * scale;
    if ((shrink > 0 || HX > 0) && !s.outline && !s.shadow) {
      // 가장 흔한 경우(외곽선·그림자 없음): 깎은 글자를 대상 캔버스에 바로 얹는다(칸 잘라내기는 대상의 clip이 처리)
      const S = this._layer(1, ctx.canvas.width, ctx.canvas.height, scale > 1.5, false);
      ctx.save();
      this._glyphPass(ctx, scale, 0, 0, L, fr, t, view, { kind: 'erode', lw: shrink * 2, hx: HX, S });
      ctx.restore();
      return;
    }
    const shPad = s.shadow ? s.shadowOffset / 100 * fp + s.shadowBlur / 100 * fp * 0.5 : 0;
    const m = Math.ceil(shrink + hx + shPad) + 1;                     // 칸 밖 여백(점): 칸 가장자리에서 잘린 글자가 깎이지 않게
    const ox = Math.floor((r.x - m) * scale), oy = Math.floor((r.y - m) * scale);
    const w = Math.max(1, Math.ceil((r.x + r.w + m) * scale) - ox), h = Math.max(1, Math.ceil((r.y + r.h + m) * scale) - oy);
    const hi = scale > 1.5, F = this._layer(0, w, h, hi), fc = F.cx;
    let out = F;
    if (shrink > 0 || HX > 0) {
      // 글자마다 채우고 안쪽으로 깎아서 F에 모은다
      const S = this._layer(1, w, h, hi, false);   // 글자마다 자기 영역만 지우고 쓴다
      this._glyphPass(fc, scale, ox, oy, L, fr, t, view, { kind: 'erode', lw: shrink * 2, hx: HX, S });
      if (s.outline) {
        // 외곽선: 원래 모양을 외곽선 색으로 채우고 (외곽선 굵기 - 깎은 양×2)로 선을 그린 뒤, 깎인 글자를 위에 얹는다
        // → 외곽선의 보이는 폭은 그대로, 바깥 가장자리는 깎인 글자를 따라 안쪽으로 들어온다
        const O = this._layer(2, w, h, hi);
        this._glyphPass(O.cx, scale, ox, oy, L, fr, t, view, { kind: 'ofill', lw: Math.max(0, ow - 2 * shrink) });
        hErode(O.cx, 0, 0, w, h, HX);   // 외곽선 바깥 가장자리도 글자처럼 가로로 더 들어오게
        O.cx.setTransform(1, 0, 0, 1, 0, 0);
        O.cx.globalAlpha = 1;
        O.cx.drawImage(F, 0, 0);
        out = O;
      }
    } else {
      if (s.outline) this._glyphPass(fc, scale, ox, oy, L, fr, t, view, { kind: 'stroke', lw: ow + grow });
      if (grow > 0) this._glyphPass(fc, scale, ox, oy, L, fr, t, view, { kind: 'grow', lw: grow });
      this._glyphPass(fc, scale, ox, oy, L, fr, t, view, { kind: 'fill' });
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (s.shadow) {
      ctx.shadowColor = s.shadowColor;
      ctx.shadowBlur = s.shadowBlur / 100 * fp * scale * 0.5;
      ctx.shadowOffsetX = ctx.shadowOffsetY = s.shadowOffset / 100 * fp * scale;
    }
    ctx.drawImage(out, 0, 0, w, h, ox, oy, w, h);
    ctx.restore();
  }

  /**
   * 점 모드 얇게(굵기 1~4): 칸 + 여백 크기의 레이어에 보통 굵기로 채우기만 LED 해상도와 3배 해상도로 그린 뒤
   * thinDots()로 뼈대를 뽑아(굵기 2~4는 조금 되살려) LED 해상도 레이어에 쓰고,
   * 대상 캔버스(칸 clip 적용됨)에 그림자와 함께 얹는다.
   * 여백(m)은 칸 가장자리에서 잘린 획의 끝이 세선화로 짧아지지 않게 하려는 것(칸 밖은 어차피 잘림).
   */
  _drawThinDots(ctx, L, fr, t, view, r, ow) {
    const s = fr.colorS, fp = L.fontPx;
    const R = Math.max(0.5, L.wt.stem * fp / 2);                   // 원래 세로획의 반폭(점)
    const m = Math.ceil(R * 2) + 2;
    const ox = r.x - m, oy = r.y - m, w = r.w + 2 * m, h = r.h + 2 * m;
    // 원래 모양은 LED 해상도로(색·굵기 2~4의 범위), 뼈대용 원본은 THIN_SS배 해상도로 그린다(LED 1점짜리 틈도 또렷하게)
    const SS = THIN_SS, F = this._layer(6, w * SS, h * SS, false), G = this._layer(7, w, h, false), fc = G.cx;
    const pass = { kind: 'fill', emoji: L.emoji ? false : undefined };
    this._glyphPass(F.cx, SS, ox * SS, oy * SS, L, fr, t, view, pass);
    this._glyphPass(fc, 1, ox, oy, L, fr, t, view, pass);
    const src = F.cx.getImageData(0, 0, w * SS, h * SS), out = fc.getImageData(0, 0, w, h);
    if (!this.thinBuf) this.thinBuf = {};
    thinDots(src.data, out.data, w, h, L.wt.thin, R, fr.alpha, s.outline ? { rgb: rgbOf(s.outlineColor), r: Math.max(1, ow / 2) } : null, this.thinBuf);
    fc.putImageData(out, 0, 0);
    if (L.emoji) this._glyphPass(fc, 1, ox, oy, L, fr, t, view, { kind: 'fill', emoji: true });
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (s.shadow) {
      ctx.shadowColor = s.shadowColor;
      ctx.shadowBlur = s.shadowBlur / 100 * fp * 0.5;
      ctx.shadowOffsetX = ctx.shadowOffsetY = s.shadowOffset / 100 * fp;
    }
    ctx.drawImage(G, 0, 0, w, h, ox, oy, w, h);
    ctx.restore();
  }

  /* ----- 점 마스크·스캔라인 오버레이(캐시) ----- */
  _getOverlay(g, W, H) {
    const s = this.s, key = `${g.key}|${s.gap}|${s.scanline}|${s.dot}`;
    if (this.overlay && this.overlayKey === key) return this.overlay;
    let c;
    if (g.smooth) {
      if (!s.scanline) { this.overlay = null; this.overlayKey = key; return null; }
      c = mk(W, H); const o = c.getContext('2d');
      o.fillStyle = 'rgba(0,0,0,0.28)';
      for (let y = 0; y < H; y += 3) o.fillRect(0, y, W, 1);
      vignette(o, W, H);
    } else {
      const bw = g.cols * g.cell, bh = g.rows * g.cell, cell = g.cell;
      c = mk(bw, bh); const o = c.getContext('2d');
      o.fillStyle = '#000'; o.fillRect(0, 0, bw, bh);
      const tile = mk(cell, cell), tc = tile.getContext('2d');
      const r = Math.max(0.6, cell * (1 - s.gap / 100) / 2);
      tc.fillStyle = '#fff';
      if (s.dot === 'square') {
        const x = cell / 2 - r, rr = Math.min(r * 0.3, cell * 0.12);
        tc.beginPath();
        if (tc.roundRect) tc.roundRect(x, x, r * 2, r * 2, rr); else tc.rect(x, x, r * 2, r * 2);
        tc.fill();
      } else { tc.beginPath(); tc.arc(cell / 2, cell / 2, r, 0, Math.PI * 2); tc.fill(); }
      o.globalCompositeOperation = 'destination-out';
      o.fillStyle = o.createPattern(tile, 'repeat');
      o.fillRect(0, 0, bw, bh);
      o.globalCompositeOperation = 'source-over';
      if (s.scanline) {
        o.fillStyle = 'rgba(0,0,0,0.38)';
        for (let y = 0; y < g.rows; y++) o.fillRect(0, y * cell + cell * 0.6, bw, Math.max(1, cell * 0.22));
        vignette(o, bw, bh);
      }
    }
    this.overlay = c; this.overlayKey = key;
    return c;
  }

  /* ----- 칸별 이번 장면 준비 ----- */
  _prepare(g) {
    const R = zoneRects(this.s, g.cols, g.rows), V = g.view, t = this.t;
    this.rects = R;
    let loops = Infinity;
    const out = R.zones.map((r, i) => {
      const s = this.zs[i], st = this.zst[i];
      const x0 = Math.max(r.x, V.x0), y0 = Math.max(r.y, V.y0);
      const view = { x0, y0, w: Math.max(1, Math.min(r.x + r.w, V.x0 + V.w) - x0), h: Math.max(1, Math.min(r.y + r.h, V.y0 + V.h) - y0) };
      const text = this._text(s, st);
      const L = this._layout(s, st, text, view);
      const fr = this._frame(s, st, L, view, t);
      loops = Math.min(loops, st.loops);
      return { r, s, view, L, fr };
    });
    this.loops = isFinite(loops) ? loops : 0;
    return out;
  }

  /* ----- 한 프레임 그리기 ----- */
  draw() {
    const size = this._size();
    if (!size) return;
    const { W, H } = size, s = this.s, ctx = this.ctx, t = this.t;
    const g = this._geometry(W, H);
    const Z = this._prepare(g);
    const anyOn = Z.some(z => z.fr.on);
    const glow = s.glow / 100;
    const divs = this.rects.dividers;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';

    if (g.smooth) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.setTransform(g.cell, 0, 0, g.cell, 0, 0);
      drawBackground(ctx, s, g.view.w, g.view.h);
      for (const z of Z) {
        ctx.save(); clipRect(ctx, z.r);
        drawParticles(ctx, z.s, t, z.view, false);
        if (z.fr.on) this._drawText(ctx, g.cell, z.L, smoothScatter(z.fr), t, z.view, z.r);
        ctx.restore();
      }
      if (divs.length) { ctx.setTransform(g.cell, 0, 0, g.cell, 0, 0); drawDividers(ctx, s, divs); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (glow > 0 && (anyOn || divs.length)) {
        const tc = this.txCtx;
        tc.setTransform(1, 0, 0, 1, 0, 0);
        tc.clearRect(0, 0, g.cols, g.rows);
        for (const z of Z) {
          if (!z.fr.on) continue;
          tc.save(); clipRect(tc, z.r);
          this._drawText(tc, 1, z.L, smoothScatter(z.fr), t, z.view, z.r);
          tc.restore();
        }
        drawDividers(tc, s, divs);
        this._glow(ctx, g, 0, 0, g.cols * g.cell, g.rows * g.cell, glow);
      }
      const ov = this._getOverlay(g, W, H);
      if (ov) ctx.drawImage(ov, 0, 0);
      this._drawHighlight(ctx, g);
      return;
    }

    // 1) 저해상도 장면
    const lc = this.loCtx, tc = this.txCtx;
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalAlpha = 1; lc.clearRect(0, 0, g.cols, g.rows);
    drawBackground(lc, s, g.cols, g.rows);
    for (const z of Z) {
      if (z.s.particles === 'none') continue;
      lc.save(); clipRect(lc, z.r); drawParticles(lc, z.s, t, z.view, true); lc.restore();
    }
    tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, g.cols, g.rows);
    for (const z of Z) {
      if (!z.fr.on) continue;
      tc.save(); clipRect(tc, z.r);
      const a0 = this._drawText(tc, 1, z.L, z.fr, t, z.view, z.r);
      tc.restore();
      if (s.crisp) crispen(tc, z.r, a0);
      if (z.fr.scatter > 0) scatterDots(tc, z.r, z.fr, z.L);
    }
    drawDividers(tc, s, divs);
    lc.drawImage(this.tx, 0, 0);
    // 2) 꺼진 LED 바탕 + 확대
    const bw = g.cols * g.cell, bh = g.rows * g.cell;
    const lv = Math.round(s.bgDotLevel * 2.55);
    ctx.fillStyle = (s.bgDots && this.prefs.grid) ? `rgb(${lv},${lv},${lv})` : '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.lo, 0, 0, g.cols, g.rows, g.ox, g.oy, bw, bh);
    // 3) 점 모양 마스크
    ctx.drawImage(this._getOverlay(g, W, H), g.ox, g.oy);
    // 4) 빛 번짐
    if (glow > 0 && (anyOn || divs.length)) this._glow(ctx, g, g.ox, g.oy, bw, bh, glow);
    this._drawHighlight(ctx, g);
  }

  /** 편집 미리보기 전용: 선택한 칸에 얇은 테두리(재생 화면에서는 highlight=-1이라 안 그림) */
  _drawHighlight(ctx, g) {
    const R = this.rects;
    if (this.highlight < 0 || !R || R.zones.length < 2) return;
    const r = R.zones[Math.min(this.highlight, R.zones.length - 1)];
    const lw = Math.max(2, Math.round(this.canvas.width / Math.max(1, this.canvas.clientWidth || this.canvas.width) * 1.5));
    const x = Math.max(0, g.ox + r.x * g.cell) + lw / 2, y = Math.max(0, g.oy + r.y * g.cell) + lw / 2;
    const x2 = Math.min(this.canvas.width, g.ox + (r.x + r.w) * g.cell) - lw / 2, y2 = Math.min(this.canvas.height, g.oy + (r.y + r.h) * g.cell) - lw / 2;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#ffb224'; ctx.lineWidth = lw;
    ctx.setLineDash([lw * 3, lw * 2]);
    ctx.strokeRect(x, y, x2 - x, y2 - y);
    ctx.restore();
  }

  _glow(ctx, g, x, y, w, h, glow) {
    const gc = this.glCtx, gw = this.gl.width, gh = this.gl.height;
    gc.setTransform(1, 0, 0, 1, 0, 0);
    gc.clearRect(0, 0, gw, gh);
    gc.imageSmoothingEnabled = true;
    if (HAS_FILTER) gc.filter = 'blur(1.6px)';
    gc.drawImage(this.tx, 0, 0, gw, gh);
    if (HAS_FILTER) gc.filter = 'none';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, glow * 0.95);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.gl, x, y, w, h);
    ctx.restore();
  }

  /** 현재 프레임 PNG Blob */
  toBlob(type = 'image/png') {
    return new Promise(res => this.canvas.toBlob(res, type));
  }
}

function clipRect(c, r) { c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip(); }
function drawDividers(c, s, divs) {
  if (!divs.length) return;
  c.save(); c.globalAlpha = 1; c.fillStyle = s.dividerColor;
  for (const d of divs) c.fillRect(d.x, d.y, d.w, d.h);
  c.restore();
}
/** 부드러운(점 없음) 모드의 흩어지기: 글자 단위로 바깥으로 날아간다 */
function smoothScatter(fr) {
  if (!(fr.scatter > 0)) return fr;
  const p = fr.scatter, k = 0.5 + (fr.st ? fr.st.strength : 50) / 100;
  return { ...fr, chr: (i, dx, dy, fp) => {
    const d = Math.hypot(dx, dy) || 1, j = hash(i * 17 + 3) - 0.5;
    const ang = Math.atan2(dy, dx) + j * 0.9, dist = Math.pow(p, 1.3) * fp * (2 + 4 * hash(i * 29 + 1)) * k * (0.6 + d / (d + fp));
    return { sc: 1 - p * 0.5, a: 1 - p, dx: Math.cos(ang) * dist, dy: Math.sin(ang) * dist + p * p * fp };
  } };
}
/** 점 모드의 흩어지기: 켜진 LED 점 하나하나가 글자 중심에서 바깥으로 튀어 나가며 꺼진다 */
function scatterDots(c, r, fr, L) {
  const p = fr.scatter;
  if (r.w < 1 || r.h < 1) return;
  const img = c.getImageData(r.x, r.y, r.w, r.h), src = img.data, out = c.createImageData(r.w, r.h), dst = out.data;
  const cx = fr.x + L.w / 2 - r.x, cy = fr.y + L.h / 2 - r.y;
  const k = (0.5 + (fr.st ? fr.st.strength : 50) / 100) * Math.max(r.w, r.h) * 0.7;
  const pe = Math.pow(p, 1.4), fade = 1 - p;
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const i = (y * r.w + x) * 4;
      if (src[i + 3] === 0) continue;
      const h1 = hash((y + r.y) * 4099 + x + r.x), h2 = hash((x + r.x) * 7919 + y + r.y + 11);
      const ang = Math.atan2(y - cy, x - cx) + (h2 - 0.5) * 1.2;
      const dist = pe * k * (0.3 + h1);
      const nx = Math.round(x + Math.cos(ang) * dist), ny = Math.round(y + Math.sin(ang) * dist + pe * 3);
      if (nx < 0 || ny < 0 || nx >= r.w || ny >= r.h) continue;
      const j = (ny * r.w + nx) * 4;
      dst[j] = src[i]; dst[j + 1] = src[i + 1]; dst[j + 2] = src[i + 2];
      dst[j + 3] = Math.max(dst[j + 3], Math.round(src[i + 3] * fade));
    }
  }
  c.putImageData(out, r.x, r.y);
}

/* ---------- 점 모드 얇게: LED 격자 세선화 ---------- */
/** CSS 색 → [r,g,b] (외곽선 색. 1×1 캔버스로 한 번만 풀어서 캐시) */
const rgbCache = new Map();
let rgbCtx = null;
/**
 * 가로 방향으로만 깎기(제자리): 영역 안의 모양을 왼쪽·오른쪽으로 d(화면 px)만큼 옮긴 자기 자신과 겹치는 부분만 남긴다.
 * 1, 2, 4…px씩 두 배로 늘려 겹치므로(합이 d) 그리기 몇 번이면 끝나고, 그 사이의 좁은 틈도 건너뛰지 않는다.
 */
function hErode(cx, x0, y0, w, h, d) {
  if (!(d > 0) || w <= 0 || h <= 0) return;
  cx.save();
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = 'destination-in';
  cx.beginPath(); cx.rect(x0, y0, w, h); cx.clip();
  for (let done = 0, k = 1; done < d - 1e-3; k *= 2) {
    const a = Math.min(k, d - done);
    cx.drawImage(cx.canvas, x0, y0, w, h, x0 + a, y0, w, h);
    cx.drawImage(cx.canvas, x0, y0, w, h, x0 - a, y0, w, h);
    done += a;
  }
  cx.restore();
}
function rgbOf(col) {
  let v = rgbCache.get(col);
  if (v) return v;
  v = [255, 255, 255];
  try {
    if (!rgbCtx) { const c = mk(1, 1); rgbCtx = c.getContext('2d', { willReadFrequently: true }); }
    rgbCtx.clearRect(0, 0, 1, 1); rgbCtx.fillStyle = '#fff'; rgbCtx.fillStyle = col; rgbCtx.fillRect(0, 0, 1, 1);
    const d = rgbCtx.getImageData(0, 0, 1, 1).data; v = [d[0], d[1], d[2]];
  } catch { /* 기본 흰색 */ }
  if (rgbCache.size > 64) rgbCache.clear();
  rgbCache.set(col, v);
  return v;
}
/** 반지름 rad인 원 안의 정수 오프셋 [dx,dy,...] (캐시). rad < 1이면 2×2(오른쪽·아래로 한 점) */
const diskCache = new Map();
function disk(rad) {
  const key = rad < 1 ? 0 : Math.round(rad * 4) / 4;
  let o = diskCache.get(key);
  if (o) return o;
  const a = [];
  if (key === 0) a.push(0, 0, 1, 0, 0, 1, 1, 1);
  else {
    const n = Math.floor(key), rr = key * key + 0.01;
    for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) if (dx * dx + dy * dy <= rr) a.push(dx, dy);
  }
  o = Int8Array.from(a);
  diskCache.set(key, o);
  return o;
}
/** 렌더러가 계속 쓰는 작업 버퍼(필요한 크기보다 작을 때만 키운다) */
function buf(B, name, Type, n) {
  let a = B[name];
  if (!a || a.length < n) a = B[name] = new Type(Math.max(n, a ? a.length * 1.5 | 0 : 0));
  return a;
}
// 굵기 2~4: 뼈대를 원래 획 반폭(R)의 몇 배만큼 넓힐지와 최소 반지름(점)
const THIN_FRAC = [0, 0, 0.3, 0.55, 0.8], THIN_MIN = [0, 0, 0.5, 1, 1.5];
const THIN_SS = 3;       // 뼈대를 뽑을 원본 해상도(LED 1점 = SS×SS px)
/**
 * 뼈대 늘이기(제자리, 고해상도 격자). 세선화는 획 끝을 반폭만큼 짧게 만들고, 그 자리의 획 폭보다 짧게 튀어나온
 * 부분(검은고딕 '빛'의 ㅂ 위쪽 두 귀, ㅛ의 짧은 두 획 같은 돌기)을 지워 버린다.
 * O: 세선화 전 원래 모양, D: O의 체임퍼 거리(×3), SS: 고해상도 배율, RS: 원래 세로획 반폭(px).
 *  1) 끝점(이웃 1개): 길을 거슬러 올라가 방향(8방향)을 정하고 원래 모양 끝까지 늘인다(다른 획에 닿으면 멈춤).
 *     갈림길 바로 옆의 짧은 잔가지는 — 가로·세로 방향이면 1점 이상 더 뻗을 수 있을 때(ㅂ의 귀),
 *     사선이면(굵은 획 모서리마다 생기는 잔가지) 늘인 끝이 다른 뼈대로 설명되지 않을 만큼 튀어나왔을 때만.
 *  2) 돌기: 돌기 방향과 수직으로 곧게 지나가는 뼈대 점에서 가로·세로로 원래 모양을 따라가 보고,
 *     그 자리 반폭(D)보다 1점(SS px) 이상 더 길거나 — 획이 뭉툭해 반폭이 큰 작은 글씨에서는 돌기 양옆의 원래 높이보다
 *     1점 이상 더 솟았으면 — 그리고 획 폭 바깥의 그 돌기 영역에 뼈대 가지가 없으면 돌기 끝 폭의 가운데에서
 *     뼈대까지 곧은 한 줄을 긋는다(뼈대 옆에 닿으면 이어진 것으로 봄. 그 뒤로는 돌기 영역에 뼈대가 있으므로 다시 긋지 않음).
 *     ㄱ의 꺾인 모서리처럼 반폭 안에서 끝나거나, ㅇ의 둥근 획처럼 돌기 영역에 이미 뼈대가 지나가는 곳은 그대로.
 */
const NB8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const rayBuf = { ray: null };
function extendEnds(M, on, n, W2, H2, O, D, SS, RS) {
  const nb = NB8.map(([x, y]) => y * W2 + x);
  const cnt = (p) => { let c = 0; for (let i = 0; i < 8; i++) c += M[p + nb[i]]; return c; };
  const ray = buf(rayBuf, 'ray', Int32Array, W2 + H2), path = buf(rayBuf, 'path', Int32Array, 64);
  // 끝(tip)이 지금 뼈대로 '설명되지 않는지': 어떤 뼈대 점 s에서도 (거리 - s 자리 반폭)이 thr 이상이면 참.
  // 굵은 획의 바깥 모서리(반폭의 41%만 남음)를 향한 사선 잔가지를 거른다.
  const thrDg = Math.max(SS, 0.6 * RS), Rw = Math.ceil(thrDg + RS * 1.6);
  const uncovered = (tip, thr) => {
    const x = tip % W2, y = (tip / W2) | 0;
    const y0 = Math.max(0, y - Rw), y1 = Math.min(H2 - 1, y + Rw), x0 = Math.max(0, x - Rw), x1 = Math.min(W2 - 1, x + Rw);
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy - y;
      for (let xx = x0, i = yy * W2 + x0; xx <= x1; xx++, i++) {
        if (M[i] && Math.sqrt((xx - x) * (xx - x) + dy * dy) - D[i] / 3 < thr) return false;
      }
    }
    return true;
  };
  let bumpTip = 0;
  // e에서 d 방향 돌기인지(아니면 false). u: d에 수직인 한 칸. bumpTip = 돌기 끝 폭의 가운데 점
  const bump = (e, d, u) => {
    if (M[e + d]) return false;
    const hw = Math.max(1, Math.round(D[e] / 3));   // 이 자리의 획 반폭
    let len = 0, f = e;
    for (let q = e + d; O[q] && len < 256; q += d) { len++; f = q; }
    let lo = 0, hi = 0;                              // 돌기 끝의 옆 폭
    while (lo < 64 && O[f - (lo + 1) * u]) lo++;
    while (hi < 64 && O[f + (hi + 1) * u]) hi++;
    if (len < hw + SS) {
      // 획이 뭉툭해 반폭이 큰 곳(작은 글씨의 ㅂ 귀처럼 획 위로 조금만 솟은 돌기): 돌기 양옆 바로 바깥의
      // 원래 모양 높이(더 높은 쪽)보다 1점(SS px) 이상 더 솟았으면 돌기로 본다. 획 끝 모서리는 옆 높이가 같아 걸리지 않는다
      // 양옆이 모두 모양 밖이면(획의 옆면 전체를 따라 쏜 것) 돌기가 아니다
      const side = (c) => { let k = 0; for (let q = c + d; O[q] && k < len; q += d) k++; return k; };   // len과 같게 c 다음 칸부터
      const c1 = e - (lo + 2) * u, c2 = e + (hi + 2) * u;
      if (!O[c1] && !O[c2]) return false;
      // 돌기 자체도 반폭 이상 뻗고, 끝 폭이 획 폭 정도일 때만(획 옆면을 길게 따라간 것·작은 턱은 제외)
      if (len < hw || lo + hi > 2 * hw + 2) return false;
      if (len < Math.max(side(c1), side(c2)) + SS) return false;
    }
    // 획 폭 바깥의 돌기 영역(반폭+1 ~ 끝, 옆으로 돌기 폭만큼)에 이미 뼈대가 있으면 그 가지가 돌기를 맡는다
    for (let t = hw + 1; t <= len; t++) {
      const c = e + t * d;
      for (let k = -lo; k <= hi; k++) if (M[c + k * u]) return false;
    }
    bumpTip = f + ((hi - lo) >> 1) * u;
    return true;
  };
  const n0 = n, AX = [-W2, W2, -1, 1];
  for (let k = 0; k < n0; k++) {
    const e = on[k];
    if (!M[e]) continue;
    if (cnt(e) === 1) {
      // 1) 끝점: 길 거슬러 가기(갈림길에서 멈춤)
      const walk = Math.min(60, Math.max(3, Math.round(D[e] / 3)));
      let prev = -1, cur = e, first = -1, steps = 0;
      path[0] = e;
      for (; steps < walk; steps++) {
        let next = -1, c = 0;
        for (let i = 0; i < 8; i++) { const q = cur + nb[i]; if (M[q] && q !== prev) { next = q; c++; } }
        if (c !== 1) break;
        if (first < 0) first = next;
        prev = cur; cur = next; path[steps + 1] = cur;
      }
      if (cur === e) continue;
      const ex = e % W2, ey = (e / W2) | 0, bx = cur % W2, by = (cur / W2) | 0;
      let dx = ex - bx, dy = ey - by;
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.round(dx / m); dy = Math.round(dy / m);
      const step = dy * W2 + dx;
      let p = e, back = first, len = 0;
      while (len < ray.length) {
        const q = p + step;
        if (!O[q] || M[q]) break;
        let hit = false;   // q 주변에 p·p 바로 앞 말고 다른 뼈대가 있으면(다른 획) 멈춘다
        for (let i = 0; i < 8; i++) { const r = q + nb[i]; if (M[r] && r !== p && r !== back) { hit = true; break; } }
        if (hit) break;
        ray[len++] = q; back = p; p = q;
      }
      if (!len) continue;
      if (steps < walk) {
        // 갈림길 가까운 짧은 잔가지: 늘인 끝이 다른 뼈대로 설명되지 않을 때만(귀). 모서리 잔가지는 그대로 둔다
        // 가로·세로 잔가지는 1점 이상 더 뻗을 수 있으면 귀로 본다(ㅂ의 귀). 사선 잔가지(굵은 획 모서리)는
        // 늘인 끝이 뼈대로 설명되지 않을 만큼 튀어나왔을 때만
        if (!(dx && dy)) { if (len < SS) continue; }
        else {
          const tip = ray[len - 1];
          for (let i = 0; i <= steps; i++) M[path[i]] = 0;
          const ok = uncovered(tip, thrDg);
          for (let i = 0; i <= steps; i++) M[path[i]] = 1;
          if (!ok) continue;
        }
      }
      for (let i = 0; i < len; i++) { M[ray[i]] = 1; on[n++] = ray[i]; }
      continue;
    }
    // 2) 돌기
    for (let a = 0; a < 4; a++) {
      const d = AX[a], u = a < 2 ? 1 : W2;      // u: 돌기 방향에 수직(뼈대를 따라 옆으로)
      // 돌기와 수직으로 곧게 지나가는 뼈대 점에서만(둥근 모서리의 점은 반폭 재기가 맞지 않는다)
      if (!M[e - u] || !M[e + u] || !bump(e, d, u)) continue;
      // 돌기 끝 폭의 가운데에서 뼈대까지 곧게 잇는다(돌기 한가운데를 지나는 한 줄).
      // 뼈대 옆(대각선 포함)에 닿으면 거기서 이어진 것으로 본다 — 돌기 가운데가 뼈대 줄과 1px 어긋나도 붙도록
      let len = 0, hit = false;
      for (let q = bumpTip; O[q] && !M[q] && len < ray.length; q -= d) {
        ray[len++] = q;
        if (M[q - d]) { hit = true; break; }
        for (let i = 0; i < 8; i++) if (M[q + nb[i]]) { hit = true; break; }
        if (hit) break;
      }
      if (!hit) continue;                                  // 뼈대에 닿지 못하면 그만
      for (let i = 0; i < len; i++) { M[ray[i]] = 1; on[n++] = ray[i]; }
    }
  }
  return n;
}
/** 체임퍼(3-4) 거리: 켜진 칸에서 가장 가까운 꺼진 칸까지(가로세로 3, 대각선 4). M은 2칸 여백 격자 */
function chamfer(M, Dt, W2, H2) {
  const N = W2 * H2, BIG = 60000;
  for (let p = 0; p < N; p++) Dt[p] = M[p] ? BIG : 0;
  for (let y = 1; y < H2 - 1; y++) for (let x = 1, p = y * W2 + 1; x < W2 - 1; x++, p++) {
    if (!Dt[p]) continue;
    let v = Dt[p];
    const a = Dt[p - W2] + 3, b = Dt[p - 1] + 3, c = Dt[p - W2 - 1] + 4, e = Dt[p - W2 + 1] + 4;
    if (a < v) v = a; if (b < v) v = b; if (c < v) v = c; if (e < v) v = e;
    Dt[p] = v;
  }
  for (let y = H2 - 2; y >= 1; y--) for (let x = W2 - 2, p = y * W2 + x; x >= 1; x--, p--) {
    if (!Dt[p]) continue;
    let v = Dt[p];
    const a = Dt[p + W2] + 3, b = Dt[p + 1] + 3, c = Dt[p + W2 + 1] + 4, e = Dt[p + W2 - 1] + 4;
    if (a < v) v = a; if (b < v) v = b; if (c < v) v = c; if (e < v) v = e;
    Dt[p] = v;
  }
}

/**
 * Zhang-Suen 세선화(제자리). M: 2칸 여백을 둔 이진 격자(가로 W2), on[0..n): 켜진 칸 번호. 남은 개수를 돌려준다.
 * 후보를 고른 뒤 하나씩 지우면서 이웃 조건을 다시 확인한다 → 원래 알고리즘의 약점(2×2 덩어리·2점 두께 사선이
 * 통째로 사라짐)이 없고, 끝점(이웃 1개)은 지우지 않으므로 획이 끊기거나 짧은 획이 사라지지 않는다.
 * minB = 3이면 이웃 2개인 점(두 점 두께 획의 끝)도 남긴다 — 이미 가는 뼈대를 LED 격자로 내린 뒤 다시 다듬을 때
 * 사선 획이 끝에서부터 한 점씩 먹혀 들어가 통째로 사라지지 않게.
 * 이웃의 켜짐이 한 덩어리(A=1)일 때만 지우므로 구멍(ㅇ·ㅂ 속)도 메워지거나 터지지 않는다.
 */
function zsThin(M, on, n, W2, cand, minB = 2) {
  const zs = (p, sub) => {
    const p2 = M[p - W2], p3 = M[p - W2 + 1], p4 = M[p + 1], p5 = M[p + W2 + 1],
      p6 = M[p + W2], p7 = M[p + W2 - 1], p8 = M[p - 1], p9 = M[p - W2 - 1];
    const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
    if (b < minB || b > 6) return false;
    const a = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
    if (a !== 1) return false;
    return sub === 0 ? !(p2 && p4 && p6) && !(p4 && p6 && p8) : !(p2 && p4 && p8) && !(p2 && p6 && p8);
  };
  for (let changed = true, guard = 0; changed && guard < 80; guard++) {
    changed = false;
    for (let sub = 0; sub < 2; sub++) {
      let nc = 0;
      for (let k = 0; k < n; k++) { const p = on[k]; if (M[p] && zs(p, sub)) cand[nc++] = p; }
      for (let k = 0; k < nc; k++) { const p = cand[k]; if (zs(p, sub)) { M[p] = 0; changed = true; } }
    }
    let j = 0;
    for (let k = 0; k < n; k++) if (M[on[k]]) on[j++] = on[k];
    n = j;
  }
  return n;
}
/**
 * 계단 모서리 점 정리(제자리): 이웃한 두 방향(예: 위·오른쪽)만 켜져 있고 그 사이 대각선과 반대쪽 대각선이
 * 꺼져 있으면 빼도 대각선으로 이어진다 → 진짜 점 1개 폭. 작은 구멍을 둘러싼 고리(대각선 칸이 3면 이상 막힘)는 둔다.
 */
function zsStairs(M, on, n, W2) {
  for (let k = 0; k < n; k++) {
    const p = on[k];
    const N_ = M[p - W2], E = M[p + 1], S = M[p + W2], Wt = M[p - 1];
    if (N_ + E + S + Wt !== 2) continue;
    let diag = -1, opp = -1, far1 = 0, far2 = 0;
    if (N_ && E) { diag = p - W2 + 1; opp = p + W2 - 1; far1 = M[diag - W2]; far2 = M[diag + 1]; }
    else if (E && S) { diag = p + W2 + 1; opp = p - W2 - 1; far1 = M[diag + W2]; far2 = M[diag + 1]; }
    else if (S && Wt) { diag = p + W2 - 1; opp = p - W2 + 1; far1 = M[diag + W2]; far2 = M[diag - 1]; }
    else if (Wt && N_) { diag = p - W2 - 1; opp = p + W2 + 1; far1 = M[diag - W2]; far2 = M[diag - 1]; }
    if (diag < 0 || M[diag] || M[opp] || far1 || far2) continue;
    M[p] = 0;
  }
  let j = 0;
  for (let k = 0; k < n; k++) if (M[on[k]]) on[j++] = on[k];
  return j;
}

/**
 * d2: THIN_SS배 해상도 RGBA 원본(비곱셈 알파), d: 같은 글자를 LED 해상도(w×h)로 그린 RGBA — 제자리에서 결과로 바꾼다.
 * lvl: 1~4, R: 원래 획 반폭(점), a0: 글자 전체 투명도, ol: 외곽선 {rgb, r(점)} 또는 null, B: 작업 버퍼 묶음.
 * 1) 뼈대는 고해상도에서 뽑는다: LED 1점짜리 틈(ㄹ의 가로획 사이 등)이 3px로 또렷해서 켜짐/꺼짐으로 나눌 때
 *    획끼리 붙지 않는다. 세선화(zsThin) → 짧아진 끝·지워진 귀 늘이기(extendEnds) → LED 격자로 내린 뒤
 *    한 번 더 세선화 + 계단 정리로 점 1개 폭의 이어진 선.
 * 2) 굵기 1: 뼈대 점만, 주변 3×3에서 가장 진한 원래 픽셀(획 가운데)의 색·알파로.
 *    굵기 2~4: 뼈대를 넓힌 범위 안의 원래 픽셀 그대로(원래 모양 밖으로는 안 커짐 → 굵기 5보다 늘 가늘다).
 * 3) 외곽선: 결과 모양을 ol.r만큼 넓힌 테두리를 외곽선 색으로.
 */
function thinDots(d2, d, w, h, lvl, R, a0, ol, B) {
  const P = 2, SS = THIN_SS, w2 = w * SS, h2 = h * SS, n4 = w * h;
  // 1) 고해상도 뼈대
  const WA = w2 + 2 * P, NA = WA * (h2 + 2 * P);
  const MA = buf(B, 'MA', Uint8Array, NA), onA = buf(B, 'onA', Int32Array, w2 * h2), cand = buf(B, 'cand', Int32Array, w2 * h2);
  MA.fill(0, 0, NA);
  const thr2 = Math.max(12, Math.round(255 * a0 * 0.5));
  let nA = 0;
  for (let y = 0; y < h2; y++) {
    const row = y * w2, prow = (y + P) * WA + P;
    for (let x = 0; x < w2; x++) if (d2[(row + x) * 4 + 3] >= thr2) { const p = prow + x; MA[p] = 1; onA[nA++] = p; }
  }
  const W1 = w + 2 * P, N1 = W1 * (h + 2 * P);
  const M = buf(B, 'M', Uint8Array, N1), on = buf(B, 'on', Int32Array, n4);
  M.fill(0, 0, N1);
  const O = buf(B, 'O', Uint8Array, NA), DT = buf(B, 'dt', Uint16Array, NA);
  O.set(MA.subarray(0, NA));
  chamfer(O, DT, WA, h2 + 2 * P);
  nA = zsThin(MA, onA, nA, WA, cand);
  nA = extendEnds(MA, onA, nA, WA, h2 + 2 * P, O, DT, SS, R * SS);
  let n = 0;
  for (let k = 0; k < nA; k++) {
    const p = onA[k], X = p % WA - P, Y = (p / WA | 0) - P, q = (((Y / SS) | 0) + P) * W1 + ((X / SS) | 0) + P;
    if (!M[q]) { M[q] = 1; on[n++] = q; }
  }
  n = zsStairs(M, on, zsThin(M, on, n, W1, cand, 3), W1);
  // 2) 뼈대 점의 색: 주변 3×3에서 가장 진한 원래 픽셀 — 지우기 전에 모아 둔다
  const core = buf(B, 'core', Uint8Array, n * 4);
  for (let k = 0; k < n; k++) {
    const p = on[k], x = p % W1 - P, y = (p / W1 | 0) - P;
    let best = (y * w + x) * 4, ba = -1;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx; if (xx < 0 || xx >= w) continue;
        const i = (yy * w + xx) * 4;
        if (d[i + 3] > ba) { ba = d[i + 3]; best = i; }
      }
    }
    core[k * 4] = d[best]; core[k * 4 + 1] = d[best + 1]; core[k * 4 + 2] = d[best + 2]; core[k * 4 + 3] = Math.max(ba, thr2);
  }
  if (lvl <= 1) d.fill(0, 0, n4 * 4);
  else {
    const keep = buf(B, 'keep', Uint8Array, n4);
    keep.fill(0, 0, n4);
    const K = disk(Math.max(THIN_MIN[lvl], THIN_FRAC[lvl] * R));
    for (let k = 0; k < n; k++) {
      const p = on[k], x = p % W1 - P, y = (p / W1 | 0) - P;
      for (let q = 0; q < K.length; q += 2) {
        const xx = x + K[q], yy = y + K[q + 1];
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) keep[yy * w + xx] = 1;
      }
    }
    for (let i = 0; i < n4; i++) if (!keep[i]) { const o = i * 4; d[o] = d[o + 1] = d[o + 2] = d[o + 3] = 0; }
  }
  if (lvl <= 1) for (let k = 0; k < n; k++) {
    const p = on[k], o = ((((p / W1) | 0) - P) * w + (p % W1 - P)) * 4;
    d[o] = core[k * 4]; d[o + 1] = core[k * 4 + 1]; d[o + 2] = core[k * 4 + 2]; d[o + 3] = core[k * 4 + 3];
  }
  // 3) 외곽선: 켜진 점을 ol.r만큼 넓힌 테두리
  if (ol) {
    const thr = Math.max(12, Math.round(255 * a0 * 0.35));
    const OA = buf(B, 'oa', Uint8Array, n4);
    OA.fill(0, 0, n4);
    const K = disk(ol.r);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = d[(y * w + x) * 4 + 3];
      if (a < thr) continue;
      for (let q = 0; q < K.length; q += 2) {
        const xx = x + K[q], yy = y + K[q + 1];
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) { const i = yy * w + xx; if (OA[i] < a) OA[i] = a; }
      }
    }
    const [r, g, b] = ol.rgb;
    for (let i = 0; i < n4; i++) {
      const o = i * 4;
      if (OA[i] && d[o + 3] < thr) { d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = OA[i]; }
    }
  }
}

/* 켜짐/꺼짐을 뚜렷하게: 가장자리 반투명 픽셀을 임계값으로 정리 */
function crispen(c, r, a0) {
  if (r.w < 1 || r.h < 1) return;
  const img = c.getImageData(r.x, r.y, r.w, r.h), d = img.data;
  const full = Math.round(255 * a0), thr = Math.max(20, 105 * a0);
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    if (a === 0) continue;
    d[i] = a < thr ? 0 : Math.min(full, Math.round(a * 1.6));
  }
  c.putImageData(img, r.x, r.y);
}
function vignette(o, w, h) {
  const g = o.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
  o.fillStyle = g; o.fillRect(0, 0, w, h);
}
