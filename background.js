import { mergeWithDefaults } from './lib/defaults.js';
import {
  applyGroupPlan,
  collapseGroupsInWindow,
  collectWindowContext,
  expandAllGroupsInWindow,
} from './lib/grouper.js';
import {
  fetchAvailableModels,
  requestAiOrganizePlan,
  requestAiRenameGroups,
  testLlmConnection,
} from './lib/llm.js';
import { buildRulePlan, isEligibleTab, matchRuleForTab, normalizeGroupTitle, pickSafeColor } from './lib/rules.js';

const STORAGE_CONFIG_KEY = 'tabpilot_config';
const STORAGE_ACTIVITY_KEY = 'tabpilot_group_activity';
const STORAGE_LOGS_KEY = 'tabpilot_recent_logs';
const STORAGE_AUTO_AI_TS_KEY = 'tabpilot_last_auto_ai_ts';
const IDLE_ALARM_NAME = 'tabpilot-idle-check';

let activateDebounceTimer = null;
let isOrganizing = false;

async function getConfig() {
  const data = await chrome.storage.local.get(STORAGE_CONFIG_KEY);
  return mergeWithDefaults(data[STORAGE_CONFIG_KEY]);
}

async function saveConfig(nextConfig) {
  const merged = mergeWithDefaults(nextConfig);
  await chrome.storage.local.set({ [STORAGE_CONFIG_KEY]: merged });
  return merged;
}

async function getGroupActivityMap() {
  const data = await chrome.storage.local.get(STORAGE_ACTIVITY_KEY);
  return data[STORAGE_ACTIVITY_KEY] && typeof data[STORAGE_ACTIVITY_KEY] === 'object'
    ? data[STORAGE_ACTIVITY_KEY]
    : {};
}

async function touchGroupActivity(groupId) {
  if (typeof groupId !== 'number' || groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) return;
  const map = await getGroupActivityMap();
  map[String(groupId)] = Date.now();
  await chrome.storage.local.set({ [STORAGE_ACTIVITY_KEY]: map });
}

async function appendLog(message, level = 'info') {
  const data = await chrome.storage.local.get(STORAGE_LOGS_KEY);
  const logs = Array.isArray(data[STORAGE_LOGS_KEY]) ? data[STORAGE_LOGS_KEY] : [];
  logs.unshift({
    time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    level,
    message,
  });
  await chrome.storage.local.set({ [STORAGE_LOGS_KEY]: logs.slice(0, 20) });
}

async function getRecentLogs() {
  const data = await chrome.storage.local.get(STORAGE_LOGS_KEY);
  return Array.isArray(data[STORAGE_LOGS_KEY]) ? data[STORAGE_LOGS_KEY] : [];
}

async function ensureIdleAlarm() {
  const existing = await chrome.alarms.get(IDLE_ALARM_NAME);
  if (!existing) {
    chrome.alarms.create(IDLE_ALARM_NAME, { periodInMinutes: 1 });
  }
}

