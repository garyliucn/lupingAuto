/**
 * Agent 调度：优先 Stagehand，回退内置 ref-based Agent
 */

export async function runAgent(page, task, options = {}) {
  const mode = task.agentMode ?? process.env.AGENT_MODE ?? 'stagehand';

  if (mode === 'legacy') {
    const { runGoalAgent } = await import('./runner.js');
    return runGoalAgent(page, task, options);
  }

  try {
    const { runStagehandAgent } = await import('./stagehand-agent.js');
    return await runStagehandAgent(page, task, options);
  } catch (err) {
    if (err.code === 'STAGEHAND_NOT_INSTALLED') {
      console.log('\n⚠️ Stagehand 未安装，使用内置 Agent');
      console.log('   安装: npm install @browserbasehq/stagehand zod\n');
      const { runGoalAgent } = await import('./runner.js');
      return runGoalAgent(page, task, options);
    }
    throw err;
  }
}
