/* ─────────────────────────────────────────────────────────
   챡 × 오뜨 사진꾸미기 — UI
   ───────────────────────────────────────────────────────── */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const cv = $('#cv');
const stage = $('#stage');

const ST = {
  tab: 'photo',
  stickerSrc: 'face',
  boxColor: PAL.lime,
  boxStyle: 'solid',
  bubbleKind: 'wobble',
  bubbleFill: PAL.white,
  thoughtSrc: 'face',
  cutTol: 46,
  warm: 'cozy',
  warmStrength: 75,
  pwItem: 'clean',
  pwClean: 84,
  pwGrain: 19,
  pwRomantic: 60,
  pwGlow: 20,
  scene: 'black',
  draftText: '크로플',
  preset: TEXT_PRESETS[0],
  font: 'BM꾸불림체',
  size: 130,
  textColor: PAL.ink,
  textBg: null,
  cellTarget: null,
  eye: null,
  phraseCat: '병맛·재치',
  manifests: { line: [], jelly: [], bam: [] },
  loadedFonts: new Set()
};

/* ---------- 사진 보정 프리셋 ---------- */
const WARM_PRESETS = {
  cozy: {
    brightness: 110, contrast: 95, saturate: 90, warmth: 32, lift: 12,
    tint: { c: '#FFE1B9', a: 0.17, mode: 'soft-light' }
  },
  vintage: {
    brightness: 103, contrast: 90, saturate: 76, warmth: 24, lift: 18,
    tint: { c: '#F1D7AD', a: 0.21, mode: 'soft-light' }
  }
};

function applyWarm(id, strength) {
  const p = Ed.photo; if (!p) return;
  const k = (strength == null ? ST.warmStrength : strength) / 100;
  const w = WARM_PRESETS[id] || WARM_PRESETS.cozy;
  ST.warm = id;
  Ed.applyAdj({
    clean: 0,   // 뽀용 화이트(clean)와 겹치지 않게
    romantic: 0, glow: 0,   // 로맨틱과도 겹치지 않게 — 한 번에 한 필터
    brightness: 100 + (w.brightness - 100) * k,
    contrast: 100 + (w.contrast - 100) * k,
    saturate: 100 + (w.saturate - 100) * k,
    warmth: w.warmth * k,
    lift: w.lift * k,
    tint: { c: w.tint.c, a: w.tint.a * k, mode: w.tint.mode }
  });
}

function warmOff() {
  const p = Ed.photo; if (!p) return;
  Ed.applyAdj({ brightness: 100, contrast: 100, saturate: 100, warmth: 0, lift: 0, tint: null });
}

/* 보정 카드 — 선택된 항목(clean / 그레인 / romantic / 글로우)의 수치만 바꾼다 */
const PW_KEYS = ['clean', 'grain', 'romantic', 'glow'];
const PW_VAL_ID = { clean: 'pwValClean', grain: 'pwValGrain', romantic: 'pwValRomantic', glow: 'pwValGlow' };
function pwLabel(key, v) { return key === 'grain' || key === 'glow' ? '+' + v : String(v); }
function setPwValue(key, v) {
  if (!Ed.photo) return;
  if (!PW_KEYS.includes(key)) key = 'clean';
  v = Math.max(0, Math.min(100, Math.round(v)));
  if (key === 'grain') ST.pwGrain = v;
  else if (key === 'romantic') ST.pwRomantic = v;
  else if (key === 'glow') ST.pwGlow = v;
  else ST.pwClean = v;
  adjSoon({ [key]: v });
  const valEl = document.getElementById(PW_VAL_ID[key]);
  if (valEl) valEl.textContent = pwLabel(key, v);
  const dot = document.getElementById('pwDot');
  if (dot) dot.style.left = v + '%';
}

/* 사진 탭에서 보정값이 바뀌면 40ms 묶어서 픽셀 처리 */
let adjTimer = null, adjFullTimer = null;
function adjSoon(patch) {
  const p = Ed.photo; if (!p) return;
  Object.assign(p.adj, patch);
  if (adjTimer) return;
  adjTimer = setTimeout(() => {
    adjTimer = null;
    Ed.processPhoto(true);
    Ed.render();
    clearTimeout(adjFullTimer);
    adjFullTimer = setTimeout(() => { Ed.processPhoto(false); Ed.render(); }, 280);
  }, 40);
}

function detectAlpha(img) {
  try {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 240) clear++;
    return clear / (64 * 64) > 0.04;
  } catch (e) { return false; }
}

function doCutout(scene) {
  const p = Ed.photo;
  if (!p) { toast('먼저 사진을 불러와 주세요', 2400); return; }
  toast('누끼 따는 중…', 1600);
  setTimeout(() => {
    const r = Ed.makeCut(ST.cutTol);
    if (!r || !r.ok) {
      const msg = !r ? '누끼를 못 땄어요' :
        r.reason === 'nothing' ? '배경을 못 찾았어요 — 감도를 올려 다시 눌러보세요' :
        r.reason === 'toomuch' ? '피사체까지 지워졌어요 — 감도를 낮춰 다시 눌러보세요' :
        '이 사진은 자동 누끼가 어려워요. 감도를 조절해 보세요';
      toast(msg, 3200);
      return;
    }
    p.cut = r.canvas;
    Ed.setScene(scene || ST.scene || 'black');
    Ed.processPhoto();
    Ed.render(); renderPanel(); updateEmpty();
    toast('누끼 완료 — 배경 위에 올렸어요');
  }, 80);
}

function loadPhotoFile(file) {
  return new Promise(async (resolve) => {
    if (!file) return resolve(false);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch (e) { toast('이 사진은 열 수 없어요', 2600); return resolve(false); }
    const hasAlpha = detectAlpha(img);
    const scene = hasAlpha ? (ST.scene || 'black') : null;
    Ed.setPhoto(img, { hasAlpha, scene, scale: hasAlpha ? 0.88 : 1 });
    if (hasAlpha) Ed.setScene(scene);
    Ed.snapshot(); refreshView(); renderPanel();
    toast(hasAlpha ? '투명 PNG를 배경 위에 올렸어요' : '사진을 불러왔어요');
    resolve(true);
  });
}

