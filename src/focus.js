import { playFocusFlash } from './fx-effects.js';

const FOCUS_STYLE_ID = 'luping-auto-focus-style';
const OVERLAY_ID = 'luping-cinema-overlay';
const STAGE_WRAPPER_ID = 'luping-stage-wrapper';
const HIGHLIGHT_CLASS = 'luping-auto-highlight';
const FOCUS_TARGET_CLASS = 'luping-focus-target';
const CINEMA_BODY_CLASS = 'luping-cinema-active';
const STAGE_CLASS = 'luping-cinema-stage';
const SMOOTH_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

const PERSPECTIVE_PX = 650;

export const VISUAL_DEFAULTS = {
  mode: 'cinema',
  zoom: 1.35,
  duration: 1100,
  resetDuration: 950,
  holdMs: 600,
  easing: SMOOTH_EASE,
  dof: true,
  blur: 14,
  vignette: true,
  tilt3d: true,
  maxTilt: 22,
  spotlight: true,
  highlight: true,
};

/** 计算明显 3D 倾斜：带基础俯视角 + 朝焦点方向大幅倾斜 */
function calc3DTilt(centerX, centerY, viewport, maxTilt, enabled) {
  if (!enabled) return { tiltX: 0, tiltY: 0, depthZ: 0 };

  const normX = (centerX - viewport.width / 2) / (viewport.width / 2);
  const normY = (centerY - viewport.height / 2) / (viewport.height / 2);

  const basePitch = -12;
  const tiltX = basePitch + normY * -maxTilt * 2.4;
  const tiltY = normX * maxTilt * 2.4;
  const depthZ = -55 - Math.abs(normX) * 25 - Math.abs(normY) * 15;

  return { tiltX, tiltY, depthZ };
}

function build3DTransform(tiltX, tiltY, depthZ, zoom, tx, ty) {
  return [
    `perspective(${PERSPECTIVE_PX}px)`,
    `rotateX(${tiltX.toFixed(2)}deg)`,
    `rotateY(${tiltY.toFixed(2)}deg)`,
    `translate3d(${tx}px, ${ty}px, ${depthZ}px)`,
    `scale(${zoom})`,
  ].join(' ');
}

export function mergeVisualConfig(overrides = {}) {
  return { ...VISUAL_DEFAULTS, ...overrides };
}

function setupStageScript() {
  const OVERLAY_ID = 'luping-cinema-overlay';
  const STAGE_WRAPPER_ID = 'luping-stage-wrapper';

  if (!document.getElementById(STAGE_WRAPPER_ID)) {
    const wrapper = document.createElement('div');
    wrapper.id = STAGE_WRAPPER_ID;
    const nodes = [];
    for (const child of [...document.body.childNodes]) {
      if (child.nodeType === 1 && child.id?.startsWith('luping-')) continue;
      nodes.push(child);
    }
    nodes.forEach((n) => wrapper.appendChild(n));
    document.body.appendChild(wrapper);
  }

  if (!document.getElementById(OVERLAY_ID)) {
    const root = document.createElement('div');
    root.id = OVERLAY_ID;
    root.innerHTML = `
      <div class="luping-dof-layer"></div>
      <div class="luping-dof-dim"></div>
      <div class="luping-vignette-layer"></div>
      <div class="luping-spotlight-layer"></div>
    `;
    document.documentElement.appendChild(root);
  }
}