async function buildHybridPlan({ windowId, scope = 'ungrouped', useAi = true }) {
  const config = await getConfig();
  const ctx = await collectWindowContext(windowId);

  const candidateTabs = ctx.tabs.filter((t) => {
    if (!isEligibleTab(t)) return false;
    if (scope === 'all') return true;
    return t.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE;
  });

  // Step 1: deterministic rules
  const rulePlan = buildRulePlan(candidateTabs, ctx.groups, config.rules);

  let aiPlan = { assignments: [], renames: [] };
  if (useAi) {
    const needAiForTabs = rulePlan.unmatchedTabs.length > 0;
    const hasUnnamedGroups =
      config.behavior.aiRenameUnnamedGroups && ctx.groups.some((g) => !String(g.title || '').trim());

    if (needAiForTabs) {
      // Merge virtual groups created by rules into existingGroups context so AI can reuse them cleanly
      aiPlan = await requestAiOrganizePlan({
        tabs: rulePlan.unmatchedTabs,
        existingGroups: ctx.groups,
        config,
      });
    } else if (hasUnnamedGroups) {
      const unnamed = ctx.groups.filter((g) => !String(g.title || '').trim());
      const renames = await requestAiRenameGroups({ groups: unnamed, config });
      aiPlan = { assignments: [], renames };
    }
  }

  // Merge rule assignments + AI assignments (deduplicate by title if both create same new group)
  const mergedAssignments = [...rulePlan.assignments];
  const titleIndex = new Map();
  mergedAssignments.forEach((a, idx) => {
    titleIndex.set(normalizeGroupTitle(a.title), idx);
  });

  for (const a of aiPlan.assignments) {
    const key = normalizeGroupTitle(a.title);
    if (a.existingGroupId === null && titleIndex.has(key)) {
      const target = mergedAssignments[titleIndex.get(key)];
      target.tabIds = Array.from(new Set([...target.tabIds, ...a.tabIds]));
    } else {
      mergedAssignments.push(a);
      titleIndex.set(key, mergedAssignments.length - 1);
    }
  }

  // Attach tab details for preview rendering
  const tabLookup = new Map(ctx.tabs.map((t) => [t.id, t]));
  const previewAssignments = mergedAssignments.map((a) => ({
    ...a,
    tabs: a.tabIds.map((id) => {
      const t = tabLookup.get(id);
      return { id, title: t?.title || '', url: t?.url || '' };
    }),
  }));

  return {
    windowId: ctx.windowId,
    activeTabId: ctx.activeTab?.id ?? null,
    totalCandidateTabs: candidateTabs.length,
    ruleMatchedCount: candidateTabs.length - rulePlan.unmatchedTabs.length,
    aiInputCount: useAi ? rulePlan.unmatchedTabs.length : 0,
    assignments: previewAssignments,
    renames: aiPlan.renames,
  };
}

async function runOrganize({ windowId, scope = 'ungrouped', useAi = true }) {
  if (isOrganizing) {
    throw new Error('正在整理中，请稍候...');
  }
  isOrganizing = true;
  try {
    const config = await getConfig();
    const plan = await buildHybridPlan({ windowId, scope, useAi });
    if (plan.assignments.length === 0 && plan.renames.length === 0) {
      const msg = useAi ? '没有需要整理的标签或未命名分组' : '没有命中本地规则的标签页';
      await appendLog(msg);
      return { ...plan, result: { groupedTabCount: 0, createdGroupCount: 0, reusedGroupCount: 0, renamedGroupCount: 0 }, message: msg };
    }

    const result = await applyGroupPlan({
      windowId: plan.windowId,
      plan,
      activeTabId: plan.activeTabId,
      collapseAfterOrganize: config.behavior.collapseAfterOrganize,
    });

    for (const gid of result.touchedGroupIds) {
      await touchGroupActivity(gid);
    }

    const msg = `${useAi ? '规则+AI' : '本地规则'}整理完成：归组 ${result.groupedTabCount} 个标签（新建 ${result.createdGroupCount} 组，复用 ${result.reusedGroupCount} 组${result.renamedGroupCount ? `，重命名 ${result.renamedGroupCount} 组` : ''}）`;
    await appendLog(msg);
    return { ...plan, result, message: msg };
  } finally {
    isOrganizing = false;
  }
}

async function runRenameGroups({ windowId, onlyUnnamed = true }) {
  const config = await getConfig();
  const ctx = await collectWindowContext(windowId);
  const targets = onlyUnnamed
    ? ctx.groups.filter((g) => !String(g.title || '').trim())
    : ctx.groups;

  if (targets.length === 0) {
    const msg = onlyUnnamed ? '当前窗口没有未命名分组' : '当前窗口没有任何分组';
    await appendLog(msg);
    return { renamedCount: 0, message: msg };
  }

  const renames = await requestAiRenameGroups({ groups: targets, config });
  const result = await applyGroupPlan({
    windowId: ctx.windowId,
    plan: { assignments: [], renames },
    activeTabId: ctx.activeTab?.id ?? null,
    collapseAfterOrganize: false,
  });

  const msg = `AI 已智能重命名 ${result.renamedGroupCount} 个分组`;
  await appendLog(msg);
  return { renamedCount: result.renamedGroupCount, renames, message: msg };
}

