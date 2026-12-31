'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- 색: 픽셀은 Uint32(ABGR) 하나로 저장 ---------- */
const toInt = hex => { const n = parseInt(hex.slice(1), 16); return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; };
const toHex = v => '#' + [v & 255, v >> 8 & 255, v >> 16 & 255].map(c => c.toString(16).padStart(2, '0')).join('');
const rgbHex = (r, g, b) => toHex((r | g << 8 | b << 16) >>> 0);

/* ---------- 아이콘 (12x12 픽셀) ---------- */
const ICON = {
  pencil: '.........##.|........####|.......#####|......#.###.|.....#...#..|....#...#...|...#...#....|..#...#.....|.##..#......|.####.......|.##.........|............',
  eraser: '............|......###...|.....#...#..|....#.....#.|...###....#.|..#####..#..|.#..#####...|.#...###....|..#...#.....|...###......|............|.##########.',
  fill: '.....#......|....#.#.....|....#..#....|...##...#...|..#.#....#..|.##########.|.#########.#|..#######..#|...#####...#|....###....#|.....#......|............',
  pick: '........##..|.......####.|.....#.####.|......####..|.....####...|....#..##...|...#..#..#..|..#..#......|.#..#.......|.###........|.#..........|............',
  line: '..........#.|.........#..|........#...|.......#....|......#.....|.....#......|....#.......|...#........|..#.........|.#..........|............|............',
  rect: '............|.##########.|.#........#.|.#........#.|.#........#.|.#........#.|.#........#.|.#........#.|.#........#.|.##########.|............|............',
  oval: '............|....####....|..##....##..|..#......#..|.#........#.|.#........#.|.#........#.|.#........#.|..#......#..|..##....##..|....####....|............',
  marquee: '.##.##.##.#.|.#........#.|............|.#........#.|.#........#.|............|.#........#.|.#........#.|............|.#........#.|.#.##.##.##.|............',
  move: '.....##.....|....####....|.....##.....|..#..##..#..|.##..##..##.|############|############|.##..##..##.|..#..##..#..|.....##.....|....####....|.....##.....',
  hand: '....#.#.....|..#.#.#.#...|..#.#.#.#...|..#.#.#.#...|..#######...|#.#######...|##.######...|.########...|.########...|..######....|...####.....|...####.....',
  undo: '............|...#........|..##........|.########...|..##.....#..|...#......#.|..........#.|..........#.|.........#..|...######...|............|............',
  layers: '.....##.....|...##..##...|.##......##.|...##..##...|.#...##...#.|..##....##..|....#..#....|.#...##...#.|..##....##..|....#..#....|.....##.....|............',
  eye: '............|............|...######...|..#......#..|.#...##...#.|#...####...#|#...####...#|.#...##...#.|..#......#..|...######...|............|............',
  shut: '............|............|............|............|............|#..........#|.#........#.|..########..|..#..##..#..|.#...##...#.|............|............'
};
ICON.redo = ICON.undo.split('|').map(r => [...r].reverse().join('')).join('|');
const icon = name => {
  let r = '';
  ICON[name].split('|').forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') r += `<rect x="${x}" y="${y}" width="1" height="1"/>`; }));
  return `<svg class="px" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">${r}</svg>`;
};
document.querySelectorAll('[data-i]').forEach(b => { b.innerHTML = icon(b.dataset.i); });

/* ---------- 상태 ---------- */
const TOOLS = [
  ['pencil', '연필', 'B'], ['eraser', '지우개', 'E'], ['fill', '채우기', 'G'], ['pick', '스포이드', 'I'],
  ['line', '직선', 'L'], ['rect', '사각형', 'U'], ['oval', '원', 'O'],
  ['marquee', '선택 영역', 'M'], ['move', '이동', 'V'], ['hand', '손', 'H']];
const S = { tool: 'pencil', size: 1, fg: '#22261f', bg: '#ffffff', hsl: true, perfect: true, mx: false, my: false, solid: false, ratio: false, contig: true, grid: true, penOnly: false, pal: 'mtg', last: null, print: { mode: 'card', theme: 'plain', lines: true, paper: 'post', ori: 'p', n: '1', m: 5, bg: '#ffffff' } };
let palettes = [{ id: 'mtg', name: 'MT_G', colors: [...DEFAULT_PALETTE] }];
let doc, sel = null, undoS = [], redoS = [], clip = null, st = null, delMode = false, hover = null;
const V = { s: 8, x: 0, y: 0 };
const view = $('view'), vc = view.getContext('2d');
const comp = document.createElement('canvas'), cc = comp.getContext('2d');
const L = () => doc.layers[doc.active];
const pal = () => palettes.find(p => p.id === S.pal) || palettes[0];

let toastT;
function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }

/* ---------- 저장소 (IndexedDB) ---------- */
let idb = null; const mem = { docs: new Map(), kv: new Map() };
const openDB = () => new Promise(res => {
  try {
    const r = indexedDB.open('pixel-draw', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
    r.onsuccess = () => { const c = idb = r.result; c.onclose = () => { if (idb === c) idb = null; }; c.onversionchange = () => { c.close(); if (idb === c) idb = null; }; res(); };
    r.onerror = r.onblocked = () => res();
  } catch { res(); }
});
const txOnce = (store, mode, fn) => new Promise((res, rej) => { const t = idb.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error || q.error || new Error('abort')); });
// 아이패드는 앱을 오가면 저장소 연결을 끊기도 한다. 용량 문제가 아니면 다시 연결해 한 번 더 시도한다.
let dbSeen = false;
async function tx(store, mode, fn) {
  try { if (!idb) throw new Error('closed'); return await txOnce(store, mode, fn); }
  catch (e) {
    if (e?.name === 'QuotaExceededError') throw e;
    const old = idb; idb = null; try { old?.close(); } catch {}
    await openDB();
    if (!idb) throw e;
    return txOnce(store, mode, fn);
  }
}
const DB = {
  put: (s, v, k) => dbSeen ? tx(s, 'readwrite', o => k === undefined ? o.put(v) : o.put(v, k)) : Promise.resolve(mem[s].set(k ?? v.id, v)),
  get: (s, k) => dbSeen ? tx(s, 'readonly', o => o.get(k)) : Promise.resolve(mem[s].get(k)),
  all: s => dbSeen ? tx(s, 'readonly', o => o.getAll()) : Promise.resolve([...mem[s].values()]),
  del: (s, k) => dbSeen ? tx(s, 'readwrite', o => o.delete(k)) : Promise.resolve(mem[s].delete(k))
};
let saveT = 0, saveBad = false;
async function saveNow() {
  clearTimeout(saveT); saveT = 0;
  if (!doc) return;
  composite();
  const rec = { ...doc, layers: doc.layers.map(l => ({ ...l })), thumb: comp.toDataURL(), updated: Date.now() };
  try {
    await DB.put('docs', rec);
    if (!dbSeen) throw new Error('저장소를 열 수 없음');
    if (saveBad) { saveBad = false; toast('다시 저장됐습니다'); }
  } catch (e) {
    if (!saveBad) toast(e?.name === 'QuotaExceededError' ? '저장 공간이 부족해 저장하지 못했습니다. 설정에서 백업 파일로 내보내세요.' : `저장하지 못했습니다. 설정에서 백업 파일로 내보내세요. (${e?.name || '오류'}: ${String(e?.message || '').slice(0, 80)})`, 9000);
    saveBad = true;
    if (!saveT) saveT = setTimeout(saveNow, 5000);
  }
}
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 700); };
const savePrefs = () => { S.last = doc?.id; DB.put('kv', { S: { ...S, print: { ...S.print } }, palettes }, 'prefs').catch(() => {}); };
addEventListener('visibilitychange', () => { if (document.hidden) { if (saveT) saveNow(); savePrefs(); } });
addEventListener('pagehide', () => { if (saveT) saveNow(); });

