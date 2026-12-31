/* owner, 2026-12-31: one door for each page. The tests walk in by it. */
const more = (word) => async (page) => {
  await page.locator('.ui2-tab[data-tab="more"]').click();
  await page.locator('#ui2Sheet').getByText(word, { exact: true }).click();
};
// Receipt, Giki 1, Giki 2, Report, Stats, Settings: a More tile on a phone or tablet, the side bar on a computer
const menu = (tab, word) => async (page) => {
  if (page.viewportSize().width < 900) return more(word)(page);
  await page.locator(`.ui2-tab[data-tab="${tab}"]`).click();
};
// the case: its name (phone and tablet: the header; computer: the case box)
const casePage = async (page) => {
  await page.locator('#ui2SetupCase:visible, .ui2-tab[data-tab="case"]:visible').first().click();
  await page.locator('#suPage').waitFor();
};
const sendingPlan = async (page) => {
  await casePage(page);
  await page.locator('#suPlan').click();
  await page.locator('#casePage').waitFor();
};
// how the app runs: rows in Settings
const settingsRow = (words) => async (page) => {
  await menu('settings', 'Settings')(page);
  await page.locator('#set .cr-runs', { hasText: words }).getByRole('button').click();
};
const posterAndFiles = (page) => page.locator('#ui2PicturesMain').click();
const pictures = async (page) => {
  await posterAndFiles(page);
  await page.locator('#picturesOpen').click();
};
module.exports = {
  more,
  menu,
  casePage,
  sendingPlan,
  settingsRow,
  posterAndFiles,
  pictures,
};