/* ---------- 원터치 틀 ---------- */
function todayLine() {
  const d = new Date();
  const p2 = n => String(n).padStart(2, '0');
  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())} ${days[d.getDay()]}`;
}

function addTplText(text, o) {
  o = o || {};
  const size = (o.size || 80) * Ed.W / 1080;
  const preset = { id: 'tpl', st: { font: o.font || 'Pretendard', size: o.size || 80, color: o.color || PAL.ink, weight: o.weight || null } };
  const el = Ed.addText(text, preset, { x: o.x, y: o.y });
  el.font = o.font || 'Pretendard';
  el.weight = o.weight || null;
  el.size = size;
  el.color = o.color || PAL.ink;
  el.s1 = null; el.s2 = null; el.shadow = null;
  el.bg = o.bg ? Object.assign({ pad: 0.32, r: 0, bw: 0 }, o.bg) : null;
  el.lineH = 1.16;
  el.tpl = o.tpl || null;
  ensureFont(el.font).then(() => Ed.render());
  return el;
}

function dropTplElements() {
  Ed.els = Ed.els.filter(e => !e.tpl);
  Ed.selId = null;
}

function resetCellsView() {
  Ed.cells.forEach(c => {
    if (!c) return;
    c.scene = null; c.cut = null; c.proc = null;
    c.mode = 'cover'; c.scale = 1; c.ox = 0; c.oy = 0;
  });
  // proc를 비웠으니 얼굴 블러가 걸린 사진은 다시 처리해 둔다
  Ed.processAll(false);
}

function applyTemplate(kind) {
  Ed.setRatio('4:5');
  const W = Ed.W, H = Ed.H;
  dropTplElements();
  Ed.ensureCells();
  resetCellsView();
  if (kind === 'cute') {
    Ed.bg = '#FBEFDD';
    Ed.cellBg = '#FFFFFF';
    Ed.frameDefault = { x: 0.055, y: 0.045, w: 0.89, h: 0.695, r: 0, bw: 9, bc: '#FFFFFF', bg: '#FFFFFF' };
    Ed.setFrameOn(true);
    addTplText('오늘의 귀여움', { font: '온글잎 류류체', size: 96, color: PAL.ink, x: W / 2, y: H * 0.805, tpl: 'cute' });
    addTplText('여기에 소제목', { font: 'Pretendard', weight: 700, size: 34, color: PAL.ink,
      bg: { c: PAL.butter, pad: 0.34, r: 0, bw: 0 }, x: W / 2, y: H * 0.872, tpl: 'cute' });
    addTplText(todayLine(), { font: 'Pretendard', weight: 600, size: 24, color: '#8B7A5F', x: W / 2, y: H * 0.932, tpl: 'cute' });
    const stars = (ST.manifests.jelly || []).filter(s => /star|별/i.test(s.name || s.file));
    const pick = stars.length ? stars : (ST.manifests.jelly || []);
    [[0.125, 0.812, 0.085], [0.875, 0.775, 0.07]].forEach(([fx, fy, sz], i) => {
      const s = pick[i % Math.max(1, pick.length)];
      if (!s) return;
      const src = `stickers/jelly/${s.file}`;
      const img = new Image();
      img.onload = () => { Ed.imgCache[src] = img; Ed.render(); };
      img.src = src;
      const el = Ed.addSticker(src, img.naturalWidth || 220, img.naturalHeight || 220, { size: sz });
      el.x = W * fx; el.y = H * fy; el.tpl = 'cute';
    });
    if (Ed.photo) applyWarm('cozy', 55);
  } else {
    Ed.bg = '#FFFFFF';
    Ed.cellBg = '#FFFFFF';
    Ed.frameDefault = { x: 0.06, y: 0.05, w: 0.88, h: 0.665, r: 0, bw: 3, bc: PAL.ink, bg: '#FFFFFF' };
    Ed.setFrameOn(true);
    addTplText('오늘의 기록', { font: '느좋체', size: 94, color: PAL.ink, x: W / 2, y: H * 0.79, tpl: 'record' });
    addTplText('한 줄 소제목', { font: 'Pretendard', weight: 700, size: 33, color: PAL.ink,
      bg: { c: PAL.lime, pad: 0.34, r: 0, bw: 0 }, x: W / 2, y: H * 0.858, tpl: 'record' });
    addTplText(todayLine(), { font: 'Pretendard', weight: 600, size: 24, color: '#8B8378', x: W / 2, y: H * 0.918, tpl: 'record' });
  }
  Ed.snapshot();
  refreshView(); renderPanel();
  toast(kind === 'cute' ? '오늘의 귀여움 틀 — 사진을 고르면 완성' : '오늘의 기록 틀 — 사진을 고르면 완성', 2600);
}
/* ---------- 신규 요소 헬퍼 ---------- */
function hasText(el) {
  if (!el) return false;
  return isTextLike(el) || el.type === 'box' || el.type === 'deco';
}
function typeLabel(el) {
  if (!el) return '';
  return ({ text: '글씨', bubble: '말풍선', thought: '생각풍선', stack: '2단 박스', box: '박스', deco: '데코', sticker: '스티커' })[el.type] || '요소';
}
function applySizeRatio(el, size0, size20, ratio) {
  if (el.type === 'stack') {
    const s = clamp(size0 * ratio, 10, 420);
    el.size = s;
    el.size2 = clamp((size20 || size0 * 0.92) * ratio, 8, 420);
  } else if (el.type === 'bubble' || el.type === 'thought') {
    el.size = clamp(size0 * ratio, 12, 700);
  } else {
    el.size = clamp(size0 * ratio, 14, 900);
  }
}
function loadStickerImg(src) {
  if (Ed.imgCache[src]) return Ed.imgCache[src];
  const img = new Image();
  img.onload = () => { Ed.imgCache[src] = img; Ed.render(); };
  img.src = src;
  Ed.imgCache[src] = img;
  return img;
}

let toastTimer = null;
function toast(msg, ms) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2200);
}

/* ═════════ 색: 자주 쓰는 파스텔 + 직접 고르기 + 스포이드 ═════════ */
const PASTELS = [
  { c: '#D9F99D', n: '연두' }, { c: '#C7F284', n: '연두2' },
  { c: '#FEF3A1', n: '연노랑' }, { c: '#FFF59D', n: '연노랑2' },
  { c: '#FFD1DC', n: '연핑크' }, { c: '#FBCFE8', n: '연핑크2' },
  { c: '#BAE6FD', n: '연하늘' }, { c: '#CFE9FF', n: '연하늘2' },
  { c: '#FFF6E3', n: '크림' }, { c: '#FFFFFF', n: '화이트' }, { c: '#14110E', n: '블랙' }
];
const BUBBLE_COLORS = [PAL.white, PAL.cream, PAL.butter, PAL.lime, PAL.mint, PAL.sky, PAL.rose, PAL.lav, PAL.ink];

function normHex(c) {
  if (!c) return '';
  const s = String(c);
  if (s[0] === '#') return s.toUpperCase();
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const a = m[1].split(',').map(Number);
    return rgbToHex(a[0], a[1], a[2]).toUpperCase();
  }
  return s.toUpperCase();
}
function sameColor(a, b) { return !!a && !!b && normHex(a) === normHex(b); }

function tintLabel(el) {
  if (!el) return '스티커 색';
  if (el.type === 'deco' && el.kind === 'star3d') return '별 색';
  if (el.type === 'sticker' && /star|별/i.test(el.src || '')) return '별 색';
  if (el.type === 'sticker' && /heart|하트/i.test(el.src || '')) return '하트 색';
  return '스티커 색';
}

/* 지금 어떤 요소의 어떤 색을 바꾸는지 */
function colorSlot(kind) {
  const el = selected();
  if (kind === 'tcolor') return { label: '글자색', cur: el && hasText(el) ? (el.color || PAL.ink) : ST.textColor };
  if (kind === 'tbg') return { label: '직각 박스 배경', cur: el ? ((el.bg && el.bg.c) || (el.type === 'stack' ? el.fill : null)) : ST.textBg };
  if (kind === 'box') return { label: '박스 색', cur: el && el.type === 'box' ? (el.fill || el.bc) : ST.boxColor };
  if (kind === 'bubble') return { label: '말풍선 색', cur: el && el.type === 'bubble' ? el.fill : ST.bubbleFill };
  if (kind === 'thought') return { label: '생각풍선 색', cur: el && el.type === 'thought' ? el.fill : '#FFFFFF' };
  if (kind === 'tint') {
    return { label: tintLabel(el), cur: el ? ((el.type === 'deco') ? el.fill : el.tint) : null };
  }
  if (kind === 'bg') return { label: '바탕색', cur: Ed.bg };
  return { label: '색', cur: null };
}

function applyColor(kind, c) {
  if (!c) return;
  const el = selected();
  if (kind === 'tcolor') {
    if (el && hasText(el)) { el.color = c; if (el.type === 'text') el.presetId = null; }
    else ST.textColor = c;
  } else if (kind === 'tbg') {
    if (el && el.type === 'text') el.bg = { c, pad: (el.bg && el.bg.pad) || 0.32, r: 0, bw: (el.bg && el.bg.bw) || 0 };
    else if (el && el.type === 'stack') el.fill = c;
    else if (el && el.type === 'box') el.fill = c;
    else if (el && el.type === 'bubble') el.fill = c;
    else ST.textBg = c;
  } else if (kind === 'box') {
    if (el && el.type === 'box') { if (el.style === 'frame') el.bc = c; else el.fill = c; }
    else { ST.boxColor = c; addBox(c, ST.boxStyle); return; }
    ST.boxColor = c;
  } else if (kind === 'bubble') {
    if (el && el.type === 'bubble') el.fill = c;
    ST.bubbleFill = c;
  } else if (kind === 'thought') {
    if (el && el.type === 'thought') el.fill = c;
  } else if (kind === 'tint') {
    if (el && el.type === 'sticker') el.tint = c;
    else if (el && el.type === 'deco' && el.kind === 'star3d') el.fill = c;
  } else if (kind === 'bg') {
    Ed.bg = c;
  }
  Ed.render();
}

/* 색 한 벌 — 파스텔 칩 → 직접 고르기/스포이드 → 기본 팔레트 */
function colorCtl(kind, opt) {
  opt = opt || {};
  const info = colorSlot(kind);
  const cur = info.cur;
  const pal = opt.palette || BOX_COLORS.map(o => o.c);
  const hex = normHex(cur);
  return `<div class="cc" data-cc="${kind}">
    <div class="cc-head"><span>${info.label}</span><b class="cc-hex">${hex || '없음'}</b></div>
    <div class="sw-row pastel">
      ${PASTELS.map(p => `<button class="sw ${sameColor(cur, p.c) ? 'on' : ''}" data-pc="${p.c}" data-pk="${kind}" style="background:${p.c}" title="${p.n}"></button>`).join('')}
    </div>
    <div class="row cc-tools">
      <label class="chip sm cc-native">🎨 직접 고르기<input type="color" data-pick="${kind}" value="${/^#[0-9A-F]{6}$/.test(hex) ? hex : '#FFFFFF'}"></label>
      <button class="chip sm eye ${Eye.active && Eye.kind === kind ? 'on' : ''}" data-eye="${kind}">💧 스포이드</button>
    </div>
    ${opt.noPalette ? '' : `<div class="sw-row">${pal.map(c => `<button class="sw ${sameColor(cur, c) ? 'on' : ''}" data-pc="${c}" data-pk="${kind}" style="background:${c}"></button>`).join('')}</div>`}
  </div>`;
}

/* 색 버튼 묶음 바인딩 (패널·빠른 색 띠 공용) */
function bindColorControls(scope) {
  scope.querySelectorAll('[data-pc]').forEach(b => b.addEventListener('click', () => {
    applyColor(b.dataset.pk, b.dataset.pc);
    renderPanel();
  }));
  scope.querySelectorAll('[data-pick]').forEach(inp => {
    inp.addEventListener('input', () => {
      applyColor(inp.dataset.pick, inp.value);
      const head = inp.closest('.cc');
      const lab = head && head.querySelector('.cc-hex');
      if (lab) lab.textContent = normHex(inp.value);
    });
  });
  scope.querySelectorAll('[data-eye]').forEach(b => b.addEventListener('click', () => startEyedrop(b.dataset.eye)));
}

/* ── 스포이드: 사진 위 픽셀 색 뽑기 ── */
const Eye = { kind: null, active: false };

function startEyedrop(kind) {
  if (!Ed.cells.some(Boolean) && !Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
  Eye.kind = kind; Eye.active = true;
  const bar = $('#eyeBar');
  if (bar) {
    bar.hidden = false;
    bar.querySelector('span').textContent = '사진을 터치하면 그 색을 가져와요';
  }
  cv.style.cursor = 'crosshair';
  updateSelbar();
  renderPanel();
}
function endEyedrop() {
  const k = Eye.kind;
  Eye.active = false; Eye.kind = null;
  const bar = $('#eyeBar'); if (bar) bar.hidden = true;
  cv.style.cursor = '';
  updateSelbar();
  return k;
}

function pickColorAt(x, y) {
  try {
    const k = Math.min(1, 640 / Math.max(Ed.W, Ed.H));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(Ed.W * k));
    c.height = Math.max(1, Math.round(Ed.H * k));
    const g = c.getContext('2d');
    g.scale(c.width / Ed.W, c.height / Ed.H);
    Ed.drawPhoto(g, Ed.W, Ed.H);
    const cx = Math.round(x * k), cy = Math.round(y * k);
    const sx = clamp(cx - 1, 0, c.width - 1), sy = clamp(cy - 1, 0, c.height - 1);
    const w = Math.min(3, c.width - sx), h = Math.min(3, c.height - sy);
    const d = g.getImageData(sx, sy, w, h).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 12) continue;
      r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
    }
    if (!n) return null;
    return rgbToHex(r / n, gg / n, b / n);
  } catch (e) { return null; }
}

/* ═════════ 콜라주 칸 ═════════ */
const LAYOUTS = [
  ['one', '1장', 1, 1],
  ['h2', '2장 가로', 2, 1],
  ['v2', '2장 세로', 1, 2],
  ['g4', '4장 정사각', 2, 2],
  ['v6', '6장 세로길게', 2, 3],
  ['g9', '9장 3×3', 3, 3]
];

function layIcon(cols, rows) {
  const W = 26, H = 20, g = 1.8;
  const cw = (W - g * (cols - 1)) / cols, ch = (H - g * (rows - 1)) / rows;
  let r = '';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    r += `<rect x="${(x * (cw + g)).toFixed(2)}" y="${(y * (ch + g)).toFixed(2)}" width="${cw.toFixed(2)}" height="${ch.toFixed(2)}"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="26" height="20" aria-hidden="true">${r}</svg>`;
}

function layoutRow() {
  const n = Ed.cellCount();
  const filled = Ed.cells.filter(Boolean).length;
  return `<div class="p-title">사진 칸 · 콜라주</div>
  <div class="lay-row">
    ${LAYOUTS.map(([k, label, c, r]) => `<button class="lay ${Ed.layout === k ? 'on' : ''}" data-lay="${k}">
      <span class="lay-ic">${layIcon(c, r)}</span><span class="lay-lb">${label}</span></button>`).join('')}
  </div>
  ${n > 1 ? `<div class="row" style="margin-top:2px">
    <button class="chip sm" data-act="pickmulti">＋ 여러 장 한 번에 (${filled}/${n}칸)</button>
    <button class="chip sm" data-act="pickcell">이 칸만 바꾸기</button>
  </div>
  <p class="p-note" style="margin-top:0">빈 칸을 톡 누르면 그 칸에 사진이 들어가요. 찬 칸은 끌어서 위치를, 두 손가락으로 확대를 조정해요.</p>` : ''}`;
}

function openCellPicker(i, many) {
  ST.cellTarget = i;
  Ed.activeCell = i;
  const inp = many ? $('#fileCollageMany') : $('#fileCollage');
  if (inp) inp.click();
}

async function fillCells(files, start) {
  const n = Ed.cellCount();
  const order = [];
  for (let i = 0; i < n; i++) {
    const idx = (start + i) % n;
    if (!Ed.cells[idx]) order.push(idx);
  }
  let k = 0, last = start;
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch (e) { continue; }
    const idx = (k < order.length) ? order[k] : ((start + k) % n);
    k++;
    Ed.setCellPhoto(idx, img);
    last = idx;
  }
  if (!k) { toast('사진을 열 수 없어요', 2600); return; }
  Ed.activeCell = last;
  Ed.snapshot();
  refreshView(); renderPanel();
  toast(k > 1 ? (k + '장을 콜라주에 넣었어요') : '사진을 넣었어요');
}

/* ---------- stage sizing ---------- */
function fitStage() {
  const pad = 24;
  const bw = stage.clientWidth - pad, bh = stage.clientHeight - pad;
  const k = Math.min(bw / Ed.W, bh / Ed.H);
  cv.style.width = Math.round(Ed.W * k) + 'px';
  cv.style.height = Math.round(Ed.H * k) + 'px';
  Ed._fitScale = k;
}
function refreshView() {
  Ed.render();
  fitStage();
  updateEmpty();
  updateSelbar();
}
Ed.onRender = () => { updateEmpty(); updateSelbar(); };

function updateEmpty() {
  $('#emptyState').hidden = !!(Ed.cells.some(Boolean) || Ed.els.length);
}

/* ---------- fonts ---------- */
async function ensureFont(fam) {
  if (!fam || fam === 'emoji' || ST.loadedFonts.has(fam)) return;
  const f = FONTS.find(x => x.name === fam);
  const weights = f ? f.weights : [400];
  try {
    await Promise.all(weights.map(w => document.fonts.load(`${w} 40px "${fam}"`, '가나다ABC123')));
  } catch (e) { }
  ST.loadedFonts.add(fam);
}
async function ensureAllUsedFonts() {
  const fams = new Set(['Pretendard']);
  Ed.els.forEach(e => { if (e.font && e.font !== 'emoji') fams.add(e.font); });
  await Promise.all(Array.from(fams).map(ensureFont));
}

/* ---------- selection ---------- */
function selected() { return Ed.els.find(e => e.id === Ed.selId) || null; }
function updateSelbar() {
  const el = selected();
  $('#selbar').hidden = !el || BB.mode;
  $('#selEditBtn').hidden = BB.mode || !el || !(el.type === 'text' || el.type === 'bubble' ||
    el.type === 'thought' || el.type === 'stack' || el.type === 'box' ||
    (el.type === 'deco' && ['datetag', 'badge', 'stamp', 'music', 'polaroid'].includes(el.kind)));
  // 칠하는 중에는 위 ↺가 칠한 획을 되돌린다
  const undoBtn = document.getElementById('btnUndo');
  if (undoBtn) undoBtn.disabled = BB.mode ? !BB.count() : Ed.hist.length < 2;
  renderQuickColor();
}

/* 선택한 스티커·별 옆에 바로 색 팔레트 + 스포이드 */
let _qcKey = '';
function renderQuickColor() {
  const box = $('#quickColor');
  if (!box) return;
  const el = selected();
  const on = !Eye.active && !BB.mode && !!el && (el.type === 'sticker' || (el.type === 'deco' && el.kind === 'star3d'));
  if (!on) {
    if (!box.hidden) { box.hidden = true; box.innerHTML = ''; _qcKey = ''; }
    return;
  }
  const cur = (el.type === 'deco' ? el.fill : el.tint) || '';
  const key = el.id + '|' + cur + '|' + (Eye.active ? Eye.kind : '');
  if (_qcKey === key && !box.hidden) return;
  _qcKey = key;
  box.hidden = false;
  const hex = normHex(cur);
  box.innerHTML = `<span class="qc-lb">${tintLabel(el)}</span>
    ${PASTELS.map(p => `<button class="qc-sw${sameColor(cur, p.c) ? ' on' : ''}" data-pc="${p.c}" data-pk="tint" style="background:${p.c}" title="${p.n}"></button>`).join('')}
    <label class="qc-btn">🎨<input type="color" data-pick="tint" value="${/^#[0-9A-F]{6}$/.test(hex) ? hex : '#D9F99D'}"></label>
    <button class="qc-btn${Eye.active && Eye.kind === 'tint' ? ' on' : ''}" data-eye="tint" title="스포이드">💧</button>`;
  bindColorControls(box);
}
function selectEl(id) {
  Ed.selId = id;
  updateSelbar();
  if (id) syncPanelToSelection();
  Ed.render();
}

/* ---------- pointer interactions ---------- */
const pointers = new Map();
let drag = null, pinch = null, lastTap = { t: 0, x: 0, y: 0 };

function canvasPos(ev) {
  const r = cv.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / r.width * Ed.W, y: (ev.clientY - r.top) / r.height * Ed.H };
}

cv.addEventListener('pointerdown', ev => {
  ev.preventDefault();
  try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
  const p = canvasPos(ev);

  // 영역 블러 칠하기 모드 — 요소 선택·드래그 대신 브러시로 칠한다
  if (BB.mode) {
    if (pointers.size) return;            // 한 손가락만
    pointers.set(ev.pointerId, p);
    if (!BB.begin(p.x, p.y)) toast('먼저 사진을 불러와 주세요');
    return;
  }

  // 스포이드 중 — 이 탭은 색만 뽑고 끝
  if (Eye.active) {
    const kind = Eye.kind;
    const hex = pickColorAt(p.x, p.y);
    endEyedrop();
    if (hex) { applyColor(kind, hex); toast('색을 뽑았어요 ' + hex); }
    else toast('그 자리 색을 못 읽었어요', 2600);
    Ed.render(); renderPanel();
    return;
  }

  pointers.set(ev.pointerId, p);

  if (pointers.size === 2) {
    const [a, b] = Array.from(pointers.values());
    const sel = selected();
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    // 콜라주 — 두 손가락이 놓인 칸을 그대로 집기
    if (!sel && Ed.layout !== 'one') {
      const Rc = Ed.cellAt(mx, my);
      if (Rc && Ed.cells[Rc.i]) { Ed.activeCell = Rc.i; Ed.render(); }
    }
    const target = sel || ((Ed.photoMode || Ed.layout !== 'one') ? 'photo' : null);
    if (target) {
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      pinch = {
        target,
        d0: Math.hypot(a.x - b.x, a.y - b.y),
        a0: Math.atan2(b.y - a.y, b.x - a.x),
        cx, cy,
        size0: sel && isTextLike(sel) ? sel.size : null,
        size20: sel && sel.type === 'stack' ? (sel.size2 || null) : null,
        scale0: sel && !isTextLike(sel) ? (sel.scale || 1) : 1,
        rot0: sel ? (sel.rot || 0) : 0,
        ps0: Ed.photo ? Ed.photo.scale : 1,
        pox: Ed.photo ? Ed.photo.ox : 0,
        poy: Ed.photo ? Ed.photo.oy : 0,
        moved: false
      };
      drag = null;
    }
    return;
  }
  if (pointers.size > 2) return;

  // 선택된 요소의 조작 버튼
  const h = Ed.hitHandle(p.x, p.y);
  if (h === 'del') { deleteSel(); return; }
  if (h === 'handle') {
    const el = selected();
    const d = Math.hypot(p.x - el.x, p.y - el.y);
    drag = {
      mode: 'handle', el, d0: d,
      ang0: Math.atan2(p.y - el.y, p.x - el.x),
      size0: isTextLike(el) ? el.size : null,
      size20: el.type === 'stack' ? (el.size2 || null) : null,
      scale0: el.scale || 1, rot0: el.rot || 0
    };
    return;
  }

  // 요소 히트테스트 (위에서부터)
  let hit = null;
  for (let i = Ed.els.length - 1; i >= 0; i--) {
    if (hitEl(Ed.els[i], p.x, p.y)) { hit = Ed.els[i]; break; }
  }

  const now = Date.now();
  const isDouble = now - lastTap.t < 330 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30 * (Ed.W / 1080);
  lastTap = { t: now, x: p.x, y: p.y };

  if (hit) {
    if (Ed.selId !== hit.id) selectEl(hit.id);
    if (isDouble && !hit.locked) { openEditorFor(hit); return; }
    drag = { mode: 'move', el: hit, ox: hit.x - p.x, oy: hit.y - p.y, moved: false };
    return;
  }

  // 콜라주 — 탭한 칸이 대상
  if (Ed.layout !== 'one') {
    const R = Ed.cellAt(p.x, p.y);
    if (R) {
      Ed.activeCell = R.i;
      const cell = Ed.cells[R.i];
      if (Ed.selId) selectEl(null);
      if (!cell || isDouble) {
        Ed.render(); renderPanel();
        openCellPicker(R.i, false);
        return;
      }
      drag = { mode: 'cell', i: R.i, R, ox: cell.ox || 0, oy: cell.oy || 0, sx: p.x, sy: p.y, moved: false };
      Ed.render(); renderPanel();
      return;
    }
  }

  if (Ed.photoMode && Ed.photo) {
    drag = { mode: 'photo', ox: Ed.photo.ox, oy: Ed.photo.oy, sx: p.x, sy: p.y };
    return;
  }
  if (Ed.selId) selectEl(null);
});

cv.addEventListener('pointermove', ev => {
  if (!pointers.has(ev.pointerId)) return;
  ev.preventDefault();
  const p = canvasPos(ev);
  pointers.set(ev.pointerId, p);

  if (BB.mode) {
    BB.extend(p.x, p.y);
    return;
  }

  if (pinch) {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return;
    const [a, b] = pts;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const ratio = pinch.d0 > 10 ? d / pinch.d0 : 1;
    if (pinch.target === 'photo' && Ed.photo) {
      Ed.photo.scale = clamp(pinch.ps0 * ratio, 0.4, 6);
      Ed.photo.ox = pinch.pox + ((a.x + b.x) / 2 - pinch.cx);
      Ed.photo.oy = pinch.poy + ((a.y + b.y) / 2 - pinch.cy);
      if (Ed.layout !== 'one') {
        const R = Ed.cellRects(Ed.W, Ed.H)[Ed.activeCell];
        if (R) Ed.clampCellOffset(Ed.photo, R);
      }
    } else if (pinch.target) {
      const el = pinch.target;
      if (el.jAnchor) el.jAnchor = null;
      if (isTextLike(el)) {
        applySizeRatio(el, pinch.size0, pinch.size20, ratio);
      } else {
        el.scale = clamp(pinch.scale0 * ratio, 0.15, 8);
      }
      el.rot = pinch.rot0 + (ang - pinch.a0);
    }
    pinch.moved = true;
    Ed.render();
    return;
  }

  if (!drag) return;
  if (drag.mode === 'move') {
    drag.el.x = p.x + drag.ox;
    drag.el.y = p.y + drag.oy;
    if (drag.el.jAnchor) drag.el.jAnchor = null;
    drag.moved = true;
  } else if (drag.mode === 'handle') {
    const el = drag.el;
    const d = Math.max(12, Math.hypot(p.x - el.x, p.y - el.y));
    const ratio = d / Math.max(12, drag.d0);
    if (drag.size0 != null) applySizeRatio(el, drag.size0, drag.size20, ratio);
    else el.scale = clamp(drag.scale0 * ratio, 0.15, 8);
    if (isJoryu(el) && el.jAnchor) Ed.joryuPlace(el, el.jAnchor);
    el.rot = drag.rot0 + (Math.atan2(p.y - el.y, p.x - el.x) - drag.ang0);
    drag.moved = true;
  } else if (drag.mode === 'cell') {
    const cell = Ed.cells[drag.i];
    if (cell) {
      cell.ox = drag.ox + (p.x - drag.sx);
      cell.oy = drag.oy + (p.y - drag.sy);
      Ed.clampCellOffset(cell, drag.R);
      drag.moved = true;
    }
  } else if (drag.mode === 'photo' && Ed.photo) {
    Ed.photo.ox = drag.ox + (p.x - drag.sx);
    Ed.photo.oy = drag.oy + (p.y - drag.sy);
  }
  Ed.render();
});

function endPointer(ev) {
  if (!pointers.has(ev.pointerId)) return;
  pointers.delete(ev.pointerId);
  if (BB.mode) {
    BB.end();
    updateSelbar();
    const note = document.getElementById('bbNote');
    if (note) note.textContent = BB.noteText();
    const badge = document.getElementById('bbBadge');
    if (badge) { const n = BB.count(); badge.textContent = n ? n + '획' : ''; badge.hidden = !n; }
    renderPanel();
    return;
  }
  if (pinch) {
    if (pointers.size < 2) {
      if (pinch.moved) Ed.snapshot();
      pinch = null;
    }
    return;
  }
  if (drag) {
    if (drag.moved) Ed.snapshot();
    drag = null;
  }
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', ev => { if (drag || pinch || BB.mode) endPointer(ev); });

/* ---------- element actions ---------- */
function deleteSel() {
  const i = Ed.els.findIndex(e => e.id === Ed.selId);
  if (i < 0) return;
  Ed.els.splice(i, 1);
  Ed.selId = null;
  Ed.snapshot();
  updateSelbar();
  Ed.render();
  updateEmpty();
}
function duplicateSel() {
  const el = selected(); if (!el) return;
  const c = JSON.parse(JSON.stringify(el));
  c.id = 'e' + (Ed.nextId++);
  c.x += 26; c.y += 26;
  Ed.els.push(c);
  Ed.selId = c.id;
  Ed.snapshot(); refreshView();
}
function bringFront() {
  const el = selected(); if (!el) return;
  Ed.els.splice(Ed.els.indexOf(el), 1); Ed.els.push(el);
  Ed.snapshot(); refreshView();
}
function bringBack() {
  const el = selected(); if (!el) return;
  Ed.els.splice(Ed.els.indexOf(el), 1); Ed.els.unshift(el);
  Ed.snapshot(); refreshView();
}

$$('#selbar button').forEach(b => {
  b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (a === 'dup') duplicateSel();
    else if (a === 'front') bringFront();
    else if (a === 'back') bringBack();
    else if (a === 'del') deleteSel();
    else if (a === 'edit') openEditorFor(selected());
  });
});

/* ---------- text editing ---------- */
function openEditorFor(el) {
  if (!el) return;
  selectEl(el.id);
  setTab('text');
  setTimeout(() => {
    const ta = $('#taText');
    if (ta) { ta.value = el.text || ''; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }, 60);
}

/* ---------- photo ---------- */
$('#btnPickPhoto').addEventListener('click', () => $('#filePhoto').click());
$('#filePhoto').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  await loadPhotoFile(file);
});

/* 콜라주 칸 사진 — 한 장 / 여러 장 */
async function onCellFiles(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;
  const start = ST.cellTarget == null ? Ed.activeCell : ST.cellTarget;
  ST.cellTarget = null;
  if (Ed.layout === 'one') { await loadPhotoFile(files[0]); return; }
  await fillCells(files, start);
}
$('#fileCollage').addEventListener('change', onCellFiles);
$('#fileCollageMany').addEventListener('change', onCellFiles);
$('#eyeCancel').addEventListener('click', () => { endEyedrop(); Ed.render(); renderPanel(); });
$('#brushDone').addEventListener('click', () => { BB.exit(); Ed.render(); });

/* 투명 PNG 붙여넣기 */
async function pasteImage() {
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = (it.types || []).find(t => t.startsWith('image/'));
        if (type) {
          const blob = await it.getType(type);
          const file = new File([blob], 'paste.png', { type });
          if (await loadPhotoFile(file)) return;
        }
      }
      toast('클립보드에 이미지가 없어요. 사진앱에서 길게 눌러 복사한 뒤 다시 눌러주세요', 3000);
    } else {
      toast('이 화면을 길게 눌러 “붙여넣기”를 눌러주세요', 3000);
    }
  } catch (e) {
    toast('붙여넣기 권한이 없어요 — 사진앱에서 복사 후 이 화면을 길게 눌러 붙여넣기 해주세요', 3400);
  }
}

document.addEventListener('paste', async e => {
  const items = (e.clipboardData && e.clipboardData.items) || [];
  for (const it of items) {
    if (it.type && it.type.startsWith('image/')) {
      const file = it.getAsFile();
      if (file) { e.preventDefault(); await loadPhotoFile(file); return; }
    }
  }
});

/* ---------- panels ---------- */
function setTab(name) {
  ST.tab = name;
  $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  renderPanel();
}

function syncPanelToSelection() {
  const el = selected();
  if (!el) return;
  if (el.type === 'text' || el.type === 'bubble') {
    ST.draftText = el.text;
    ST.preset = TEXT_PRESETS.find(p => p.id === el.presetId) || ST.preset;
    ST.font = el.font; ST.size = el.size;
    if (ST.tab === 'text' || ST.tab === 'bubble') renderPanel();
  }
  if (el.type === 'box') {
    ST.boxColor = el.fill || ST.boxColor;
    ST.boxStyle = el.style || ST.boxStyle;
    if (ST.tab === 'box') renderPanel();
  }
}

function renderPanel() {
  const p = $('#panel');
  p.classList.toggle('no-photo', !Ed.photo);
  let html = '';
  if (ST.tab === 'photo') html = panelPhoto();
  else if (ST.tab === 'text') html = panelText();
  else if (ST.tab === 'color') html = panelColor();
  else if (ST.tab === 'box') html = panelBox();
  else if (ST.tab === 'bubble') html = panelBubble();
  else if (ST.tab === 'sticker') html = panelSticker();
  else if (ST.tab === 'deco') html = panelDeco();
  else if (ST.tab === 'phrase') html = panelPhrase();
  else if (ST.tab === 'emoji') html = panelEmoji();
  p.innerHTML = html;
  bindPanel();
  const keep = p.scrollTop;
  p.scrollTop = keep;
}

/** 영상 레시피 — 뽀용 화이트(clean 84 · 그레인 +19) · 로맨틱(romantic 60 · 글로우 +20) */
const PW_CLEAN = 84, PW_GRAIN = 19, PW_ROMANTIC = 60, PW_GLOW = 20;
function pwRulerHTML(key, val) {
  const ticks = Array.from({ length: 41 }, (_, i) => {
    const h = i % 10 === 0 ? 15 : i % 5 === 0 ? 10 : 6;
    return `<i style="height:${h}px"></i>`;
  }).join('');
  return `<div class="pw-ruler" id="pwRuler" data-pw="${key}">
    <div class="pw-ticks">${ticks}</div>
    <div class="pw-dot" id="pwDot" style="left:${Math.max(0, Math.min(100, val))}%"></div>
  </div>`;
}

/* ----- 사진 ----- */
function panelPhoto() {
  const p = Ed.photo;
  const anyP = Ed.cells.some(Boolean);
  const adj = (p && p.adj) || { brightness: 100, contrast: 100, saturate: 100, warmth: 0 };
  const cleanV = Math.round(adj.clean || 0), grainV = Math.round(adj.grain || 0);
  const romV = Math.round(adj.romantic || 0), glowV = Math.round(adj.glow || 0);
  const selKey = PW_KEYS.includes(ST.pwItem) ? ST.pwItem : 'clean';
  const selVal = selKey === 'grain' ? grainV : selKey === 'romantic' ? romV : selKey === 'glow' ? glowV : cleanV;
  const ratios = [['orig', '원본'], ['1:1', '1:1'], ['4:5', '4:5'], ['9:16', '9:16']];
  const fills = [['#FFFFFF', '화이트'], [PAL.cream, '크림'], [PAL.ink, '블랙'], [PAL.butter, '버터']];
  const adjRow = (key, label, min, max, val) => `<div class="field-row"><label>${label}</label>
      <input type="range" data-adj="${key}" min="${min}" max="${max}" step="1" value="${Math.round(val)}">
      <span class="val">${Math.round(val)}</span></div>`;
  return `
  <div class="p-head"><span class="p-title">사진</span>
    <button class="chip sm" data-act="pick">${anyP ? '사진 바꾸기' : '사진 불러오기'}</button></div>
  ${anyP ? '' : `<div class="photo-empty"><p>사진첩에서 한 장 골라주세요.<br>사진 없이 스티커만 얹어도 돼요.</p>
      <button class="btn lime wide" data-act="pick">사진 불러오기</button></div>`}

  <div class="p-title">얼굴 가리기 <span class="pw-hint">자동 · 기기 안에서만</span>
    <span class="fb-badge" id="fbBadge" ${FB.faceCount() ? '' : 'hidden'}>${FB.faceCount() ? '얼굴 ' + FB.faceCount() : ''}</span></div>
  <div class="row" style="margin-bottom:6px">
    <button class="chip ${FB.on ? 'on' : ''}" data-fb-toggle="1">${FB.on ? '✓ 자동 얼굴 블러' : '자동 얼굴 블러 꺼짐'}</button>
  </div>
  <div class="fb-grid ${FB.on ? '' : 'off'}">
    ${[1, 2, 3].map(l => `<button class="fb-item ${FB.level === l ? 'on' : ''}" data-fb-level="${l}">
        <b>${l}단계</b><span>${(FB.LEVELS[l] || {}).label || ''}</span></button>`).join('')}
  </div>
  <div class="row fb-shapes ${FB.on ? '' : 'off'}" style="margin:6px 0 0">
    ${FB.SHAPES.map(([k, gl, lb]) => `<button class="chip sm ${FB.shape === k ? 'on' : ''}" data-fb-shape="${k}"><i class="fb-gl">${gl}</i>${lb}</button>`).join('')}
  </div>
  <p class="p-note" id="fbNote" style="margin:6px 0 10px">${FB.noteText()}</p>

