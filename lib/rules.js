import { CHROME_GROUP_COLORS } from './defaults.js';

const SKIPPED_PROTOCOLS = [
  'chrome:',
  'chrome-extension:',
  'edge:',
  'about:',
  'devtools:',
  'view-source:',
  'chrome-search:',
];

export function isEligibleTab(tab) {
  if (!tab || typeof tab.id !== 'number') return false;
  if (tab.pinned) return false;
  const rawUrl = tab.url || tab.pendingUrl || '';
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (SKIPPED_PROTOCOLS.includes(parsed.protocol)) return false;
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeUrlForLlm(rawUrl, stripQuery = true) {
  if (!rawUrl) return { domain: '', path: '' };
  try {
    const parsed = new URL(rawUrl);
    const domain = parsed.hostname.replace(/^www\./i, '');
    let path = parsed.pathname || '/';
    if (!stripQuery && parsed.search) {
      path += parsed.search;
    }
    if (path.length > 96) {
      path = `${path.slice(0, 93)}...`;
    }
    return { domain, path };
  } catch {
    return { domain: '', path: '' };
  }
}

function matchesPatternList(target, patterns) {
  if (!target || !Array.isArray(patterns) || patterns.length === 0) return false;
  const lowerTarget = target.toLowerCase();
  for (const raw of patterns) {
    const pattern = String(raw || '').trim();
    if (!pattern) continue;
    if (pattern.startsWith('/') && pattern.lastIndexOf('/') > 0) {
      const lastSlash = pattern.lastIndexOf('/');
      const body = pattern.slice(1, lastSlash);
      const flags = pattern.slice(lastSlash + 1) || 'i';
      try {
        if (new RegExp(body, flags).test(target)) return true;
      } catch {
        // Ignore malformed regex and continue
      }
    } else if (lowerTarget.includes(pattern.toLowerCase())) {
      return true;
    }
  }
  return false;
}

function matchesDomainList(hostname, domains) {
  if (!hostname || !Array.isArray(domains) || domains.length === 0) return false;
  const host = hostname.toLowerCase();
  for (const raw of domains) {
    const d = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/^\*\./, '');
    if (!d) continue;
    if (host === d || host.endsWith(`.${d}`)) return true;
  }
  return false;
}

export function matchRuleForTab(tab, rules) {
  if (!isEligibleTab(tab) || !Array.isArray(rules)) return null;
  const rawUrl = tab.url || tab.pendingUrl || '';
  const title = tab.title || '';
  let hostname = '';
  try {
    hostname = new URL(rawUrl).hostname;
  } catch {
    return null;
  }

  for (const rule of rules) {
    if (!rule || rule.enabled === false) continue;
    const hasCondition =
      (rule.domains && rule.domains.length > 0) ||
      (rule.urlKeywords && rule.urlKeywords.length > 0) ||
      (rule.titleKeywords && rule.titleKeywords.length > 0);
    if (!hasCondition) continue;

    if (
      matchesDomainList(hostname, rule.domains) ||
      matchesPatternList(rawUrl, rule.urlKeywords) ||
      matchesPatternList(title, rule.titleKeywords)
    ) {
      return rule;
    }
  }
  return null;
}

export function normalizeGroupTitle(title) {
  return String(title || '').trim().toLowerCase();
}

export function pickSafeColor(color, fallbackSeed = '') {
  if (CHROME_GROUP_COLORS.includes(color)) return color;
  let hash = 0;
  for (let i = 0; i < fallbackSeed.length; i += 1) {
    hash = (hash * 31 + fallbackSeed.charCodeAt(i)) >>> 0;
  }
  const palette = CHROME_GROUP_COLORS.filter((c) => c !== 'grey');
  return palette[hash % palette.length];
}

/**
 * Build a deterministic grouping plan from local rules.
 * Only touches tabs passed in `tabs` (caller decides whether to pass ungrouped only or all).
 */
export function buildRulePlan(tabs, existingGroups, rules) {
  const existingByTitle = new Map();
  for (const g of existingGroups || []) {
    const key = normalizeGroupTitle(g.title);
    if (key && !existingByTitle.has(key)) {
      existingByTitle.set(key, g);
    }
  }

  const bucketMap = new Map();
  const unmatchedTabs = [];

  for (const tab of tabs || []) {
    if (!isEligibleTab(tab)) continue;
    const rule = matchRuleForTab(tab, rules);
    if (!rule) {
      unmatchedTabs.push(tab);
      continue;
    }

    const title = String(rule.name || '').trim() || '未命名';
    const key = normalizeGroupTitle(title);
    if (!bucketMap.has(key)) {
      const matchedExisting = existingByTitle.get(key) || null;
      bucketMap.set(key, {
        existingGroupId: matchedExisting ? matchedExisting.id : null,
        title: matchedExisting ? matchedExisting.title : title,
        color: pickSafeColor(rule.color, title),
        collapsed: Boolean(rule.collapseOnMatch),
        tabIds: [],
        source: 'rule',
        reason: `命中规则「${title}」`,
      });
    }
    bucketMap.get(key).tabIds.push(tab.id);
  }

  return {
    assignments: Array.from(bucketMap.values()),
    renames: [],
    unmatchedTabs,
  };
}
