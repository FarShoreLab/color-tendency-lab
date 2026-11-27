// SPDX-License-Identifier: GPL-3.0-or-later
const fileInput = $('fileInput'), uploadBtn = $('uploadBtn'), dropzone = $('dropzone'), preview = $('preview');
const tooltip = $('tooltip');

uploadBtn.onclick = () => fileInput.click();
fileInput.onchange = (e) => handleFile(e.target.files[0]);
['dragenter', 'dragover'].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); }));
['dragleave', 'drop'].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); }));
dropzone.addEventListener('drop', (e) => handleFile(e.dataTransfer.files[0]));
document.addEventListener('paste', (e) => { const item = [...e.clipboardData.items].find((x) => x.type.startsWith('image/')); if (item) handleFile(item.getAsFile()); });

$('spaceTabs').addEventListener('click', (e) => {
  if (!e.target.dataset.space) return;
  state.space = e.target.dataset.space;
  [...$('spaceTabs').children].forEach((b) => b.classList.toggle('active', b.dataset.space === state.space));
  $('cloudTitle').textContent = spaceTitle(state.space) + ' 色彩空间云图';
  rebuildPointCoords(); drawCloud();
});

$('sampleMode').addEventListener('click', (e) => {
  if (!e.target.dataset.mode) return;
  state.sampleMode = e.target.dataset.mode;
  [...$('sampleMode').children].forEach((b) => b.classList.toggle('active', b.dataset.mode === state.sampleMode));
  if (state.image) analyzeCurrentImage();
});

$('densityRange').oninput = (e) => { $('densityText').textContent = e.target.value; if (state.image) buildBinsAndRender(); };
$('binRange').oninput = (e) => { $('binText').textContent = e.target.value; if (state.image) buildBinsAndRender(); };
['ignoreAlpha', 'ignoreWhite', 'ignoreBlack'].forEach((id) => { $(id).onchange = () => state.image && analyzeCurrentImage(); });
$('resetViewBtn').onclick = resetView;
$('toggleGridBtn').onclick = () => { state.showGrid = !state.showGrid; $('toggleGridBtn').textContent = '网格：' + (state.showGrid ? '开' : '关'); drawCloud(); };
$('toggleAutoBtn').onclick = () => { state.autoRotate = !state.autoRotate; $('toggleAutoBtn').textContent = '自动旋转：' + (state.autoRotate ? '开' : '关'); };
$('svModeBtn').onclick = () => { state.svHeat = !state.svHeat; $('svModeBtn').textContent = '模式：' + (state.svHeat ? '热力' : '散点'); drawSV(); };
$('copyReportBtn').onclick = async () => { if (!state.reportText) return; await navigator.clipboard.writeText(state.reportText); setStatus('已复制分析结论', 'ready'); };
$('toggleProjectionBtn').onclick = () => { state.projection = state.projection === 'perspective' ? 'orthographic' : 'perspective'; updateProjectionButton(); drawCloud(); };

function updateProjectionButton() {
  const btn = $('toggleProjectionBtn');
  if (btn) btn.textContent = '投影：' + (state.projection === 'orthographic' ? '正交' : '透视');
}

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  state.fileName = file.name || 'clipboard-image';
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { state.image = img; preview.src = url; dropzone.classList.add('has-image'); uploadBtn.textContent = '更换图片'; analyzeCurrentImage(); };
  img.src = url;
}

function setStatus(text, type = '') {
  $('statusText').textContent = text;
  $('statusDot').className = 'dot ' + type;
}

function analyzeCurrentImage() {
  setStatus('正在采样与转换色彩...', 'busy');
  setTimeout(() => { const samples = extractSamples(state.image); state.points = samples; buildBinsAndRender(); setStatus('分析完成', 'ready'); }, 20);
}

function updateUI() {
  const m = state.metrics, ii = state.imageInfo;
  $('imageInfo').innerHTML = `<span>状态</span><span>已完成</span><span>文件</span><span title="${escapeHtml(state.fileName)}">${escapeHtml(shorten(state.fileName, 18))}</span><span>尺寸</span><span>${ii.w} × ${ii.h}</span><span>采样像素</span><span>${formatNum(ii.sampled)}</span><span>聚合颜色</span><span>${formatNum(state.bins.length)}</span><span>主色相</span><span>${Math.round(m.meanHue)}° ${m.dominantHueName}</span>`;
  const tempClass = m.warmRatio >= 0.58 ? 'warm' : m.warmRatio <= 0.42 ? 'cool' : '';
  $('summaryMain').innerHTML = `<span class="${tempClass}">${m.temperature}</span> · ${m.saturation} · ${m.brightness}`;
  const summary = `这张图片整体呈现${m.temperature}、${m.saturation}、${m.brightness}的色彩倾向。主色相集中在${m.dominantHueName}附近，${m.hueName}，明暗关系为${m.contrastName}，整体观感偏${describeMood(m)}。`;
  $('summaryCopy').textContent = summary;
  state.reportText = `综合色彩倾向：${m.temperature} · ${m.saturation} · ${m.brightness}\n${summary}\n\n平均明度：${m.avgL.toFixed(3)}\n平均彩度：${m.avgC.toFixed(3)}\n色相集中度：${m.hueConcentration.toFixed(3)}\n冷暖比例：冷 ${Math.round((1 - m.warmRatio) * 100)}% / 暖 ${Math.round(m.warmRatio * 100)}%`;
  $('palette').innerHTML = state.palette.map((p) => `<div class="swatch-row" title="点击复制 ${p.hex}" onclick="navigator.clipboard.writeText('${p.hex}')"><div class="swatch" style="background:${p.hex}"></div><div><b>${p.hex}</b><small>RGB ${p.r}, ${p.g}, ${p.b}</small></div><div class="pct">${(p.percentage * 100).toFixed(1)}%</div></div>`).join('');
  $('temperatureText').textContent = `冷 ${Math.round((1 - m.warmRatio) * 100)}% / 暖 ${Math.round(m.warmRatio * 100)}%`;
  $('temperatureMarker').style.marginLeft = `calc(${m.warmRatio * 100}% - 1.5px)`;
  $('chromaText').textContent = m.avgC.toFixed(3);
  $('chromaBar').style.width = `${Math.min(100, m.avgC / 0.18 * 100)}%`;
  $('lightText').textContent = m.avgL.toFixed(3);
  $('lightBar').style.width = `${m.avgL * 100}%`;
  $('contrastText').textContent = m.contrast.toFixed(3);
  $('contrastBar').style.width = `${Math.min(100, m.contrast / 0.7 * 100)}%`;
  $('hueText').textContent = m.hueConcentration.toFixed(3);
  $('hueBar').style.width = `${m.hueConcentration * 100}%`;
  $('tags').innerHTML = m.tags.map((t) => `<span class="tag">${t}</span>`).join('');
}

