const express = require('express');
const { isoOffsetDays, isValidIsoDate, datesOverlap } = require('../utils/dates');
const { cleanText, parsePositiveInt } = require('../utils/validation');
const {
  VALID_CONDITIONS,
  VALID_MAINTENANCE_TYPES,
  VALID_MAINTENANCE_STATUSES,
  isClerk,
  getMaintenanceLogsForItem,
  recomputeItemCondition,
  sanitizeMaintenanceLog,
  toItemDTO,
} = require('../services/domainService');

function createMaintenanceRouter({ store, requireAuth, requireClerk }) {
  const router = express.Router();

  router.get('/maintenance', requireAuth, (req, res) => {
    const db = store.data;
    const clerk = isClerk(req.user);
    const units = db.plantItems.map((item) => toItemDTO(db, item, req.user));
    const unitMap = new Map(units.map((u) => [u.id, u]));

    const rawLogs = [...(db.maintenanceLogs || [])].sort(
      (a, b) => (b.performedAt || '').localeCompare(a.performedAt || '') || b.id - a.id
    );

    const logs = rawLogs.map((raw) => {
      const u = unitMap.get(raw.plantItemId);
      const base = sanitizeMaintenanceLog(raw, clerk);
      const flaggedCount = Array.isArray(base.checklist)
        ? base.checklist.filter((c) => c.result === 'FLAG').length
        : 0;
      return {
        ...base,
        flaggedCount,
        unitSerial: u ? u.serialNumber : `#${raw.plantItemId}`,
        unitModel: u && u.plantInfo ? u.plantInfo.name : 'Equipment',
        unitDescription: u && u.plantInfo ? u.plantInfo.description : '',
        unitCondition: u ? u.equipmentCondition : 'SERVICEABLE',
        unitLocation: u ? u.location : 'IN_STORE',
      };
    });

    const openCount = logs.filter((l) => l.status === 'OPEN').length;
    const scheduledCount = logs.filter((l) => l.status === 'SCHEDULED').length;
    const completedCount = logs.filter((l) => l.status === 'COMPLETED').length;
    const flaggedChecksCount = logs
      .filter((l) => l.status !== 'COMPLETED')
      .reduce((sum, l) => sum + l.flaggedCount, 0);
    const totalCost = clerk
      ? Math.round(logs.reduce((sum, l) => sum + (Number(l.cost) || 0), 0) * 100) / 100
      : null;

    res.json({
      units,
      logs,
      summary: {
        totalUnits: units.length,
        serviceableUnits: units.filter((u) => u.equipmentCondition === 'SERVICEABLE').length,
        attentionUnits: units.filter((u) => u.equipmentCondition !== 'SERVICEABLE').length,
        inMaintenanceUnits: units.filter((u) => u.equipmentCondition === 'IN_MAINTENANCE').length,
        needsInspectionUnits: units.filter((u) => u.equipmentCondition === 'NEEDS_INSPECTION').length,
        outOfServiceUnits: units.filter((u) => u.equipmentCondition === 'OUT_OF_SERVICE').length,
        totalLogs: logs.length,
        openCount,
        scheduledCount,
        activeHoldsCount: openCount + scheduledCount,
        completedCount,
        flaggedChecksCount,
        totalCost,
      },
    });
  });

  router.get('/units/:id/maintenance', requireAuth, (req, res) => {
    const db = store.data;
    const itemId = parsePositiveInt(req.params.id, 'unit id');
    const item = db.plantItems.find((i) => i.id === itemId);
    if (!item) return res.status(404).json({ error: 'Unit not found' });

    const clerk = isClerk(req.user);
    const logs = getMaintenanceLogsForItem(db, item.id).map((l) => sanitizeMaintenanceLog(l, clerk));
    const totalCost = clerk ? logs.reduce((s, l) => s + (Number(l.cost) || 0), 0) : null;
    const openCount = logs.filter((l) => l.status !== 'COMPLETED').length;
    const lastInspection = logs.find((l) => l.status === 'COMPLETED') || logs[0] || null;

    res.json({
      unit: toItemDTO(db, item, req.user),
      logs,
      summary: {
        totalLogs: logs.length,
        openCount,
        totalCost,
        lastInspectionDate: lastInspection ? lastInspection.performedAt : null,
      },
    });
  });

  router.post('/units/:id/maintenance', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const itemId = parsePositiveInt(req.params.id, 'unit id');
    const item = db.plantItems.find((i) => i.id === itemId);
    if (!item) return res.status(404).json({ error: 'Unit not found' });

    const body = req.body || {};
    const type = VALID_MAINTENANCE_TYPES.has(body.type) ? body.type : 'INSPECTION';
    const title = cleanText(body.title, 120);
    if (!title) {
      return res.status(400).json({ error: 'Enter a concise title for this inspection or service record.' });
    }
    const conditionAfter = VALID_CONDITIONS.has(body.conditionAfter) ? body.conditionAfter : 'SERVICEABLE';
    const status = VALID_MAINTENANCE_STATUSES.has(body.status) ? body.status : 'OPEN';
    const performedAt = isValidIsoDate(body.performedAt) ? body.performedAt : isoOffsetDays(0);
    const blockStartDate = body.blockStartDate ? cleanText(body.blockStartDate, 10) : '';
    const blockEndDate = body.blockEndDate ? cleanText(body.blockEndDate, 10) : '';

    if ((blockStartDate && !blockEndDate) || (!blockStartDate && blockEndDate)) {
      return res.status(400).json({ error: 'Provide both blockout start and end dates, or leave both blank.' });
    }
    if (blockStartDate && blockEndDate) {
      if (!isValidIsoDate(blockStartDate) || !isValidIsoDate(blockEndDate)) {
        return res.status(400).json({ error: 'Enter valid YYYY-MM-DD schedule blockout dates.' });
      }
      if (blockEndDate < blockStartDate) {
        return res.status(400).json({ error: 'Blockout end date must be on or after the start date.' });
      }
      if (status !== 'COMPLETED') {
        const itemResIds = new Set(db.reservations.filter((r) => r.plantItemId === item.id).map((r) => r.id));
        const conflictPo = db.purchaseOrders.find(
          (po) =>
            (po.status === 'OPEN' || po.status === 'PENDING' || po.status === 'PENDING_EXTENSION') &&
            po.reservationIds.some((rid) => itemResIds.has(rid)) &&
            datesOverlap(po.rentalPeriod.startDate, po.rentalPeriod.endDate, blockStartDate, blockEndDate)
        );
        if (conflictPo) {
          return res.status(409).json({
            error: `Blockout overlaps PO-${conflictPo.id} (${conflictPo.rentalPeriod.startDate} to ${conflictPo.rentalPeriod.endDate}). Adjust dates or resolve the order first.`,
          });
        }
      }
    }

    const rawHours = Number(body.meterHours);
    const meterHours = Number.isFinite(rawHours) && rawHours >= 0 ? Math.round(rawHours) : (item.meterHours || 0);
    const rawCost = Number(body.cost);
    const cost = Number.isFinite(rawCost) && rawCost >= 0 ? Math.round(rawCost * 100) / 100 : 0;
    const checklist = Array.isArray(body.checklist)
      ? body.checklist
          .slice(0, 12)
          .map((c) => ({
            item: cleanText(c && c.item, 100),
            result: ['PASS', 'FLAG', 'NA'].includes(c && c.result) ? c.result : 'PASS',
          }))
          .filter((c) => c.item)
      : [];

    const log = {
      id: db.counters.maintenance++,
      plantItemId: item.id,
      type,
      title,
      conditionAfter,
      status,
      performedAt,
      blockStartDate,
      blockEndDate,
      meterHours,
      cost,
      technician: cleanText(body.technician, 80) || req.user.displayName,
      checklist,
      notes: cleanText(body.notes, 400),
      createdBy: req.user.username,
      createdAt: isoOffsetDays(0),
      resolvedAt: status === 'COMPLETED' ? isoOffsetDays(0) : null,
    };

    if (!Array.isArray(db.maintenanceLogs)) db.maintenanceLogs = [];
    db.maintenanceLogs.push(log);
    if (meterHours > (item.meterHours || 0)) {
      item.meterHours = meterHours;
    }
    recomputeItemCondition(db, item.id);
    store.save();

    res.status(201).json({
      log: sanitizeMaintenanceLog(log, true),
      unit: toItemDTO(db, item, req.user),
    });
  });

  router.patch('/maintenance/:logId', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const logId = parsePositiveInt(req.params.logId, 'maintenance record id');
    const log = (db.maintenanceLogs || []).find((l) => l.id === logId);
    if (!log) return res.status(404).json({ error: 'Maintenance record not found' });
    const item = db.plantItems.find((i) => i.id === log.plantItemId);
    if (!item) return res.status(404).json({ error: 'Unit not found' });

    const body = req.body || {};
    if (typeof body.title === 'string' && body.title.trim()) {
      log.title = cleanText(body.title, 120);
    }
    if (VALID_MAINTENANCE_TYPES.has(body.type)) {
      log.type = body.type;
    }
    if (VALID_CONDITIONS.has(body.conditionAfter)) {
      log.conditionAfter = body.conditionAfter;
    }
    if (isValidIsoDate(body.performedAt)) {
      log.performedAt = body.performedAt;
    }
    if (VALID_MAINTENANCE_STATUSES.has(body.status)) {
      log.status = body.status;
      log.resolvedAt = body.status === 'COMPLETED' ? isoOffsetDays(0) : null;
    }
    if (typeof body.notes === 'string') {
      log.notes = cleanText(body.notes, 400);
    }
    if (typeof body.technician === 'string') {
      log.technician = cleanText(body.technician, 80);
    }
    if (body.cost !== undefined) {
      const c = Number(body.cost);
      if (Number.isFinite(c) && c >= 0) log.cost = Math.round(c * 100) / 100;
    }
    if (body.meterHours !== undefined) {
      const mh = Number(body.meterHours);
      if (Number.isFinite(mh) && mh >= 0) {
        log.meterHours = Math.round(mh);
        if (log.meterHours > (item.meterHours || 0)) item.meterHours = log.meterHours;
      }
    }
    if (body.blockStartDate !== undefined || body.blockEndDate !== undefined) {
      const bs = cleanText(body.blockStartDate || '', 10);
      const be = cleanText(body.blockEndDate || '', 10);
      if ((bs && !be) || (!bs && be)) {
        return res.status(400).json({ error: 'Provide both blockout start and end dates, or leave both blank.' });
      }
      if (bs && be) {
        if (!isValidIsoDate(bs) || !isValidIsoDate(be) || be < bs) {
          return res.status(400).json({ error: 'Invalid schedule blockout date range.' });
        }
        if (log.status !== 'COMPLETED') {
          const itemResIds = new Set(db.reservations.filter((r) => r.plantItemId === item.id).map((r) => r.id));
          const conflictPo = db.purchaseOrders.find(
            (po) =>
              (po.status === 'OPEN' || po.status === 'PENDING' || po.status === 'PENDING_EXTENSION') &&
              po.reservationIds.some((rid) => itemResIds.has(rid)) &&
              datesOverlap(po.rentalPeriod.startDate, po.rentalPeriod.endDate, bs, be)
          );
          if (conflictPo) {
            return res.status(409).json({
              error: `Blockout overlaps PO-${conflictPo.id} (${conflictPo.rentalPeriod.startDate} to ${conflictPo.rentalPeriod.endDate}).`,
            });
          }
        }
      }
      log.blockStartDate = bs;
      log.blockEndDate = be;
    }
    if (Array.isArray(body.checklist)) {
      log.checklist = body.checklist
        .slice(0, 12)
        .map((c) => ({
          item: cleanText(c && c.item, 100),
          result: ['PASS', 'FLAG', 'NA'].includes(c && c.result) ? c.result : 'PASS',
        }))
        .filter((c) => c.item);
    }

    recomputeItemCondition(db, item.id);
    store.save();

    res.json({
      log: sanitizeMaintenanceLog(log, true),
      unit: toItemDTO(db, item, req.user),
    });
  });

  router.delete('/maintenance/:logId', requireAuth, requireClerk, (req, res) => {
    const db = store.data;
    const logId = parsePositiveInt(req.params.logId, 'maintenance record id');
    const idx = (db.maintenanceLogs || []).findIndex((l) => l.id === logId);
    if (idx === -1) return res.status(404).json({ error: 'Maintenance record not found' });
    const [removed] = db.maintenanceLogs.splice(idx, 1);
    recomputeItemCondition(db, removed.plantItemId);
    store.save();
    const item = db.plantItems.find((i) => i.id === removed.plantItemId);
    res.json({
      ok: true,
      unit: item ? toItemDTO(db, item, req.user) : null,
    });
  });

  return router;
}

module.exports = { createMaintenanceRouter };