${bbSection()}

  <div class="p-title">보정 <span class="pw-hint">뽀용 화이트 · 로맨틱</span></div>
  <div class="row" style="margin-bottom:6px">
    <button class="chip pw-apply" data-act="pw-preset">✦ 뽀용 화이트</button>
    <button class="chip pw-apply rom" data-act="rom-preset">✦ 로맨틱</button>
    <button class="chip" data-act="pw-off">원본으로</button>
  </div>
  <div class="pw-grid ${p ? '' : 'off'}">
    <button class="pw-item ${selKey === 'clean' ? 'on' : ''}" data-pw="clean">
      <span class="pw-ic">✦</span><span class="pw-nm">clean</span>
      <span class="pw-val" id="pwValClean">${cleanV}</span>
    </button>
    <button class="pw-item ${selKey === 'grain' ? 'on' : ''}" data-pw="grain">
      <span class="pw-ic">⁘</span><span class="pw-nm">그레인</span>
      <span class="pw-val" id="pwValGrain">+${grainV}</span>
    </button>
    <button class="pw-item rom ${selKey === 'romantic' ? 'on' : ''}" data-pw="romantic">
      <span class="pw-ic">✿</span><span class="pw-nm">romantic</span>
      <span class="pw-val" id="pwValRomantic">${romV}</span>
    </button>
    <button class="pw-item rom ${selKey === 'glow' ? 'on' : ''}" data-pw="glow">
      <span class="pw-ic">✧</span><span class="pw-nm">글로우</span>
      <span class="pw-val" id="pwValGlow">+${glowV}</span>
    </button>
  </div>
  <div class="pw-slider ${p ? '' : 'off'}">${pwRulerHTML(selKey, selVal)}</div>

  <div class="p-title">원터치 보정</div>
  <div class="big-row">
    <button class="big-btn dark" data-act="cut-black">🖤 누끼 → 블랙배경</button>
    <button class="big-btn warm" data-act="warm">🎞️ 웜톤 보정</button>
  </div>
  <div class="p-title">원터치 틀</div>
  <div class="tpl-row">
    <button class="tpl-btn" data-act="tpl-cute"><b>오늘의 귀여움</b><span>웜톤 + 흰 프레임 + 제목·소제목</span></button>
    <button class="tpl-btn" data-act="tpl-record"><b>오늘의 기록</b><span>날짜 + 제목 + 직각 소제목</span></button>
  </div>
  ${layoutRow()}
  <div class="row" style="margin-top:6px">
    <button class="chip ${p && p.scene === 'wood' ? 'on' : ''}" data-act="cut-wood">다크 우드 배경</button>
    <button class="chip" data-act="cut-only">누끼만 따기</button>
    <button class="chip" data-act="scene-off">배경 끄기</button>
  </div>
  <div class="field-row"><label>누끼 감도</label>
    <input type="range" id="rngCut" min="10" max="130" step="2" value="${ST.cutTol}">
    <span class="val" id="valCut">${ST.cutTol}</span></div>
  <div class="row">
    <button class="chip" data-act="paste">투명 PNG 붙여넣기</button>
  </div>

  <div class="p-title">웜톤</div>
  <div class="row">
    <button class="chip ${ST.warm === 'cozy' ? 'on' : ''}" data-warm="cozy">포근 웜톤</button>
    <button class="chip ${ST.warm === 'vintage' ? 'on' : ''}" data-warm="vintage">빈티지 웜톤</button>
    <button class="chip" data-act="warm-off">원본 톤</button>
  </div>
  <div class="field-row"><label>웜톤 강도</label>
    <input type="range" id="rngWarm" min="0" max="100" step="5" value="${ST.warmStrength}">
    <span class="val" id="valWarm">${ST.warmStrength}</span></div>

  <div class="p-title">미세 조정 ${p ? '' : '(사진을 넣으면 열려요)'}</div>
  <div class="adj-grid ${p ? '' : 'off'}">
    ${adjRow('brightness', '밝기', 60, 160, adj.brightness == null ? 100 : adj.brightness)}
    ${adjRow('contrast', '대비', 60, 160, adj.contrast == null ? 100 : adj.contrast)}
    ${adjRow('saturate', '채도', 0, 200, adj.saturate == null ? 100 : adj.saturate)}
    ${adjRow('warmth', '색온도', -80, 80, adj.warmth == null ? 0 : adj.warmth)}
  </div>

  <div class="p-title">비율</div>
  <div class="row">
    ${ratios.map(([v, l]) => `<button class="chip ${Ed.ratio === v ? 'on' : ''}" data-ratio="${v}">${l}</button>`).join('')}
  </div>
  <div class="p-title">사진 채우기</div>
  <div class="row">
    <button class="chip ${p && p.mode === 'cover' ? 'on' : ''}" data-fit="cover">꽉 채우기</button>
    <button class="chip ${p && p.mode === 'contain' ? 'on' : ''}" data-fit="contain">전체 보이기</button>
    ${fills.map(([c, n]) => `<button class="chip ${p && p.fill === c ? 'on' : ''}" data-fill="${c}">${n}</button>`).join('')}
  </div>
  <div class="row">
    <button class="chip ${Ed.photoMode ? 'on' : ''}" data-act="photomode">${Ed.photoMode ? '✓ 사진 조정 중' : '사진 위치·확대 조정'}</button>
    <button class="chip ${Ed.frameOn ? 'on' : ''}" data-act="frame-toggle">${Ed.frameOn ? '✓ 틀 프레임' : '틀 프레임'}</button>
    ${p ? `<button class="chip" data-act="delphoto">${Ed.layout !== 'one' ? '이 칸 사진 빼기' : '사진 빼기'}</button>` : ''}
    ${Ed.els.length ? '<button class="chip" data-act="clearall">모두 지우기</button>' : ''}
  </div>
  <div class="p-title">바탕색</div>
  ${colorCtl('bg', { palette: [PAL.white, PAL.cream, PAL.butter, PAL.ink, PAL.lime, PAL.pink, '#D9F99D', '#FEF3A1', '#FFD1DC', '#BAE6FD'] })}
  <p class="p-note">${Ed.photoMode ? '손가락으로 사진을 밀고, 두 손가락으로 확대·축소해요.' : '요소를 누르면 선택되고, 오른쪽 아래 네모를 끌면 크기·회전이 바뀌어요. 두 번 톡 누르면 글씨를 바로 고칠 수 있어요.'}</p>`;
}

/* ----- 영역 블러 (브러시 블러) ----- */
function bbSection() {
  const n = BB.count();
  const d = Math.round(clamp(48 * Math.sqrt(BB.size / BB.SIZE_MAX), 6, 48));
  return `  <div class="p-title">영역 블러 <span class="pw-hint">손가락으로 칠하기</span>
    <span class="fb-badge" id="bbBadge" ${n ? '' : 'hidden'}>${n ? n + '획' : ''}</span></div>
  <div class="row" style="margin-bottom:6px">
    <button class="chip ${BB.mode ? 'on' : ''}" data-bb-mode="1">${BB.mode ? '✓ 칠하는 중 — 끝내기' : '🖌 영역 블러 칠하기'}</button>
    ${n ? '<button class="chip sm" data-bb-undo="1">↶ 한 획 지우기</button>' : ''}
    ${n ? '<button class="chip sm" data-bb-clear="1">칠한 곳 모두 지우기</button>' : ''}
  </div>
  <div class="row" style="margin-bottom:6px">
    ${[1, 2, 3].map(l => `<button class="chip sm ${BB.level === l ? 'on' : ''}" data-bb-level="${l}">${l}단계 ${(BB.LEVELS[l] || {}).label || ''}</button>`).join('')}
  </div>
  <div class="bb-size">
    <div class="bb-prev"><div class="bb-dot" style="width:${d}px;height:${d}px"></div></div>
    <div class="bb-slider">
      <input type="range" id="rngBrush" min="${BB.SIZE_MIN}" max="${BB.SIZE_MAX}" step="5" value="${BB.size}">
      <div class="bb-size-t"><span>브러시 지름 <b id="valBrush">${BB.size}</b></span><span class="pw-hint">작게 ↔ 크게</span></div>
    </div>
  </div>
  <div class="row" style="margin-bottom:4px">
    ${BB.PRESETS.map(([l, v]) => `<button class="chip sm ${BB.size === v ? 'on' : ''}" data-bb-size="${v}">${l} ${v}</button>`).join('')}
  </div>
  <p class="p-note" id="bbNote" style="margin:2px 0 10px">${BB.noteText()}</p>`;
}

/* ----- 색 (선택한 요소의 색을 한자리에서) ----- */
function panelColor() {
  const el = selected();
  const rows = [];
  const add = k => { if (!rows.includes(k)) rows.push(k); };
  if (el) {
    if (hasText(el)) add('tcolor');
    if (el.type === 'text' || el.type === 'stack') add('tbg');
    if (el.type === 'box') { add('box'); add('tcolor'); }
    if (el.type === 'bubble') add('bubble');
    if (el.type === 'thought') add('thought');
    if (el.type === 'sticker') add('tint');
    if (el.type === 'deco' && el.kind === 'star3d') add('tint');
  } else {
    add('tcolor'); add('box'); add('bubble');
  }
  add('bg');
  return `
  <div class="p-head"><span class="p-title">색 ${el ? '· ' + typeLabel(el) + ' 색 바꾸기' : ''}</span>
    <span class="p-note" style="margin:0">파스텔 · 스포이드</span></div>
  ${rows.map(k => colorCtl(k)).join('')}
  <p class="p-note">💧 스포이드를 누른 뒤 사진을 톡 누르면 그 자리 색을 그대로 가져와요. 앞줄 칩은 연두·연노랑·연핑크·연하늘 같은 자주 쓰는 색이예요.</p>`;
}

/* ----- 글씨 (글씨·말풍선·생각풍선·2단박스·박스 모두 여기서 수정) ----- */
function panelText() {
  const el = selected();
  const edit = hasText(el);
  const txt = edit ? (el.text || '') : ST.draftText;
  const size = edit && el.size ? Math.round(el.size) : Math.round(ST.size);
  const fam = edit ? (el.font || ST.font) : ST.font;
  const col = edit ? (el.color || PAL.ink) : ST.textColor;
  const isText = el && el.type === 'text';
  const canStyle = !el || ['text', 'bubble', 'thought', 'stack', 'box'].includes(el.type);
  const jy = isJoryu(el) ? el : null;
  const jmode = jy ? (jy.bg.joryu === 'line' ? 'line' : 'block') : 'block';
  const jpad = jy ? (jy.bg.pad == null ? 0.3 : jy.bg.pad) : 0.3;
  const jalpha = jy ? (jy.bg.a == null ? 1 : jy.bg.a) : 0.92;
  const janchor = jy ? (jy.jAnchor || '') : '';
  const joryuBlock = jy ? `
  <div class="joryu-box">
    <div class="p-title">쥬류한끼 박스 설정 <span class="p-note" style="margin:0">— 원클릭 위치</span></div>
    <div class="row" style="margin:6px 0 6px">
      <button class="chip sm ${janchor === 'tc' ? 'on' : ''}" data-jpos="tc">상단 중앙</button>
      <button class="chip sm ${janchor === 'tr' ? 'on' : ''}" data-jpos="tr">우상단</button>
      <button class="chip sm ${janchor === 'tl' ? 'on' : ''}" data-jpos="tl">좌상단</button>
    </div>
    <div class="row" style="margin:0 0 4px">
      <button class="chip sm ${jmode === 'block' ? 'on' : ''}" data-jmode="block">통 박스</button>
      <button class="chip sm ${jmode === 'line' ? 'on' : ''}" data-jmode="line">줄별 박스</button>
    </div>
    <div class="field-row"><label>좌우 여백</label>
      <input type="range" id="rngJPad" min="5" max="80" step="1" value="${Math.round(jpad * 100)}">
      <span class="val" id="valJPad">${Math.round(jpad * 100)}</span></div>
    <div class="field-row"><label>배경 진하기</label>
      <input type="range" id="rngJAlpha" min="40" max="100" step="1" value="${Math.round(jalpha * 100)}">
      <span class="val" id="valJAlpha">${Math.round(jalpha * 100)}</span></div>
    <p class="p-note" style="margin:2px 0 4px">글자 크기는 아래 ‘크기’ 슬라이더로 조절해요. 손가락으로 직접 끌어 옮길 수도 있어요.</p>
  </div>` : '';
  const styleBlock = canStyle ? `
  <div class="p-title" style="margin:6px 0 6px">쥬류한끼 박스 <span class="p-note" style="margin:0">— 검정 박스 · 흰 고딕 · 촘촘 줄간격</span></div>
  <button class="btn wide ink" data-act="addjoryu" style="margin-bottom:8px">＋ 쥬류한끼 박스 문구 넣기</button>
  <div class="p-title" style="margin:6px 0 6px">오뜨 프리셋</div>
  <div class="preset-grid">
    ${TEXT_PRESETS.map(pr => presetCard(pr, isText ? el : null)).join('')}
  </div>
  <div class="p-title" style="margin:10px 0 6px">폰트</div>
  <div class="font-row">
    ${FONTS.map(f => {
        // lazy 폰트(대용량): 탭해서 실제로 쓸 때만 내려받고, 미리보기도 그 뒤에 바뀐다
        const pending = f.lazy && !ST.loadedFonts.has(f.name);
        const ff = pending ? '' : ` style="font-family:'${f.name}'"`;
        return `<button class="font-chip ${(fam === f.name) ? 'on' : ''}"
        data-font="${f.name}"${pending ? ' data-lazy="1"' : ''}${ff}>${f.name}<small>${f.group}${pending ? ' · 불러오기' : ''}</small></button>`;
      }).join('')}
  </div>
  <div class="field-row"><label>크기</label>
    <input type="range" id="rngSize" min="20" max="340" step="2" value="${clamp(size, 20, 340)}">
    <span class="val" id="valSize">${size}</span></div>
  <div class="p-title">글자색</div>
  ${colorCtl('tcolor')}
  ${el && el.type === 'text' ? `<div class="p-title">배경 박스 <span class="p-note" style="margin:0">— 완전 직각</span></div>
  <div class="row" style="margin:-2px 0 6px">
    <button class="chip sm" data-tbg="none">✕ 박스 없음</button>
  </div>
  ${colorCtl('tbg')}` : ''}` : '';
  return `
  <div class="p-head"><span class="p-title">글씨 ${edit ? '· ' + typeLabel(el) + ' 수정 중' : ''}</span></div>
  <textarea class="txt-area" id="taText" placeholder="여기에 글씨를 써요 (줄바꿈 가능)" rows="2">${escapeHtml(txt)}</textarea>
  ${el && el.type === 'stack' ? `<div class="p-sub">↳ 아래 검정 박스 글씨</div>
    <textarea class="txt-area" id="taText2" rows="2">${escapeHtml(el.text2 || '')}</textarea>` : ''}
  ${el && el.type === 'thought' && el.inner ? `<p class="p-note">지금은 구름 속에 ${el.inner === 'emoji' ? '이모지' : '스티커'}가 들어 있어요. 글씨를 보이게 하려면 말풍선 탭에서 ‘글씨’를 눌러주세요.</p>` : ''}
  <div class="row" style="margin-top:8px">
    <button class="chip lime" data-act="addtext" style="background:${PAL.lime}">＋ 글씨 넣기</button>
    ${edit ? '<button class="chip" data-act="del">선택 삭제</button>' : ''}
  </div>
  ${joryuBlock}
  ${styleBlock}
  <p class="p-note" style="margin-top:8px">${edit ? '지금은 선택된 요소의 글씨를 고치는 중이에요. 두 번 톡 눌러도 바로 고칠 수 있어요.' : '프리셋을 누르면 새 글씨가 생겨요.'}</p>`;
}

function presetCard(pr, el) {
  const s = pr.st;
  let style = `color:${s.color};font-family:'${s.font}';font-size:19px;font-weight:${s.weight || 400};`;
  let cls = 'preset';
  if (s.s1) style += `-webkit-text-stroke:${Math.max(1, s.s1.w * 26)}px ${s.s1.c};paint-order:stroke fill;`;
  if (s.bg) style += `background:${s.bg.c};padding:2px 6px;`;
  if (s.hl) style += `background:linear-gradient(transparent 62%, ${s.hl} 62%);`;
  if (el && el.presetId === pr.id) cls += ' on';
  return `<button class="${cls}" data-preset="${pr.id}">
    <span class="pv" style="${style}">${pr.sample}</span><span class="lbl">${pr.label}</span></button>`;
}

/* ----- 박스 ----- */
function panelBox() {
  const el = selected();
  const isBox = el && el.type === 'box';
  const isStack = el && el.type === 'stack';
  return `
  <div class="p-head"><span class="p-title">박스 ${isBox ? '· 선택된 박스 수정 중' : isStack ? '· 2단 박스 수정 중' : ''}</span></div>
  <div class="row">${BOX_STYLES.map(s => `<button class="chip ${ST.boxStyle === s.id ? 'on' : ''}" data-bstyle="${s.id}">${s.label}</button>`).join('')}</div>
  <div class="p-title">색 (전부 직각)</div>
  ${colorCtl('box')}
  <div class="row" style="margin-top:10px">
    <button class="chip" data-act="addbox" style="background:${PAL.ink};color:#fff">＋ 박스 넣기</button>
    <button class="chip" data-act="addstack">＋ 2단 겹친 박스</button>
    ${isBox ? '<button class="chip" data-act="boxtext">박스에 글씨</button><button class="chip" data-act="del">삭제</button>' : ''}
    ${isStack ? '<button class="chip" data-act="edit">위/아래 글씨 고치기</button><button class="chip" data-act="del">삭제</button>' : ''}
  </div>
  ${isStack ? `<p class="p-note">흰 박스·검정 박스 글이 각각 따로 고쳐져요. ‘글씨’ 탭에서도 두 칸 모두 수정할 수 있어요.</p>` : ''}
  <p class="p-note">${isBox ? '색을 누르면 선택된 박스 색이 바뀌어요.' : '색을 누르면 그 색 박스가 바로 생겨요.'}</p>`;
}

/* ----- 말풍선 ----- */
function thoughtStickerPicker() {
  const src = ST.thoughtSrc || 'face';
  let list = [];
  if (src === 'face') list = ST.manifests.line.filter(s => s.tags.includes('face') && s.file.includes('_icon_'));
  else if (src === 'bam') list = ST.manifests.bam;
  else list = ST.manifests.jelly;
  const dir = src === 'jelly' ? 'jelly' : src === 'bam' ? 'bam' : 'line';
  const tabs = [['face', '라벨기 표정'], ['bam', '오도독밤'], ['jelly', '3D 젤리']];
  return `<div class="src-row">${tabs.map(([k, l]) => `<button class="chip sm ${src === k ? 'on' : ''}" data-thsrc="${k}">${l}</button>`).join('')}</div>
    ${list.length ? `<div class="st-grid">${list.map(s => `<button class="st" data-thsticker="${s.file}" data-thdir="${dir}" title="${escapeHtml(s.name)}"><img src="stickers/${dir}/${s.file}" alt="${escapeHtml(s.name)}" loading="lazy"></button>`).join('')}</div>` : '<p class="p-note">목록 불러오는 중…</p>'}`;
}

function panelBubble() {
  const el = selected();
  const isB = el && el.type === 'bubble';
  const isT = el && el.type === 'thought';
  const curKind = isB ? el.kind : (isT ? 'thought' : ST.bubbleKind);
  const curFill = isB ? el.fill : ST.bubbleFill;
  const isImsg = isB && el.kind === 'imsg';
  const colors = isB && el.kind === 'imsg'
    ? [IMSG.red, IMSG.blue, IMSG.grey, PAL.white, PAL.cream, PAL.ink]
    : [PAL.white, PAL.cream, PAL.butter, PAL.lime, PAL.mint, PAL.sky, PAL.rose, PAL.lav, PAL.ink];
  let extra = '';
  if (isImsg) {
    extra += `<div class="row" style="margin-top:6px">
      <button class="chip" data-imsgc="${IMSG.red}" style="background:${IMSG.red};color:#fff;border-color:${IMSG.red}">내가 받은 말(빨강)</button>
      <button class="chip" data-imsgc="${IMSG.blue}" style="background:${IMSG.blue};color:#fff;border-color:${IMSG.blue}">내가 보낸 말(파랑)</button>
      <button class="chip" data-imsgc="${IMSG.grey}" style="background:${IMSG.grey};color:#fff;border-color:${IMSG.grey}">회색</button></div>
      <p class="p-note">글씨는 두 번 톡 누르면 바로 고칠 수 있어요.</p>`;
  }
  if (isT) {
    const mode = el.inner || 'text';
    extra += `<div class="p-title">구름 속 내용 <span class="p-note" style="margin:0">— 뭐든 넣어보세요</span></div>
      <div class="row">
        <button class="chip ${mode === 'text' ? 'on' : ''}" data-thmode="text">글씨</button>
        <button class="chip ${mode === 'emoji' ? 'on' : ''}" data-thmode="emoji">이모지</button>
        <button class="chip ${mode === 'sticker' ? 'on' : ''}" data-thmode="sticker">스티커</button>
      </div>`;
    if (mode === 'text') {
      extra += `<p class="p-note">구름 속 글씨는 ‘글씨’ 탭이나 두 번 톡으로 고쳐요.</p>`;
    } else if (mode === 'emoji') {
      extra += `<div class="field-row" style="margin-top:8px;gap:6px">
          <input type="text" id="thEmojiInput" class="txt-inline" maxlength="8" placeholder="이모지 직접 입력 (😀 붙여넣기)" value="${escapeHtml(el.innerEmoji || '')}">
        </div>
        <div class="emo-grid" style="margin-top:6px">${EMOJIS.map(e => `<button class="emo ${el.innerEmoji === e ? 'on' : ''}" data-themoji="${e}">${e}</button>`).join('')}</div>`;
    } else {
      extra += thoughtStickerPicker();
    }
    extra += `<div class="row" style="margin-top:10px">
        <button class="chip ${el.heart ? 'on' : ''}" data-thheart="1">♥ 하트 장식 ${el.heart ? '켜짐' : '꺼짐'}</button>
      </div>`;
  }
  return `
  <div class="p-head"><span class="p-title">말풍선 ${isB ? '· 선택된 말풍선 수정 중' : isT ? '· 생각풍선 수정 중' : ''}</span></div>
  <div class="row">${BUBBLES.map(b => `<button class="chip ${(curKind === b.id) ? 'on' : ''}" data-bubble="${b.id}">${b.label}</button>`).join('')}</div>
  ${isT ? '' : `<div class="p-title">색</div>
  ${colorCtl('bubble', { palette: colors })}`}
  <div class="row" style="margin-top:10px">
    <button class="chip" data-act="addbubble" style="background:${PAL.ink};color:#fff">＋ 말풍선 넣기</button>
    ${(isB || isT) ? '<button class="chip" data-act="edit">글씨 수정</button><button class="chip" data-act="del">삭제</button>' : ''}
  </div>
  ${extra}
  <p class="p-note">말풍선 안 글씨는 두 번 톡 누르면 바로 고칠 수 있어요.</p>`;
}

/* ----- 스티커 ----- */
const SRC_TABS = [
  ['face', '표정·얼굴'], ['heart', '하트·별'], ['thing', '사물'], ['frame', '프레임'],
  ['phrase', '다꾸 문구'], ['jelly', '3D 젤리'], ['bam', '오도독밤'], ['mine', '내 사진']
];
function panelSticker() {
  const el = selected();
  const onSticker = el && el.type === 'sticker';
  return `
  <div class="p-head"><span class="p-title">스티커</span>
    <span class="p-note" style="margin:0">${ST.stickerSrc === 'mine' ? '' : '눌러서 얹기'}</span></div>
  ${onSticker ? `<div class="p-title">${tintLabel(el)} <span class="p-note" style="margin:0">— 별·하트 색도 바뀌여요</span></div>
  ${colorCtl('tint')}
  <div class="row" style="margin:-2px 0 8px"><button class="chip sm" data-act="tint-clear">원래 색으로</button></div>` : ''}
  <div class="src-row">${SRC_TABS.map(([k, l]) => `<button class="chip sm ${ST.stickerSrc === k ? 'on' : ''}" data-src="${k}">${l}</button>`).join('')}</div>
  <div id="stickerBody">${stickerBody()}</div>`;
}
function stickerBody() {
  if (ST.stickerSrc === 'mine') {
    return `<div class="photo-empty"><p>내가 가진 PNG·JPG를 스티커로 얹어요.<br>흰 배경 그림은 누끼까지 자동으로 따줘요.</p>
      <button class="btn lime wide" data-act="upsticker">내 이미지 불러오기</button></div>`;
  }
  let list = [];
  if (['face', 'heart', 'thing', 'frame', 'phrase'].includes(ST.stickerSrc)) {
    list = ST.manifests.line.filter(s => s.tags.includes(ST.stickerSrc));
    if (ST.stickerSrc === 'face') {
      const icon = list.filter(s => s.file.includes('_icon_'));
      const ph = list.filter(s => s.file.includes('_phrase_'));
      list = icon.concat(ph);
    }
  } else if (ST.stickerSrc === 'jelly') list = ST.manifests.jelly;
  else if (ST.stickerSrc === 'bam') list = ST.manifests.bam;
  if (!list.length) return '<p class="p-note">불러오는 중…</p>';
  return `<div class="st-grid">${list.map(s =>
    `<button class="st" data-sticker="${s.file}" data-cat="${ST.stickerSrc}" title="${s.name}">
       <img src="stickers/${ST.stickerSrc === 'jelly' ? 'jelly' : ST.stickerSrc === 'bam' ? 'bam' : 'line'}/${s.file}" alt="${s.name}" loading="lazy"></button>`).join('')}</div>`;
}

/* ----- 데코 ----- */
const DECO_ICON = { music: '♪', star3d: '★', datetag: '▤', badge: 'PLUS', stamp: '◉', sparkle: '✦', tape: '▰', arrow: '↝', polaroid: '▢' };
function panelDeco() {
  const el = selected();
  const onStar = el && el.type === 'deco' && el.kind === 'star3d';
  return `
  <div class="p-head"><span class="p-title">데코 · 챡 스타일</span></div>
  ${onStar ? `<div class="p-title">별 색</div>${colorCtl('tint')}` : ''}
  <div class="deco-grid">
    ${DECOS.map(d => `<button class="deco-card" data-deco="${d.id}">
      <b>${DECO_ICON[d.id] || '✦'}</b><span>${d.label}</span></button>`).join('')}
  </div>
  <p class="p-note" style="margin-top:8px">음악바·날짜태그·스탬프는 두 번 톡 누르면 문구를 고칠 수 있어요.</p>`;
}

/* ----- 문구 ----- */
function panelPhrase() {
  const cats = ['프리셋', '챡 프레임', '병맛·재치', '카오모지·아스키아트', '응원·갓생', '다꾸·기록 태그', '애정·덕질', '영문·기타', '영어 한 줄'];
  let items = [];
  if (ST.phraseCat === '프리셋') {
    items = TEXT_PRESETS.map(p => ({ cat: '글씨 프리셋', text: p.sample, preset: p.id }));
  } else if (ST.phraseCat === '챡 프레임') {
    items = (window.FRAMES || []).map(f => ({ cat: f.cat, text: f.text }));
  } else if (ST.phraseCat === '영어 한 줄') {
    items = (window.EN_LINES || []).map(t => ({ cat: 'journalforlyds 원문', text: t }));
  } else {
    items = (window.PHRASES || []).filter(p => p.cat === ST.phraseCat);
  }
  return `
  <div class="p-head"><span class="p-title">문구</span><span class="p-note" style="margin:0">누르면 그대로 들어가요</span></div>
  <div class="row">${cats.map(c => `<button class="chip sm ${ST.phraseCat === c ? 'on' : ''}" data-pcat="${c}">${c}</button>`).join('')}</div>
  <div class="phrase-list">
    ${items.map(it => `<button class="phrase" data-phrase="${encodeURIComponent(it.text)}" ${it.preset ? `data-ppreset="${it.preset}"` : ''}><b>${it.cat}</b><span>${escapeHtml(it.text)}</span></button>`).join('')}
  </div>`;
}

/* ----- 이모지 ----- */
function panelEmoji() {
  return `
  <div class="p-head"><span class="p-title">이모지</span></div>
  <div class="emo-grid">${EMOJIS.map(e => `<button class="emo" data-emoji="${e}">${e}</button>`).join('')}</div>
  <p class="p-note" style="margin-top:8px">큰 이모지도 얹을 수 있어요 — 넣은 뒤 크기 조절.</p>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- panel bindings ---------- */
