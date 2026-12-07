import { pickSafeColor } from './rules.js';

export async function collectWindowContext(windowId) {
  const targetWindowId =
    typeof windowId === 'number'
      ? windowId
      : (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id;

  const [tabs, rawGroups] = await Promise.all([
    chrome.tabs.query({ windowId: targetWindowId }),
    chrome.tabGroups.query({ windowId: targetWindowId }),
  ]);

  const tabsByGroupId = new Map();
  for (const t of tabs) {
    if (t.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE) {
      if (!tabsByGroupId.has(t.groupId)) tabsByGroupId.set(t.groupId, []);
      tabsByGroupId.get(t.groupId).push(t);
    }
  }

  const groups = rawGroups.map((g) => ({
    ...g,
    sampleTabs: tabsByGroupId.get(g.id) || [],
    tabCount: (tabsByGroupId.get(g.id) || []).length,
  }));

  const activeTab = tabs.find((t) => t.active) || null;
  return {
    windowId: targetWindowId,
    tabs,
    groups,
    activeTab,
  };
}

export async function applyGroupPlan({
  windowId,
  plan,
  activeTabId,
  collapseAfterOrganize = true,
}) {
  const currentTabs = await chrome.tabs.query({ windowId });
  const validTabMap = new Map(currentTabs.filter((t) => !t.pinned).map((t) => [t.id, t]));
  const currentGroups = await chrome.tabGroups.query({ windowId });
  const validGroupIds = new Set(currentGroups.map((g) => g.id));

  let groupedTabCount = 0;
  let createdGroupCount = 0;
  let reusedGroupCount = 0;
  let renamedGroupCount = 0;
  const touchedGroupIds = new Set();

  for (const item of plan.assignments || []) {
    const liveTabIds = (item.tabIds || []).filter((id) => validTabMap.has(id));
    if (liveTabIds.length === 0) continue;

    let groupId;
    if (item.existingGroupId !== null && validGroupIds.has(item.existingGroupId)) {
      groupId = await chrome.tabs.group({
        groupId: item.existingGroupId,
        tabIds: liveTabIds,
      });
      reusedGroupCount += 1;
    } else {
      groupId = await chrome.tabs.group({
        createProperties: { windowId },
        tabIds: liveTabIds,
      });
      validGroupIds.add(groupId);
      createdGroupCount += 1;
      await chrome.tabGroups.update(groupId, {
        title: item.title,
        color: pickSafeColor(item.color, item.title),
      });
    }

    // If an existing group had empty title, populate it
    const existingMeta = currentGroups.find((g) => g.id === groupId);
    if (existingMeta && !existingMeta.title && item.title) {
      await chrome.tabGroups.update(groupId, {
        title: item.title,
        color: pickSafeColor(item.color, item.title),
      });
    }

    touchedGroupIds.add(groupId);
    groupedTabCount += liveTabIds.length;
  }

  for (const r of plan.renames || []) {
    if (!validGroupIds.has(r.groupId)) continue;
    await chrome.tabGroups.update(r.groupId, {
      title: r.title,
      color: pickSafeColor(r.color, r.title),
    });
    renamedGroupCount += 1;
  }

  // Collapse non-active groups if requested
  if (collapseAfterOrganize) {
    const refreshedTabs = await chrome.tabs.query({ windowId });
    const activeTab = refreshedTabs.find((t) => t.id === activeTabId) || refreshedTabs.find((t) => t.active);
    const activeGroupId =
      activeTab && activeTab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE
        ? activeTab.groupId
        : null;

    const refreshedGroups = await chrome.tabGroups.query({ windowId });
    for (const g of refreshedGroups) {
      const shouldCollapse = g.id !== activeGroupId;
      if (g.collapsed !== shouldCollapse) {
        try {
          await chrome.tabGroups.update(g.id, { collapsed: shouldCollapse });
        } catch {
          // Ignore race if group disappeared
        }
      }
    }
  }

  return {
    groupedTabCount,
    createdGroupCount,
    reusedGroupCount,
    renamedGroupCount,
    touchedGroupIds: Array.from(touchedGroupIds),
  };
}

export async function collapseGroupsInWindow({
  windowId,
  exceptGroupId = null,
  discardCollapsed = false,
}) {
  const [groups, tabs] = await Promise.all([
    chrome.tabGroups.query({ windowId }),
    discardCollapsed ? chrome.tabs.query({ windowId }) : Promise.resolve([]),
  ]);

  let collapsedCount = 0;
  let discardedCount = 0;

  for (const g of groups) {
    if (exceptGroupId !== null && g.id === exceptGroupId) continue;
    if (!g.collapsed) {
      try {
        await chrome.tabGroups.update(g.id, { collapsed: true });
        collapsedCount += 1;
      } catch {
        // Ignore
      }
    }
    if (discardCollapsed) {
      const groupTabs = tabs.filter(
        (t) => t.groupId === g.id && !t.active && !t.audible && !t.pinned && !t.discarded
      );
      for (const t of groupTabs) {
        try {
          await chrome.tabs.discard(t.id);
          discardedCount += 1;
        } catch {
          // Some tabs cannot be discarded
        }
      }
    }
  }

  return { collapsedCount, discardedCount };
}

export async function expandAllGroupsInWindow({ windowId }) {
  const groups = await chrome.tabGroups.query({ windowId });
  let expandedCount = 0;
  for (const g of groups) {
    if (g.collapsed) {
      try {
        await chrome.tabGroups.update(g.id, { collapsed: false });
        expandedCount += 1;
      } catch {
        // Ignore
      }
    }
  }
  return { expandedCount };
}
