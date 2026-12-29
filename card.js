'use strict';
/* P.P.P. 카드: 초상 + 이름 + 이벤트 테마를 엽서(1181x1748, 300dpi)에 배치합니다. */
const CARD = { w: 1181, h: 1748, x: 172, y: 199, size: 840, nameX: 591, nameY: 1130 };

/* ---------- 3x5 픽셀 글꼴 (기존 카드에서 추출. Q, V, Z와 7, 8을 뺀 숫자는 같은 스타일로 새로 그림) ---------- */
const GLYPHS = {
  A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', C: '.##|#..|#..|#..|.##', D: '##.|#.#|#.#|#.#|##.', E: '.##|#..|###|#..|.##', F: '.##|#..|###|#..|#..', G: '.##|#..|#.#|#.#|.##',
  H: '#.#|#.#|###|#.#|#.#', I: '#|#|#|#|#', J: '..#|..#|..#|..#|##.', K: '#.#|#.#|##.|#.#|#.#', L: '#..|#..|#..|#..|###', M: '##.##|#.#.#|#.#.#|#.#.#|#.#.#', N: '##.|#.#|#.#|#.#|#.#',
  O: '.#.|#.#|#.#|#.#|.#.', P: '##.|#.#|##.|#..|#..', Q: '.#.|#.#|#.#|##.|.##', R: '##.|#.#|##.|#.#|#.#', S: '.##|#..|###|..#|##.', T: '###|.#.|.#.|.#.|.#.', U: '#.#|#.#|#.#|#.#|.##',
  V: '#.#|#.#|#.#|#.#|.#.', W: '#.#.#|#.#.#|#.#.#|#.#.#|.#.#.', X: '#.#|#.#|.#.|#.#|#.#', Y: '#.#|#.#|.#.|.#.|.#.', Z: '###|..#|.#.|#..|###',
  0: '###|#.#|#.#|#.#|###', 1: '##.|.#.|.#.|.#.|###', 2: '##.|..#|.#.|#..|###', 3: '##.|..#|.#.|..#|##.', 4: '#.#|#.#|###|..#|..#', 5: '###|#..|##.|..#|##.', 6: '.##|#..|###|#.#|###', 7: '###|..#|.#.|.#.|.#.', 8: '.#.|#.#|.#.|#.#|.#.', 9: '###|#.#|###|..#|##.',
  '.': '.|.|.|.|#', ',': '..|..|..|.#|#.', '-': '..|..|##|..|..', _: '...|...|...|...|###', '!': '#|#|#|.|#', '?': '##.|..#|.#.|...|.#.', "'": '#|#|.|.|.', '&': '.#.|#.#|.#.|#.#|.##', '/': '..#|..#|.#.|#..|#..', '+': '...|.#.|###|.#.|...', ' ': '..|..|..|..|..'
};
const AT = '.######.|.######.|##....##|##....##|##..####|##.##.##|##.##.##|##..####|##......|.#######'; // 반 칸 단위
const glyphCache = new Map(); let hangul = null;
// 글자 하나를 {w, dots:[x,y,크기]}로 돌려줍니다. 단위는 3x5 글꼴의 한 칸입니다.
function glyph(ch) {
  if (glyphCache.has(ch)) return glyphCache.get(ch);
  const dots = [], code = ch.codePointAt(0) - 0xac00; let w, gap = 1;
  const read = (s, k) => { const r = s.split('|'); r.forEach((q, y) => [...q].forEach((c, x) => { if (c === '#') dots.push([x * k, y * k, k]); })); return r[0].length * k; };
  if (ch === '@') w = read(AT, .5);
  else if (GLYPHS[ch]) w = read(GLYPHS[ch], 1);
  else if (code >= 0 && code < 11172) {
    hangul ||= Uint8Array.from(atob(HANGUL_BITS), c => c.charCodeAt(0)); w = 5.5; gap = .5;
    for (let k = 0; k < 121; k++) if (hangul[code * 16 + (k >> 3)] & 128 >> (k & 7)) dots.push([k % 11 / 2, ((k / 11 | 0) - 1) / 2, .5]);
  } else {
    // 한자, 가나 등 글꼴에 없는 글자: 기기 글꼴을 12px로 찍어 픽셀로 바꿉니다.
    const c = document.createElement('canvas'); c.width = c.height = 20; const g = c.getContext('2d', { willReadFrequently: true });
    g.font = '500 12px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif'; g.textBaseline = 'alphabetic'; g.fillText(ch, 3, 14);
    const d = g.getImageData(0, 0, 20, 20).data, on = []; for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) if (d[(y * 20 + x) * 4 + 3] > 105) on.push([x, y]);
    const x0 = Math.min(...on.map(p => p[0])), x1 = Math.max(...on.map(p => p[0]));
    for (const [x, y] of on) dots.push([(x - x0) / 2, (y - 4) / 2, .5]);
    w = on.length ? (x1 - x0 + 1) / 2 : 2;
  }
  const r = { w, gap, dots }; glyphCache.set(ch, r); return r;
}
const letters = t => [...t.normalize('NFC').toUpperCase()];
const textW = t => letters(t).reduce((a, c, i, all) => a + glyph(c).w + (i < all.length - 1 ? glyph(c).gap : 0), 0);
function pixelText(g, t, x, y, u, color) {
  g.fillStyle = color; let p = 0;
  for (const c of letters(t)) { const q = glyph(c); for (const [dx, dy, k] of q.dots) { const a = Math.round(x + (p + dx) * u), b = Math.round(y + dy * u); g.fillRect(a, b, Math.round(x + (p + dx + k) * u) - a, Math.round(y + (dy + k) * u) - b); } p += q.w + q.gap; }
}

