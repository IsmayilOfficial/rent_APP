function isoOffsetDays(daysFromToday) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

class RentItPage {
  constructor(page, baseUrl) {
    this.page = page;
    this.baseUrl = baseUrl;
  }

  urlFor(hashRoute) {
    const clean = hashRoute.startsWith('/') ? hashRoute : `/${hashRoute}`;
    return `${this.baseUrl}/#${clean}`;
  }

  async goto(hashRoute = '/login') {
    await this.page.goto(this.urlFor(hashRoute), { waitUntil: 'networkidle' });
  }

  async signIn(username, password) {
    await this.goto('/login');
    await this.page.locator('#login-username').fill(username);
    await this.page.locator('#login-password').fill(password);
    await this.page.locator('button[type="submit"]').click();
  }

  async signInAndWaitForDashboard(username, password) {
    await this.signIn(username, password);
    await this.page.locator('h1.page-title').waitFor({ state: 'visible' });
    await this.page.locator('.kpi-grid .kpi-cell').first().waitFor({ state: 'visible' });
  }

  async signOut() {
    await this.page.getByRole('button', { name: 'Sign out' }).click();
    await this.page.locator('#login-username').waitFor({ state: 'visible' });
  }

  async navigateSidebar(label) {
    const headingMap = {
      Overview: 'Welcome back',
      'New Order': 'New purchase order',
      Orders: 'Purchase orders',
      'My Orders': 'My purchase orders',
      Schedule: 'Fleet schedule',
      Fleet: 'Equipment fleet',
      Maintenance: 'Maintenance & inspections',
      Billing: 'Billing & invoices',
      Customers: 'Customers & job sites',
    };
    await this.page.locator('aside.sidebar nav.sidebar-nav a.nav-link', { hasText: label }).click();
    const expectedHeading = headingMap[label];
    if (expectedHeading) {
      await this.page.locator('h1.page-title', { hasText: expectedHeading }).waitFor({ state: 'visible' });
    } else {
      await this.page.locator('h1.page-title').waitFor({ state: 'visible' });
    }
  }

  async waitForToast(text) {
    const toast = this.page.locator('.toast-stack .toast', { hasText: text });
    await toast.first().waitFor({ state: 'visible' });
  }

  kpiCard(label) {
    return this.page.locator('.kpi-grid .kpi-cell').filter({
      has: this.page.locator('.kpi-label', { hasText: label }),
    });
  }

  orderRow(poLabel) {
    return this.page.locator('table.data-table tbody tr').filter({
      has: this.page.locator('td', { hasText: poLabel }),
    });
  }

  fleetRow(serial) {
    return this.page.locator('table.data-table tbody tr').filter({
      has: this.page.locator('td', { hasText: serial }),
    });
  }

  scheduleRow(serial) {
    return this.page.locator('.sched-unit-row').filter({
      has: this.page.locator('.sched-serial', { hasText: serial }),
    });
  }
}

module.exports = { RentItPage, isoOffsetDays };
