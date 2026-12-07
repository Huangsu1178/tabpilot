import {
  CHROME_GROUP_COLORS,
  DEFAULT_RULES,
  PROVIDER_PRESETS,
  mergeWithDefaults,
} from './lib/defaults.js';

const COLOR_LABELS = {
  grey: '灰色 (grey)',
  blue: '蓝色 (blue)',
  red: '红色 (red)',
  yellow: '黄色 (yellow)',
  green: '绿色 (green)',
  pink: '粉色 (pink)',
  purple: '紫色 (purple)',
  cyan: '青色 (cyan)',
  orange: '橙色 (orange)',
};

const els = {
  statusBar: document.getElementById('statusBar'),
  saveAllBtn: document.getElementById('saveAllBtn'),
  exportBtn: document.getElementById('exportBtn'),
  importBtn: document.getElementById('importBtn'),
  importFileInput: document.getElementById('importFileInput'),
  testLlmBtn: document.getElementById('testLlmBtn'),

  llmPreset: document.getElementById('llmPreset'),
  llmProtocol: document.getElementById('llmProtocol'),
  llmBaseUrl: document.getElementById('llmBaseUrl'),
  llmApiKey: document.getElementById('llmApiKey'),
  llmModel: document.getElementById('llmModel'),
  llmModelList: document.getElementById('llmModelList'),
  fetchModelsBtn: document.getElementById('fetchModelsBtn'),
  fetchedModelsRow: document.getElementById('fetchedModelsRow'),
  llmModelSelect: document.getElementById('llmModelSelect'),
  fetchedModelsHint: document.getElementById('fetchedModelsHint'),
  llmCustomPrompt: document.getElementById('llmCustomPrompt'),

  behAutoCollapseOthers: document.getElementById('behAutoCollapseOthers'),
  behCollapseOnUngrouped: document.getElementById('behCollapseOnUngrouped'),
  behCollapseAfterOrganize: document.getElementById('behCollapseAfterOrganize'),
  behAutoGroupOnNavigate: document.getElementById('behAutoGroupOnNavigate'),
  behIdleCollapseEnabled: document.getElementById('behIdleCollapseEnabled'),
  behIdleMinutes: document.getElementById('behIdleMinutes'),
  behIdleDiscard: document.getElementById('behIdleDiscard'),
  behAutoAiOverflow: document.getElementById('behAutoAiOverflow'),
  behAutoAiThreshold: document.getElementById('behAutoAiThreshold'),
  behAiReuseAndRename: document.getElementById('behAiReuseAndRename'),
  behStripQuery: document.getElementById('behStripQuery'),
  behMinTabs: document.getElementById('behMinTabs'),

  rulesList: document.getElementById('rulesList'),
  addRuleBtn: document.getElementById('addRuleBtn'),
  resetRulesBtn: document.getElementById('resetRulesBtn'),
};

let currentConfig = null;
let lastFetchedKey = '';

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

function showStatus(msg, type = 'info') {
  els.statusBar.textContent = msg;
  els.statusBar.className = `status-bar ${type}`;
  els.statusBar.classList.remove('hidden');
}

