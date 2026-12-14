/* User journeys across the main page and its dialogs. Fake server only, no real sends. */
const { test, expect } = require('@playwright/test');
const KEY = 'manual-fix-preview-key';
test.use({ reducedMotion: 'reduce', viewport: { width: 390, height: 750 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem('givelife-cloud-key', key), KEY);
});
const tabs = (page, key) => page.locator('#ui2Tabs [data-tab="' + key + '"]');
function gate() {
  let release;
  const ready = new Promise((r) => {
    release = r;
  });
  return { ready, release };
}
test('Thank donors opens from home, closes to Donated, then Back returns to the message', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/new');
  await tabs(page, 'thanks').click();
  await expect(page.locator('#donorThanksDialog')).toBeVisible();
  await expect(tabs(page, 'thanks')).toHaveAttribute('aria-current', 'true');
  await page.locator('#thanksClose').click();
  await expect(page).toHaveURL(/#\/donors\/donated$/);
  await expect(page.locator('#donorsPage')).toHaveAttribute('data-list', 'donated');
  await page.locator('#donorMainBottom').click();
  await expect(page).toHaveURL(/\/new$/);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('Thank donors can be retried when its first load failed', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route('**/donor-thanks', (route) =>
    route.fulfill({ status: 503, json: { error: 'Could not load thank you message' } }),
  );
  await page.goto('/new');
  await tabs(page, 'thanks').click();
  await expect(page.locator('#donorNotice')).toContainText('Could not load');
  await expect(page).toHaveURL(/#\/donors\/donated$/);
  await page.unroute('**/donor-thanks');
  const box = await tabs(page, 'thanks').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#donorThanksDialog')).toBeVisible();
});

test('Case tools open Thank donors and Volunteers, without a delayed tab change', async ({
  page,
}) => {
  await page.goto('/new#/case');
  await page.locator('#crTools').click();
  await page.locator('#crMenu').getByText('Thank donors', { exact: true }).click();
  await expect(page.locator('#donorThanksDialog')).toBeVisible();
  await page.locator('#thanksClose').click();
  await page.locator('#dpBack').click();
  await expect(page).toHaveURL(/#\/case$/);
  await page.locator('#crTools').click();
  await page.locator('#crMenu').getByText('Volunteers', { exact: true }).click();
  await expect(page.locator('#donorVolunteers')).toBeVisible();
  await page.locator('.donor-tabs [data-tab=important]').click();
  await expect(page).toHaveURL(/#\/donors\/important$/);
  await expect(page.locator('#donorsPage')).toHaveAttribute('data-list', 'important');
});

test('Reopening Case after switching desktop pages still closes to the main message', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/new');
  await tabs(page, 'case').click();
  await expect(page.locator('#casePage')).toBeVisible();
  const where = await tabs(page, 'message').boundingBox();
  await page.mouse.click(where.x + 10, where.y + 10);
  await expect(page.locator('#casePage')).toBeHidden();
  await tabs(page, 'case').click();
  await page.locator('#crBack').click();
  await expect(page).toHaveURL(/\/new$/);
  await expect(tabs(page, 'message')).toHaveAttribute('aria-current', 'true');
});

test('Recall Today and each university tab in a fresh window without losing the selected list', async ({
  page,
  context,
}) => {
  await page.goto('/new');
  await tabs(page, 'donors').click();
  for (const tab of ['today', 'fast', 'giki', 'lse']) {
    await page.locator('.donor-tabs [data-tab="' + tab + '"]').click();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('givelife-last-route')))
      .toBe('donors/' + tab);
  }
  const next = await context.newPage();
  await next.addInitScript((key) => localStorage.setItem('givelife-cloud-key', key), KEY);
  await next.goto('/new');
  await expect(next.locator('#donorsPage')).toHaveAttribute('data-list', 'lse');
  await next.locator('#dpBack').click();
  await expect(next.locator('#donorsPage')).toBeHidden();
});

test('Notes can recover after a read failure, including when opened from Case', async ({
  page,
}) => {
  let reads = 0;
  await page.route('**/notes', (route) => {
    expect(route.request().method()).toBe('GET');
    if (++reads === 1) return route.fulfill({ status: 503, json: { error: 'Read failed' } });
    return route.fulfill({ json: { html: '<p>Draft</p>', revision: 2, locked: false } });
  });
  await page.goto('/new#/case');
  await page.locator('#crTools').click();
  await page.locator('#crMenu').getByText('Notes', { exact: true }).click();
  await expect(page.locator('#notesRetry')).toHaveText('Retry loading');
  await page.locator('#notesRetry').click();
  await expect(page.locator('#notesEditor')).toHaveText('Draft');
  await page.reload();
  await expect(page.locator('#notesEditor')).toBeVisible();
  await page.locator('#notesBack').click();
  await expect(page).toHaveURL(/#\/case$/);
  await expect(page.locator('#casePage')).toBeVisible();
});

test('Leaving Notes waits for autosave and flushes edits typed during it', async ({ page }) => {
  const held = gate(),
    writes = [];
  await page.route('**/notes', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { html: '<p>Draft</p>', revision: 1 } });
    const update = route.request().postDataJSON();
    writes.push(update);
    if (writes.length === 1) await held.ready;
    await route.fulfill({ json: { revision: update.revision + 1 } });
  });
  await page.goto('/new#/notes');
  const editor = page.locator('#notesEditor');
  await editor.fill('First');
  await expect.poll(() => writes.length).toBe(1);
  await editor.fill('Second');
  await page.locator('#notesBack').click();
  held.release();
  await expect(page.locator('#foundationNotes')).toBeHidden();
  expect(writes.map((x) => x.revision)).toEqual([1, 2]);
  expect(writes[1].html).toContain('Second');
});

