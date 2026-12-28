const assert = require('assert');
const { When, Then } = require('@cucumber/cucumber');

When('I click {string} from the Overview financial ledger', async function (linkText) {
  const section = this.page.locator('section.surface').filter({
    has: this.page.locator('h2.surface-title', { hasText: 'Billing & financial ledger' }),
  });
  await section.waitFor({ state: 'visible' });
  await section.getByRole('link', { name: linkText }).click();
  await this.page.locator('h1.page-title', { hasText: 'Billing & invoices' }).waitFor({ state: 'visible' });
});

Then('I should see the Billing summary show {string} collected and {string} outstanding', async function (collected, outstanding) {
  const collectedCard = this.app.kpiCard('Collected revenue');
  await collectedCard.waitFor({ state: 'visible' });
  assert.strictEqual((await collectedCard.locator('.kpi-value').innerText()).trim(), collected);

  const openCard = this.app.kpiCard('Outstanding balance');
  assert.strictEqual((await openCard.locator('.kpi-value').innerText()).trim(), outstanding);
});

When('I open the {string} billing tab', async function (tabLabel) {
  await this.page.locator('[role="tablist"] button.seg-btn', { hasText: tabLabel }).click();
});

When(
  'I create an itemized invoice for order {string} adding {string} line {string} of {int} x {int} with {int}% tax',
  async function (poLabel, categoryLabel, description, qty, unitPrice, taxPct) {
    const row = this.app.orderRow(poLabel);
    await row.waitFor({ state: 'visible' });
    await row.getByRole('button', { name: 'Create itemized invoice' }).click();

    const drawer = this.page.locator('.drawer-panel');
    await drawer.waitFor({ state: 'visible' });

    await drawer.getByRole('button', { name: 'Add line item' }).click();
    const editorRows = drawer.locator('.billing-editor-row');
    const lastIdx = (await editorRows.count()) - 1;
    const newRow = editorRows.nth(lastIdx);

    await newRow.locator('select.billing-cat-select').selectOption({ label: categoryLabel });
    await newRow.locator('input.billing-desc-input').fill(description);
    await newRow.locator('input.billing-num-input').nth(0).fill(String(qty));
    await newRow.locator('input.billing-num-input').nth(1).fill(String(unitPrice));

    await drawer.locator('#billing-tax-rate').fill(String(taxPct));
    await drawer.locator('form.maint-form button[type="submit"]').click();
    await drawer.locator('.billing-totals-box').waitFor({ state: 'visible' });
    await drawer.getByRole('button', { name: 'Print statement' }).waitFor({ state: 'visible' });
  }
);

Then('the invoice drawer should show total {string} and status {string}', async function (expectedTotal, expectedStatus) {
  const drawer = this.page.locator('.drawer-panel');
  await drawer.locator('.drawer-sub .status-text', { hasText: expectedStatus }).waitFor({ state: 'visible' });
  const totalText = await drawer.locator('.drawer-stats').innerText();
  assert.ok(totalText.includes(expectedTotal), `Expected drawer stats to include ${expectedTotal}, got "${totalText}"`);
});

When('I open the printable invoice statement', async function () {
  await this.page.locator('.drawer-panel').getByRole('button', { name: 'Print statement' }).click();
  await this.page.locator('.print-sheet-panel').waitFor({ state: 'visible' });
});

Then('the printable invoice statement should display {string}, {string}, and {string}', async function (invNum, lineDesc, totalStr) {
  const text = await this.page.locator('.print-document').innerText();
  assert.ok(text.includes(invNum), `Expected printable statement to include ${invNum}`);
  assert.ok(text.includes(lineDesc), `Expected printable statement to include ${lineDesc}`);
  assert.ok(text.includes(totalStr), `Expected printable statement to include ${totalStr}`);
});

