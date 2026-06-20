/**
 * 录屏可见鼠标光标 + 点击涟漪/粒子/拖尾
 */

function cursorBrowserScript() {
  const CURSOR_LAYER_ID = 'luping-cursor-layer';
  const CURSOR_ID = 'luping-cursor';
  const RIPPLE_ROOT_ID = 'luping-ripple-root';

  if (window.__lupingCursor?.inited) return;

  const cfg = window.__lupingFxConfig || {};
  if (cfg.cursor === false) return;

  const style = document.createElement('style');
  style.id = 'luping-cursor-style';
  style.textContent = `
    html.luping-cursor-active, html.luping-cursor-active * { cursor: none !important; }
    #${CURSOR_LAYER_ID} {
      position: fixed; inset: 0; z-index: 2147483647;
      pointer-events: none; overflow: hidden;
    }
    #${CURSOR_ID} {
      position: absolute; left: 0; top: 0;
      width: 28px; height: 28px;
      margin-left: -4px; margin-top: -4px;
      transform: translate(var(--cx, 50vw), var(--cy, 50vh));
      transition: transform 0.05s linear;
      filter: drop-shadow(0 2px 6px rgba(0,0,0,0.45));
      will-change: transform;
    }
    #${CURSOR_ID} svg { display: block; }
    #${CURSOR_ID}.pressing {
      transform: translate(var(--cx), var(--cy)) scale(0.82);
      transition: transform 0.1s ease;
    }
    .luping-click-ripple {
      position: absolute; left: 0; top: 0;
      width: 48px; height: 48px;
      margin-left: -24px; margin-top: -24px;
      border-radius: 50%;
      border: 3px solid rgba(96, 165, 250, 0.95);
      background: rgba(96, 165, 250, 0.18);
      transform: translate(var(--rx), var(--ry)) scale(0.2);
      animation: luping-ripple 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards;
      box-shadow: 0 0 20px rgba(59, 130, 246, 0.45);
    }
    .luping-click-flash {
      position: absolute; left: 0; top: 0;
      width: 12px; height: 12px;
      margin-left: -6px; margin-top: -6px;
      border-radius: 50%; background: #fff;
      transform: translate(var(--rx), var(--ry));
      animation: luping-flash 0.35s ease-out forwards;
      box-shadow: 0 0 12px rgba(255,255,255,0.9);
    }
    @keyframes luping-ripple {
      0% { transform: translate(var(--rx), var(--ry)) scale(0.25); opacity: 1; }
      100% { transform: translate(var(--rx), var(--ry)) scale(2.2); opacity: 0; }
    }
    @keyframes luping-flash {
      0% { opacity: 1; transform: translate(var(--rx), var(--ry)) scale(1); }
      100% { opacity: 0; transform: translate(var(--rx), var(--ry)) scale(2); }
    }
  `;
  document.documentElement.appendChild(style);
  document.documentElement.classList.add('luping-cursor-active');

  const layer = document.createElement('div');
  layer.id = CURSOR_LAYER_ID;
  layer.innerHTML = `
    <div id="${RIPPLE_ROOT_ID}"></div>
    <div id="${CURSOR_ID}" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
        <path d="M4 3L4 23L9.5 17.5L14 25L17.5 23.5L13.5 16.5L20 16.5L4 3Z"
          fill="white" stroke="#1e293b" stroke-width="1.8" stroke-linejoin="round"/>
        <circle cx="4" cy="3" r="2" fill="#3b82f6"/>
      </svg>
    </div>`;
  document.body.appendChild(layer);

  const cursor = document.getElementById(CURSOR_ID);
  const rippleRoot = document.getElementById(RIPPLE_ROOT_ID);
  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;

  function setPos(nx, ny) {
    x = nx; y = ny;
    cursor.style.setProperty('--cx', `${x}px`);
    cursor.style.setProperty('--cy', `${y}px`);
    window.__lupingFx?.trail(x, y);
  }

  setPos(x, y);

  if (cfg.colorGrade === 'neon' || cfg.preset === 'neon') {
    cursor.classList.add('neon-mode');
  }

  function spawnRipple(rx, ry) {
    if (cfg.clickRipple === false) {
      window.__lupingFx?.particles(rx, ry);
      return;
    }
    const flash = document.createElement('div');
    flash.className = 'luping-click-flash';
    flash.style.setProperty('--rx', `${rx}px`);
    flash.style.setProperty('--ry', `${ry}px`);
    rippleRoot.appendChild(flash);

    const ripple = document.createElement('div');
    ripple.className = 'luping-click-ripple';
    ripple.style.setProperty('--rx', `${rx}px`);
    ripple.style.setProperty('--ry', `${ry}px`);
    rippleRoot.appendChild(ripple);
    window.__lupingFx?.particles(rx, ry);

    setTimeout(() => { flash.remove(); ripple.remove(); }, 700);
  }

  function easeOutCubic(t) { return 1 - (1 - t) ** 3; }

  window.__lupingCursor = {
    inited: true,
    get x() { return x; },
    get y() { return y; },
    setPos,
    spawnRipple,
    moveTo(tx, ty, duration = 420) {
      const sx = x, sy = y, start = performance.now();
      cursor.style.transition = 'none';
      return new Promise((resolve) => {
        function frame(now) {
          const t = Math.min(1, (now - start) / duration);
          const e = easeOutCubic(t);
          setPos(sx + (tx - sx) * e, sy + (ty - sy) * e);
          if (t < 1) requestAnimationFrame(frame);
          else { cursor.style.transition = ''; resolve(); }
        }
        requestAnimationFrame(frame);
      });
    },
    async clickAt(tx, ty) {
      await this.moveTo(tx, ty, 360);
      cursor.classList.add('pressing');
      spawnRipple(tx, ty);
      await new Promise((r) => setTimeout(r, 120));
      cursor.classList.remove('pressing');
      await new Promise((r) => setTimeout(r, 280));
    },
  };

  document.addEventListener('mousemove', (e) => {
    if (!window.__lupingCursorAnimating) setPos(e.clientX, e.clientY);
  }, { passive: true });
  document.addEventListener('mousedown', (e) => {
    spawnRipple(e.clientX, e.clientY);
    cursor.classList.add('pressing');
  });
  document.addEventListener('mouseup', () => cursor.classList.remove('pressing'));
}

export async function injectCursorEffects(page) {
  await page.addInitScript(cursorBrowserScript);
  await page.evaluate(cursorBrowserScript);
}

export async function getLocatorCenter(locator) {
  const box = await locator.boundingBox();
  if (!box) return null;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function animateClickOn(page, locator) {
  const center = await getLocatorCenter(locator);
  if (!center) return;
  await page.evaluate(async ({ x, y }) => {
    window.__lupingCursorAnimating = true;
    await window.__lupingCursor.clickAt(x, y);
    window.__lupingCursorAnimating = false;
  }, center);
  await page.mouse.move(center.x, center.y);
}

export async function animateMoveTo(page, locator) {
  const center = await getLocatorCenter(locator);
  if (!center) return;
  await page.evaluate(async ({ x, y }) => {
    window.__lupingCursorAnimating = true;
    await window.__lupingCursor.moveTo(x, y, 420);
    window.__lupingCursorAnimating = false;
  }, center);
  await page.mouse.move(center.x, center.y);
}
