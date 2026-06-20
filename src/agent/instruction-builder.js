/**
 * 将结构化意图 / 计划转为 Stagehand 自然语言指令
 */

import { parseUserIntent } from './platform-knowledge.js';

export function buildInstructionsFromPlan(plan, parsedIntent, goal) {
  const instructions = [];
  const intent = parsedIntent ?? parseUserIntent(goal);

  if (intent.imagePrompt) {
    instructions.push(`在提示词或描述输入框中输入：${intent.imagePrompt}`);
    instructions.push('点击生成图片或开始创作按钮');
    instructions.push('等待图片生成完成');
    return instructions;
  }

  if (intent.searchQuery) {
    instructions.push(`在搜索框中输入：${intent.searchQuery}`);
    instructions.push('点击搜索按钮或按回车搜索');
    instructions.push('查看搜索结果');
    return instructions;
  }

  if (plan?.formData && Object.keys(plan.formData).length) {
    for (const [field, value] of Object.entries(plan.formData)) {
      instructions.push(`在${field}输入框中输入：${value}`);
    }
    if (intent.action === 'register' || /注册|提交/.test(goal)) {
      instructions.push('点击注册或提交按钮');
    }
    return instructions;
  }

  if (plan?.strategy?.length) {
    for (const step of plan.strategy) {
      if (/滚动|scroll/i.test(step)) continue;
      instructions.push(step);
    }
    if (instructions.length) return instructions;
  }

  return [];
}

export function defaultInstructionForIntent(intent, goal) {
  if (intent.action === 'register') {
    return '填写注册表单所有必填项并点击注册按钮';
  }
  if (intent.action === 'search' && intent.searchQuery) {
    return `搜索「${intent.searchQuery}」并查看结果`;
  }
  if (intent.action === 'generate_image' && intent.imagePrompt) {
    return `在绘图提示词框输入「${intent.imagePrompt}」并点击生成`;
  }
  return goal;
}
