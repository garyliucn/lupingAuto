import { focusOnElement, selectElementText, resetFocus, mergeVisualConfig } from '../focus.js';
import { locatorByRef } from './dom-snapshot.js';
import { dismissOverlays } from './overlays.js';
import { animateClickOn, animateMoveTo } from '../cursor-effects.js';
import { smoothScroll } from './scroll-actions.js';

async function focusThenAct(page, locator, visual, action, { withClick = false } = {}) {
  await focusOnElement(page, locator, { visual });
  await resetFocus(page, { visual });
  await locator.scrollIntoViewIfNeeded();
  if (withClick) {
    await animateClickOn(page, locator);
  } else {
    await animateMoveTo(page, locator);
  }
  await action();
}

async function clickLocator(page, locator) {
  try {
    await locator.click({ timeout: 8000 });
  } catch {
    await dismissOverlays(page);
    await locator.click({ timeout: 8000, force: true });
  }
}

/**
 * 执行 AI 决策的单步操作
 * @param {import('playwright').Page} page
 * @param {object} decision
 * @param {{ focusZoom?: number, actionDelay?: number }} options
 */
export async function executeAgentAction(page, decision, options = {}) {
  const visual = mergeVisualConfig({
    zoom: options.focusZoom,
    ...options.visual,
  });
  const { actionDelay = 600 } = options;
  const { action, ref, text, option, key, duration } = decision;

  switch (action) {
    case 'click': {
      const locator = locatorByRef(page, ref);
      await focusThenAct(page, locator, visual, () => clickLocator(page, locator), { withClick: true });
      await page.waitForTimeout(actionDelay);
      return `点击 [${ref}]`;
    }

    case 'type': {
      const locator = locatorByRef(page, ref);
      const expected = text ?? '';
      try {
        const current = await locator.inputValue({ timeout: 3000 });
        if (current === expected && expected) {
          return `跳过 [${ref}]，已填写: ${expected}`;
        }
      } catch { /* 非 input 元素 */ }
      await focusThenAct(page, locator, visual, async () => {
        await locator.fill(expected, { timeout: 10000 });
      });
      await page.waitForTimeout(actionDelay);
      return `输入 [${ref}]: ${expected}`;
    }

    case 'select_option': {
      const locator = locatorByRef(page, ref);
      await focusOnElement(page, locator, { visual });
      await animateClickOn(page, locator);
      await locator.selectOption({ label: option }, { timeout: 10000 });
      await page.waitForTimeout(actionDelay);
      return `选择 [${ref}] 选项: ${option}`;
    }

    case 'press': {
      await page.keyboard.press(key ?? 'Enter');
      await page.waitForTimeout(actionDelay);
      return `按键: ${key}`;
    }

    case 'scroll': {
      const locator = locatorByRef(page, ref);
      await focusOnElement(page, locator, { visual: { ...visual, zoom: 1.1 } });
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(actionDelay);
      return `滚动到元素 [${ref}]`;
    }

    case 'scroll_smooth':
    case 'scroll_to_bottom':
    case 'scroll_to_top': {
      await resetFocus(page, { visual });
      await page.waitForTimeout(300);
      const target =
        action === 'scroll_to_top' ? 'top'
        : action === 'scroll_to_bottom' ? 'bottom'
        : (decision.target === 'top' ? 'top' : 'bottom');
      const speed = decision.speed ?? (/慢慢|缓慢|匀速/.test(decision.thought ?? '') ? 'slow' : 'normal');
      const msg = await smoothScroll(page, { target, speed, duration: decision.duration });
      await page.waitForTimeout(actionDelay);
      return msg;
    }

    case 'select_text': {
      const locator = locatorByRef(page, ref);
      await selectElementText(page, locator, visual);
      await page.waitForTimeout(actionDelay);
      return `选中 [${ref}] 的文字`;
    }

    case 'wait': {
      await page.waitForTimeout(duration ?? 1500);
      return `等待 ${duration ?? 1500}ms`;
    }

    case 'done':
      return decision.summary ?? '目标已完成';

    case 'blocked':
      throw new Error(decision.summary ?? '遇到无法自动完成的步骤');

    default:
      throw new Error(`AI 返回了未知动作: ${action}`);
  }
}
