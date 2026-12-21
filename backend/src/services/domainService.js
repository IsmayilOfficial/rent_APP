const { isoOffsetDays, computeDays, datesOverlap } = require('../utils/dates');
const { cleanText } = require('../utils/validation');

const VALID_CONDITIONS = new Set(['SERVICEABLE', 'NEEDS_INSPECTION', 'IN_MAINTENANCE', 'OUT_OF_SERVICE']);
const VALID_MAINTENANCE_TYPES = new Set(['INSPECTION', 'PREVENTIVE_SERVICE', 'REPAIR', 'DAMAGE_REPORT']);
const VALID_MAINTENANCE_STATUSES = new Set(['OPEN', 'SCHEDULED', 'COMPLETED']);

function isClerk(user) {
  return Boolean(user && Array.isArray(user.roles) && user.roles.includes('ROLE_CLERK'));
}

function canAccessOrder(user, po) {
  if (isClerk(user)) return true;
  return Boolean(user && po && po.createdby.toLowerCase() === user.username.toLowerCase());
}

function getMaintenanceLogsForItem(db, itemId) {
  return (db.maintenanceLogs || [])
    .filter((l) => l.plantItemId === itemId)
    .sort((a, b) => {
      const dateCmp = String(b.performedAt || b.createdAt || '').localeCompare(String(a.performedAt || a.createdAt || ''));
      if (dateCmp !== 0) return dateCmp;
      return (b.id || 0) - (a.id || 0);
    });
}

function recomputeItemCondition(db, itemId) {
  const item = db.plantItems.find((i) => i.id === itemId);
  if (!item) return null;
  const todayIso = isoOffsetDays(0);
  const logs = getMaintenanceLogsForItem(db, itemId);
  const activeNow = logs.filter((l) => {
    if (l.status === 'COMPLETED') return false;
    if (l.blockStartDate && l.blockStartDate > todayIso) return false;
    return true;
  });

  if (activeNow.some((l) => l.conditionAfter === 'OUT_OF_SERVICE')) {
    item.equipmentCondition = 'OUT_OF_SERVICE';
  } else if (activeNow.some((l) => l.conditionAfter === 'IN_MAINTENANCE')) {
    item.equipmentCondition = 'IN_MAINTENANCE';
  } else if (activeNow.some((l) => l.conditionAfter === 'NEEDS_INSPECTION')) {
    item.equipmentCondition = 'NEEDS_INSPECTION';
  } else if (activeNow.length > 0) {
    item.equipmentCondition = activeNow[0].conditionAfter || 'NEEDS_INSPECTION';
  } else {
    const latestCompleted = logs.find((l) => l.status === 'COMPLETED');
    item.equipmentCondition = (latestCompleted && latestCompleted.conditionAfter) || 'SERVICEABLE';
  }
  return item.equipmentCondition;
}

function sanitizeMaintenanceLog(log, clerk) {
  return {
    id: log.id,
    plantItemId: log.plantItemId,
    type: log.type,
    title: log.title,
    conditionAfter: log.conditionAfter,
    status: log.status,
    performedAt: log.performedAt,
    blockStartDate: log.blockStartDate || '',
    blockEndDate: log.blockEndDate || '',
    meterHours: typeof log.meterHours === 'number' ? log.meterHours : 0,
    cost: clerk ? (typeof log.cost === 'number' ? log.cost : 0) : null,
    technician: clerk ? (log.technician || '') : '',
    checklist: Array.isArray(log.checklist) ? log.checklist : [],
    notes: log.notes || '',
    createdBy: clerk ? (log.createdBy || '') : '',
    createdAt: log.createdAt || '',
    resolvedAt: log.resolvedAt || null,
  };
}

