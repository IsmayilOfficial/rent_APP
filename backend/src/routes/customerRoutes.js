const express = require('express');
const { parsePositiveInt, cleanText } = require('../utils/validation');
const {
  buildCustomersWorkspace,
  getCustomerDetail,
  createCustomer,
  updateCustomer,
  addJobSite,
  updateJobSite,
  removeJobSite,
  buildCustomersCsv,
  buildSitesCsv,
  buildCustomersJson,
} = require('../services/customerService');

function createCustomerRouter({ store, requireAuth, requireClerk }) {
  const router = express.Router();

  router.get('/', requireAuth, (req, res) => {
    const workspace = buildCustomersWorkspace(store.data, req.user, {
      status: req.query.status,
      q: req.query.q,
    });
    res.json(workspace);
  });

  router.get('/export', requireAuth, (req, res) => {
    const workspace = buildCustomersWorkspace(store.data, req.user, {
      status: req.query.status,
      q: req.query.q,
    });
    const format = cleanText(req.query.format || 'csv', 24).toLowerCase();

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="rentit-customers-directory.json"');
      return res.send(JSON.stringify(buildCustomersJson(workspace), null, 2));
    }

    if (format === 'sites-csv' || format === 'sites') {
      const csv = buildSitesCsv(workspace.sites);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="rentit-job-sites.csv"');
      return res.send(csv);
    }

    const csv = buildCustomersCsv(workspace.customers);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rentit-customers.csv"');
    return res.send(csv);
  });

  router.get('/:id', requireAuth, (req, res, next) => {
    try {
      const customerId = parsePositiveInt(req.params.id, 'customer id');
      const detail = getCustomerDetail(store.data, req.user, customerId);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, requireClerk, (req, res, next) => {
    try {
      const created = createCustomer(store.data, req.body || {});
      store.save();
      res.status(201).json(getCustomerDetail(store.data, req.user, created.id));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireAuth, requireClerk, (req, res, next) => {
    try {
      const customerId = parsePositiveInt(req.params.id, 'customer id');
      updateCustomer(store.data, customerId, req.body || {});
      store.save();
      res.json(getCustomerDetail(store.data, req.user, customerId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/sites', requireAuth, requireClerk, (req, res, next) => {
    try {
      const customerId = parsePositiveInt(req.params.id, 'customer id');
      addJobSite(store.data, customerId, req.body || {});
      store.save();
      res.status(201).json(getCustomerDetail(store.data, req.user, customerId));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/sites/:siteId', requireAuth, requireClerk, (req, res, next) => {
    try {
      const customerId = parsePositiveInt(req.params.id, 'customer id');
      updateJobSite(store.data, customerId, req.params.siteId, req.body || {});
      store.save();
      res.json(getCustomerDetail(store.data, req.user, customerId));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/sites/:siteId', requireAuth, requireClerk, (req, res, next) => {
    try {
      const customerId = parsePositiveInt(req.params.id, 'customer id');
      removeJobSite(store.data, customerId, req.params.siteId);
      store.save();
      res.json(getCustomerDetail(store.data, req.user, customerId));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createCustomerRouter };
