const express = require('express');
const { cleanText, parsePositiveInt } = require('../utils/validation');
const { canAccessOrder } = require('../services/domainService');
const {
  toInvoiceDTO,
  issueInvoiceForOrder,
  updateInvoiceRecord,
  recordRemittanceForOrder,
  buildBillingWorkspace,
  buildLedgerCsv,
} = require('../services/billingService');

function createBillingRouter({ store, requireAuth, requireClerk }) {
  const router = express.Router();

  router.get('/invoices', requireAuth, (req, res) => {
    const payload = buildBillingWorkspace(store.data, req.user, {
      status: req.query.status,
      q: req.query.q,
      from: req.query.from,
      to: req.query.to,
    });
    res.json(payload);
  });

  router.get('/invoices/export', requireAuth, (req, res) => {
    const payload = buildBillingWorkspace(store.data, req.user, {
      status: req.query.status,
      q: req.query.q,
      from: req.query.from,
      to: req.query.to,
    });
    const csv = buildLedgerCsv(payload.invoices);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rentit-financial-ledger.csv"');
    res.status(200).send(`\uFEFF${csv}`);
  });

  router.get('/invoices/:id', requireAuth, (req, res) => {
    const db = store.data;
    const invoiceId = parsePositiveInt(req.params.id, 'invoice id');
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    const po = db.purchaseOrders.find((p) => p.id === inv.poId);
    if (!po || !canAccessOrder(req.user, po)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    res.json(toInvoiceDTO(db, inv, req.user, true));
  });

  router.post('/invoices', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const body = req.body || {};
    const poId = parsePositiveInt(body.poId, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === poId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });

    const invoice = issueInvoiceForOrder(db, po, body, req.user);
    store.save();
    res.status(201).json(toInvoiceDTO(db, invoice, req.user, true));
  });

  router.patch('/invoices/:id', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const invoiceId = parsePositiveInt(req.params.id, 'invoice id');
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    const po = db.purchaseOrders.find((p) => p.id === inv.poId) || null;

    updateInvoiceRecord(db, inv, po, req.body || {});
    store.save();
    res.json(toInvoiceDTO(db, inv, req.user, true));
  });

  router.post('/invoices/:id/pay', requireAuth, (req, res) => {
    const db = store.data;
    const invoiceId = parsePositiveInt(req.params.id, 'invoice id');
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    const po = db.purchaseOrders.find((p) => p.id === inv.poId);
    if (!po) return res.status(404).json({ error: 'Linked purchase order not found' });
    if (!canAccessOrder(req.user, po)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const body = req.body || {};
    const ref = cleanText(body.reference, 80);
    const desc = cleanText(body.description, 200);
    recordRemittanceForOrder(db, po, { reference: ref, description: desc });
    store.save();
    res.json(toInvoiceDTO(db, inv, req.user, true));
  });

  return router;
}

module.exports = { createBillingRouter };
