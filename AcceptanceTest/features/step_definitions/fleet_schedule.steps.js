const assert = require('assert');
const { When, Then } = require('@cucumber/cucumber');
const { isoOffsetDays } = require('../support/pages/rentit.page');

Then('unit {string} should show condition {string} and have Dispatch disabled', async function (serial, expectedCond) {
  const row = this.app.fleetRow(serial);
  await row.waitFor({ state: 'visible' });
  const text = await row.innerText();
  assert.ok(text.includes(expectedCond), `Expected condition "${expectedCond}" on ${serial}`);
  const dispatchBtn = row.getByRole('button', { name: 'Dispatch', exact: true });
  assert.strictEqual(await dispatchBtn.isDisabled(), true, `Expected Dispatch button disabled on ${serial}`);
});

When('I click {string} for unit {string}', async function (btnLabel, serial) {
  const row = this.app.fleetRow(serial);
  await row.waitFor({ state: 'visible' });
  await row.getByRole('button', { name: btnLabel, exact: true }).click();
});

Then('unit {string} should show location {string}', async function (serial, expectedLoc) {
  const row = this.app.fleetRow(serial);
  await row.locator('.status-text', { hasText: expectedLoc }).waitFor({ state: 'visible' });
});

Then('the schedule should display {int} window KPI cards and the daily load row', async function (kpiCount) {
  const cards = this.page.locator('.kpi-grid .kpi-cell');
  await cards.nth(kpiCount - 1).waitFor({ state: 'visible' });
  assert.strictEqual(await cards.count(), kpiCount);
  await this.page.locator('.sched-load-row').waitFor({ state: 'visible' });
});

Then('unit {string} row should display maintenance blockout {string}', async function (serial, expectedText) {
  const row = this.app.scheduleRow(serial);
  await row.waitFor({ state: 'visible' });
  const bar = row.locator('.sched-bar.is-maintenance', { hasText: expectedText });
  await bar.first().waitFor({ state: 'visible' });
});

When('I toggle the schedule window to {string}', async function (windowLabel) {
  await this.page.locator('.trend-range-group button', { hasText: windowLabel }).click();
});

Then('the schedule timeline should render {int} date columns', async function (expectedCols) {
  const headers = this.page.locator('.sched-header-row .sched-day-head');
  await this.page.waitForFunction(
    (n) => document.querySelectorAll('.sched-header-row .sched-day-head').length === n,
    expectedCols
  );
  assert.strictEqual(await headers.count(), expectedCols);
});

When('I filter schedule status by {string}', async function (tabLabel) {
  const tab = this.page.locator('[aria-label="Filter by booking status"] button.seg-btn', { hasText: tabLabel });
  await tab.click();
});

Then('the schedule should display unit {string} and hide non-maintenance unit {string}', async function (visibleSerial, hiddenSerial) {
  await this.app.scheduleRow(visibleSerial).waitFor({ state: 'visible' });
  assert.strictEqual(await this.app.scheduleRow(hiddenSerial).count(), 0);
});

When('I click booking bar {string} on unit {string}', async function (barLabel, serial) {
  const row = this.app.scheduleRow(serial);
  await row.locator('.sched-bar', { hasText: barLabel }).first().click();
});

Then('I should see the PO details modal for {string}', async function (poLabel) {
  const modal = this.page.locator('.modal-panel');
  await modal.waitFor({ state: 'visible' });
  const title = await modal.locator('.modal-title').innerText();
  assert.ok(title.includes(poLabel), `Expected modal title for ${poLabel}, got "${title}"`);
});

When('I click an available day cell on unit {string} {int} days ahead', async function (serial, offsetDays) {
  const iso = isoOffsetDays(offsetDays);
  const cell = this.page.locator(`button.sched-day-cell[aria-label="Start new order for ${serial} on ${iso}"]`);
  await cell.waitFor({ state: 'visible' });
  await cell.click();
});

Then('I should navigate to {string} with equipment availability loaded for {string}', async function (pageHeading, modelName) {
  await this.page.locator('h1.page-title', { hasText: pageHeading }).waitFor({ state: 'visible' });
  const row = this.page.locator('table.data-table tbody tr', { hasText: modelName });
  await row.first().waitFor({ state: 'visible' });
});
