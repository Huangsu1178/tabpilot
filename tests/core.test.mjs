import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_RULES } from '../lib/defaults.js';
import {
  buildRulePlan,
  isEligibleTab,
  matchRuleForTab,
  sanitizeUrlForLlm,
} from '../lib/rules.js';
import {
  buildModelsUrl,
  extractJsonFromText,
  extractOpenAiMessageText,
  normalizeAiPlan,
  parseModelsResponse,
} from '../lib/llm.js';

test('isEligibleTab filters pinned and internal Chrome tabs', () => {
  assert.equal(isEligibleTab({ id: 1, url: 'https://github.com/org/repo', pinned: false }), true);
  assert.equal(isEligibleTab({ id: 2, url: 'https://github.com/org/repo', pinned: true }), false);
  assert.equal(isEligibleTab({ id: 3, url: 'chrome://extensions', pinned: false }), false);
  assert.equal(isEligibleTab({ id: 4, url: 'about:blank', pinned: false }), false);
  assert.equal(isEligibleTab({ id: 5, url: '', pinned: false }), false);
});

test('sanitizeUrlForLlm strips sensitive query params and hash by default', () => {
  const result = sanitizeUrlForLlm(
    'https://www.feishu.cn/docx/abc123?token=secret_xyz&code=999#heading-1',
    true
  );
  assert.equal(result.domain, 'feishu.cn');
  assert.equal(result.path, '/docx/abc123');
});

test('matchRuleForTab matches subdomains, url regex, and title keywords', () => {
  const rules = [
    ...DEFAULT_RULES,
    {
      id: 'custom-prd',
      name: '需求评审',
      color: 'yellow',
      enabled: true,
      domains: [],
      urlKeywords: ['/wiki\\/prd/i'],
      titleKeywords: ['PRD'],
      collapseOnMatch: true,
    },
  ];

  const gh = matchRuleForTab({ id: 1, url: 'https://gist.github.com/u/1', title: 'snippet' }, rules);
  assert.equal(gh?.name, '代码仓');

  const prd = matchRuleForTab({ id: 2, url: 'https://example.com/doc/1', title: '首页改版 PRD v2' }, rules);
  assert.equal(prd?.name, '需求评审');
  assert.equal(prd?.collapseOnMatch, true);
});

test('buildRulePlan reuses existing group by title and returns unmatched tabs', () => {
  const tabs = [
    { id: 10, url: 'https://github.com/a/b', title: 'Repo B' },
    { id: 11, url: 'https://figma.com/file/123', title: 'Design' },
    { id: 12, url: 'https://news.ycombinator.com/item?id=1', title: 'HN' },
  ];
  const existingGroups = [
    { id: 901, title: '代码仓', color: 'blue' },
  ];
  const plan = buildRulePlan(tabs, existingGroups, DEFAULT_RULES);

  assert.equal(plan.assignments.length, 2);
  const codeGroup = plan.assignments.find((a) => a.title === '代码仓');
  assert.equal(codeGroup.existingGroupId, 901);
  assert.deepEqual(codeGroup.tabIds, [10]);

  const designGroup = plan.assignments.find((a) => a.title === '设计稿');
  assert.equal(designGroup.existingGroupId, null);
  assert.deepEqual(designGroup.tabIds, [11]);

  assert.deepEqual(plan.unmatchedTabs.map((t) => t.id), [12]);
});

test('extractJsonFromText handles fenced code blocks and surrounding prose', () => {
  const raw = '好的，这是分组结果：\n```json\n{"assignments": [{"title": "调研", "tabIds": [1]}], "renames": []}\n```\n完成。';
  const parsed = extractJsonFromText(raw);
  assert.equal(parsed.assignments[0].title, '调研');
  assert.deepEqual(parsed.assignments[0].tabIds, [1]);
});

test('normalizeAiPlan deduplicates tabIds, validates colors, and merges same-title existing groups', () => {
  const rawPlan = {
    assignments: [
      {
        existingGroupId: null,
        title: '前端调研',
        color: 'invalid-color',
        collapsed: true,
        tabIds: [1, 2, 999],
      },
      {
        existingGroupId: 99999,
        title: '  新主题  ',
        color: 'green',
        collapsed: false,
        tabIds: [2, 3],
      },
    ],
    renames: [
      { groupId: 50, title: '接口文档', color: 'cyan' },
      { groupId: 888, title: '不存在的组', color: 'red' },
    ],
  };

  const existingGroups = [
    { id: 40, title: '前端调研', color: 'purple' },
    { id: 50, title: '', color: 'grey' },
  ];

  const normalized = normalizeAiPlan(rawPlan, [1, 2, 3], existingGroups, { minTabsForNewGroup: 1 });

  assert.equal(normalized.assignments.length, 2);
  // First assignment auto-matched existing group 40 by title, invalid tab 999 dropped
  assert.equal(normalized.assignments[0].existingGroupId, 40);
  assert.deepEqual(normalized.assignments[0].tabIds, [1, 2]);
  assert.notEqual(normalized.assignments[0].color, 'invalid-color');

  // Second assignment: invalid existingGroupId reset to null, duplicate tab 2 removed leaving only [3]
  assert.equal(normalized.assignments[1].existingGroupId, null);
  assert.equal(normalized.assignments[1].title, '新主题');
  assert.deepEqual(normalized.assignments[1].tabIds, [3]);

  // Only valid rename kept
  assert.equal(normalized.renames.length, 1);
  assert.equal(normalized.renames[0].groupId, 50);
  assert.equal(normalized.renames[0].title, '接口文档');
});

test('buildModelsUrl handles standard base URLs and /chat/completions suffix', () => {
  assert.equal(buildModelsUrl('https://api.example.com/v1', 'openai'), 'https://api.example.com/v1/models');
  assert.equal(
    buildModelsUrl('https://api.example.com/v1/chat/completions', 'openai'),
    'https://api.example.com/v1/models'
  );
  assert.equal(
    buildModelsUrl('https://generativelanguage.googleapis.com/v1beta', 'gemini'),
    'https://generativelanguage.googleapis.com/v1beta/models'
  );
});

test('parseModelsResponse extracts sorted unique model IDs for OpenAI and Gemini', () => {
  const openaiModels = parseModelsResponse(
    { data: [{ id: 'gpt-4o-mini' }, { id: 'deepseek-chat' }, { id: 'gpt-4o-mini' }] },
    'openai'
  );
  assert.deepEqual(openaiModels, ['deepseek-chat', 'gpt-4o-mini']);

  const geminiModels = parseModelsResponse(
    {
      models: [
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
      ],
    },
    'gemini'
  );
  assert.deepEqual(geminiModels, ['gemini-2.5-flash']);
});

test('extractOpenAiMessageText handles content parts, reasoning fallback, and HTTP 200 error bodies', () => {
  const partsRes = extractOpenAiMessageText({
    choices: [{ message: { content: [{ type: 'text', text: '{"ok":true}' }] } }],
  });
  assert.equal(partsRes.text, '{"ok":true}');

  const reasoningRes = extractOpenAiMessageText({
    choices: [{ finish_reason: 'length', message: { content: '', reasoning_content: 'thinking...' } }],
  });
  assert.equal(reasoningRes.text, '');
  assert.equal(reasoningRes.usedReasoningFallback, true);

  assert.throws(
    () => extractOpenAiMessageText({ error: { message: 'invalid api key' } }),
    /invalid api key/
  );
});
