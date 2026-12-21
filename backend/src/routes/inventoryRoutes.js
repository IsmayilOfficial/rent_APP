const express = require('express');
const { isoOffsetDays, computeDays, isValidIsoDate } = require('../utils/dates');
const { cleanText, parsePositiveInt } = require('../utils/validation');
const {
  canAccessOrder,
  findAvailablePlantEntries,
  toEntryDTO,
  toOrderDTO,
} = require('../services/domainService');

function createInventoryRouter({ store, requireAuth, requireClerk }) {
  const router = express.Router();

  router.get('/plants', requireAuth, (req, res) => {
    const { name, startDate, endDate } = req.query;
    res.json(findAvailablePlantEntries(store.data, name, startDate, endDate));
  });

  router.get('/orders', requireAuth, (req, res) => {
    const db = store.data;
    const orders = db.purchaseOrders
      .filter((po) => canAccessOrder(req.user, po))
      .map((po) => toOrderDTO(db, po, req.user, false));
    res.json(orders);
  });

  router.get('/:id', requireAuth, (req, res) => {
    const db = store.data;
    const entryId = parsePositiveInt(req.params.id, 'plant id');
    const entry = db.plantEntries.find((e) => e.id === entryId);
    if (!entry) return res.status(404).json({ error: 'Plant not found' });
    res.json(toEntryDTO(db, entry));
  });

  router.post('/createpo', requireAuth, (req, res) => {
    const db = store.data;
    const { plantItemId, period } = req.body || {};
    const item = db.plantItems.find((i) => i.id === Number(plantItemId));
    if (!item || !period || !isValidIsoDate(period.startDate) || !isValidIsoDate(period.endDate)) {
      return res.status(400).json({ error: 'Plant NOT Found or invalid period' });
    }
    if (period.endDate < period.startDate) {
      return res.status(400).json({ error: 'Invalid date range' });
    }
    const entry = db.plantEntries.find((e) => e.id === item.plantInfoId);
    if (!entry) return res.status(404).json({ error: 'Plant entry not found' });

    const reservation = {
      id: db.counters.reservation++,
      plantItemId: item.id,
      startDate: period.startDate,
      endDate: period.endDate,
    };
    db.reservations.push(reservation);
    const po = {
      id: db.counters.order++,
      plantId: entry.id,
      rentalPeriod: { startDate: period.startDate, endDate: period.endDate },
      status: 'PENDING',
      total: entry.price * computeDays(period.startDate, period.endDate),
      createdby: req.user.username,
      customerReference: `INV-${reservation.id}`,
      siteAddress: 'Pending delivery address',
      notes: '',
      reservationIds: [reservation.id],
      extensionId: null,
      invoiceId: null,
      remittanceId: null,
      createdAt: isoOffsetDays(0),
      statusMessages: [],
    };
    db.purchaseOrders.push(po);
    store.save();
    res.status(201).json(toOrderDTO(db, po, req.user, true));
  });

  router.post('/orders/statusupdate', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const { entityId, state, message } = req.body || {};
    const po = db.purchaseOrders.find((p) => p.id === Number(entityId));
    if (!po) return res.status(404).json({ error: 'PO not found' });
    po.status = cleanText(state, 32);
    po.statusMessages.push({ entityId: po.id, state: po.status, message: cleanText(message, 200) });
    store.save();
    res.status(202).json('ACCEPTED');
  });

  router.post('/orders/extension', requireAuth, (req, res) => {
    const db = store.data;
    const { entityId, oldEndDate, endDate } = req.body || {};
    const po = db.purchaseOrders.find((p) => p.id === Number(entityId));
    if (!po) return res.status(404).json({ error: 'PO not found' });
    if (!canAccessOrder(req.user, po)) return res.status(403).json({ error: 'Forbidden' });
    if (!isValidIsoDate(endDate)) return res.status(400).json({ error: 'Invalid endDate' });
    const ext = {
      id: db.counters.extension++,
      oldEndDate: oldEndDate || po.rentalPeriod.endDate,
      endDate,
      reason: 'Extension requested via API',
      requestedAt: isoOffsetDays(0),
    };
    db.extensions.push(ext);
    po.extensionId = ext.id;
    po.rentalPeriod.endDate = endDate;
    const entry = db.plantEntries.find((e) => e.id === po.plantId);
    po.total = (entry ? entry.price : 0) * computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
    po.status = 'PENDING_EXTENSION';
    store.save();
    res.status(201).json('CREATED');
  });

  router.post('/orders/invoice/remittance', requireAuth, (req, res) => {
    const db = store.data;
    const { poId, amount, description } = req.body || {};
    const po = db.purchaseOrders.find((p) => p.id === Number(poId));
    if (!po) return res.status(404).json({ error: 'PO not found' });
    if (!canAccessOrder(req.user, po)) return res.status(403).json({ error: 'Forbidden' });
    const rem = {
      id: db.counters.remittance++,
      poId: po.id,
      amount: Number(amount) || po.total,
      reference: `REM-${po.id}`,
      description: cleanText(description, 200),
      paidAt: isoOffsetDays(0),
    };
    db.remittances.push(rem);
    po.remittanceId = rem.id;
    po.status = 'CLOSED';
    store.save();
    res.status(202).json('ACCEPTED');
  });

  return router;
}

module.exports = { createInventoryRouter };
