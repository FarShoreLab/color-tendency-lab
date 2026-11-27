// SPDX-License-Identifier: GPL-3.0-or-later
function setStatus(text, type = '') {
  dom.statusText.textContent = text;
  dom.statusDot.className = 'status-dot ' + type;
}

function addGroup() {
  const idx = state.groups.length;
  const g = createGroup(`${String.fromCharCode(65 + idx)} 组`, groupColors[idx % groupColors.length]);
  state.groups.push(g);
  state.activeGroupId = g.id;
  state.mode = 'group';
  renderAll();
  setStatus(`已创建 ${g.name}`, 'ready');
}

function renderGroupList() {
  dom.groupList.innerHTML = state.groups.map((g) => `<div class="group ${g.id === state.activeGroupId ? 'active' : ''}" data-group-id="${g.id}"><div class="dotc" style="background:${g.color}"></div><div><b>${escapeHtml(g.name)}</b><small>${g.images.length} 张图 · ${g.analysis.status === 'ready' ? g.analysis.bins.length + ' 色点' : g.analysis.status}</small><div class="thumbs">${g.images.slice(0, 5).map((im) => `<img class="thumb" src="${im.url}" alt="">`).join('')}</div></div><div class="group-actions"><button class="chip ${g.visible ? 'on' : ''}" data-action="toggle-visible" data-group-id="${g.id}">${g.visible ? '显示' : '隐藏'}</button><button class="chip ${state.baselineGroupId === g.id ? 'on' : ''}" data-action="set-baseline" data-group-id="${g.id}">基准</button></div></div>`).join('');
}

function handleGroupClick(e) {
  const action = e.target.dataset.action;
  const row = e.target.closest('[data-group-id]');
  const id = e.target.dataset.groupId || row?.dataset.groupId;
  if (!id) return;
  const g = state.groups.find((x) => x.id === id);
  if (!g) return;
  if (action === 'toggle-visible') { g.visible = !g.visible; }
  else if (action === 'set-baseline') { state.baselineGroupId = g.id; }
  else { state.activeGroupId = g.id; state.mode = 'group'; setActiveTab('group'); }
  renderAll();
}

async function importFilesToActiveGroup(fileList) {
  const files = [...fileList].filter((f) => f.type && f.type.startsWith('image/'));
  if (!files.length) return;
  const group = getActiveGroup();
  setStatus(`正在导入 ${files.length} 张图片到 ${group.name}...`, 'busy');
  for (const file of files) {
    try { group.images.push(await loadImageFile(file)); } catch (err) { console.warn(err); }
  }
  group.analysis.dirty = true;
  await analyzeGroup(group);
  renderAll();
  setStatus(`${group.name} 分析完成，共 ${group.images.length} 张图片`, 'ready');
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => resolve({ id: uid(), fileName: file.name, url, img, width: img.naturalWidth, height: img.naturalHeight, enabled: true, analysis: { dirty: true, samples: [], sampledPixels: 0, validPixels: 0, removedBackgroundPixels: 0 } });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片加载失败：' + file.name)); };
    img.src = url;
  });
}

function renderRules() {
  dom.rules.innerHTML = state.bg.rules.map((r) => `<div class="rule"><div class="sw" style="background:${r.hex}"></div><div><b class="tiny">${r.hex}</b><input type="range" min="2" max="80" value="${r.tolerance}" data-rule="${r.id}"></div><button class="mini" data-del="${r.id}">删</button></div>`).join('');
}

function renderAll() { renderGroupList(); renderInfo(); renderCloud(); renderPlot(); renderRight(); }

function renderInfo() {
  const g = getActiveGroup(), visible = getVisibleGroups();
  dom.projectInfo.innerHTML = `<span>当前组</span><span>${escapeHtml(g.name)}</span><span>当前组图片</span><span>${g.images.length}</span><span>可见有效组</span><span>${visible.length}</span><span>当前组状态</span><span>${g.analysis.status}</span><span>背景规则</span><span>${state.bg.rules.length}</span>`;
  dom.cloudTitle.textContent = (state.mode === 'compare' ? '多组对比' : spaceTitle(state.space) + ' 当前组色彩空间云图');
}

