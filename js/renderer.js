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

import { fontCss } from './fonts.js';
import { normalize } from './storage.js';
import {
  computeMotion, effectHeadroom, blockFx, charFx, typewriterState, makeColorer,
  drawBackground, drawParticles, clockText, countdownText,
} from './effects.js';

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
export function invalidateAll() { measureCache = new Map(); ALL.forEach(r => { r.layoutKey = ''; r.invalidate(); }); }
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
    this.prefs = { grid: true };
    this.t = 0; this.playing = true; this.active = false; this.dirty = true; this.still = false;
    this.raf = 0; this.last = 0; this.loops = 0;
    this.layout = null; this.layoutKey = ''; this.geo = null;
    this.clockStr = ''; this.cdDone = false;
    this.onFrame = null;
    this._tick = this._tick.bind(this);
    if (!this.fixed && 'ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => { this.geo = null; this.invalidate(); });
      this.ro.observe(canvas);
    }
    ALL.add(this);
  }

  /* ----- 공개 API ----- */
  setSettings(s) { this.s = s; this.invalidate(); }
  setPrefs(p) { this.prefs = { ...this.prefs, ...p }; this.overlayKey = ''; this.invalidate(); }
  setPlaying(p) { this.playing = !!p; this.last = performance.now(); this.invalidate(); }
  resetTime() { this.t = 0; this.loops = 0; this.clockStr = ''; this.invalidate(); }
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

  /* ----- 표시할 문구 ----- */
  _text() {
    const s = this.s;
    this.cdDone = false;
    if (s.mode === 'clock') {
      if (this.playing || !this.clockStr || this.still) this.clockStr = clockText(s);
      return this.clockStr;
    }
    if (s.mode === 'countdown') {
      const r = countdownText(s, this.still ? 0 : this.t);
      this.cdDone = r.done;
      return r.text;
    }
    return s.text && s.text.trim() ? s.text.replace(/\r/g, '') : ' ';
  }

  /* ----- 글자 배치(실제 잉크 높이로 세로 가운데 정렬 → 아래가 잘리지 않음) ----- */
  _layout(text, view) {
    const s = this.s, fit = this.still || FIT_MOTIONS.has(s.motion);
    const key = [text, s.font, s.bold, s.italic, s.size, s.letterSpacing, s.lineHeight, s.effect, s.effectStrength,
      s.outline ? s.outlineWidth : 0, view.h.toFixed(2), fit ? view.w.toFixed(1) : '-', this.still].join('|');
    if (key === this.layoutKey && this.layout) return this.layout;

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
    const head = effectHeadroom(s);
    const outlineExtra = s.outline ? REF * s.outlineWidth / 100 * 2 : 0;
    const refBlock = (rawLines.length - 1) * pitch + refAsc + refDesc;

    let k = (view.h * s.size / 100) / refBlock;
    const needH = (inkH + outlineExtra) * head.scale + head.extra * REF;
    if (needH * k > view.h * 0.96) k = view.h * 0.96 / needH;
    if (fit && maxW > 0 && (maxW + outlineExtra) * k * head.scale > view.w * 0.94) {
      const kf = view.w * 0.94 / ((maxW + outlineExtra) * head.scale);
      // 썸네일(정지 장면)은 너무 작아지지 않게 60%까지만 줄이고 나머지는 앞부분을 보여준다
      k = this.still && !FIT_MOTIONS.has(s.motion) ? Math.max(kf, k * 0.6) : kf;
    }

    const pad = outlineExtra / 2;
    const L = {
      fontPx: REF * k, w: (maxW + outlineExtra) * k, h: (inkH + outlineExtra) * k, n,
      lines: lines.map(l => ({
        x0: ((maxW - l.w) / 2 + pad) * k, base: (l.base - top + pad) * k,
        chars: l.chars.map(c => ({ g: c.g, x: c.x * k, w: c.w * k })),
      })),
    };
    this.layout = L; this.layoutKey = key;
    return L;
  }

  /* ----- 글자 그리기(점 단위 좌표) ----- */
  _drawText(ctx, scale, L, bx, by, t, view) {
    const s = this.s, still = this.still, fp = L.fontPx;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.font = fontCss(s, fp);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    const bfx = blockFx(s, t, still);
    ctx.translate(bx, by);
    const transformed = bfx.scale !== 1 || bfx.rot !== 0;
    if (transformed) {
      ctx.translate(L.w / 2, L.h / 2); ctx.rotate(bfx.rot); ctx.scale(bfx.scale, bfx.scale); ctx.translate(-L.w / 2, -L.h / 2);
    }
    const col = makeColorer(ctx, s, t, L, view.w, still);
    const tw = s.effect === 'typewriter' && !still ? typewriterState(s, t, L.n).count : Infinity;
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
          if (!transformed && (cx + ch.w < minX || cx > maxX)) continue;
          if (ch.g === ' ') continue;
          const fx = charFx(s, idx, t, fp, still);
          if (!fx.on || fx.a <= 0.01) continue;
          ctx.globalAlpha = bfx.alpha * fx.a;
          if (pass === 'fill' && col.per) ctx.fillStyle = col.per(idx, cx + ch.w / 2);
          if (fx.sx !== 1 || fx.sy !== 1 || fx.rot) {
            const mx = cx + ch.w / 2, my = y - fp * 0.35;
            ctx.save();
            ctx.translate(mx + fx.dx, my + fx.dy); ctx.rotate(fx.rot); ctx.scale(fx.sx, fx.sy); ctx.translate(-mx, -my);
            if (pass === 'stroke') ctx.strokeText(ch.g, cx, y); else ctx.fillText(ch.g, cx, y);
            ctx.restore();
          } else if (pass === 'stroke') ctx.strokeText(ch.g, cx + fx.dx, y + fx.dy);
          else ctx.fillText(ch.g, cx + fx.dx, y + fx.dy);
        }
      }
    });
    ctx.restore();
    return bfx.alpha;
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

  /* ----- 한 프레임 그리기 ----- */
  draw() {
    const size = this._size();
    if (!size) return;
    const { W, H } = size, s = this.s, ctx = this.ctx, t = this.t, still = this.still;
    const g = this._geometry(W, H);
    const text = this._text();
    const L = this._layout(text, g.view);
    const pos = computeMotion(s, t, L, g.view, still);
    this.loops = (s.effect === 'typewriter' && s.motion === 'static' && !still) ? typewriterState(s, t, L.n).loops : pos.loops;
    const blinking = (s.blink || this.cdDone) && !still;
    const textOn = !blinking || Math.floor(t * (s.blink ? s.blinkRate : 2) * 2) % 2 === 0;
    const glow = s.glow / 100;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';

    if (g.smooth) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.setTransform(g.cell, 0, 0, g.cell, 0, 0);
      drawBackground(ctx, s, g.view.w, g.view.h);
      drawParticles(ctx, s, t, g.view, false);
      if (textOn) this._drawText(ctx, g.cell, L, pos.x, pos.y, t, g.view);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (textOn && glow > 0) {
        this.txCtx.setTransform(1, 0, 0, 1, 0, 0);
        this.txCtx.clearRect(0, 0, g.cols, g.rows);
        this._drawText(this.txCtx, 1, L, pos.x, pos.y, t, g.view);
        this._glow(ctx, g, 0, 0, g.cols * g.cell, g.rows * g.cell, glow);
      }
      const ov = this._getOverlay(g, W, H);
      if (ov) ctx.drawImage(ov, 0, 0);
      return;
    }

    // 1) 저해상도 장면
    const lc = this.loCtx, tc = this.txCtx;
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalAlpha = 1; lc.clearRect(0, 0, g.cols, g.rows);
    drawBackground(lc, s, g.cols, g.rows);
    drawParticles(lc, s, t, g.view, true);
    tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, g.cols, g.rows);
    if (textOn) {
      const a0 = this._drawText(tc, 1, L, pos.x, pos.y, t, g.view);
      if (s.crisp) crispen(tc, g.cols, g.rows, a0);
      lc.drawImage(this.tx, 0, 0);
    }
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
    if (textOn && glow > 0) this._glow(ctx, g, g.ox, g.oy, bw, bh, glow);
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

/* 켜짐/꺼짐을 뚜렷하게: 가장자리 반투명 픽셀을 임계값으로 정리 */
function crispen(c, w, h, a0) {
  const img = c.getImageData(0, 0, w, h), d = img.data;
  const full = Math.round(255 * a0), thr = Math.max(20, 105 * a0);
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    if (a === 0) continue;
    d[i] = a < thr ? 0 : Math.min(full, Math.round(a * 1.6));
  }
  c.putImageData(img, 0, 0);
}
function vignette(o, w, h) {
  const g = o.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
  o.fillStyle = g; o.fillRect(0, 0, w, h);
}