/* ---------- 문서와 실행 취소 ---------- */
const newLayer = (w, h, name) => ({ id: uid(), name, visible: true, opacity: 100, data: new Uint32Array(w * h) });
const today = () => { const d = new Date(); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const makeDoc = (w, h) => ({ id: uid(), name: today(), w, h, active: 0, seq: 1, layers: [newLayer(w, h, '레이어 1')] });
function openDoc(d) {
  doc = d; sel = null; undoS = []; redoS = []; st = null;
  comp.width = d.w; comp.height = d.h; dirty = true;
  fit(); refresh(); savePrefs();
}
// 레이어의 data 배열은 한 번 확정되면 고치지 않고 새로 만들기 때문에, 스냅샷은 참조만 보관하면 됩니다.
const snap = () => ({ active: doc.active, seq: doc.seq, sel: sel && { ...sel }, layers: doc.layers.map(l => ({ ...l })) });
const restore = s => { doc.active = s.active; doc.seq = s.seq; doc.layers = s.layers.map(l => ({ ...l })); sel = s.sel; };
function commit(before) { undoS.push(before); if (undoS.length > 150) undoS.shift(); redoS = []; changed(); }
function changed() { dirty = true; refresh(); saveSoon(); }
function edit(fn) { if (st) return; const b = snap(); if (fn() !== false) commit(b); }
function undo() { if (st) return cancelStroke(); if (!undoS.length) return; redoS.push(snap()); restore(undoS.pop()); changed(); }
function redo() { if (st || !redoS.length) return; undoS.push(snap()); restore(redoS.pop()); changed(); }

/* ---------- 합성과 화면 그리기 ---------- */
let dirty = true, queued = false;
function composite() {
  if (!dirty) return; dirty = false;
  const img = cc.createImageData(doc.w, doc.h), out = new Uint32Array(img.data.buffer), b = img.data;
  for (const l of doc.layers) {
    if (!l.visible || !l.opacity) continue;
    const d = l.data;
    if (l.opacity === 100) { for (let i = 0; i < d.length; i++) if (d[i]) out[i] = d[i]; continue; }
    const a = l.opacity / 100;
    for (let i = 0; i < d.length; i++) {
      if (!d[i]) continue;
      const k = i * 4, ba = b[k + 3] / 255 * (1 - a), oa = a + ba;
      for (let c = 0; c < 3; c++) b[k + c] = ((d[i] >> (c * 8) & 255) * a + b[k + c] * ba) / oa;
      b[k + 3] = oa * 255;
    }
  }
  cc.putImageData(img, 0, 0);
}
const draw = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
function paint() {
  queued = false; if (!doc) return;
  composite();
  const dpr = devicePixelRatio || 1, W = view.width, H = view.height;
  vc.setTransform(1, 0, 0, 1, 0, 0); vc.clearRect(0, 0, W, H); vc.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { s, x, y } = V, w = doc.w * s, h = doc.h * s;
  vc.fillStyle = '#fff'; vc.fillRect(x, y, w, h); vc.fillStyle = '#f0f0f0';
  // 투명 무늬는 8칸 단위로 그려 픽셀과 헷갈리지 않게 합니다.
  for (let j = 0; j < doc.h; j += 8) for (let i = (j / 8 % 2) * 8; i < doc.w; i += 16) vc.fillRect(x + i * s, y + j * s, Math.min(8, doc.w - i) * s, Math.min(8, doc.h - j) * s);
  vc.imageSmoothingEnabled = false; vc.drawImage(comp, x, y, w, h);
  if (S.grid && s >= 6) {
    const lines = (step, col) => {
      vc.beginPath(); vc.strokeStyle = col; vc.lineWidth = 1;
      for (let i = step; i < doc.w; i += step) { const p = Math.round(x + i * s) + .5; vc.moveTo(p, y); vc.lineTo(p, y + h); }
      for (let i = step; i < doc.h; i += step) { const p = Math.round(y + i * s) + .5; vc.moveTo(x, p); vc.lineTo(x + w, p); }
      vc.stroke();
    };
    lines(1, 'rgba(96,104,104,.2)'); lines(8, 'rgba(96,104,104,.38)');
  }
  vc.strokeStyle = 'rgba(34,38,31,.55)'; vc.lineWidth = 1; vc.strokeRect(x - .5, y - .5, w + 1, h + 1);
  vc.lineWidth = 2; vc.strokeStyle = '#d34287'; vc.beginPath();
  if (S.mx) { vc.moveTo(x + w / 2, y - 10); vc.lineTo(x + w / 2, y + h + 10); }
  if (S.my) { vc.moveTo(x - 10, y + h / 2); vc.lineTo(x + w + 10, y + h / 2); }
  vc.stroke();
  if (sel) {
    const r = [x + sel.x * s, y + sel.y * s, sel.w * s, sel.h * s];
    vc.lineWidth = 2; vc.strokeStyle = '#fff'; vc.strokeRect(...r); vc.setLineDash([5, 5]); vc.strokeStyle = '#000'; vc.strokeRect(...r); vc.setLineDash([]);
  }
  if (hover && !st && ['pencil', 'eraser', 'line', 'rect', 'oval'].includes(S.tool)) {
    const o = S.size - 1 >> 1; vc.lineWidth = 1;
    vc.strokeStyle = '#fff'; vc.strokeRect(x + (hover.x - o) * s - 1, y + (hover.y - o) * s - 1, S.size * s + 2, S.size * s + 2);
    vc.strokeStyle = '#000'; vc.strokeRect(x + (hover.x - o) * s, y + (hover.y - o) * s, S.size * s, S.size * s);
  }
  $('zoom').textContent = Math.round(s * 100) + '%';
}
function fit() {
  const r = view.getBoundingClientRect(), m = r.width < 500 ? 16 : 40;
  let s = Math.min((r.width - m) / doc.w, (r.height - m) / doc.h); if (s > 1) s = Math.floor(s);
  V.s = clamp(s, .5, 80); V.x = Math.round((r.width - doc.w * V.s) / 2); V.y = Math.round((r.height - doc.h * V.s) / 2); draw();
}
function zoomAt(ns, px, py) { ns = clamp(ns, .5, 80); V.x = px - (px - V.x) * ns / V.s; V.y = py - (py - V.y) * ns / V.s; V.s = ns; draw(); }
const zoomBtn = f => { const r = view.getBoundingClientRect(); zoomAt(V.s * f, r.width / 2, r.height / 2); };
let vw = 0, vh = 0;
new ResizeObserver(() => {
  const r = view.getBoundingClientRect(), d = devicePixelRatio || 1; if (!r.width) return;
  view.width = Math.round(r.width * d); view.height = Math.round(r.height * d);
  if (doc) { if (vw) { V.x += (r.width - vw) / 2; V.y += (r.height - vh) / 2; } else fit(); }
  vw = r.width; vh = r.height; queued = false; paint();
}).observe($('stage'));

/* ---------- 그리기 ---------- */
const inSel = (x, y) => !sel || (x >= sel.x && y >= sel.y && x < sel.x + sel.w && y < sel.y + sel.h);
function set1(x, y, src) { if (x >= 0 && y >= 0 && x < doc.w && y < doc.h && inSel(x, y)) { const i = y * doc.w + x; st.work[i] = src ? src[i] : st.color; } }
function put(x, y, src) {
  set1(x, y, src);
  const a = doc.w - 1 - x, b = doc.h - 1 - y;
  if (S.mx) set1(a, y, src); if (S.my) set1(x, b, src); if (S.mx && S.my) set1(a, b, src);
}
function stamp(x, y) { const o = S.size - 1 >> 1; for (let j = 0; j < S.size; j++) for (let i = 0; i < S.size; i++) put(x - o + i, y - o + j); }
function walk(a, b, fn) {
  let { x, y } = a; const dx = Math.abs(b.x - x), dy = -Math.abs(b.y - y), sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1; let e = dx + dy;
  while (x !== b.x || y !== b.y) { const t = 2 * e; if (t >= dy) { e += dy; x += sx; } if (t <= dx) { e += dx; y += sy; } fn(x, y); }
}
function trace(x, y) {
  stamp(x, y);
  if (!S.perfect || S.size > 1 || st.tool !== 'pencil') return;
  const p = st.pts; p.push({ x, y }); const n = p.length; if (n < 3) return;
  const [a, b, c] = p.slice(-3);
  if ((a.x === b.x || a.y === b.y) && (c.x === b.x || c.y === b.y) && a.x !== c.x && a.y !== c.y) { put(b.x, b.y, st.base); stamp(a.x, a.y); stamp(x, y); p.splice(n - 2, 1); }
  if (p.length > 8) p.shift();
}
function flood(px, py) {
  const { w, h } = doc, d = st.base, t = d[py * w + px];
  if (!inSel(px, py) || t === st.color) return;
  if (!S.contig) { for (let i = 0; i < d.length; i++) if (d[i] === t) set1(i % w, i / w | 0); return; }
  const seen = new Uint8Array(w * h), q = [py * w + px]; seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop(), x = i % w, y = i / w | 0; set1(x, y);
    const go = (nx, ny) => { if (nx < 0 || ny < 0 || nx >= w || ny >= h) return; const k = ny * w + nx; if (!seen[k] && d[k] === t && inSel(nx, ny)) { seen[k] = 1; q.push(k); } };
    go(x + 1, y); go(x - 1, y); go(x, y + 1); go(x, y - 1);
  }
}
const box = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 });
function shape(p, shift) {
  st.work.set(st.base); const a = st.start; let b = { ...p };
  if (shift || S.ratio) {
    const dx = b.x - a.x, dy = b.y - a.y, m = Math.max(Math.abs(dx), Math.abs(dy));
    if (st.tool === 'line') { if (Math.abs(dx) > 2 * Math.abs(dy)) b.y = a.y; else if (Math.abs(dy) > 2 * Math.abs(dx)) b.x = a.x; else b = { x: a.x + m * Math.sign(dx), y: a.y + m * Math.sign(dy) }; }
    else b = { x: a.x + m * (dx < 0 ? -1 : 1), y: a.y + m * (dy < 0 ? -1 : 1) };
  }
  if (st.tool === 'line') { stamp(a.x, a.y); walk(a, b, stamp); return; }
  const r = box(a, b), cx = r.w / 2, cy = r.h / 2;
  const inside = st.tool === 'rect' ? (i, j) => i >= 0 && j >= 0 && i < r.w && j < r.h
    : (i, j) => ((i + .5 - cx) / cx) ** 2 + ((j + .5 - cy) / cy) ** 2 <= 1;
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) {
    if (!inside(i, j)) continue;
    if (S.solid) put(r.x + i, r.y + j);
    else if (!inside(i - 1, j) || !inside(i + 1, j) || !inside(i, j - 1) || !inside(i, j + 1)) stamp(r.x + i, r.y + j);
  }
}
function movePixels(p) {
  const dx = p.x - st.start.x, dy = p.y - st.start.y, { w, h } = doc, s = st.sel || { x: 0, y: 0, w, h };
  st.work.set(st.base);
  for (let y = s.y; y < s.y + s.h; y++) st.work.fill(0, y * w + s.x, y * w + s.x + s.w);
  for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) {
    const c = st.base[y * w + x], nx = x + dx, ny = y + dy; if (c && nx >= 0 && ny >= 0 && nx < w && ny < h) st.work[ny * w + nx] = c;
  }
  if (st.sel) sel = cropRect({ ...st.sel, x: st.sel.x + dx, y: st.sel.y + dy });
}
function cropRect(r) { const x = clamp(r.x, 0, doc.w), y = clamp(r.y, 0, doc.h), w = clamp(r.x + r.w, 0, doc.w) - x, h = clamp(r.y + r.h, 0, doc.h) - y; return w > 0 && h > 0 ? { x, y, w, h } : null; }
function pickAt(p, bg) {
  if (p.x < 0 || p.y < 0 || p.x >= doc.w || p.y >= doc.h) return; composite();
  const d = cc.getImageData(p.x, p.y, 1, 1).data; if (d[3]) setColor(rgbHex(d[0], d[1], d[2]), bg);
}
const cell = e => { const r = view.getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left - V.x) / V.s), y: Math.floor((e.clientY - r.top - V.y) / V.s) }; };
let lastPt = null;
function begin(e) {
  const p = cell(e), tool = held.space ? 'hand' : e.altKey && !['move', 'marquee', 'hand'].includes(S.tool) ? 'pick' : S.tool, alt = e.button === 2;
  if (tool === 'hand') { st = { tool, id: e.pointerId, cx: e.clientX, cy: e.clientY }; return; }
  if (tool === 'pick') { st = { tool, id: e.pointerId, alt }; pickAt(p, alt); return; }
  const l = L();
  if (tool !== 'marquee' && (!l.visible || !l.opacity)) { toast('숨긴 레이어입니다. 눈 아이콘을 눌러 켜세요.'); return; }
  st = { tool, id: e.pointerId, before: snap(), base: l.data, start: p, last: p, pts: [], sel: sel && { ...sel }, color: tool === 'eraser' ? 0 : toInt(alt ? S.bg : S.fg), touched: tool !== 'marquee' && tool !== 'move' };
  if (tool === 'marquee') { sel = null; draw(); return; }
  l.data = st.work = new Uint32Array(l.data);
  if (tool === 'pencil' || tool === 'eraser') { if (e.shiftKey && lastPt) walk(lastPt, p, stamp); trace(p.x, p.y); }
  else if (tool === 'fill') { if (p.x >= 0 && p.y >= 0 && p.x < doc.w && p.y < doc.h) flood(p.x, p.y); else st.touched = false; }
  else if (tool !== 'move') shape(p, e.shiftKey);
  dirty = true; draw();
}
function moveStroke(e) {
  if (st.tool === 'hand') { V.x += e.clientX - st.cx; V.y += e.clientY - st.cy; st.cx = e.clientX; st.cy = e.clientY; return draw(); }
  const p = cell(e);
  if (st.tool === 'pick') return pickAt(p, st.alt);
  if (st.tool === 'fill' || (p.x === st.last.x && p.y === st.last.y)) return;
  if (st.tool === 'pencil' || st.tool === 'eraser') walk(st.last, p, trace);
  else if (st.tool === 'marquee') { const r = box(st.start, p); sel = cropRect(r); st.touched = true; }
  else if (st.tool === 'move') { movePixels(p); st.touched = true; }
  else shape(p, e.shiftKey);
  st.last = p; dirty = true; draw();
}
function endStroke() {
  const s = st; st = null; if (!s || !s.before) return;
  if (s.tool === 'pencil' || s.tool === 'eraser') lastPt = s.last;
  if (s.touched || (s.tool === 'marquee' && s.sel)) commit(s.before); else { restore(s.before); dirty = true; draw(); }
}
function cancelStroke() { const s = st; st = null; if (s?.before) { restore(s.before); dirty = true; } draw(); }