window.addEventListener('resize', resizeAll);
cloudCanvas.addEventListener('mousedown', (e) => { if (e.target !== cloudCanvas) return; state.dragging = true; state.lastX = e.clientX; state.lastY = e.clientY; });
window.addEventListener('mouseup', () => { state.dragging = false; });
window.addEventListener('mousemove', (e) => {
  if (state.gizmoDragging) return;
  if (state.dragging) { const dx = e.clientX - state.lastX, dy = e.clientY - state.lastY; state.rotY += dx * 0.008; state.rotX += dy * 0.008; state.lastX = e.clientX; state.lastY = e.clientY; drawCloud(); }
  else handleHover(e);
});
cloudCanvas.addEventListener('wheel', (e) => { e.preventDefault(); state.zoom *= e.deltaY > 0 ? 0.92 : 1.08; state.zoom = Math.max(0.45, Math.min(3.2, state.zoom)); drawCloud(); }, { passive: false });
cloudCanvas.addEventListener('dblclick', resetView);

gizmoCanvas.addEventListener('mousedown', (e) => { e.stopPropagation(); const hit = pickGizmoNode(e); state.gizmoDragging = true; state.gizmoClickCandidate = hit; state.gizmoStartX = e.clientX; state.gizmoStartY = e.clientY; state.gizmoLastX = e.clientX; state.gizmoLastY = e.clientY; state.gizmoMoved = false; });
window.addEventListener('mousemove', (e) => { if (!state.gizmoDragging) return; const total = Math.hypot(e.clientX - state.gizmoStartX, e.clientY - state.gizmoStartY); if (total > 4) state.gizmoMoved = true; const dx = e.clientX - state.gizmoLastX, dy = e.clientY - state.gizmoLastY; state.rotY += dx * 0.008; state.rotX += dy * 0.008; state.gizmoLastX = e.clientX; state.gizmoLastY = e.clientY; drawCloud(); });
window.addEventListener('mouseup', () => { if (!state.gizmoDragging) return; if (!state.gizmoMoved && state.gizmoClickCandidate) lockOrthoView(state.gizmoClickCandidate.id); state.gizmoDragging = false; state.gizmoClickCandidate = null; });
gizmoCanvas.addEventListener('click', (e) => e.stopPropagation());
gizmoCanvas.addEventListener('mousemove', (e) => { if (state.gizmoDragging) return; const hit = pickGizmoNode(e); gizmoCanvas.style.cursor = hit ? 'pointer' : 'grab'; gizmoCanvas.title = hit ? `锁定到 ${viewLabel(hit.id)} 正交视角` : '拖动旋转视角'; });

function handleHover(e) {
  if (!state.bins.length) return;
  const rect = cloudCanvas.getBoundingClientRect();
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) { tooltip.style.display = 'none'; return; }
  const dpr = window.devicePixelRatio || 1, mx = (e.clientX - rect.left) * dpr, my = (e.clientY - rect.top) * dpr;
  let best = null, bestD = Infinity;
  for (const p of state.bins.slice(0, 1500)) { const pr = projectPoint(p, cloudCanvas.width, cloudCanvas.height), d = Math.hypot(pr.sx - mx, pr.sy - my); if (d < bestD) { bestD = d; best = p; } }
  if (best && bestD < 14 * dpr) {
    tooltip.style.display = 'block'; tooltip.style.left = e.clientX + 14 + 'px'; tooltip.style.top = e.clientY + 14 + 'px';
    tooltip.innerHTML = `<div><span class="sw" style="background:${best.hex}"></span><b style="color:white">${best.hex}</b></div><div style="margin-top:8px">RGB：${best.r}, ${best.g}, ${best.b}</div><div>HSV：${Math.round(best.hsv.h)}°, ${Math.round(best.hsv.s * 100)}%, ${Math.round(best.hsv.v * 100)}%</div><div>OKLCH：${best.oklch.l.toFixed(3)}, ${best.oklch.c.toFixed(3)}, ${Math.round(best.oklch.h)}°</div><div>样本数：${best.count}</div>`;
  } else tooltip.style.display = 'none';
}

function resetView() { state.rotX = -0.62; state.rotY = 0.78; state.zoom = 1; state.projection = 'perspective'; updateProjectionButton(); drawCloud(); }

function animate() { if (state.autoRotate && state.bins.length && !state.dragging && !state.gizmoDragging) { state.rotY += 0.004; drawCloud(); } requestAnimationFrame(animate); }
animate();

updateProjectionButton(); resizeAll(); drawGizmo();
