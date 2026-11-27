// SPDX-License-Identifier: GPL-3.0-or-later
const GIZMO_NODES = [
  { id: 'posX', vector: [1, 0, 0], fill: '#ff4d4d', label: 'X', labelColor: '#05070b' },
  { id: 'negX', vector: [-1, 0, 0], fill: '#a93434', label: '', labelColor: '#05070b' },
  { id: 'posY', vector: [0, 1, 0], fill: '#6cff5a', label: 'Y', labelColor: '#05070b' },
  { id: 'negY', vector: [0, -1, 0], fill: '#3b9b35', label: '', labelColor: '#05070b' },
  { id: 'posZ', vector: [0, 0, 1], fill: '#4f73ff', label: 'Z', labelColor: '#05070b' },
  { id: 'negZ', vector: [0, 0, -1], fill: '#253f9d', label: '', labelColor: '#05070b' }
];

const cloudCanvas = $('cloudCanvas'), svCanvas = $('svCanvas'), gizmoCanvas = $('gizmoCanvas');
const cloudCtx = cloudCanvas.getContext('2d'), svCtx = svCanvas.getContext('2d'), gizmoCtx = gizmoCanvas.getContext('2d');

function resizeCanvas(canvas) {
  const r = canvas.parentElement.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.floor(r.width * dpr)), h = Math.max(1, Math.floor(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

function resizeFixedCanvas(canvas) {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

function resizeAll() { resizeCanvas(cloudCanvas); resizeCanvas(svCanvas); resizeFixedCanvas(gizmoCanvas); drawCloud(); drawSV(); }

function rotateVector(x, y, z) {
  const cx = Math.cos(state.rotX), sx = Math.sin(state.rotX), cy = Math.cos(state.rotY), sy = Math.sin(state.rotY);
  const y1 = y * cx - z * sx, z1 = y * sx + z * cx, x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
  return { x: x2, y: y1, z: z2 };
}

function projectRaw(x, y, z, w, h) {
  const r = rotateVector(x, y, z), scale = Math.min(w, h) * 0.31 * state.zoom, persp = state.projection === 'orthographic' ? 1 : 1 / (1.8 - r.z * 0.28);
  return { sx: w / 2 + r.x * scale * persp, sy: h / 2 - r.y * scale * persp, z: r.z, persp };
}

function projectPoint(p, w, h) { return projectRaw(p.x3, p.y3, p.z3, w, h); }

function drawCloud() {
  resizeCanvas(cloudCanvas); const ctx = cloudCtx, w = cloudCanvas.width, h = cloudCanvas.height; ctx.clearRect(0, 0, w, h);
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.38, 0, w * 0.5, h * 0.38, Math.max(w, h) * 0.7); grad.addColorStop(0, 'rgba(124,92,255,.10)'); grad.addColorStop(1, 'rgba(5,7,12,.05)'); ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  if (state.showGrid) drawGrid(ctx, w, h);
  if (!state.bins.length) { gizmoCanvas.style.display = 'none'; return; }
  gizmoCanvas.style.display = 'block';
  const maxCount = Math.max(...state.bins.map((p) => p.count));
  const projected = state.bins.map((p) => ({ p, pr: projectPoint(p, w, h) })).sort((a, b) => a.pr.z - b.pr.z);
  for (const { p, pr } of projected) {
    const freq = Math.log(1 + p.count) / Math.log(1 + maxCount), size = (1.3 + freq * 6.5) * pr.persp * (window.devicePixelRatio || 1);
    ctx.globalAlpha = 0.30 + freq * 0.62; ctx.fillStyle = p.hex; ctx.beginPath(); ctx.arc(pr.sx, pr.sy, size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1; drawAxes(ctx, w, h); drawGizmo();
}

function drawGrid(ctx, w, h) {
  if (state.space === 'rgb') { drawRgbCube(ctx, w, h); return; }
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = 1 * (window.devicePixelRatio || 1);
  for (const y of [-1, -0.5, 0, 0.5, 1]) { const pts = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2; pts.push({ x3: Math.cos(a), y3: y, z3: Math.sin(a) }); } path3(ctx, pts, w, h); }
  for (const r of [0.35, 0.7, 1.05]) { const pts = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2; pts.push({ x3: Math.cos(a) * r, y3: -1, z3: Math.sin(a) * r }); } path3(ctx, pts, w, h); }
  ctx.restore();
}

function path3(ctx, pts, w, h) {
  ctx.beginPath();
  pts.forEach((p, i) => { const pr = projectPoint(p, w, h); i ? ctx.lineTo(pr.sx, pr.sy) : ctx.moveTo(pr.sx, pr.sy); });
  ctx.stroke();
}

function drawRgbCube(ctx, w, h) {
  const v = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5]];
  const edges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  ctx.save(); ctx.lineWidth = 1.4 * (window.devicePixelRatio || 1);
  for (const e of edges) { const a = v[e[0]], b = v[e[1]], pa = projectRaw(a[0], a[1], a[2], w, h), pb = projectRaw(b[0], b[1], b[2], w, h); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke(); }
  const labels = [['000', 0, '#10131c'], ['R', 1, '#ff4d4d'], ['G', 2, '#6cff5a'], ['Y', 3, '#ffef63'], ['B', 4, '#4f73ff'], ['M', 5, '#ff65d8'], ['C', 6, '#5ff3ff'], ['FFF', 7, '#f5f7ff']];
  ctx.font = `${11 * (window.devicePixelRatio || 1)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [t, i, c] of labels) { const p = projectRaw(v[i][0], v[i][1], v[i][2], w, h); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p.sx, p.sy, 4 * (window.devicePixelRatio || 1), 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.68)'; ctx.fillText(t, p.sx, p.sy - 11 * (window.devicePixelRatio || 1)); }
  ctx.restore();
}

function drawAxes(ctx, w, h) {
  const axis = [[[-1.1, 0, 0], [1.1, 0, 0]], [[0, -1.1, 0], [0, 1.1, 0]], [[0, 0, -1.1], [0, 0, 1.1]]];
  ctx.save(); ctx.lineWidth = 1.5 * (window.devicePixelRatio || 1);
  const colors = ['rgba(255,77,77,.55)', 'rgba(108,255,90,.55)', 'rgba(79,115,255,.55)'];
  axis.forEach((a, i) => { ctx.strokeStyle = colors[i]; ctx.beginPath(); const p0 = projectRaw(...a[0], w, h), p1 = projectRaw(...a[1], w, h); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke(); });
  const labels = axisLabels(state.space), ends = [{ x3: 1.18, y3: 0, z3: 0, t: labels[0] }, { x3: 0, y3: 1.18, z3: 0, t: labels[1] }, { x3: 0, y3: 0, z3: 1.18, t: labels[2] }];
  ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = `${12 * (window.devicePixelRatio || 1)}px system-ui`;
  for (const e of ends) { const pr = projectPoint(e, w, h); ctx.fillText(e.t, pr.sx + 5, pr.sy - 5); }
  ctx.restore();
}

function drawGizmo() {
  resizeFixedCanvas(gizmoCanvas);
  const ctx = gizmoCtx, w = gizmoCanvas.width, h = gizmoCanvas.height, dpr = window.devicePixelRatio || 1, cx = w / 2, cy = h / 2, radius = Math.min(w, h) * 0.43, nodeRadius = Math.max(6 * dpr, Math.min(w, h) * 0.09);
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius * 1.05); bg.addColorStop(0, 'rgba(2,4,8,.20)'); bg.addColorStop(1, 'rgba(2,4,8,.95)'); ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
  if (!state.bins.length) { gizmoCanvas.style.display = 'none'; return; }
  gizmoCanvas.style.display = 'block';
  const nodes = GIZMO_NODES.map((node) => { const r = rotateVector(node.vector[0], node.vector[1], node.vector[2]); return { ...node, x: cx + r.x * radius * 0.64, y: cy - r.y * radius * 0.64, depth: r.z }; }).sort((a, b) => a.depth - b.depth);
  state.gizmoTargets = [];
  for (const n of nodes) { const alpha = 0.18 + (n.depth + 1) * 0.18; ctx.strokeStyle = n.id.includes('X') ? `rgba(255,77,77,${alpha})` : n.id.includes('Y') ? `rgba(108,255,90,${alpha})` : `rgba(79,115,255,${alpha})`; ctx.lineWidth = 2.4 * dpr; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(n.x, n.y); ctx.stroke(); }
  for (const n of nodes) {
    const currentR = nodeRadius * (0.72 + (n.depth + 1) * 0.14);
    ctx.save(); ctx.shadowBlur = 12 * dpr; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.fillStyle = n.fill; ctx.beginPath(); ctx.arc(n.x, n.y, currentR, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 2 * dpr; ctx.strokeStyle = 'rgba(0,0,0,.16)'; ctx.stroke(); ctx.restore();
    if (n.label) { ctx.fillStyle = n.labelColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${11 * dpr}px system-ui, sans-serif`; ctx.fillText(n.label, n.x, n.y + 1 * dpr); }
    state.gizmoTargets.push({ id: n.id, x: n.x, y: n.y, r: currentR });
  }
}

