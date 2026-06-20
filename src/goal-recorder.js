import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { injectFocusStyles } from './focus.js';
import { injectCursorEffects } from './cursor-effects.js';
import { setupRecordingFx, reinjectFx } from './fx-effects.js';
import { runAgent } from './agent/dispatcher.js';
import { dismissOverlays } from './agent/overlays.js';
import { resolveStartUrl, formatResolveLog } from './agent/site-resolver.js';

/**
 * 根据自然语言目标自动操作并录制视频
 */
export async function recordGoal(task, options) {
  const {
    outputDir,
    width = task.viewport?.width ?? 1280,
    height = task.viewport?.height ?? 720,
    headless = false,
    slowMo = task.slowMo ?? 150,
    videoName,
  } = options;

  fs.mkdirSync(outputDir, { recursive: true });

  const browser = await chromium.launch({ headless, slowMo });
  const context = await browser.newContext({
    viewport: { width, height },
    recordVideo: { dir: outputDir, size: { width, height } },
    locale: task.locale ?? 'zh-CN',
  });

  const page = await context.newPage();
  const fxCfg = await setupRecordingFx(page, task.effects);
  if (!task.visual && fxCfg.visual) task.visual = fxCfg.visual;

  await injectFocusStyles(page);
  await injectCursorEffects(page);

  const fxLabel = task.effects?.preset || 'cinema';
  console.log(`\n开始智能录屏`);
  console.log(`视口: ${width}x${height} | 特效: ${fxLabel} | 输出: ${outputDir}`);

  let result;
  try {
    if (!task.url?.trim()) {
      const resolved = await resolveStartUrl(task.goal, task.llm);
      task.url = resolved.url;
      task.resolvedSite = resolved;
      console.log(formatResolveLog(resolved));
    }

    await page.goto(task.url, {
      waitUntil: 'domcontentloaded',
      timeout: task.timeout ?? 60000,
    });
    await reinjectFx(page, task.effects);
    await injectCursorEffects(page);
    await page.waitForTimeout(task.startWait ?? 1000);

    console.log('处理 Cookie/遮罩弹窗...');
    await dismissOverlays(page);

    result = await runAgent(page, { ...task, humanBridge: options.humanBridge });

    const tailWait = task.tailWait ?? 2000;
    await page.waitForTimeout(tailWait);
  } finally {
    await context.close();
    await browser.close();
  }

  const videoPath = finalizeVideo(outputDir, videoName ?? sanitizeName(task.goal));
  console.log(`\n🎬 录制完成: ${videoPath}`);
  return { videoPath, result };
}

function finalizeVideo(outputDir, name) {
  const files = fs
    .readdirSync(outputDir)
    .filter((f) => f.endsWith('.webm'))
    .map((f) => ({ name: f, mtime: fs.statSync(path.join(outputDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  if (files.length === 0) throw new Error('未找到录制视频文件');

  const src = path.join(outputDir, files[0].name);
  const dest = path.join(outputDir, `${name}.webm`);
  if (src !== dest) fs.renameSync(src, dest);
  return dest;
}

function sanitizeName(text) {
  return text.slice(0, 40).replace(/[<>:"/\\|?*]/g, '_');
}