/* ---------- 포인터: 펜슬, 손가락, 마우스 ---------- */
const touches = new Map(); let gest = null, hold = 0, rep = 0;
const stopHold = () => { clearTimeout(hold); clearInterval(rep); };
// 두 손가락은 실행 취소, 세 손가락은 다시 실행. 톡 치면 한 번, 누르고 있으면 연속.
function tapStep(n) {
  const back = n === 2, ok = (back ? undoS : redoS).length;
  if (ok) back ? undo() : redo(); else stopHold();
  toast(ok ? (back ? '실행 취소' : '다시 실행') : (back ? '더 되돌릴 것이 없습니다' : '다시 실행할 것이 없습니다'), 900);
}
function toggleBare() { document.body.classList.toggle('bare'); toast(document.body.classList.contains('bare') ? '그림만 보기. 네 손가락으로 톡 치면 돌아옵니다.' : '도구를 다시 표시했습니다'); }
const center = () => { const a = [...touches.values()].slice(0, 2), r = view.getBoundingClientRect(); return { x: (a[0].x + a[1].x) / 2 - r.left, y: (a[0].y + a[1].y) / 2 - r.top, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1 }; };
view.addEventListener('pointerdown', e => {
  e.preventDefault(); document.activeElement?.blur?.(); document.body.classList.remove('sheet');
  try { view.setPointerCapture(e.pointerId); } catch {}
  if (e.pointerType === 'touch') {
    if (st && st.pen) return; // 펜슬로 그리는 동안 손바닥 무시
    if (e.isPrimary && touches.size) { touches.clear(); stopHold(); gest = null; if (st) cancelStroke(); } // 놓친 손가락 기록 정리
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 1) gest = { t: performance.now(), n: 1, moved: false, sx: e.clientX, sy: e.clientY, pinch: false };
    gest.n = Math.max(gest.n, touches.size);
    if (touches.size >= 2) {
      stopHold(); if (st) cancelStroke();
      gest.c = center(); gest.t2 = performance.now(); if (!gest.pinch) { gest.pinch = true; gest.d0 = gest.c.d; }
      const n = gest.n;
      if (!gest.moved && !gest.held && n < 4) hold = setTimeout(() => { if (!gest || gest.moved || touches.size !== n) return; gest.held = true; tapStep(n); rep = setInterval(() => tapStep(n), 130); }, 550);
      return;
    }
    if (S.penOnly) { hold = setTimeout(() => { if (gest && !gest.moved) { pickAt(cell(e)); gest.held = true; } }, 450); return; }
    if (!st) begin(e); return;
  }
  if (e.button === 1) { st = { tool: 'hand', id: e.pointerId, cx: e.clientX, cy: e.clientY }; return; }
  if (e.pointerType === 'pen') {
    if (st) cancelStroke(); touches.clear(); stopHold(); gest = null;
    if (!S.penOnly && !S.penSeen) { S.penOnly = S.penSeen = true; savePrefs(); toast('애플펜슬로만 그립니다. 손가락은 화면을 움직입니다.'); }
  }
  if (st) return; begin(e); if (st) st.pen = e.pointerType === 'pen';
});
view.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    const t = touches.get(e.pointerId), ox = t.x, oy = t.y; t.x = e.clientX; t.y = e.clientY;
    if (gest && touches.size === 1 && Math.hypot(t.x - gest.sx, t.y - gest.sy) > 10) { gest.moved = true; clearTimeout(hold); }
    if (gest?.pinch) {
      if (touches.size < 2 || gest.held) return;
      const c = center(), g = gest.c;
      if (!gest.moved && Math.hypot(c.x - g.x, c.y - g.y) < 14 && Math.abs(c.d - g.d) < 22) return;
      gest.moved = true; stopHold(); V.x += c.x - g.x; V.y += c.y - g.y; zoomAt(V.s * c.d / g.d, c.x, c.y); gest.c = c; return;
    }
    if (S.penOnly) { if (gest?.moved) { V.x += t.x - ox; V.y += t.y - oy; draw(); } return; }
  }
  if (st && st.id === e.pointerId) { const list = e.getCoalescedEvents?.() || []; for (const c of list.length ? list : [e]) if (st) moveStroke(c); }
  else if (e.pointerType !== 'touch') { hover = cell(e); draw(); }
});
function up(e) {
  if (touches.delete(e.pointerId)) {
    stopHold();
    if (gest?.pinch) {
      if (touches.size >= 2) gest.c = center();
      if (!touches.size) {
        const g = gest, now = performance.now(); gest = null;
        if (e.type !== 'pointerup' || g.held) return;
        if (!g.moved) { if (now - g.t2 < 500) g.n === 4 ? toggleBare() : g.n < 4 && tapStep(g.n); }
        else if (g.n === 2 && now - g.t < 350 && g.c.d / g.d0 < .7) fit(); // 빠르게 오므리면 화면에 맞추기
      }
      return;
    }
    if (!touches.size) gest = null;
  }
  if (st && st.id === e.pointerId) e.type === 'pointercancel' ? cancelStroke() : endStroke();
}
view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
view.addEventListener('pointerleave', () => { hover = null; draw(); });
view.addEventListener('contextmenu', e => e.preventDefault());
for (const t of ['touchstart', 'touchmove']) view.addEventListener(t, e => e.preventDefault(), { passive: false });
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault());
view.addEventListener('wheel', e => {
  e.preventDefault(); const r = view.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey || e.altKey) zoomAt(V.s * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .003)), e.clientX - r.left, e.clientY - r.top); else { V.x -= e.deltaX; V.y -= e.deltaY; draw(); }
}, { passive: false });

