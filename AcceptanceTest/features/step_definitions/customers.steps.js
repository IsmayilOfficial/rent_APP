const assert = require('assert');
const { When, Then } = require('@cucumber/cucumber');

Then('the Customers KPI {string} should show {string}', async function (label, expected) {
  const card = this.app.kpiCard(label);
  await card.waitFor({ state: 'visible' });
  const actual = (await card.locator('.kpi-value').innerText()).trim();
  assert.strictEqual(actual, expected);
});

Then('the Customers directory should list {string} and {string}', async function (nameA, nameB) {
  await this.page.locator('table.data-table tbody tr', { hasText: nameA }).first().waitFor({ state: 'visible' });
  await this.page.locator('table.data-table tbody tr', { hasText: nameB }).first().waitFor({ state: 'visible' });
});

Then('the Customers directory should list {string} and not list {string}', async function (visibleName, hiddenName) {
  await this.page.locator('table.data-table tbody tr', { hasText: visibleName }).first().waitFor({ state: 'visible' });
  assert.strictEqual(await this.page.locator('table.data-table tbody tr', { hasText: hiddenName }).count(), 0);
});

When(
  'I create a customer account named {string} with contact {string} and credit limit {int}',
  async function (name, contact, creditLimit) {
    await this.page.locator('.page-header').getByRole('button', { name: 'New customer' }).click();
    const drawer = this.page.locator('.drawer-panel');
    await drawer.waitFor({ state: 'visible' });
    await drawer.locator('#cust-name').fill(name);
    await drawer.locator('#cust-contact').fill(contact);
    await drawer.locator('#cust-credit').fill(String(creditLimit));
    await drawer.getByRole('button', { name: 'Create account' }).click();
    await drawer.getByRole('button', { name: 'Print dossier' }).waitFor({ state: 'visible' });
  }
);

Then('the customer drawer should show {string} and {string}', async function (name, code) {
  const drawer = this.page.locator('.drawer-panel');
  const text = await drawer.locator('.drawer-head').innerText();
  assert.ok(text.includes(name), `Expected drawer header to include "${name}", got "${text}"`);
  assert.ok(text.includes(code), `Expected drawer header to include "${code}", got "${text}"`);
});

When('I add a job site {string} with code {string} inside the customer drawer', async function (siteName, siteCode) {
  const drawer = this.page.locator('.drawer-panel');
  await drawer.getByRole('button', { name: 'Add job site' }).click();
  await drawer.locator('#site-name').fill(siteName);
  await drawer.locator('#site-code').fill(siteCode);
  await drawer.locator('#site-address').fill('10 East Wharf Rd');
  await drawer.locator('#site-gate').fill('8821#');
  await drawer.getByRole('button', { name: 'Save job site' }).click();
  await drawer.locator('table.data-table tbody tr', { hasText: siteCode }).waitFor({ state: 'visible' });
});

Then('the customer drawer should list job site {string} and code {string}', async function (siteName, siteCode) {
  const row = this.page.locator('.drawer-panel table.data-table tbody tr', { hasText: siteCode });
  await row.waitFor({ state: 'visible' });
  const text = await row.innerText();
  assert.ok(text.includes(siteName), `Expected site row to include "${siteName}"`);
});

When('I open the printable customer dossier', async function () {
  await this.page.locator('.drawer-panel').getByRole('button', { name: 'Print dossier' }).click();
  await this.page.locator('.print-sheet-panel').waitFor({ state: 'visible' });
});

Then('the printable customer dossier should display {string} and {string}', async function (textA, textB) {
  const text = await this.page.locator('.print-document').innerText();
  assert.ok(text.includes(textA), `Expected dossier to include "${textA}"`);
  assert.ok(text.includes(textB), `Expected dossier to include "${textB}"`);
});

When('I close the customer drawer', async function () {
  await this.page.locator('.drawer-panel button[aria-label="Close drawer"]').click();
  await this.page.locator('.drawer-panel').waitFor({ state: 'hidden' });
});

When('I switch Customers view to {string}', async function (modeLabel) {
  await this.page.locator('[aria-label="Customers view mode"] button.seg-btn', { hasText: modeLabel }).click();
});

Then('the Customers directory should list job site {string}', async function (siteCode) {
  await this.page.locator('table.data-table tbody tr', { hasText: siteCode }).first().waitFor({ state: 'visible' });
});

Then('exporting the customers CSV directory should succeed with {string}', async function (expected) {
  const responsePromise = this.page.waitForResponse(
    (res) =>
      res.url().includes('/api/customers/export') &&
      res.url().includes('format=csv') &&
      res.request().method() === 'GET'
  );
  await this.page.locator('.page-header').getByRole('button', { name: 'Export CSV' }).click();
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
  const body = await res.text();
  assert.ok(body.includes('Account Code'), 'Expected CSV header');
  assert.ok(body.includes(expected), `Expected CSV to contain "${expected}"`);
});

Then('exporting the job sites CSV directory should succeed with {string}', async function (expected) {
  const responsePromise = this.page.waitForResponse(
    (res) =>
      res.url().includes('/api/customers/export') &&
      res.url().includes('format=sites-csv') &&
      res.request().method() === 'GET'
  );
  await this.page.locator('.billing-export-group').getByRole('button', { name: 'Sites CSV' }).click();
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
  const body = await res.text();
  assert.ok(body.includes('Site Code'), 'Expected Sites CSV header');
  assert.ok(body.includes(expected), `Expected Sites CSV to contain "${expected}"`);
});

Then('exporting the customers JSON directory should succeed with {string}', async function (expected) {
  const responsePromise = this.page.waitForResponse(
    (res) =>
      res.url().includes('/api/customers/export') &&
      res.url().includes('format=json') &&
      res.request().method() === 'GET'
  );
  await this.page.locator('.billing-export-group').getByRole('button', { name: 'Export JSON' }).click();
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
  const text = await res.text();
  const parsed = JSON.parse(text);
  assert.ok(Array.isArray(parsed.customers), 'Expected customers array in JSON export');
  assert.ok(text.includes(expected), `Expected JSON to contain "${expected}"`);
});

Then('the {string} header button should not be visible', async function (btnLabel) {
  assert.strictEqual(await this.page.locator('.page-header').getByRole('button', { name: btnLabel }).count(), 0);
});

When('I open the dossier for customer {string}', async function (custName) {
  const row = this.page.locator('table.data-table tbody tr', { hasText: custName }).first();
  await row.waitFor({ state: 'visible' });
  await row.getByRole('button', { name: 'Dossier' }).click();
  await this.page.locator('.drawer-panel').waitFor({ state: 'visible' });
});

Then('the customer drawer should not show {string}', async function (btnLabel) {
  assert.strictEqual(await this.page.locator('.drawer-panel').getByRole('button', { name: btnLabel }).count(), 0);
});

Then('the customer drawer should show active rentals section with {string}', async function (orderLabel) {
  const drawer = this.page.locator('.drawer-panel');
  const heading = drawer.locator('h3.maint-section-title', { hasText: 'Active rentals' });
  await heading.waitFor({ state: 'visible' });
  const row = drawer.locator('table.data-table tbody tr', { hasText: orderLabel }).first();
  await row.waitFor({ state: 'visible' });
});

Then('a direct API request to create a customer account should return status {int}', async function (expectedStatus) {
  const status = await this.page.evaluate(async () => {
    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauthorized Corp' }),
    });
    return res.status;
  });
  assert.strictEqual(status, expectedStatus);
});