/* ---------- 테마 ---------- */
// bgImg, logo: data URL이거나 CARD_ASSETS의 이름. parts: 틀, 이름판, 하단 문구를 앱이 그릴지 여부.
const blankTheme = () => ({ id: uid(), name: '새 테마', bg: '#ffffff', bgImg: '', parts: true, ink: '#000000', back: false, logo: '', logoW: 50, logoY: 1330, handle: '@' });
const BUILTIN = [
  { ...{ bg: '#ffffff', bgImg: '', parts: true, ink: '#000000', back: false, logo: '', logoW: 50, logoY: 1330, handle: '' }, id: 'plain', name: '기본 (흰 바탕)' },
  ...[['78under', '78 UNDER'], ['layered', 'LAYERED SCENES'], ['ahn', '안그라픽스']].map(([k, name]) => ({ id: k, name, bg: '#ffffff', bgImg: 't-' + k, parts: false, ink: '#000000', back: false, logo: '', logoW: 50, logoY: 1330, handle: '' }))];
let themes = BUILTIN.map(t => ({ ...t }));
const theme = () => themes.find(t => t.id === S.print.theme) || themes[0];
const saveThemes = () => DB.put('kv', themes, 'themes').catch(e => toast(e?.name === 'QuotaExceededError' ? '저장 공간이 부족해 테마를 저장하지 못했습니다.' : `테마를 저장하지 못했습니다. (${e?.name || '오류'}: ${String(e?.message || '').slice(0, 80)})`, 9000));
const images = new Map();
function image(key) { // 불러온 이미지는 재사용
  if (!key) return Promise.resolve(null);
  if (!images.has(key)) { const im = new Image(); im.src = CARD_ASSETS[key] || key; images.set(key, im.decode().then(() => { im.ok = true; return im; }).catch(() => null)); images.get(key).im = im; }
  return images.get(key);
}
const got = key => { const im = key && images.get(key)?.im; return im?.ok ? im : null; };
const cardReady = () => S.print.mode !== 'card' ? Promise.resolve() : Promise.all([theme().bgImg, theme().logo, 'frame', 'face', 'me', 'by', 'ppp', 'logo'].map(image));