/* ---------- 편집 명령 ---------- */
const area = () => sel || { x: 0, y: 0, w: doc.w, h: doc.h };
const eachIn = (r, fn) => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) fn(y * doc.w + x, x, y); };
const paintArea = c => edit(() => { const d = new Uint32Array(L().data); eachIn(area(), i => { d[i] = c; }); L().data = d; });
function copy() { const r = area(), d = new Uint32Array(r.w * r.h); let k = 0; eachIn(r, i => { d[k++] = L().data[i]; }); clip = { ...r, data: d }; toast('복사했습니다'); }
function paste() {
  if (!clip) return toast('먼저 영역을 복사하세요');
  edit(() => {
    const l = newLayer(doc.w, doc.h, `레이어 ${++doc.seq}`);
    for (let j = 0; j < clip.h; j++) for (let i = 0; i < clip.w; i++) { const x = clip.x + i, y = clip.y + j; if (x < doc.w && y < doc.h) l.data[y * doc.w + x] = clip.data[j * clip.w + i]; }
    doc.layers.splice(++doc.active, 0, l); sel = null;
  }); setTool('move');
}
const flip = hz => edit(() => { const r = area(), s = L().data, d = new Uint32Array(s); eachIn(r, (i, x, y) => { d[i] = s[(hz ? y : 2 * r.y + r.h - 1 - y) * doc.w + (hz ? 2 * r.x + r.w - 1 - x : x)]; }); L().data = d; });
const selectAll = () => edit(() => { sel = { x: 0, y: 0, w: doc.w, h: doc.h }; });
const deselect = () => sel && edit(() => { sel = null; });
const addLayer = () => edit(() => { doc.layers.splice(++doc.active, 0, newLayer(doc.w, doc.h, `레이어 ${++doc.seq}`)); });
const dupLayer = () => edit(() => { const l = L(); doc.layers.splice(++doc.active, 0, { ...l, id: uid(), name: l.name + ' 복사' }); });
const delLayer = () => { if (doc.layers.length < 2) return toast('마지막 레이어는 지울 수 없습니다'); edit(() => { doc.layers.splice(doc.active, 1); doc.active = Math.max(0, doc.active - 1); }); };
const shiftLayer = n => { const a = doc.active, b = a + n; if (b < 0 || b >= doc.layers.length) return; edit(() => { [doc.layers[a], doc.layers[b]] = [doc.layers[b], doc.layers[a]]; doc.active = b; }); };
function mergeDown() {
  if (!doc.active) return toast('아래에 합칠 레이어가 없습니다');
  const t = L(), u = doc.layers[doc.active - 1];
  if (!t.visible || !u.visible) return toast('두 레이어를 모두 켠 뒤 병합하세요');
  edit(() => {
    const d = new Uint32Array(u.data), a = t.opacity / 100;
    // 픽셀을 또렷하게 유지하려고 투명 부분 위에서는 원색 그대로, 색 위에서는 섞어서 합칩니다.
    t.data.forEach((c, i) => { if (!c || !a) return; const o = d[i]; if (!o || a === 1) { d[i] = c; return; } let v = 255 << 24; for (const s of [0, 8, 16]) v |= Math.round((c >> s & 255) * a + (o >> s & 255) * (1 - a)) << s; d[i] = v >>> 0; });
    u.data = d; doc.layers.splice(doc.active--, 1);
  });
}