test('invalid amounts cannot turn into different amounts or finish a case', async ({ page }) => {
  const posts = [];
  await page.route(/\/(cases|case-run)$/, async (route) => {
    if (route.request().method() === 'GET') return route.continue();
    posts.push(route.request().postDataJSON());
    await route.fulfill({ status: 400, json: { error: 'unexpected request' } });
  });
  await page.goto('/new');
  await tabs(page, 'more').click();
  await page
    .locator('#ui2Sheet')
    .getByRole('button', { name: /^New case/ })
    .click();
  await page.locator('#ui2NcName').fill('Example');
  for (const value of ['-3500', '40k', '1e4', '1,2,3', '500 and 300']) {
    await page.locator('#ui2NcLeft').fill(value);
    await page.locator('.ui2-nc-go').click();
    await expect(page.locator('.ui2-nc-err')).toContainText('how much money');
  }
  await page.locator('.ui2-nc-cancel').click();
  await page.goto('/new#/case');
  const sheet = page.locator('#caseSheet');
  await expect(page.locator('.cr-row')).toHaveCount(6);
  await page.locator('#crPrepare').click();
  await sheet.locator('[data-k=case]').first().click();
  await sheet.getByRole('button', { name: 'Change amount' }).click();
  await sheet.locator('input[type=number]').fill('');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#csError')).toContainText('Enter an amount');
  expect(posts).toEqual([]);
});

test('case delete confirmation belongs to the selected case only', async ({ page }) => {
  let deletes = 0;
  await page.route('**/case-run', async (route) => {
    const r = await route.fetch();
    const data = await r.json();
    data.cases = [
      { id: 'a', current: true, name: 'Open' },
      { id: 'b', name: 'Second' },
      { id: 'c', name: 'Third' },
    ];
    await route.fulfill({ json: data });
  });
  await page.route('**/cases', async (route) => {
    if (route.request().method() === 'GET') return route.continue();
    deletes++;
    await route.fulfill({ status: 409, json: { error: 'Not saved' } });
  });
  await page.goto('/new#/case');
  await expect(page.locator('.cr-row')).toHaveCount(6);
  await page.locator('#crPrepare').click();
  const sheet = page.locator('#caseSheet');
  await sheet.locator('[data-k=case]').first().click();
  await sheet.getByRole('button', { name: 'Switch or new case' }).click();
  const pick = sheet.locator('select');
  const del = sheet.getByRole('button', { name: 'Delete this case', exact: true });
  await pick.selectOption('b');
  await del.click();
  await pick.selectOption('c');
  await expect(del).toBeVisible();
  await del.click();
  expect(deletes).toBe(0);
  await sheet.getByText('Tap again to delete').click();
  await expect(page.locator('#csError')).toHaveText('Not saved');
  await expect(del).toBeEnabled();
  expect(deletes).toBe(1);
});

