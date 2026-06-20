import { focusOnElement, resetFocus, selectElementText, mergeVisualConfig } from './focus.js';
import { animateClickOn, animateMoveTo, injectCursorEffects } from './cursor-effects.js';

/**
 * 执行单条场景动作
 * @param {import('playwright').Page} page
 * @param {object} action
 * @param {object} defaults - 场景默认配置
 */
export async function executeAction(page, action, defaults = {}) {
  const visual = mergeVisualConfig({
    zoom: defaults.focusZoom,
    highlight: defaults.highlight !== false,
    ...defaults.visual,
    ...action.visual,
    ...action.focus,
  });

  switch (action.type) {
    case 'goto':
      await page.goto(action.url, {
        waitUntil: action.waitUntil ?? 'domcontentloaded',
        timeout: action.timeout ?? 60000,
      });
      await injectCursorEffects(page);
      if (action.wait) await page.waitForTimeout(action.wait);
      break;

    case 'click': {
      const locator = page.locator(action.selector).first();
      if (action.focus !== false) {
        await focusOnElement(page, locator, { visual });
        await resetFocus(page, { visual });
      }
      await animateClickOn(page, locator);
      await locator.click({
        timeout: action.timeout ?? 10000,
        force: action.force ?? false,
      });
      if (action.wait) await page.waitForTimeout(action.wait);
      break;
    }

    case 'hover': {
      const locator = page.locator(action.selector).first();
      if (action.focus !== false) {
        await focusOnElement(page, locator, { visual });
      }
      await animateMoveTo(page, locator);
      await locator.hover({ timeout: action.timeout ?? 10000 });
      if (action.wait) await page.waitForTimeout(action.wait);
      break;
    }

    case 'select': {
      const locator = page.locator(action.selector).first();
      await selectElementText(page, locator);
      if (action.wait) await page.waitForTimeout(action.wait);
      break;
    }

    case 'type': {
      const locator = page.locator(action.selector).first();
      if (action.focus !== false) {
        await focusOnElement(page, locator, { visual });
        await resetFocus(page, { visual });
      }
      await animateMoveTo(page, locator);
      if (action.clear) await locator.clear();
      await locator.fill(action.text ?? '', { timeout: action.timeout ?? 10000 });
      if (action.wait) await page.waitForTimeout(action.wait);
      break;
    }

    case 'menu': {
      if (action.trigger) {
        const trigger = page.locator(action.trigger).first();
        await focusOnElement(page, trigger, { visual });
        await resetFocus(page, { visual });
        await animateClickOn(page, trigger);
        await trigger.click({ timeout: action.timeout ?? 10000 });
        await page.waitForTimeout(action.menuWait ?? 400);
      }
      const item = page.locator(action.selector).first();
      await focusOnElement(page, item, { visual: { ...visual, zoom: (visual.zoom ?? 1.28) + 0.1 } });
      await resetFocus(page, { visual });
      await animateClickOn(page, item);
      await item.click({ timeout: action.timeout ?? 10000 });
      if (action.wait) await page.waitForTimeout(action.wait);
      break;
    }

    case 'wait':
      await page.waitForTimeout(action.duration ?? 1000);
      break;

    case 'waitFor': {
      const locator = page.locator(action.selector).first();
      await locator.waitFor({
        state: action.state ?? 'visible',
        timeout: action.timeout ?? 15000,
      });
      if (action.focus) {
        await focusOnElement(page, locator, visual);
      }
      break;
    }

    case 'scroll': {
      const locator = page.locator(action.selector).first();
      await focusOnElement(page, locator, { visual: { ...visual, zoom: 1.0 } });
      if (action.wait) await page.waitForTimeout(action.wait);
      break;
    }

    case 'resetFocus':
      await resetFocus(page);
      break;

    case 'screenshot':
      await page.screenshot({
        path: action.path,
        fullPage: action.fullPage ?? false,
      });
      break;

    default:
      throw new Error(`未知动作类型: ${action.type}`);
  }
}

/**
 * 顺序执行场景中的所有动作
 */
export async function executeScenario(page, scenario) {
  const defaults = scenario.defaults ?? {};
  const actions = scenario.actions ?? [];

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    const label = action.name ?? action.type;
    console.log(`  [${i + 1}/${actions.length}] ${label}`);
    await executeAction(page, action, defaults);
  }

  // 录制结束前恢复视口
  await resetFocus(page);
}
