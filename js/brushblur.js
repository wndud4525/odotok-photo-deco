/* ─────────────────────────────────────────────────────────
   영역 블러 — 손가락으로 칠한 곳만 부드럽게 가린다
   · 블러: 화면 캔버스를 1/3 크기로 줄여 채널별 박스 블러(가로·세로 여러 패스) 후
     다시 키운다. ctx.filter를 쓰지 않아 iOS Safari에서도 미리보기 = 저장 PNG.
   · 칠한 자리: 화면 캔버스 기준 정규화 좌표(0~1)로 사진(p.brush)에 저장하므로
     비율·콜라주·틀·배경 어디서나 같은 자리를 따라간다.
   · 칠하는 동안에는 블러본을 캐시해 두고 마스크만 다시 그려 부드럽게 따라온다.
   ───────────────────────────────────────────────────────── */
/* 두 박스를 감싸는 박스 */
function unionBox(a, b) {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  const r = Math.max(a.x + a.w, b.x + b.w), btm = Math.max(a.y + a.h, b.y + b.h);
  return { x, y, w: r - x, h: btm - y };
}

const BB = {
  mode: false,        // 칠하기 모드 켜짐/꺼짐
  size: 170,          // 브러시 지름 — 1080 기준 화면 px
  level: 2,           // 1 약 · 2 중 · 3 강
  LEVELS: {
    1: { r: 6, pass: 2, label: '약' },
    2: { r: 15, pass: 2, label: '중' },
    3: { r: 30, pass: 3, label: '강' }
  },
  SIZE_MIN: 20,
  SIZE_MAX: 600,
  PRESETS: [['작게', 60], ['보통', 170], ['크게', 340]],
  _raf: 0,
  _drawing: false,
  _layers: null,
  _blurCv: null, _blurKey: '',
  _ring: { x: 0.5, y: 0.5, on: false },

  /* ---------- 사진별 획 ---------- */
  strokes(p) {
    const b = p && p.brush;
    return (b && b.strokes) || [];
  },
  brushOf(p) {
    if (!p.brush) p.brush = { strokes: [] };
    return p.brush;
  },
  count() {
    let n = 0;
    (Ed.cells || []).forEach(c => { n += this.strokes(c).length; });
    return n;
  },
  hasStrokes() {
    const cells = Ed.cells || [];
    for (let i = 0; i < cells.length; i++) {
      if (this.strokes(cells[i]).length) return true;
    }
    return false;
  },
  /* 화면 캔버스 기준 반지름 (1080 기준 화면 px → 실제 Ed.W 기준) */
  radiusCanvas() { return (this.size / 2) * (Ed.W / 1080); },
  levelLabel() { return (this.LEVELS[this.level] || this.LEVELS[2]).label; },

  noteText() {
    const p = Ed.photo;
    const n = this.strokes(p).length;
    if (!(Ed.cells || []).some(Boolean)) return '사진을 넣으면 손가락으로 칠해 가릴 수 있어요';
    if (this.mode) {
      return n
        ? `칠하는 중 — 붓 ${this.size} · ${this.levelLabel()} · ${n}획`
        : `사진 위를 손가락으로 문질러 보세요 — 붓 ${this.size} · ${this.levelLabel()}`;
    }
    return n
      ? `${n}획 칠했어요 · ${this.levelLabel()} 강도 · 저장 이미지에도 그대로 들어가요`
      : '브러시를 켜고 사진 위를 칠하면 그 자리만 흐려져요';
  },

  /* ---------- 모드 ---------- */
  setMode(on) {
    this.mode = !!on && !!Ed.photo;
    if (!this.mode) this._drawing = false;
    const bar = document.getElementById('brushBar');
    if (bar) {
      bar.hidden = !this.mode;
      const t = bar.querySelector('span');
      if (t) t.textContent = '영역 블러 — 사진 위를 손가락으로 칠해요';
    }
    const cvEl = document.getElementById('cv');
    if (cvEl) cvEl.style.cursor = this.mode ? 'crosshair' : '';
    if (this.mode) {
      if (!this._ring.on) { this._ring.x = 0.5; this._ring.y = 0.5; this._ring.on = true; }
      this.showRing();
    } else this.hideRing();
    if (typeof updateSelbar === 'function') updateSelbar();
    return this.mode;
  },
  exit() {
    this.setMode(false);
    if (typeof renderPanel === 'function') renderPanel();
  },

  /* ---------- 칠하기 ---------- */
  begin(x, y) {
    const p = Ed.photo;
    if (!p) return false;
    const b = this.brushOf(p);
    b.strokes.push({ r: this.radiusCanvas() / Ed.W, pts: [{ x: x / Ed.W, y: y / Ed.H }] });
    this._drawing = true;
    this.ringTo(x, y);
    this.tick();
    return true;
  },
  extend(x, y) {
    const p = Ed.photo;
    if (!p || !this._drawing) return;
    const b = this.brushOf(p);
    const st = b.strokes[b.strokes.length - 1];
    if (!st) return;
    const nx = x / Ed.W, ny = y / Ed.H;
    const last = st.pts[st.pts.length - 1];
    if (last && Math.hypot((nx - last.x) * Ed.W, (ny - last.y) * Ed.H) < 1.4) { this.ringTo(x, y); return; }
    st.pts.push({ x: nx, y: ny });
    this.ringTo(x, y);
    this.tick();
  },
  end() {
    this._drawing = false;
    this.tick();
  },
  /* 마지막 한 획 되돌리기 */
  undo() {
    const p = Ed.photo;
    const b = p && p.brush;
    if (!b || !b.strokes.length) return false;
    b.strokes.pop();
    this.invalidateLayer();
    this.tick();
    return true;
  },
  /* 지금 사진에 칠한 블러 모두 지우기 */
  clear() {
    const p = Ed.photo;
    const b = p && p.brush;
    if (!b || !b.strokes.length) return false;
    b.strokes.length = 0;
    this.invalidateLayer();
    this.tick();
    return true;
  },

  /* ---------- 다시 그리기 (프레임 묶음) ---------- */
  tick() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      try { Ed.render(); } catch (e) { }
    });
  },

  /* ---------- 브러시 크기 미리보기 원 (화면) ---------- */
  ringTo(x, y) {
    this._ring.x = x / Ed.W;
    this._ring.y = y / Ed.H;
    this._ring.on = true;
    this.showRing();
  },
  showRing() {
    const el = document.getElementById('brushRing');
    const cvEl = document.getElementById('cv');
    const stageEl = document.getElementById('stage');
    if (!el || !cvEl || !stageEl) return;
    const r = cvEl.getBoundingClientRect(), s = stageEl.getBoundingClientRect();
    const k = r.width / (Ed.W || 1);
    const d = Math.max(6, this.size * k);
    el.hidden = false;
    el.style.width = el.style.height = d.toFixed(1) + 'px';
    el.style.left = (r.left - s.left + this._ring.x * r.width - d / 2).toFixed(1) + 'px';
    el.style.top = (r.top - s.top + this._ring.y * r.height - d / 2).toFixed(1) + 'px';
  },
  hideRing() {
    const el = document.getElementById('brushRing');
    if (el) el.hidden = true;
  },

  /* 칠한 자리 전체를 덮는 박스(device px) — 매 프레임 붓 자리만 다시 합성한다 */
  strokeBox(pw, ph) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false;
    const ky = Ed.W / Math.max(1, Ed.H);
    (Ed.cells || []).forEach(c => {
      const list = this.strokes(c);
      if (!list.length) return;
      for (const st of list) {
        const r = st.r || 0, ry = r * ky;
        for (const pt of st.pts || []) {
          if (pt.x - r < x0) x0 = pt.x - r;
          if (pt.x + r > x1) x1 = pt.x + r;
          if (pt.y - ry < y0) y0 = pt.y - ry;
          if (pt.y + ry > y1) y1 = pt.y + ry;
        }
        any = true;
      }
    });
    if (!any) return null;
    const pad = 16;   // 페더 여유(device px)
    const X = Math.max(0, Math.floor(x0 * pw) - pad);
    const Y = Math.max(0, Math.floor(y0 * ph) - pad);
    const R = Math.min(pw, Math.ceil(x1 * pw) + pad);
    const B = Math.min(ph, Math.ceil(y1 * ph) + pad);
    const w = R - X, h = B - Y;
    if (w < 2 || h < 2) return null;
    return { x: X, y: Y, w, h };
  },

  /* ---------- 그리기 (레이어에 굽기) ----------
     lg: 사진이 이미 그려진 레이어 ctx (device px, transform 없음)
     pw·ph: 레이어 device 크기, s: device/logical 배율 */
  paint(lg, pw, ph, s) {
    if (!this.hasStrokes() || !pw || !ph) return;
    const box = this.strokeBox(pw, ph);
    if (!box) return;
    const blurred = this.blurLayer(lg, pw, ph, s);
    const mask = this.maskCv(pw, ph, s);
    if (!blurred || !mask) return;
    const w = box.w, h = box.h;
    const out = this._out || (this._out = document.createElement('canvas'));
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    const og = out.getContext('2d');
    og.setTransform(1, 0, 0, 1, 0, 0);
    og.clearRect(0, 0, w, h);
    og.globalCompositeOperation = 'source-over';
    og.drawImage(blurred, box.x, box.y, w, h, 0, 0, w, h);
    og.globalCompositeOperation = 'destination-in';
    og.imageSmoothingEnabled = true;
    try { og.imageSmoothingQuality = 'high'; } catch (e) { }
    og.drawImage(mask, 0, 0, mask.width, mask.height, -box.x, -box.y, pw, ph);
    og.globalCompositeOperation = 'source-over';
    lg.save();
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.drawImage(out, 0, 0, w, h, box.x, box.y, w, h);
    lg.restore();
  },

  /* 사진만 그린 레이어 — 서명이 같은 동안 그대로 쓰고,
     칠한 자리(박스)만 사진 원본으로 되돌린 뒤 블러를 다시 합성한다(같은 결과가 유지됨). */
  layerFor(ed, W, H, s) {
    const pw = Math.max(1, Math.round(W * s)), ph = Math.max(1, Math.round(H * s));
    const key = pw + 'x' + ph + '|' + this.sig();
    if (!this._layers) this._layers = new Map();
    let e = this._layers.get(key);
    if (!e) {
      const photo = document.createElement('canvas');
      photo.width = pw; photo.height = ph;
      const pg = photo.getContext('2d');
      const prev = ed._noPreview;
      ed._noPreview = true;              // 선택 테두리·빈칸 표시는 레이어에 굽지 않는다
      pg.save();
      pg.scale(s, s);
      ed.drawPhoto(pg, W, H);
      pg.restore();
      ed._noPreview = prev;
      const work = document.createElement('canvas');
      work.width = pw; work.height = ph;
      work.getContext('2d').drawImage(photo, 0, 0);
      if (this._layers.size >= 2) this._layers.clear();
      e = { photo, work, lastBox: null };
      this._layers.set(key, e);
      this.invalidate();                 // 방금 그린 레이어가 블러 원본
    }
    const wg = e.work.getContext('2d');
    const box = this.strokeBox(pw, ph);
    if (!box) return e.work;
    // 지난 프레임·이번 프레임에 칠한 범위를 사진 원본으로 되돌린다
    const u = e.lastBox ? unionBox(box, e.lastBox) : box;
    e.lastBox = u;
    wg.save();
    wg.setTransform(1, 0, 0, 1, 0, 0);
    wg.clearRect(u.x, u.y, u.w, u.h);
    wg.drawImage(e.photo, u.x, u.y, u.w, u.h, u.x, u.y, u.w, u.h);
    wg.restore();
    wg.save();
    wg.setTransform(1, 0, 0, 1, 0, 0);
    this.paint(wg, pw, ph, s);
    wg.restore();
    return e.work;
  },
  /* 레이어를 버리고 사진부터 다시 그리게 (획 지우기·초기화) */
  invalidateLayer() {
    this._layers = new Map();
    this.invalidate();
  },

  /* 사진 내용 서명 — 보정·얼굴·확대·이동이 바뀌면 블러본을 다시 만든다 */
  sig() {
    const parts = [this.level, Ed.W, Ed.H, Ed.ratio, Ed.layout, Ed.gap, Ed.cellBg,
      Ed.frameOn, Ed.frameDefault ? JSON.stringify(Ed.frameDefault) : ''];
    (Ed.cells || []).forEach(c => {
      if (!c) { parts.push('-'); return; }
      parts.push([c._stamp || 0, c.scale, c.ox, c.oy, c.mode, c.scene || '', c.fill || '',
        c.frame ? 1 : 0, c.proc && c.proc.width].join(','));
    });
    return parts.join('|');
  },

  /* 줄인 해상도에서 박스 블러 → 다시 키운 부드러운 블러본 */
  blurLayer(lg, pw, ph, s) {
    const key = pw + 'x' + ph + '@' + s + '|' + this.sig();
    if (this._blurCv && this._blurKey === key) return this._blurCv;
    const L = this.LEVELS[this.level] || this.LEVELS[2];
    const D = 3;
    const bw = Math.max(8, Math.ceil(pw / D)), bh = Math.max(8, Math.ceil(ph / D));
    const small = document.createElement('canvas');
    small.width = bw; small.height = bh;
    const sg = small.getContext('2d', { willReadFrequently: true });
    sg.imageSmoothingEnabled = true;
    sg.drawImage(lg.canvas, 0, 0, pw, ph, 0, 0, bw, bh);
    let im;
    try { im = sg.getImageData(0, 0, bw, bh); } catch (e) { return null; }
    const px = im.data, n = bw * bh;
    const r = Math.max(1, Math.round(L.r * s / D));
    const outBuf = new Uint8ClampedArray(px.length);
    for (let c = 0; c < 3; c++) {
      const src = new Float32Array(n);
      for (let i = 0; i < n; i++) src[i] = px[i * 4 + c];
      const bl = boxBlurF(src, bw, bh, r, L.pass);
      for (let i = 0; i < n; i++) outBuf[i * 4 + c] = bl[i];
    }
    for (let i = 0; i < n; i++) outBuf[i * 4 + 3] = px[i * 4 + 3];
    const mid = document.createElement('canvas');
    mid.width = bw; mid.height = bh;
    mid.getContext('2d').putImageData(new ImageData(outBuf, bw, bh), 0, 0);
    const blurred = document.createElement('canvas');
    blurred.width = pw; blurred.height = ph;
    const bg = blurred.getContext('2d');
    bg.imageSmoothingEnabled = true;
    try { bg.imageSmoothingQuality = 'high'; } catch (e) { }
    bg.drawImage(mid, 0, 0, bw, bh, 0, 0, pw, ph);
    this._blurCv = blurred; this._blurKey = key;
    return blurred;
  },

  /* 칸마다 칠한 자국이 그 칸 밖으로 번지지 않게 하는 경계 (정규화) */
  clipRectFor(i) {
    const p = (Ed.cells || [])[i];
    const n = Ed.cellCount ? Ed.cellCount() : 1;
    if (n > 1 && Ed.cellRects) {
      const R = Ed.cellRects(Ed.W, Ed.H)[i];
      if (R) return { x: R.x / Ed.W, y: R.y / Ed.H, w: R.w / Ed.W, h: R.h / Ed.H };
      return null;
    }
    const fr = p && p.frame;
    if (fr) return { x: fr.x, y: fr.y, w: fr.w, h: fr.h };
    return null;
  },

  /* 칠한 모양 마스크 — 1/4 해상도에 그린 뒤 알파를 흐려 경계를 부드럽게 */
  maskCv(pw, ph, s) {
    const m = 4;
    const mw = Math.max(8, Math.ceil(pw / m)), mh = Math.max(8, Math.ceil(ph / m));
    const mc = document.createElement('canvas');
    mc.width = mw; mc.height = mh;
    const g = mc.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#FFFFFF';
    g.strokeStyle = '#FFFFFF';
    let painted = false;
    (Ed.cells || []).forEach((c, idx) => {
      const list = this.strokes(c);
      if (!list.length) return;
      const cr = this.clipRectFor(idx);
      g.save();
      if (cr) {
        g.beginPath();
        g.rect(cr.x * mw, cr.y * mh, cr.w * mw, cr.h * mh);
        g.clip();
      }
      for (const st of list) {
        const pts = st.pts || [];
        if (!pts.length) continue;
        const r = Math.max(0.6, st.r * pw / m);
        g.lineWidth = r * 2;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        if (pts.length === 1) {
          g.beginPath();
          g.arc(pts[0].x * mw, pts[0].y * mh, r, 0, Math.PI * 2);
          g.fill();
        } else {
          g.beginPath();
          g.moveTo(pts[0].x * mw, pts[0].y * mh);
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x * mw, pts[i].y * mh);
          g.stroke();
          const e = pts[pts.length - 1];
          g.beginPath(); g.arc(pts[0].x * mw, pts[0].y * mh, r, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.arc(e.x * mw, e.y * mh, r, 0, Math.PI * 2); g.fill();
        }
        painted = true;
      }
      g.restore();
    });
    if (!painted) return null;
    let im;
    try { im = g.getImageData(0, 0, mw, mh); } catch (e) { return mc; }
    const a = new Float32Array(mw * mh);
    for (let i = 0; i < mw * mh; i++) a[i] = im.data[i * 4 + 3];
    const ab = boxBlurF(a, mw, mh, Math.max(1, Math.round(1.5 * s)), 2);
    for (let i = 0; i < mw * mh; i++) {
      im.data[i * 4] = 255; im.data[i * 4 + 1] = 255; im.data[i * 4 + 2] = 255;
      im.data[i * 4 + 3] = ab[i];
    }
    g.putImageData(im, 0, 0);
    return mc;
  },

  /* 캐시 비우기 (사진을 바꾸거나 보정을 되돌릴 때) */
  invalidate() { this._blurCv = null; this._blurKey = ''; }
};
