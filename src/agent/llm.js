/**
 * OpenAI 兼容 API 调用（支持视觉截图）
 */

const SYSTEM_PROMPT = `你是一个智能网页操作助手。用户用口语描述意图，可能提到产品名（如「即梦」= AI绘图平台）、创作内容（如「赛车图片」= 绘图提示词）。

核心能力：
1. 结合意图线索（平台、动作、提示词）理解用户真正想做什么
2. 阅读页面标题、表单、label、placeholder、按钮文字，理解每个元素作用
3. AI 创作平台：在提示词/描述框填入 imagePrompt，点击生成/创作/立即生成
4. 填写表单时将字段 label 与 formData 语义匹配（「提示词」「搜索词」「用户名」等）
5. 意图里的搜索词、绘图提示词、商品名等优先填入对应输入框
6. 先处理 Cookie 等遮挡，再执行主任务
7. 输入框直接用 type，不要先 click 再 type
8. 元素 value 已正确则跳过；不要重复相同操作
9. 达到成功标准返回 done；遇到登录/验证码等人机验证返回 blocked（系统会暂停等待用户手动完成）
10. 滚动类意图：用 scroll_smooth / scroll_to_bottom / scroll_to_top 一次性匀速滚完，不要多次小步 scroll 或 click
11. 「慢慢滚到底部」= scroll_to_bottom + speed slow，全程连续匀速，不要分段
12. 只返回 JSON，不要 markdown

可用 action：click, type, select_option, press, scroll, scroll_smooth, scroll_to_bottom, scroll_to_top, wait, done, blocked

滚动 action 参数：
- scroll_to_bottom / scroll_to_top：无需 ref，自动匀速滚到页面顶/底
- scroll_smooth：target 为 top|bottom，speed 为 slow|normal|fast，可选 duration(毫秒)

返回格式：
{
  "thought": "简短中文：读懂了什么、为何选这一步",
  "action": "click|type|...",
  "ref": 0,
  "text": "",
  "target": "bottom",
  "speed": "slow",
  "option": "",
  "key": "Enter",
  "duration": 1000,
  "done": false,
  "summary": "完成或受阻说明"
}`;

/**
 * @param {object} params
 * @param {string} params.goal
 * @param {string} params.pageDescription
 * @param {object} [params.data]
 * @param {object} [params.plan]
 * @param {object} [params.goalHints]
 * @param {Array} params.history
 * @param {string} [params.screenshotBase64]
 * @param {object} config
 */
export async function decideNextAction(params, config) {
  const { goal, pageDescription, data, plan, goalHints, history, screenshotBase64 } = params;
  const { apiKey, baseUrl, model, useVision } = config;

  if (!apiKey) {
    throw new Error(
      '未配置 API Key。请在 .env 中设置 DEEPSEEK_API_KEY（或 OPENAI_API_KEY）\n' +
        '获取地址: https://platform.deepseek.com/api_keys'
    );
  }

  const planSection = plan
    ? `\n\n${typeof plan === 'string' ? plan : formatPlanInline(plan)}`
    : '';

  const dataSection = data && Object.keys(data).length
    ? `\n\n可用数据（按字段含义匹配到输入框）：\n${Object.entries(data)
        .map(([k, v]) => `- ${k}: ${v}`)
        .join('\n')}`
    : '';

  const hintsSection = goalHints && Object.keys(goalHints).length
    ? `\n\n意图线索：${JSON.stringify(goalHints)}`
    : '';

  const historySection = history.length
    ? `\n\n已执行步骤（勿重复）：\n${history
        .map((h) => h.line ?? `${h.step}. [${h.action}] ${h.thought}`)
        .join('\n')}`
    : '';

  const userText = `用户意图：${goal}${planSection}${dataSection}${hintsSection}

当前页面：
${pageDescription}${historySection}

请读懂页面，决定下一步操作以达成意图。`;

  const userContent = useVision && screenshotBase64
    ? [
        { type: 'text', text: userText },
        {
          type: 'image_url',
          image_url: { url: `data:image/png;base64,${screenshotBase64}`, detail: 'high' },
        },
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
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`AI 请求失败 (${response.status}): ${errText}`);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('AI 返回为空');
  }

  try {
    return JSON.parse(content);
  } catch {
    throw new Error(`AI 返回非 JSON: ${content}`);
  }
}

function formatPlanInline(plan) {
  return [
    '【执行计划】',
    `页面: ${plan.pageType ?? ''}`,
    `理解: ${plan.understanding ?? ''}`,
    `成功标准: ${plan.successCriteria ?? ''}`,
    plan.strategy?.length ? `步骤: ${plan.strategy.join(' → ')}` : '',
    plan.hints ? `提示: ${plan.hints}` : '',
  ].filter(Boolean).join('\n');
}

export function loadLLMConfig(overrides = {}) {
  const apiKey =
    overrides.apiKey ??
    process.env.DEEPSEEK_API_KEY ??
    process.env.OPENAI_API_KEY ??
    '';

  const baseUrl = (
    overrides.baseUrl ??
    process.env.OPENAI_BASE_URL ??
    'https://api.deepseek.com/v1'
  ).replace(/\/$/, '');

  const model = overrides.model ?? process.env.OPENAI_MODEL ?? 'deepseek-chat';

  let useVision = overrides.useVision;
  if (useVision === undefined) {
    if (process.env.OPENAI_VISION === 'false') {
      useVision = false;
    } else if (process.env.OPENAI_VISION === 'true') {
      useVision = true;
    } else {
      useVision = !/deepseek/i.test(model);
    }
  }

  return { apiKey, baseUrl, model, useVision };
}

const INSTRUCTION_PROMPT = `你是网页自动化指令生成器。根据用户意图和当前页面，生成下一步的**自然语言操作指令**（给 Stagehand observe/act 使用）。

要求：
1. 每次只返回一条具体可执行的指令（如「在搜索框输入 hello」「点击注册按钮」）
2. 指令要描述清楚操作目标和内容，不要返回 CSS 选择器
3. 若目标已完成返回 done: true
4. 验证码等无法自动完成返回 blocked: true
5. 不要重复已执行过的相同指令

返回 JSON：
{
  "thought": "简短思考",
  "instruction": "下一步自然语言指令",
  "done": false,
  "blocked": false,
  "summary": "完成或受阻说明"
}`;

/** Stagehand 模式：生成自然语言单步指令 */
export async function decideNextInstruction(params, config) {
  const { goal, pageDescription, plan, goalHints, history, parsedIntent } = params;
  const { apiKey, baseUrl, model } = config;

  const historySection = history.length
    ? `\n\n已执行：\n${history.map((h) => `${h.step}. ${h.instruction} → ${h.result}`).join('\n')}`
    : '';

  const intentSection = parsedIntent
    ? `\n\n意图解析：${JSON.stringify({
        platform: parsedIntent.platform?.name,
        action: parsedIntent.action,
        imagePrompt: parsedIntent.imagePrompt,
        searchQuery: parsedIntent.searchQuery,
      })}`
    : '';

  const userText = `用户意图：${goal}
${plan ? `\n计划：${typeof plan === 'string' ? plan : formatPlanInline(plan)}` : ''}
${goalHints ? `\n线索：${JSON.stringify(goalHints)}` : ''}
${intentSection}

当前页面：
${pageDescription}${historySection}

请生成下一步自然语言操作指令。`;

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: INSTRUCTION_PROMPT },
        { role: 'user', content: userText },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`AI 请求失败 (${response.status}): ${await response.text()}`);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI 返回为空');
  return JSON.parse(content);
}
