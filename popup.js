import { COLOR_HEX_MAP } from './lib/defaults.js';

const els = {
  openOptionsBtn: document.getElementById('openOptionsBtn'),
  goConfigureBtn: document.getElementById('goConfigureBtn'),
  apiWarning: document.getElementById('apiWarning'),
  statTotal: document.getElementById('statTotal'),
  statUngrouped: document.getElementById('statUngrouped'),
  statGroups: document.getElementById('statGroups'),
  scopeAllCheckbox: document.getElementById('scopeAllCheckbox'),
  aiOrganizeBtn: document.getElementById('aiOrganizeBtn'),
  aiPreviewBtn: document.getElementById('aiPreviewBtn'),
  ruleOrganizeBtn: document.getElementById('ruleOrganizeBtn'),
  renameUnnamedBtn: document.getElementById('renameUnnamedBtn'),
  collapseOthersBtn: document.getElementById('collapseOthersBtn'),
  collapseAllBtn: document.getElementById('collapseAllBtn'),
  expandAllBtn: document.getElementById('expandAllBtn'),
  toggleAutoCollapse: document.getElementById('toggleAutoCollapse'),
  toggleAutoRule: document.getElementById('toggleAutoRule'),
  previewSection: document.getElementById('previewSection'),
  previewMeta: document.getElementById('previewMeta'),
  previewList: document.getElementById('previewList'),
  applyPreviewBtn: document.getElementById('applyPreviewBtn'),
  cancelPreviewBtn: document.getElementById('cancelPreviewBtn'),
  statusToast: document.getElementById('statusToast'),
};

let currentWindowId = null;
let pendingPlan = null;

function sendMessage(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(payload, (resp) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!resp || !resp.ok) {
        reject(new Error(resp?.error || '操作失败'));
        return;
      }
      resolve(resp);
    });
  });
}

function showToast(message, type = 'info') {
  els.statusToast.textContent = message;
  els.statusToast.className = `toast ${type}`;
  els.statusToast.classList.remove('hidden');
}

function setBusy(busy, labelText) {
  const buttons = [
    els.aiOrganizeBtn,
    els.aiPreviewBtn,
    els.ruleOrganizeBtn,
    els.renameUnnamedBtn,
    els.applyPreviewBtn,
  ];
  for (const btn of buttons) {
    btn.disabled = busy;
  }
  if (busy && labelText) {
    showToast(labelText, 'info');
  }
}

async function refreshStatus() {
  const win = await chrome.windows.getCurrent();
  currentWindowId = win.id;
  const data = await sendMessage({ type: 'GET_STATUS', windowId: currentWindowId });

  els.statTotal.textContent = String(data.stats.totalTabs);
  els.statUngrouped.textContent = String(data.stats.ungroupedCount);
  els.statGroups.textContent = `${data.stats.groupCount} / ${data.stats.collapsedGroupCount}`;

  els.apiWarning.classList.toggle('hidden', data.stats.hasApiKey);
  els.toggleAutoCollapse.checked = Boolean(data.config.behavior.autoCollapseOtherGroupsOnActivate);
  els.toggleAutoRule.checked = Boolean(data.config.behavior.autoGroupOnNavigate);

  if (data.stats.unnamedGroupCount > 0) {
    els.renameUnnamedBtn.textContent = `AI 命名未命名组 (${data.stats.unnamedGroupCount})`;
  } else {
    els.renameUnnamedBtn.textContent = 'AI 优化全部组名';
  }
  els.renameUnnamedBtn.dataset.onlyUnnamed = data.stats.unnamedGroupCount > 0 ? '1' : '0';
}

function renderPreview(plan) {
  pendingPlan = plan;
  els.previewList.innerHTML = '';

  const totalGroups = (plan.assignments?.length || 0) + (plan.renames?.length || 0);
  els.previewMeta.textContent = `规则 ${plan.ruleMatchedCount} 页 · AI ${plan.aiInputCount} 页`;

  if (totalGroups === 0) {
    els.previewSection.classList.add('hidden');
    showToast('没有需要调整的标签或分组', 'info');
    return;
  }

  for (const item of plan.assignments || []) {
    const div = document.createElement('div');
    div.className = 'preview-group';

    const head = document.createElement('div');
    head.className = 'preview-group-head';

    const dot = document.createElement('span');
    dot.className = 'color-pill';
    dot.style.background = COLOR_HEX_MAP[item.color] || COLOR_HEX_MAP.grey;

    const title = document.createElement('span');
    title.className = 'preview-group-title';
    title.textContent = item.title;

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = `${item.existingGroupId !== null ? '并入已有' : '新建'} · ${item.source === 'rule' ? '规则' : 'AI'} · ${item.tabIds.length}页`;

    head.append(dot, title, badge);
    div.appendChild(head);

    const ul = document.createElement('ul');
    ul.className = 'preview-tabs';
    for (const t of (item.tabs || []).slice(0, 5)) {
      const li = document.createElement('li');
      li.textContent = t.title || t.url;
      ul.appendChild(li);
    }
    if ((item.tabs || []).length > 5) {
      const li = document.createElement('li');
      li.textContent = `… 等共 ${item.tabs.length} 个标签`;
      ul.appendChild(li);
    }
    div.appendChild(ul);
    els.previewList.appendChild(div);
  }

  for (const r of plan.renames || []) {
    const div = document.createElement('div');
    div.className = 'preview-group';
    const head = document.createElement('div');
    head.className = 'preview-group-head';

    const dot = document.createElement('span');
    dot.className = 'color-pill';
    dot.style.background = COLOR_HEX_MAP[r.color] || COLOR_HEX_MAP.grey;

    const title = document.createElement('span');
    title.className = 'preview-group-title';
    title.textContent = `重命名 → ${r.title}`;

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = 'AI 命名';

    head.append(dot, title, badge);
    div.appendChild(head);
    els.previewList.appendChild(div);
  }

  els.previewSection.classList.remove('hidden');
}

