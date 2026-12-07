/* ─────────────────────────────────────────────────────────
   얼굴 자동 블러 — 사진을 올리면 얼굴을 찾아 부드러운 블러로 가린다
   · 감지: MediaPipe FaceDetector(blaze_face_short_range) — 앱 안(브라우저)에서만 계산, 서버 전송 없음
   · 가림: 얼굴마다 동그라미 / 네모 / 별 / 하트 마스크 × 3단계 강도 (모자이크 아님 — 박스 블러 여러 패스)
   ───────────────────────────────────────────────────────── */
const FB = {
  on: true,          // 자동 얼굴 블러 켜기/끄기
  level: 2,          // 1 약 · 2 중 · 3 강
  shape: 'circle',   // circle | rect | star | heart
  state: 'idle',     // idle | loading | ready | error
  _det: null, _loadP: null, _queue: [], _busy: false,

  /* 단계별 블러 반경(얼굴 폭 대비) · 패스 수 · 가장자리 페더 */
  LEVELS: {
    1: { k: 0.034, pass: 2, feather: 0.05, label: '약' },
    2: { k: 0.076, pass: 3, feather: 0.06, label: '중' },
    3: { k: 0.150, pass: 3, feather: 0.07, label: '강' }
  },
  SHAPES: [
    ['circle', '●', '동그라미'],
    ['rect', '■', '네모'],
    ['star', '★', '별'],
    ['heart', '♥', '하트']
  ],

  /* ---------- 준비 ---------- */
  load() {
    if (this._loadP) return this._loadP;
    this.state = 'loading';
    this.paintNote();
    this._loadP = (async () => {
      const base = new URL('vendor/tasks-vision/', document.baseURI).href;
      const mod = await import(base + 'vision_bundle.mjs');
      const fileset = await mod.FilesetResolver.forVisionTasks(base + 'wasm');
      this._det = await mod.FaceDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: base + 'blaze_face_short_range.tflite',
          delegate: 'CPU'
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.5
      });
      this.state = 'ready';
      this.paintNote();
      this.pump();
    })().catch(err => {
      this.state = 'error';
      this._loadP = null;
      console.warn('[faceblur] 얼굴 감지기를 불러오지 못했어요', err);
      this.paintNote();
    });
    return this._loadP;
  },

  /* ---------- 사진 등록 → 감지 대기열 ---------- */
  request(p) {
    if (!p) return;
    p.facesPending = true;
    if (!this._queue.includes(p)) this._queue.push(p);
    if (this.state === 'idle') this.load();
    else if (this.state === 'ready') this.pump();
  },

  async pump() {
    if (this._busy || this.state !== 'ready') return;
    this._busy = true;
    try {
      while (this._queue.length) {
        const p = this._queue.shift();
        if (!p || !p.img) continue;
        if (!p.base) { try { Ed.buildBaseFor(p); } catch (e) { } }
        const src = p.base;
        if (!src) { p.facesPending = false; continue; }
        let faces = [];
        try { faces = this.detectBoxes(src); } catch (e) { faces = []; }
        p.faces = faces;
        p.facesPending = false;
        try { Ed.processPhoto(false, p); } catch (e) { }
        Ed.render();
        this.paintNote();
      }
    } finally {
      this._busy = false;
    }
  },

  detectBoxes(canvas) {
    if (!this._det || !canvas || canvas.width < 8 || canvas.height < 8) return [];
    let res = null;
    try { res = this._det.detect(canvas); } catch (e) { return []; }
    const dets = (res && res.detections) || [];
    const W = canvas.width, H = canvas.height;
    return dets.map(d => {
      const b = d.boundingBox;
      const sc = (d.categories && d.categories[0] && d.categories[0].score) || 0;
      if (!b || sc < 0.5) return null;   // 약한 오검출(컴·사물)은 걸러 낸다
      return { x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H };
    }).filter(f => f && f.w > 0.02 && f.h > 0.02);
  },

  /* ---------- 상태 ---------- */
  active(p) {
    return !!(this.on && this.level > 0 && p && p.faces && p.faces.length);
  },
  faceCount() {
    let n = 0;
    (Ed.cells || []).forEach(c => { if (c && c.faces) n += c.faces.length; });
    return n;
  },
  pendingCount() {
    let n = 0;
    (Ed.cells || []).forEach(c => { if (c && c.facesPending) n++; });
    return n;
  },
  shapeLabel() {
    const s = this.SHAPES.find(x => x[0] === this.shape);
    return s ? s[2] : '동그라미';
  },
  noteText() {
    if (!this.on) return '자동 블러가 꺼져 있어요 — 필요할 때 다시 켜요';
    if (this.state === 'loading') return '얼굴 찾는 준비 중…';
    if (this.state === 'error') return '얼굴 감지를 켜지 못했어요 — 사진은 그대로 쓸 수 있어요';
    if (!(Ed.cells || []).some(Boolean)) return '사진을 넣으면 얼굴을 찾아 가려요';
    if (this.pendingCount()) return '얼굴을 찾는 중…';
    const n = this.faceCount();
    if (!n) return '얼굴이 없어 원본 그대로예요';
    return `얼굴 ${n}개 · ${this.shapeLabel()} · ${this.level}단계로 가렸어요`;
  },
  paintNote() {
    const el = document.getElementById('fbNote');
    if (el) el.textContent = this.noteText();
    const badge = document.getElementById('fbBadge');
    if (badge) {
      const n = this.faceCount();
      badge.textContent = n ? `얼굴 ${n}` : '';
      badge.hidden = !n;
    }
  },

  /* 단계·모양·켜기 상태가 바뀌면 지금 사진들에 바로 다시 그린다 */
  reapply() {
    (Ed.cells || []).forEach(c => {
      if (!c) return;
      try { Ed.processPhoto(false, c); } catch (e) { }
    });
    Ed.render();
    this.paintNote();
  },

  /* ---------- 가림 그리기 ----------
     사진 캔버스(c) 위에, 얼굴 박스마다 선택한 모양의 마스크로 부드러운 블러를 얹는다.
     블러는 박스 블러 가로·세로 패스를 여러 번 겹쳐 가우시안에 가깝게 만들고(모자이크 아님),
     마스크는 줄인 해상도에서 그린 뒤 알파를 흐려 자연스러운 페더 경계를 만든다. */
  applyFaceBlur(ctx, canvas, p) {
    if (!this.active(p)) return;
    const W = canvas.width, H = canvas.height;
    if (!W || !H) return;
    const L = this.LEVELS[this.level] || this.LEVELS[2];
    const boxes = p.faces
      .filter(f => f && f.w > 0.015 && f.h > 0.015)
      .map(f => ({ x: f.x * W, y: f.y * H, w: f.w * W, h: f.h * H }));
    if (!boxes.length) return;

    const fw = boxes.reduce((s, b) => s + b.w, 0) / boxes.length;
    const rFull = Math.max(3, Math.round(fw * L.k));

    /* 얼굴들이 걸친 영역만 잘라서 계산한다 (사진 전체를 다시 그리지 않게) */
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const b of boxes) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const ex = Math.max(b.w, b.h) * 1.45 + rFull * 2;
      x0 = Math.min(x0, cx - ex); x1 = Math.max(x1, cx + ex);
      y0 = Math.min(y0, cy - ex); y1 = Math.max(y1, cy + ex);
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    const rw = x1 - x0, rh = y1 - y0;
    if (rw < 8 || rh < 8) return;

    /* 1) 잘라낸 영역의 블러본 */
    const bc = document.createElement('canvas');
    bc.width = rw; bc.height = rh;
    const bg = bc.getContext('2d', { willReadFrequently: true });
    bg.drawImage(canvas, x0, y0, rw, rh, 0, 0, rw, rh);
    let im;
    try { im = bg.getImageData(0, 0, rw, rh); } catch (e) { return; }
    const px = im.data, n = rw * rh;
    const out = new Uint8ClampedArray(px.length);
    for (let c = 0; c < 3; c++) {
      const src = new Float32Array(n);
      for (let i = 0; i < n; i++) src[i] = px[i * 4 + c];
      const bl = boxBlurF(src, rw, rh, rFull, L.pass);
      for (let i = 0; i < n; i++) out[i * 4 + c] = bl[i];
    }
    for (let i = 0; i < n; i++) out[i * 4 + 3] = px[i * 4 + 3];
    try { bg.putImageData(new ImageData(out, rw, rh), 0, 0); } catch (e) { return; }

    /* 2) 모양 마스크 — 줄여서 그린 뒤 알파를 흐려 부드러운 경계 */
    const md = 3;
    const mw = Math.max(8, Math.ceil(rw / md)), mh = Math.max(8, Math.ceil(rh / md));
    const mc = document.createElement('canvas');
    mc.width = mw; mc.height = mh;
    const mg = mc.getContext('2d', { willReadFrequently: true });
    mg.fillStyle = '#FFFFFF';
    for (const b of boxes) {
      this.traceShape(mg, this.shape, (b.x - x0) / md, (b.y - y0) / md, b.w / md, b.h / md);
      mg.fill();
    }
    let mimg;
    try { mimg = mg.getImageData(0, 0, mw, mh); } catch (e) { return; }
    const feather = Math.max(2, Math.round((fw * L.feather) / md));
    const alpha = new Float32Array(mw * mh);
    for (let i = 0; i < mw * mh; i++) alpha[i] = mimg.data[i * 4 + 3];
    const ab = boxBlurF(alpha, mw, mh, feather, 2);
    for (let i = 0; i < mw * mh; i++) {
      const v = ab[i];
      mimg.data[i * 4] = 255; mimg.data[i * 4 + 1] = 255; mimg.data[i * 4 + 2] = 255;
      mimg.data[i * 4 + 3] = v;
    }
    mg.putImageData(mimg, 0, 0);

    /* 3) 블러본에 마스크를 씌워 사진 위에 얹기 */
    const lay = document.createElement('canvas');
    lay.width = rw; lay.height = rh;
    const lg = lay.getContext('2d');
    lg.imageSmoothingEnabled = true;
    try { lg.imageSmoothingQuality = 'high'; } catch (e) { }
    lg.drawImage(bc, 0, 0, rw, rh);
    lg.globalCompositeOperation = 'destination-in';
    lg.drawImage(mc, 0, 0, mw, mh, 0, 0, rw, rh);
    lg.globalCompositeOperation = 'source-over';
    ctx.drawImage(lay, x0, y0);
  },

  /* 얼굴 박스(마스크 좌표)에 선택한 모양의 경로 */
  traceShape(g, shape, x, y, w, h) {
    const cx = x + w / 2, cy = y + h / 2;
    const hw = w / 2, hh = h / 2;
    const M = Math.max(hw, hh);
    g.beginPath();
    if (shape === 'rect') {
      const px = w * 0.15, py = h * 0.11;
      g.rect(x - px, y - py, w + px * 2, h + py * 2);
    } else if (shape === 'star') {
      const R = M * 1.98, ri = R * 0.65;
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const rr = i % 2 ? ri : R;
        const px2 = cx + Math.cos(a) * rr, py2 = cy + Math.sin(a) * rr;
        if (i) g.lineTo(px2, py2); else g.moveTo(px2, py2);
      }
      g.closePath();
    } else if (shape === 'heart') {
      const s = M * 2.15;
      const hy = cy + s * 0.10;
      g.moveTo(cx, hy + s * 0.72);
      g.bezierCurveTo(cx - s * 1.15, hy - s * 0.05, cx - s * 0.55, hy - s * 0.95, cx, hy - s * 0.38);
      g.bezierCurveTo(cx + s * 0.55, hy - s * 0.95, cx + s * 1.15, hy - s * 0.05, cx, hy + s * 0.72);
      g.closePath();
    } else {
      g.ellipse(cx, cy - h * 0.02, hw * 1.32, hh * 1.38, 0, 0, Math.PI * 2);
    }
  },

  /* 검수용 — 정사각 얼굴 박스에서 모양이 얼굴을 덮는 비율 (0~1) */
  coverage(shape, shrink) {
    const N = 240, S = 40;
    const k = shrink == null ? 1 : shrink;
    const c = document.createElement('canvas');
    c.width = N + S * 2; c.height = N + S * 2;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    this.traceShape(g, shape, S, S, N, N);
    g.fill();
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let hit = 0, tot = 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const fx = (x + 0.5 - N / 2) / (N / 2), fy = (y + 0.5 - N / 2) / (N / 2);
        if (k < 1 && (fx * fx + fy * fy) > k * k) continue;
        tot++;
        if (d[((y + S) * c.width + (x + S)) * 4 + 3] > 127) hit++;
      }
    }
    return tot ? hit / tot : 0;
  }
};
