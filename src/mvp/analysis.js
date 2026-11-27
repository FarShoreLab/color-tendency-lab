// SPDX-License-Identifier: GPL-3.0-or-later
const $ = (id) => document.getElementById(id);

const state = {
  image: null, fileName: '', space: 'oklch', sampleMode: 'balanced', points: [], bins: [], palette: [], metrics: null,
  rotX: -0.62, rotY: 0.78, zoom: 1, dragging: false, lastX: 0, lastY: 0, showGrid: true, autoRotate: false, svHeat: false,
  hoverPoint: null, reportText: '', gizmoTargets: [], projection: 'perspective', gizmoDragging: false, gizmoClickCandidate: null,
  gizmoStartX: 0, gizmoStartY: 0, gizmoLastX: 0, gizmoLastY: 0, gizmoMoved: false
};

function extractSamples(img) {
  const canvas = $('workCanvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const maxSide = state.sampleMode === 'fast' ? 600 : state.sampleMode === 'balanced' ? 900 : 1300;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.width = w; canvas.height = h; ctx.clearRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const target = state.sampleMode === 'fast' ? 22000 : state.sampleMode === 'balanced' ? 52000 : 110000;
  const stride = Math.max(1, Math.floor(Math.sqrt((w * h) / target))); const out = [];
  const ignoreAlpha = $('ignoreAlpha').checked, ignoreWhite = $('ignoreWhite').checked, ignoreBlack = $('ignoreBlack').checked;
  for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x += stride) {
    const i = (y * w + x) * 4; const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (ignoreAlpha && a < 32) continue; if (ignoreWhite && r > 246 && g > 246 && b > 246) continue; if (ignoreBlack && r < 8 && g < 8 && b < 8) continue;
    out.push({ r, g, b, a, hsv: rgbToHsv(r, g, b), hsl: rgbToHsl(r, g, b), oklch: rgbToOklch(r, g, b), x, y });
  }
  state.imageInfo = { w: img.naturalWidth, h: img.naturalHeight, sampled: out.length }; return out;
}

function buildBinsAndRender() {
  if (!state.points.length) return; const step = parseInt($('binRange').value, 10); const map = new Map();
  for (const p of state.points) { const key = `${Math.floor(p.r / step)},${Math.floor(p.g / step)},${Math.floor(p.b / step)}`; let b = map.get(key); if (!b) map.set(key, b = { r: 0, g: 0, b: 0, count: 0 }); b.r += p.r; b.g += p.g; b.b += p.b; b.count++; }
  const bins = [...map.values()].map((b) => { const n = b.count; const r = Math.round(b.r / n), g = Math.round(b.g / n), bl = Math.round(b.b / n); return { r, g, b: bl, count: n, hsv: rgbToHsv(r, g, bl), hsl: rgbToHsl(r, g, bl), oklch: rgbToOklch(r, g, bl), hex: rgbToHex(r, g, bl) }; }).sort((a, b) => b.count - a.count);
  state.bins = bins.slice(0, parseInt($('densityRange').value, 10)); state.palette = makePalette(bins, 7); state.metrics = calculateMetrics(state.points); rebuildPointCoords(); updateUI(); resizeAll(); $('cloudEmpty').style.display = 'none'; $('svEmpty').style.display = 'none'; gizmoCanvas.style.display = 'block';
}

function makePalette(bins, max) {
  const selected = []; const total = state.points.length || 1;
  for (const b of bins) { let far = true; for (const s of selected) { if (colorDistanceOklch(b.oklch, s.oklch) < 0.085) { far = false; break; } } if (far) selected.push(b); if (selected.length >= max) break; }
  return selected.map((x) => ({ ...x, percentage: x.count / total }));
}

function colorDistanceOklch(a, b) {
  const dh = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h)) / 360;
  return Math.hypot((a.l - b.l) * 0.8, (a.c - b.c) * 1.5, dh * 0.45);
}

