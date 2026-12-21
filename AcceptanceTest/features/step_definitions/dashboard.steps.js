const assert = require('assert');
const { When, Then } = require('@cucumber/cucumber');

Then('I should see {int} KPI cards on Overview:', async function (expectedCount, dataTable) {
  const cards = this.page.locator('.kpi-grid .kpi-cell');
  await cards.nth(expectedCount - 1).waitFor({ state: 'visible' });
  assert.strictEqual(await cards.count(), expectedCount);

  const rows = dataTable.hashes();
  for (const row of rows) {
    const card = this.app.kpiCard(row.label);
    await card.waitFor({ state: 'visible' });
    const val = (await card.locator('.kpi-value').innerText()).trim();
    assert.strictEqual(val, row.value, `KPI "${row.label}" expected "${row.value}", got "${val}"`);
  }
});

Then('every KPI card should render an interactive Recharts graph', async function () {
  const cards = this.page.locator('.kpi-grid .kpi-cell');
  const count = await cards.count();
  assert.ok(count >= 6, `Expected at least 6 KPI cards, got ${count}`);
  for (let i = 0; i < count; i += 1) {
    const svg = cards.nth(i).locator('.recharts-wrapper svg');
    await svg.first().waitFor({ state: 'visible' });
  }
});

When('I switch the dashboard trend range to {string}', async function (rangeLabel) {
  const btn = this.page.locator('.trend-range-group button', { hasText: rangeLabel });
  await btn.click();
  await this.page.locator('.kpi-delta', { hasText: `(${rangeLabel.toLowerCase()})` }).first().waitFor({ state: 'visible' });
});

Then('the KPI trend labels should reflect {string}', async function (suffix) {
  const deltas = await this.page.locator('.kpi-delta').allInnerTexts();
  assert.ok(
    deltas.some((t) => t.includes(suffix)),
    `Expected at least one KPI delta containing "${suffix}", got: ${deltas.join(', ')}`
  );
});

Then('the Overview maintenance alert section should list {string} and {string}', async function (serialA, serialB) {
  const body = await this.page.locator('main.page-content').innerText();
  assert.ok(body.includes(serialA), `Expected Overview to list ${serialA}`);
  assert.ok(body.includes(serialB), `Expected Overview to list ${serialB}`);
});

Then('technician names should be hidden on Overview maintenance notices', async function () {
  const body = await this.page.locator('main.page-content').innerText();
  assert.ok(!body.includes('Erik Tamm'), 'Site Engineer should not see clerk technician Erik Tamm');
  assert.ok(!body.includes('Kaur Poder'), 'Site Engineer should not see clerk technician Kaur Poder');
});

When('I click the KPI card {string}', async function (label) {
  await this.app.kpiCard(label).click();
  await this.page.locator('h1.page-title', { hasText: 'Maintenance' }).waitFor({ state: 'visible' });
});

Then('I should navigate to Maintenance filtered to active holds', async function () {
  assert.ok(this.page.url().includes('#/maintenance'), `Expected /maintenance route, got ${this.page.url()}`);
  const activeTab = this.page.locator('.seg-btn.is-active', { hasText: 'Active' });
  await activeTab.waitFor({ state: 'visible' });
});

Then('I should see {int} matching maintenance records', async function (count) {
  const items = this.page.locator('ol.timeline-list > li.timeline-item');
  await items.first().waitFor({ state: 'visible' });
  assert.strictEqual(await items.count(), count);
});

Then('I should navigate to the Maintenance view', async function () {
  assert.ok(this.page.url().includes('#/maintenance'), `Expected /maintenance route, got ${this.page.url()}`);
  await this.page.locator('h1.page-title', { hasText: 'Maintenance & inspections' }).waitFor({ state: 'visible' });
});