Then('the Billing ledger should list {string} with total {string}', async function (invNum, expectedTotal) {
  const row = this.page.locator('table.data-table tbody tr').filter({
    has: this.page.locator('td', { hasText: invNum }),
  });
  await row.waitFor({ state: 'visible' });
  const rowText = await row.innerText();
  assert.ok(rowText.includes(expectedTotal), `Expected row for ${invNum} to include ${expectedTotal}`);
});

Then('exporting the filtered billing CSV ledger should succeed with {string}', async function (invNum) {
  const responsePromise = this.page.waitForResponse(
    (res) => res.url().includes('/api/billing/invoices/export') && res.request().method() === 'GET'
  );
  await this.page.locator('.page-header').getByRole('button', { name: 'Export CSV' }).click();
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
  const csvBody = await res.text();
  assert.ok(csvBody.includes('Invoice Number'), 'Expected CSV header row');
  assert.ok(csvBody.includes(invNum), `Expected exported CSV to contain ${invNum}`);
});

When('I filter Billing to {string}', async function (tabLabel) {
  await this.page.locator('[role="tablist"] button.seg-btn', { hasText: tabLabel }).click();
});

When('I open the statement for invoice {string}', async function (invNum) {
  const row = this.page.locator('table.data-table tbody tr').filter({
    has: this.page.locator('td', { hasText: invNum }),
  });
  await row.waitFor({ state: 'visible' });
  await row.getByRole('button', { name: 'Statement' }).click();
  await this.page.locator('.drawer-panel').waitFor({ state: 'visible' });
});

Then('the invoice drawer should not show {string}', async function (btnLabel) {
  const drawer = this.page.locator('.drawer-panel');
  assert.strictEqual(await drawer.getByRole('button', { name: btnLabel }).count(), 0);
});

When('I submit invoice payment with reference {string} inside the drawer', async function (ref) {
  const drawer = this.page.locator('.drawer-panel');
  await drawer.locator('#drawer-pay-ref').fill(ref);
  await drawer.getByRole('button', { name: 'Record payment' }).click();
});

Then('the invoice drawer should show status {string}', async function (expectedStatus) {
  const drawer = this.page.locator('.drawer-panel');
  await drawer.locator('.drawer-sub .status-text', { hasText: expectedStatus }).waitFor({ state: 'visible' });
});

Then('closing the invoice drawer should show {string} as {string} in the ledger', async function (invNum, expectedStatus) {
  await this.page.locator('.drawer-panel button[aria-label="Close drawer"]').click();
  await this.page.locator('.drawer-panel').waitFor({ state: 'hidden' });
  await this.page.locator('[role="tablist"] button.seg-btn', { hasText: 'All' }).click();
  const row = this.page.locator('table.data-table tbody tr').filter({
    has: this.page.locator('td', { hasText: invNum }),
  });
  await row.waitFor({ state: 'visible' });
  await row.locator('.status-text', { hasText: expectedStatus }).waitFor({ state: 'visible' });
});

When('I switch Billing view to {string}', async function (modeLabel) {
  await this.page.locator('[aria-label="Billing view mode"] button.seg-btn', { hasText: modeLabel }).click();
});

When('I filter Billing category to {string}', async function (categoryLabel) {
  const responsePromise = this.page.waitForResponse(
    (res) => res.url().includes('/api/billing/invoices') && !res.url().includes('/export') && res.request().method() === 'GET'
  );
  await this.page.locator('select[aria-label="Filter by line item category"]').selectOption({ label: categoryLabel });
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
});

Then('the itemized ledger should list {string} and show {string}', async function (descText, footerText) {
  const cell = this.page.locator('table.data-table tbody tr').filter({ hasText: descText });
  await cell.first().waitFor({ state: 'visible' });
  const footer = await this.page.locator('.billing-ledger-footer').innerText();
  assert.ok(footer.includes(footerText), `Expected footer to include "${footerText}", got "${footer}"`);
});

