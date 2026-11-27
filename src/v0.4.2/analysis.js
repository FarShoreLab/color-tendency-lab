// SPDX-License-Identifier: GPL-3.0-or-later
const $ = (id) => document.getElementById(id);
const dom = {};
[
  'importBtn', 'newGroupBtn', 'mergeWeight', 'sampleMode', 'spaceTabs', 'fileInput', 'drop', 'groupList',
  'bgEnabled', 'bgEdgeOnly', 'rules', 'addWhiteRule', 'addBlackRule', 'cornerRule', 'densityText', 'binText',
  'densityRange', 'binRange', 'projectInfo', 'statusText', 'statusDot', 'viewTabs', 'cloudTitle', 'toggleGrid',
  'toggleProj', 'cloudCanvas', 'gizmoCanvas', 'cloudEmpty', 'plotTitle', 'plotSwitch', 'heatSwitch',
  'plotCanvas', 'plotEmpty', 'summaryMain', 'summaryCopy', 'palette', 'metricBars', 'comparePanel', 'tags',
  'copyReportBtn', 'resetViewBtn', 'workCanvas', 'tooltip'
].forEach((id) => { dom[id] = $(id); });

const DPR = () => window.devicePixelRatio || 1;
const groupColors = ['#7c5cff', '#32d4ff', '#ffb45c', '#fb7185', '#4ade80', '#a78bfa', '#f472b6'];

const state = {
  groups: [], activeGroupId: null, baselineGroupId: null, mode: 'group', space: 'oklch',
  sampleMode: 'balanced', mergeWeight: 'pixelWeighted', plot2d: 'sv', heat: false,
  bg: { enabled: false, edgeOnly: true, rules: [] },
  view: { rotX: -0.62, rotY: 0.78, zoom: 1, projection: 'perspective', showGrid: true },
  gizmoTargets: [], drag: false, gizmoDrag: false, lastX: 0, lastY: 0
};

function uid() { return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2); }

function createGroup(name, color) {
  return {
    id: uid(), name, color, visible: true, images: [],
    analysis: { dirty: true, status: 'empty', samples: [], bins: [], palette: [], metrics: null, stats: { imageCount: 0, totalPixels: 0, sampledPixels: 0, validPixels: 0, removedBackgroundPixels: 0 } }
  };
}

function ensureDefaultGroup() {
  if (!state.groups.length) {
    const g = createGroup('A 组', groupColors[0]);
    state.groups.push(g);
    state.activeGroupId = g.id;
    state.baselineGroupId = g.id;
  }
}

function getActiveGroup() {
  ensureDefaultGroup();
  let g = state.groups.find((x) => x.id === state.activeGroupId);
  if (!g) { g = state.groups[0]; state.activeGroupId = g.id; }
  return g;
}

function getVisibleGroups() {
  return state.groups.filter((g) => g.visible && g.analysis.status === 'ready' && g.analysis.bins.length);
}

function getRenderData() {
  if (state.mode === 'compare') {
    const groups = getVisibleGroups(), samples = [], bins = [];
    for (const g of groups) {
      samples.push(...g.analysis.samples.map((s) => ({ ...s, groupId: g.id, groupColor: g.color })));
      bins.push(...g.analysis.bins.map((b) => ({ ...b, groupId: g.id, groupColor: g.color })));
    }
    mapBins(bins);
    return { mode: 'compare', groups, samples, bins, palette: makePalette(bins, 7, samples.length), metrics: samples.length ? calculateMetrics(samples) : null };
  }
  const g = getActiveGroup();
  return { mode: 'group', groups: [g], samples: g.analysis.samples, bins: g.analysis.bins, palette: g.analysis.palette, metrics: g.analysis.metrics };
}

function getSamplingConfig() {
  return state.sampleMode === 'fast' ? { maxSide: 560, targetSamples: 16000 } : state.sampleMode === 'fine' ? { maxSide: 1250, targetSamples: 76000 } : { maxSide: 900, targetSamples: 42000 };
}

async function analyzeGroup(group) {
  if (!group.analysis.dirty) return;
  group.analysis.status = 'analyzing';
  renderGroupList();
  await new Promise((r) => setTimeout(r, 10));
  const samples = [];
  let totalPixels = 0, sampledPixels = 0, removedBackgroundPixels = 0;
  for (const image of group.images) {
    if (!image.enabled) continue;
    const result = analyzeImage(image);
    image.analysis.samples = result.samples;
    image.analysis.sampledPixels = result.sampledPixels;
    image.analysis.validPixels = result.validPixels;
    image.analysis.removedBackgroundPixels = result.removedBackgroundPixels;
    image.analysis.dirty = false;
    totalPixels += image.width * image.height;
    sampledPixels += result.sampledPixels;
    removedBackgroundPixels += result.removedBackgroundPixels;
    const weighted = applyImageWeight(result.samples);
    samples.push(...weighted);
  }
  group.analysis.samples = samples;
  group.analysis.bins = buildBins(samples);
  group.analysis.palette = makePalette(group.analysis.bins, 7, samples.length);
  group.analysis.metrics = samples.length ? calculateMetrics(samples) : null;
  group.analysis.stats = { imageCount: group.images.length, totalPixels, sampledPixels, validPixels: samples.length, removedBackgroundPixels };
  mapBins(group.analysis.bins);
  group.analysis.status = group.images.length ? 'ready' : 'empty';
  group.analysis.dirty = false;
}

