/* Opens Receipt on a private server (own_server.cjs), as the owner does: More on a phone or tablet, the side bar on a
   computer. */
const { expect } = require('@playwright/test');
const { KEY } = require('./own_server.cjs');
async function fromMore(page) {
  if (page.viewportSize().width >= 900) await page.locator('.ui2-tab[data-tab="receipt"]').click();
  else {
    await page
      .locator('button:visible', { hasText: /^More$/ })
      .first()
      .click();
    await page.locator('#ui2ReceiptTile').click();
  }
  await expect(page.locator('#rcPage')).toBeVisible();
}
async function openReceipt(page, port, w = 386, h = 641) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto(`http://127.0.0.1:${port}/new`);
  await fromMore(page);
  await expect(page.locator('#rcSaved')).toHaveText(/^GL-\d{6} · New$/);
}
module.exports = { openReceipt, fromMore };
