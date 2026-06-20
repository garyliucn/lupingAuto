#!/usr/bin/env node

import { Command } from 'commander';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import YAML from 'yaml';
import { loadEnv } from './env.js';
import { recordScenario } from './recorder.js';
import { recordGoal } from './goal-recorder.js';

loadEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const program = new Command();

program
  .name('luping')
  .description('智能网页录屏 - 用自然语言描述目标，AI 自动完成操作并录制')
  .version('0.1.0');

program
  .command('record')
  .description('根据场景文件录制网页操作视频')
  .requiredOption('-s, --scenario <file>', '场景配置文件路径 (YAML/JSON)')
  .option('-o, --output <dir>', '视频输出目录', path.resolve(__dirname, '../output'))
  .option('--headless', '无头模式运行（不显示浏览器窗口）', false)
  .option('-w, --width <number>', '视口宽度', '1280')
  .option('-h, --height <number>', '视口高度', '720')
  .option('--name <string>', '输出视频文件名')
  .action(async (opts) => {
    const scenarioPath = path.resolve(opts.scenario);
    if (!fs.existsSync(scenarioPath)) {
      console.error(`场景文件不存在: ${scenarioPath}`);
      process.exit(1);
    }

    const raw = fs.readFileSync(scenarioPath, 'utf-8');
    const scenario =
      scenarioPath.endsWith('.json') ? JSON.parse(raw) : YAML.parse(raw);

    if (!scenario?.actions?.length) {
      console.error('场景文件缺少 actions 配置');
      process.exit(1);
    }

    try {
      await recordScenario(scenario, {
        outputDir: path.resolve(opts.output),
        width: parseInt(opts.width, 10),
        height: parseInt(opts.height, 10),
        headless: opts.headless,
        videoName: opts.name,
      });
    } catch (err) {
      console.error('\n录制失败:', err.message);
      process.exit(1);
    }
  });

program
  .command('auto')
  .description('智能录屏：用自然语言描述目标，AI 自动完成操作并录制')
  .option('-u, --url <url>', '起始网页 URL')
  .option('-g, --goal <text>', '要完成的目标，如"完成注册流程"')
  .option('-f, --file <file>', '目标配置文件 (YAML)，可包含 url/goal/data')
  .option('-o, --output <dir>', '视频输出目录', path.resolve(__dirname, '../output'))
  .option('--headless', '无头模式', false)
  .option('-w, --width <number>', '视口宽度', '1280')
  .option('--height <number>', '视口高度', '720')
  .option('--name <string>', '输出视频文件名')
  .option('--max-steps <number>', '最大操作步数', '30')
  .option('--model <string>', 'AI 模型名称')
  .option('--no-vision', '不发送截图给 AI（纯文本模型）')
  .action(async (opts) => {
    let task;

    if (opts.file) {
      const filePath = path.resolve(opts.file);
      if (!fs.existsSync(filePath)) {
        console.error(`配置文件不存在: ${filePath}`);
        process.exit(1);
      }
      const raw = fs.readFileSync(filePath, 'utf-8');
      task = filePath.endsWith('.json') ? JSON.parse(raw) : YAML.parse(raw);
    } else {
      if (!opts.goal) {
        console.error('请提供 --goal（意图），或使用 --file 指定配置文件');
        console.error('\n示例:');
        console.error('  npm run record -- auto -g "在词霸查 artificial intelligence"');
        console.error('  npm run record -- auto -u https://example.com -g "完成注册"');
        console.error('  npm run record -- auto -f goals/demo-register-intent.yaml');
        process.exit(1);
      }
      task = { goal: opts.goal };
      if (opts.url) task.url = opts.url;
    }

    if (!task.goal) {
      console.error('任务缺少 goal（意图描述）');
      process.exit(1);
    }

    task.maxSteps = task.maxSteps ?? parseInt(opts.maxSteps, 10);
    if (opts.model) {
      task.llm = { ...task.llm, model: opts.model };
    }
    if (opts.vision === false) {
      task.llm = { ...task.llm, useVision: false };
    }

    try {
      const { videoPath, result } = await recordGoal(task, {
        outputDir: path.resolve(opts.output),
        width: parseInt(opts.width, 10),
        height: parseInt(opts.height, 10),
        headless: opts.headless,
        videoName: opts.name,
      });

      if (!result.success) {
        console.log(`\n⚠️ 任务未完全完成: ${result.summary}`);
        console.log(`视频已保存: ${videoPath}`);
        process.exit(result.blocked ? 2 : 1);
      }
    } catch (err) {
      console.error('\n录制失败:', err.message);
      process.exit(1);
    }
  });

program
  .command('init')
  .description('生成示例场景文件')
  .option('-o, --output <file>', '输出路径', 'scenarios/example.yaml')
  .action((opts) => {
    const examplePath = path.resolve(opts.output);
    fs.mkdirSync(path.dirname(examplePath), { recursive: true });

    const example = `name: 示例录屏场景
description: 演示打开网页、点击链接、选中内容的自动跟焦录屏

viewport:
  width: 1280
  height: 720

defaults:
  focusZoom: 1.35      # 跟焦缩放倍数
  highlight: true      # 是否高亮目标元素

tailWait: 2000         # 录制结束前的停留时间(ms)
slowMo: 80             # 操作间隔，使画面更易跟随

actions:
  - type: goto
    name: 打开目标网页
    url: https://example.com
    wait: 1000

  - type: click
    name: 点击"更多信息"链接
    selector: a
    wait: 1500

  - type: select
    name: 选中页面标题文字
    selector: h1
    wait: 2000

  - type: resetFocus
    name: 恢复全屏视图
`;

    fs.writeFileSync(examplePath, example, 'utf-8');
    console.log(`已生成示例场景: ${examplePath}`);
    console.log(`运行: npm run record -- record -s ${opts.output}`);
  });

program.parse();