function bindPanel() {
  const p = $('#panel');

  p.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (a === 'pick') $('#filePhoto').click();
    else if (a === 'tpl-cute') applyTemplate('cute');
    else if (a === 'tpl-record') applyTemplate('record');
    else if (a === 'cut-black') doCutout('black');
    else if (a === 'cut-wood') doCutout('wood');
    else if (a === 'cut-only') doCutout(Ed.photo && Ed.photo.scene ? Ed.photo.scene : 'black');
    else if (a === 'scene-off') { if (Ed.photo) { Ed.photo.scene = null; Ed.setFrameOn(!!Ed.frameDefault); Ed.render(); renderPanel(); } }
    else if (a === 'warm') { applyWarm(ST.warm || 'cozy', ST.warmStrength); renderPanel(); }
    else if (a === 'warm-off') { warmOff(); renderPanel(); }
    else if (a === 'pw-preset') {
      if (!Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
      ST.pwItem = 'clean'; ST.pwClean = PW_CLEAN; ST.pwGrain = PW_GRAIN;
      ST.warm = null;   // 웜톤과 겹치지 않게 — 영상과 같은 ‘clean’ 단독 톤
      adjSoon({
        clean: PW_CLEAN, grain: PW_GRAIN, romantic: 0, glow: 0,
        brightness: 100, contrast: 100, saturate: 100, warmth: 0, lift: 0, tint: null
      });
      renderPanel();
      toast('뽀용 화이트 — clean 84 · 그레인 +19');
    }
    else if (a === 'rom-preset') {
      if (!Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
      ST.pwItem = 'romantic'; ST.pwRomantic = PW_ROMANTIC; ST.pwGlow = PW_GLOW;
      ST.warm = null;   // 웜톤 초기화 — 영상과 같은 로맨틱 단독 톤
      adjSoon({
        romantic: PW_ROMANTIC, glow: PW_GLOW, clean: 0, grain: 0,
        brightness: 100, contrast: 100, saturate: 100, warmth: 0, lift: 0, tint: null
      });
      renderPanel();
      toast('로맨틱 — romantic 60 · 글로우 +20');
    }
    else if (a === 'pw-off') {
      if (!Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
      ST.pwClean = 0; ST.pwGrain = 0; ST.pwRomantic = 0; ST.pwGlow = 0;
      adjSoon({ clean: 0, grain: 0, romantic: 0, glow: 0 });
      renderPanel();
    }
    else if (a === 'paste') pasteImage();
    else if (a === 'frame-toggle') {
      if (Ed.photo) {
        if (Ed.frameOn) { if (Ed.photo.frame) Ed.frameDefault = Ed.photo.frame; Ed.setFrameOn(false); }
        else {
          if (!Ed.frameDefault) Ed.frameDefault = { x: 0.06, y: 0.06, w: 0.88, h: 0.72, r: 0, bw: 6, bc: '#FFFFFF', bg: '#FFFFFF' };
          Ed.setFrameOn(true);
        }
        Ed.render(); renderPanel();
      } else toast('사진을 먼저 불러와 주세요');
    }
    else if (a === 'photomode') { Ed.photoMode = !Ed.photoMode; renderPanel(); toast(Ed.photoMode ? '사진 조정 모드 — 끌어서 이동' : '사진 조정 끝'); }
    else if (a === 'delphoto') { if (BB.mode) BB.setMode(false); Ed.photo = null; refreshView(); renderPanel(); }
    else if (a === 'clearall') {
      Ed.els = []; Ed.selId = null; Ed.snapshot(); refreshView(); renderPanel();
      toast('다 지웠어요 — ↺ 로 되돌릴 수 있어요');
    }
    else if (a === 'addtext') addTextFromPanel();
    else if (a === 'addjoryu') addJoryuText();
    else if (a === 'addbox') addBox(ST.boxColor, ST.boxStyle);
    else if (a === 'addstack') addStack();
    else if (a === 'addbubble') addBubble(ST.bubbleKind, ST.bubbleFill);
    else if (a === 'boxtext') { const el = selected(); if (el) openEditorFor(el); }
    else if (a === 'del') deleteSel();
    else if (a === 'edit') openEditorFor(selected());
    else if (a === 'upsticker') $('#fileSticker').click();
    else if (a === 'pickmulti') { ST.cellTarget = Math.max(0, Ed.cells.findIndex(c => !c)); Ed.activeCell = ST.cellTarget === -1 ? 0 : ST.cellTarget; $('#fileCollageMany').click(); }
    else if (a === 'pickcell') openCellPicker(Ed.activeCell, false);
    else if (a === 'tint-clear') {
      const el = selected();
      if (el && el.type === 'sticker') { el.tint = null; Ed.render(); renderPanel(); }
    }
  }));

  /* 영역 블러 — 켜기 / 붓 크기 / 강도 / 되돌리기 */
  p.querySelectorAll('[data-bb-mode]').forEach(b => b.addEventListener('click', () => {
    if (!Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
    if (!BB.mode) {
      if (Eye.active) { endEyedrop(); }
      Ed.selId = null;
    }
    const on = BB.setMode(!BB.mode);
    renderPanel();
    Ed.render();
    toast(on ? '영역 블러 — 사진 위를 손가락으로 칠해요' : '영역 블러 칠하기 끝', 2300);
  }));
  p.querySelectorAll('[data-bb-level]').forEach(b => b.addEventListener('click', () => {
    BB.level = +b.dataset.bbLevel || 2;
    BB.tick(); renderPanel();
  }));
  p.querySelectorAll('[data-bb-size]').forEach(b => b.addEventListener('click', () => {
    BB.size = clamp(+b.dataset.bbSize || 170, BB.SIZE_MIN, BB.SIZE_MAX);
    if (BB.mode) BB.showRing();
    renderPanel();
  }));
  const rb = p.querySelector('#rngBrush');
  if (rb) rb.addEventListener('input', () => {
    BB.size = clamp(+rb.value, BB.SIZE_MIN, BB.SIZE_MAX);
    const lab = p.querySelector('#valBrush'); if (lab) lab.textContent = BB.size;
    const dot = p.querySelector('.bb-dot');
    if (dot) {
      const d = Math.round(clamp(48 * Math.sqrt(BB.size / BB.SIZE_MAX), 6, 48));
      dot.style.width = dot.style.height = d + 'px';
    }
    if (BB.mode) BB.showRing();
  });
  p.querySelectorAll('[data-bb-undo]').forEach(b => b.addEventListener('click', () => {
    if (BB.undo()) { renderPanel(); toast('한 획 지웠어요', 1800); }
  }));
  p.querySelectorAll('[data-bb-clear]').forEach(b => b.addEventListener('click', () => {
    if (BB.clear()) { renderPanel(); toast('칠한 블러를 모두 지웠어요', 2000); }
  }));

  /* 얼굴 자동 블러 — 켜기 / 강도 3단계 / 모양 4종 */
  p.querySelectorAll('[data-fb-toggle]').forEach(b => b.addEventListener('click', () => {
    FB.on = !FB.on;
    FB.reapply(); renderPanel();
    toast(FB.on ? '자동 얼굴 블러 켰어요' : '자동 얼굴 블러 껐어요', 2200);
  }));
  p.querySelectorAll('[data-fb-level]').forEach(b => b.addEventListener('click', () => {
    FB.level = +b.dataset.fbLevel || 2;
    FB.reapply(); renderPanel();
  }));
  p.querySelectorAll('[data-fb-shape]').forEach(b => b.addEventListener('click', () => {
    FB.shape = b.dataset.fbShape || 'circle';
    FB.reapply(); renderPanel();
  }));

  p.querySelectorAll('[data-lay]').forEach(b => b.addEventListener('click', () => {
    const prev = Ed.layout;
    Ed.setLayout(b.dataset.lay);
    // 6장은 세로로 길게 — 기본 9:16 캔버스로 맞춰준다
    if (b.dataset.lay === 'v6' && prev !== 'v6' && Ed.ratio !== '9:16') Ed.setRatio('9:16');
    refreshView(); renderPanel();
    const n = Ed.cellCount();
    toast(n > 1 ? `${n}칸 콜라주 — 빈 칸을 눌러 사진을 넣어보세요` : '1장으로 바꿨어요');
  }));

  bindColorControls(p);

  p.querySelectorAll('[data-adj]').forEach(s => s.addEventListener('input', () => {
    const k = s.dataset.adj, v = +s.value;
    adjSoon({ [k]: v });
    const lab = s.parentElement.querySelector('.val');
    if (lab) lab.textContent = v;
  }));

  p.querySelectorAll('[data-warm]').forEach(b => b.addEventListener('click', () => {
    if (!Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
    applyWarm(b.dataset.warm, ST.warmStrength);
    renderPanel();
  }));

  /* 뽀용 화이트: 항목 선택 → 아래 눈금자로 조절 */
  p.querySelectorAll('[data-pw]').forEach(b => b.addEventListener('click', () => {
    if (!Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
    ST.pwItem = PW_KEYS.includes(b.dataset.pw) ? b.dataset.pw : 'clean';
    renderPanel();
  }));
  const ruler = p.querySelector('#pwRuler');
  if (ruler) {
    const key = PW_KEYS.includes(ruler.dataset.pw) ? ruler.dataset.pw : 'clean';
    const at = e => {
      const r = ruler.getBoundingClientRect();
      return ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
    };
    let dragging = false;
    ruler.addEventListener('pointerdown', e => {
      if (!Ed.photo) { toast('먼저 사진을 불러와 주세요'); return; }
      dragging = true; ruler.classList.add('drag');
      try { ruler.setPointerCapture(e.pointerId); } catch (_) {}
      setPwValue(key, at(e));
      e.preventDefault();
    });
    ruler.addEventListener('pointermove', e => {
      if (!dragging) return;
      setPwValue(key, at(e));
      e.preventDefault();
    });
    const endDrag = () => { dragging = false; ruler.classList.remove('drag'); };
    ruler.addEventListener('pointerup', endDrag);
    ruler.addEventListener('pointercancel', endDrag);
    ruler.addEventListener('lostpointercapture', endDrag);
  }
  const rw = p.querySelector('#rngWarm');
  if (rw) rw.addEventListener('input', () => {
    ST.warmStrength = +rw.value;
    const lab = p.querySelector('#valWarm'); if (lab) lab.textContent = ST.warmStrength;
    const wpr = WARM_PRESETS[ST.warm] || WARM_PRESETS.cozy;
    const k = ST.warmStrength / 100;
    adjSoon({
      brightness: 100 + (wpr.brightness - 100) * k,
      contrast: 100 + (wpr.contrast - 100) * k,
      saturate: 100 + (wpr.saturate - 100) * k,
      warmth: wpr.warmth * k,
      lift: wpr.lift * k,
      tint: { c: wpr.tint.c, a: wpr.tint.a * k, mode: wpr.tint.mode }
    });
  });
  const rc = p.querySelector('#rngCut');
  if (rc) rc.addEventListener('input', () => {
    ST.cutTol = +rc.value;
    const lab = p.querySelector('#valCut'); if (lab) lab.textContent = ST.cutTol;
  });

  p.querySelectorAll('[data-ratio]').forEach(b => b.addEventListener('click', () => {
    Ed.setRatio(b.dataset.ratio); refreshView(); renderPanel();
  }));
  p.querySelectorAll('[data-fit]').forEach(b => b.addEventListener('click', () => {
    if (Ed.photo) Ed.photo.mode = b.dataset.fit; Ed.render(); renderPanel();
  }));
  p.querySelectorAll('[data-fill]').forEach(b => b.addEventListener('click', () => {
    if (Ed.photo) { Ed.photo.fill = b.dataset.fill; Ed.render(); renderPanel(); }
  }));
  p.querySelectorAll('[data-bg]').forEach(b => b.addEventListener('click', () => {
    Ed.bg = b.dataset.bg; Ed.render(); renderPanel();
  }));

  const ta = p.querySelector('#taText');
  if (ta) {
    ta.addEventListener('input', () => {
      const el = selected();
      if (el && hasText(el)) { el.text = ta.value; if (isJoryu(el) && el.jAnchor) Ed.joryuPlace(el, el.jAnchor); Ed.render(); }
      else ST.draftText = ta.value;
    });
    ta.addEventListener('change', () => { const el = selected(); if (el && hasText(el)) Ed.snapshot(); });
    ta.addEventListener('focus', () => { ta.scrollIntoView({ block: 'nearest' }); });
  }
  const ta2 = p.querySelector('#taText2');
  if (ta2) {
    ta2.addEventListener('input', () => {
      const el = selected();
      if (el && el.type === 'stack') { el.text2 = ta2.value; Ed.render(); }
    });
    ta2.addEventListener('change', () => { const el = selected(); if (el) Ed.snapshot(); });
    ta2.addEventListener('focus', () => { ta2.scrollIntoView({ block: 'nearest' }); });
  }

  p.querySelectorAll('[data-tbg]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!el || el.type !== 'text') return;
    const c = b.dataset.tbg;
    if (c === 'none') el.bg = null;
    else el.bg = { c, pad: 0.32, r: 0, bw: 0 };
    Ed.snapshot(); Ed.render(); renderPanel();
  }));

  /* 쥬류한끼 박스 — 원클릭 위치 / 박스 모양 / 여백 / 진하기 */
  p.querySelectorAll('[data-jpos]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!isJoryu(el)) { toast('먼저 쥬류한끼 박스를 넣어 주세요'); return; }
    const at = b.dataset.jpos;
    Ed.joryuPlace(el, at);
    Ed.snapshot(); Ed.render(); renderPanel();
    toast(at === 'tr' ? '우상단으로 붙였어요' : at === 'tl' ? '좌상단으로 붙였어요' : '상단 중앙으로 붙였어요', 1600);
  }));
  p.querySelectorAll('[data-jmode]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!isJoryu(el)) return;
    el.bg.joryu = b.dataset.jmode === 'line' ? 'line' : 'block';
    if (el.jAnchor) Ed.joryuPlace(el, el.jAnchor);
    Ed.snapshot(); Ed.render(); renderPanel();
  }));
  const rjp = p.querySelector('#rngJPad');
  if (rjp) {
    rjp.addEventListener('input', () => {
      const el = selected();
      if (!isJoryu(el)) return;
      el.bg.pad = (+rjp.value) / 100;
      if (el.jAnchor) Ed.joryuPlace(el, el.jAnchor);
      const lab = p.querySelector('#valJPad'); if (lab) lab.textContent = rjp.value;
      Ed.render();
    });
    rjp.addEventListener('change', () => { if (isJoryu(selected())) Ed.snapshot(); });
  }
  const rja = p.querySelector('#rngJAlpha');
  if (rja) {
    rja.addEventListener('input', () => {
      const el = selected();
      if (!isJoryu(el)) return;
      el.bg.a = (+rja.value) / 100;
      const lab = p.querySelector('#valJAlpha'); if (lab) lab.textContent = rja.value;
      Ed.render();
    });
    rja.addEventListener('change', () => { if (isJoryu(selected())) Ed.snapshot(); });
  }

  p.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
    const pr = TEXT_PRESETS.find(x => x.id === b.dataset.preset);
    applyPreset(pr);
  }));

  p.querySelectorAll('[data-font]').forEach(b => b.addEventListener('click', async () => {
    const fam = b.dataset.font;
    if (b.dataset.lazy) toast(fam + ' 불러오는 중… (처음 한 번만 걸려요)');
    await ensureFont(fam);
    const el = selected();
    if (el && (isTextLike(el) || el.type === 'box' || el.type === 'deco')) {
      el.font = fam;
      if (el.type === 'text') el.presetId = null;
      Ed.render();
    } else {
      ST.font = fam;
    }
    renderPanel();
  }));

  const rng = p.querySelector('#rngSize');
  if (rng) rng.addEventListener('input', () => {
    const v = +rng.value;
    const el = selected();
    if (el && isTextLike(el)) {
      if (el.type === 'stack') {
        const k = v / (el.size || 1);
        el.size = v; el.size2 = (el.size2 || v * 0.92) * k;
      } else el.size = v;
      if (isJoryu(el) && el.jAnchor) Ed.joryuPlace(el, el.jAnchor);
      Ed.render();
    } else if (el && el.type === 'box') { el.size = v; Ed.render(); }
    else ST.size = v;
    const lab = $('#valSize'); if (lab) lab.textContent = v;
  });

  p.querySelectorAll('[data-tcolor]').forEach(b => b.addEventListener('click', () => {
    const c = b.dataset.tcolor;
    const el = selected();
    if (el && hasText(el)) { el.color = c; if (el.type === 'text') el.presetId = null; Ed.render(); }
    else ST.textColor = c;
    renderPanel();
  }));

  p.querySelectorAll('[data-bstyle]').forEach(b => b.addEventListener('click', () => {
    ST.boxStyle = b.dataset.bstyle;
    const el = selected();
    if (el && el.type === 'box') {
      el.style = ST.boxStyle; el.bw = ST.boxStyle === 'dashed' ? 4 : 5;
      el.alpha = ST.boxStyle === 'tape' ? 0.72 : 1;
      el.fill = ST.boxStyle === 'frame' ? null : (el.fill || ST.boxColor);
      el.bc = ST.boxStyle === 'frame' ? ST.boxColor : PAL.ink;
      Ed.render();
    }
    renderPanel();
  }));

  p.querySelectorAll('[data-bcolor]').forEach(b => b.addEventListener('click', () => {
    const c = b.dataset.bcolor;
    ST.boxColor = c;
    const el = selected();
    if (el && el.type === 'box') {
      if (el.style === 'frame') el.bc = c; else el.fill = c;
      Ed.render(); renderPanel();
    } else {
      addBox(c, ST.boxStyle);
    }
  }));

  p.querySelectorAll('[data-bubble]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.bubble;
    ST.bubbleKind = id;
    const el = selected();
    if (id === 'thought') {
      if (el && el.type === 'thought') { renderPanel(); return; }
      const t = Ed.addThought({});
      ensureFont(t.font).then(() => Ed.render());
      Ed.render(); updateEmpty(); updateSelbar(); renderPanel();
      toast('3D 생각풍선 — 구름 속에 이모지·스티커·글씨를 넣어보세요');
      return;
    }
    if (el && el.type === 'bubble') {
      el.kind = id;
      if (id === 'imsg') { el.color = '#fff'; el.fill = [IMSG.red, IMSG.blue, IMSG.grey].includes(el.fill) ? el.fill : IMSG.blue; }
      Ed.render(); renderPanel();
    } else if (el && el.type === 'thought') {
      addBubble(id, ST.bubbleFill); renderPanel();
    } else {
      addBubble(id, ST.bubbleFill); renderPanel();
    }
  }));

  p.querySelectorAll('[data-imsgc]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!el || el.type !== 'bubble') return;
    el.kind = 'imsg'; el.fill = b.dataset.imsgc; el.color = '#fff';
    Ed.snapshot(); Ed.render(); renderPanel();
  }));

  p.querySelectorAll('[data-thmode]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!el || el.type !== 'thought') return;
    const m = b.dataset.thmode;
    el.inner = m === 'text' ? null : m;
    if (m === 'sticker' && !el.innerSrc) {
      const first = ST.manifests.bam[0] || ST.manifests.jelly[0] || ST.manifests.line[0];
      if (first) { el.innerSrc = `stickers/${ST.manifests.bam[0] ? 'bam' : 'jelly'}/${first.file}`; loadStickerImg(el.innerSrc); }
    }
    Ed.snapshot(); Ed.render(); renderPanel();
  }));

  p.querySelectorAll('[data-themoji]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!el || el.type !== 'thought') return;
    el.inner = 'emoji'; el.innerEmoji = b.dataset.themoji;
    Ed.snapshot(); Ed.render(); renderPanel();
  }));
  const thInput = p.querySelector('#thEmojiInput');
  if (thInput) thInput.addEventListener('input', () => {
    const el = selected();
    if (el && el.type === 'thought') { el.inner = 'emoji'; el.innerEmoji = thInput.value; Ed.render(); }
  });
  p.querySelectorAll('[data-thsrc]').forEach(b => b.addEventListener('click', () => {
    ST.thoughtSrc = b.dataset.thsrc;
    renderPanel();
  }));
  p.querySelectorAll('[data-thsticker]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!el || el.type !== 'thought') return;
    const src = `stickers/${b.dataset.thdir}/${b.dataset.thsticker}`;
    loadStickerImg(src);
    el.inner = 'sticker'; el.innerSrc = src;
    Ed.snapshot(); Ed.render(); renderPanel();
  }));
  p.querySelectorAll('[data-thheart]').forEach(b => b.addEventListener('click', () => {
    const el = selected();
    if (!el || el.type !== 'thought') return;
    el.heart = !el.heart;
    Ed.snapshot(); Ed.render(); renderPanel();
  }));

  p.querySelectorAll('[data-bfill]').forEach(b => b.addEventListener('click', () => {
    ST.bubbleFill = b.dataset.bfill;
    const el = selected();
    if (el && el.type === 'bubble') { el.fill = ST.bubbleFill; Ed.render(); }
    renderPanel();
  }));

  p.querySelectorAll('[data-src]').forEach(b => b.addEventListener('click', () => {
    ST.stickerSrc = b.dataset.src;
    renderPanel();
  }));

  p.querySelectorAll('[data-sticker]').forEach(b => b.addEventListener('click', () => {
    const cat = b.dataset.cat;
    const dir = cat === 'jelly' ? 'jelly' : cat === 'bam' ? 'bam' : 'line';
    insertSticker(`stickers/${dir}/${b.dataset.sticker}`);
  }));

  p.querySelectorAll('[data-deco]').forEach(b => b.addEventListener('click', () => {
    const el = Ed.addDeco(b.dataset.deco);
    Ed.render(); updateEmpty(); updateSelbar(); renderPanel();
    toast('데코를 얹었어요');
  }));

  p.querySelectorAll('[data-pcat]').forEach(b => b.addEventListener('click', () => {
    ST.phraseCat = b.dataset.pcat;
    renderPanel();
  }));

  p.querySelectorAll('[data-phrase]').forEach(b => b.addEventListener('click', () => {
    const raw = decodeURIComponent(b.dataset.phrase);
    const preset = TEXT_PRESETS.find(x => x.id === b.dataset.ppreset);
    addPhraseText(raw, preset);
  }));

  p.querySelectorAll('[data-emoji]').forEach(b => b.addEventListener('click', () => {
    const el = Ed.addText(b.dataset.emoji, { st: { font: 'emoji', size: 120, color: PAL.ink } });
    Ed.render(); updateEmpty(); updateSelbar();
  }));
}

