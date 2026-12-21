const assert = require('assert');
const { When, Then } = require('@cucumber/cucumber');
const { isoOffsetDays } = require('../support/pages/rentit.page');

Then('the Maintenance summary should show {string} serviceable units and {string} active holds', async function (serviceableRatio, activeCount) {
  const servCard = this.app.kpiCard('Fleet serviceable');
  await servCard.waitFor({ state: 'visible' });
  assert.strictEqual((await servCard.locator('.kpi-value').innerText()).trim(), serviceableRatio);

  const activeCard = this.app.kpiCard('Active holds & service');
  assert.strictEqual((await activeCard.locator('.kpi-value').innerText()).trim(), activeCount);
});

When('I open the inspection composer for unit {string}', async function (serial) {
  await this.page.locator('.page-header button.btn-primary', { hasText: 'Log inspection' }).click();
  const unitSelect = this.page.locator('#maint-unit-select');
  await unitSelect.waitFor({ state: 'visible' });
  const optionValue = await unitSelect.evaluate((el, targetSerial) => {
    const opt = Array.from(el.options).find((o) => o.textContent.includes(targetSerial));
    return opt ? opt.value : '';
  }, serial);
  assert.ok(optionValue, `Could not find unit option for ${serial}`);
  await unitSelect.selectOption(optionValue);
});

When(
  'I submit an inspection log titled {string} with status {string}, outcome {string}, flagged item {string}, and blockout from day {int} to day {int} ahead',
  async function (title, workflowStatus, outcome, flaggedItem, startOffset, endOffset) {
    await this.page.locator('#maint-status').selectOption({ label: workflowStatus });
    await this.page.locator('#maint-condition').selectOption({ label: outcome });
    await this.page.locator('#maint-title').fill(title);
    await this.page.locator('#maint-block-start').fill(isoOffsetDays(startOffset));
    await this.page.locator('#maint-block-end').fill(isoOffsetDays(endOffset));

    const checkRow = this.page.locator('.checklist-row').filter({
      has: this.page.locator('.checklist-item-name', { hasText: flaggedItem }),
    });
    await checkRow.getByRole('button', { name: 'Flag', exact: true }).click();

    await this.page.locator('.maint-form button[type="submit"]').click();
    await this.page.locator('.maint-form').waitFor({ state: 'hidden' });
  }
);

Then('I should see the unit maintenance drawer reflect {string}', async function (expectedCondition) {
  const drawer = this.page.locator('.drawer-panel');
  await drawer.waitFor({ state: 'visible' });
  await drawer.locator('.drawer-sub .status-text', { hasText: expectedCondition }).waitFor({ state: 'visible' });
});

When('I close the unit maintenance drawer', async function () {
  await this.page.locator('.drawer-panel button[aria-label="Close drawer"]').click();
  await this.page.locator('.drawer-panel').waitFor({ state: 'hidden' });
});

When('I open the unit drawer for {string}', async function (serial) {
  const unitBtn = this.page.locator('aside[aria-label="Fleet unit readiness"] button.fleet-serial-link', { hasText: serial });
  await unitBtn.waitFor({ state: 'visible' });
  await unitBtn.click();
  await this.page.locator('.drawer-panel').waitFor({ state: 'visible' });
});

When('I open the printable maintenance summary', async function () {
  await this.page.locator('.drawer-panel').getByRole('button', { name: 'Print summary' }).click();
  await this.page.locator('.print-sheet-panel').waitFor({ state: 'visible' });
});

Then('the printable report should display {string} and {string}', async function (serial, expectedCheckState) {
  const reportText = (await this.page.locator('.print-document').innerText()).toUpperCase();
  assert.ok(reportText.includes(serial.toUpperCase()), `Expected printable report to include ${serial}`);
  assert.ok(reportText.includes(expectedCheckState.toUpperCase()), `Expected printable report to include ${expectedCheckState}`);
});

When('I close the printable summary', async function () {
  await this.page.locator('.print-toolbar').getByRole('button', { name: 'Close' }).click();
  await this.page.locator('.print-sheet-panel').waitFor({ state: 'hidden' });
});

When('I click {string} inside the unit drawer', async function (btnLabel) {
  await this.page.locator('.drawer-panel').getByRole('button', { name: btnLabel }).first().click();
});

Then('unit {string} in the drawer should show condition {string}', async function (serial, expectedCond) {
  const drawer = this.page.locator('.drawer-panel');
  const titleText = await drawer.locator('.drawer-kicker').innerText();
  assert.ok(titleText.includes(serial), `Expected drawer header for ${serial}, got "${titleText}"`);
  await drawer.locator('.drawer-sub .status-text', { hasText: expectedCond }).waitFor({ state: 'visible' });
});

Then('the {string} header action should not be visible', async function (btnLabel) {
  const btn = this.page.locator('.page-header button', { hasText: btnLabel });
  assert.strictEqual(await btn.count(), 0, `Expected header button "${btnLabel}" not to be visible`);
});

Then('the 4th maintenance KPI card should show {string} instead of spend', async function (expectedLabel) {
  const fourthCard = this.page.locator('.kpi-grid .kpi-cell').nth(3);
  await fourthCard.waitFor({ state: 'visible' });
  const label = (await fourthCard.locator('.kpi-label').innerText()).trim();
  assert.strictEqual(label, expectedLabel);
  const val = (await fourthCard.locator('.kpi-value').innerText()).trim();
  assert.ok(!val.includes('€'), `Site Engineer should not see currency spend, got "${val}"`);
});

Then('the drawer should show {string} without Clerk edit or cost controls', async function (readOnlyText) {
  const drawer = this.page.locator('.drawer-panel');
  await drawer.locator('.timeline-list .timeline-item').first().waitFor({ state: 'visible' });
  const body = await drawer.innerText();
  assert.ok(body.includes(readOnlyText), `Expected drawer to display "${readOnlyText}"`);
  assert.ok(!body.includes('Service spend'), 'Site Engineer should not see Service spend stat');
  assert.strictEqual(await drawer.getByRole('button', { name: 'Edit' }).count(), 0);
  assert.strictEqual(await drawer.getByRole('button', { name: 'Delete' }).count(), 0);
});
