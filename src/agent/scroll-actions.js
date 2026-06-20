/**
 * 平滑页面滚动（录屏友好：匀速、连续）
 */

const SPEED_PRESETS = {
  slow: { duration: 10000, label: '缓慢' },
  normal: { duration: 5000, label: '正常' },
  fast: { duration: 2000, label: '快速' },
};

/**
 * @param {import('playwright').Page} page
 * @param {{ target?: 'bottom'|'top', speed?: 'slow'|'normal'|'fast', duration?: number }} options
 */
export async function smoothScroll(page, options = {}) {
  const target = options.target ?? 'bottom';
  const preset = SPEED_PRESETS[options.speed ?? 'slow'] ?? SPEED_PRESETS.slow;
  const duration = options.duration ?? preset.duration;

  const result = await page.evaluate(
    async ({ target, duration }) => {
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const startY = window.scrollY;
      const endY = target === 'top' ? 0 : maxScroll;
      const distance = endY - startY;

      if (Math.abs(distance) < 4) {
        return { scrolled: 0, from: startY, to: endY, alreadyThere: true };
      }

      const t0 = performance.now();

      await new Promise((resolve) => {
        function frame(now) {
          const t = Math.min((now - t0) / duration, 1);
          window.scrollTo(0, startY + distance * t);
          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        }
        requestAnimationFrame(frame);
      });

      return { scrolled: Math.abs(distance), from: startY, to: endY, alreadyThere: false };
    },
    { target, duration }
  );

  const label = preset.label;
  const dir = target === 'bottom' ? '底部' : '顶部';
  if (result.alreadyThere) return `已在页面${dir}，无需滚动`;
  return `匀速滚动至页面${dir}（${label}，${Math.round(result.scrolled)}px，${duration}ms）`;
}

/** 是否已滚到页面底部（容差 80px） */
export async function isAtPageBottom(page, tolerance = 80) {
  return page.evaluate((tol) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return window.scrollY >= max - tol;
  }, tolerance);
}

export function scrollDurationForIntent(scroll) {
  if (!scroll) return SPEED_PRESETS.slow.duration;
  if (scroll.duration) return scroll.duration;
  return (SPEED_PRESETS[scroll.speed ?? 'slow'] ?? SPEED_PRESETS.slow).duration;
}
