import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import YAML from 'yaml';
import { loadEnv } from './env.js';
import { RecordingJob, buildTaskFromForm, buildOptionsFromForm, FX_PRESETS } from './recording-job.js';

loadEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const UI_DIR = path.join(ROOT, 'ui');
const GOALS_DIR = path.join(ROOT, 'goals');
const OUTPUT_DIR = path.join(ROOT, 'output');
const PORT = Number(process.env.LUPING_UI_PORT) || 3847;

let currentJob = null;
const logBuffer = [];

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf-8')) : {});
      } catch (e) {
        reject(new Error('JSON 解析失败'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, filePath) {
  const ext = path.extname(filePath);
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.webm': 'video/webm',
    '.svg': 'image/svg+xml',
  };
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const headers = { 'Content-Type': types[ext] || 'application/octet-stream' };
  if (['.html', '.css', '.js'].includes(ext)) {
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

function maskKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

function listPresets() {
  if (!fs.existsSync(GOALS_DIR)) return [];
  return fs
    .readdirSync(GOALS_DIR)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
    .map((file) => {
      const raw = fs.readFileSync(path.join(GOALS_DIR, file), 'utf-8');
      const parsed = YAML.parse(raw) || {};
      return {
        id: file.replace(/\.(yaml|yml)$/, ''),
        file,
        name: parsed.name || parsed.goal?.slice(0, 40) || file,
        url: parsed.url || '',
        goal: parsed.goal || '',
      };
    });
}

function listVideos() {
  if (!fs.existsSync(OUTPUT_DIR)) return [];
  return fs
    .readdirSync(OUTPUT_DIR)
    .filter((f) => f.endsWith('.webm'))
    .map((file) => {
      const stat = fs.statSync(path.join(OUTPUT_DIR, file));
      return {
        name: file,
        size: stat.size,
        mtime: stat.mtimeMs,
        url: `/videos/${encodeURIComponent(file)}`,
      };
    })
    .sort((a, b) => b.mtime - a.mtime);
}

async function startRecording(body) {
  if (currentJob?.status === 'running' || currentJob?.status === 'waiting_human') {
    throw new Error('已有录屏任务正在进行');
  }

  const task = buildTaskFromForm(body);
  if (!task.goal) {
    throw new Error('请填写你的意图');
  }

  const options = buildOptionsFromForm(body, OUTPUT_DIR);
  const job = new RecordingJob(task, options);
  currentJob = job;
  logBuffer.length = 0;

  job.on('log', (entry) => logBuffer.push(entry));
  job.on('done', () => {});
  job.on('fail', () => {});

  job.run().catch(() => {});
  return { started: true, videoName: `${options.videoName}.webm` };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  // CORS for dev
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
  if (url.pathname === '/api/status' && req.method === 'GET') {
    const apiKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY || '';
    return json(res, 200, {
      apiConfigured: Boolean(apiKey),
      apiKeyMasked: maskKey(apiKey),
      model: process.env.OPENAI_MODEL || 'deepseek-chat',
      agentMode: process.env.AGENT_MODE || 'stagehand',
      job: currentJob
        ? {
            status: currentJob.status,
            startedAt: currentJob.startedAt,
            finishedAt: currentJob.finishedAt,
            videoPath: currentJob.result?.videoPath,
            summary: currentJob.result?.result?.summary,
            success: currentJob.result?.result?.success,
            error: currentJob.error?.message,
            humanWait: currentJob.humanWait,
          }
        : null,
    });
  }

  if (url.pathname === '/api/fx-presets' && req.method === 'GET') {
    const presets = Object.entries(FX_PRESETS).map(([id, cfg]) => ({
      id,
      label: { cinema: '电影', neon: '霓虹', cyber: '赛博', clean: '极简' }[id] || id,
      desc: {
        cinema: '胶片质感 · 景深 · 粒子',
        neon: '扫描线 · 霓虹光 · 拖尾',
        cyber: '赛博调色 · 环境粒子',
        clean: '轻量跟焦 · 简洁光标',
      }[id] || '',
      config: cfg,
    }));
    return json(res, 200, { presets });
  }

  if (url.pathname === '/api/presets' && req.method === 'GET') {
    return json(res, 200, { presets: listPresets() });
  }

  if (url.pathname.startsWith('/api/presets/') && req.method === 'GET') {
    const id = decodeURIComponent(url.pathname.split('/').pop());
    const file = fs.readdirSync(GOALS_DIR).find((f) => f.replace(/\.(yaml|yml)$/, '') === id);
    if (!file) return json(res, 404, { error: '预设不存在' });
    const raw = fs.readFileSync(path.join(GOALS_DIR, file), 'utf-8');
    return json(res, 200, { id, file, content: YAML.parse(raw) });
  }

  if (url.pathname === '/api/videos' && req.method === 'GET') {
    return json(res, 200, { videos: listVideos() });
  }

  if (url.pathname === '/api/record' && req.method === 'POST') {
    const body = await readBody(req);
    const result = await startRecording(body);
    return json(res, 200, result);
  }

  if (url.pathname === '/api/record/logs' && req.method === 'GET') {
    const since = Number(url.searchParams.get('since') || 0);
  return json(res, 200, { logs: logBuffer.filter((l) => l.time > since) });
  }

  if (url.pathname === '/api/record/resume' && req.method === 'POST') {
    if (!currentJob || currentJob.status !== 'waiting_human') {
      return json(res, 400, { error: '当前没有等待人工操作的任务' });
    }
    const ok = currentJob.resumeHuman();
    if (!ok) return json(res, 400, { error: '无法恢复任务' });
    return json(res, 200, { resumed: true });
  }

  if (url.pathname.startsWith('/videos/')) {
    const name = decodeURIComponent(url.pathname.slice('/videos/'.length));
    const filePath = path.join(OUTPUT_DIR, path.basename(name));
    if (!filePath.startsWith(OUTPUT_DIR)) return json(res, 403, { error: '禁止访问' });
    return serveStatic(res, filePath);
  }

  // static ui
  let rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(UI_DIR, safe);
  if (!filePath.startsWith(UI_DIR)) return json(res, 403, { error: '禁止访问' });
  return serveStatic(res, filePath);
  } catch (err) {
    json(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  console.log(`\n  lupingAuto UI 已启动`);
  console.log(`  打开浏览器: http://localhost:${PORT}\n`);
});