function cardSheet() {
  const c = $('sheet'), g = c.getContext('2d'), t = theme(), info = doc.card ||= { name: '', bg: '#2f6daa' };
  c.width = CARD.w; c.height = CARD.h;
  g.fillStyle = t.bg; g.fillRect(0, 0, c.width, c.height);
  const bg = got(t.bgImg); if (bg) g.drawImage(bg, 0, 0, CARD.w, CARD.h);
  if (t.parts) {
    const logo = got(t.logo);
    if (logo) { const k = Math.min(CARD.w * t.logoW / 100 / logo.width, 260 / logo.height); g.imageSmoothingEnabled = k < 1; g.imageSmoothingQuality = 'high'; g.drawImage(logo, CARD.nameX - logo.width * k / 2, t.logoY - logo.height * k / 2, logo.width * k, logo.height * k); }
    const tl = document.createElement('canvas'); tl.width = CARD.w; tl.height = CARD.h; const q = tl.getContext('2d');
    for (const [k, x, y] of [['me', 86, 1590], ['by', 550, 1590], ['ppp', 550, 1628], ['logo', 986, 1470]]) { const im = got(k); if (im) q.drawImage(im, x, y); }
    const h = t.handle.trim(); if (h && h !== '@') pixelText(q, h, 91, 1641, Math.min(5, 440 / textW(h)), '#000');
    const tint = col => { q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, CARD.w, CARD.h); };
    if (t.back) { tint('#808080'); for (const r of [6, 11]) for (let i = 0; i < 24; i++) g.drawImage(tl, Math.round(Math.cos(i * Math.PI / 12) * r), Math.round(Math.sin(i * Math.PI / 12) * r)); g.fillStyle = '#808080'; g.fillRect(988, 1472, 104, 146); }
    tint(t.ink); g.drawImage(tl, 0, 0);
    const f = got('frame'), a = got('face'); if (f) g.drawImage(f, 126, 154); if (a) g.drawImage(a, 84, 1426);
  }
  // 초상
  composite();
  const { x, y, size } = CARD, s = size / Math.max(doc.w, doc.h), aw = doc.w * s, ah = doc.h * s;
  g.fillStyle = info.bg; g.fillRect(x, y, size, size); g.imageSmoothingEnabled = false;
  const px = Math.round(x + (size - aw) / 2), py = Math.round(y + (size - ah) / 2);
  g.drawImage(comp, px, py, Math.round(aw), Math.round(ah));
  if (S.print.lines && s >= 8) { g.fillStyle = 'rgba(49,59,98,.427)'; for (let i = 1; i <= size / s + .01; i++) { const p = Math.round(i * s) - 2; g.fillRect(x + p, y, 2, size); g.fillRect(x, y + p, size, 2); } }
  pixelText(g, 'JOOJAEBUM', 1012 - textW('JOOJAEBUM') * 3, 1022, 3, '#fff');
  const n = info.name.trim(); if (n) { const w = textW(n), u = Math.min(6.2, 500 / w); pixelText(g, n, CARD.nameX - w * u / 2, CARD.nameY + 15.5 - 2.5 * u, u, '#000'); }
  $('pInfo').textContent = doc.w === 28 && doc.h === 28 ? '엽서 100×148mm, 300dpi' : `지금 그림은 ${doc.w}×${doc.h}칸입니다. 기존 카드와 같은 크기로 하려면 28×28로 그리세요.`;
  return { c, w: 100, h: 148 };
}