function findAvailableItems(db, plantEntryId, startDate, endDate, ignoreReservationIds = []) {
  const ignoreSet = new Set(ignoreReservationIds);
  const todayIso = isoOffsetDays(0);
  return db.plantItems.filter((item) => {
    if (item.plantInfoId !== plantEntryId) return false;
    if (item.equipmentCondition === 'OUT_OF_SERVICE') return false;
    if (item.equipmentCondition === 'IN_MAINTENANCE' && datesOverlap(todayIso, todayIso, startDate, endDate)) {
      const hasDatedBlock = (db.maintenanceLogs || []).some(
        (l) => l.plantItemId === item.id && l.status !== 'COMPLETED' && l.blockStartDate && l.blockEndDate
      );
      if (!hasDatedBlock) return false;
    }
    const maintConflict = (db.maintenanceLogs || []).some(
      (l) =>
        l.plantItemId === item.id &&
        l.status !== 'COMPLETED' &&
        l.blockStartDate &&
        l.blockEndDate &&
        datesOverlap(l.blockStartDate, l.blockEndDate, startDate, endDate)
    );
    if (maintConflict) return false;

    const conflict = db.reservations.some(
      (r) =>
        !ignoreSet.has(r.id) &&
        r.plantItemId === item.id &&
        datesOverlap(r.startDate, r.endDate, startDate, endDate)
    );
    return !conflict;
  });
}

function toEntryDTO(db, entry, startDate, endDate) {
  if (!entry) return null;
  const totalUnits = db.plantItems.filter((i) => i.plantInfoId === entry.id).length;
  const availableUnits =
    startDate && endDate
      ? findAvailableItems(db, entry.id, startDate, endDate).length
      : db.plantItems.filter((i) => i.plantInfoId === entry.id && i.location !== 'DISPATCHED').length;

  return {
    _id: entry.id,
    id: entry.id,
    name: entry.name,
    category: entry.category || 'Equipment',
    description: entry.description,
    price: entry.price,
    totalUnits,
    availableUnits,
  };
}

function findActiveOrderForItem(db, itemId) {
  const itemReservations = db.reservations.filter((r) => r.plantItemId === itemId).map((r) => r.id);
  const resSet = new Set(itemReservations);
  const po = db.purchaseOrders.find(
    (p) =>
      (p.status === 'OPEN' || p.status === 'PENDING' || p.status === 'PENDING_EXTENSION' || p.status === 'REJECT_EXTENSION') &&
      p.reservationIds.some((rid) => resSet.has(rid))
  );
  if (!po) return null;
  return {
    id: po.id,
    customerReference: po.customerReference,
    status: po.status,
    startDate: po.rentalPeriod.startDate,
    endDate: po.rentalPeriod.endDate,
  };
}

function toItemDTO(db, item, user) {
  if (!item) return null;
  const clerk = isClerk(user);
  const entry = db.plantEntries.find((e) => e.id === item.plantInfoId);
  const location = item.location || 'IN_STORE';
  const logs = getMaintenanceLogsForItem(db, item.id);
  const openLogs = logs.filter((l) => l.status !== 'COMPLETED');
  const nextBlockout = openLogs
    .filter((l) => l.blockStartDate && l.blockEndDate)
    .sort((a, b) => a.blockStartDate.localeCompare(b.blockStartDate))[0] || null;
  const latestLog = logs[0] || null;
  const links = [];

  if (clerk) {
    if (location === 'IN_STORE' || location === 'RETURNED') {
      links.push({ rel: 'dispatch-Plants', href: `sales/plants/dispatch/${item.id}`, type: 'POST' });
    } else if (location === 'DISPATCHED') {
      links.push({ rel: 'return-Plants', href: `sales/plants/return/${item.id}`, type: 'POST' });
    }
  }

  return {
    id: item.id,
    serialNumber: item.serialNumber,
    equipmentCondition: item.equipmentCondition,
    location,
    meterHours: typeof item.meterHours === 'number' ? item.meterHours : 0,
    openMaintenanceCount: openLogs.length,
    latestMaintenance: latestLog ? sanitizeMaintenanceLog(latestLog, clerk) : null,
    nextScheduledBlockout: nextBlockout
      ? {
          id: nextBlockout.id,
          title: nextBlockout.title,
          type: nextBlockout.type,
          blockStartDate: nextBlockout.blockStartDate,
          blockEndDate: nextBlockout.blockEndDate,
        }
      : null,
    plantInfo: toEntryDTO(db, entry),
    currentOrder: findActiveOrderForItem(db, item.id),
    links,
  };
}

