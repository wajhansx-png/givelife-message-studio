const { test, expect } = require('@playwright/test');

async function unlock(page, width, height = 850) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() =>
    localStorage.setItem('givelife-cloud-key', 'manual-fix-preview-key'),
  );
  await page.request.post('/__test/seed', {
    headers: { Authorization: 'Bearer manual-fix-preview-key' },
    data: { reset_notes: true },
  });
  await page.goto('/new#/donors/all/notes');
  await page.locator('#notesPassword').fill('test-preview-only-pin');
  await page.locator('#notesUnlockButton').click();
  await expect(page.locator('#notesEditor')).toBeVisible();
}

test('Enter starts the next paragraph in the default colour; earlier colour is kept', async ({
  page,
}) => {
  await unlock(page, 1280, 800);
  await expect(page.locator('#notesSync')).toHaveText('Saved'); // loaded: nothing refills the editor later
  const editor = page.locator('#notesEditor');
  await editor.evaluate((e) => {
    e.innerHTML = '<p><font color="#f4a4ad">Red line</font></p>';
    e.dispatchEvent(new Event('input', { bubbles: true })); // an edit, as typing would be: a late load keeps it
    const r = document.createRange();
    r.selectNodeContents(e.querySelector('font'));
    r.collapse(false);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    e.focus();
  });
  await page.keyboard.press('Enter');
  await page.keyboard.type('plain');
  const html = await editor.innerHTML();
  expect(html).toContain('<font color="#f4a4ad">Red line</font>');
  expect(html).toMatch(/<p>plain<\/p>/);
  expect(html).not.toMatch(/<font[^>]*>plain/);
});

/* Notes | Our data (owner, 2026-12-25): the same page twice, each with its own words */
const editor = (page) => page.locator('#notesEditor');
const tab = (page, name) => page.locator('#notesTabs').getByRole('button', { name });
const type = async (page, text) => {
  await editor(page).click();
  await page.keyboard.type(text);
};
const saved = (page) =>
  page.evaluate(async () => {
    const r = await (await fetch('/notes')).json();
    return [r.html, r.data?.html];
  });

for (const [w, h] of [
  [386, 700],
  [1280, 800],
])
  test(`Our data has its own words at ${w}px: quick switching, a reload and Undo never mix them`, async ({
    page,
  }) => {
    await unlock(page, w, h);
    await expect(page.locator('#notesSync')).toHaveText('Saved');
    await expect(tab(page, 'Notes')).toHaveAttribute('aria-pressed', 'true');
    await type(page, 'Call the hospital');
    await tab(page, 'Our data').click(); // at once: the save of Notes is not done yet
    await expect(editor(page)).toHaveText('');
    await expect(editor(page)).toHaveClass(/is-empty/);
    await page.keyboard.press('Control+z'); // an old step of the other page changes nothing here
    await expect(editor(page)).toHaveText('');
    await type(page, 'Group: Lahore Helpers');
    await expect(editor(page)).not.toHaveClass(/is-empty/);
    await tab(page, 'Notes').click();
    await expect(editor(page)).toHaveText('Call the hospital');
    await tab(page, 'Our data').click();
    await expect(editor(page)).toHaveText('Group: Lahore Helpers');
    await expect
      .poll(() => saved(page))
      .toEqual([
        expect.stringContaining('Call the hospital'),
        expect.stringContaining('Group: Lahore Helpers'),
      ]);
    const [notes, data] = await saved(page);
    expect(notes).not.toContain('Lahore');
    expect(data).not.toContain('hospital');
    await page.reload(); // the page that was open last comes back
    await expect(tab(page, 'Our data')).toHaveAttribute('aria-pressed', 'true');
    await expect(editor(page)).toHaveText('Group: Lahore Helpers');
    await tab(page, 'Notes').click();
    await expect(editor(page)).toHaveText('Call the hospital');
  });

test('a save that fails keeps the words of both pages, and Retry saves both', async ({ page }) => {
  await unlock(page, 386, 700);
  await expect(page.locator('#notesSync')).toHaveText('Saved');
  let down = true;
  await page.route('**/notes', (route) =>
    down && route.request().method() === 'POST'
      ? route.fulfill({ status: 503, json: { error: 'Notes could not be saved.' } })
      : route.continue(),
  );
  await type(page, 'First page');
  await tab(page, 'Our data').click();
  await type(page, 'Second page');
  await expect(page.locator('#notesSync')).toHaveText('Notes could not be saved.');
  await page.locator('#notesBack').click(); // never leaves with words that are not saved
  await expect(editor(page)).toHaveText('Second page');
  down = false;
  await page.locator('#notesBack').click();
  await expect(page.locator('#foundationNotes')).toBeHidden();
  expect(await saved(page)).toEqual([
    expect.stringContaining('First page'),
    expect.stringContaining('Second page'),
  ]);
});

test('the switch and the row beside it fit on every phone, from Donors too', async ({ page }) => {
  await unlock(page, 386, 700); // from Donors: Main page is in the row as well
  await expect(page.locator('#notesTabs')).toBeVisible();
  for (const [w, h] of [
    [280, 653],
    [320, 568],
    [345, 700],
    [360, 640],
    [386, 641],
    [430, 932],
    [768, 1024],
    [900, 700],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const bad = await page.evaluate(() => {
      const all = [...document.querySelectorAll('.notes-head button')].filter(
        (b) => b.getBoundingClientRect().width > 1 && getComputedStyle(b).display !== 'none',
      );
      const out = [];
      for (const b of all) {
        const r = b.getBoundingClientRect();
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight)
          out.push(b.id + ' off the screen');
        if (b.scrollWidth > b.clientWidth + 1) out.push(b.id + ' cut');
        for (const x of all) {
          const o = x.getBoundingClientRect();
          if (
            x !== b &&
            r.left < o.right - 1 &&
            o.left < r.right - 1 &&
            r.top < o.bottom - 1 &&
            o.top < r.bottom - 1
          )
            out.push(b.id + ' on ' + x.id);
        }
      }
      return out;
    });
    expect(bad, `${w}x${h}`).toEqual([]);
  }
});

test('slow internet: words typed before the saved notes arrive stay, above them, and are saved', async ({
  page,
}) => {
  await unlock(page, 1366, 650);
  await expect(page.locator('#notesSync')).toHaveText('Saved');
  await type(page, 'Old words');
  await expect.poll(async () => (await saved(page))[0]).toContain('Old words');
  let first = true;
  await page.route('**/notes', async (route) => {
    if (first) {
      first = false;
      await new Promise((r) => setTimeout(r, 1800));
    }
    await route.continue();
  });
  await page.reload();
  await type(page, 'Early words');
  await expect(editor(page)).toHaveText('Early words'); // the old ones are not here yet
  await page.keyboard.press('ControlOrMeta+A');
  await expect(editor(page)).toContainText('Old words');
  expect(await page.evaluate(() => String(getSelection()))).toContain('Early words'); // still marked
  await expect.poll(async () => (await saved(page))[0]).toContain('Early words');
  const [notes] = await saved(page);
  expect(notes.indexOf('Early words')).toBeLessThan(notes.indexOf('Old words'));
  expect(notes.split('Old words')).toHaveLength(2);
  await page.reload();
  await expect(editor(page)).toContainText('Early words');
  await expect(editor(page)).toContainText('Old words');
});