function parseListInput(str) {
  return String(str || '')
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function populatePresets() {
  els.llmPreset.innerHTML = '';
  for (const [key, preset] of Object.entries(PROVIDER_PRESETS)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = preset.label;
    els.llmPreset.appendChild(opt);
  }
}

function renderRules(rules) {
  els.rulesList.innerHTML = '';
  rules.forEach((rule, idx) => {
    const card = document.createElement('div');
    card.className = 'rule-card';

    const top = document.createElement('div');
    top.className = 'rule-top';

    const enabledCheck = document.createElement('input');
    enabledCheck.type = 'checkbox';
    enabledCheck.checked = rule.enabled !== false;
    enabledCheck.title = '启用规则';
    enabledCheck.addEventListener('change', () => {
      currentConfig.rules[idx].enabled = enabledCheck.checked;
    });

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.placeholder = '分组名称（如：代码仓）';
    nameInput.value = rule.name || '';
    nameInput.addEventListener('input', () => {
      currentConfig.rules[idx].name = nameInput.value;
    });

    const colorSelect = document.createElement('select');
    for (const c of CHROME_GROUP_COLORS) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = COLOR_LABELS[c] || c;
      colorSelect.appendChild(opt);
    }
    colorSelect.value = CHROME_GROUP_COLORS.includes(rule.color) ? rule.color : 'blue';
    colorSelect.addEventListener('change', () => {
      currentConfig.rules[idx].color = colorSelect.value;
    });

    const collapseLabel = document.createElement('label');
    collapseLabel.className = 'rule-mini-check';
    const collapseCheck = document.createElement('input');
    collapseCheck.type = 'checkbox';
    collapseCheck.checked = Boolean(rule.collapseOnMatch);
    collapseCheck.addEventListener('change', () => {
      currentConfig.rules[idx].collapseOnMatch = collapseCheck.checked;
    });
    collapseLabel.append(collapseCheck, document.createTextNode('自动折叠'));

    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-danger';
    delBtn.textContent = '删除';
    delBtn.addEventListener('click', () => {
      currentConfig.rules.splice(idx, 1);
      renderRules(currentConfig.rules);
    });

    top.append(enabledCheck, nameInput, colorSelect, collapseLabel, delBtn);

    const fields = document.createElement('div');
    fields.className = 'rule-fields';

    const makeField = (labelText, placeholder, arr, fieldKey) => {
      const wrap = document.createElement('label');
      wrap.className = 'field';
      const span = document.createElement('span');
      span.textContent = labelText;
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = placeholder;
      input.value = Array.isArray(arr) ? arr.join(', ') : '';
      input.addEventListener('input', () => {
        currentConfig.rules[idx][fieldKey] = parseListInput(input.value);
      });
      wrap.append(span, input);
      return wrap;
    };

    fields.append(
      makeField('匹配域名（逗号分隔）', 'github.com, gitlab.com', rule.domains, 'domains'),
      makeField('URL 关键词 / 正则', '/pull\\/\\d+/i, dashboard', rule.urlKeywords, 'urlKeywords'),
      makeField('标题关键词 / 正则', 'PRD, 需求文档', rule.titleKeywords, 'titleKeywords')
    );

    card.append(top, fields);
    els.rulesList.appendChild(card);
  });
}

function hydrateForm(config) {
  currentConfig = mergeWithDefaults(config);

  els.llmPreset.value = PROVIDER_PRESETS[currentConfig.llm.preset] ? currentConfig.llm.preset : 'custom';
  els.llmProtocol.value = currentConfig.llm.protocol || 'openai';
  els.llmBaseUrl.value = currentConfig.llm.baseUrl || '';
  els.llmApiKey.value = currentConfig.llm.apiKey || '';
  els.llmModel.value = currentConfig.llm.model || '';
  els.llmCustomPrompt.value = currentConfig.llm.customPrompt || '';

  const b = currentConfig.behavior;
  els.behAutoCollapseOthers.checked = Boolean(b.autoCollapseOtherGroupsOnActivate);
  els.behCollapseOnUngrouped.checked = Boolean(b.collapseAllWhenActivateUngrouped);
  els.behCollapseAfterOrganize.checked = Boolean(b.collapseAfterOrganize);
  els.behAutoGroupOnNavigate.checked = Boolean(b.autoGroupOnNavigate);
  els.behIdleCollapseEnabled.checked = Boolean(b.idleCollapseEnabled);
  els.behIdleMinutes.value = String(b.idleCollapseMinutes || 30);
  els.behIdleDiscard.checked = Boolean(b.idleDiscardEnabled);
  els.behAutoAiOverflow.checked = Boolean(b.autoAiOnOverflow);
  els.behAutoAiThreshold.value = String(b.autoAiOverflowThreshold || 12);
  els.behAiReuseAndRename.checked = Boolean(b.aiIncludeExistingGroups && b.aiRenameUnnamedGroups);
  els.behStripQuery.checked = b.stripQueryParams !== false;
  els.behMinTabs.value = String(b.minTabsForNewGroup || 1);

  renderRules(currentConfig.rules);
}

