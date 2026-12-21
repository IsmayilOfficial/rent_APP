const assert = require('assert');
const { When, Then } = require('@cucumber/cucumber');
const { isoOffsetDays } = require('../support/pages/rentit.page');

When('I search for equipment {string} from day {int} to day {int} ahead', async function (queryText, startOffset, endOffset) {
  await this.page.locator('#catalog-name').fill(queryText);
  await this.page.locator('#catalog-start').fill(isoOffsetDays(startOffset));
  await this.page.locator('#catalog-end').fill(isoOffsetDays(endOffset));
  await this.page.getByRole('button', { name: 'Check availability' }).click();
  await this.page.locator('table.data-table tbody tr').first().waitFor({ state: 'visible' });
});

When('I select the equipment model {string}', async function (modelName) {
  const row = this.page.locator('table.data-table tbody tr').filter({
    has: this.page.locator('td .cell-primary', { hasText: modelName }),
  }).first();
  await row.getByRole('button', { name: 'Select' }).click();
  await this.page.locator('#po-customer').waitFor({ state: 'visible' });
});

When('I submit the order for customer {string} at site {string}', async function (customer, siteAddress) {
  await this.page.locator('#po-customer').fill(customer);
  await this.page.locator('#po-address').fill(siteAddress);
  await this.page.getByRole('button', { name: 'Submit purchase order' }).click();
  await this.page.locator('h1.page-title', { hasText: 'purchase orders' }).waitFor({ state: 'visible' });
});

Then('I should see an order submitted toast notification', async function () {
  await this.app.waitForToast('submitted for approval');
});

Then('the Orders list should contain an order for {string} with status {string}', async function (customerRef, expectedStatus) {
  await this.page.locator('.seg-btn', { hasText: 'All' }).click();
  const row = this.app.orderRow(customerRef).first();
  await row.waitFor({ state: 'visible' });
  const text = await row.innerText();
  assert.ok(text.includes(expectedStatus), `Expected row for ${customerRef} to include "${expectedStatus}", got:\n${text}`);
});

When('I click {string} on order {string}', async function (buttonLabel, orderKey) {
  await this.page.locator('.seg-btn', { hasText: 'All' }).click();
  const row = this.app.orderRow(orderKey).first();
  await row.waitFor({ state: 'visible' });
  await row.getByRole('button', { name: buttonLabel, exact: true }).click();
});

Then('order {string} should show status {string}', async function (orderKey, expectedStatus) {
  const row = this.app.orderRow(orderKey).first();
  await row.locator('.status-text', { hasText: expectedStatus }).waitFor({ state: 'visible' });
});

When('I request a 2-day extension on order {string} for reason {string}', async function (orderKey, reason) {
  await this.page.locator('.seg-btn', { hasText: 'All' }).click();
  const row = this.app.orderRow(orderKey).first();
  await row.getByRole('button', { name: 'Extend', exact: true }).click();
  await this.page.locator('#ext-reason').waitFor({ state: 'visible' });
  await this.page.locator('#ext-reason').fill(reason);
  await this.page.getByRole('button', { name: 'Submit request' }).click();
  await this.page.locator('#ext-reason').waitFor({ state: 'hidden' });
});

When('I pay the invoice for order {string} with reference {string}', async function (orderKey, reference) {
  await this.page.locator('.seg-btn', { hasText: 'All' }).click();
  const row = this.app.orderRow(orderKey).first();
  await row.getByRole('button', { name: 'Pay', exact: true }).click();
  await this.page.locator('#pay-ref').waitFor({ state: 'visible' });
  await this.page.locator('#pay-ref').fill(reference);
  await this.page.getByRole('button', { name: 'Record payment' }).click();
  await this.page.locator('#pay-ref').waitFor({ state: 'hidden' });
});