function getScope() {
  return els.scopeAllCheckbox.checked ? 'all' : 'ungrouped';
}

els.openOptionsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
els.goConfigureBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());

els.aiOrganizeBtn.addEventListener('click', async () => {
  try {
    setBusy(true, '正在调用规则与云端大模型分析标签...');
    const res = await sendMessage({
      type: 'RUN_ORGANIZE',
      windowId: currentWindowId,
      scope: getScope(),
      useAi: true,
    });
    els.previewSection.classList.add('hidden');
    showToast(res.message, 'info');
    await refreshStatus();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBusy(false);
  }
});

els.aiPreviewBtn.addEventListener('click', async () => {
  try {
    setBusy(true, '正在生成 AI 分组预览方案...');
    const res = await sendMessage({
      type: 'PREVIEW_ORGANIZE',
      windowId: currentWindowId,
      scope: getScope(),
      useAi: true,
    });
    renderPreview(res.plan);
    if ((res.plan.assignments?.length || 0) + (res.plan.renames?.length || 0) > 0) {
      showToast('预览已生成，确认无误后点击「确认应用」', 'info');
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBusy(false);
  }
});

els.applyPreviewBtn.addEventListener('click', async () => {
  if (!pendingPlan) return;
  try {
    setBusy(true, '正在应用分组方案...');
    const res = await sendMessage({
      type: 'APPLY_PLAN',
      windowId: pendingPlan.windowId,
      activeTabId: pendingPlan.activeTabId,
      plan: pendingPlan,
    });
    pendingPlan = null;
    els.previewSection.classList.add('hidden');
    showToast(res.message, 'info');
    await refreshStatus();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBusy(false);
  }
});

els.cancelPreviewBtn.addEventListener('click', () => {
  pendingPlan = null;
  els.previewSection.classList.add('hidden');
});

els.ruleOrganizeBtn.addEventListener('click', async () => {
  try {
    setBusy(true, '正在按本地规则整理...');
    const res = await sendMessage({
      type: 'RUN_ORGANIZE',
      windowId: currentWindowId,
      scope: getScope(),
      useAi: false,
    });
    showToast(res.message, 'info');
    await refreshStatus();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBusy(false);
  }
});

els.renameUnnamedBtn.addEventListener('click', async () => {
  const onlyUnnamed = els.renameUnnamedBtn.dataset.onlyUnnamed === '1';
  try {
    setBusy(true, onlyUnnamed ? '正在为未命名分组生成短名...' : '正在优化当前窗口全部分组名...');
    const res = await sendMessage({
      type: 'RENAME_GROUPS',
      windowId: currentWindowId,
      onlyUnnamed,
    });
    showToast(res.message, 'info');
    await refreshStatus();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBusy(false);
  }
});

els.collapseOthersBtn.addEventListener('click', async () => {
  try {
    const res = await sendMessage({ type: 'COLLAPSE_OTHERS', windowId: currentWindowId });
    showToast(res.message, 'info');
    await refreshStatus();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

els.collapseAllBtn.addEventListener('click', async () => {
  try {
    const res = await sendMessage({ type: 'COLLAPSE_ALL', windowId: currentWindowId });
    showToast(res.message, 'info');
    await refreshStatus();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

els.expandAllBtn.addEventListener('click', async () => {
  try {
    const res = await sendMessage({ type: 'EXPAND_ALL', windowId: currentWindowId });
    showToast(res.message, 'info');
    await refreshStatus();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

els.toggleAutoCollapse.addEventListener('change', async () => {
  await sendMessage({
    type: 'UPDATE_BEHAVIOR',
    patch: { autoCollapseOtherGroupsOnActivate: els.toggleAutoCollapse.checked },
  });
  showToast(
    els.toggleAutoCollapse.checked ? '已开启：切组自动折叠其他组' : '已关闭：切组自动折叠',
    'info'
  );
});

els.toggleAutoRule.addEventListener('change', async () => {
  await sendMessage({
    type: 'UPDATE_BEHAVIOR',
    patch: { autoGroupOnNavigate: els.toggleAutoRule.checked },
  });
  showToast(
    els.toggleAutoRule.checked ? '已开启：新开页面自动按规则归组' : '已关闭：新开页面自动归组',
    'info'
  );
});

refreshStatus().catch((err) => showToast(err.message, 'error'));
