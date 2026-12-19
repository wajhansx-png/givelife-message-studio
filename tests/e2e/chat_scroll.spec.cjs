const { test, expect } = require('@playwright/test');
test.use({ trace: 'off' });

/* Chat (owner's new design): your message jumps to the top after you send, the reply writes in below it without a jump,
   scrolling up stops it and shows Latest reply, the send arrow is grey until there is text, and Copy sits beside a bubble. */
const items = Array.from({ length: 8 }, (_, i) => ({
  who: i % 2 ? 'app' : 'you',
  text:
    i % 2
      ? 'Rs. ' + (30 - i) + ',000 left. Captions updated.'
      : 'Amount left is Rs. ' + (30 - i) + 'k',
  t: i + 1,
  turn_id: 'turn-' + i,
}));
async function open(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    localStorage.setItem('givelife-cloud-key', 'manual-fix-preview-key');
    localStorage.setItem('givelife-theme', 'dark');
    localStorage.removeItem('givelife-chat');
  });
  await page.route('**/chat', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: { items } }) : route.continue(),
  );
  let delay = 900;
  await page.route('**/command', async (route) => {
    await new Promise((r) => setTimeout(r, delay));
    route.fulfill({ json: { handled: true, reply: 'Rs. 8,000 left. Captions updated.' } });
  });
  await page.goto('/new');
  await expect(page.locator('#leftChip')).toContainText('25,000');
  await page.evaluate(() => document.getElementById('chatOpen').click());
  await expect(page.locator('#hist')).toBeVisible();
  await expect(page.locator('#histLog > .e').first()).toBeVisible();
  return (ms) => (delay = ms);
}
const geo = (page) =>
  page.evaluate(() => {
    const log = document.getElementById('histLog'),
      mine = [...log.children].filter((n) => n.classList.contains('you')).at(-1);
    return {
      top: Math.round(log.scrollTop),
      mineTop: mine
        ? Math.round(mine.getBoundingClientRect().top - log.getBoundingClientRect().top)
        : null,
      pill: !document.getElementById('histLatest').hidden,
      form: document.getElementById('histForm').className,
    };
  });

for (const [name, w, h] of [
  ['phone', 386, 641],
  ['computer', 1440, 900],
]) {
  test(
    name + ': send puts your message at the top, the reply fills in without a jump',
    async ({ page }) => {
      await open(page, w, h);
      const go = page.locator('#histForm .go');
      await expect(go).toHaveCSS('background-color', 'rgb(58, 58, 60)'); // grey: nothing to send
      await page.fill('#histCmd', 'Amount left is Rs. 8k');
      await expect(page.locator('#histForm')).toHaveClass(/has-text/);
      await expect(go).toHaveCSS('background-color', 'rgb(10, 132, 255)');
      await page.press('#histCmd', 'Enter');
      await expect(page.locator('#histLog > .e.dots')).toContainText('Writing');
      await expect(page.locator('#histForm')).toHaveClass(/busy/);
      const writing = await geo(page);
      expect(writing.mineTop).toBeGreaterThanOrEqual(0);
      expect(writing.mineTop).toBeLessThan(40); // at the top of the log
      await expect(page.locator('#histLog > .e.bot').last()).toContainText('Rs. 8,000 left');
      await expect(page.locator('#histForm')).not.toHaveClass(/busy/);
      const after = await geo(page);
      expect(Math.abs(after.top - writing.top)).toBeLessThan(6); // the reply took the free room: no jump
      expect(Math.abs(after.mineTop - writing.mineTop)).toBeLessThan(6);
    },
  );

  test(
    name + ': scrolling up while it writes keeps your place and shows Latest reply',
    async ({ page }) => {
      await open(page, w, h);
      await page.fill('#histCmd', 'Amount left is Rs. 8k');
      await page.press('#histCmd', 'Enter');
      await expect(page.locator('#histLog > .e.dots')).toBeVisible();
      await page.evaluate(() => (document.getElementById('histLog').scrollTop = 0));
      await expect(page.locator('#histLog > .e.bot').last()).toContainText('Rs. 8,000 left');
      await expect(page.locator('#histLatest')).toBeVisible();
      expect((await geo(page)).top).toBeLessThan(40); // it did not drag you down
      await page.locator('#histLatest').click();
      await expect(page.locator('#histLatest')).toBeHidden();
      const end = await page.evaluate(() => {
        const l = document.getElementById('histLog');
        return l.scrollHeight - l.clientHeight - l.scrollTop;
      });
      expect(end).toBeLessThan(64);
    },
  );

  test(
    name + ': Copy sits beside the bubble, not on the text, and shows on hover or tap',
    async ({ page }) => {
      await open(page, w, h);
      const bubble = page.locator('#histLog > .e.bot').first();
      const copy = bubble.locator('.message-copy');
      await expect(copy).toHaveCSS('opacity', '0');
      if (w > 900) await bubble.hover();
      else await bubble.click({ position: { x: 20, y: 10 } });
      await expect(copy).toHaveCSS('opacity', '1');
      const b = await bubble.boundingBox(),
        c = await copy.boundingBox();
      expect(c.x).toBeGreaterThanOrEqual(b.x + b.width); // outside the bubble, to its right
    },
  );
}