export async function injectFocusStyles(page) {
  await page.addInitScript(setupStageScript);

  await page.addStyleTag({
    id: FOCUS_STYLE_ID,
    content: `
      @property --luping-fx { syntax: '<length>'; inherits: false; initial-value: 50vw; }
      @property --luping-fy { syntax: '<length>'; inherits: false; initial-value: 50vh; }
      @property --luping-fr { syntax: '<length>'; inherits: false; initial-value: 100px; }

      html.${STAGE_CLASS} {
        perspective: ${PERSPECTIVE_PX}px;
        perspective-origin: 50% 42%;
        overflow: hidden;
        height: 100%;
      }

      body.${CINEMA_BODY_CLASS} {
        margin: 0;
        overflow: hidden;
        min-height: 100vh;
      }

      #${STAGE_WRAPPER_ID} {
        transform-style: preserve-3d;
        backface-visibility: hidden;
        will-change: transform;
        transform-origin: center center;
        transition: transform 1s ${SMOOTH_EASE};
        min-height: 100vh;
      }

      #${OVERLAY_ID} {
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.7s ${SMOOTH_EASE};
      }
      #${OVERLAY_ID}.active { opacity: 1; }
      #${OVERLAY_ID}.fading { opacity: 0; }

      #${OVERLAY_ID} .luping-dof-layer,
      #${OVERLAY_ID} .luping-dof-dim,
      #${OVERLAY_ID} .luping-vignette-layer,
      #${OVERLAY_ID} .luping-spotlight-layer {
        position: absolute;
        inset: 0;
        transition: --luping-fx 1s ${SMOOTH_EASE}, --luping-fy 1s ${SMOOTH_EASE}, --luping-fr 1s ${SMOOTH_EASE};
      }

      #${OVERLAY_ID} .luping-dof-dim {
        background: radial-gradient(
          circle at var(--luping-fx) var(--luping-fy),
          transparent 0,
          transparent var(--luping-fr),
          rgba(0, 0, 0, 0.55) calc(var(--luping-fr) + 60px),
          rgba(0, 0, 0, 0.72) 100%
        );
      }

      #${OVERLAY_ID} .luping-dof-layer {
        backdrop-filter: blur(12px) saturate(0.8);
        -webkit-backdrop-filter: blur(12px) saturate(0.8);
        mask-image: radial-gradient(
          circle at var(--luping-fx) var(--luping-fy),
          transparent 0,
          transparent var(--luping-fr),
          black calc(var(--luping-fr) + 80px)
        );
        -webkit-mask-image: radial-gradient(
          circle at var(--luping-fx) var(--luping-fy),
          transparent 0,
          transparent var(--luping-fr),
          black calc(var(--luping-fr) + 80px)
        );
      }

      #${OVERLAY_ID} .luping-vignette-layer {
        background: radial-gradient(
          ellipse 80% 70% at var(--luping-fx) var(--luping-fy),
          transparent 0%,
          transparent 32%,
          rgba(0, 0, 0, 0.45) 100%
        );
      }

      #${OVERLAY_ID} .luping-spotlight-layer {
        background: radial-gradient(
          circle at var(--luping-fx) var(--luping-fy),
          rgba(120, 190, 255, 0.22) 0%,
          rgba(120, 190, 255, 0.08) var(--luping-fr),
          transparent calc(var(--luping-fr) + 50px)
        );
      }

      .${FOCUS_TARGET_CLASS} {
        position: relative;
        z-index: 2147483640 !important;
        transform: translateZ(90px) scale(1.06) rotateX(2deg) !important;
        transform-style: preserve-3d;
        transition: transform 1s ${SMOOTH_EASE}, box-shadow 1s ${SMOOTH_EASE}, filter 1s ${SMOOTH_EASE};
        box-shadow:
          0 20px 60px rgba(0, 0, 0, 0.4),
          0 0 0 2px rgba(255, 255, 255, 0.15),
          0 0 48px rgba(59, 130, 246, 0.35) !important;
        filter: blur(0px) brightness(1.08) saturate(1.1) !important;
      }

      .luping-dof-blurred {
        transition: filter 0.9s ${SMOOTH_EASE} !important;
      }

      .${HIGHLIGHT_CLASS} {
        outline: 2px solid rgba(147, 197, 253, 0.95) !important;
        outline-offset: 6px !important;
      }
    `,
  });

  await page.evaluate(setupStageScript);
}

