// SPDX-License-Identifier: GPL-3.0-or-later
const tooltip = $('tooltip');

function setStatus(t, type = '') { statusText.textContent = t; statusDot.className = 'status-dot ' + type; }

newGroup('A 组');

function renderGroups() {
  groupList.innerHTML = state.groups.map((g) => `<div class="group ${g.id === state.activeGroupId ? 'active' : ''}" data-id="${g.id}"><div class="dotc" style="background:${g.color}"></div><div><b>${escapeHtml(g.name)}</b><small>${g.images.length} 张图 · ${g.bins.length} 色点</small><div class="thumbs">${g.images.slice(0, 6).map((im) => `<img class="thumb" src="${im.url}">`).join('')}</div></div><div class="group-actions"><button class="chip ${g.visible ? 'on' : ''}" data-act="vis" data-id="${g.id}">${g.visible ? '显示' : '隐藏'}</button><button class="chip ${state.baselineGroupId === g.id ? 'on' : ''}" data-act="base" data-id="${g.id}">基准</button></div></div>`).join('');
}

groupList.onclick = (e) => {
  const act = e.target.dataset.act, id = e.target.dataset.id || e.target.closest('.group')?.dataset.id;
  if (!id) return;
  if (act === 'vis') { const g = state.groups.find((x) => x.id === id); g.visible = !g.visible; }
  else if (act === 'base') { state.baselineGroupId = id; }
  else state.activeGroupId = id;
  renderGroups(); refreshMerged(); renderAll();
};

newGroupBtn.onclick = () => { const g = newGroup(); state.activeGroupId = g.id; renderGroups(); renderAll(); setStatus('已新建 ' + g.name, 'ready'); };
importBtn.onclick = () => fileInput.click();
fileInput.onchange = (e) => importFiles(e.target.files);
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
drop.addEventListener('drop', (e) => importFiles(e.dataTransfer.files));

async function importFiles(files) {
  const g = activeGroup(), list = [...files].filter((f) => f.type.startsWith('image/'));
  if (!list.length) return;
  setStatus(`正在导入 ${list.length} 张图片到 ${g.name}...`, 'busy');
  for (const f of list) {
    const url = URL.createObjectURL(f), img = await loadImg(url);
    g.images.push({ id: uid(), fileName: f.name, url, img, width: img.naturalWidth, height: img.naturalHeight });
  }
  g.dirty = true;
  await analyzeGroup(g);
  refreshMerged();
  renderAll();
  setStatus(`完成：${g.name} / ${g.images.length} 张图片`, 'ready');
}

function loadImg(url) { return new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.src = url; }); }

mergeWeight.onchange = () => { state.mergeWeight = mergeWeight.value; state.groups.forEach((g) => { g.dirty = true; }); reanalyzeAll(); };
sampleMode.onclick = (e) => {
  if (!e.target.dataset.mode) return;
  state.sampleMode = e.target.dataset.mode;
  [...sampleMode.children].forEach((b) => b.classList.toggle('active', b.dataset.mode === state.sampleMode));
  state.groups.forEach((g) => { g.dirty = true; });
  reanalyzeAll();
};
spaceTabs.onclick = (e) => {
  if (!e.target.dataset.space) return;
  state.space = e.target.dataset.space;
  [...spaceTabs.children].forEach((b) => b.classList.toggle('active', b.dataset.space === state.space));
  mapAllBins(); renderAll();
};

function renderAll() { renderGroups(); renderInfo(); renderCloud(); renderPlot(); renderRight(); }

function renderInfo() {
  const g = activeGroup(), vis = visibleGroups();
  projectInfo.innerHTML = `<span>当前组</span><span>${escapeHtml(g.name)}</span><span>图片数</span><span>${g.images.length}</span><span>可见组</span><span>${vis.length}</span><span>合并色点</span><span>${state.allBins.length}</span><span>背景规则</span><span>${state.bg.rules.length}</span>`;
  cloudTitle.textContent = (state.view === 'compare' ? '多组对比' : spaceTitle(state.space) + ' 合并色彩空间云图');
}

