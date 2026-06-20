/**
 * 自动关闭常见 Cookie 同意弹窗、遮罩层，避免阻挡后续操作
 * @param {import('playwright').Page} page
 */
export async function dismissOverlays(page) {
  const cookieSelectors = [
    '#onetrust-accept-btn-handler',
    'button:has-text("Accept All")',
    'button:has-text("Accept all")',
    'button:has-text("I Accept")',
    'button:has-text("Agree")',
    'button:has-text("同意")',
    'button:has-text("接受")',
    'button:has-text("Allow All")',
    'button:has-text("Got it")',
    '[aria-label="Accept cookies"]',
    '[aria-label="Close"]',
    '#close-pc-btn-handler',
  ];

  for (const selector of cookieSelectors) {
    try {
      const btn = page.locator(selector).first();
      if (await btn.isVisible({ timeout: 800 })) {
        await btn.click({ timeout: 3000, force: true });
        await page.waitForTimeout(500);
        console.log(`   ✓ 已关闭弹窗: ${selector}`);
      }
    } catch {
      // 该选择器不存在或不可见，继续尝试下一个
    }
  }

  // 移除可能残留的 OneTrust 遮罩
  await page.evaluate(() => {
    document.querySelectorAll('.onetrust-pc-dark-filter, #onetrust-banner-sdk').forEach((el) => {
      el.remove();
    });
    document.body.style.overflow = '';
  });
}