/* ---------- 화면 ---------- */
async function pickImage(maxW, maxH, cover) {
  return new Promise(res => askFile(async f => {
    try {
      const url = URL.createObjectURL(f), im = new Image(); im.src = url; await im.decode(); URL.revokeObjectURL(url);
      const k = cover ? Math.max(maxW / im.width, maxH / im.height) : Math.min(1, maxW / im.width, maxH / im.height), w = im.width * k, h = im.height * k;
      const c = document.createElement('canvas'); c.width = cover ? maxW : Math.max(1, Math.round(w)); c.height = cover ? maxH : Math.max(1, Math.round(h));
      const g = c.getContext('2d'); g.imageSmoothingEnabled = k < 1; g.imageSmoothingQuality = 'high'; g.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h); res(c.toDataURL('image/png'));
    } catch { toast('이미지를 읽지 못했습니다. PNG나 JPG로 넣어주세요.'); }
  }));
}
async function redrawCard() { sheet(); await cardReady(); sheet(); }
function syncCard() {
  const card = S.print.mode === 'card', t = theme(); doc.card ||= { name: '', bg: '#2f6daa' };
  $('mCard').setAttribute('aria-pressed', card); $('mPlain').setAttribute('aria-pressed', !card); $('cardSet').hidden = !card; $('plainSet').hidden = card;
  $('cName').value = doc.card.name; $('cBg').value = doc.card.bg; $('cLines').checked = S.print.lines;
  $('cTheme').replaceChildren(...themes.map(q => el('option', { value: q.id, textContent: q.name, selected: q === t })));
  $('tName').value = t.name; $('tBg').value = t.bg; $('tParts').checked = t.parts; $('tInk').value = t.ink; $('tBack').checked = t.back; $('tHandle').value = t.handle; $('tLogoW').value = t.logoW; $('tLogoY').value = t.logoY;
  $('tBgDel').hidden = !t.bgImg; $('tLogoDel').hidden = !t.logo; $('tPartsSet').hidden = !t.parts; $('tLogoSet').hidden = !t.logo;
}
async function initCard() {
  const saved = await DB.get('kv', 'themes').catch(() => null); if (saved?.length) themes = saved;
  const mode = m => () => { S.print.mode = m; savePrefs(); syncCard(); redrawCard(); };
  on('mCard', mode('card')); on('mPlain', mode('plain'));
  $('cName').oninput = e => { doc.card.name = e.target.value; redrawCard(); saveSoon(); };
  $('cBg').oninput = e => { doc.card.bg = e.target.value; redrawCard(); saveSoon(); };
  $('cLines').onchange = e => { S.print.lines = e.target.checked; redrawCard(); savePrefs(); };
  $('cTheme').onchange = e => { S.print.theme = e.target.value; savePrefs(); syncCard(); redrawCard(); };
  const set = (k, v) => { theme()[k] = v; saveThemes(); redrawCard(); };
  for (const [id, k] of [['tBg', 'bg'], ['tInk', 'ink'], ['tHandle', 'handle']]) $(id).oninput = e => set(k, e.target.value);
  for (const [id, k] of [['tLogoW', 'logoW'], ['tLogoY', 'logoY']]) $(id).oninput = e => set(k, +e.target.value);
  $('tName').onchange = e => { set('name', e.target.value.trim() || '이름 없는 테마'); syncCard(); };
  for (const [id, k] of [['tParts', 'parts'], ['tBack', 'back']]) $(id).onchange = e => { set(k, e.target.checked); syncCard(); };
  on('tBgPick', async () => { set('bgImg', await pickImage(CARD.w, CARD.h, true)); syncCard(); }); on('tBgDel', () => { set('bgImg', ''); syncCard(); });
  on('tLogoPick', async () => { set('logo', await pickImage(1100, 600, false)); syncCard(); }); on('tLogoDel', () => { set('logo', ''); syncCard(); });
  const add = t => { themes.push(t); S.print.theme = t.id; savePrefs(); saveThemes(); syncCard(); redrawCard(); $('themeEdit').open = true; };
  on('tNew', () => add(blankTheme())); on('tDup', () => add({ ...theme(), id: uid(), name: theme().name + ' 복사' }));
  on('tDel', () => { if (themes.length < 2) return toast('마지막 테마는 지울 수 없습니다'); confirmBtn($('tDel'), () => { themes = themes.filter(t => t !== theme()); S.print.theme = themes[0].id; savePrefs(); saveThemes(); syncCard(); redrawCard(); }); });
}
