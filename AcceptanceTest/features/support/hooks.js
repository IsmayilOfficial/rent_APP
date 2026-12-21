const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright-core');
const { BeforeAll, AfterAll, Before, After, Status, setDefaultTimeout } = require('@cucumber/cucumber');
const { startIsolatedServer } = require('./serverManager');

setDefaultTimeout(30000);

const SCREENSHOT_DIR = path.resolve(__dirname, '../../reports/screenshots');
let sharedBrowser = null;

function resolveChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const bundled = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';
  if (fs.existsSync(bundled)) {
    return bundled;
  }
  return undefined;
}

BeforeAll(async () => {
  const executablePath = resolveChromiumExecutable();
  sharedBrowser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
});

Before(async function () {
  this.serverHandle = await startIsolatedServer();
  this.browser = sharedBrowser;
  this.context = await sharedBrowser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await this.context.newPage();

  this.consoleErrors = [];
  this.pageErrors = [];
  this.serverErrors = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('Failed to load resource: the server responded with a status of 401') &&
          !txt.includes('Failed to load resource: the server responded with a status of 409')) {
        this.consoleErrors.push(txt);
      }
    }
  });
  page.on('pageerror', (err) => {
    this.pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      this.serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  this.initPage(page, this.serverHandle.baseUrl);
});

After(async function (scenario) {
  try {
    if (scenario.result && scenario.result.status === Status.FAILED && this.page) {
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      const slug = scenario.pickle.name.replace(/[^a-z0-9]+/gi, '_').toLowerCase().slice(0, 60);
      const shotPath = path.join(SCREENSHOT_DIR, `${slug}_${Date.now()}.png`);
      const buffer = await this.page.screenshot({ path: shotPath, fullPage: true });
      if (this.attach) {
        await this.attach(buffer.toString('base64'), 'image/png');
      }
    }
  } finally {
    if (this.context) {
      await this.context.close().catch(() => {});
    }
    if (this.serverHandle) {
      await this.serverHandle.stop().catch(() => {});
    }
  }

  if (scenario.result && scenario.result.status === Status.PASSED) {
    assert.deepStrictEqual(this.pageErrors, [], `Unexpected uncaught page errors: ${this.pageErrors.join(' | ')}`);
    assert.deepStrictEqual(this.serverErrors, [], `Unexpected 5xx responses: ${this.serverErrors.join(' | ')}`);
  }
});

AfterAll(async () => {
  if (sharedBrowser) {
    await sharedBrowser.close().catch(() => {});
    sharedBrowser = null;
  }
});
