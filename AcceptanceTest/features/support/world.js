const { setWorldConstructor, World } = require('@cucumber/cucumber');
const { RentItPage } = require('./pages/rentit.page');

class RentItWorld extends World {
  constructor(options) {
    super(options);
    this.browser = null;
    this.context = null;
    this.page = null;
    this.app = null;
    this.serverHandle = null;
    this.baseUrl = '';
    this.consoleErrors = [];
    this.pageErrors = [];
    this.serverErrors = [];
    this.state = {};
  }

  initPage(page, baseUrl) {
    this.page = page;
    this.baseUrl = baseUrl;
    this.app = new RentItPage(page, baseUrl);
  }
}

setWorldConstructor(RentItWorld);
