/* The phone donor sheet (a name tap): a grabber and "Swipe down to close", a swipe down on it (or a flick) closes it,
   Done closes it and it stays closed (even when a switch inside was still saving), and Top donors has no group heading. */
const { test, expect } = require('@playwright/test');
const { startOwnServer, api, KEY } = require('./own_server.cjs');

const port = Number(process.env.GIVELIFE_TEST_PORT || 3011) + 2761;
test.use({ baseURL: `http://127.0.0.1:${port}` });
let server;
test.beforeAll(async () => {
  server = await startOwnServer(port);
  for (let i = 1; i <= 6; i++)
    await api(port, '/donors', {
      action: 'add',
      name: 'Sheet donor ' + i,
      phone: '+92301' + (3000000 + i),
    });
  const g = await api(port, '/donors', {
    action: 'add',
    name: 'Donor Giki Good',
    phone: '+923013999999',
  });
  await api(port, '/donors', { action: 'update', id: g.donor.id, important: true });
  await api(port, '/donors', { action: 'update', id: g.donor.id, top_donor: true });
});
test.afterAll(() => server?.kill());

async function open(page, hash = '#/donors/all') {
  await page.setViewportSize({ width: 386, height: 641 });
  await page.addInitScript((k) => localStorage.setItem('givelife-cloud-key', k), KEY);
  await page.goto('/new' + hash);
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
}
const sheet = (page) => page.locator('.donor-more[open] .dp-sheet');
async function openSheet(page, n = 0) {
  await page.locator('#donorRows .donor-row .donor-name').nth(n).click();
  await expect(sheet(page)).toBeVisible();
  await page.waitForTimeout(350); // the slide-up animation
}
/* a finger: pointer events on the element at (x, y), moving down by dy in steps */
async function swipe(page, x, y, dy, ms = 400) {
  await page.evaluate(
    async ([x, y, dy, ms]) => {
      const target = document.elementFromPoint(x, y);
      const ev = (type, yy) =>
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: x,
            clientY: yy,
            buttons: type === 'pointerup' ? 0 : 1,
          }),
        );
      ev('pointerdown', y);
      const steps = 8;
      for (let i = 1; i <= steps; i++) {
        await new Promise((r) => setTimeout(r, ms / steps));
        ev('pointermove', y + (dy * i) / steps);
      }
      ev('pointerup', y + dy);
    },
    [x, y, dy, ms],
  );
}

test('the sheet has a grabber and a clear "swipe down" cue, and a swipe down on it closes it', async ({
  page,
}) => {
  await open(page);
  await openSheet(page);
  const grab = page.locator('.dp-sheet .dp-grab');
  await expect(grab).toBeVisible();
  await expect(grab).toContainText('Swipe down to close');
  const g = await grab.boundingBox();
  // too short a pull: it springs back and stays open
  await swipe(page, g.x + g.width / 2, g.y + 8, 40);
  await page.waitForTimeout(400);
  await expect(sheet(page)).toBeVisible();
  const top0 = (await sheet(page).boundingBox()).y;
  expect(top0).toBeLessThan(641 * 0.5);
  // a long pull closes it
  await swipe(page, g.x + g.width / 2, g.y + 8, 220);
  await expect(sheet(page)).toBeHidden();
  // the list is still there and the sheet stays closed
  await page.waitForTimeout(600);
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('#donorRows .donor-row').first()).toBeVisible();
});

test('a quick flick down on the title closes it; the sheet follows the finger and the dim fades', async ({
  page,
}) => {
  await open(page);
  await openSheet(page, 1);
  const head = await page.locator('.dp-sheet .dp-sheet-head strong').boundingBox();
  const before = (await sheet(page).boundingBox()).y;
  // half way: the sheet has moved down with the finger
  await page.evaluate(
    ([x, y]) => {
      const t = document.elementFromPoint(x, y);
      const mk = (type, yy) =>
        t.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 9,
            pointerType: 'touch',
            isPrimary: true,
            clientX: x,
            clientY: yy,
            buttons: 1,
          }),
        );
      mk('pointerdown', y);
      mk('pointermove', y + 20);
      mk('pointermove', y + 60);
    },
    [head.x + 20, head.y + head.height / 2],
  );
  const moved = (await sheet(page).boundingBox()).y;
  expect(moved - before).toBeGreaterThan(40);
  // the finger lets go quickly: a flick closes it even though it is short
  await page.evaluate(
    ([x, y]) => {
      const t = document.elementFromPoint(x, y) || document.body;
      t.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: 9,
          pointerType: 'touch',
          isPrimary: true,
          clientX: x,
          clientY: y + 60,
        }),
      );
    },
    [head.x + 20, head.y + head.height / 2],
  );
  await expect(sheet(page)).toBeHidden();
});

test('Done closes the sheet and it never opens again, even when a switch was still saving', async ({
  page,
}) => {
  await open(page);
  // slow saves, so Done can be tapped before the switch finishes
  await page.route('**/donors', async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 900));
    await route.continue();
  });
  await openSheet(page, 2);
  await sheet(page).getByRole('switch', { name: 'Top donor' }).click();
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(sheet(page)).toBeHidden();
  await page.waitForTimeout(2500);
  await expect(sheet(page)).toBeHidden();
  // and the name still opens it when it is tapped again later
  await page.locator('#donorRows .donor-row .donor-name').nth(0).click();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(sheet(page)).toBeHidden();
  await page.waitForTimeout(800);
  await expect(sheet(page)).toBeHidden();
});

test('Top donors has no group heading (Giki, Fast and LSE have their own tabs)', async ({
  page,
}) => {
  await open(page, '#/donors/top');
  await expect(page.locator('#donorRows .donor-row', { hasText: 'Donor Giki Good' })).toBeVisible();
  await expect(page.locator('#donorRows .donor-group-head')).toHaveCount(0);
  await expect(page.locator('#donorsPage')).not.toContainText('GIKI Donors');
});