test('main Auto cannot double-post and a rejected stop does not falsely show OFF', async ({
  page,
}) => {
  const hold = gate(),
    posts = [];
  await page.route('**/autopilot', async (route) => {
    if (route.request().method() === 'GET') {
      const response = await route.fetch();
      return route.fulfill({ json: { ...(await response.json()), on: true } });
    }
    posts.push(route.request().postDataJSON());
    await hold.ready;
    await route.fulfill({ status: 503, json: { error: 'No response from Auto' } });
  });
  await page.goto('/new');
  const auto = page.locator('#auto');
  await expect(auto).toHaveAttribute('aria-checked', 'true');
  await auto.click();
  await expect(auto).toBeDisabled();
  await auto.evaluate((button) => button.click());
  hold.release();
  await expect(auto).toBeEnabled();
  await expect(auto).toHaveAttribute('aria-checked', 'true');
  expect(posts).toEqual([{ on: false }]);
});

test('Settings rolls back a refused auto-DM change and shows the error in place', async ({
  page,
}) => {
  const hold = gate();
  await page.route('**/autopilot-settings', async (route) => {
    await hold.ready;
    await route.fulfill({ status: 503, json: { error: 'Settings unavailable' } });
  });
  await page.goto('/new#/settings');
  const control = page.locator('#swDm');
  await expect(control).toBeEnabled();
  const before = await control.isChecked();
  await page.locator('#set label').filter({ has: control }).first().click();
  await expect(control).toBeDisabled();
  hold.release();
  await expect(control).toBeEnabled();
  expect(await control.isChecked()).toBe(before);
  await expect(page.locator('#dmSettingsNotice')).toBeVisible();
  await expect(page.locator('#dmSettingsNotice')).toHaveText('Settings unavailable');
});

