/**
 * 从用户意图 + 页面结构推断执行计划与表单数据
 */

import { intentToGoalHints, parseUserIntent } from './platform-knowledge.js';

const PLANNING_PROMPT = `你是网页任务规划专家。用户只给出自然语言意图，不会写操作步骤。
意图里可能包含产品/平台名（如「即梦」是 AI 绘图平台，不是普通词语）、创作内容（如「赛车图片」是绘图提示词）。

要求：
1. 结合「意图线索」理解用户真正想做什么（打开某平台、生成图片、搜索、注册等）
2. 阅读页面标题、结构、表单字段、按钮，理解当前页面类型
3. AI 创作平台：找到提示词/描述输入框，填入 imagePrompt；点击生成/创作按钮
4. 将用户意图翻译为具体可验证的成功标准
5. 从意图中提取明确信息；引号内容优先
6. 用户未提供的数据，根据字段 label/placeholder 自动生成合理值
7. formData 的 key 用字段含义（如「提示词」「搜索词」），value 为要填写的内容
8. 滚动浏览类意图：策略应写「一次性缓慢匀速滚动到页面底部」，不要拆成多次小滚动
9. 策略步骤用简短中文，描述操作顺序

只返回 JSON：
{
  "pageType": "页面类型简述",
  "understanding": "对页面与意图的理解（2-3句）",
  "successCriteria": "怎样算完成",
  "formData": { "字段含义": "填写值" },
  "strategy": ["步骤1", "步骤2"],
  "hints": "给执行阶段的额外提示"
}`;

/** 从目标文案提取结构化意图线索 */
export function extractGoalHints(goal = '') {
  return intentToGoalHints(parseUserIntent(goal));
}

export function mergeAgentData(userData = {}, suggestedData = {}) {
  return { ...suggestedData, ...userData };
}

/**
 * @param {object} params
 * @param {string} params.goal
 * @param {string} params.pageDescription
 * @param {object} [params.userData]
 * @param {object} [params.goalHints]
 * @param {string} [params.screenshotBase64]
 */
export async function analyzeIntentForPage(params, config) {
  const { goal, pageDescription, userData = {}, goalHints = {}, screenshotBase64 } = params;
  const { apiKey, baseUrl, model, useVision } = config;

  const userDataSection = Object.keys(userData).length
    ? `\n用户已提供的补充数据（优先使用，勿覆盖）：\n${Object.entries(userData)
        .map(([k, v]) => `- ${k}: ${v}`)
        .join('\n')}`
    : '\n用户未提供测试数据，请根据页面字段自动生成。';

  const hintsSection = Object.keys(goalHints).length
    ? `\n从意图提取的线索：\n${JSON.stringify(goalHints, null, 2)}`
    : '';

  const userText = `用户意图：${goal}${userDataSection}${hintsSection}

当前页面：
${pageDescription}

请分析页面并生成执行计划。`;

  const userContent = useVision && screenshotBase64
    ? [
        { type: 'text', text: userText },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${screenshotBase64}`, detail: 'high' } },
      ]
    : userText;

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PLANNING_PROMPT },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`意图分析失败 (${response.status}): ${errText}`);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  if (!content) throw new Error('意图分析返回为空');

  try {
    return JSON.parse(content);
  } catch {
    throw new Error(`意图分析返回非 JSON: ${content}`);
  }
}

export function formatPlanForLog(plan) {
  const lines = [
    `📋 页面类型: ${plan.pageType ?? '未知'}`,
    `💡 ${plan.understanding ?? ''}`,
    `🎯 成功标准: ${plan.successCriteria ?? ''}`,
  ];
  if (plan.strategy?.length) {
    lines.push(`📝 策略: ${plan.strategy.join(' → ')}`);
  }
  if (plan.formData && Object.keys(plan.formData).length) {
    lines.push(`📦 数据: ${Object.entries(plan.formData).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  }
  return lines.join('\n');
}

export function formatPlanForLLM(plan) {
  if (!plan) return '';
  return [
    '【执行计划】',
    `页面类型: ${plan.pageType ?? ''}`,
    `理解: ${plan.understanding ?? ''}`,
    `成功标准: ${plan.successCriteria ?? ''}`,
    plan.strategy?.length ? `建议步骤: ${plan.strategy.join(' → ')}` : '',
    plan.hints ? `提示: ${plan.hints}` : '',
  ].filter(Boolean).join('\n');
}
