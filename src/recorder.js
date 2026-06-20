import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { injectFocusStyles } from './focus.js';
import { injectCursorEffects } from './cursor-effects.js';
import { setupRecordingFx } from './fx-effects.js';
import { executeScenario } from './actions.js';

/**
 * @typedef {object} RecordOptions
 * @property {string} outputDir - 视频输出目录
 * @property {number} [width=1280]
 * @property {number} [height=720]
 * @property {boolean} [headless=false]
 * @property {number} [slowMo=0]
 * @property {string} [videoName] - 输出文件名（不含扩展名）
 */

/**
 * 根据场景配置录制网页操作视频
 * @param {object} scenario
 * @param {RecordOptions} options
 * @returns {Promise<string>} 最终视频文件路径
 */
export async function recordScenario(scenario, options) {
  const {
    outputDir,
    width = scenario.viewport?.width ?? 1280,
    height = scenario.viewport?.height ?? 720,
    headless = false,
    slowMo = scenario.slowMo ?? 100,
    videoName,
  } = options;

  fs.mkdirSync(outputDir, { recursive: true });

  const browser = await chromium.launch({ headless, slowMo });

  const context = await browser.newContext({
    viewport: { width, height },
    recordVideo: {
      dir: outputDir,
      size: { width, height },
    },
    locale: scenario.locale ?? 'zh-CN',
  });

  const page = await context.newPage();
  await setupRecordingFx(page, scenario.effects);
  await injectFocusStyles(page);
  await injectCursorEffects(page);

  console.log(`\n开始录制: ${scenario.name ?? '未命名场景'}`);
  console.log(`视口: ${width}x${height} | 输出: ${outputDir}\n`);

  try {
    await executeScenario(page, scenario);
    // 录制结束后停留片刻，方便观看最终画面
    const tailWait = scenario.tailWait ?? 1500;
    await page.waitForTimeout(tailWait);
  } finally {
    await context.close();
    await browser.close();
  }

  // Playwright 录制的视频在 context 关闭后写入临时目录，找到最新文件并重命名
  const videoPath = await finalizeVideo(outputDir, videoName ?? scenario.name ?? 'recording');
  console.log(`\n录制完成: ${videoPath}`);
  return videoPath;
}

/**
 * 将 Playwright 生成的 webm 视频重命名为目标文件名
 */
async function finalizeVideo(outputDir, name) {
  const files = fs
    .readdirSync(outputDir)
    .filter((f) => f.endsWith('.webm'))
    .map((f) => ({
      name: f,
      mtime: fs.statSync(path.join(outputDir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  if (files.length === 0) {
    throw new Error('未找到录制视频文件');
  }

  const src = path.join(outputDir, files[0].name);
  const safeName = name.replace(/[<>:"/\\|?*]/g, '_');
  const dest = path.join(outputDir, `${safeName}.webm`);

  if (src !== dest) {
    fs.renameSync(src, dest);
  }
  return dest;
}
