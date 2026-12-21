const express = require('express');
const { isoOffsetDays, computeDays, isValidIsoDate } = require('../utils/dates');
const { cleanText, parsePositiveInt } = require('../utils/validation');
const {
  canAccessOrder,
  findAvailableItems,
  findAvailablePlantEntries,
  toItemDTO,
  toOrderDTO,
} = require('../services/domainService');

function createSalesRouter({ store, requireAuth, requireClerk }) {
  const router = express.Router();

  // --- Plant Catalog & Yard Dispatch ---

  router.get('/plants', requireAuth, (req, res) => {
    const { name, startDate, endDate } = req.query;
    res.json(findAvailablePlantEntries(store.data, name, startDate, endDate));
  });

  router.get('/plants/listing', requireAuth, (req, res) => {
    const db = store.data;
    res.json(db.plantItems.map((item) => toItemDTO(db, item, req.user)));
  });

  router.post('/plants/dispatch/:id', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const itemId = parsePositiveInt(req.params.id, 'plant item id');
    const item = db.plantItems.find((i) => i.id === itemId);
    if (!item) return res.status(404).json({ error: 'Plant item not found' });

    if (item.equipmentCondition === 'IN_MAINTENANCE' || item.equipmentCondition === 'OUT_OF_SERVICE') {
      return res.status(409).json({
        error: `Cannot dispatch ${item.serialNumber} while marked ${item.equipmentCondition.toLowerCase().replace(/_/g, ' ')}. Complete service inspection first.`,
      });
    }
    if (item.location === 'IN_STORE' || item.location === 'RETURNED' || !item.location) {
      item.location = 'DISPATCHED';
      store.save();
    }
    res.json(toItemDTO(db, item, req.user));
  });

  router.post('/plants/return/:id', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const itemId = parsePositiveInt(req.params.id, 'plant item id');
    const item = db.plantItems.find((i) => i.id === itemId);
    if (!item) return res.status(404).json({ error: 'Plant item not found' });

    if (item.location === 'DISPATCHED') {
      item.location = 'RETURNED';
      store.save();
    }
    res.json(toItemDTO(db, item, req.user));
  });

  // --- Purchase Orders, Extensions, Invoices & Remittances ---

  router.get('/orders', requireAuth, (req, res) => {
    const db = store.data;
    const statusFilter = cleanText(req.query.status || '', 32).toUpperCase();
    const query = cleanText(req.query.q || '', 80).toLowerCase();

    let list = db.purchaseOrders.filter((po) => canAccessOrder(req.user, po));

    if (statusFilter && statusFilter !== 'ALL') {
      list = list.filter((po) => po.status === statusFilter);
    }

    if (query) {
      list = list.filter((po) => {
        const entry = db.plantEntries.find((e) => e.id === po.plantId);
        const haystack = [
          `po-${po.id}`,
          String(po.id),
          entry ? entry.name : '',
          entry ? entry.description : '',
          po.customerReference || '',
          po.siteAddress || '',
          po.createdby || '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      });
    }

    list = [...list].sort((a, b) => b.id - a.id);
    res.json(list.map((po) => toOrderDTO(db, po, req.user, false)));
  });

  router.get('/orders/:id', requireAuth, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (!canAccessOrder(req.user, po)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    res.json(toOrderDTO(db, po, req.user, true));
  });

  router.post('/orders', requireAuth, (req, res) => {
    const db = store.data;
    const body = req.body || {};
    const plantId = Number(body.plant && (body.plant._id || body.plant.id));
    const startDate = body.rentalPeriod && body.rentalPeriod.startDate;
    const endDate = body.rentalPeriod && body.rentalPeriod.endDate;
    const customerReference = cleanText(body.customerReference, 80);
    const siteAddress = cleanText(body.siteAddress, 180);
    const notes = cleanText(body.notes, 300);

    if (!Number.isInteger(plantId) || plantId <= 0 || !isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      return res.status(400).json({ error: 'Select a valid equipment model and rental dates.' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ error: 'End date must be on or after the start date.' });
    }

    const entry = db.plantEntries.find((e) => e.id === plantId);
    if (!entry) return res.status(404).json({ error: 'Equipment model not found.' });

    const available = findAvailableItems(db, entry.id, startDate, endDate);
    if (available.length === 0) {
      return res.status(409).json({ error: 'No units available for those dates. Try adjusting the period.' });
    }

    const reservation = {
      id: db.counters.reservation++,
      plantItemId: available[0].id,
      startDate,
      endDate,
    };
    db.reservations.push(reservation);

    const days = computeDays(startDate, endDate);
    const po = {
      id: db.counters.order++,
      plantId: entry.id,
      rentalPeriod: { startDate, endDate },
      status: 'PENDING',
      total: entry.price * days,
      createdby: req.user.username,
      customerReference: customerReference || `${req.user.company.slice(0, 3).toUpperCase()}-${reservation.id}`,
      siteAddress: siteAddress || 'Pending delivery address',
      notes,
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

  router.post('/orders/:id/accept', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (po.status !== 'PENDING') {
      return res.status(400).json({ error: 'Only pending orders can be accepted' });
    }
    po.status = 'OPEN';
    po.reservationIds.forEach((rid) => {
      const r = db.reservations.find((resv) => resv.id === rid);
      if (r) {
        const item = db.plantItems.find((i) => i.id === r.plantItemId);
        if (item && item.location !== 'DISPATCHED') item.location = 'IN_STORE';
      }
    });
    store.save();
    res.json(toOrderDTO(db, po, req.user, true));
  });

  router.delete('/orders/:id/accept', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (po.status !== 'PENDING') {
      return res.status(400).json({ error: 'Only pending orders can be rejected' });
    }
    po.reservationIds.forEach((rid) => {
      const idx = db.reservations.findIndex((resv) => resv.id === rid);
      if (idx !== -1) db.reservations.splice(idx, 1);
    });
    po.reservationIds = [];
    po.status = 'CLOSED';
    store.save();
    res.json(toOrderDTO(db, po, req.user, true));
  });

  router.post('/orders/:id/cancel', requireAuth, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (!canAccessOrder(req.user, po)) return res.status(403).json({ error: 'Forbidden' });
    if (po.status !== 'PENDING') {
      return res.status(400).json({ error: 'Only pending orders can be cancelled' });
    }
    po.reservationIds.forEach((rid) => {
      const idx = db.reservations.findIndex((resv) => resv.id === rid);
      if (idx !== -1) db.reservations.splice(idx, 1);
    });
    po.reservationIds = [];
    po.status = 'CLOSED';
    store.save();
    res.json(toOrderDTO(db, po, req.user, true));
  });

  router.post('/orders/:id/extension', requireAuth, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (!canAccessOrder(req.user, po)) return res.status(403).json({ error: 'Forbidden' });
    if (po.status !== 'OPEN' && po.status !== 'REJECT_EXTENSION') {
      return res.status(400).json({ error: 'Only open orders can request an extension' });
    }

    const endDate = req.body && req.body.endDate;
    const reason = cleanText(req.body && req.body.reason, 240);
    if (!isValidIsoDate(endDate) || endDate <= po.rentalPeriod.endDate) {
      return res.status(400).json({ error: 'New end date must be after the current end date.' });
    }

    const ext = {
      id: db.counters.extension++,
      oldEndDate: po.rentalPeriod.endDate,
      endDate,
      reason,
      requestedAt: isoOffsetDays(0),
    };
    db.extensions.push(ext);
    po.extensionId = ext.id;
    po.rentalPeriod.endDate = endDate;
    po.reservationIds.forEach((rid) => {
      const r = db.reservations.find((resv) => resv.id === rid);
      if (r) r.endDate = endDate;
    });

    const entry = db.plantEntries.find((e) => e.id === po.plantId);
    po.total = (entry ? entry.price : 0) * computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
    po.status = 'PENDING_EXTENSION';
    store.save();

    res.status(201).json(toOrderDTO(db, po, req.user, true));
  });

  router.post('/orders/:id/extension/accept', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (po.status !== 'PENDING_EXTENSION') {
      return res.status(400).json({ error: 'Order has no pending extension' });
    }
    po.extensionId = null;
    po.status = 'OPEN';
    store.save();
    res.json(toOrderDTO(db, po, req.user, true));
  });

  router.delete('/orders/:id/extension/reject', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (po.status !== 'PENDING_EXTENSION') {
      return res.status(400).json({ error: 'Order has no pending extension' });
    }
    const ext = db.extensions.find((e) => e.id === po.extensionId);
    if (ext) {
      po.rentalPeriod.endDate = ext.oldEndDate;
      po.reservationIds.forEach((rid) => {
        const r = db.reservations.find((resv) => resv.id === rid);
        if (r) r.endDate = ext.oldEndDate;
      });
      const entry = db.plantEntries.find((e) => e.id === po.plantId);
      po.total = (entry ? entry.price : 0) * computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
    }
    po.status = 'REJECT_EXTENSION';
    store.save();
    res.json(toOrderDTO(db, po, req.user, true));
  });

  router.post('/orders/:id/invoice', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (po.status !== 'OPEN' && po.status !== 'REJECT_EXTENSION') {
      return res.status(400).json({ error: 'Order is not eligible for invoicing' });
    }
    const invoice = {
      id: db.counters.invoice++,
      poId: po.id,
      total: po.total,
      issuedAt: isoOffsetDays(0),
      status: 'UNPAID',
    };
    db.invoices.push(invoice);
    po.invoiceId = invoice.id;
    po.status = 'INVOICED';
    store.save();
    res.json(toOrderDTO(db, po, req.user, true));
  });

  router.post('/orders/:id/remittance', requireAuth, (req, res) => {
    const db = store.data;
    const orderId = parsePositiveInt(req.params.id, 'order id');
    const po = db.purchaseOrders.find((p) => p.id === orderId);
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    if (!canAccessOrder(req.user, po)) return res.status(403).json({ error: 'Forbidden' });
    if (po.status !== 'INVOICED') {
      return res.status(400).json({ error: 'Only invoiced orders accept payment remittance' });
    }
    const reference = cleanText(req.body && req.body.reference, 80);
    const description = cleanText(req.body && req.body.description, 200);
    const rem = {
      id: db.counters.remittance++,
      poId: po.id,
      amount: po.total,
      reference: reference || `PAY-${Date.now().toString().slice(-6)}`,
      description: description || `Payment for PO-${po.id}`,
      paidAt: isoOffsetDays(0),
    };
    db.remittances.push(rem);
    po.remittanceId = rem.id;
    const inv = db.invoices.find((i) => i.id === po.invoiceId);
    if (inv) inv.status = 'PAID';
    po.status = 'CLOSED';
    po.reservationIds.forEach((rid) => {
      const r = db.reservations.find((resv) => resv.id === rid);
      if (r) {
        const item = db.plantItems.find((i) => i.id === r.plantItemId);
        if (item && item.location === 'RETURNED') item.location = 'IN_STORE';
      }
    });
    store.save();
    res.json(toOrderDTO(db, po, req.user, true));
  });

  return router;
}

module.exports = { createSalesRouter };
