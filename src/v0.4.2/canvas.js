// SPDX-License-Identifier: GPL-3.0-or-later
const cloudCtx = dom.cloudCanvas.getContext('2d'), plotCtx = dom.plotCanvas.getContext('2d'), gizmoCtx = dom.gizmoCanvas.getContext('2d');

function resizeCanvas(canvas) {
  const r = canvas.parentElement.getBoundingClientRect(), d = DPR();
  canvas.width = Math.max(1, Math.floor(r.width * d));
  canvas.height = Math.max(1, Math.floor(r.height * d));
}

function resizeGizmo() {
  const r = dom.gizmoCanvas.getBoundingClientRect(), d = DPR();
  dom.gizmoCanvas.width = Math.round(r.width * d);
  dom.gizmoCanvas.height = Math.round(r.height * d);
}

function rotate(x, y, z) {
  const cx = Math.cos(state.view.rotX), sx = Math.sin(state.view.rotX), cy = Math.cos(state.view.rotY), sy = Math.sin(state.view.rotY);
  const y1 = y * cx - z * sx, z1 = y * sx + z * cx, x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
  return { x: x2, y: y1, z: z2 };
}

function project(x, y, z, w, h) {
  const r = rotate(x, y, z), scale = Math.min(w, h) * 0.31 * state.view.zoom, p = state.view.projection === 'orthographic' ? 1 : 1 / (1.8 - r.z * 0.28);
  return { sx: w / 2 + r.x * scale * p, sy: h / 2 - r.y * scale * p, z: r.z, p };
}

