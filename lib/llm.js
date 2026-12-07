import { CHROME_GROUP_COLORS } from './defaults.js';
import { normalizeGroupTitle, pickSafeColor, sanitizeUrlForLlm } from './rules.js';

export function extractJsonFromText(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    throw new Error('模型返回内容为空');
  }

  // 1. Direct JSON
  try {
    return JSON.parse(trimmed);
  } catch {
    // continue
  }

  // 2. Fenced code block ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // continue
    }
  }

  // 3. First outermost { ... } block
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      // continue
    }
  }

  throw new Error(`无法从模型返回中解析合法 JSON：${trimmed.slice(0, 160)}`);
}

function buildOpenAiUrl(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('请先配置 API Base URL');
  if (clean.endsWith('/chat/completions')) return clean;
  return `${clean}/chat/completions`;
}

export function buildModelsUrl(baseUrl, protocol = 'openai') {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) {
    if (protocol === 'gemini') {
      return 'https://generativelanguage.googleapis.com/v1beta/models';
    }
    throw new Error('请先配置 API Base URL');
  }
  if (protocol === 'gemini') {
    return clean.endsWith('/models') ? clean : `${clean}/models`;
  }
  const root = clean.replace(/\/chat\/completions$/, '');
  return root.endsWith('/models') ? root : `${root}/models`;
}

function buildGeminiUrl(baseUrl, model) {
  const clean = String(baseUrl || 'https://generativelanguage.googleapis.com/v1beta')
    .trim()
    .replace(/\/+$/, '');
  const cleanModel = String(model || '').trim().replace(/^models\//, '');
  if (!cleanModel) throw new Error('请先配置 Gemini 模型名称');
  return `${clean}/models/${encodeURIComponent(cleanModel)}:generateContent`;
}

function extractTextFromParts(content) {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        if (part && typeof part.content === 'string') return part.content;
        return '';
      })
      .join('\n')
      .trim();
  }
  return '';
}

export function extractOpenAiMessageText(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('云端 API 返回了非 JSON 对象响应');
  }

  // Some OpenAI-compatible gateways return HTTP 200 with an error body
  if (data.error) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : data.error.message || JSON.stringify(data.error).slice(0, 220);
    throw new Error(`云端 API 业务报错：${errMsg}`);
  }
  if (typeof data.code === 'number' && data.code !== 0 && data.code !== 200 && (data.msg || data.message)) {
    throw new Error(`云端 API 业务报错 (${data.code})：${data.msg || data.message}`);
  }

  const choice = Array.isArray(data.choices) ? data.choices[0] : null;
  const msg = choice?.message || choice?.delta || null;

  const textFromContent = extractTextFromParts(msg?.content);
  if (textFromContent) return { text: textFromContent, usedReasoningFallback: false };

  const textFromLegacy = typeof choice?.text === 'string' ? choice.text.trim() : '';
  if (textFromLegacy) return { text: textFromLegacy, usedReasoningFallback: false };

  // Responses API style fallback (output_text / output[].content[])
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return { text: data.output_text.trim(), usedReasoningFallback: false };
  }

  // Reasoning models may spend all tokens on reasoning_content when max_tokens is small
  const reasoning = extractTextFromParts(msg?.reasoning_content || msg?.reasoning);
  if (reasoning) {
    return {
      text: '',
      reasoning,
      finishReason: choice?.finish_reason || '',
      usedReasoningFallback: true,
    };
  }

  const snippet = JSON.stringify(data).slice(0, 280);
  throw new Error(`云端 API 返回缺少有效文本内容，原始片段：${snippet}`);
}

export function parseModelsResponse(data, protocol = 'openai') {
  if (!data || typeof data !== 'object') return [];
  if (data.error) {
    const errMsg = typeof data.error === 'string' ? data.error : data.error.message || '拉取模型失败';
    throw new Error(`拉取模型报错：${errMsg}`);
  }

  if (protocol === 'gemini') {
    const list = Array.isArray(data.models) ? data.models : [];
    const ids = list
      .filter((m) => {
        const methods = m?.supportedGenerationMethods;
        return !Array.isArray(methods) || methods.includes('generateContent');
      })
      .map((m) => String(m?.name || '').replace(/^models\//, '').trim())
      .filter(Boolean);
    return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
  }

  const rawList = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : [];

  const ids = rawList
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      return String(item?.id || item?.name || '').trim();
    })
    .filter(Boolean);

  return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
}

