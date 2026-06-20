/**
 * Stagehand 客户端（@browserbasehq/stagehand）
 * 用 observe / act / extract 做精准元素识别与自然语言操作
 */

import { loadLLMConfig } from './llm.js';

let stagehandModule = null;

export async function loadStagehandModule() {
  if (stagehandModule) return stagehandModule;
  try {
    stagehandModule = await import('@browserbasehq/stagehand');
    return stagehandModule;
  } catch {
    const err = new Error(
      '未安装 Stagehand。请运行: npm install @browserbasehq/stagehand zod\n' +
        '项目: https://github.com/browserbase/stagehand'
    );
    err.code = 'STAGEHAND_NOT_INSTALLED';
    throw err;
  }
}

export async function isStagehandAvailable() {
  try {
    await loadStagehandModule();
    return true;
  } catch {
    return false;
  }
}

/**
 * 创建 Stagehand 实例（LOCAL + DeepSeek/OpenAI 兼容 API）
 * act/observe 时传入现有 Playwright page，录屏仍用原有浏览器
 */
export async function createStagehandClient(llmOverrides = {}) {
  const { Stagehand } = await loadStagehandModule();
  const llm = loadLLMConfig(llmOverrides);

  const stagehand = new Stagehand({
    env: 'LOCAL',
    verbose: 0,
    domSettleTimeout: 2500,
    model: {
      modelName: llm.model,
      apiKey: llm.apiKey,
      baseURL: llm.baseUrl,
    },
    localBrowserLaunchOptions: {
      headless: true,
    },
  });

  await stagehand.init();
  return stagehand;
}

export async function closeStagehandClient(stagehand) {
  try {
    await stagehand?.close?.();
  } catch { /* ignore */ }
}

/** 从 observe 结果解析 Playwright 可用的选择器 */
export function selectorFromObserveResult(action) {
  if (!action) return null;
  return (
    action.selector
    ?? action.xpath
    ?? action.locator
    ?? (action.element ? `[data-stagehand-id="${action.element}"]` : null)
  );
}

/**
 * observe：用自然语言在页面上定位可执行元素
 */
export async function observeAction(stagehand, page, instruction) {
  const result = await stagehand.observe(instruction, { page });
  const actions = Array.isArray(result) ? result : result?.actions ?? [result].filter(Boolean);
  return actions[0] ?? null;
}

/**
 * act：自然语言执行单步（由 Stagehand 内部完成元素定位+操作）
 */
export async function actInstruction(stagehand, page, instruction) {
  return stagehand.act(instruction, { page });
}