function renderCloud() {
  resizeCanvas(dom.cloudCanvas);
  const ctx = cloudCtx, w = dom.cloudCanvas.width, h = dom.cloudCanvas.height, data = getRenderData(), bins = data.bins;
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.38, 0, w * 0.5, h * 0.38, Math.max(w, h) * 0.7);
  grad.addColorStop(0, 'rgba(124,92,255,.10)'); grad.addColorStop(1, 'rgba(5,7,12,.05)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  if (state.view.showGrid) drawGrid(ctx, w, h);
  if (!bins.length) { dom.cloudEmpty.style.display = 'flex'; dom.gizmoCanvas.style.display = 'none'; return; }
  dom.cloudEmpty.style.display = 'none'; dom.gizmoCanvas.style.display = 'block';
  const mx = Math.max(...bins.map((b) => b.count));
  bins.map((b) => ({ b, pr: project(b.x3, b.y3, b.z3, w, h) })).sort((a, b) => a.pr.z - b.pr.z).forEach(({ b, pr }) => {
    const f = Math.log(1 + b.count) / Math.log(1 + mx), s = (1.2 + f * 6.5) * pr.p;
    ctx.globalAlpha = 0.28 + f * 0.62;
    ctx.fillStyle = data.mode === 'compare' ? (b.groupColor || b.hex) : b.hex;
    ctx.beginPath(); ctx.arc(pr.sx, pr.sy, s * DPR(), 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1; drawAxes(ctx, w, h); drawGizmo();
}

function drawGrid(ctx, w, h) {
  if (state.space === 'rgb') { drawCube(ctx, w, h); return; }
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = DPR();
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
  ctx.save(); ctx.font = `${12 * DPR()}px system-ui`;
  for (const e of ends) {
    const p0 = project(0, 0, 0, w, h), p = project(e[0], e[1], e[2], w, h);
    ctx.strokeStyle = e[4]; ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p.sx, p.sy); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.fillText(e[3], p.sx + 5 * DPR(), p.sy - 5 * DPR());
  }
  ctx.restore();
}

function drawGizmo() {
  resizeGizmo();
  const ctx = gizmoCtx, w = dom.gizmoCanvas.width, h = dom.gizmoCanvas.height, d = DPR(), cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.42, rr = Math.max(6 * d, Math.min(w, h) * 0.09);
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
    if (n.l) { ctx.fillStyle = '#05070b'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${11 * d}px system-ui`; ctx.fillText(n.l, n.x, n.y + d); }
    state.gizmoTargets.push({ id: n.id, x: n.x, y: n.y, r });
  }
}

function renderPlot() {
  resizeCanvas(dom.plotCanvas);
  const ctx = plotCtx, w = dom.plotCanvas.width, h = dom.plotCanvas.height, d = DPR(), data = getRenderData(), pts = data.samples;
  ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(7,8,13,.6)'; ctx.fillRect(0, 0, w, h);
  if (!pts.length) { dom.plotEmpty.style.display = 'flex'; return; }
  dom.plotEmpty.style.display = 'none';
  const pad = 34 * d, gw = w - pad * 1.7, gh = h - pad * 1.45, ox = pad, oy = pad * 0.55;
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.strokeRect(ox, oy, gw, gh);
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `${12 * d}px system-ui`;
  ctx.fillText(state.plot2d === 'lc' ? 'L 高' : 'V 高', ox, oy - 8);
  ctx.fillText(state.plot2d === 'lc' ? 'C 高' : 'S 高', ox + gw - 24 * d, oy + gh + 24 * d);
  const get = (p) => state.plot2d === 'lc' ? { x: Math.min(1, p.oklch.c / 0.22), y: 1 - p.oklch.l } : { x: p.hsv.s, y: 1 - p.hsv.v };
  if (state.heat) {
    const cols = 64, rows = 42, grid = Array.from({ length: cols * rows }, () => ({ n: 0, r: 0, g: 0, b: 0 }));
    for (const p of pts) { const q = get(p), cx = Math.min(cols - 1, Math.max(0, Math.floor(q.x * cols))), cy = Math.min(rows - 1, Math.max(0, Math.floor(q.y * rows))), c = grid[cy * cols + cx]; c.n++; c.r += p.r; c.g += p.g; c.b += p.b; }
    const mx = Math.max(1, ...grid.map((c) => c.n));
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const c = grid[y * cols + x]; if (!c.n) continue;
      ctx.globalAlpha = Math.min(0.95, 0.12 + Math.log(1 + c.n) / Math.log(1 + mx));
      ctx.fillStyle = `rgb(${Math.round(c.r / c.n)},${Math.round(c.g / c.n)},${Math.round(c.b / c.n)})`;
      ctx.fillRect(ox + x * gw / cols, oy + y * gh / rows, Math.ceil(gw / cols) + 1, Math.ceil(gh / rows) + 1);
    }
    ctx.globalAlpha = 1;
  } else {
    const step = Math.max(1, Math.floor(pts.length / 9000));
    for (let i = 0; i < pts.length; i += step) { const p = pts[i], q = get(p); ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},.58)`; ctx.fillRect(ox + q.x * gw, oy + q.y * gh, 1.6 * d, 1.6 * d); }
  }
}

function pickGizmo(e) {
  const r = dom.gizmoCanvas.getBoundingClientRect(), d = DPR(), x = (e.clientX - r.left) * d, y = (e.clientY - r.top) * d;
  return state.gizmoTargets.find((n) => Math.hypot(n.x - x, n.y - y) <= n.r + 4 * d);
}

function lockView(id) {
  if (id === 'posX') { state.view.rotX = 0; state.view.rotY = -Math.PI / 2; }
  else if (id === 'negX') { state.view.rotX = 0; state.view.rotY = Math.PI / 2; }
  else if (id === 'posY') { state.view.rotX = Math.PI / 2; state.view.rotY = 0; }
  else if (id === 'negY') { state.view.rotX = -Math.PI / 2; state.view.rotY = 0; }
  else if (id === 'posZ') { state.view.rotX = 0; state.view.rotY = 0; }
  else if (id === 'negZ') { state.view.rotX = 0; state.view.rotY = Math.PI; }
  state.view.projection = 'orthographic'; dom.toggleProj.textContent = '投影：正交'; renderCloud();
}