/* ---------- add flows ---------- */
function addTextFromPanel() {
  const el = selected();
  const pr = ST.preset;
  const draft = $('#taText') ? $('#taText').value : ST.draftText;
  const e = Ed.addText(draft || '크로플', pr, { font: ST.font, color: ST.textColor });
  if (!draft) e.text = pr.sample || '크로플';
  e.font = ST.font; e.color = ST.textColor;
  ensureFont(e.font).then(() => Ed.render());
  Ed.render(); updateEmpty(); updateSelbar();
  toast('글씨를 넣었어요');
}

function applyPreset(pr) {
  if (!pr) return;
  ST.preset = pr;
  const el = selected();
  if (el && el.type === 'text') {
    const st = pr.st;
    const wasJoryu = isJoryu(el);
    el.font = st.font; el.weight = st.weight || null;
    el.size = (st.size || 130) * Ed.W / 1080;
    el.color = st.color;
    el.s1 = st.s1 ? Object.assign({}, st.s1) : null;
    el.s2 = st.s2 ? Object.assign({}, st.s2) : null;
    el.shadow = st.shadow ? Object.assign({}, st.shadow) : null;
    el.bg = st.bg ? Object.assign({}, st.bg) : null;
    el.hl = st.hl || null;
    el.lineH = st.lineH || 1.16;
    el.presetId = pr.id;
    if (isJoryu(el) && !wasJoryu) Ed.joryuPlace(el, el.jAnchor || 'tc');
    ensureFont(el.font).then(() => Ed.render());
    Ed.render(); renderPanel();
  } else {
    let txt = ST.draftText;
    if (pr.id === 'joryu-hankki' && (!txt || !String(txt).trim() || txt === '크로플')) txt = pr.sampleText || '';
    const e = Ed.addText(txt || pr.sample || '크로플', pr);
    if (isJoryu(e)) Ed.joryuPlace(e, 'tc');
    ensureFont(e.font).then(() => Ed.render());
    Ed.render(); updateEmpty(); updateSelbar(); renderPanel();
  }
}