function calculateMetrics(points) {
  const n = points.length || 1; let warm = 0, cool = 0, neutral = 0, sumWeight = 0, sumL = 0, sumC = 0, sumS = 0, sx = 0, sy = 0, gray = 0, highChroma = 0, dark = 0, bright = 0; const Ls = [];
  for (const p of points) { const h = p.oklch.h, c = p.oklch.c, l = p.oklch.l, cw = smoothstep(0.025, 0.12, c), weight = 0.2 + cw; if (c < 0.035 || p.hsv.s < 0.12) neutral += 1; else if (isWarmHue(h)) warm += weight; else cool += weight; sumWeight += weight; sumL += l; sumC += c; sumS += p.hsv.s; sx += Math.cos(h * Math.PI / 180) * weight * cw; sy += Math.sin(h * Math.PI / 180) * weight * cw; Ls.push(l); if (c < 0.045) gray++; if (c > 0.14) highChroma++; if (l < 0.32) dark++; if (l > 0.78) bright++; }
  Ls.sort((a, b) => a - b); const p10 = Ls[Math.floor(n * 0.1)] || 0, p90 = Ls[Math.floor(n * 0.9)] || 0, chroma = sumC / n, light = sumL / n, hueConcentration = Math.min(1, Math.hypot(sx, sy) / Math.max(0.0001, sumWeight));
  const meanHue = (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360, warmRatio = warm / Math.max(0.0001, warm + cool), contrast = p90 - p10;
  const temperature = warmRatio > 0.7 ? '明显偏暖' : warmRatio > 0.58 ? '稍偏暖' : warmRatio < 0.3 ? '明显偏冷' : warmRatio < 0.42 ? '稍偏冷' : '冷暖平衡';
  const saturation = chroma > 0.13 || highChroma / n > 0.28 ? '高饱和' : chroma < 0.055 || gray / n > 0.55 ? '低饱和' : '中等饱和';
  const brightness = light > 0.72 ? '高明度' : light < 0.38 ? '低明度' : light < 0.48 ? '中低明度' : light > 0.62 ? '中高明度' : '中明度';
  const contrastName = contrast > 0.55 ? '高对比' : contrast < 0.24 ? '低对比' : '中等对比', hueName = hueConcentration > 0.75 ? '色相高度统一' : hueConcentration > 0.5 ? '色相较集中' : hueConcentration > 0.25 ? '色相较丰富' : '多色相复杂', dominantHueName = hueNameFromDegree(meanHue);
  const tags = [temperature, saturation, brightness, contrastName, hueName, dominantHueName + '倾向']; if (gray / n > 0.5) tags.push('灰调'); if (dark / n > 0.35) tags.push('暗部较多'); if (bright / n > 0.35) tags.push('亮部较多'); if (chroma < 0.06 && light > 0.58) tags.push('淡雅'); if (chroma < 0.06 && light < 0.48) tags.push('沉稳');
  return { n, warm, cool, neutral, warmRatio, avgL: light, avgC: chroma, avgS: sumS / n, contrast, hueConcentration, meanHue, grayRatio: gray / n, highChromaRatio: highChroma / n, darkRatio: dark / n, brightRatio: bright / n, temperature, saturation, brightness, contrastName, hueName, dominantHueName, tags };
}

function isWarmHue(h) { return h >= 330 || h <= 90; }

function smoothstep(edge0, edge1, x) { const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0))); return t * t * (3 - 2 * t); }

function describeMood(m) {
  if (m.saturation === '低饱和' && m.avgL < 0.48) return '克制、沉稳、灰调';
  if (m.temperature.includes('冷') && m.saturation !== '高饱和') return '冷静、清爽、理性';
  if (m.temperature.includes('暖') && m.avgL > 0.55) return '温暖、明快、亲和';
  if (m.saturation === '高饱和') return '鲜明、活跃、强烈';
  return '平衡、自然、稳定';
}

function rebuildPointCoords() {
  for (const p of state.bins) {
    if (state.space === 'rgb') { p.rawX = p.r / 255; p.rawY = p.g / 255; p.rawZ = p.b / 255; p.x3 = p.rawX - 0.5; p.y3 = p.rawY - 0.5; p.z3 = p.rawZ - 0.5; }
    else if (state.space === 'hsv') { const a = p.hsv.h * Math.PI / 180, radius = p.hsv.s; p.x3 = Math.cos(a) * radius; p.y3 = (p.hsv.v - 0.5) * 2; p.z3 = Math.sin(a) * radius; }
    else if (state.space === 'hsl') { const a = p.hsl.h * Math.PI / 180, radius = p.hsl.s; p.x3 = Math.cos(a) * radius; p.y3 = (p.hsl.l - 0.5) * 2; p.z3 = Math.sin(a) * radius; }
    else { const a = p.oklch.h * Math.PI / 180, radius = Math.min(1.15, p.oklch.c / 0.19); p.x3 = Math.cos(a) * radius; p.y3 = (p.oklch.l - 0.5) * 2; p.z3 = Math.sin(a) * radius; }
  }
}