function analyzeImage(image) {
  const canvas = dom.workCanvas, ctx = canvas.getContext('2d', { willReadFrequently: true }), cfg = getSamplingConfig();
  const scale = Math.min(1, cfg.maxSide / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale)), h = Math.max(1, Math.round(image.height * scale));
  canvas.width = w; canvas.height = h; ctx.clearRect(0, 0, w, h); ctx.drawImage(image.img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h), data = imageData.data, mask = buildBackgroundMaskIfNeeded(data, w, h);
  const stride = Math.max(1, Math.floor(Math.sqrt((w * h) / cfg.targetSamples))), out = [];
  let sampled = 0, removed = 0;
  for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x += stride) {
    const idx = y * w + x, i = idx * 4, r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    sampled++;
    if (a < 32) continue;
    if (mask && mask[idx]) { removed++; continue; }
    out.push({ r, g, b, a, hsv: rgbToHsv(r, g, b), hsl: rgbToHsl(r, g, b), oklch: rgbToOklch(r, g, b), oklab: rgbToOklab(r, g, b), sourceImageId: image.id, sourceImageName: image.fileName, weight: 1 });
  }
  return { samples: out, sampledPixels: sampled, validPixels: out.length, removedBackgroundPixels: removed };
}

function applyImageWeight(samples) {
  if (state.mergeWeight === 'pixelWeighted') return samples.map((s) => ({ ...s, weight: 1 }));
  const w = samples.length ? 1 / samples.length : 0;
  return samples.map((s) => ({ ...s, weight: w }));
}

function buildBackgroundMaskIfNeeded(data, w, h) {
  if (!state.bg.enabled || !state.bg.rules.length) return null;
  const candidate = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    if (data[j + 3] < 32 || isBackgroundColor(data[j], data[j + 1], data[j + 2])) candidate[i] = 1;
  }
  return state.bg.edgeOnly ? buildEdgeConnectedMask(candidate, w, h) : candidate;
}

function isBackgroundColor(r, g, b) {
  const lab = rgbToOklab(r, g, b);
  return state.bg.rules.some((rule) => rule.enabled && Math.hypot(lab.l - rule.oklab.l, lab.a - rule.oklab.a, lab.b - rule.oklab.b) <= rule.tolerance / 1000);
}

function buildEdgeConnectedMask(candidate, w, h) {
  const out = new Uint8Array(w * h), q = [];
  function add(i) { if (candidate[i] && !out[i]) { out[i] = 1; q.push(i); } }
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
  for (let p = 0; p < q.length; p++) {
    const i = q[p], x = i % w, y = (i / w) | 0;
    if (x > 0) add(i - 1); if (x < w - 1) add(i + 1); if (y > 0) add(i - w); if (y < h - 1) add(i + w);
  }
  return out;
}

function buildBins(samples) {
  const step = +dom.binRange.value, map = new Map();
  for (const p of samples) {
    const key = `${Math.floor(p.r / step)},${Math.floor(p.g / step)},${Math.floor(p.b / step)}`, wt = p.weight || 1;
    let b = map.get(key);
    if (!b) map.set(key, b = { r: 0, g: 0, b: 0, count: 0 });
    b.r += p.r * wt; b.g += p.g * wt; b.b += p.b * wt; b.count += wt;
  }
  return [...map.values()].map((b) => {
    const n = b.count, r = Math.round(b.r / n), g = Math.round(b.g / n), bb = Math.round(b.b / n);
    return { r, g, b: bb, count: n, hex: rgbToHex(r, g, bb), hsv: rgbToHsv(r, g, bb), hsl: rgbToHsl(r, g, bb), oklch: rgbToOklch(r, g, bb) };
  }).sort((a, b) => b.count - a.count).slice(0, +dom.densityRange.value);
}

