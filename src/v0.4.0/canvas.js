// SPDX-License-Identifier: GPL-3.0-or-later
const cloudCtx = cloudCanvas.getContext('2d'), plotCtx = plotCanvas.getContext('2d'), gizmoCtx = gizmoCanvas.getContext('2d');

function resizeCanvas(canvas) {
  const r = canvas.parentElement.getBoundingClientRect(), D = dpr();
  canvas.width = Math.max(1, Math.floor(r.width * D));
  canvas.height = Math.max(1, Math.floor(r.height * D));
}

function resizeGizmo() {
  const r = gizmoCanvas.getBoundingClientRect(), D = dpr();
  gizmoCanvas.width = Math.round(r.width * D);
  gizmoCanvas.height = Math.round(r.height * D);
}

function rotate(x, y, z) {
  const cx = Math.cos(state.rotX), sx = Math.sin(state.rotX), cy = Math.cos(state.rotY), sy = Math.sin(state.rotY);
  const y1 = y * cx - z * sx, z1 = y * sx + z * cx, x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
  return { x: x2, y: y1, z: z2 };
}

function project(x, y, z, w, h) {
  const r = rotate(x, y, z), scale = Math.min(w, h) * 0.31 * state.zoom, p = state.projection === 'orthographic' ? 1 : 1 / (1.8 - r.z * 0.28);
  return { sx: w / 2 + r.x * scale * p, sy: h / 2 - r.y * scale * p, z: r.z, p };
}

function renderCloud() {
  resizeCanvas(cloudCanvas);
  const ctx = cloudCtx, w = cloudCanvas.width, h = cloudCanvas.height;
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.38, 0, w * 0.5, h * 0.38, Math.max(w, h) * 0.7);
  grad.addColorStop(0, 'rgba(124,92,255,.10)'); grad.addColorStop(1, 'rgba(5,7,12,.05)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  const bins = state.view === 'cloud' ? activeGroup().bins : state.allBins;
  if (state.showGrid) drawGrid(ctx, w, h);
  if (!bins.length) { cloudEmpty.style.display = 'flex'; gizmoCanvas.style.display = 'none'; return; }
  cloudEmpty.style.display = 'none'; gizmoCanvas.style.display = 'block';
  const mx = Math.max(...bins.map((b) => b.count));
  bins.map((b) => ({ b, pr: project(b.x3, b.y3, b.z3, w, h) })).sort((a, b) => a.pr.z - b.pr.z).forEach(({ b, pr }) => {
    const f = Math.log(1 + b.count) / Math.log(1 + mx), s = (1.2 + f * 6.5) * pr.p;
    ctx.globalAlpha = 0.28 + f * 0.62;
    ctx.fillStyle = state.view === 'compare' ? (b.groupColor || b.hex) : b.hex;
    ctx.beginPath(); ctx.arc(pr.sx, pr.sy, s * dpr(), 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1; drawAxes(ctx, w, h); drawGizmo();
}

function drawGrid(ctx, w, h) {
  if (state.space === 'rgb') { drawCube(ctx, w, h); return; }
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = dpr();
  for (const y of [-1, -0.5, 0, 0.5, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) { const a = i / 100 * Math.PI * 2, p = project(Math.cos(a), y, Math.sin(a), w, h); i ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy); }
    ctx.stroke();
  }
  ctx.restore();
}

function drawCube(ctx, w, h) {
  const v = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5]];
  const e = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.16)';
  for (const [a, b] of e) { const p = project(...v[a], w, h), q = project(...v[b], w, h); ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(q.sx, q.sy); ctx.stroke(); }
  ctx.restore();
}

function drawAxes(ctx, w, h) {
  const labels = axisLabels(state.space);
  const ends = [[1.18, 0, 0, labels[0], 'rgba(255,77,77,.65)'], [0, 1.18, 0, labels[1], 'rgba(108,255,90,.65)'], [0, 0, 1.18, labels[2], 'rgba(79,115,255,.65)']];
  ctx.save(); ctx.font = `${12 * dpr()}px system-ui`;
  for (const e of ends) {
    const p0 = project(0, 0, 0, w, h), p = project(e[0], e[1], e[2], w, h);
    ctx.strokeStyle = e[4]; ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p.sx, p.sy); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.fillText(e[3], p.sx + 5 * dpr(), p.sy - 5 * dpr());
  }
  ctx.restore();
}

