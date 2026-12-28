const assert = require('assert');
const { Given, When, Then } = require('@cucumber/cucumber');

Given('I open the RentIt login page', async function () {
  await this.app.goto('/login');
  await this.page.locator('#login-username').waitFor({ state: 'visible' });
});

When('I sign in with username {string} and password {string}', async function (username, password) {
  await this.app.signIn(username, password);
});

Given('I am signed in as Rental Clerk', async function () {
  await this.app.signInAndWaitForDashboard('clerk1', 'clerk1');
});

Given('I am signed in as Site Engineer', async function () {
  await this.app.signInAndWaitForDashboard('site-engineer', 'password');
});

When('I reload the browser page', async function () {
  await this.page.reload({ waitUntil: 'networkidle' });
  await this.page.locator('h1.page-title').waitFor({ state: 'visible' });
});

When('I click Sign out', async function () {
  await this.app.signOut();
});

When('I sign out', async function () {
  await this.app.signOut();
});

When('I navigate to {string} via the sidebar', async function (label) {
  await this.app.navigateSidebar(label);
});

Then('I should see the alert error {string}', async function (expected) {
  const alert = this.page.locator('.alert-error');
  await alert.first().waitFor({ state: 'visible' });
  const text = (await alert.first().innerText()).trim();
  assert.ok(text.includes(expected), `Expected error "${expected}", got "${text}"`);
});

Then('I should be on the dashboard greeting {string}', async function (greeting) {
  const title = this.page.locator('h1.page-title', { hasText: greeting });
  await title.waitFor({ state: 'visible' });
  const text = (await title.innerText()).trim();
  assert.strictEqual(text, greeting);
});

Then('I should still see the dashboard greeting {string}', async function (greeting) {
  await this.page.locator('.kpi-grid .kpi-cell').first().waitFor({ state: 'visible' });
  const text = (await this.page.locator('h1.page-title').innerText()).trim();
  assert.strictEqual(text, greeting);
});

Then('the sidebar account summary should show {string} and {string}', async function (name, role) {
  const nameText = (await this.page.locator('.sidebar-footer .account-name').innerText()).trim();
  const roleText = (await this.page.locator('.sidebar-footer .account-meta').innerText()).trim();
  assert.strictEqual(nameText, name);
  assert.strictEqual(roleText, role);
});

Then('the sidebar navigation should include {string}', async function (csvLabels) {
  const expected = csvLabels.split(',').map((s) => s.trim());
  const actual = (await this.page.locator('aside.sidebar nav.sidebar-nav a.nav-link').allInnerTexts()).map((s) => s.trim());
  assert.deepStrictEqual(actual, expected);
});

Then('I should be redirected to the login page', async function () {
  await this.page.locator('#login-username').waitFor({ state: 'visible' });
  assert.ok(this.page.url().includes('#/login'), `Expected login hash route, got ${this.page.url()}`);
});

When('I switch role preview to {string} from the header', async function (roleLabel) {
  const btn = this.page.locator('[aria-label="Quick-switch role preview"] button.role-switch-btn', { hasText: roleLabel });
  const responsePromise = this.page.waitForResponse(
    (res) => res.url().includes('/api/auth/switch-role') && res.request().method() === 'POST'
  );
  await btn.click();
  const res = await responsePromise;
  assert.strictEqual(res.status(), 200);
  await this.page
    .locator('[aria-label="Quick-switch role preview"] button.role-switch-btn.is-active', { hasText: roleLabel })
    .waitFor({ state: 'visible' });
});