function mapBins(bins) {
  for (const p of bins) {
    if (state.space === 'rgb') { p.x3 = p.r / 255 - 0.5; p.y3 = p.g / 255 - 0.5; p.z3 = p.b / 255 - 0.5; }
    else if (state.space === 'hsv') { const a = p.hsv.h * Math.PI / 180, rad = p.hsv.s; p.x3 = Math.cos(a) * rad; p.y3 = (p.hsv.v - 0.5) * 2; p.z3 = Math.sin(a) * rad; }
    else if (state.space === 'hsl') { const a = p.hsl.h * Math.PI / 180, rad = p.hsl.s; p.x3 = Math.cos(a) * rad; p.y3 = (p.hsl.l - 0.5) * 2; p.z3 = Math.sin(a) * rad; }
    else { const a = p.oklch.h * Math.PI / 180, rad = Math.min(1.15, p.oklch.c / 0.19); p.x3 = Math.cos(a) * rad; p.y3 = (p.oklch.l - 0.5) * 2; p.z3 = Math.sin(a) * rad; }
  }
}

function remapAll() { state.groups.forEach((g) => mapBins(g.analysis.bins)); }

function markAllDirty() {
  state.groups.forEach((g) => { g.analysis.dirty = true; g.images.forEach((im) => { im.analysis.dirty = true; }); });
}

async function analyzeAllDirtyGroups() {
  for (const g of state.groups) { if (g.images.length && g.analysis.dirty) await analyzeGroup(g); }
}

function addBackgroundRule(hex, tolerance = 18) {
  const rgb = hexToRgb(hex);
  state.bg.rules.push({ id: uid(), hex, rgb, oklab: rgbToOklab(rgb.r, rgb.g, rgb.b), tolerance, enabled: true });
  renderRules(); markAllDirty(); analyzeAllDirtyGroups().then(renderAll);
}

function sampleCornerRule() {
  const g = getActiveGroup(), im = g.images[0];
  if (!im) { setStatus('当前组没有图片，无法四角提取', ''); return; }
  const canvas = dom.workCanvas, ctx = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = 24; canvas.height = 24; ctx.drawImage(im.img, 0, 0, 24, 24);
  const d = ctx.getImageData(0, 0, 24, 24).data;
  let r = 0, gc = 0, b = 0, n = 0;
  for (const [x, y] of [[1, 1], [22, 1], [1, 22], [22, 22]]) { const i = (y * 24 + x) * 4; r += d[i]; gc += d[i + 1]; b += d[i + 2]; n++; }
  addBackgroundRule(rgbToHex(Math.round(r / n), Math.round(gc / n), Math.round(b / n)), 18);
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

function calculateMetrics(points) {
  const n = points.length || 1;
  let warm = 0, cool = 0, sumL = 0, sumC = 0, sumS = 0, sx = 0, sy = 0, gray = 0, high = 0;
  const L = [];
  for (const p of points) {
    const h = p.oklch.h, c = p.oklch.c, l = p.oklch.l, w = 0.2 + smooth(0.025, 0.12, c);
    if (c > 0.035 && p.hsv.s > 0.12) { if (h >= 330 || h <= 90) warm += w; else cool += w; }
    sumL += l; sumC += c; sumS += p.hsv.s;
    sx += Math.cos(h * Math.PI / 180) * w * smooth(0.025, 0.12, c);
    sy += Math.sin(h * Math.PI / 180) * w * smooth(0.025, 0.12, c);
    L.push(l);
    if (c < 0.045) gray++;
    if (c > 0.14) high++;
  }
  L.sort((a, b) => a - b);
  const avgL = sumL / n, avgC = sumC / n, avgS = sumS / n;
  const contrast = (L[Math.floor(n * 0.9)] || 0) - (L[Math.floor(n * 0.1)] || 0);
  const warmRatio = warm / Math.max(0.0001, warm + cool);
  const hueConcentration = Math.min(1, Math.hypot(sx, sy) / Math.max(0.0001, warm + cool));
  const meanHue = (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360;
  const temperature = warmRatio > 0.7 ? '明显偏暖' : warmRatio > 0.58 ? '稍偏暖' : warmRatio < 0.3 ? '明显偏冷' : warmRatio < 0.42 ? '稍偏冷' : '冷暖平衡';
  const saturation = avgC > 0.13 || high / n > 0.28 ? '高饱和' : avgC < 0.055 || gray / n > 0.55 ? '低饱和' : '中等饱和';
  const brightness = avgL > 0.72 ? '高明度' : avgL < 0.38 ? '低明度' : avgL < 0.48 ? '中低明度' : avgL > 0.62 ? '中高明度' : '中明度';
  return { n, avgL, avgC, avgS, contrast, warmRatio, hueConcentration, meanHue, temperature, saturation, brightness, dominant: hueName(meanHue), tags: [temperature, saturation, brightness, contrast > 0.55 ? '高对比' : contrast < 0.24 ? '低对比' : '中等对比', hueConcentration > 0.6 ? '色相集中' : '色相丰富'] };
}

function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
