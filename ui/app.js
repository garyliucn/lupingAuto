const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

let logSince = 0;
let pollTimer = null;
let isRunning = false;
let currentFxPreset = 'cinema';
let fxPresetData = {};

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(ms) {
  return new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

function addDataRow(key = '', value = '') {
  const row = document.createElement('div');
  row.className = 'data-row';
  row.innerHTML = `
    <input type="text" placeholder="字段名" value="${key}" data-key />
    <input type="text" placeholder="值" value="${value}" data-val />
    <button type="button" class="btn-ghost" data-remove>删除</button>`;
  row.querySelector('[data-remove]').onclick = () => row.remove();
  $('#dataRows').appendChild(row);
}

function collectDataRows() {
  return [...$('#dataRows').querySelectorAll('.data-row')].map((row) => ({
    key: row.querySelector('[data-key]').value,
    value: row.querySelector('[data-val]').value,
  }));
}

function fillDataRows(data = {}) {
  $('#dataRows').innerHTML = '';
  const entries = Object.entries(data);
  if (!entries.length) { addDataRow(); return; }
  entries.forEach(([k, v]) => addDataRow(k, v));
}

function readEffectsFromForm() {
  return {
    preset: currentFxPreset,
    cursor: $('#cursor').checked,
    cursorTrail: $('#cursorTrail').checked,
    clickRipple: $('#clickRipple').checked,
    clickParticles: $('#clickParticles').checked,
    filmGrain: $('#filmGrain').checked,
    colorGrade: currentFxPreset === 'clean' ? 'none' : (fxPresetData[currentFxPreset]?.colorGrade || 'cinematic'),
    scanlines: $('#scanlines').checked,
    transitionFlash: $('#transitionFlash').checked,
    ambientParticles: $('#ambientParticles').checked,
  };
}

function readVisualFromForm() {
  return {
    mode: 'cinema',
    dof: $('#dof').checked,
    vignette: $('#vignette').checked,
    tilt3d: $('#tilt3d').checked,
    maxTilt: Number($('#maxTilt').value),
    zoom: Number($('#zoom').value),
    duration: Number($('#duration').value),
    resetDuration: Number($('#resetDuration').value),
    blur: Number($('#blur').value),
  };
}

function applyFxToForm(cfg) {
  if (!cfg) return;
  $('#cursor').checked = cfg.cursor !== false;
  $('#cursorTrail').checked = cfg.cursorTrail !== false;
  $('#clickRipple').checked = cfg.clickRipple !== false;
  $('#clickParticles').checked = cfg.clickParticles !== false;
  $('#filmGrain').checked = cfg.filmGrain !== false;
  $('#scanlines').checked = !!cfg.scanlines;
  $('#transitionFlash').checked = cfg.transitionFlash !== false;
  $('#ambientParticles').checked = !!cfg.ambientParticles;

  if (cfg.visual) {
    $('#dof').checked = cfg.visual.dof !== false;
    $('#vignette').checked = cfg.visual.vignette !== false;
    $('#tilt3d').checked = cfg.visual.tilt3d !== false;
    $('#maxTilt').value = cfg.visual.maxTilt ?? 22;
    $('#maxTiltVal').textContent = $('#maxTilt').value;
    $('#blur').value = cfg.visual.blur ?? 14;
    $('#zoom').value = cfg.visual.zoom ?? 1.28;
    $('#zoomVal').textContent = $('#zoom').value;
    $('#duration').value = cfg.visual.duration ?? 1100;
    $('#resetDuration').value = cfg.visual.resetDuration ?? 1000;
  }
}

function selectFxPreset(id) {
  currentFxPreset = id;
  $$('.fx-card').forEach((c) => c.classList.toggle('active', c.dataset.id === id));
  applyFxToForm(fxPresetData[id]);
  localStorage.setItem('lupingFxPreset', id);
}

function buildPayload() {
  const goal = $('#goal').value.trim();
  const url = $('#url').value.trim();
  const payload = {
    goal,
    videoName: $('#videoName').value.trim(),
    maxSteps: Number($('#maxSteps').value),
    dataRows: collectDataRows(),
    viewport: { width: Number($('#width').value), height: Number($('#height').value) },
    effects: readEffectsFromForm(),
    visual: readVisualFromForm(),
  };
  if (url) payload.url = url;
  return payload;
}

function applyPreset(content) {
  $('#url').value = content.url || '';
  $('#goal').value = content.goal || '';
  $('#maxSteps').value = content.maxSteps ?? 30;
  if (content.effects?.preset) selectFxPreset(content.effects.preset);
  if (content.visual) applyFxToForm({ visual: content.visual, ...content.effects });
  if (content.viewport) {
    $('#width').value = content.viewport.width ?? 1280;
    $('#height').value = content.viewport.height ?? 720;
  }
  fillDataRows(content.data || {});
}

async function loadFxPresets() {
  const { presets } = await api('/api/fx-presets');
  const container = $('#fxPresets');
  container.innerHTML = presets.map((p) => {
    fxPresetData[p.id] = p.config;
    const icons = { cinema: '🎞️', neon: '💜', cyber: '🤖', clean: '✨' };
    return `
      <button type="button" class="fx-card" data-id="${p.id}">
        <span class="fx-icon">${icons[p.id] || '🎬'}</span>
        <span class="fx-label">${p.label}</span>
        <span class="fx-desc">${p.desc}</span>
      </button>`;
  }).join('');

  container.querySelectorAll('.fx-card').forEach((card) => {
    card.onclick = () => selectFxPreset(card.dataset.id);
  });

  const saved = localStorage.getItem('lupingFxPreset') || 'cinema';
  selectFxPreset(fxPresetData[saved] ? saved : 'cinema');
}

async function loadStatus() {
  const { apiConfigured, apiKeyMasked, model, job } = await api('/api/status');
  const pill = $('#apiStatus');
  pill.className = `status-pill ${apiConfigured ? 'ok' : 'bad'}`;
  pill.innerHTML = apiConfigured
    ? `<span class="dot"></span><span>${model} · ${apiKeyMasked}</span>`
    : `<span class="dot"></span><span>未配置 API Key</span>`;

  const badge = $('#jobBadge');
  const banner = $('#humanWaitBanner');

  if (!job) {
    badge.className = 'job-badge';
    badge.textContent = '空闲';
    if (banner) banner.hidden = true;
    isRunning = false;
    return;
  }

  if (job.status === 'waiting_human') {
    badge.className = 'job-badge waiting_human';
    badge.textContent = '等待您操作';
    if (banner) {
      banner.hidden = false;
      $('#humanWaitMessage').textContent =
        job.humanWait?.message || '请在浏览器窗口中完成登录或验证';
    }
    isRunning = true;
    $('#startBtn').disabled = true;
    return;
  }

  if (banner) banner.hidden = true;

  badge.className = `job-badge ${job.status}`;
  const labels = {
    running: '录制中…',
    success: '已完成',
    partial: '部分完成',
    error: '失败',
    pending: '准备中',
  };
  badge.textContent = labels[job.status] || job.status;

  if (job.status === 'running') {
    isRunning = true;
    $('#startBtn').disabled = true;
  } else {
    isRunning = false;
    $('#startBtn').disabled = false;
    if (job.status === 'success' || job.status === 'partial') loadVideos();
  }
}

async function pollLogs() {
  try {
    const { logs } = await api(`/api/record/logs?since=${logSince}`);
    if (logs.length) {
      const box = $('#logBox');
      if (box.textContent === '等待开始录屏…') box.textContent = '';
      logs.forEach((l) => {
        box.textContent += `${l.msg}\n`;
        logSince = Math.max(logSince, l.time);
      });
      box.scrollTop = box.scrollHeight;
    }
    await loadStatus();
  } catch { /* ignore */ }
}

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(pollLogs, 800);
}

