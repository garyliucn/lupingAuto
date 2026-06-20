/**
 * Stagehand 驱动 Agent：observe → 精准操作
 * https://github.com/browserbase/stagehand
 */

import { resetFocus, focusOnElement, mergeVisualConfig } from '../focus.js';
import { animateClickOn, animateMoveTo } from '../cursor-effects.js';
import { smoothScroll, isAtPageBottom } from './scroll-actions.js';
import {
  analyzeIntentForPage,
  extractGoalHints,
  formatPlanForLog,
} from './page-analyzer.js';
import { parseUserIntent, formatIntentForLog } from './platform-knowledge.js';
import { loadLLMConfig, decideNextInstruction } from './llm.js';
import { detectGoalComplete } from './loop-guard.js';
import { capturePageSnapshot } from './dom-snapshot.js';
import {
  createStagehandClient,
  closeStagehandClient,
  observeAction,
  actInstruction,
  selectorFromObserveResult,
} from './stagehand-client.js';
import {
  buildInstructionsFromPlan,
  defaultInstructionForIntent,
} from './instruction-builder.js';
import { maybeWaitForHuman } from './human-wait.js';

async function executeWithVisualFx(page, stagehand, instruction, visual) {
  const action = await observeAction(stagehand, page, instruction);

  if (action && selectorFromObserveResult(action)) {
    const selector = selectorFromObserveResult(action);
    const locator = page.locator(selector).first();
    const method = (action.method ?? action.action ?? 'click').toLowerCase();

    await focusOnElement(page, locator, { visual });
    await resetFocus(page, { visual });
    await locator.scrollIntoViewIfNeeded();

    if (method === 'click' || method === 'tap') {
      await animateClickOn(page, locator);
      await locator.click({ timeout: 10000 }).catch(() => locator.click({ force: true }));
      return `观察并点击: ${instruction}`;
    }

    const text = action.arguments?.[0] ?? action.text ?? action.value;
    if ((method === 'fill' || method === 'type') && text) {
      await animateMoveTo(page, locator);
      await locator.fill(String(text), { timeout: 10000 });
      return `观察并输入: ${text}`;
    }

    await animateClickOn(page, locator);
    await locator.click({ timeout: 10000 }).catch(() => {});
    return `观察并操作: ${instruction}`;
  }

  await actInstruction(stagehand, page, instruction);
  return `执行: ${instruction}`;
}

export async function runStagehandAgent(page, task) {
  const {
    goal,
    data = {},
    maxSteps = 30,
    llm: llmOverrides = {},
    actionDelay = 500,
    visual,
    focusZoom,
    skipPlanning = false,
    humanBridge,
  } = task;

  const visualConfig = mergeVisualConfig({ zoom: focusZoom, ...visual });
  const llmConfig = loadLLMConfig(llmOverrides);
  const parsedIntent = parseUserIntent(goal);
  const goalHints = extractGoalHints(goal);

  console.log(`\n🎯 意图: ${goal}`);
  console.log(`🧩 理解: ${formatIntentForLog(parsedIntent)}`);
  console.log(`🤘 引擎: Stagehand (observe/act) | 模型: ${llmConfig.model}`);

  let stagehand;
  try {
    stagehand = await createStagehandClient(llmOverrides);
  } catch (err) {
    if (err.code === 'STAGEHAND_NOT_INSTALLED') throw err;
    console.log(`⚠️ Stagehand 初始化失败: ${err.message}`);
    const { runGoalAgent } = await import('./runner.js');
    return runGoalAgent(page, task);
  }

  const history = [];
  let plan = null;
  let successCriteria = '';

  try {
    if (parsedIntent.scroll) {
      console.log('\n📜 按意图执行平滑滚动…');
      await resetFocus(page, { visual: visualConfig });
      await page.waitForTimeout(600);
      const scrollResult = await smoothScroll(page, parsedIntent.scroll);
      console.log(`   ✓ ${scrollResult}`);

      if (parsedIntent.action === 'scroll') {
        const reached =
          parsedIntent.scroll.target === 'bottom'
            ? await isAtPageBottom(page)
            : await page.evaluate(() => window.scrollY <= 80);
        if (reached) {
          console.log(`\n✅ 滚动任务完成`);
          return { success: true, steps: 1, summary: scrollResult, plan, engine: 'stagehand' };
        }
      }
    }

    if (!skipPlanning) {
      console.log('\n🧠 分析页面与意图…');
      await page.waitForTimeout(300);
      const initialDescription = (await capturePageSnapshot(page));
      const { formatSnapshotForLLM } = await import('./dom-snapshot.js');
      const pageDescription = formatSnapshotForLLM(initialDescription);

      try {
        plan = await analyzeIntentForPage(
          { goal, pageDescription, userData: data, goalHints },
          llmConfig
        );
        successCriteria = plan.successCriteria ?? '';
        console.log(formatPlanForLog(plan));
      } catch (err) {
        console.log(`⚠️ 规划跳过: ${err.message}`);
      }
      console.log('');
    }

    const queue = buildInstructionsFromPlan(plan, parsedIntent, goal);
    let queueIndex = 0;

    for (let step = 1; step <= maxSteps; step++) {
      await page.waitForTimeout(400);

      const snapshot = await capturePageSnapshot(page);

      if (await maybeWaitForHuman(page, snapshot, null, humanBridge)) {
        continue;
      }

      const autoDone = detectGoalComplete(snapshot, goal, successCriteria);
      if (autoDone.complete) {
        console.log(`\n✅ ${autoDone.reason}`);
        return { success: true, steps: step, summary: autoDone.reason, plan, engine: 'stagehand' };
      }

      let instruction;
      if (queueIndex < queue.length) {
        instruction = queue[queueIndex++];
      } else {
        const { formatSnapshotForLLM } = await import('./dom-snapshot.js');
        const pageDescription = formatSnapshotForLLM(snapshot);
        const decision = await decideNextInstruction(
          { goal, pageDescription, plan, goalHints, history, parsedIntent },
          llmConfig
        );
        if (decision.done) {
          console.log(`\n✅ ${decision.summary ?? '目标已完成'}`);
          return { success: true, steps: step, summary: decision.summary, plan, engine: 'stagehand' };
        }
        if (decision.blocked) {
          if (await maybeWaitForHuman(page, snapshot, decision, humanBridge)) {
            continue;
          }
          console.log(`\n⚠️ ${decision.summary ?? '无法继续'}`);
          return { success: false, steps: step, summary: decision.summary, blocked: true, plan, engine: 'stagehand' };
        }
        instruction = decision.instruction ?? defaultInstructionForIntent(parsedIntent, goal);
      }

      console.log(`── 步骤 ${step}/${maxSteps} ──`);
      console.log(`📋 指令: ${instruction}`);

      try {
        const result = await executeWithVisualFx(page, stagehand, instruction, visualConfig);
        history.push({ step, instruction, result });
        console.log(`   ✓ ${result}`);
        await page.waitForTimeout(actionDelay);
      } catch (err) {
        history.push({ step, instruction, result: `失败: ${err.message}` });
        console.log(`   ✗ ${err.message}`);
        try {
          await actInstruction(stagehand, page, instruction);
          console.log(`   ↻ Stagehand 直接 act 成功`);
        } catch (err2) {
          console.log(`   ✗ 回退 act 也失败: ${err2.message}`);
        }
      }
    }

    return {
      success: false,
      steps: maxSteps,
      summary: `已达到最大步数 (${maxSteps})`,
      plan,
      engine: 'stagehand',
    };
  } finally {
    await resetFocus(page, { visual: visualConfig });
    await closeStagehandClient(stagehand);
  }
}