/* ---------- 화면 구성 ---------- */
function setTool(t) { S.tool = t; renderTools(); renderOpts(); draw(); }
function setSize(n) { S.size = clamp(n, 1, 32); renderOpts(); draw(); }
function setColor(h, bg) { S[bg ? 'bg' : 'fg'] = h; if (!bg && S.tool === 'eraser') setTool('pencil'); renderColors(); }
function toggle(k) { S[k] = !S[k]; renderOpts(); draw(); savePrefs(); }
// HSL: 회색이나 검정, 흰색을 지나도 색상과 채도 값을 잃지 않도록 따로 기억합니다.
const HSL = { h: 0, s: 0, l: 0 };
function hslHex({ h, s, l }) { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return rgbHex(f(0), f(8), f(4)); }
function readHSL(hex) {
  if (hslHex(HSL) === hex) return;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2;
  HSL.l = l * 100; if (!d) { if (l > 0 && l < 1) HSL.s = 0; return; }
  HSL.s = d / (1 - Math.abs(2 * l - 1)) * 100; HSL.h = 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4);
}
function renderHSL() {
  $('hslBox').hidden = !S.hsl; $('bHsl').setAttribute('aria-pressed', !!S.hsl); readHSL(S.fg);
  const { h, s, l } = HSL, at = o => hslHex({ h, s, l, ...o }), g = a => `linear-gradient(90deg,${a.join(',')})`;
  for (const k of ['h', 's', 'l']) { $('hs_' + k).value = HSL[k]; if (document.activeElement !== $('hn_' + k)) $('hn_' + k).value = Math.round(HSL[k]); }
  $('hs_h').style.background = g([0, 60, 120, 180, 240, 300, 360].map(x => hslHex({ h: x, s: 100, l: 50 })));
  $('hs_s').style.background = g([at({ s: 0 }), at({ s: 100 })]); $('hs_l').style.background = g(['#000', at({ l: 50 }), '#fff']);
}
const swap = () => { [S.fg, S.bg] = [S.bg, S.fg]; renderColors(); };
for (const [id, name, key] of TOOLS) { const b = el('button', { title: `${name} (${key})`, innerHTML: icon(id), onclick: () => setTool(id) }); b.dataset.t = id; b.setAttribute('aria-label', name); $('tools').append(b); }
const renderTools = () => { for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.t === S.tool); };
function renderOpts() {
  const o = $('opts'), t = S.tool, x = o.scrollLeft; o.replaceChildren();
  const b = (txt, fn) => o.append(el('button', { className: 'text', textContent: txt, onclick: fn }));
  const tg = (txt, k) => { const e = el('button', { className: 'text', textContent: txt, onclick: () => toggle(k) }); e.setAttribute('aria-pressed', S[k]); o.append(e); };
  if (['pencil', 'eraser', 'line', 'rect', 'oval'].includes(t)) { b('−', () => setSize(S.size - 1)); o.append(el('output', { textContent: S.size + ' px' })); b('+', () => setSize(S.size + 1)); }
  if (t === 'pencil') tg('깔끔한 선', 'perfect');
  if (['line', 'rect', 'oval'].includes(t)) tg(t === 'line' ? '각도 고정' : '정비율', 'ratio');
  if (t === 'rect' || t === 'oval') tg('안쪽 채우기', 'solid');
  if (t === 'fill') tg('이어진 곳만', 'contig');
  if (['pencil', 'eraser', 'line', 'rect', 'oval'].includes(t)) { tg('좌우 대칭', 'mx'); tg('상하 대칭', 'my'); }
  if (t === 'marquee') { b('전체 선택', selectAll); b('선택 해제', deselect); }
  if (t === 'marquee' || t === 'move') { b('복사', copy); b('붙여넣기', paste); b('좌우 뒤집기', () => flip(true)); b('상하 뒤집기', () => flip(false)); b('지우기', () => paintArea(0)); }
  if (t === 'hand') { b('화면에 맞추기', fit); b('확대', () => zoomBtn(1.5)); b('축소', () => zoomBtn(1 / 1.5)); }
  if (t === 'pick') o.append(el('span', { textContent: '그림에서 색을 찍으세요' }));
  o.scrollLeft = x;
}
function pickSwatch(i, bg) { const p = pal(); if (delMode) { p.colors.splice(i, 1); renderPalette(); savePrefs(); } else setColor(p.colors[i], bg); }
function renderPalette() {
  $('palSel').replaceChildren(...palettes.map(p => el('option', { value: p.id, textContent: `${p.name} (${p.colors.length}색)`, selected: p.id === pal().id })));
  for (const id of ['swatches', 'strip']) $(id).replaceChildren(...pal().colors.map((c, i) => {
    const b = el('button', { className: 'sw', title: c, onclick: e => pickSwatch(i, e.altKey), oncontextmenu: e => { e.preventDefault(); if (!delMode) pickSwatch(i, true); } });
    b.style.background = b.dataset.c = c; b.setAttribute('aria-label', c); return b;
  }));
  $('palName').value = pal().name; renderColors();
}
function renderColors() {
  $('fgChip').style.background = $('fgIn').value = S.fg; $('bgChip').style.background = $('bgIn').value = S.bg; $('hex').value = S.fg; renderHSL();
  for (const b of document.querySelectorAll('.sw')) { b.classList.toggle('on', b.dataset.c === S.fg); b.classList.toggle('bg', b.dataset.c === S.bg); }
}
function layerThumb(l) { const c = el('canvas', { width: doc.w, height: doc.h }), g = c.getContext('2d'), i = g.createImageData(doc.w, doc.h); new Uint32Array(i.data.buffer).set(l.data); g.putImageData(i, 0, 0); return c; }
function refresh() {
  $('bName').textContent = doc.name; $('bUndo').disabled = !undoS.length; $('bRedo').disabled = !redoS.length;
  $('layers').replaceChildren(...doc.layers.map((l, i) => {
    const eye = el('button', { innerHTML: icon(l.visible ? 'eye' : 'shut'), onclick: () => edit(() => { doc.layers[i].visible = !l.visible; }) }); eye.setAttribute('aria-label', l.visible ? `${l.name} 숨기기` : `${l.name} 보이기`);
    return el('li', { className: i === doc.active ? 'on' : '' }, eye, el('button', { className: 'pick', onclick: () => { doc.active = i; refresh(); saveSoon(); } }, layerThumb(l), el('span', { textContent: l.name })));
  }).reverse());
  $('lOp').value = L().opacity; $('lOpV').textContent = L().opacity + '%'; draw();
}
let opB = null;
$('lOp').oninput = e => { opB ||= snap(); L().opacity = +e.target.value; $('lOpV').textContent = e.target.value + '%'; dirty = true; draw(); };
$('lOp').onchange = () => { if (opB) { const b = opB; opB = null; commit(b); } };