export async function fetchAvailableModels(llmConfig) {
  const apiKey = String(llmConfig?.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('请先填写 API Key 再拉取模型列表');
  }
  const protocol = llmConfig?.protocol === 'gemini' ? 'gemini' : 'openai';
  const url = buildModelsUrl(llmConfig?.baseUrl, protocol);

  const headers =
    protocol === 'gemini'
      ? { 'x-goog-api-key': apiKey }
      : { Authorization: `Bearer ${apiKey}` };

  const res = await fetch(url, { method: 'GET', headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`拉取模型列表失败 (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = await res.json();
  const models = parseModelsResponse(data, protocol);
  if (models.length === 0) {
    throw new Error('接口返回成功，但未解析到任何可用模型');
  }
  return models;
}

export async function callCloudLlm({ llmConfig, systemPrompt, userPrompt, maxTokens = 4096, expectJson = true }) {
  const apiKey = String(llmConfig?.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('尚未配置云端大模型 API Key，请先在设置页填写');
  }
  const protocol = llmConfig.protocol === 'gemini' ? 'gemini' : 'openai';
  const temperature = typeof llmConfig.temperature === 'number' ? llmConfig.temperature : 0.2;

  if (protocol === 'gemini') {
    const url = buildGeminiUrl(llmConfig.baseUrl, llmConfig.model);
    const body = {
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
        ...(expectJson ? { responseMimeType: 'application/json' } : {}),
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API 请求失败 (${res.status}): ${errText.slice(0, 260)}`);
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const content = parts
      .filter((p) => !p.thought)
      .map((p) => p.text || '')
      .join('\n')
      .trim();
    if (!content) {
      throw new Error(`Gemini API 未返回有效文本内容：${JSON.stringify(data).slice(0, 240)}`);
    }
    return content;
  }

  // OpenAI-compatible protocol
  const url = buildOpenAiUrl(llmConfig.baseUrl);
  const model = String(llmConfig.model || '').trim();
  if (!model) {
    throw new Error('请先配置模型名称 (Model)');
  }

  const doRequest = async (withJsonFormat, tokenLimit) => {
    const body = {
      model,
      temperature,
      max_tokens: tokenLimit,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    return res;
  };

  let res = await doRequest(expectJson, maxTokens);
  // Some OpenAI-compatible relays reject response_format with 400/422; gracefully fallback once.
  if (!res.ok && expectJson && (res.status === 400 || res.status === 422)) {
    res = await doRequest(false, maxTokens);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`云端 API 请求失败 (${res.status}): ${errText.slice(0, 260)}`);
  }

  let data = await res.json();
  let extracted;
  try {
    extracted = extractOpenAiMessageText(data);
  } catch (err) {
    // Some relays return HTTP 200 with null/empty content when response_format is unsupported; retry once without it.
    if (expectJson) {
      const retryRes = await doRequest(false, maxTokens);
      if (retryRes.ok) {
        data = await retryRes.json();
        extracted = extractOpenAiMessageText(data);
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  // If a reasoning model exhausted max_tokens during thinking, retry once with a larger budget
  if (!extracted.text && extracted.usedReasoningFallback) {
    const biggerLimit = Math.max(maxTokens * 2, 2048);
    const retryRes = await doRequest(false, biggerLimit);
    if (retryRes.ok) {
      const retryData = await retryRes.json();
      const retryExtracted = extractOpenAiMessageText(retryData);
      if (retryExtracted.text) {
        return retryExtracted.text;
      }
    }
    throw new Error(
      '模型仅返回了思考过程 (reasoning_content) 而未输出正文，建议换用响应更快的非思考模型或确认服务端配额'
    );
  }

  return extracted.text;
}

export function buildOrganizePrompts({ tabs, existingGroups, config }) {
  const stripQuery = config?.behavior?.stripQueryParams !== false;
  const includeExisting = config?.behavior?.aiIncludeExistingGroups !== false;
  const renameUnnamed = config?.behavior?.aiRenameUnnamedGroups !== false;
  const minTabs = Math.max(1, Number(config?.behavior?.minTabsForNewGroup) || 1);
  const customPrompt = String(config?.llm?.customPrompt || '').trim();

  const compactTabs = tabs.map((t) => {
    const { domain, path } = sanitizeUrlForLlm(t.url || t.pendingUrl, stripQuery);
    return {
      id: t.id,
      title: String(t.title || '').slice(0, 90),
      domain,
      path,
      active: Boolean(t.active),
    };
  });

  const compactGroups = includeExisting
    ? (existingGroups || []).map((g) => ({
        id: g.id,
        title: g.title || '',
        color: g.color || 'grey',
        sampleTabs: (g.sampleTabs || []).slice(0, 4).map((t) => ({
          title: String(t.title || '').slice(0, 60),
          domain: sanitizeUrlForLlm(t.url || '', true).domain,
        })),
      }))
    : [];

  const systemPrompt = [
    '你是一个专业的浏览器标签页整理助手，擅长根据页面标题与路径，把零散标签按“任务上下文 / 语义主题”归入简洁的 Chrome Tab Groups。',
    '请严格遵守以下规则：',
    `1. 只输出合法 JSON，不要输出任何额外解释或 Markdown 标记。`,
    `2. 合法的 Chrome 分组颜色仅有：${CHROME_GROUP_COLORS.join(', ')}。`,
    '3. 分组名尽量简短清晰（建议 2~6 个中文字符或 1~2 个英文短词），不要包含 emoji，不要超过 14 个字符。',
    '4. 优先将标签并入语义匹配的已有分组（填对应的 existingGroupId），避免创建重复近义分组。',
    `5. 每个新建分组至少包含 ${minTabs} 个标签（如果某个标签无法归类且不满足最小数量，可以不放入 assignments）。`,
    '6. collapsed 字段建议：非当前正在看（不含 active:true）且偏资料查阅/稍后阅读的分组设为 true，当前工作焦点分组设为 false。',
    renameUnnamed
      ? '7. 对于 existingGroups 中 title 为空字符串 "" 的未命名分组，请在 renames 数组中根据其 sampleTabs 补充合适的短名与颜色。'
      : '7. renames 保持为空数组 []。',
    customPrompt ? `8. 用户个性化偏好：${customPrompt}` : '',
    '',
    '输出 JSON Schema：',
    '{',
    '  "assignments": [',
    '    {',
    '      "existingGroupId": null | number,',
    '      "title": "分组名",',
    '      "color": "blue",',
    '      "collapsed": true,',
    '      "tabIds": [101, 102],',
    '      "reason": "10字以内归类说明"',
    '    }',
    '  ],',
    '  "renames": [',
    '    {',
    '      "groupId": number,',
    '      "title": "新组名",',
    '      "color": "green"',
    '    }',
    '  ]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = JSON.stringify(
    {
      existingGroups: compactGroups,
      tabsToOrganize: compactTabs,
    },
    null,
    2
  );

  return { systemPrompt, userPrompt };
}

export function normalizeAiPlan(rawPlan, validTabIds, existingGroups, options = {}) {
  const validTabSet = new Set(validTabIds);
  const existingById = new Map();
  const existingByTitle = new Map();

  for (const g of existingGroups || []) {
    existingById.set(g.id, g);
    const key = normalizeGroupTitle(g.title);
    if (key && !existingByTitle.has(key)) {
      existingByTitle.set(key, g);
    }
  }

  const assignedTabs = new Set();
  const minTabsForNewGroup = Math.max(1, Number(options.minTabsForNewGroup) || 1);
  const normalizedAssignments = [];
  const rawAssignments = Array.isArray(rawPlan?.assignments) ? rawPlan.assignments : [];

  for (const item of rawAssignments) {
    if (!item || !Array.isArray(item.tabIds)) continue;

    const cleanTabIds = [];
    for (const tid of item.tabIds) {
      const idNum = Number(tid);
      if (validTabSet.has(idNum) && !assignedTabs.has(idNum)) {
        assignedTabs.add(idNum);
        cleanTabIds.push(idNum);
      }
    }
    if (cleanTabIds.length === 0) continue;

    let existingGroupId =
      item.existingGroupId !== null && item.existingGroupId !== undefined
        ? Number(item.existingGroupId)
        : null;

    if (existingGroupId !== null && !existingById.has(existingGroupId)) {
      existingGroupId = null;
    }

    let title = String(item.title || '').trim().slice(0, 16);
    if (existingGroupId !== null) {
      const targetGroup = existingById.get(existingGroupId);
      if (!title && targetGroup?.title) {
        title = targetGroup.title;
      }
    } else if (title) {
      const matched = existingByTitle.get(normalizeGroupTitle(title));
      if (matched) {
        existingGroupId = matched.id;
        title = matched.title;
      }
    }

    if (!title) {
      title = '临时分组';
    }

    if (existingGroupId === null && cleanTabIds.length < minTabsForNewGroup) {
      // Release claimed tabs if below threshold
      for (const tid of cleanTabIds) assignedTabs.delete(tid);
      continue;
    }

    normalizedAssignments.push({
      existingGroupId,
      title,
      color: pickSafeColor(item.color, title),
      collapsed: item.collapsed !== false,
      tabIds: cleanTabIds,
      source: 'ai',
      reason: String(item.reason || '').trim().slice(0, 40),
    });
  }

  const normalizedRenames = [];
  const seenRenameIds = new Set();
  const rawRenames = Array.isArray(rawPlan?.renames) ? rawPlan.renames : [];
  for (const r of rawRenames) {
    if (!r) continue;
    const gid = Number(r.groupId);
    if (!existingById.has(gid) || seenRenameIds.has(gid)) continue;
    const title = String(r.title || '').trim().slice(0, 16);
    if (!title) continue;
    seenRenameIds.add(gid);
    normalizedRenames.push({
      groupId: gid,
      title,
      color: pickSafeColor(r.color, title),
    });
  }

  return {
    assignments: normalizedAssignments,
    renames: normalizedRenames,
  };
}

export async function requestAiOrganizePlan({ tabs, existingGroups, config }) {
  if (!tabs || tabs.length === 0) {
    return { assignments: [], renames: [] };
  }
  const { systemPrompt, userPrompt } = buildOrganizePrompts({ tabs, existingGroups, config });
  const rawText = await callCloudLlm({
    llmConfig: config.llm,
    systemPrompt,
    userPrompt,
    maxTokens: 4096,
    expectJson: true,
  });
  const parsed = extractJsonFromText(rawText);
  return normalizeAiPlan(
    parsed,
    tabs.map((t) => t.id),
    existingGroups,
    { minTabsForNewGroup: config?.behavior?.minTabsForNewGroup || 1 }
  );
}

export async function requestAiRenameGroups({ groups, config }) {
  if (!groups || groups.length === 0) {
    return [];
  }
  const stripQuery = config?.behavior?.stripQueryParams !== false;
  const payload = groups.map((g) => ({
    groupId: g.id,
    currentTitle: g.title || '',
    currentColor: g.color || 'grey',
    tabs: (g.sampleTabs || []).slice(0, 10).map((t) => {
      const { domain, path } = sanitizeUrlForLlm(t.url || '', stripQuery);
      return {
        title: String(t.title || '').slice(0, 80),
        domain,
        path,
      };
    }),
  }));

  const systemPrompt = [
    '你是 Chrome 标签页分组命名助手。根据每个分组内的网页列表，为每个分组起一个简洁准确的短名称，并推荐最匹配的 Chrome 分组颜色。',
    `合法颜色：${CHROME_GROUP_COLORS.join(', ')}。`,
    '要求：组名 2~6 个中文字符（或 1~2 个英文短词），不含 emoji，直接反映主题。只输出合法 JSON：',
    '{ "renames": [ { "groupId": 123, "title": "短名", "color": "blue" } ] }',
  ].join('\n');

  const rawText = await callCloudLlm({
    llmConfig: config.llm,
    systemPrompt,
    userPrompt: JSON.stringify({ groups: payload }, null, 2),
    maxTokens: 2048,
    expectJson: true,
  });
  const parsed = extractJsonFromText(rawText);
  const normalized = normalizeAiPlan({ assignments: [], renames: parsed?.renames || [] }, [], groups);
  return normalized.renames;
}

export async function testLlmConnection(llmConfig) {
  const start = Date.now();
  const content = await callCloudLlm({
    llmConfig,
    systemPrompt: 'You are a connectivity checker. Reply concisely with OK.',
    userPrompt: 'ping',
    maxTokens: 512,
    expectJson: false,
  });
  const latencyMs = Date.now() - start;
  return { ok: true, latencyMs, sample: content.slice(0, 80) };
}