function drawSV() {
  resizeCanvas(svCanvas); const ctx = svCtx, w = svCanvas.width, h = svCanvas.height; ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(7,8,13,.6)'; ctx.fillRect(0, 0, w, h);
  if (!state.points.length) return;
  const pad = 34 * (window.devicePixelRatio || 1), gw = w - pad * 1.7, gh = h - pad * 1.45, ox = pad, oy = pad * 0.55;
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.strokeRect(ox, oy, gw, gh); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `${12 * (window.devicePixelRatio || 1)}px system-ui`;
  ctx.fillText('V 高', ox, oy - 8); ctx.fillText('S 高', ox + gw - 24 * (window.devicePixelRatio || 1), oy + gh + 24 * (window.devicePixelRatio || 1));
  if (state.svHeat) {
    const cols = 64, rows = 42, grid = Array.from({ length: cols * rows }, () => ({ n: 0, r: 0, g: 0, b: 0 }));
    for (const p of state.points) { const cx = Math.min(cols - 1, Math.floor(p.hsv.s * cols)), cy = Math.min(rows - 1, Math.floor((1 - p.hsv.v) * rows)), cell = grid[cy * cols + cx]; cell.n++; cell.r += p.r; cell.g += p.g; cell.b += p.b; }
    const mx = Math.max(1, ...grid.map((c) => c.n));
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = grid[y * cols + x]; if (!c.n) continue; ctx.globalAlpha = Math.min(0.95, 0.12 + Math.log(1 + c.n) / Math.log(1 + mx)); ctx.fillStyle = `rgb(${Math.round(c.r / c.n)},${Math.round(c.g / c.n)},${Math.round(c.b / c.n)})`; ctx.fillRect(ox + x * gw / cols, oy + y * gh / rows, Math.ceil(gw / cols) + 1, Math.ceil(gh / rows) + 1); }
    ctx.globalAlpha = 1;
  } else {
    const step = Math.max(1, Math.floor(state.points.length / 9000));
    for (let i = 0; i < state.points.length; i += step) { const p = state.points[i], x = ox + p.hsv.s * gw, y = oy + (1 - p.hsv.v) * gh; ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},.58)`; ctx.fillRect(x, y, 1.6 * (window.devicePixelRatio || 1), 1.6 * (window.devicePixelRatio || 1)); }
  }
}

function pickGizmoNode(e) {
  const rect = gizmoCanvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, x = (e.clientX - rect.left) * dpr, y = (e.clientY - rect.top) * dpr;
  let found = null, best = Infinity;
  for (const node of state.gizmoTargets) { const d = Math.hypot(node.x - x, node.y - y); if (d <= node.r + 4 * dpr && d < best) { found = node; best = d; } }
  return found;
}

function viewLabel(id) {
  return ({ posX: '+X', negX: '-X', posY: '+Y', negY: '-Y', posZ: '+Z', negZ: '-Z' })[id] || id;
}

function lockOrthoView(id) {
  if (id === 'posX') { state.rotX = 0; state.rotY = -Math.PI / 2; }
  else if (id === 'negX') { state.rotX = 0; state.rotY = Math.PI / 2; }
  else if (id === 'posY') { state.rotX = Math.PI / 2; state.rotY = 0; }
  else if (id === 'negY') { state.rotX = -Math.PI / 2; state.rotY = 0; }
  else if (id === 'posZ') { state.rotX = 0; state.rotY = 0; }
  else if (id === 'negZ') { state.rotX = 0; state.rotY = Math.PI; }
  state.projection = 'orthographic'; updateProjectionButton(); drawCloud(); setStatus(`已锁定 ${viewLabel(id)} 正交视角`, 'ready');
}