const on = (id, fn) => { $(id).onclick = fn; };
for (const k of ['h', 's', 'l']) {
  const set = v => { HSL[k] = clamp(+v || 0, 0, k === 'h' ? 360 : 100); setColor(hslHex(HSL)); };
  $('hs_' + k).oninput = e => set(e.target.value); $('hn_' + k).oninput = e => { if (e.target.value !== '') set(e.target.value); }; $('hn_' + k).onblur = renderHSL;
}
on('bHsl', () => { S.hsl = !S.hsl; renderHSL(); savePrefs(); });
on('bUndo', undo); on('bRedo', redo); on('bFit', fit); on('bSwap', swap);
on('bLAdd', addLayer); on('bLDup', dupLayer); on('bLDel', delLayer); on('bLMerge', mergeDown); on('bLUp', () => shiftLayer(1)); on('bLDown', () => shiftLayer(-1));
on('bPanel', () => document.body.classList.toggle('sheet'));
on('bName', () => { $('nameIn').value = doc.name; $('dName').returnValue = ''; $('dName').showModal(); $('nameIn').select(); });
$('dName').onclose = () => { const n = $('nameIn').value.trim(); if ($('dName').returnValue === 'ok' && n) { doc.name = n; refresh(); saveSoon(); } };
$('fgIn').oninput = e => setColor(e.target.value); $('bgIn').oninput = e => setColor(e.target.value, true);
$('hex').onchange = e => { let v = e.target.value.trim().replace(/^#?/, '#').toLowerCase(); if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + [...v.slice(1)].map(c => c + c).join(''); if (/^#[0-9a-f]{6}$/.test(v)) setColor(v); else { toast('#f8d749 같은 6자리 코드로 입력하세요'); renderColors(); } };

/* ---------- 팔레트 가져오기 ---------- */
$('palSel').onchange = e => { S.pal = e.target.value; renderPalette(); savePrefs(); };
on('bPal', () => $('dPal').showModal());
on('bAddCol', () => { const p = pal(); if (p.colors.includes(S.fg)) return toast('이미 팔레트에 있는 색입니다'); p.colors.push(S.fg); renderPalette(); savePrefs(); toast('팔레트에 추가했습니다'); });
on('bDelCol', () => { delMode = !delMode; $('bDelCol').setAttribute('aria-pressed', delMode); $('swatches').classList.toggle('del', delMode); if (delMode) toast('뺄 색을 누르세요. 끝나면 버튼을 다시 누르세요.'); });
$('palName').onchange = e => { const n = e.target.value.trim(); if (n) pal().name = n; renderPalette(); savePrefs(); };
on('bPalDel', () => { if (palettes.length < 2) return toast('마지막 팔레트는 지울 수 없습니다'); confirmBtn($('bPalDel'), () => { palettes = palettes.filter(p => p !== pal()); S.pal = palettes[0].id; renderPalette(); savePrefs(); }); });
function confirmBtn(b, fn) { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = b.dataset.txt; return fn(); } b.dataset.sure = 1; b.dataset.txt = b.textContent; b.textContent = '정말 삭제'; setTimeout(() => { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = b.dataset.txt; } }, 2500); }
function addPalette(name, colors) { if (!colors.length) return toast('색을 찾지 못했습니다. 지원하는 파일인지 확인하세요.'); const p = { id: uid(), name, colors: colors.slice(0, 1024) }; palettes.push(p); S.pal = p.id; renderPalette(); savePrefs(); toast(`${name}: ${p.colors.length}색을 가져왔습니다`); $('dPal').close(); }
const hexList = t => (t.match(/(?:#|\b)(?:[0-9a-f]{2})?[0-9a-f]{6}\b/gi) || []).map(h => '#' + h.replace('#', '').slice(-6).toLowerCase());
const rgbLines = t => t.split(/\r?\n/).map(l => l.match(/^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s|$)/)).filter(Boolean).map(m => rgbHex(+m[1] & 255, +m[2] & 255, +m[3] & 255));
function parseACT(u) { const n = u.length >= 772 ? (u[768] << 8 | u[769]) : 256, out = []; for (let i = 0; i < Math.min(n || 256, 256); i++) out.push(rgbHex(u[i * 3], u[i * 3 + 1], u[i * 3 + 2])); return out; }
function parseASE(buf) {
  const d = new DataView(buf), out = []; let p = 12;
  while (p + 6 <= d.byteLength) {
    const type = d.getUint16(p), len = d.getUint32(p + 2), q = p + 6; p = q + len; if (type !== 1) continue;
    let k = q + 2 + d.getUint16(q) * 2; const m = String.fromCharCode(...new Uint8Array(buf, k, 4)); k += 4;
    const f = i => d.getFloat32(k + i * 4), c = v => Math.round(clamp(v, 0, 1) * 255);
    if (m === 'RGB ') out.push(rgbHex(c(f(0)), c(f(1)), c(f(2))));
    else if (m === 'Gray') out.push(rgbHex(c(f(0)), c(f(0)), c(f(0))));
    else if (m === 'CMYK') out.push(rgbHex(...[0, 1, 2].map(i => c((1 - f(i)) * (1 - f(3))))));
  }
  return out;
}
async function parseImage(file) {
  const url = URL.createObjectURL(file), im = new Image(); im.src = url; await im.decode(); URL.revokeObjectURL(url);
  const s = Math.min(1, 512 / Math.max(im.width, im.height)), c = el('canvas', { width: Math.max(1, im.width * s | 0), height: Math.max(1, im.height * s | 0) }), g = c.getContext('2d');
  g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, c.width, c.height);
  const d = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer), uniq = new Set(); for (const v of d) if (v >>> 24 > 127) uniq.add(v & 0xffffff);
  if (uniq.size <= 256) return [...uniq].map(toHex);
  const m = new Map(); for (const v of d) { if (v >>> 24 < 128) continue; const k = v & 0xe0e0e0, a = m.get(k) || [0, 0, 0, 0]; a[0]++; a[1] += v & 255; a[2] += v >> 8 & 255; a[3] += v >> 16 & 255; m.set(k, a); }
  return [...m.values()].sort((a, b) => b[0] - a[0]).slice(0, 64).map(a => rgbHex(a[1] / a[0] | 0, a[2] / a[0] | 0, a[3] / a[0] | 0));
}
const askFile = fn => { const f = $('file'); f.value = ''; f.onchange = () => f.files[0] && fn(f.files[0]); f.click(); };
async function importPalette(file) {
  const ext = file.name.split('.').pop().toLowerCase(), name = file.name.replace(/\.[^.]+$/, '');
  try {
    let c;
    if (file.type.startsWith('image/')) c = await parseImage(file);
    else { const buf = await file.arrayBuffer(); if (ext === 'act') c = parseACT(new Uint8Array(buf)); else if (ext === 'ase') c = parseASE(buf); else { const t = new TextDecoder().decode(buf); c = rgbLines(t); if (!c.length) c = hexList(t); } }
    addPalette(name, c);
  } catch { toast('파일을 읽지 못했습니다. 지원하는 형식인지 확인하세요.'); }
}
on('bImp', () => askFile(importPalette));
on('bPalText', () => addPalette('내 팔레트', hexList($('palText').value)));

