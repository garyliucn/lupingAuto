/**
 * 根据用户意图推断起始网址（URL 可选）
 */

import path from 'path';
import { fileURLToPath } from 'url';
import { loadLLMConfig } from './llm.js';
import {
  parseUserIntent,
  formatPlatformListForLLM,
  formatIntentForLog,
  resolveUrlFromIntent,
  matchPlatform,
} from './platform-knowledge.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');

const RESOLVE_PROMPT = `你是网址推断助手。用户用口语描述想做的事，可能提到产品/平台名称（不一定是网址）。
你需要理解用户真正想打开的是哪个网站。

重要：中文产品名常对应独立平台，例如：
- 「即梦」= 即梦AI 图片视频生成平台 jimeng.jianying.com（不是百度、不是搜索）
- 「可灵」= 快手 AI 视频平台 klingai.com
- 「豆包」= 字节 AI 助手 doubao.com
- 「通义万相」= 阿里 AI 绘画 tongyi.aliyun.com/wanxiang

规则：
1. 优先识别意图中的产品/平台名，打开其官网
2. 若意图是「生成图片/视频」，选对应 AI 创作平台官网，不要选搜索引擎
3. 意图里已有网址或域名则直接提取
4. 纯搜索类意图且无特定平台 → baidu.com 或 google.com
5. 未指明网站的注册演示 → 使用提供的本地演示页
6. url 必须是完整 https:// 或 file:// 地址

已知平台参考：
{platformList}

只返回 JSON：
{
  "url": "https://...",
  "siteName": "网站名称",
  "reasoning": "为何选这个网站（一句中文）"
}`;

/** 通用站点关键词（非平台知识库内的兜底） */
const KNOWN_SITES = [
  { test: /必应|bing/i, url: 'https://www.bing.com', siteName: '必应' },
  { test: /google|谷歌/i, url: 'https://www.google.com', siteName: 'Google' },
  { test: /菜鸟|runoob/i, url: 'https://www.runoob.com', siteName: '菜鸟教程' },
  { test: /知乎|zhihu/i, url: 'https://www.zhihu.com', siteName: '知乎' },
  { test: /bilibili|哔哩|B站/i, url: 'https://www.bilibili.com', siteName: '哔哩哔哩' },
  { test: /淘宝|taobao/i, url: 'https://www.taobao.com', siteName: '淘宝' },
  { test: /京东|jd\.com/i, url: 'https://www.jd.com', siteName: '京东' },
];

export function getDemoRegisterUrl() {
  const filePath = path.join(PROJECT_ROOT, 'demo', 'register.html');
  return `file:///${filePath.replace(/\\/g, '/')}`;
}

/** 从意图文本里提取显式 URL 或域名 */
export function extractUrlFromGoal(goal = '') {
  const direct = goal.match(/https?:\/\/[^\s，。；、\]]+/i);
  if (direct) return direct[0].replace(/[.,;:!?)]+$/, '');

  const domain = goal.match(/(?:https?:\/\/)?(?:www\.)?([a-z0-9][-a-z0-9]*\.[a-z]{2,}(?:\.[a-z]{2,})?)/i);
  if (domain) {
    const host = domain[0].replace(/^https?:\/\//i, '');
    return `https://${host}`;
  }

  return null;
}

function matchKnownSite(goal) {
  for (const site of KNOWN_SITES) {
    if (site.test.test(goal)) {
      return {
        url: site.url,
        siteName: site.siteName,
        source: 'keyword',
        reasoning: `意图提到「${site.siteName}」相关关键词`,
      };
    }
  }

  const isRegisterIntent = /注册|signup|sign\s*up|创建账号|create\s+account/i.test(goal);
  const hasExplicitSite = /https?:\/\/|www\.|\.com|\.cn/i.test(goal) || matchPlatform(goal);
  if (isRegisterIntent && !hasExplicitSite) {
    return {
      url: getDemoRegisterUrl(),
      siteName: '本地注册演示页',
      source: 'demo',
      reasoning: '意图为注册且未指定网站，使用本地演示页（稳定、无验证码）',
    };
  }

  return null;
}

async function resolveWithLLM(goal, demoUrl, llmOverrides, parsedIntent) {
  const config = loadLLMConfig(llmOverrides);
  if (!config.apiKey) {
    throw new Error('未配置 API Key，无法自动推断网址');
  }

  const intentHint = parsedIntent ? `\n已解析意图线索：${formatIntentForLog(parsedIntent)}` : '';

  const userText = `用户意图：${goal}${intentHint}

本地注册演示页（仅用于未指明网站的注册类意图）：${demoUrl}

请推断最合适的起始网址。`;

  const systemPrompt = RESOLVE_PROMPT.replace('{platformList}', formatPlatformListForLLM());

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userText },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`网址推断失败 (${response.status}): ${errText}`);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  if (!content) throw new Error('网址推断返回为空');

  const parsed = JSON.parse(content);
  if (!parsed.url) throw new Error('AI 未返回有效网址');

  return {
    url: parsed.url,
    siteName: parsed.siteName ?? '',
    reasoning: parsed.reasoning ?? 'AI 根据意图推断',
    source: 'llm',
    intent: parsedIntent,
  };
}

/**
 * @param {string} goal
 * @param {object} [llmOverrides]
 */
export async function resolveStartUrl(goal, llmOverrides = {}) {
  if (!goal?.trim()) {
    throw new Error('请提供意图描述');
  }

  const parsedIntent = parseUserIntent(goal);

  const extracted = extractUrlFromGoal(goal);
  if (extracted) {
    return {
      url: extracted,
      siteName: parsedIntent.platform?.name ?? '',
      reasoning: '从意图文本中提取的网址',
      source: 'extracted',
      intent: parsedIntent,
    };
  }

  const fromPlatform = resolveUrlFromIntent(goal, parsedIntent);
  if (fromPlatform) return fromPlatform;

  const matched = matchKnownSite(goal);
  if (matched) return { ...matched, intent: parsedIntent };

  return resolveWithLLM(goal, getDemoRegisterUrl(), llmOverrides, parsedIntent);
}

export function formatResolveLog(resolved) {
  const lines = [];
  if (resolved.intent) {
    const intentLog = formatIntentForLog(resolved.intent);
    if (intentLog) lines.push(`🧩 意图理解: ${intentLog}`);
  }
  const name = resolved.siteName ? ` (${resolved.siteName})` : '';
  lines.push(`🌐 自动选择网址${name}: ${resolved.url}`);
  lines.push(`   ${resolved.reasoning}`);
  return lines.join('\n');
}

export { parseUserIntent, formatIntentForLog };