test('Memory errors remain visible and a late Forget cannot reopen Settings', async ({ page }) => {
  const hold = gate();
  let reads = 0,
    writes = 0;
  await page.route('**/knowledge', async (route) => {
    if (route.request().method() === 'GET') {
      if (!reads++) return route.fulfill({ status: 503, json: { error: 'Memory unavailable' } });
      return route.fulfill({
        json: { entries: [{ text: 'Example', id: 'a' }], feedback_count: 0, archived_turns: 0 },
      });
    }
    if (!writes++) return route.fulfill({ status: 503, json: { error: 'Could not forget' } });
    await hold.ready;
    await route.fulfill({ json: { removed: true } });
  });
  await page.goto('/new#/settings');
  await page.locator('#openMemory').click();
  await expect(page.locator('#memoryContent')).toHaveText('Memory unavailable');
  await page.locator('#memoryClose').click();
  await expect(page).toHaveURL(/#\/settings$/);
  await page.locator('#openMemory').click();
  const forget = page.locator('#memoryContent button');
  await forget.click();
  await expect(page.locator('#memoryContent')).toContainText('Could not forget');
  await forget.click();
  await expect(forget).toBeDisabled();
  await page.locator('#memoryClose').click();
  await expect(page).toHaveURL(/#\/settings$/);
  const reply = page.waitForResponse('**/knowledge');
  hold.release();
  await reply;
  await page.locator('#setCloseBottom').click();
  await expect(page).toHaveURL(/\/new$/);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('Short landscape phones and small desktops keep case actions, chat and main labels within reach', async ({
  page,
}) => {
  const within = async (selector) => {
    const clipped = await page.locator(selector).evaluateAll((nodes) =>
      nodes
        .filter((node) => {
          const r = node.getBoundingClientRect();
          if (!r.width || !r.height) return true;
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return (
            r.left < -1 ||
            r.right > innerWidth + 1 ||
            r.top < -1 ||
            r.bottom > innerHeight + 1 ||
            !node.contains(hit) ||
            node.scrollWidth > node.clientWidth + 1
          );
        })
        .map((node) => node.id || node.ariaLabel || node.className),
    );
    expect(clipped, selector).toEqual([]);
  };
  for (const [width, height] of [
    [568, 320],
    [740, 360],
    [900, 600],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/new');
    await expect(page.locator('#groupPreview')).toBeVisible();
    await within('#ui2GroupPicker,#ui2GroupMore .test-row');
    await page.goto('/new#/case');
    await expect(page.locator('.cr-row')).toHaveCount(6);
    await within('#crPrepare,.cr-row .cr-gear,.cr-row .cr-sw,#crTools,#crSettings,#crBack');
    await expect(page.locator('.cr-main')).toBeVisible();
    expect(
      await page.locator('.cr-main').evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(1);
    await page.locator('#crBack').click();
    await expect(page).toHaveURL(/\/new$/);
    await tabs(page, 'chat').click();
    await expect(page.locator('#hist')).toBeVisible();
    await within('#histForm button.go');
    await page.locator('#histMain:visible,#histClose:visible').first().click();
    await expect(page).toHaveURL(/\/new$/);
  }
});

test('Locked Notes never show a previous editor, and selection tools fit a small phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route('**/notes', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { locked: true } });
    return route.fulfill({ json: { html: '<p>Private note</p>', revision: 3 } });
  });
  await page.goto('/new#/notes');
  const editor = page.locator('#notesEditor');
  await expect(page.locator('#notesPassword')).toBeVisible();
  await expect(editor).toBeHidden();
  expect(
    await page.locator('#notesLocked').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.locator('#notesPassword').fill('example');
  await page.locator('#notesUnlockButton').click();
  await expect(editor).toHaveText('Private note');
  await editor.selectText();
  await expect(page.locator('#foundationNotes')).toHaveAttribute('data-ui2-sel', '');
  await page.locator('.ui2-note-color').click();
  await expect(page.locator('.ui2-note-swatches')).toBeVisible();
  const bounds = await page.locator('#notesTools :is(select,button):visible').evaluateAll((els) =>
    els.every((e) => {
      const r = e.getBoundingClientRect();
      return (
        r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1
      );
    }),
  );
  expect(bounds).toBe(true);
  await page.locator('#notesBack').click();
  await expect(page).toHaveURL(/\/new$/);
  await tabs(page, 'notes').click();
  await expect(page.locator('#notesPassword')).toHaveValue('');
  await expect(editor).toBeHidden();
  await expect(editor).toHaveText('');
});

function messageBank(source, kind = 'group', revision = 2) {
  return {
    source,
    items: [source + ' version'],
    drafts: { [kind]: source },
    revision,
    state: 'Ready',
  };
}
test('A delayed group load cannot overwrite a DM or send the wrong text after switching screens', async ({
  page,
}) => {
  const delay = gate();
  let asked = false;
  await page.route('**/focus-bank?kind=*', async (r) => {
    if (r.request().url().endsWith('=group')) {
      asked = true;
      await delay.ready;
      return r.fulfill({
        json: { ...messageBank('Old group'), drafts: { group: 'Old group', dm: 'Obsolete DM' } },
      });
    }
    return r.fulfill({ json: messageBank('Current DM', 'dm') });
  });
  await page.goto('/new#/preview');
  await expect.poll(() => asked).toBe(true);
  await expect(page.locator('#focusTest')).toBeDisabled();
  await page.locator('#focusBack').click();
  await expect(page.locator('#messageFocus')).toBeHidden();
  await page.evaluate(() => {
    setView('dm');
    Nav.go('preview');
  });
  await expect(page.locator('#focusFormatted')).toHaveText('Current DM');
  const response = page.waitForResponse(/focus-bank\?kind=group/);
  delay.release();
  await response;
  await expect(page.locator('#dm')).toHaveValue('Current DM');
  await page.locator('.ui2-swipe-next').click();
  await expect(page.locator('#focusFormatted')).toHaveText('Current DM version');
  await expect(page.locator('#dm')).toHaveValue('Current DM');
});

test('Style fix blocks Test and Generate until it finishes, without sending an unsaved version', async ({
  page,
}) => {
  const delay = gate(),
    posts = [];
  await page.route('**/focus-bank?kind=group', (r) =>
    r.fulfill({ json: messageBank('Saved text') }),
  );
  await page.route('**/style-fix', async (r) => {
    await delay.ready;
    await r.fulfill({ json: { text: 'Fixed text', changed: true, changes: ['Spacing'] } });
  });
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(new URL(r.url()).pathname);
  });
  await page.goto('/new#/preview');
  await page.locator('#focusStyleFix').click();
  await expect(page.locator('#focusTest')).toBeDisabled();
  await expect(page.locator('#messageFocus .ui2-gen-btn')).toBeDisabled();
  delay.release();
  await expect(page.locator('#focusFormatted')).toHaveText('Fixed text');
  await expect(page.locator('#ui2Swipe')).toHaveAttribute('data-draft', '1');
  await page.locator('#focusTest').click();
  await expect(page.locator('#ui2Note')).toContainText('not saved yet');
  expect(posts.filter((x) => ['/focus-bank', '/test', '/send'].includes(x))).toEqual([]);
});

test('A delayed Generate response cannot replace or change the next message', async ({ page }) => {
  const delay = gate();
  await page.route('**/focus-bank?kind=*', (r) =>
    r.fulfill({
      json: r.request().url().endsWith('=group')
        ? messageBank('Group')
        : messageBank('Direct', 'dm'),
    }),
  );
  await page.route('**/focus-bank', async (r) => {
    await delay.ready;
    await r.fulfill({ json: messageBank('Old generated group') });
  });
  await page.goto('/new#/preview');
  const sent = page.waitForRequest((r) => r.url().endsWith('/focus-bank') && r.method() === 'POST');
  await page.locator('#messageFocus .ui2-gen-btn').click();
  await sent;
  await page.locator('#focusBack').click();
  await expect(page.locator('#messageFocus')).toBeHidden();
  await page.evaluate(() => {
    setView('dm');
    Nav.go('preview');
  });
  await expect(page.locator('#focusFormatted')).toHaveText('Direct');
  const response = page.waitForResponse(/\/focus-bank$/);
  delay.release();
  await response;
  await page.locator('.ui2-swipe-next').click();
  await expect(page.locator('#focusFormatted')).toHaveText('Direct version');
  await expect(page.locator('#focusTest')).toBeEnabled();
});

test('A failed message load leaves the draft untouched and Back still works', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('focus-draft-group', 'Unsaved local text'));
  await page.route('**/focus-bank?kind=group', (r) =>
    r.fulfill({ status: 503, json: { error: 'Read error' } }),
  );
  await page.goto('/new#/preview');
  await expect(page.locator('#ui2Note')).toContainText('Read error');
  await expect(page.locator('#focusTest')).toBeDisabled();
  await page.locator('#focusBack').click();
  await expect(page.locator('#messageFocus')).toBeHidden();
  expect(await page.evaluate(() => sessionStorage.getItem('focus-draft-group'))).toBe(
    'Unsaved local text',
  );
});

test('GIKI pages do not change the page restored in a new GiveLife tab', async ({
  page,
  context,
}) => {
  await page.goto('/new#/donors/important');
  await expect(page.locator('#donorsPage')).toHaveAttribute('data-list', 'important');
  for (const url of ['/giki', '/giki2']) {
    await page.goto(url);
    await expect(page.locator('#donorVolunteers')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('givelife-last-route'))).toBe(
      'donors/important',
    );
  }
  const tab = await context.newPage();
  await tab.goto('/new');
  await expect(tab.locator('#donorsPage')).toHaveAttribute('data-list', 'important');
  await tab.close();
});
