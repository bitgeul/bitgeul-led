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

import { fontCss } from './fonts.js';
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
export function invalidateAll() { measureCache = new Map(); ALL.forEach(r => { r.zst.forEach(z => { z.key = ''; }); r.invalidate(); }); }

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
    const key = [text, s.font, s.bold, s.italic, s.size, s.letterSpacing, s.lineHeight, seq ? seqKey(seq) : s.effect + s.effectStrength,
      s.outline ? s.outlineWidth : 0, view.h.toFixed(2), fit ? view.w.toFixed(1) : '-', this.still].join('|');
    if (key === st.key && st.L) return st.L;

    const fstr = fontCss(s, REF);
    mctx.font = fstr;
    if ('letterSpacing' in mctx) mctx.letterSpacing = '0px';
    const ref = mctx.measureText('가Hg');
    const refAsc = ref.actualBoundingBoxAscent || REF * 0.8, refDesc = ref.actualBoundingBoxDescent || REF * 0.2;
    const pitch = (refAsc + refDesc) * s.lineHeight / 100;
    const ls = (s.letterSpacing / 100) * REF;

    let rawLines = text.split('\n');
    while (rawLines.length > 1 && !rawLines[rawLines.length - 1].trim()) rawLines.pop();
    let top = Infinity, bottom = -Infinity, maxW = 0, n = 0;
    const lines = rawLines.map((line, i) => {
      const gs = graphemes(line);
      let x = 0;
      const chars = gs.map((g) => { const w = measureW(fstr, g); const c = { g, x, w }; x += w + ls; return c; });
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
    const needH = (inkH + outlineExtra) * head.scale + head.extra * REF;
    if (needH * k > view.h * 0.96) k = view.h * 0.96 / needH;
    if (fit && maxW > 0 && (maxW + outlineExtra) * k * head.scale > view.w * 0.94) {
      const kf = view.w * 0.94 / ((maxW + outlineExtra) * head.scale);
      const moving = seq ? !seqNeedsFit(seq) : !FIT_MOTIONS.has(s.motion);
      // 썸네일(정지 장면)은 너무 작아지지 않게 60%까지만 줄이고 나머지는 앞부분을 보여준다
      k = this.still && moving ? Math.max(kf, k * 0.6) : kf;
    }

    const pad = outlineExtra / 2;
    const L = {
      fontPx: REF * k, w: (maxW + outlineExtra) * k, h: (inkH + outlineExtra) * k, n,
      lines: lines.map(l => ({
        x0: ((maxW - l.w) / 2 + pad) * k, base: (l.base - top + pad) * k,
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

  /* ----- 글자 그리기(점 단위 좌표) ----- */
  _drawText(ctx, scale, L, fr, t, view) {
    const s = fr.colorS, still = this.still, fp = L.fontPx;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.font = fontCss(s, fp);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    const bx = fr.x, by = fr.y;
    ctx.translate(bx, by);
    const transformed = fr.scale !== 1 || fr.rot !== 0;
    if (transformed) {
      ctx.translate(L.w / 2, L.h / 2); ctx.rotate(fr.rot); ctx.scale(fr.scale, fr.scale); ctx.translate(-L.w / 2, -L.h / 2);
    }
    const col = makeColorer(ctx, s, t, L, view.w, still);
    const tw = fr.tw;
    const cull = !transformed && !fr.chr;
    const minX = view.x0 - bx - fp, maxX = view.x0 + view.w - bx + fp;
    const passes = s.outline ? ['stroke', 'fill'] : ['fill'];

    passes.forEach((pass, pi) => {
      if (s.shadow && pi === 0) {
        ctx.shadowColor = s.shadowColor;
        ctx.shadowBlur = s.shadowBlur / 100 * fp * scale * 0.5;
        ctx.shadowOffsetX = ctx.shadowOffsetY = s.shadowOffset / 100 * fp * scale;
      } else { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = ctx.shadowOffsetY = 0; }
      if (pass === 'stroke') { ctx.strokeStyle = s.outlineColor; ctx.lineWidth = s.outlineWidth / 100 * fp * 2; }
      else if (col.fill) ctx.fillStyle = col.fill;
      let gi = 0;
      for (const line of L.lines) {
        const y = line.base;
        for (const ch of line.chars) {
          const idx = gi++;
          if (idx >= tw) continue;
          const cx = line.x0 + ch.x;
          if (cull && (cx + ch.w < minX || cx > maxX)) continue;
          if (ch.g === ' ') continue;
          const fx = fr.fxS ? charFx(fr.fxS, idx, fr.fxT, fp, still) : NOFX;
          if (!fx.on || fx.a <= 0.01) continue;
          let sc = 1, ca = 1, ddx = 0, ddy = 0;
          if (fr.chr) { const m = fr.chr(idx, cx + ch.w / 2 - L.w / 2, y - fp * 0.35 - L.h / 2, fp); if (!m) continue; sc = m.sc; ca = m.a; ddx = m.dx; ddy = m.dy; }
          const a = fr.alpha * fx.a * ca;
          if (a <= 0.01) continue;
          ctx.globalAlpha = Math.min(1, a);
          if (pass === 'fill' && col.per) ctx.fillStyle = col.per(idx, cx + ch.w / 2);
          if (fx.sx !== 1 || fx.sy !== 1 || fx.rot || sc !== 1) {
            const mx = cx + ch.w / 2, my = y - fp * 0.35;
            ctx.save();
            ctx.translate(mx + fx.dx + ddx, my + fx.dy + ddy); ctx.rotate(fx.rot); ctx.scale(fx.sx * sc, fx.sy * sc); ctx.translate(-mx, -my);
            if (pass === 'stroke') ctx.strokeText(ch.g, cx, y); else ctx.fillText(ch.g, cx, y);
            ctx.restore();
          } else if (pass === 'stroke') ctx.strokeText(ch.g, cx + fx.dx + ddx, y + fx.dy + ddy);
          else ctx.fillText(ch.g, cx + fx.dx + ddx, y + fx.dy + ddy);
        }
      }
    });
    ctx.restore();
    return fr.alpha;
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
        if (z.fr.on) this._drawText(ctx, g.cell, z.L, smoothScatter(z.fr), t, z.view);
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
          this._drawText(tc, 1, z.L, smoothScatter(z.fr), t, z.view);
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
      const a0 = this._drawText(tc, 1, z.L, z.fr, t, z.view);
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