/* 쥬류한끼 박스 문구 넣기 — 채팅 문구를 붙여넣으면 바로 반영 */
function addJoryuText() {
  const pr = TEXT_PRESETS.find(x => x.id === 'joryu-hankki');
  if (!pr) return;
  const ta = $('#taText');
  let txt = (ta && ta.value != null ? ta.value : ST.draftText) || '';
  if (!txt.trim() || txt.trim() === '크로플') txt = pr.sampleText || '쥬류한끼';
  ST.preset = pr;
  const e = Ed.addText(txt, pr);
  Ed.joryuPlace(e, 'tc');
  ensureFont(e.font).then(() => Ed.render());
  Ed.render(); updateEmpty(); updateSelbar(); renderPanel();
  toast('쥬류한끼 박스 — 문구를 붙여넣고 위치 버튼을 눌러 보세요', 2600);
}

function addBox(color, style) {
  const el = Ed.addBox(color, style);
  Ed.render(); updateEmpty(); updateSelbar();
}

function addBubble(kind, fill) {
  const el = Ed.addBubble(kind, kind === 'imsg' ? IMSG.blue : fill);
  if (kind === 'imsg') { el.color = '#fff'; el.size = 42 * Ed.W / 1080; }
  if (kind === 'starburst') el.size = 50 * Ed.W / 1080;
  ensureFont(el.font).then(() => Ed.render());
  Ed.render(); updateEmpty(); updateSelbar();
}

