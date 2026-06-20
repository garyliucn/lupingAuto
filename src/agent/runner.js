import { capturePageSnapshot, formatSnapshotForLLM } from './dom-snapshot.js';
import { decideNextAction, loadLLMConfig } from './llm.js';
import { executeAgentAction } from './executor.js';
import { resetFocus } from '../focus.js';
import { smoothScroll, isAtPageBottom } from './scroll-actions.js';
import {
  actionSignature,
  detectGoalComplete,
  isRepeatedAction,
  isImmediateRepeat,
  buildHistoryLine,
} from './loop-guard.js';
import {
  analyzeIntentForPage,
  extractGoalHints,
  mergeAgentData,
  formatPlanForLog,
  formatPlanForLLM,
} from './page-analyzer.js';
import { parseUserIntent, formatIntentForLog } from './platform-knowledge.js';
import { maybeWaitForHuman } from './human-wait.js';

export async function runGoalAgent(page, task, options = {}) {
  const {
    goal,
    data = {},
    maxSteps = 30,
    llm: llmOverrides = {},
    actionDelay = 400,
    visual,
    focusZoom,
    skipPlanning = false,
    humanBridge,
  } = task;

  const visualConfig = { zoom: focusZoom, ...visual };
  const llmConfig = loadLLMConfig(llmOverrides);
  const history = [];
  const goalHints = extractGoalHints(goal);
  const parsedIntent = parseUserIntent(goal);

  console.log(`\n🎯 意图: ${goal}`);
  const intentLog = formatIntentForLog(parsedIntent);
  if (intentLog) console.log(`🧩 理解: ${intentLog}`);
  if (Object.keys(goalHints).length) {
    console.log(`🔍 线索: ${JSON.stringify(goalHints)}`);
  }
  console.log(`🤖 模型: ${llmConfig.model} | 视觉: ${llmConfig.useVision ? '开' : '关'} | 电影效果: ${visualConfig.mode ?? 'cinema'} | 最多 ${maxSteps} 步`);

  let effectiveData = { ...data };
  let plan = null;
  let successCriteria = '';

  if (parsedIntent.imagePrompt) {
    effectiveData['提示词'] = effectiveData['提示词'] ?? parsedIntent.imagePrompt;
    effectiveData['绘图提示词'] = effectiveData['绘图提示词'] ?? parsedIntent.imagePrompt;
  }
  if (parsedIntent.searchQuery) {
    effectiveData['搜索词'] = effectiveData['搜索词'] ?? parsedIntent.searchQuery;
  }
  if (!skipPlanning) {
    console.log('\n🧠 分析页面与意图…');
    await page.waitForTimeout(300);
    const initialSnapshot = await capturePageSnapshot(page);
    const initialDescription = formatSnapshotForLLM(initialSnapshot);

    let planningScreenshot;
    if (llmConfig.useVision) {
      const buffer = await page.screenshot({ type: 'png' });
      planningScreenshot = buffer.toString('base64');
    }

    try {
      plan = await analyzeIntentForPage(
        { goal, pageDescription: initialDescription, userData: data, goalHints, screenshotBase64: planningScreenshot },
        llmConfig
      );
      effectiveData = mergeAgentData(data, plan.formData ?? {});
      successCriteria = plan.successCriteria ?? '';
      console.log(formatPlanForLog(plan));
      if (Object.keys(effectiveData).length) {
        console.log(`📦 将使用数据: ${Object.entries(effectiveData).map(([k, v]) => `${k}=${v}`).join(', ')}`);
      }
    } catch (err) {
      console.log(`⚠️ 意图分析跳过: ${err.message}，将直接逐步执行`);
    }
    console.log('');
  } else if (Object.keys(data).length) {
    console.log(`📋 测试数据: ${Object.keys(data).join(', ')}`);
  }

  const planText = formatPlanForLLM(plan);

  if (parsedIntent.scroll) {
    console.log('\n📜 按意图执行平滑滚动…');
    await resetFocus(page, { visual: visualConfig });
    await page.waitForTimeout(600);
    try {
      const scrollResult = await smoothScroll(page, parsedIntent.scroll);
      console.log(`   ✓ ${scrollResult}`);

      if (parsedIntent.action === 'scroll') {
        const reached =
          parsedIntent.scroll.target === 'bottom'
            ? await isAtPageBottom(page)
            : await page.evaluate(() => window.scrollY <= 80);

        if (reached) {
          console.log(`\n✅ 已${parsedIntent.scroll.target === 'bottom' ? '滚动到页面底部' : '回到页面顶部'}`);
          await resetFocus(page, { visual: visualConfig });
          return {
            success: true,
            steps: 1,
            summary: scrollResult,
            plan,
          };
        }
      }
    } catch (err) {
      console.log(`   ✗ 滚动失败: ${err.message}，改由 AI 逐步执行`);
    }
    console.log('');
  }

  for (let step = 1; step <= maxSteps; step++) {
    await page.waitForTimeout(400);

    const snapshot = await capturePageSnapshot(page);
    const pageDescription = formatSnapshotForLLM(snapshot);

    if (await maybeWaitForHuman(page, snapshot, null, humanBridge)) {
      continue;
    }

    const autoDone = detectGoalComplete(snapshot, goal, successCriteria);
    if (autoDone.complete) {
      console.log(`── 步骤 ${step}/${maxSteps} ──`);
      console.log(`✅ 自动检测: ${autoDone.reason}，目标已完成`);
      await resetFocus(page, { visual: visualConfig });
      return { success: true, steps: step, summary: autoDone.reason, plan };
    }

    let screenshotBase64;
    if (llmConfig.useVision) {
      const buffer = await page.screenshot({ type: 'png' });
      screenshotBase64 = buffer.toString('base64');
    }

    console.log(`── 步骤 ${step}/${maxSteps} ──`);
    console.log(`📄 ${snapshot.title} | ${snapshot.url}`);

    const decision = await decideNextAction(
      { goal, pageDescription, data: effectiveData, plan: planText, goalHints, history, screenshotBase64 },
      llmConfig
    );

    console.log(`💭 ${decision.thought}`);
    console.log(`▶ ${decision.action}${decision.ref != null ? ` [${decision.ref}]` : ''}${decision.text ? ` "${decision.text}"` : ''}`);

    const signature = actionSignature(decision);
    const entry = {
      step,
      thought: decision.thought,
      action: decision.action,
      signature,
      line: '',
    };

    if (decision.done || decision.action === 'done') {
      entry.line = buildHistoryLine({ ...entry, result: '完成' });
      history.push(entry);
      console.log(`\n✅ ${decision.summary ?? '目标已完成'}`);
      await resetFocus(page, { visual: visualConfig });
      return { success: true, steps: step, summary: decision.summary, plan };
    }

    if (decision.action === 'blocked') {
      if (await maybeWaitForHuman(page, snapshot, decision, humanBridge)) {
        continue;
      }
      console.log(`\n⚠️ ${decision.summary ?? '无法继续'}`);
      await resetFocus(page, { visual: visualConfig });
      return { success: false, steps: step, summary: decision.summary, blocked: true, plan };
    }

    if (isImmediateRepeat(history, decision) || isRepeatedAction(history, decision, 2)) {
      entry.action = 'skip';
      entry.thought = `跳过重复操作: ${decision.action} [${decision.ref ?? ''}]`;
      entry.line = buildHistoryLine({ ...entry, result: '已跳过重复' });
      history.push(entry);
      console.log(`   ⏭ 跳过重复操作，等待 AI 换下一步`);
      continue;
    }

    try {
      const result = await executeAgentAction(page, decision, { actionDelay, visual: visualConfig });
      entry.line = buildHistoryLine({ ...entry, result });
      history.push(entry);
      console.log(`   ✓ ${result}`);

      const after = await capturePageSnapshot(page);
      const doneAfter = detectGoalComplete(after, goal, successCriteria);
      if (doneAfter.complete) {
        console.log(`\n✅ 操作后检测: ${doneAfter.reason}`);
        await resetFocus(page, { visual: visualConfig });
        return { success: true, steps: step, summary: doneAfter.reason, plan };
      }
    } catch (err) {
      entry.line = buildHistoryLine({ ...entry, result: `失败: ${err.message}` });
      history.push(entry);
      console.log(`   ✗ 执行失败: ${err.message}`);
    }
  }

  await resetFocus(page, { visual: visualConfig });
  return {
    success: false,
    steps: maxSteps,
    summary: `已达到最大步数 (${maxSteps})，目标可能未完全完成`,
    plan,
  };
}