function renderRight() {
  const g = activeGroup(), m = state.view === 'compare' ? calcMetrics(state.allPoints) : g.metrics;
  if (!m) {
    summaryMain.textContent = '等待分析'; summaryCopy.textContent = '导入图片后生成结论。';
    palette.innerHTML = ''; metricBars.innerHTML = ''; tags.innerHTML = '<span class="tag">等待图片</span>'; return;
  }
  summaryMain.innerHTML = `<span class="${m.warmRatio >= 0.58 ? 'warm' : m.warmRatio <= 0.42 ? 'cool' : ''}">${m.temperature}</span> · ${m.saturation} · ${m.brightness}`;
  summaryCopy.textContent = `${state.view === 'compare' ? '所有可见组' : '当前组'}整体呈现${m.temperature}、${m.saturation}、${m.brightness}。主色相接近${m.dominant}，平均彩度 ${m.avgC.toFixed(3)}，平均明度 ${m.avgL.toFixed(3)}。`;
  const pal = state.view === 'compare' ? makePalette(state.allBins, 7, state.allPoints.length) : g.palette;
  palette.innerHTML = pal.map((p) => `<div class="swatch-row"><div class="swatch" style="background:${p.hex}"></div><div><b>${p.hex}</b><small>RGB ${p.r}, ${p.g}, ${p.b}</small></div><div class="pct">${(p.percentage * 100).toFixed(1)}%</div></div>`).join('');
  metricBars.innerHTML = bar('平均彩度', m.avgC, Math.min(1, m.avgC / 0.18)) + bar('平均明度', m.avgL, m.avgL) + bar('明暗对比', m.contrast, Math.min(1, m.contrast / 0.7)) + bar('暖色比例', m.warmRatio, m.warmRatio) + bar('色相集中', m.hueConc, m.hueConc);
  tags.innerHTML = m.tags.map((t) => `<span class="tag">${t}</span>`).join('');
  renderCompare();
}

function bar(name, val, pct) {
  return `<div class="metric"><div class="metric-head"><span>${name}</span><span>${typeof val === 'number' ? val.toFixed(3) : val}</span></div><div class="bar"><i style="width:${pct * 100}%"></i></div></div>`;
}

function renderCompare() {
  const gs = visibleGroups().filter((g) => g.metrics);
  if (gs.length < 2) { comparePanel.innerHTML = '至少两个可见组才能对比。'; return; }
  const base = state.groups.find((g) => g.id === state.baselineGroupId && g.metrics) || gs[0];
  comparePanel.innerHTML = `<table class="table"><tr><th>指标</th>${gs.map((g) => `<th>${escapeHtml(g.name)}</th>`).join('')}</tr>${['avgL', 'avgC', 'warmRatio', 'contrast', 'hueConc'].map((k) => `<tr><td>${({ avgL: '明度', avgC: '彩度', warmRatio: '暖色', contrast: '对比', hueConc: '集中' })[k]}</td>${gs.map((g) => `<td>${g.metrics[k].toFixed(3)}</td>`).join('')}</tr>`).join('')}</table><p class="sub tiny">基准组：${escapeHtml(base.name)}</p>`;
}

function renderRules() {
  rules.innerHTML = state.bg.rules.map((r) => `<div class="rule"><div class="sw" style="background:${r.hex}"></div><div><b class="tiny">${r.hex}</b><input type="range" min="2" max="80" value="${r.tol}" data-rule="${r.id}"></div><button class="mini" data-del="${r.id}">删除</button></div>`).join('');
}

rules.oninput = (e) => { const r = state.bg.rules.find((x) => x.id === e.target.dataset.rule); if (r) { r.tol = +e.target.value; markDirty(); } };
rules.onclick = (e) => { const id = e.target.dataset.del; if (id) { state.bg.rules = state.bg.rules.filter((r) => r.id !== id); renderRules(); markDirty(); } };
bgEnabled.onchange = () => { state.bg.enabled = bgEnabled.checked; markDirty(); };
bgEdgeOnly.onchange = () => { state.bg.edgeOnly = bgEdgeOnly.checked; markDirty(); };
addWhiteRule.onclick = () => addRule('#ffffff', 18);
addBlackRule.onclick = () => addRule('#050505', 18);
cornerRule.onclick = () => {
  const g = activeGroup(), im = g.images[0];
  if (!im) return setStatus('当前组没有图片，无法四角提取', '');
  const c = sampleCorner(im); addRule(rgbToHex(c.r, c.g, c.b), 18);
};