function renderRight() {
  const data = getRenderData(), m = data.metrics;
  if (!m) {
    dom.summaryMain.textContent = '等待分析';
    dom.summaryCopy.textContent = data.mode === 'compare' ? '至少两个可见组有结果后显示对比。' : '导入图片后生成当前组结论。';
    dom.palette.innerHTML = ''; dom.metricBars.innerHTML = ''; dom.tags.innerHTML = '<span class="tag">等待图片</span>';
    renderCompare(data.groups); return;
  }
  dom.summaryMain.innerHTML = `<span class="${m.warmRatio >= 0.58 ? 'warm' : m.warmRatio <= 0.42 ? 'cool' : ''}">${m.temperature}</span> · ${m.saturation} · ${m.brightness}`;
  dom.summaryCopy.textContent = `${data.mode === 'compare' ? '所有可见组' : '当前组'}整体呈现${m.temperature}、${m.saturation}、${m.brightness}。主色相接近${m.dominant}，平均彩度 ${m.avgC.toFixed(3)}，平均明度 ${m.avgL.toFixed(3)}。`;
  dom.palette.innerHTML = data.palette.map((p) => `<div class="swatch-row"><div class="swatch" style="background:${p.hex}"></div><div><b>${p.hex}</b><small>RGB ${p.r}, ${p.g}, ${p.b}</small></div><div class="pct">${(p.percentage * 100).toFixed(1)}%</div></div>`).join('');
  dom.metricBars.innerHTML = bar('平均彩度', m.avgC, Math.min(1, m.avgC / 0.18)) + bar('平均明度', m.avgL, m.avgL) + bar('明暗对比', m.contrast, Math.min(1, m.contrast / 0.7)) + bar('暖色比例', m.warmRatio, m.warmRatio) + bar('色相集中', m.hueConcentration, m.hueConcentration);
  dom.tags.innerHTML = m.tags.map((t) => `<span class="tag">${t}</span>`).join('');
  renderCompare(data.groups);
}

function bar(name, val, pct) {
  return `<div class="metric"><div class="metric-head"><span>${name}</span><span>${Number.isFinite(val) ? val.toFixed(3) : '-'}</span></div><div class="bar"><i style="width:${Math.max(0, Math.min(100, pct * 100))}%"></i></div></div>`;
}

function renderCompare(groups) {
  const gs = getVisibleGroups().filter((g) => g.analysis.metrics);
  if (gs.length < 2) { dom.comparePanel.innerHTML = '至少两个可见组才能对比。'; return; }
  dom.comparePanel.innerHTML = `<table class="table"><tr><th>指标</th>${gs.map((g) => `<th>${escapeHtml(g.name)}</th>`).join('')}</tr>${[['avgL', '明度'], ['avgC', '彩度'], ['warmRatio', '暖色'], ['contrast', '对比'], ['hueConcentration', '集中']].map(([k, label]) => `<tr><td>${label}</td>${gs.map((g) => `<td>${g.analysis.metrics[k].toFixed(3)}</td>`).join('')}</tr>`).join('')}</table>`;
}

function setActiveTab(mode) { state.mode = mode; [...dom.viewTabs.children].forEach((b) => b.classList.toggle('active', b.dataset.view === mode)); }