export async function clearHighlight(page) {
  await page.evaluate(
    ({ highlightCls, targetCls }) => {
      document.querySelectorAll(`.${highlightCls}, .${targetCls}`).forEach((el) => {
        el.classList.remove(highlightCls, targetCls);
        el.style.transform = '';
        el.style.filter = '';
        el.style.boxShadow = '';
        el.style.zIndex = '';
      });
    },
    { highlightCls: HIGHLIGHT_CLASS, targetCls: FOCUS_TARGET_CLASS }
  );
}

async function applyElementDof(page, cx, cy, radius, blurPx) {
  await page.evaluate(
    ({ cx, cy, radius, blurPx, targetCls }) => {
      function shouldSkip(el) {
        if (!el || el.nodeType !== 1) return true;
        if (el.id?.startsWith('luping-')) return true;
        if (el.classList?.contains(targetCls)) return true;
        return false;
      }

      function dist(el) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return Infinity;
        return Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
      }

      const root = document.getElementById('luping-stage-wrapper') || document.body;
      for (const el of root.querySelectorAll('*')) {
        if (shouldSkip(el)) continue;
        if (dist(el) < radius * 0.85) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > innerHeight) continue;
        el.style.filter = `blur(${blurPx}px) brightness(0.82) saturate(0.9)`;
        el.classList.add('luping-dof-blurred');
        el.dataset.lupingDof = '1';
      }
    },
    { cx, cy, radius, blurPx, targetCls: FOCUS_TARGET_CLASS }
  );
}

async function clearElementDof(page) {
  await page.evaluate(() => {
    document.querySelectorAll('[data-luping-dof]').forEach((el) => {
      el.style.filter = '';
      el.classList.remove('luping-dof-blurred');
      delete el.dataset.lupingDof;
    });
  });
}

async function animateCamera(page, params) {
  const waitMs = params.waitMs ?? 1000;
  const stageId = STAGE_WRAPPER_ID;

  await page.evaluate(
    (p) => {
      const html = document.documentElement;
      const body = document.body;
      const stage = document.getElementById(p.stageId);
      const overlay = document.getElementById(p.overlayId);
      if (!stage) return;

      html.classList.add(p.stageCls);
      body.classList.add(p.bodyCls);
      stage.style.transition = `transform ${p.dur}ms ${p.ease}`;
      stage.style.transformOrigin = p.origin;
      void stage.offsetHeight;

      if (overlay) {
        overlay.style.setProperty('--luping-fx', p.fx);
        overlay.style.setProperty('--luping-fy', p.fy);
        overlay.style.setProperty('--luping-fr', p.fr);
        overlay.querySelector('.luping-dof-layer').style.display = p.enableDof ? 'block' : 'none';
        overlay.querySelector('.luping-dof-dim').style.display = p.enableDof ? 'block' : 'none';
        overlay.querySelector('.luping-vignette-layer').style.display = p.enableVignette ? 'block' : 'none';
        overlay.querySelector('.luping-spotlight-layer').style.display = p.enableSpotlight ? 'block' : 'none';
        overlay.classList.remove('fading');
        overlay.classList.add('active');
      }
    },
    { ...params.setup, stageId }
  );

  await page.waitForTimeout(40);

  await page.evaluate(
    (p) => {
      const stage = document.getElementById(p.stageId);
      if (stage) stage.style.transform = p.transform;
    },
    { ...params.setup, stageId }
  );

  if (params.applyDof) {
    await page.waitForTimeout(Math.min(params.setup.dur * 0.6, 600));
    await applyElementDof(page, params.dofCx, params.dofCy, params.dofRadius, params.dofBlur);
  }

  await page.waitForTimeout(waitMs);
}