viewTabs.onclick = (e) => { if (!e.target.dataset.view) return; state.view = e.target.dataset.view; [...viewTabs.children].forEach((b) => b.classList.toggle('active', b.dataset.view === state.view)); renderAll(); };
densityRange.oninput = (e) => { densityText.textContent = e.target.value; state.groups.forEach((g) => { g.dirty = true; }); reanalyzeAll(); };
binRange.oninput = (e) => { binText.textContent = e.target.value; state.groups.forEach((g) => { g.dirty = true; }); reanalyzeAll(); };
toggleGrid.onclick = () => { state.showGrid = !state.showGrid; toggleGrid.textContent = '网格：' + (state.showGrid ? '开' : '关'); renderCloud(); };
toggleProj.onclick = () => { state.projection = state.projection === 'perspective' ? 'orthographic' : 'perspective'; toggleProj.textContent = '投影：' + (state.projection === 'orthographic' ? '正交' : '透视'); renderCloud(); };
plotSwitch.onclick = () => { state.plot2d = state.plot2d === 'sv' ? 'lc' : 'sv'; plotSwitch.textContent = '坐标：' + (state.plot2d === 'sv' ? 'SV' : 'LC'); plotTitle.textContent = state.plot2d === 'sv' ? 'HSV Saturation / Value 分布' : 'OKLCH Lightness / Chroma 分布'; renderPlot(); };
heatSwitch.onclick = () => { state.heat = !state.heat; heatSwitch.textContent = '模式：' + (state.heat ? '热力' : '散点'); renderPlot(); };
copyReportBtn.onclick = () => navigator.clipboard.writeText(summaryMain.textContent + '\n' + summaryCopy.textContent);
resetViewBtn.onclick = () => { state.rotX = -0.62; state.rotY = 0.78; state.zoom = 1; state.projection = 'perspective'; toggleProj.textContent = '投影：透视'; renderCloud(); };

window.onresize = () => renderAll();
cloudCanvas.onmousedown = (e) => { state.drag = true; state.lastX = e.clientX; state.lastY = e.clientY; };
window.onmouseup = () => { if (state.gizmoDrag && !state.gizmoMoved && state.gizmoHit) lockView(state.gizmoHit.id); state.drag = false; state.gizmoDrag = false; };
window.onmousemove = (e) => {
  if (state.drag || state.gizmoDrag) {
    const dx = e.clientX - state.lastX, dy = e.clientY - state.lastY; state.rotY += dx * 0.008; state.rotX += dy * 0.008; state.lastX = e.clientX; state.lastY = e.clientY;
    if (state.gizmoDrag && Math.hypot(e.clientX - state.gx, e.clientY - state.gy) > 4) state.gizmoMoved = true;
    renderCloud();
  } else hover(e);
};
cloudCanvas.onwheel = (e) => { e.preventDefault(); state.zoom *= e.deltaY > 0 ? 0.92 : 1.08; state.zoom = Math.max(0.45, Math.min(3.2, state.zoom)); renderCloud(); };
gizmoCanvas.onmousedown = (e) => { e.stopPropagation(); state.gizmoDrag = true; state.gizmoMoved = false; state.gx = state.lastX = e.clientX; state.gy = state.lastY = e.clientY; state.gizmoHit = pickGizmo(e); };

function hover(e) {
  const bins = state.view === 'compare' ? state.allBins : activeGroup().bins;
  if (!bins.length) return tooltip.style.display = 'none';
  const rect = cloudCanvas.getBoundingClientRect();
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return tooltip.style.display = 'none';
  const x = (e.clientX - rect.left) * dpr(), y = (e.clientY - rect.top) * dpr();
  let best = null, bd = 1e9;
  for (const b of bins.slice(0, 1200)) { const p = project(b.x3, b.y3, b.z3, cloudCanvas.width, cloudCanvas.height), dd = Math.hypot(p.sx - x, p.sy - y); if (dd < bd) { bd = dd; best = b; } }
  if (best && bd < 14 * dpr()) {
    tooltip.style.display = 'block'; tooltip.style.left = e.clientX + 14 + 'px'; tooltip.style.top = e.clientY + 14 + 'px';
    tooltip.innerHTML = `<div><span class="sw" style="background:${best.hex}"></span><b style="color:white">${best.hex}</b></div><div>RGB：${best.r}, ${best.g}, ${best.b}</div><div>HSV：${Math.round(best.hsv.h)}°, ${Math.round(best.hsv.s * 100)}%, ${Math.round(best.hsv.v * 100)}%</div><div>OKLCH：${best.oklch.l.toFixed(3)}, ${best.oklch.c.toFixed(3)}, ${Math.round(best.oklch.h)}°</div>`;
  } else tooltip.style.display = 'none';
}

renderRules(); renderAll();