async function handleAutoCollapseOnActivate(activeInfo) {
  const config = await getConfig();
  if (!config.behavior.autoCollapseOtherGroupsOnActivate && !config.behavior.collapseAllWhenActivateUngrouped) {
    return;
  }

  let tab;
  try {
    tab = await chrome.tabs.get(activeInfo.tabId);
  } catch {
    return;
  }

  const inGroup = tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE;
  if (inGroup) {
    await touchGroupActivity(tab.groupId);
    if (config.behavior.autoCollapseOtherGroupsOnActivate) {
      await collapseGroupsInWindow({
        windowId: tab.windowId,
        exceptGroupId: tab.groupId,
        discardCollapsed: false,
      });
    }
  } else if (config.behavior.collapseAllWhenActivateUngrouped) {
    await collapseGroupsInWindow({
      windowId: tab.windowId,
      exceptGroupId: null,
      discardCollapsed: false,
    });
  }
}

async function handleAutoRuleOnTabUpdated(tabId, changeInfo, tab) {
  if (changeInfo.status !== 'complete' && !changeInfo.url) return;
  if (!tab || tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE) return;
  if (!isEligibleTab(tab)) return;

  const config = await getConfig();
  if (!config.behavior.autoGroupOnNavigate) return;

  const rule = matchRuleForTab(tab, config.rules);
  if (!rule) return;

  try {
    const groups = await chrome.tabGroups.query({ windowId: tab.windowId });
    const matchedExisting = groups.find(
      (g) => normalizeGroupTitle(g.title) === normalizeGroupTitle(rule.name)
    );
    let groupId;
    if (matchedExisting) {
      groupId = await chrome.tabs.group({ groupId: matchedExisting.id, tabIds: [tabId] });
    } else {
      groupId = await chrome.tabs.group({
        createProperties: { windowId: tab.windowId },
        tabIds: [tabId],
      });
      await chrome.tabGroups.update(groupId, {
        title: rule.name,
        color: pickSafeColor(rule.color, rule.name),
      });
    }
    await touchGroupActivity(groupId);
    if (rule.collapseOnMatch && !tab.active) {
      await chrome.tabGroups.update(groupId, { collapsed: true });
    }
  } catch {
    // Ignore transient Chrome tab state errors during rapid navigation
  }
}

