// SPDX-License-Identifier: GPL-3.0-or-later
const $ = (id) => document.getElementById(id);
const dpr = () => window.devicePixelRatio || 1;
const colors = ['#7c5cff', '#32d4ff', '#ffb45c', '#fb7185', '#4ade80', '#a78bfa', '#f472b6'];

const state = {
  groups: [], activeGroupId: null, baselineGroupId: null, view: 'cloud', space: 'oklch',
  sampleMode: 'balanced', mergeWeight: 'pixelWeighted', projection: 'perspective', plot2d: 'sv',
  heat: false, showGrid: true, rotX: -0.62, rotY: 0.78, zoom: 1, drag: false, lastX: 0, lastY: 0,
  gizmoTargets: [], gizmoDrag: false, gizmoMoved: false,
  bg: { enabled: false, edgeOnly: true, rules: [] }, allBins: [], allPoints: []
};

function uid() { return Math.random().toString(36).slice(2, 9); }

function newGroup(name) {
  const g = { id: uid(), name: name || String.fromCharCode(65 + state.groups.length) + ' 组', color: colors[state.groups.length % colors.length], visible: true, images: [], samples: [], bins: [], palette: [], metrics: null, dirty: true, stats: {} };
  state.groups.push(g);
  if (!state.activeGroupId) state.activeGroupId = g.id;
  if (!state.baselineGroupId) state.baselineGroupId = g.id;
  renderGroups();
  return g;
}

function activeGroup() { return state.groups.find((g) => g.id === state.activeGroupId) || state.groups[0]; }
function visibleGroups() { return state.groups.filter((g) => g.visible && g.bins.length); }

async function reanalyzeAll() {
  for (const g of state.groups) if (g.images.length) await analyzeGroup(g);
  refreshMerged();
  renderAll();
}

function samplingCfg() {
  return state.sampleMode === 'fast' ? { maxSide: 520, target: 14000 } : state.sampleMode === 'fine' ? { maxSide: 1200, target: 70000 } : { maxSide: 850, target: 36000 };
}

async function analyzeGroup(g) {
  if (!g.dirty) return;
  g.samples = []; let removed = 0, total = 0;
  for (const im of g.images) { const r = extractSamples(im); removed += r.removed; total += r.total; g.samples.push(...r.samples); }
  g.stats = { removed, total, valid: g.samples.length, imageCount: g.images.length, maxW: Math.max(0, ...g.images.map((i) => i.width)), maxH: Math.max(0, ...g.images.map((i) => i.height)) };
  g.bins = buildBins(g.samples);
  g.palette = makePalette(g.bins, 7, g.samples.length);
  g.metrics = calcMetrics(g.samples);
  mapBins(g.bins);
  g.dirty = false;
}

function extractSamples(im) {
  const cfg = samplingCfg(), canvas = workCanvas, ctx = canvas.getContext('2d', { willReadFrequently: true });
  const scale = Math.min(1, cfg.maxSide / Math.max(im.width, im.height));
  const w = Math.max(1, Math.round(im.width * scale)), h = Math.max(1, Math.round(im.height * scale));
  canvas.width = w; canvas.height = h; ctx.clearRect(0, 0, w, h); ctx.drawImage(im.img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const stride = Math.max(1, Math.floor(Math.sqrt((w * h) / cfg.target)));
  let mask = null;
  if (state.bg.enabled && state.bg.rules.length) {
    const candidate = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { const j = i * 4; if (data[j + 3] < 32 || isBg(data[j], data[j + 1], data[j + 2])) candidate[i] = 1; }
    mask = state.bg.edgeOnly ? edgeMask(candidate, w, h) : candidate;
  }
  const out = []; let removed = 0, total = 0;
  for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x += stride) {
    total++; const i = y * w + x, j = i * 4;
    if (data[j + 3] < 32) continue;
    if (mask && mask[i]) { removed++; continue; }
    const r = data[j], g = data[j + 1], b = data[j + 2];
    out.push({ r, g, b, a: data[j + 3], hsv: rgbToHsv(r, g, b), hsl: rgbToHsl(r, g, b), oklch: rgbToOklch(r, g, b), weight: 1, sourceImage: im.fileName });
  }
  return { samples: out, removed, total };
}

function isBg(r, g, b) {
  const lab = rgbToOklab(r, g, b);
  return state.bg.rules.some((rule) => rule.enabled && Math.hypot(lab.l - rule.oklab.l, lab.a - rule.oklab.a, lab.b - rule.oklab.b) <= rule.tol / 1000);
}

function edgeMask(c, w, h) {
  const out = new Uint8Array(w * h), q = [];
  function add(i) { if (c[i] && !out[i]) { out[i] = 1; q.push(i); } }
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
  for (let p = 0; p < q.length; p++) {
    const i = q[p], x = i % w, y = (i / w) | 0;
    if (x > 0) add(i - 1); if (x < w - 1) add(i + 1); if (y > 0) add(i - w); if (y < h - 1) add(i + w);
  }
  return out;
}

function buildBins(samples) {
  const step = +binRange.value, map = new Map();
  for (const p of samples) {
    const wt = state.mergeWeight === 'imageEqual' ? p.weight || 1 : 1;
    const k = `${(p.r / step) | 0},${(p.g / step) | 0},${(p.b / step) | 0}`;
    let b = map.get(k);
    if (!b) map.set(k, b = { r: 0, g: 0, b: 0, count: 0 });
    b.r += p.r * wt; b.g += p.g * wt; b.b += p.b * wt; b.count += wt;
  }
  return [...map.values()].map((b) => {
    const n = b.count, r = Math.round(b.r / n), g = Math.round(b.g / n), bl = Math.round(b.b / n);
    return { r, g, b: bl, count: n, hex: rgbToHex(r, g, bl), hsv: rgbToHsv(r, g, bl), hsl: rgbToHsl(r, g, bl), oklch: rgbToOklch(r, g, bl) };
  }).sort((a, b) => b.count - a.count).slice(0, +densityRange.value);
}