function toOrderDTO(db, po, user, includeDetails = false) {
  if (!po) return null;
  const entry = db.plantEntries.find((e) => e.id === po.plantId);
  const poItems = po.reservationIds
    .map((rid) => db.reservations.find((r) => r.id === rid))
    .filter(Boolean)
    .map((r) => db.plantItems.find((i) => i.id === r.plantItemId))
    .filter(Boolean);

  const ext = po.extensionId ? db.extensions.find((e) => e.id === po.extensionId) : null;
  const invoice = po.invoiceId ? db.invoices.find((inv) => inv.id === po.invoiceId) : null;
  const remittance = po.remittanceId ? db.remittances.find((rem) => rem.id === po.remittanceId) : null;
  const days = computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
  const isReturned = poItems.length > 0 && poItems.every((i) => i.location === 'RETURNED');
  const clerk = isClerk(user);

  const links = [{ rel: 'fetch', href: `sales/orders/${po.id}`, type: 'GET' }];

  if (clerk) {
    if (po.status === 'PENDING') {
      links.push({ rel: 'accept', href: `sales/orders/${po.id}/accept`, type: 'POST' });
      links.push({ rel: 'reject', href: `sales/orders/${po.id}/accept`, type: 'DELETE' });
    } else if (po.status === 'PENDING_EXTENSION') {
      links.push({ rel: 'accept-Ext', href: `sales/orders/${po.id}/extension/accept`, type: 'POST' });
      links.push({ rel: 'reject-Ext', href: `sales/orders/${po.id}/extension/reject`, type: 'DELETE' });
    } else if ((po.status === 'OPEN' || po.status === 'REJECT_EXTENSION') && isReturned) {
      links.push({ rel: 'Invoice-PO', href: `sales/orders/${po.id}/invoice`, type: 'POST' });
    }
  }

  const dto = {
    _id: po.id,
    id: po.id,
    rentalPeriod: { ...po.rentalPeriod },
    days,
    plant: toEntryDTO(db, entry),
    status: po.status,
    total: po.total,
    createdby: po.createdby,
    customerReference: po.customerReference || '',
    siteAddress: po.siteAddress || '',
    notes: po.notes || '',
    createdAt: po.createdAt || '',
    isReturned,
    reservations: poItems.map((i) => ({
      id: i.id,
      serialNumber: i.serialNumber,
      equipmentCondition: i.equipmentCondition,
      location: i.location,
    })),
    extension: ext ? { ...ext } : null,
    invoice: invoice ? { ...invoice } : null,
    remittance: remittance ? { ...remittance } : null,
    links,
  };

  if (includeDetails) {
    dto.description = entry ? `${entry.name} — ${entry.description}` : '';
    dto.price = po.total;
  }

  return dto;
}

function findAvailablePlantEntries(db, name, startDate, endDate) {
  const q = cleanText(name || '', 80).toLowerCase();
  return db.plantEntries
    .filter((entry) => {
      const matches =
        !q ||
        entry.name.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        (entry.category || '').toLowerCase().includes(q);
      if (!matches) return false;
      if (!startDate || !endDate) return true;
      return findAvailableItems(db, entry.id, startDate, endDate).length > 0;
    })
    .map((entry) => toEntryDTO(db, entry, startDate, endDate));
}

module.exports = {
  VALID_CONDITIONS,
  VALID_MAINTENANCE_TYPES,
  VALID_MAINTENANCE_STATUSES,
  isClerk,
  canAccessOrder,
  getMaintenanceLogsForItem,
  recomputeItemCondition,
  sanitizeMaintenanceLog,
  findAvailableItems,
  toEntryDTO,
  findActiveOrderForItem,
  toItemDTO,
  toOrderDTO,
  findAvailablePlantEntries,
};