async function runIdleCheck() {
  const config = await getConfig();
  const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
  const activityMap = await getGroupActivityMap();
  const now = Date.now();
  const validGroupKeys = new Set();

  if (config.behavior.idleCollapseEnabled) {
    const idleMs = Math.max(1, Number(config.behavior.idleCollapseMinutes) || 30) * 60 * 1000;
    for (const win of windows) {
      const ctx = await collectWindowContext(win.id);
      const activeGroupId =
        ctx.activeTab && ctx.activeTab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE
          ? ctx.activeTab.groupId
          : null;

      for (const g of ctx.groups) {
        const key = String(g.id);
        validGroupKeys.add(key);
        if (g.id === activeGroupId) {
          activityMap[key] = now;
          continue;
        }
        if (!activityMap[key]) {
          activityMap[key] = now;
          continue;
        }
        if (!g.collapsed && now - activityMap[key] >= idleMs) {
          try {
            await chrome.tabGroups.update(g.id, { collapsed: true });
            if (config.behavior.idleDiscardEnabled) {
              for (const t of g.sampleTabs) {
                if (!t.active && !t.audible && !t.pinned && !t.discarded) {
                  await chrome.tabs.discard(t.id).catch(() => {});
                }
              }
            }
          } catch {
            // ignore
          }
        }
      }
    }

    // Prune closed groups
    for (const key of Object.keys(activityMap)) {
      if (!validGroupKeys.has(key)) {
        delete activityMap[key];
      }
    }
    await chrome.storage.local.set({ [STORAGE_ACTIVITY_KEY]: activityMap });
  }

  // Optional auto AI organize when ungrouped tabs exceed threshold
  if (config.behavior.autoAiOnOverflow && config.llm.apiKey && !isOrganizing) {
    const lastTsData = await chrome.storage.local.get(STORAGE_AUTO_AI_TS_KEY);
    const lastTs = Number(lastTsData[STORAGE_AUTO_AI_TS_KEY] || 0);
    if (now - lastTs >= 10 * 60 * 1000) {
      try {
        const focused = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
        const ctx = await collectWindowContext(focused.id);
        const ungrouped = ctx.tabs.filter(
          (t) => isEligibleTab(t) && t.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE
        );
        const threshold = Math.max(4, Number(config.behavior.autoAiOverflowThreshold) || 12);
        if (ungrouped.length >= threshold) {
          await chrome.storage.local.set({ [STORAGE_AUTO_AI_TS_KEY]: now });
          await runOrganize({ windowId: focused.id, scope: 'ungrouped', useAi: true });
        }
      } catch (err) {
        await appendLog(`自动溢出整理失败：${err.message}`, 'error');
      }
    }
  }
}

// --- Event Listeners ---

chrome.runtime.onInstalled.addListener(async () => {
  const config = await getConfig();
  await saveConfig(config);
  await ensureIdleAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureIdleAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === IDLE_ALARM_NAME) {
    runIdleCheck().catch(() => {});
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  if (activateDebounceTimer) clearTimeout(activateDebounceTimer);
  activateDebounceTimer = setTimeout(() => {
    handleAutoCollapseOnActivate(activeInfo).catch(() => {});
  }, 150);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  handleAutoRuleOnTabUpdated(tabId, changeInfo, tab).catch(() => {});
});

