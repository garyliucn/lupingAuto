/**
 * 检测登录/验证场景，暂停等待人工操作
 */

const CAPTCHA_HINTS = [
  '验证码', 'captcha', '人机验证', '安全验证', '滑块', '拼图验证',
  '短信验证', '图形验证', '请完成验证', 'robot', 'recaptcha', 'hcaptcha',
];

const LOGIN_HINTS = [
  '登录', '登入', 'sign in', 'log in', '扫码登录', '账号登录', '手机登录',
  '请登录', '登录后', '登录/注册',
];

/** @returns {{ needed: boolean, reason?: string, message?: string }} */
export function detectHumanIntervention(snapshot, decision = null) {
  if (decision?.action === 'blocked' || decision?.blocked) {
    const summary = decision.summary ?? decision.thought ?? '';
    if (isHumanRequiredText(summary)) {
      return {
        needed: true,
        reason: 'ai_blocked',
        message: summary || '需要您手动完成当前步骤（登录或验证）',
      };
    }
  }

  const title = snapshot?.title ?? '';
  const body = snapshot?.bodyPreview ?? '';
  const haystack = `${title} ${body}`.toLowerCase();

  for (const hint of CAPTCHA_HINTS) {
    if (haystack.includes(hint.toLowerCase())) {
      return {
        needed: true,
        reason: 'captcha',
        message: '检测到验证码或人机验证，请在浏览器中手动完成，完成后点击「继续录屏」',
      };
    }
  }

  const elements = snapshot?.elements ?? [];
  const hasPassword = elements.some((e) => e.type === 'password');
  const hasOtp = elements.some((e) =>
    /验证码|code|otp/i.test(`${e.label} ${e.placeholder} ${e.name}`)
  );
  const hasLoginText = elements.some((e) =>
    LOGIN_HINTS.some((h) => `${e.text} ${e.label}`.toLowerCase().includes(h.toLowerCase()))
  ) || LOGIN_HINTS.some((h) => haystack.includes(h.toLowerCase()));

  if (hasOtp) {
    return {
      needed: true,
      reason: 'otp',
      message: '需要输入短信/邮箱验证码，请手动填写后点击「继续录屏」',
    };
  }

  if (hasPassword && hasLoginText) {
    return {
      needed: true,
      reason: 'login',
      message: '页面需要登录，请在浏览器窗口中完成登录，然后点击「继续录屏」',
    };
  }

  if (hasLoginText && elements.filter((e) => e.tag === 'input').length >= 1) {
    return {
      needed: true,
      reason: 'login',
      message: '检测到登录页面，请手动登录后继续',
    };
  }

  return { needed: false };
}

function isHumanRequiredText(text = '') {
  const lower = text.toLowerCase();
  return [...CAPTCHA_HINTS, ...LOGIN_HINTS, '无法自动', '需人工', '手动'].some(
    (h) => lower.includes(h.toLowerCase())
  );
}

const OVERLAY_ID = 'luping-human-wait-overlay';

/** 在录屏浏览器内显示角落提示（不遮挡页面，可正常点击操作） */
export async function showHumanOverlay(page, message) {
  await page.evaluate(({ id, msg }) => {
    document.getElementById(id)?.remove();

    const style = document.createElement('style');
    style.id = `${id}-style`;
    style.textContent = `
      #${id} {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483646;
        max-width: 300px;
        font-family: system-ui, sans-serif;
        pointer-events: none !important;
        user-select: none;
      }
      #${id} * { pointer-events: none !important; }
      #${id} .luping-hw-card {
        background: rgba(15, 20, 35, 0.88);
        border: 1px solid rgba(251, 191, 36, 0.55);
        border-radius: 10px;
        padding: 12px 14px;
        box-shadow: 0 4px 20px rgba(0,0,0,.35);
        color: #e8eeff;
      }
      #${id} .luping-hw-title {
        font-size: 0.82rem; font-weight: 700; color: #fbbf24;
        margin: 0 0 6px; display: flex; align-items: center; gap: 6px;
      }
      #${id} .luping-hw-msg {
        font-size: 0.78rem; line-height: 1.45; color: #c5d0ea; margin: 0 0 6px;
      }
      #${id} .luping-hw-hint {
        font-size: 0.72rem; color: #8b9bc0; margin: 0;
      }
      #${id} .luping-hw-pulse {
        display: inline-block; width: 7px; height: 7px; border-radius: 50%;
        background: #f59e0b; flex-shrink: 0;
        animation: luping-hw-blink 1.2s infinite;
      }
      @keyframes luping-hw-blink { 0%,100%{opacity:1} 50%{opacity:.35} }
    `;
    document.getElementById(`${id}-style`)?.remove();
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = id;
    root.innerHTML = `
      <div class="luping-hw-card">
        <div class="luping-hw-title"><span class="luping-hw-pulse"></span>录屏暂停 · 请手动操作</div>
        <p class="luping-hw-msg">${msg.replace(/</g, '&lt;')}</p>
        <p class="luping-hw-hint">完成后到 lupingAuto 面板点「继续录屏」</p>
      </div>`;
    document.body.appendChild(root);
  }, { id: OVERLAY_ID, msg: message });
}

export async function hideHumanOverlay(page) {
  await page.evaluate((id) => {
    document.getElementById(id)?.remove();
    document.getElementById(`${id}-style`)?.remove();
  }, OVERLAY_ID);
}

/** 若需人工介入则等待，返回是否已等待 */
export async function maybeWaitForHuman(page, snapshot, decision, humanBridge) {
  if (!humanBridge?.waitForHuman) return false;
  const check = detectHumanIntervention(snapshot, decision);
  if (!check.needed) return false;
  await humanBridge.waitForHuman(page, check);
  return true;
}
