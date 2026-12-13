const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');

const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 371;
test.use({ baseURL: `http://127.0.0.1:${port}` });
let server;
test.beforeAll(async () => (server = await startOwnServer(port)));
test.afterAll(() => server?.kill());

for (const width of [1440, 390])
  test(
    'Donor resume offers now or PKT clock and persists the choice ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await api(port, '/donor-delivery', { stop: true });
      await page.addInitScript((key) => localStorage.setItem('givelife-cloud-key', key), KEY);
      await page.goto('/new#/donors/all');
      const phone = width < 600; // a phone has the dock pill instead of the paused bar (owner, 2026-12-13)
      const resume = page.locator('#donorResumeStatus');
      const said = phone ? page.locator('#dpInfo') : resume;
      if (phone) await expect(page.locator('#dpStatus')).toBeVisible();
      else {
        await expect(resume).toContainText('DMs paused');
        await expect(resume.getByRole('button', { name: 'Resume now', exact: true })).toBeVisible();
      }
      await (
        phone
          ? page.locator('#dpStatusMain')
          : resume.getByRole('button', { name: 'At a time…', exact: true })
      ).click();
      const dialog = page.getByRole('dialog', { name: 'Resume donor DMs' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Resume now', exact: true })).toBeVisible();
      await expect(dialog.getByLabel('Date (Pakistan)', { exact: true })).toHaveAttribute(
        'type',
        'date',
      );
      await expect(dialog.getByLabel('Time (PKT)', { exact: true })).toHaveAttribute(
        'type',
        'time',
      );
      const tomorrow = new Date(Date.now() + 86400000 + 5 * 3600000).toISOString().slice(0, 10);
      await dialog.getByLabel('Date (Pakistan)', { exact: true }).fill(tomorrow);
      await dialog.getByLabel('Time (PKT)', { exact: true }).fill('18:30');
      await dialog.getByRole('button', { name: 'Schedule resume', exact: true }).click();
      await expect(dialog).not.toBeVisible();
      await expect(said).toContainText('06:30 PM PKT');
      await page.reload();
      await expect(said).toContainText('06:30 PM PKT');
      if (phone) {
        // the saved time is cancelled from ⋯ (the old bar's button)
        await page.locator('#dpMore').click();
        await page.getByRole('button', { name: 'Cancel the saved resume time' }).click();
        await expect(said).not.toContainText('PKT');
        await expect(page.locator('#dpStatus')).toBeVisible();
      } else {
        await expect(resume.getByRole('button', { name: 'Change time' })).toBeVisible();
        await page.getByRole('button', { name: 'Stop scheduled resume', exact: true }).click();
        await expect(resume).toContainText('DMs paused');
        await expect(resume).not.toContainText('PKT');
        await expect(
          page.getByRole('button', { name: 'Stop scheduled resume', exact: true }),
        ).not.toBeVisible();
      }
      // Resume restarts real DMs: the first tap asks on the button, the second resumes
      if (phone) {
        await page.getByRole('button', { name: 'Resume the DMs', exact: true }).click();
        const sure = page.getByRole('button', { name: 'Tap again to resume the DMs', exact: true });
        await expect(sure).toBeVisible();
        await expect(page.locator('#dpStatus')).toBeVisible(); // nothing resumed yet
        await sure.click();
        await expect(page.locator('#dpStatus')).toBeHidden();
        return;
      }
      await resume.getByRole('button', { name: 'Resume now', exact: true }).click();
      const sure = resume.getByRole('button', { name: 'Tap again to resume', exact: true });
      await expect(sure).toBeVisible();
      await expect(resume).toBeVisible(); // nothing resumed yet
      await sure.click();
      await expect(resume).toBeHidden();
    },
  );
