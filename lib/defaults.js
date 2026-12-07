export const CHROME_GROUP_COLORS = [
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
];

export const COLOR_HEX_MAP = {
  grey: '#5f6368',
  blue: '#1a73e8',
  red: '#d93025',
  yellow: '#f9ab00',
  green: '#188038',
  pink: '#d01884',
  purple: '#9334e6',
  cyan: '#007b83',
  orange: '#e8710a',
};

export const PROVIDER_PRESETS = {
  deepseek: {
    label: 'DeepSeek (OpenAI 兼容)',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  gemini: {
    label: 'Google Gemini (原生 API)',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
  openai: {
    label: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  openrouter: {
    label: 'OpenRouter',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
  },
  custom: {
    label: '自定义 OpenAI 兼容端点',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
};

export const DEFAULT_RULES = [
  {
    id: 'rule-code',
    name: '代码仓',
    color: 'blue',
    enabled: true,
    domains: ['github.com', 'gitlab.com', 'gitee.com', 'bitbucket.org'],
    urlKeywords: [],
    titleKeywords: [],
    collapseOnMatch: false,
  },
  {
    id: 'rule-docs',
    name: '协作文档',
    color: 'cyan',
    enabled: true,
    domains: ['feishu.cn', 'larkoffice.com', 'notion.so', 'docs.google.com', 'yuque.com'],
    urlKeywords: [],
    titleKeywords: [],
    collapseOnMatch: false,
  },
  {
    id: 'rule-ai',
    name: 'AI 工具',
    color: 'purple',
    enabled: true,
    domains: ['chatgpt.com', 'claude.ai', 'gemini.google.com', 'chat.deepseek.com', 'perplexity.ai'],
    urlKeywords: [],
    titleKeywords: [],
    collapseOnMatch: false,
  },
  {
    id: 'rule-design',
    name: '设计稿',
    color: 'pink',
    enabled: true,
    domains: ['figma.com', 'mastergo.com', 'dribbble.com'],
    urlKeywords: [],
    titleKeywords: [],
    collapseOnMatch: false,
  },
  {
    id: 'rule-local',
    name: '本地调试',
    color: 'orange',
    enabled: true,
    domains: ['localhost', '127.0.0.1'],
    urlKeywords: [],
    titleKeywords: [],
    collapseOnMatch: false,
  },
  {
    id: 'rule-media',
    name: '视频摸鱼',
    color: 'red',
    enabled: true,
    domains: ['bilibili.com', 'youtube.com', 'youtu.be'],
    urlKeywords: [],
    titleKeywords: [],
    collapseOnMatch: true,
  },
];

export const DEFAULT_CONFIG = {
  llm: {
    preset: 'deepseek',
    protocol: 'openai', // 'openai' | 'gemini'
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    temperature: 0.2,
    customPrompt: '组名使用简洁中文（2-5个字），按任务主题而非单纯按网站归类；尽量复用已有分组。',
  },
  behavior: {
    autoGroupOnNavigate: false,
    autoCollapseOtherGroupsOnActivate: true,
    collapseAllWhenActivateUngrouped: false,
    collapseAfterOrganize: true,
    idleCollapseEnabled: true,
    idleCollapseMinutes: 30,
    idleDiscardEnabled: false,
    autoAiOnOverflow: false,
    autoAiOverflowThreshold: 12,
    aiIncludeExistingGroups: true,
    aiRenameUnnamedGroups: true,
    stripQueryParams: true,
    minTabsForNewGroup: 1,
    skipSingleDomainNoise: false,
  },
  rules: DEFAULT_RULES,
};

export function mergeWithDefaults(saved) {
  const src = saved && typeof saved === 'object' ? saved : {};
  return {
    llm: {
      ...DEFAULT_CONFIG.llm,
      ...(src.llm || {}),
    },
    behavior: {
      ...DEFAULT_CONFIG.behavior,
      ...(src.behavior || {}),
    },
    rules: Array.isArray(src.rules) ? src.rules : DEFAULT_RULES.map((r) => ({ ...r })),
  };
}