function collectConfigFromForm() {
  return mergeWithDefaults({
    llm: {
      preset: els.llmPreset.value,
      protocol: els.llmProtocol.value,
      baseUrl: els.llmBaseUrl.value.trim(),
      apiKey: els.llmApiKey.value.trim(),
      model: els.llmModel.value.trim(),
      temperature: 0.2,
      customPrompt: els.llmCustomPrompt.value.trim(),
    },
    behavior: {
      autoCollapseOtherGroupsOnActivate: els.behAutoCollapseOthers.checked,
      collapseAllWhenActivateUngrouped: els.behCollapseOnUngrouped.checked,
      collapseAfterOrganize: els.behCollapseAfterOrganize.checked,
      autoGroupOnNavigate: els.behAutoGroupOnNavigate.checked,
      idleCollapseEnabled: els.behIdleCollapseEnabled.checked,
      idleCollapseMinutes: Math.max(1, Number(els.behIdleMinutes.value) || 30),
      idleDiscardEnabled: els.behIdleDiscard.checked,
      autoAiOnOverflow: els.behAutoAiOverflow.checked,
      autoAiOverflowThreshold: Math.max(4, Number(els.behAutoAiThreshold.value) || 12),
      aiIncludeExistingGroups: els.behAiReuseAndRename.checked,
      aiRenameUnnamedGroups: els.behAiReuseAndRename.checked,
      stripQueryParams: els.behStripQuery.checked,
      minTabsForNewGroup: Math.max(1, Math.min(5, Number(els.behMinTabs.value) || 1)),
    },
    rules: currentConfig.rules,
  });
}

function renderFetchedModels(models) {
  els.llmModelList.innerHTML = '';
  els.llmModelSelect.innerHTML = '';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = `从已拉取的 ${models.length} 个模型中选择…`;
  els.llmModelSelect.appendChild(placeholder);

  for (const id of models) {
    const dOpt = document.createElement('option');
    dOpt.value = id;
    els.llmModelList.appendChild(dOpt);

    const sOpt = document.createElement('option');
    sOpt.value = id;
    sOpt.textContent = id;
    els.llmModelSelect.appendChild(sOpt);
  }

  const currentVal = els.llmModel.value.trim();
  if (currentVal && models.includes(currentVal)) {
    els.llmModelSelect.value = currentVal;
  }

  els.fetchedModelsHint.textContent = `已自动拉取 ${models.length} 个可用模型，可下拉选择或在上方输入框搜索`;
  els.fetchedModelsRow.classList.remove('hidden');
}