function bindEvents() {
  dom.importBtn.addEventListener('click', () => dom.fileInput.click());
  dom.fileInput.addEventListener('change', async (e) => { await importFilesToActiveGroup(e.target.files); dom.fileInput.value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => dom.drop.addEventListener(ev, (e) => { e.preventDefault(); dom.drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => dom.drop.addEventListener(ev, (e) => { e.preventDefault(); dom.drop.classList.remove('drag'); }));
  dom.drop.addEventListener('drop', (e) => importFilesToActiveGroup(e.dataTransfer.files));
  dom.newGroupBtn.addEventListener('click', addGroup);
  dom.groupList.addEventListener('click', handleGroupClick);
  dom.mergeWeight.addEventListener('change', async () => { state.mergeWeight = dom.mergeWeight.value; markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); });
  dom.sampleMode.addEventListener('click', async (e) => { if (!e.target.dataset.mode) return; state.sampleMode = e.target.dataset.mode; [...dom.sampleMode.children].forEach((b) => b.classList.toggle('active', b.dataset.mode === state.sampleMode)); markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); });
  dom.spaceTabs.addEventListener('click', (e) => { if (!e.target.dataset.space) return; state.space = e.target.dataset.space; [...dom.spaceTabs.children].forEach((b) => b.classList.toggle('active', b.dataset.space === state.space)); remapAll(); renderAll(); });
  dom.viewTabs.addEventListener('click', (e) => { if (!e.target.dataset.view) return; setActiveTab(e.target.dataset.view); renderAll(); });
  dom.bgEnabled.addEventListener('change', async () => { state.bg.enabled = dom.bgEnabled.checked; markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); });
  dom.bgEdgeOnly.addEventListener('change', async () => { state.bg.edgeOnly = dom.bgEdgeOnly.checked; markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); });
  dom.addWhiteRule.addEventListener('click', () => addBackgroundRule('#ffffff', 18));
  dom.addBlackRule.addEventListener('click', () => addBackgroundRule('#050505', 18));
  dom.cornerRule.addEventListener('click', sampleCornerRule);
  dom.rules.addEventListener('input', async (e) => { const r = state.bg.rules.find((x) => x.id === e.target.dataset.rule); if (r) { r.tolerance = +e.target.value; markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); } });
  dom.rules.addEventListener('click', async (e) => { const id = e.target.dataset.del; if (id) { state.bg.rules = state.bg.rules.filter((r) => r.id !== id); renderRules(); markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); } });
  dom.densityRange.addEventListener('input', async (e) => { dom.densityText.textContent = e.target.value; markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); });
  dom.binRange.addEventListener('input', async (e) => { dom.binText.textContent = e.target.value; markAllDirty(); await analyzeAllDirtyGroups(); renderAll(); });
  dom.toggleGrid.addEventListener('click', () => { state.view.showGrid = !state.view.showGrid; dom.toggleGrid.textContent = '网格：' + (state.view.showGrid ? '开' : '关'); renderCloud(); });
  dom.toggleProj.addEventListener('click', () => { state.view.projection = state.view.projection === 'perspective' ? 'orthographic' : 'perspective'; dom.toggleProj.textContent = '投影：' + (state.view.projection === 'orthographic' ? '正交' : '透视'); renderCloud(); });
  dom.plotSwitch.addEventListener('click', () => { state.plot2d = state.plot2d === 'sv' ? 'lc' : 'sv'; dom.plotSwitch.textContent = '坐标：' + (state.plot2d === 'sv' ? 'SV' : 'LC'); dom.plotTitle.textContent = state.plot2d === 'sv' ? 'HSV Saturation / Value 分布' : 'OKLCH Lightness / Chroma 分布'; renderPlot(); });
  dom.heatSwitch.addEventListener('click', () => { state.heat = !state.heat; dom.heatSwitch.textContent = '模式：' + (state.heat ? '热力' : '散点'); renderPlot(); });
  dom.copyReportBtn.addEventListener('click', () => navigator.clipboard.writeText(dom.summaryMain.textContent + '\n' + dom.summaryCopy.textContent));
  dom.resetViewBtn.addEventListener('click', () => { state.view.rotX = -0.62; state.view.rotY = 0.78; state.view.zoom = 1; state.view.projection = 'perspective'; dom.toggleProj.textContent = '投影：透视'; renderCloud(); });
}

function bindCanvas() {
  dom.cloudCanvas.addEventListener('mousedown', (e) => { state.drag = true; state.lastX = e.clientX; state.lastY = e.clientY; });
  window.addEventListener('mouseup', () => { if (state.gizmoDrag && !state.gizmoMoved && state.gizmoHit) lockView(state.gizmoHit.id); state.drag = false; state.gizmoDrag = false; });
  window.addEventListener('mousemove', (e) => {
    if (state.drag || state.gizmoDrag) {
      const dx = e.clientX - state.lastX, dy = e.clientY - state.lastY;
      state.view.rotY += dx * 0.008; state.view.rotX += dy * 0.008; state.lastX = e.clientX; state.lastY = e.clientY;
      if (state.gizmoDrag && Math.hypot(e.clientX - state.gx, e.clientY - state.gy) > 4) state.gizmoMoved = true;
      renderCloud();
    }
  });
  dom.cloudCanvas.addEventListener('wheel', (e) => { e.preventDefault(); state.view.zoom *= e.deltaY > 0 ? 0.92 : 1.08; state.view.zoom = Math.max(0.45, Math.min(3.2, state.view.zoom)); renderCloud(); }, { passive: false });
  dom.gizmoCanvas.addEventListener('mousedown', (e) => { e.stopPropagation(); state.gizmoDrag = true; state.gizmoMoved = false; state.gx = state.lastX = e.clientX; state.gy = state.lastY = e.clientY; state.gizmoHit = pickGizmo(e); });
}

window.addEventListener('resize', renderAll);

ensureDefaultGroup();
bindEvents();
bindCanvas();
renderRules();
renderAll();
setStatus('v0.4.2 Stable Groups 已就绪', 'ready');
