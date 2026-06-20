/**
 * 防重复操作、自动判断目标完成
 */

/** 明确的成功短语（避免单字「完成」「成功」误报） */
const SUCCESS_PHRASES = [
  '注册成功',
  '登录成功',
  '提交成功',
  '操作成功',
  '创建成功',
  '已完成',
  '已创建',
  '欢迎加入',
  'thank you',
  'successfully',
  'all done',
];

export function actionSignature(decision) {
  const { action, ref, text, option, key, target, speed } = decision;
  return `${action}|${ref ?? ''}|${text ?? ''}|${option ?? ''}|${key ?? ''}|${target ?? ''}|${speed ?? ''}`;
}

function textHasSuccessPhrase(text) {
  const lower = (text || '').toLowerCase();
  return SUCCESS_PHRASES.some((p) => lower.includes(p.toLowerCase()));
}

/** 从页面标题/文案判断目标是否已达成 */
export function detectGoalComplete(snapshot, goal = '', successCriteria = '') {
  const title = snapshot.title || '';
  const body = snapshot.bodyPreview || '';

  if (successCriteria && (title.includes(successCriteria) || body.includes(successCriteria))) {
    return { complete: true, reason: `符合成功标准: ${successCriteria}` };
  }

  if (textHasSuccessPhrase(title)) {
    return { complete: true, reason: `页面标题: ${title}` };
  }

  if (textHasSuccessPhrase(body)) {
    const matched = SUCCESS_PHRASES.find((p) => body.toLowerCase().includes(p.toLowerCase()));
    return { complete: true, reason: `页面出现「${matched}」` };
  }

  const goalSuccess = (goal.match(/[\u4e00-\u9fa5]{2,}(成功|完成)/g) || [])
    .filter((kw) => kw.length >= 4);
  for (const kw of goalSuccess) {
    if (title.includes(kw) || body.includes(kw)) {
      return { complete: true, reason: `页面与目标「${kw}」匹配` };
    }
  }

  return { complete: false };
}

/** 最近是否重复同一操作 ≥ limit 次 */
export function isRepeatedAction(history, decision, limit = 2) {
  const sig = actionSignature(decision);
  const recent = history.slice(-4).filter((h) => h.signature === sig);
  return recent.length >= limit;
}

/** 是否刚执行过相同 click/type（上一步） */
export function isImmediateRepeat(history, decision) {
  if (!history.length) return false;
  const last = history[history.length - 1];
  return last.signature === actionSignature(decision) && last.action !== 'skip';
}

export function buildHistoryLine(entry) {
  const base = `${entry.step}. [${entry.action}] ${entry.thought}`;
  if (entry.result) return `${base} → ${entry.result}`;
  return base;
}