function refreshMerged() {
  const groups = visibleGroups(); state.allBins = []; state.allPoints = [];
  for (const g of groups) {
    state.allBins.push(...g.bins.map((b) => ({ ...b, groupId: g.id, groupColor: g.color })));
    state.allPoints.push(...g.samples.map((p) => ({ ...p, groupId: g.id })));
  }
  state.allBins.sort((a, b) => b.count - a.count);
  mapAllBins();
}

function mapAllBins() { mapBins(state.allBins); state.groups.forEach((g) => mapBins(g.bins)); }

function mapBins(bins) {
  bins.forEach((p) => {
    if (state.space === 'rgb') { p.x3 = p.r / 255 - 0.5; p.y3 = p.g / 255 - 0.5; p.z3 = p.b / 255 - 0.5; }
    else if (state.space === 'hsv') { const a = p.hsv.h * Math.PI / 180, rad = p.hsv.s; p.x3 = Math.cos(a) * rad; p.y3 = (p.hsv.v - 0.5) * 2; p.z3 = Math.sin(a) * rad; }
    else if (state.space === 'hsl') { const a = p.hsl.h * Math.PI / 180, rad = p.hsl.s; p.x3 = Math.cos(a) * rad; p.y3 = (p.hsl.l - 0.5) * 2; p.z3 = Math.sin(a) * rad; }
    else { const a = p.oklch.h * Math.PI / 180, rad = Math.min(1.15, p.oklch.c / 0.19); p.x3 = Math.cos(a) * rad; p.y3 = (p.oklch.l - 0.5) * 2; p.z3 = Math.sin(a) * rad; }
  });
}

function makePalette(bins, max, total) {
  const sel = [];
  for (const b of bins) { if (sel.every((s) => distOklch(b.oklch, s.oklch) > 0.085)) sel.push({ ...b, percentage: b.count / Math.max(1, total) }); if (sel.length >= max) break; }
  return sel;
}

function distOklch(a, b) {
  const dh = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h)) / 360;
  return Math.hypot((a.l - b.l) * 0.8, (a.c - b.c) * 1.5, dh * 0.45);
}

function calcMetrics(points) {
  const n = points.length || 1; let warm = 0, cool = 0, sumL = 0, sumC = 0, sumS = 0, sx = 0, sy = 0, gray = 0, high = 0; const L = [];
  for (const p of points) {
    const h = p.oklch.h, c = p.oklch.c, l = p.oklch.l, w = 0.2 + smooth(0.025, 0.12, c);
    if (c > 0.035 && p.hsv.s > 0.12) { if (h >= 330 || h <= 90) warm += w; else cool += w; }
    sumL += l; sumC += c; sumS += p.hsv.s;
    sx += Math.cos(h * Math.PI / 180) * w * smooth(0.025, 0.12, c);
    sy += Math.sin(h * Math.PI / 180) * w * smooth(0.025, 0.12, c);
    L.push(l); if (c < 0.045) gray++; if (c > 0.14) high++;
  }
  L.sort((a, b) => a - b);
  const avgL = sumL / n, avgC = sumC / n, avgS = sumS / n, contrast = (L[(n * 0.9) | 0] || 0) - (L[(n * 0.1) | 0] || 0);
  const warmRatio = warm / Math.max(0.0001, warm + cool), hueConc = Math.min(1, Math.hypot(sx, sy) / Math.max(0.0001, warm + cool));
  const meanHue = (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360;
  const temperature = warmRatio > 0.7 ? '明显偏暖' : warmRatio > 0.58 ? '稍偏暖' : warmRatio < 0.3 ? '明显偏冷' : warmRatio < 0.42 ? '稍偏冷' : '冷暖平衡';
  const saturation = avgC > 0.13 || high / n > 0.28 ? '高饱和' : avgC < 0.055 || gray / n > 0.55 ? '低饱和' : '中等饱和';
  const brightness = avgL > 0.72 ? '高明度' : avgL < 0.38 ? '低明度' : avgL < 0.48 ? '中低明度' : avgL > 0.62 ? '中高明度' : '中明度';
  return { n, avgL, avgC, avgS, contrast, warmRatio, hueConc, meanHue, temperature, saturation, brightness, dominant: hueName(meanHue), tags: [temperature, saturation, brightness, contrast > 0.55 ? '高对比' : contrast < 0.24 ? '低对比' : '中等对比', hueConc > 0.6 ? '色相集中' : '色相丰富'] };
}

function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

function addRule(hex, tol) {
  const rgb = hexToRgb(hex);
  state.bg.rules.push({ id: uid(), hex, rgb, oklab: rgbToOklab(rgb.r, rgb.g, rgb.b), tol, enabled: true });
  renderRules();
  markDirty();
}

function markDirty() { state.groups.forEach((g) => { g.dirty = true; }); reanalyzeAll(); }

function sampleCorner(im) {
  const c = workCanvas, ctx = c.getContext('2d', { willReadFrequently: true });
  c.width = 24; c.height = 24; ctx.drawImage(im.img, 0, 0, 24, 24);
  const d = ctx.getImageData(0, 0, 24, 24).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (const [x, y] of [[1, 1], [22, 1], [1, 22], [22, 22]]) { const i = (y * 24 + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}