export async function focusOnElement(page, locator, options = {}) {
  const visual = mergeVisualConfig(options.visual ?? options);
  const {
    mode, zoom, duration, easing, dof, blur, vignette, tilt3d, maxTilt, spotlight, highlight,
  } = visual;

  await clearHighlight(page);
  await clearElementDof(page);
  await locator.waitFor({ state: 'visible', timeout: 15000 });
  await locator.scrollIntoViewIfNeeded();

  const box = await locator.boundingBox();
  if (!box) throw new Error('无法获取元素位置，跟焦失败');

  const viewport = page.viewportSize();
  if (!viewport) throw new Error('未设置视口大小');

  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const focusRadiusPx = Math.max(box.width, box.height) * 0.85 + 80;
  const focusRadius = `${focusRadiusPx}px`;

  const { tiltX, tiltY, depthZ } = calc3DTilt(centerX, centerY, viewport, maxTilt, tilt3d && mode !== 'simple');

  const tx = (viewport.width / 2 - centerX) * zoom;
  const ty = (viewport.height / 2 - centerY) * zoom;

  await playFocusFlash(page);

  const transform = mode === 'simple'
    ? `scale(${zoom}) translate3d(${tx / zoom}px, ${ty / zoom}px, 0)`
    : build3DTransform(tiltX, tiltY, depthZ, zoom, tx / zoom, ty / zoom);

  await animateCamera(page, {
    waitMs: duration + (visual.holdMs ?? 0),
    applyDof: mode !== 'simple' && dof,
    dofCx: centerX,
    dofCy: centerY,
    dofRadius: focusRadiusPx,
    dofBlur: blur,
    setup: {
      dur: duration,
      ease: easing,
      origin: `${centerX}px ${centerY}px`,
      transform,
      fx: `${centerX}px`,
      fy: `${centerY}px`,
      fr: focusRadius,
      enableDof: dof,
      enableVignette: vignette,
      enableSpotlight: spotlight,
      overlayId: OVERLAY_ID,
      bodyCls: CINEMA_BODY_CLASS,
      stageCls: STAGE_CLASS,
      stageId: STAGE_WRAPPER_ID,
    },
  });

  if (highlight) {
    await locator.evaluate(
      (el, classes) => el.classList.add(classes.highlight, classes.target),
      { highlight: HIGHLIGHT_CLASS, target: FOCUS_TARGET_CLASS }
    );
  }

  return visual;
}

export async function resetFocus(page, options = {}) {
  const visual = mergeVisualConfig(options.visual ?? options);
  const { resetDuration, easing } = visual;

  await clearHighlight(page);

  await page.evaluate(
    (p) => {
      const stage = document.getElementById(p.stageId);
      const overlay = document.getElementById(p.overlayId);
      if (stage) {
        stage.style.transition = `transform ${p.dur}ms ${p.ease}`;
        stage.style.transformOrigin = '50% 50%';
        void stage.offsetHeight;
      }
      if (overlay) {
        overlay.classList.add('fading');
        overlay.classList.remove('active');
      }
    },
    { dur: resetDuration, ease: easing, overlayId: OVERLAY_ID, stageId: STAGE_WRAPPER_ID }
  );

  await page.waitForTimeout(40);

  await page.evaluate((p) => {
    const stage = document.getElementById(p.stageId);
    if (stage) {
      stage.style.transform = `perspective(${p.perspective}px) rotateX(0deg) rotateY(0deg) translate3d(0,0,0) scale(1)`;
    }
  }, { stageId: STAGE_WRAPPER_ID, perspective: PERSPECTIVE_PX });

  await clearElementDof(page);
  await page.waitForTimeout(resetDuration + 80);

  await page.evaluate(
    (p) => {
      const html = document.documentElement;
      const body = document.body;
      const stage = document.getElementById(p.stageId);
      const overlay = document.getElementById(p.overlayId);
      if (stage) {
        stage.style.transform = '';
        stage.style.transformOrigin = '';
        stage.style.transition = '';
      }
      html.classList.remove(p.stageCls);
      body.classList.remove(p.bodyCls);
      if (overlay) overlay.classList.remove('fading');
    },
    {
      overlayId: OVERLAY_ID,
      bodyCls: CINEMA_BODY_CLASS,
      stageCls: STAGE_CLASS,
      stageId: STAGE_WRAPPER_ID,
    }
  );
}

export async function selectElementText(page, locator, visualOverrides = {}) {
  await focusOnElement(page, locator, { ...visualOverrides, zoom: 1.16 });
  await locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  });
  await page.waitForTimeout(800);
}