Then('exporting the itemized CSV ledger should succeed with {string}', async function (expectedText) {
  const responsePromise = this.page.waitForResponse(
    (res) =>
      res.url().includes('/api/billing/invoices/export') &&
      res.url().includes('format=ledger-csv') &&
      res.request().method() === 'GET'
  );
  await this.page.locator('.billing-export-group').getByRole('button', { name: 'Itemized CSV' }).click();
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
  const csvBody = await res.text();
  assert.ok(csvBody.includes('Invoice Number'), 'Expected itemized CSV header row');
  assert.ok(csvBody.includes('Category'), 'Expected itemized CSV Category column');
  assert.ok(csvBody.includes(expectedText), `Expected itemized CSV to contain "${expectedText}"`);
});

Then('exporting the billing JSON ledger should succeed with {string}', async function (expectedText) {
  const responsePromise = this.page.waitForResponse(
    (res) =>
      res.url().includes('/api/billing/invoices/export') &&
      res.url().includes('format=json') &&
      res.request().method() === 'GET'
  );
  await this.page.locator('.billing-export-group').getByRole('button', { name: 'Export JSON' }).click();
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
  const jsonText = await res.text();
  const parsed = JSON.parse(jsonText);
  assert.ok(Array.isArray(parsed.ledgerEntries), 'Expected JSON export to include ledgerEntries array');
  assert.ok(jsonText.includes(expectedText), `Expected JSON export to contain "${expectedText}"`);
});

When('I open the printable financial ledger report', async function () {
  await this.page.locator('.page-header').getByRole('button', { name: 'Print ledger' }).click();
  await this.page.locator('.print-sheet-panel').waitFor({ state: 'visible' });
});

Then('the printable ledger report should display {string} and {string}', async function (textA, textB) {
  const text = await this.page.locator('.print-document').innerText();
  assert.ok(text.includes(textA), `Expected printable ledger report to include "${textA}"`);
  assert.ok(text.includes(textB), `Expected printable ledger report to include "${textB}"`);
});

When('I clear Billing filters', async function () {
  await this.page.locator('.maint-toolbar').getByRole('button', { name: 'Clear' }).click();
});

When('I void the invoice with reason {string}', async function (reason) {
  const drawer = this.page.locator('.drawer-panel');
  await drawer.getByRole('button', { name: 'Void invoice' }).click();
  await drawer.locator('#billing-void-reason').fill(reason);
  await drawer.getByRole('button', { name: 'Confirm void' }).click();
});

Then('closing the invoice drawer should show {string} in the {string} billing tab', async function (invNum, tabLabel) {
  await this.page.locator('.drawer-panel button[aria-label="Close drawer"]').click();
  await this.page.locator('.drawer-panel').waitFor({ state: 'hidden' });
  await this.page.locator('[aria-label="Filter invoices by status"] button.seg-btn', { hasText: tabLabel }).click();
  const row = this.page.locator('table.data-table tbody tr').filter({
    has: this.page.locator('td', { hasText: invNum }),
  });
  await row.waitFor({ state: 'visible' });
});

Then('the {string} billing tab should list order {string} again', async function (tabLabel, poLabel) {
  await this.page.locator('[aria-label="Filter invoices by status"] button.seg-btn', { hasText: tabLabel }).click();
  const row = this.app.orderRow(poLabel);
  await row.waitFor({ state: 'visible' });
});

Then('a direct API request to void invoice {string} should return status {int}', async function (invNum, expectedStatus) {
  const idMatch = String(invNum).match(/(\d+)$/);
  assert.ok(idMatch, `Could not parse invoice id from "${invNum}"`);
  const invoiceId = Number(idMatch[1]);
  const status = await this.page.evaluate(async (id) => {
    const token = window.localStorage.getItem('token');
    const res = await fetch(`/api/billing/invoices/${id}/void`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ reason: 'Unauthorized test' }),
    });
    return res.status;
  }, invoiceId);
  assert.strictEqual(status, expectedStatus);
});