function addStack() {
  const el = Ed.addStack({});
  ensureFont('Pretendard');
  Ed.render(); updateEmpty(); updateSelbar(); renderPanel();
  toast('2단 겹친 박스 — 위/아래 글씨 각각 수정돼요');
}

function addPhraseText(text, preset) {
  const pr = preset || ST.preset;
  const lines = text.split('\n');
  const maxLen = Math.max(...lines.map(l => l.length));
  const isFrame = /[─═╔╗╚╝╭╮╰╯│]/.test(text);
  const e = Ed.addText(text, pr);
  if (isFrame) {
    // 챡 프레임은 장식 없이 깔끔한 타이포로
    e.color = PAL.ink; e.font = 'Pretendard'; e.weight = 500;
    e.s1 = null; e.s2 = null; e.shadow = null; e.bg = null; e.hl = null;
    e.presetId = null;
    e.size = clamp((Ed.W * 0.84) / Math.max(6, maxLen) / 0.62, 22, 56);
    e.lineH = 1.15;
  } else {
    // 긴 문구는 캔버스에 맞게 자동 축소
    const base = (pr.st.size || 130) * Ed.W / 1080;
    const byWidth = (Ed.W * 0.78) / Math.max(4, maxLen) / 0.62;
    const byHeight = (Ed.H * 0.72) / Math.max(1, lines.length) / 1.2;
    e.size = clamp(Math.min(base, byWidth, byHeight), 16, base);
    if (lines.length > 1) e.lineH = 1.05;
  }
  ensureFont(e.font).then(() => Ed.render());
  Ed.render(); updateEmpty(); updateSelbar();
  toast('문구를 넣었어요');
}