chrome.commands.onCommand.addListener(async (command) => {
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    if (!win?.id) return;
    if (command === 'ai-organize') {
      await runOrganize({ windowId: win.id, scope: 'ungrouped', useAi: true });
    } else if (command === 'rule-organize') {
      await runOrganize({ windowId: win.id, scope: 'ungrouped', useAi: false });
    } else if (command === 'collapse-others') {
      const ctx = await collectWindowContext(win.id);
      const activeGroupId =
        ctx.activeTab && ctx.activeTab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE
          ? ctx.activeTab.groupId
          : null;
      const res = await collapseGroupsInWindow({
        windowId: win.id,
        exceptGroupId: activeGroupId,
      });
      await appendLog(`快捷键折叠了 ${res.collapsedCount} 个非活动分组`);
    }
  } catch (err) {
    await appendLog(`快捷键执行失败：${err.message}`, 'error');
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    switch (msg?.type) {
      case 'GET_STATUS': {
        const [config, ctx, logs] = await Promise.all([
          getConfig(),
          collectWindowContext(msg.windowId),
          getRecentLogs(),
        ]);
        const eligibleTabs = ctx.tabs.filter(isEligibleTab);
        const ungroupedCount = eligibleTabs.filter(
          (t) => t.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE
        ).length;
        const unnamedGroupCount = ctx.groups.filter((g) => !String(g.title || '').trim()).length;
        return {
          ok: true,
          config,
          logs,
          stats: {
            windowId: ctx.windowId,
            totalTabs: ctx.tabs.length,
            eligibleTabs: eligibleTabs.length,
            ungroupedCount,
            groupCount: ctx.groups.length,
            collapsedGroupCount: ctx.groups.filter((g) => g.collapsed).length,
            unnamedGroupCount,
            hasApiKey: Boolean(String(config.llm.apiKey || '').trim()),
          },
        };
      }
      case 'GET_CONFIG': {
        return { ok: true, config: await getConfig() };
      }
      case 'SAVE_CONFIG': {
        const saved = await saveConfig(msg.config);
        await ensureIdleAlarm();
        return { ok: true, config: saved };
      }
      case 'UPDATE_BEHAVIOR': {
        const current = await getConfig();
        const saved = await saveConfig({
          ...current,
          behavior: { ...current.behavior, ...(msg.patch || {}) },
        });
        return { ok: true, config: saved };
      }
      case 'PREVIEW_ORGANIZE': {
        const plan = await buildHybridPlan({
          windowId: msg.windowId,
          scope: msg.scope || 'ungrouped',
          useAi: msg.useAi !== false,
        });
        return { ok: true, plan };
      }
      case 'APPLY_PLAN': {
        const config = await getConfig();
        const result = await applyGroupPlan({
          windowId: msg.windowId,
          plan: msg.plan,
          activeTabId: msg.activeTabId,
          collapseAfterOrganize: config.behavior.collapseAfterOrganize,
        });
        for (const gid of result.touchedGroupIds) {
          await touchGroupActivity(gid);
        }
        const message = `已应用方案：归组 ${result.groupedTabCount} 个标签（新建 ${result.createdGroupCount} 组，复用 ${result.reusedGroupCount} 组${result.renamedGroupCount ? `，重命名 ${result.renamedGroupCount} 组` : ''}）`;
        await appendLog(message);
        return { ok: true, result, message };
      }
      case 'RUN_ORGANIZE': {
        const data = await runOrganize({
          windowId: msg.windowId,
          scope: msg.scope || 'ungrouped',
          useAi: msg.useAi !== false,
        });
        return { ok: true, ...data };
      }
      case 'RENAME_GROUPS': {
        const data = await runRenameGroups({
          windowId: msg.windowId,
          onlyUnnamed: msg.onlyUnnamed !== false,
        });
        return { ok: true, ...data };
      }
      case 'COLLAPSE_OTHERS': {
        const ctx = await collectWindowContext(msg.windowId);
        const activeGroupId =
          ctx.activeTab && ctx.activeTab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE
            ? ctx.activeTab.groupId
            : null;
        const res = await collapseGroupsInWindow({
          windowId: ctx.windowId,
          exceptGroupId: activeGroupId,
          discardCollapsed: Boolean(msg.discard),
        });
        const message = `已折叠 ${res.collapsedCount} 个其他分组${res.discardedCount ? `，休眠 ${res.discardedCount} 页` : ''}`;
        await appendLog(message);
        return { ok: true, ...res, message };
      }
      case 'COLLAPSE_ALL': {
        const ctx = await collectWindowContext(msg.windowId);
        const res = await collapseGroupsInWindow({
          windowId: ctx.windowId,
          exceptGroupId: null,
          discardCollapsed: Boolean(msg.discard),
        });
        const message = `已折叠全部 ${res.collapsedCount} 个分组${res.discardedCount ? `，休眠 ${res.discardedCount} 页` : ''}`;
        await appendLog(message);
        return { ok: true, ...res, message };
      }
      case 'EXPAND_ALL': {
        const ctx = await collectWindowContext(msg.windowId);
        const res = await expandAllGroupsInWindow({ windowId: ctx.windowId });
        const message = `已展开 ${res.expandedCount} 个分组`;
        await appendLog(message);
        return { ok: true, ...res, message };
      }
      case 'TEST_LLM': {
        const result = await testLlmConnection(msg.llmConfig);
        return { ok: true, ...result };
      }
      case 'FETCH_MODELS': {
        const models = await fetchAvailableModels(msg.llmConfig);
        return { ok: true, models };
      }
      default:
        return { ok: false, error: `未知消息类型: ${msg?.type}` };
    }
  })()
    .then((resp) => sendResponse(resp))
    .catch((err) => {
      sendResponse({ ok: false, error: err?.message || String(err) });
    });

  return true;
});