function drawGizmo() {
  resizeGizmo();
  const ctx = gizmoCtx, w = gizmoCanvas.width, h = gizmoCanvas.height, D = dpr(), cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.42, rr = Math.max(6 * D, Math.min(w, h) * 0.09);
  ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(3,6,12,.9)'; ctx.beginPath(); ctx.arc(cx, cy, R * 1.1, 0, Math.PI * 2); ctx.fill();
  const nodes = [['posX', [1, 0, 0], '#ff4d4d', 'X'], ['negX', [-1, 0, 0], '#a93434', ''], ['posY', [0, 1, 0], '#6cff5a', 'Y'], ['negY', [0, -1, 0], '#3b9b35', ''], ['posZ', [0, 0, 1], '#4f73ff', 'Z'], ['negZ', [0, 0, -1], '#253f9d', '']].map((n) => {
    const r = rotate(...n[1]);
    return { id: n[0], x: cx + r.x * R * 0.64, y: cy - r.y * R * 0.64, z: r.z, c: n[2], l: n[3] };
  }).sort((a, b) => a.z - b.z);
  state.gizmoTargets = [];
  for (const n of nodes) {
    ctx.strokeStyle = n.id.includes('X') ? 'rgba(255,77,77,.45)' : n.id.includes('Y') ? 'rgba(108,255,90,.45)' : 'rgba(79,115,255,.45)';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(n.x, n.y); ctx.stroke();
  }
  for (const n of nodes) {
    const r = rr * (0.72 + (n.z + 1) * 0.14); ctx.fillStyle = n.c; ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
    if (n.l) { ctx.fillStyle = '#05070b'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${11 * D}px system-ui`; ctx.fillText(n.l, n.x, n.y + D); }
    state.gizmoTargets.push({ id: n.id, x: n.x, y: n.y, r });
  }
}

function renderPlot() {
  resizeCanvas(plotCanvas);
  const ctx = plotCtx, w = plotCanvas.width, h = plotCanvas.height, D = dpr();
  ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(7,8,13,.6)'; ctx.fillRect(0, 0, w, h);
  const pts = state.view === 'compare' ? state.allPoints : activeGroup().samples;
  if (!pts.length) { plotEmpty.style.display = 'flex'; return; }
  plotEmpty.style.display = 'none';
  const pad = 34 * D, gw = w - pad * 1.7, gh = h - pad * 1.45, ox = pad, oy = pad * 0.55;
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.strokeRect(ox, oy, gw, gh);
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `${12 * D}px system-ui`;
  ctx.fillText(state.plot2d === 'lc' ? 'L 高' : 'V 高', ox, oy - 8);
  ctx.fillText(state.plot2d === 'lc' ? 'C 高' : 'S 高', ox + gw - 24 * D, oy + gh + 24 * D);
  const get = (p) => state.plot2d === 'lc' ? { x: Math.min(1, p.oklch.c / 0.22), y: 1 - p.oklch.l } : { x: p.hsv.s, y: 1 - p.hsv.v };
  if (state.heat) {
    const cols = 64, rows = 42, grid = Array.from({ length: cols * rows }, () => ({ n: 0, r: 0, g: 0, b: 0 }));
    for (const p of pts) { const q = get(p), cx = Math.min(cols - 1, Math.max(0, (q.x * cols) | 0)), cy = Math.min(rows - 1, Math.max(0, (q.y * rows) | 0)), c = grid[cy * cols + cx]; c.n++; c.r += p.r; c.g += p.g; c.b += p.b; }
    const mx = Math.max(1, ...grid.map((c) => c.n));
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const c = grid[y * cols + x]; if (!c.n) continue;
      ctx.globalAlpha = Math.min(0.95, 0.12 + Math.log(1 + c.n) / Math.log(1 + mx));
      ctx.fillStyle = `rgb(${(c.r / c.n) | 0},${(c.g / c.n) | 0},${(c.b / c.n) | 0})`;
      ctx.fillRect(ox + x * gw / cols, oy + y * gh / rows, Math.ceil(gw / cols) + 1, Math.ceil(gh / rows) + 1);
    }
    ctx.globalAlpha = 1;
  } else {
    const step = Math.max(1, Math.floor(pts.length / 9000));
    for (let i = 0; i < pts.length; i += step) { const p = pts[i], q = get(p); ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},.58)`; ctx.fillRect(ox + q.x * gw, oy + q.y * gh, 1.6 * D, 1.6 * D); }
  }
}

function pickGizmo(e) {
  const r = gizmoCanvas.getBoundingClientRect(), D = dpr(), x = (e.clientX - r.left) * D, y = (e.clientY - r.top) * D;
  return state.gizmoTargets.find((n) => Math.hypot(n.x - x, n.y - y) <= n.r + 4 * D);
}

function lockView(id) {
  if (id === 'posX') { state.rotX = 0; state.rotY = -Math.PI / 2; }
  else if (id === 'negX') { state.rotX = 0; state.rotY = Math.PI / 2; }
  else if (id === 'posY') { state.rotX = Math.PI / 2; state.rotY = 0; }
  else if (id === 'negY') { state.rotX = -Math.PI / 2; state.rotY = 0; }
  else if (id === 'posZ') { state.rotX = 0; state.rotY = 0; }
  else if (id === 'negZ') { state.rotX = 0; state.rotY = Math.PI; }
  state.projection = 'orthographic'; toggleProj.textContent = '投影：正交'; renderCloud();
}