async function loadPresets() {
  const { presets } = await api('/api/presets');
  const sel = $('#presetSelect');
  presets.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name.slice(0, 36);
    sel.appendChild(opt);
  });
}

async function loadVideos() {
  const { videos } = await api('/api/videos');
  const list = $('#videoList');
  if (!videos.length) {
    list.innerHTML = '<div class="empty">暂无录屏</div>';
    return;
  }
  list.innerHTML = videos.map((v) => `
    <div class="video-item" data-url="${v.url}">
      <div>
        <div class="name">${v.name}</div>
        <div class="meta">${formatTime(v.mtime)} · ${formatSize(v.size)}</div>
      </div>
      <span>▶</span>
    </div>`).join('');

  list.querySelectorAll('.video-item').forEach((el) => {
    el.onclick = () => {
      $('#playerWrap').hidden = false;
      $('#player').src = el.dataset.url;
      $('#player').play();
    };
  });
}

$('#presetSelect').onchange = async (e) => {
  if (!e.target.value) return;
  const { content } = await api(`/api/presets/${e.target.value}`);
  applyPreset(content);
};

$('#zoom').oninput = (e) => { $('#zoomVal').textContent = e.target.value; };
$('#maxTilt').oninput = (e) => { $('#maxTiltVal').textContent = e.target.value; };
$('#addDataRow').onclick = () => addDataRow();
$('#refreshVideos').onclick = loadVideos;

$('#humanResumeBtn')?.addEventListener('click', async () => {
  try {
    await api('/api/record/resume', { method: 'POST', body: '{}' });
    $('#humanWaitBanner').hidden = true;
    $('#jobBadge').textContent = '录制中…';
  } catch (err) {
    $('#logBox').textContent += `\n错误: ${err.message}`;
  }
});

$('#recordForm').onsubmit = async (e) => {
  e.preventDefault();
  if (isRunning) return;

  const goal = $('#goal').value.trim();
  if (!goal) {
    $('#logBox').textContent = '请先填写你的意图（网址可以不填）';
    $('#goal').focus();
    return;
  }

  $('#logBox').textContent = '';
  logSince = 0;
  $('#startBtn').disabled = true;
  $('#jobBadge').className = 'job-badge running';
  $('#jobBadge').textContent = '启动中…';
  try {
    await api('/api/record', { method: 'POST', body: JSON.stringify(buildPayload()) });
    startPolling();
  } catch (err) {
    $('#logBox').textContent = `错误: ${err.message}`;
    $('#startBtn').disabled = false;
  }
};

addDataRow();
loadFxPresets();
loadPresets();
loadVideos();
loadStatus();
startPolling();