function insertSticker(src) {
  const img = new Image();
  img.onload = () => {
    Ed.imgCache[src] = img;
    const el = Ed.addSticker(src, img.naturalWidth, img.naturalHeight, { size: src.includes('line_') ? 0.32 : 0.28 });
    Ed.render(); updateEmpty(); updateSelbar();
  };
  img.onerror = () => toast('이미지를 불러오지 못했어요');
  img.src = src;
}

/* 내 이미지 → 스티커 (흰 배경 누끼 옵션) */
$('#fileSticker').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch (err) { toast('이미지를 열 수 없어요'); return; }
  // 흰 배경 자동 누끼 (큰 사진은 1400px로 줄여서 처리)
  const maxSide = 1400;
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  try { knockOutWhite(ctx, c.width, c.height); } catch (err) { }
  const out = new Image();
  await new Promise(res => { out.onload = res; out.src = c.toDataURL('image/png'); });
  Ed.imgCache['mine:' + url] = out;
  const el = Ed.addSticker('mine:' + url, out.naturalWidth, out.naturalHeight, { size: 0.34 });
  Ed.render(); updateEmpty(); updateSelbar();
});

function knockOutWhite(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h);
  const p = d.data;
  const seen = new Uint8Array(w * h);
  const stack = [];
  const isWhite = i => p[i * 4] > 236 && p[i * 4 + 1] > 236 && p[i * 4 + 2] > 236;
  const push = i => { if (!seen[i] && isWhite(i)) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop();
    p[i * 4 + 3] = 0;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  ctx.putImageData(d, 0, 0);
}

/* ---------- tabs ---------- */
$$('#tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

/* ---------- save ---------- */
$('#btnSave').addEventListener('click', () => {
  $('#saveSheet').hidden = false;
  const copySupported = !!(navigator.clipboard && window.ClipboardItem);
  $('#btnCopy').hidden = !copySupported;
});
$$('[data-close]').forEach(b => b.addEventListener('click', () => { $('#saveSheet').hidden = true; }));

function exportFactor() {
  return Math.max(1.33, 1440 / Ed.W);
}

async function makeBlob() {
  await ensureAllUsedFonts();
  // 저장 직전에는 축소 미리보기가 아니라 원본 크기로 다시 처리
  // 저장 직전에는 축소 미리보기가 아니라 원본 크기로 다시 처리
  clearTimeout(adjFullTimer);
  Ed.processAll(false);
  const factor = exportFactor();
  const c = Ed.exportCanvas(factor);
  return await new Promise(res => c.toBlob(b => res(b), 'image/png'));
}
function fileName() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `chakk_ohtt_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.png`;
}
$('#btnDownload').addEventListener('click', async () => {
  const btn = $('#btnDownload');
  btn.textContent = '만드는 중…';
  try {
    const blob = await makeBlob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    toast('PNG 저장을 시작했어요');
    $('#saveSheet').hidden = true;
  } catch (e) { toast('저장에 실패했어요. 한 번 더 눌러주세요.', 3000); }
  btn.textContent = 'PNG로 저장';
});
$('#btnShare').addEventListener('click', async () => {
  try {
    const blob = await makeBlob();
    const file = new File([blob], fileName(), { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: '챡×오뜨 사진꾸미기' });
      $('#saveSheet').hidden = true;
    } else {
      toast('이 브라우저는 공유를 지원하지 않아요. PNG로 저장해 주세요.', 3000);
    }
  } catch (e) { }
});
$('#btnCopy').addEventListener('click', async () => {
  try {
    const blob = await makeBlob();
    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
    toast('이미지를 복사했어요 — 인스타에 붙여넣기');
    $('#saveSheet').hidden = true;
  } catch (e) { toast('복사가 안 됐어요. PNG로 저장해 주세요.', 3000); }
});

/* ---------- undo / redo ---------- */
$('#btnUndo').addEventListener('click', () => {
  if (BB.mode && BB.count()) {
    if (BB.undo()) { renderPanel(); toast('한 획 지웠어요', 1600); }
    return;
  }
  Ed.undo(); refreshView(); renderPanel();
});
$('#btnRedo').addEventListener('click', () => { Ed.redo(); refreshView(); renderPanel(); });
Ed.onChange = () => {
  $('#btnUndo').disabled = Ed.hist.length < 2;
  $('#btnRedo').disabled = Ed.fut.length === 0;
  saveLocal();
};
function saveLocal() {
  try {
    localStorage.setItem('chakk_els', JSON.stringify({ els: Ed.els, ratio: Ed.ratio, W: Ed.W, H: Ed.H }));
  } catch (e) { }
}
function loadLocal() {
  try {
    const raw = localStorage.getItem('chakk_els');
    if (!raw) return false;
    const o = JSON.parse(raw);
    if (!o.els || !o.els.length) return false;
    Ed.els = o.els; Ed.ratio = o.ratio || '4:5'; Ed.W = o.W || 1080; Ed.H = o.H || 1350;
    Ed.nextId = Ed.els.length + 2;
    Ed.hist = [JSON.stringify(Ed.els)];
    return true;
  } catch (e) { return false; }
}

/* ---------- boot ---------- */
async function loadManifests() {
  const get = async (p) => { try { return await (await fetch(p)).json(); } catch (e) { return []; } };
  const [a, b, c] = await Promise.all([
    get('stickers/line/manifest.json'), get('stickers/jelly/manifest.json'), get('stickers/bam/manifest.json')
  ]);
  ST.manifests.line = a; ST.manifests.jelly = b; ST.manifests.bam = c;
}

window.addEventListener('resize', () => { fitStage(); if (BB.mode) BB.showRing(); });
window.addEventListener('orientationchange', () => setTimeout(fitStage, 250));

(async function boot() {
  await loadManifests();
  if (loadLocal()) {
    Ed.els.forEach(el => {
      const src = el.type === 'sticker' ? el.src
        : (el.type === 'thought' && el.inner === 'sticker' ? el.innerSrc : null);
      if (src && !Ed.imgCache[src]) {
        const im = new Image();
        im.onload = () => { Ed.imgCache[src] = im; Ed.render(); };
        im.src = src;
      }
    });
  }
  Ed.ensureCells();
  Ed.render();
  fitStage();
  updateEmpty();
  updateSelbar();
  renderPanel();
  ensureFont('BM꾸불림체');
  ensureFont('온글잎 쑴체');
  ensureAllUsedFonts().then(() => Ed.render());   // 저장된 디자인 복원 시 쓰인 폰트(쭈굴토렌체 등)도 로드
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitStage);
})();