/* ---------- 그림 목록 ---------- */
const SIZES = [[28, 28, 'P.P.P. 초상'], [50, 74, '엽서, 1칸 2mm'], [100, 148, '엽서, 1칸 1mm'], [74, 50, '엽서 가로'], [16, 16, '아이콘'], [32, 32, '캐릭터'], [64, 64, '초상'], [128, 128, '큰 그림']];
$('sizes').append(...SIZES.map(([w, h, t]) => el('button', { onclick: () => create(w, h) }, el('b', { textContent: `${w}×${h}` }), el('span', { textContent: t }))));
async function create(w, h) { await saveNow(); openDoc(makeDoc(w, h)); await saveNow(); $('dGallery').close(); }
on('bNewC', () => { const w = +$('nw').value | 0, h = +$('nh').value | 0; if (w < 1 || h < 1 || w > 256 || h > 256) return toast('1에서 256 사이로 입력하세요'); create(w, h); });
async function renderWorks() {
  const all = (await DB.all('docs')).sort((a, b) => b.updated - a.updated);
  $('works').replaceChildren(...all.map(d => {
    const del = el('button', { className: 'text', textContent: '삭제', onclick: () => confirmBtn(del, async () => { await DB.del('docs', d.id); if (d.id === doc.id) { const rest = all.filter(x => x.id !== d.id); openDoc(rest[0] || makeDoc(28, 28)); await saveNow(); } renderWorks(); }) });
    return el('div', { className: 'work' + (d.id === doc.id ? ' on' : '') },
      el('button', { className: 'open', onclick: async () => { if (d.id !== doc.id) { await saveNow(); openDoc(d); } $('dGallery').close(); } }, el('img', { src: d.thumb, alt: d.name })),
      el('p', { textContent: d.card?.name || d.name }),
      el('div', { className: 'row' }, el('button', { className: 'text', textContent: '복제', onclick: async () => { await DB.put('docs', { ...d, id: uid(), name: d.name + ' 복사', updated: Date.now() }); renderWorks(); } }), del));
  }));
}
on('bGallery', async () => { await saveNow(); await renderWorks(); $('dGallery').showModal(); });

