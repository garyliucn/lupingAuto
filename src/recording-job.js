import { EventEmitter } from 'events';
import { recordGoal } from './goal-recorder.js';
import { FX_PRESETS, mergeFxConfig } from './fx-effects.js';

export class RecordingJob extends EventEmitter {
  constructor(task, options) {
    super();
    this.task = task;
    this.options = options;
    this.status = 'pending';
    this.result = null;
    this.error = null;
    this.humanWait = null;
    this._resolveHumanWait = null;
  }

  /** 暂停录屏，等待用户在浏览器中手动操作 */
  async waitForHuman(page, info) {
    const { showHumanOverlay, hideHumanOverlay } = await import('./agent/human-wait.js');

    this.status = 'waiting_human';
    this.humanWait = {
      message: info.message,
      reason: info.reason,
      since: Date.now(),
    };
    this.emit('human_wait', this.humanWait);

    await showHumanOverlay(page, info.message);
    console.log(`\n⏸ ${info.message}`);
    console.log('   → 请在浏览器窗口完成操作，然后在 Web 界面点击「继续录屏」\n');

    await new Promise((resolve) => {
      this._resolveHumanWait = resolve;
    });

    await hideHumanOverlay(page);
    this.humanWait = null;
    this.status = 'running';
    this.emit('human_resume');
    console.log('▶ 继续自动录屏…\n');
  }

  /** 用户点击继续后恢复 */
  resumeHuman() {
    if (!this._resolveHumanWait) return false;
    this._resolveHumanWait();
    this._resolveHumanWait = null;
    return true;
  }

  async run() {
    this.status = 'running';
    this.startedAt = Date.now();

    const origLog = console.log;
    const origErr = console.error;

    const pipe = (level, args) => {
      const msg = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
      this.emit('log', { level, msg, time: Date.now() });
      (level === 'error' ? origErr : origLog)(...args);
    };

    console.log = (...args) => pipe('info', args);
    console.error = (...args) => pipe('error', args);

    try {
      const outcome = await recordGoal(this.task, {
        ...this.options,
        humanBridge: this,
      });
      this.result = outcome;
      this.status = outcome.result?.success ? 'success' : 'partial';
      this.emit('done', outcome);
      return outcome;
    } catch (err) {
      this.error = err;
      this.status = 'error';
      this.emit('fail', err);
      throw err;
    } finally {
      console.log = origLog;
      console.error = origErr;
      this.finishedAt = Date.now();
    }
  }
}

export function buildTaskFromForm(body) {
  const data = {};
  for (const row of body.dataRows ?? []) {
    if (row.key?.trim()) data[row.key.trim()] = row.value ?? '';
  }

  const effects = mergeFxConfig(body.effects || {});

  const task = {
    goal: body.goal?.trim(),
    maxSteps: Number(body.maxSteps) || 30,
    slowMo: Number(body.slowMo) || 150,
    startWait: Number(body.startWait) || 1000,
    tailWait: Number(body.tailWait) || 2000,
    effects,
  };

  const url = body.url?.trim();
  if (url) task.url = url;

  if (Object.keys(data).length) task.data = data;

  const visualFromForm = body.visual || {};
  task.visual = {
    ...(effects.visual || {}),
    mode: visualFromForm.mode || effects.visual?.mode || 'cinema',
    dof: visualFromForm.dof !== undefined ? visualFromForm.dof : effects.visual?.dof !== false,
    blur: Number(visualFromForm.blur ?? effects.visual?.blur ?? 10),
    vignette: visualFromForm.vignette !== undefined ? visualFromForm.vignette : effects.visual?.vignette !== false,
    tilt3d: visualFromForm.tilt3d !== undefined ? visualFromForm.tilt3d : effects.visual?.tilt3d !== false,
    maxTilt: Number(visualFromForm.maxTilt ?? effects.visual?.maxTilt ?? 22),
    zoom: Number(visualFromForm.zoom ?? effects.visual?.zoom ?? 1.26),
    duration: Number(visualFromForm.duration ?? effects.visual?.duration ?? 1000),
    resetDuration: Number(visualFromForm.resetDuration ?? effects.visual?.resetDuration ?? 900),
    holdMs: Number(visualFromForm.holdMs ?? effects.visual?.holdMs ?? 380),
  };

  if (body.viewport) {
    task.viewport = {
      width: Number(body.viewport.width) || 1280,
      height: Number(body.viewport.height) || 720,
    };
  }

  return task;
}

export function buildOptionsFromForm(body, outputDir) {
  const name =
    body.videoName?.trim() ||
    (body.goal ? body.goal.slice(0, 30).replace(/[<>:"/\\|?*]/g, '_') : 'recording');

  return {
    outputDir,
    width: Number(body.viewport?.width) || 1280,
    height: Number(body.viewport?.height) || 720,
    headless: Boolean(body.headless),
    videoName: name,
  };
}

export { FX_PRESETS };