function getOriginPattern(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.origin}/*`;
  } catch {
    return null;
  }
}

async function hasHostPermission(rawUrl) {
  const originPattern = getOriginPattern(rawUrl);
  if (!originPattern || !chrome.permissions?.contains) return true;
  try {
    return await chrome.permissions.contains({ origins: [originPattern] });
  } catch {
    return false;
  }
}

async function ensureHostPermission(rawUrl) {
  const originPattern = getOriginPattern(rawUrl);
  if (!originPattern || !chrome.permissions?.request) return true;
  const already = await hasHostPermission(rawUrl);
  if (already) return true;
  const granted = await chrome.permissions.request({ origins: [originPattern] });
  if (!granted) {
    throw new Error(`未授予访问 ${originPattern} 的权限，请在弹窗中点击允许`);
  }
  return true;
}

async function fetchModels({ silent = false } = {}) {
  const cfg = collectConfigFromForm().llm;
  if (!cfg.baseUrl || !cfg.apiKey) {
    if (!silent) {
      showStatus('请先填写 API Base URL 和 API Key 再拉取模型列表', 'error');
    }
    return;
  }

  if (silent) {
    const permitted = await hasHostPermission(cfg.baseUrl);
    if (!permitted) return;
  }

  const cacheKey = `${cfg.protocol}|${cfg.baseUrl}|${cfg.apiKey}`;
  if (silent && cacheKey === lastFetchedKey) {
    return;
  }

  try {
    els.fetchModelsBtn.disabled = true;
    els.fetchModelsBtn.textContent = '拉取中...';
    if (!silent) {
      await ensureHostPermission(cfg.baseUrl);
      showStatus('正在从云端接口拉取可用模型列表...', 'info');
    }
    const res = await sendMessage({ type: 'FETCH_MODELS', llmConfig: cfg });
    lastFetchedKey = cacheKey;
    renderFetchedModels(res.models || []);
    if (!els.llmModel.value.trim() && res.models?.length > 0) {
      els.llmModel.value = res.models[0];
      els.llmModelSelect.value = res.models[0];
    }
    if (!silent) {
      showStatus(`已拉取 ${res.models.length} 个可用模型`, 'info');
    }
  } catch (err) {
    if (!silent) {
      showStatus(`拉取模型失败：${err.message}`, 'error');
    }
  } finally {
    els.fetchModelsBtn.disabled = false;
    els.fetchModelsBtn.textContent = '拉取模型';
  }
}

els.fetchModelsBtn.addEventListener('click', () => {
  lastFetchedKey = '';
  fetchModels({ silent: false });
});

els.llmModelSelect.addEventListener('change', () => {
  if (els.llmModelSelect.value) {
    els.llmModel.value = els.llmModelSelect.value;
  }
});

els.llmApiKey.addEventListener('blur', () => {
  fetchModels({ silent: true });
});

els.llmBaseUrl.addEventListener('blur', () => {
  fetchModels({ silent: true });
});

els.llmPreset.addEventListener('change', () => {
  const preset = PROVIDER_PRESETS[els.llmPreset.value];
  if (!preset) return;
  els.llmProtocol.value = preset.protocol;
  els.llmBaseUrl.value = preset.baseUrl;
  els.llmModel.value = preset.model;
  lastFetchedKey = '';
  fetchModels({ silent: true });
});

els.addRuleBtn.addEventListener('click', () => {
  currentConfig.rules.push({
    id: `rule-${Date.now()}`,
    name: '新分组',
    color: 'green',
    enabled: true,
    domains: [],
    urlKeywords: [],
    titleKeywords: [],
    collapseOnMatch: false,
  });
  renderRules(currentConfig.rules);
});

els.resetRulesBtn.addEventListener('click', () => {
  currentConfig.rules = DEFAULT_RULES.map((r) => ({ ...r }));
  renderRules(currentConfig.rules);
  showStatus('已恢复默认规则，请点击右上角「保存全部设置」生效', 'info');
});

els.saveAllBtn.addEventListener('click', async () => {
  try {
    const nextConfig = collectConfigFromForm();
    if (nextConfig.llm.baseUrl && nextConfig.llm.apiKey) {
      await ensureHostPermission(nextConfig.llm.baseUrl);
    }
    const res = await sendMessage({ type: 'SAVE_CONFIG', config: nextConfig });
    currentConfig = res.config;
    showStatus('设置已保存！', 'info');
  } catch (err) {
    showStatus(`保存失败：${err.message}`, 'error');
  }
});

els.testLlmBtn.addEventListener('click', async () => {
  try {
    els.testLlmBtn.disabled = true;
    const cfg = collectConfigFromForm();
    await ensureHostPermission(cfg.llm.baseUrl);
    showStatus('正在测试云端大模型连通性...', 'info');
    const res = await sendMessage({ type: 'TEST_LLM', llmConfig: cfg.llm });
    showStatus(`连通成功！延迟 ${res.latencyMs}ms（别忘了点击「保存全部设置」）`, 'info');
  } catch (err) {
    showStatus(`测试失败：${err.message}`, 'error');
  } finally {
    els.testLlmBtn.disabled = false;
  }
});

els.exportBtn.addEventListener('click', () => {
  const cfg = collectConfigFromForm();
  // Strip API key on export for safety
  const safeExport = {
    ...cfg,
    llm: { ...cfg.llm, apiKey: '' },
  };
  const blob = new Blob([JSON.stringify(safeExport, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'tabpilot-config.json';
  a.click();
  URL.revokeObjectURL(url);
  showStatus('配置已导出（出于安全考虑，已自动清空 API Key）', 'info');
});

els.importBtn.addEventListener('click', () => {
  els.importFileInput.click();
});

els.importFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    // Preserve existing API key if imported file left it blank
    if (!parsed?.llm?.apiKey && currentConfig?.llm?.apiKey) {
      parsed.llm = { ...(parsed.llm || {}), apiKey: currentConfig.llm.apiKey };
    }
    hydrateForm(parsed);
    showStatus('已导入配置，请点击「保存全部设置」生效', 'info');
  } catch (err) {
    showStatus(`导入失败：${err.message}`, 'error');
  } finally {
    els.importFileInput.value = '';
  }
});

populatePresets();
sendMessage({ type: 'GET_CONFIG' })
  .then((res) => {
    hydrateForm(res.config);
    fetchModels({ silent: true });
  })
  .catch((err) => showStatus(`加载配置失败：${err.message}`, 'error'));