/* ---------- 내보내기 ---------- */
const hosted = !!window.claude?.use; // claude.ai 미리보기 안에서는 공유·인쇄가 막혀 저장만 가능
let dl = null; if (hosted) window.claude.use('downloads').then(d => { dl = d; }).catch(() => {});
const blobOf = c => new Promise(r => c.toBlob(r, 'image/png'));
const fname = ext => doc.name.replace(/[\\/:*?"<>|]/g, '-') + ext;
const sheetName = () => (S.print.mode === 'card' && doc.card?.name.trim() ? 'PPP-' + doc.card.name.trim().replace(/[\\/:*?"<>|]/g, '-') + '.png' : fname('-인쇄.png'));
const canShare = f => !hosted && navigator.canShare?.({ files: [f] });
async function shareFile(blob, name) { try { await navigator.share({ files: [new File([blob], name, { type: blob.type })] }); } catch (e) { if (e.name !== 'AbortError') toast('공유하지 못했습니다. PNG로 저장해 보세요.'); } }
async function saveBlob(blob, name) {
  if (hosted) { if (!dl) return toast('이 화면에서는 저장할 수 없습니다'); try { await dl.save({ filename: name, data: blob }); } catch { toast('저장이 취소되었습니다'); } return; }
  if (matchMedia('(pointer:coarse)').matches && canShare(new File([blob], name, { type: blob.type }))) return shareFile(blob, name);
  const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function scaled(k) { composite(); const c = el('canvas', { width: doc.w * k, height: doc.h * k }), g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(comp, 0, 0, c.width, c.height); return c; }
on('bPng1', async () => saveBlob(await blobOf(scaled(1)), fname('.png')));
on('bPngX', async () => saveBlob(await blobOf(scaled(Math.max(1, Math.floor(2048 / Math.max(doc.w, doc.h))))), fname('-크게.png')));
on('bBackup', () => { const o = { app: 'pixel-draw', v: 1, name: doc.name, w: doc.w, h: doc.h, active: doc.active, seq: doc.seq, card: doc.card, layers: doc.layers.map(l => ({ name: l.name, visible: l.visible, opacity: l.opacity, data: [...l.data] })) }; saveBlob(new Blob([JSON.stringify(o)], { type: 'application/json' }), fname('.json')); });
on('bOpenFile', () => askFile(async f => {
  try {
    const o = JSON.parse(await f.text()), ok = n => Number.isInteger(n) && n > 0 && n <= 256;
    if (o.app !== 'pixel-draw' || !ok(o.w) || !ok(o.h) || !o.layers.length || o.layers.some(l => l.data.length !== o.w * o.h)) throw 0;
    await saveNow();
    openDoc({ id: uid(), name: String(o.name), card: { name: String(o.card?.name || ''), bg: /^#[0-9a-f]{6}$/i.test(o.card?.bg) ? o.card.bg : '#2f6daa' }, w: o.w, h: o.h, active: clamp(o.active | 0, 0, o.layers.length - 1), seq: o.seq | 0 || o.layers.length, layers: o.layers.map(l => ({ id: uid(), name: String(l.name), visible: !!l.visible, opacity: clamp(+l.opacity || 0, 0, 100), data: Uint32Array.from(l.data) })) });
    await saveNow(); $('dGallery').close();
  } catch { toast('Pixel Draw 백업 파일이 아닙니다'); }
}));

/* ---------- 인쇄 (300dpi) ---------- */
const PAPERS = { post: ['엽서 100×148mm', 100, 148], l: ['L 사이즈 89×119mm', 89, 119], card: ['카드 54×86mm', 54, 86] };
$('pPaper').append(...Object.entries(PAPERS).map(([k, v]) => el('option', { value: k, textContent: v[0] })));
const mm = v => Math.round(v / 25.4 * 300);
function sheet() {
  if (S.print.mode === 'card') return cardSheet();
  composite();
  const P = S.print; let [, w, h] = PAPERS[P.paper]; if (P.ori === 'l') [w, h] = [h, w];
  const c = $('sheet'), g = c.getContext('2d'), n = +P.n, m = mm(+P.m), gap = n > 1 ? mm(3) : 0; c.width = mm(w); c.height = mm(h);
  g.fillStyle = P.bg; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
  let best = { s: 0 };
  for (let cols = 1; cols <= n; cols++) { if (n % cols) continue; const rows = n / cols, s = Math.min((c.width - 2 * m - gap * (cols - 1)) / cols / doc.w, (c.height - 2 * m - gap * (rows - 1)) / rows / doc.h); if (s > best.s) best = { s, cols, rows }; }
  // 여백이 있으면 칸 크기를 정수로 맞춰 모든 픽셀이 똑같은 크기로 찍히게 합니다.
  const s = m || n > 1 ? Math.max(1, Math.floor(best.s)) : best.s, aw = Math.round(doc.w * s), ah = Math.round(doc.h * s);
  const tw = aw * best.cols + gap * (best.cols - 1), th = ah * best.rows + gap * (best.rows - 1), x0 = Math.round((c.width - tw) / 2), y0 = Math.round((c.height - th) / 2);
  for (let j = 0; j < best.rows; j++) for (let i = 0; i < best.cols; i++) g.drawImage(comp, x0 + i * (aw + gap), y0 + j * (ah + gap), aw, ah);
  $('pMV').textContent = P.m + 'mm'; $('pInfo').textContent = `그림 하나 ${(aw / 300 * 2.54).toFixed(1)}×${(ah / 300 * 2.54).toFixed(1)}cm, 한 칸 ${(s / 300 * 25.4).toFixed(1)}mm`;
  return { c, w, h };
}
for (const [id, k] of [['pPaper', 'paper'], ['pOri', 'ori'], ['pN', 'n'], ['pM', 'm'], ['pBg', 'bg']]) $(id).oninput = e => { S.print[k] = e.target.value; sheet(); savePrefs(); };
on('bPrint', () => {
  const P = S.print; if (P.n === '1') P.ori = doc.w > doc.h ? 'l' : 'p';
  $('pPaper').value = P.paper; $('pOri').value = P.ori; $('pN').value = P.n; $('pM').value = P.m; $('pBg').value = P.bg;
  const share = canShare(new File([''], 'a.png', { type: 'image/png' }));
  $('bShare').hidden = !share; $('bSysPrint').hidden = hosted;
  $('pNote').textContent = hosted ? '미리보기에서는 바로 인쇄할 수 없습니다. PNG를 저장한 뒤 사진 앱의 공유 메뉴에서 프린트하고, 프린터로 Canon SELPHY CP1300을 고르세요.' : '아이패드를 SELPHY CP1300과 같은 Wi-Fi나 프린터의 직접 연결(Direct Connection) Wi-Fi에 연결하세요.';
  syncCard(); redrawCard(); $('dPrint').showModal();
});
on('bShare', async () => { await cardReady(); return shareFile(await blobOf(sheet().c), sheetName()); });
on('bSheetPng', async () => { await cardReady(); return saveBlob(await blobOf(sheet().c), sheetName()); });
on('bSysPrint', async () => {
  await cardReady();
  const { c, w, h } = sheet(), im = el('img', { src: c.toDataURL() }); await im.decode();
  $('printOut').replaceChildren(el('style', { textContent: `@page{size:${w}mm ${h}mm;margin:0}` }), im); print();
});

/* ---------- 설정과 단축키 ---------- */
on('bMore', () => { $('sPen').checked = S.penOnly; $('sGrid').checked = S.grid; $('dMore').showModal(); });
$('sPen').onchange = e => { S.penOnly = e.target.checked; S.penSeen = true; savePrefs(); };
$('sGrid').onchange = e => { S.grid = e.target.checked; draw(); savePrefs(); };
const KEYS = [['B / E / G / I', '연필, 지우개, 채우기, 스포이드'], ['L / U / O', '직선, 사각형, 원'], ['M / V / H', '선택 영역, 이동, 손'], ['[ 와 ]', '브러시 작게, 크게'], ['X / D', '전경·배경색 교체, 검정·흰색'], ['Alt 누른 채', '색 뽑기'], ['Space 누른 채', '화면 이동'], ['Shift+클릭', '이전 점에서 직선 잇기'], ['⌘Z / ⇧⌘Z', '실행 취소, 다시 실행'], ['⌘A / ⌘D', '전체 선택, 선택 해제'], ['⌘C / ⌘X / ⌘V', '복사, 잘라내기, 붙여넣기'], ['Delete', '영역 지우기'], ['Alt+Delete / ⌘Delete', '전경색, 배경색으로 채우기'], ['⌘J / ⌘E', '레이어 복제, 아래로 병합'], ['⇧⌘N', '새 레이어 (브라우저가 가로채면 N)'], ['⇧H / ⇧V', '좌우, 상하 뒤집기'], ["⌘+ / ⌘− / ⌘0 / ⌘'", '확대, 축소, 맞추기, 격자'], ['방향키', '선택한 픽셀 1칸 이동 (이동 도구)'], ['⌘P / ⌘S', '인쇄, PNG 저장'], ['Tab', '패널 숨기기']];
$('keys').append(...KEYS.flatMap(([k, t]) => [el('dt', { textContent: k }), el('dd', { textContent: t })]));
const held = { space: false };
function nudge(dx, dy) { edit(() => { const l = L(); st = { start: { x: 0, y: 0 }, base: l.data, work: new Uint32Array(l.data), sel: sel && { ...sel } }; movePixels({ x: dx, y: dy }); l.data = st.work; st = null; }); }
// e.code를 쓰므로 한글 입력 상태에서도 단축키가 동작합니다.
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]),select,textarea') || document.querySelector('dialog[open]')) return;
  const c = e.code, cmd = e.metaKey || e.ctrlKey; let f;
  if (cmd) f = {
    KeyZ: e.shiftKey ? redo : undo, KeyY: redo, KeyA: selectAll, KeyD: deselect, KeyC: copy, KeyX: () => { copy(); paintArea(0); }, KeyV: paste, KeyJ: dupLayer, KeyE: mergeDown, KeyN: e.shiftKey && addLayer,
    Backspace: () => paintArea(toInt(S.bg)), Delete: () => paintArea(toInt(S.bg)), Equal: () => zoomBtn(1.5), Minus: () => zoomBtn(1 / 1.5), Digit0: fit, Quote: () => toggle('grid'), KeyP: () => $('bPrint').click(), KeyS: () => $('bPngX').click()
  }[c];
  else if (e.shiftKey && (c === 'KeyH' || c === 'KeyV')) f = () => flip(c === 'KeyH');
  else {
    const t = TOOLS.find(t => 'Key' + t[2] === c), arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[c];
    if (t) f = () => setTool(t[0]);
    else if (arrow && S.tool === 'move') f = () => nudge(...arrow);
    else f = {
      BracketLeft: () => setSize(S.size - 1), BracketRight: () => setSize(S.size + 1), KeyX: swap, KeyD: () => { S.fg = '#000000'; S.bg = '#ffffff'; renderColors(); }, KeyN: addLayer,
      Backspace: () => paintArea(e.altKey ? toInt(S.fg) : 0), Delete: () => paintArea(e.altKey ? toInt(S.fg) : 0), Space: () => { held.space = true; view.style.cursor = 'grab'; }, Tab: () => document.body.classList.toggle('bare')
    }[c];
  }
  if (f) { e.preventDefault(); if (!st || c === 'Space') f(); }
});
addEventListener('keyup', e => { if (e.code === 'Space') { held.space = false; view.style.cursor = ''; } });
addEventListener('blur', () => { held.space = false; view.style.cursor = ''; });

/* ---------- 시작 ---------- */
(async () => {
  await openDB(); dbSeen = !!idb;
  const p = await DB.get('kv', 'prefs').catch(() => null);
  if (p) { const d = S.print; Object.assign(S, p.S); S.print = { ...d, ...p.S.print }; if (p.palettes?.length) palettes = p.palettes; }
  await initCard();
  renderTools(); renderOpts(); renderPalette();
  const d = S.last && await DB.get('docs', S.last).catch(() => null);
  openDoc(d || makeDoc(28, 28));
  navigator.storage?.persist?.().catch(() => {});
  if (!hosted && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
