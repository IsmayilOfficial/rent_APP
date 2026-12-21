const {
  isoOffsetDays,
  addDaysIso,
  diffIsoDays,
  computeDays,
  isValidIsoDate,
} = require('../utils/dates');
const { HttpError, cleanText } = require('../utils/validation');
const { isClerk, canAccessOrder, getMaintenanceLogsForItem } = require('./domainService');

const VALID_LINE_CATEGORIES = new Set([
  'HIRE',
  'DELIVERY',
  'FUEL_CLEANING',
  'DAMAGE',
  'DISCOUNT',
  'OTHER',
]);

function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function formatInvoiceNumber(id) {
  return `INV-${String(id).padStart(4, '0')}`;
}

function getEffectiveInvoiceStatus(inv, todayIso = isoOffsetDays(0)) {
  if (!inv) return 'UNPAID';
  if (inv.status === 'PAID') return 'PAID';
  if (inv.status === 'VOID') return 'VOID';
  if (inv.dueDate && inv.dueDate < todayIso) return 'OVERDUE';
  return 'UNPAID';
}

function buildDefaultLineItems(db, po) {
  const entry = po ? db.plantEntries.find((e) => e.id === po.plantId) : null;
  const days = po && po.rentalPeriod ? computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate) : 1;
  const dailyRate = entry ? Number(entry.price) : po && days > 0 ? roundCurrency((po.total || 0) / days) : 0;
  const hireTotal = roundCurrency(days * dailyRate);
  const poTotal = po && Number.isFinite(Number(po.total)) ? roundCurrency(po.total) : hireTotal;

  if (entry && Math.abs(hireTotal - poTotal) < 0.01) {
    return [
      {
        id: 1,
        category: 'HIRE',
        description: `${entry.name} hire (${days} ${days === 1 ? 'day' : 'days'} @ €${dailyRate}/day)`,
        quantity: days,
        unitPrice: dailyRate,
        amount: hireTotal,
      },
    ];
  }

  return [
    {
      id: 1,
      category: 'HIRE',
      description: entry ? `${entry.name} rental — ${po.customerReference || `PO-${po.id}`}` : `Equipment rental PO-${po ? po.id : ''}`,
      quantity: 1,
      unitPrice: poTotal,
      amount: poTotal,
    },
  ];
}

function normalizeInvoiceRecord(inv, db) {
  let changed = false;
  const po = db.purchaseOrders.find((p) => p.id === inv.poId);
  const issuedAt = isValidIsoDate(inv.issuedAt) ? inv.issuedAt : isoOffsetDays(0);
  if (inv.issuedAt !== issuedAt) {
    inv.issuedAt = issuedAt;
    changed = true;
  }

  const expectedNum = formatInvoiceNumber(inv.id);
  if (!inv.invoiceNumber) {
    inv.invoiceNumber = expectedNum;
    changed = true;
  }

  if (!isValidIsoDate(inv.dueDate)) {
    inv.dueDate = addDaysIso(issuedAt, 14);
    changed = true;
  }

  if (typeof inv.termsDays !== 'number') {
    inv.termsDays = Math.max(0, diffIsoDays(issuedAt, inv.dueDate));
    changed = true;
  }

  if (!Array.isArray(inv.lineItems) || inv.lineItems.length === 0) {
    inv.lineItems = buildDefaultLineItems(db, po);
    changed = true;
  }

  if (typeof inv.taxRate !== 'number' || !Number.isFinite(inv.taxRate)) {
    inv.taxRate = 0;
    changed = true;
  }

  const subtotal = roundCurrency(inv.lineItems.reduce((sum, li) => sum + roundCurrency(li.amount), 0));
  const taxAmount = roundCurrency(Math.max(0, subtotal) * (inv.taxRate / 100));
  const computedTotal = roundCurrency(subtotal + taxAmount);

  if (typeof inv.subtotal !== 'number' || inv.subtotal !== subtotal) {
    inv.subtotal = subtotal;
    changed = true;
  }
  if (typeof inv.taxAmount !== 'number' || inv.taxAmount !== taxAmount) {
    inv.taxAmount = taxAmount;
    changed = true;
  }
  if (typeof inv.total !== 'number' || inv.total <= 0) {
    inv.total = computedTotal;
    changed = true;
  }
  if (typeof inv.notes !== 'string') {
    inv.notes = '';
    changed = true;
  }
  if (!inv.issuedBy) {
    inv.issuedBy = 'clerk1';
    changed = true;
  }

  return changed;
}

function normalizeLineItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new HttpError(400, 'Add at least one invoice line item.');
  }
  if (rawItems.length > 30) {
    throw new HttpError(400, 'Maximum of 30 line items allowed per invoice.');
  }

  return rawItems.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new HttpError(400, `Line item ${idx + 1} is invalid.`);
    }
    const description = cleanText(item.description, 160);
    if (!description) {
      throw new HttpError(400, `Line item ${idx + 1} requires a description.`);
    }
    const category = cleanText(item.category || 'OTHER', 24).toUpperCase();
    if (!VALID_LINE_CATEGORIES.has(category)) {
      throw new HttpError(400, `Unsupported line item category on row ${idx + 1}.`);
    }
    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) {
      throw new HttpError(400, `Line item ${idx + 1} quantity must be greater than 0.`);
    }
    const rawUnitPrice = Number(item.unitPrice);
    if (!Number.isFinite(rawUnitPrice) || Math.abs(rawUnitPrice) > 1000000) {
      throw new HttpError(400, `Line item ${idx + 1} unit price is invalid.`);
    }
    if (category !== 'DISCOUNT' && rawUnitPrice < 0) {
      throw new HttpError(400, `Line item ${idx + 1} unit price cannot be negative unless categorized as Credit / discount.`);
    }
    const unitPrice =
      category === 'DISCOUNT' && rawUnitPrice > 0
        ? -roundCurrency(rawUnitPrice)
        : roundCurrency(rawUnitPrice);
    const amount = roundCurrency(quantity * unitPrice);

    return {
      id: idx + 1,
      category,
      description,
      quantity: roundCurrency(quantity),
      unitPrice,
      amount,
    };
  });
}

function computeInvoiceTotals(lineItems, rawTaxRate = 0) {
  const taxRate = Number(rawTaxRate);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    throw new HttpError(400, 'Tax rate must be between 0% and 100%.');
  }
  const roundedTaxRate = roundCurrency(taxRate);
  const subtotal = roundCurrency(lineItems.reduce((sum, li) => sum + li.amount, 0));
  if (subtotal <= 0) {
    throw new HttpError(400, 'Invoice subtotal must be greater than €0.');
  }
  const taxAmount = roundCurrency(subtotal * (roundedTaxRate / 100));
  const total = roundCurrency(subtotal + taxAmount);
  return {
    subtotal,
    taxRate: roundedTaxRate,
    taxAmount,
    total,
  };
}

function getOrderAssignedItems(db, po) {
  if (!po || !Array.isArray(po.reservationIds)) return [];
  return po.reservationIds
    .map((rid) => db.reservations.find((r) => r.id === rid))
    .filter(Boolean)
    .map((r) => db.plantItems.find((i) => i.id === r.plantItemId))
    .filter(Boolean);
}

function toInvoiceDTO(db, inv, user, includeExtras = false) {
  const clerk = isClerk(user);
  const po = db.purchaseOrders.find((p) => p.id === inv.poId) || null;
  const entry = po ? db.plantEntries.find((e) => e.id === po.plantId) : null;
  const assignedItems = getOrderAssignedItems(db, po);
  const rem = po && po.remittanceId ? db.remittances.find((r) => r.id === po.remittanceId) : null;
  const todayIso = isoOffsetDays(0);
  const effectiveStatus = getEffectiveInvoiceStatus(inv, todayIso);
  const daysOverdue =
    effectiveStatus === 'OVERDUE' && inv.dueDate
      ? Math.max(1, diffIsoDays(inv.dueDate, todayIso))
      : 0;
  const days = po && po.rentalPeriod ? computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate) : 0;

  const dto = {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber || formatInvoiceNumber(inv.id),
    poId: inv.poId,
    status: inv.status,
    effectiveStatus,
    daysOverdue,
    issuedAt: inv.issuedAt,
    dueDate: inv.dueDate || addDaysIso(inv.issuedAt || todayIso, 14),
    termsDays: typeof inv.termsDays === 'number' ? inv.termsDays : 14,
    subtotal: roundCurrency(inv.subtotal ?? inv.total ?? 0),
    taxRate: roundCurrency(inv.taxRate ?? 0),
    taxAmount: roundCurrency(inv.taxAmount ?? 0),
    total: roundCurrency(inv.total ?? 0),
    lineItems: Array.isArray(inv.lineItems) ? inv.lineItems.map((li) => ({ ...li })) : buildDefaultLineItems(db, po),
    notes: inv.notes || '',
    updatedAt: inv.updatedAt || inv.issuedAt || '',
    issuedBy: clerk ? inv.issuedBy || 'clerk1' : undefined,
    order: po
      ? {
          id: po.id,
          status: po.status,
          customerReference: po.customerReference || '',
          siteAddress: po.siteAddress || '',
          createdby: po.createdby,
          rentalPeriod: { ...po.rentalPeriod },
          days,
          plantName: entry ? entry.name : 'Equipment',
          plantDescription: entry ? entry.description : '',
          dailyRate: entry ? entry.price : 0,
          assignedSerials: assignedItems.map((i) => i.serialNumber),
        }
      : null,
    remittance: rem
      ? {
          id: rem.id,
          amount: rem.amount,
          reference: rem.reference,
          description: rem.description || '',
          paidAt: rem.paidAt,
        }
      : null,
  };

  if (includeExtras) {
    const maintenanceEvents = [];
    assignedItems.forEach((item) => {
      const logs = getMaintenanceLogsForItem(db, item.id);
      logs.slice(0, 3).forEach((l) => {
        maintenanceEvents.push({
          id: l.id,
          serialNumber: item.serialNumber,
          type: l.type,
          title: l.title,
          performedAt: l.performedAt,
          conditionAfter: l.conditionAfter,
          cost: clerk ? roundCurrency(l.cost || 0) : null,
        });
      });
    });
    dto.maintenanceEvents = maintenanceEvents;
  }

  return dto;
}

function issueInvoiceForOrder(db, po, payload = {}, user) {
  if (!po) throw new HttpError(404, 'Purchase order not found');
  if (po.status !== 'OPEN' && po.status !== 'REJECT_EXTENSION') {
    throw new HttpError(400, 'Order is not eligible for invoicing');
  }
  if (po.invoiceId) {
    throw new HttpError(409, 'Purchase order already has an invoice');
  }

  const todayIso = isoOffsetDays(0);
  const lineItems =
    payload && Array.isArray(payload.lineItems) && payload.lineItems.length > 0
      ? normalizeLineItems(payload.lineItems)
      : buildDefaultLineItems(db, po);

  const taxRate = payload && payload.taxRate !== undefined ? payload.taxRate : 0;
  const totals = computeInvoiceTotals(lineItems, taxRate);

  let dueDate = addDaysIso(todayIso, 14);
  if (payload && payload.dueDate) {
    if (!isValidIsoDate(payload.dueDate)) {
      throw new HttpError(400, 'Provide a valid due date (YYYY-MM-DD).');
    }
    if (payload.dueDate < todayIso) {
      throw new HttpError(400, 'Due date cannot be earlier than the invoice issue date.');
    }
    dueDate = payload.dueDate;
  }

  const id = db.counters.invoice++;
  const invoice = {
    id,
    invoiceNumber: formatInvoiceNumber(id),
    poId: po.id,
    issuedAt: todayIso,
    dueDate,
    termsDays: Math.max(0, diffIsoDays(todayIso, dueDate)),
    lineItems,
    subtotal: totals.subtotal,
    taxRate: totals.taxRate,
    taxAmount: totals.taxAmount,
    total: totals.total,
    notes: cleanText(payload && payload.notes, 320),
    issuedBy: (user && user.username) || 'clerk1',
    status: 'UNPAID',
    updatedAt: todayIso,
  };

  db.invoices.push(invoice);
  po.invoiceId = invoice.id;
  po.total = totals.total;
  po.status = 'INVOICED';

  return invoice;
}

function updateInvoiceRecord(db, inv, po, payload = {}) {
  if (!inv) throw new HttpError(404, 'Invoice not found');
  if (inv.status === 'PAID' || inv.status === 'VOID') {
    throw new HttpError(400, 'Paid or void invoices cannot be modified.');
  }

  const nextLineItems =
    payload && payload.lineItems !== undefined
      ? normalizeLineItems(payload.lineItems)
      : inv.lineItems;

  const nextTaxRate = payload && payload.taxRate !== undefined ? payload.taxRate : inv.taxRate || 0;
  const totals = computeInvoiceTotals(nextLineItems, nextTaxRate);

  if (payload && payload.dueDate !== undefined) {
    if (!isValidIsoDate(payload.dueDate)) {
      throw new HttpError(400, 'Provide a valid due date (YYYY-MM-DD).');
    }
    if (inv.issuedAt && payload.dueDate < inv.issuedAt) {
      throw new HttpError(400, 'Due date cannot be earlier than the invoice issue date.');
    }
    inv.dueDate = payload.dueDate;
    inv.termsDays = Math.max(0, diffIsoDays(inv.issuedAt, inv.dueDate));
  }

  if (payload && payload.notes !== undefined) {
    inv.notes = cleanText(payload.notes, 320);
  }

  inv.lineItems = nextLineItems;
  inv.subtotal = totals.subtotal;
  inv.taxRate = totals.taxRate;
  inv.taxAmount = totals.taxAmount;
  inv.total = totals.total;
  inv.updatedAt = isoOffsetDays(0);

  if (po) {
    po.total = totals.total;
  }

  return inv;
}

function recordRemittanceForOrder(db, po, body = {}) {
  if (!po) throw new HttpError(404, 'Purchase order not found');
  if (po.status !== 'INVOICED') {
    throw new HttpError(400, 'Only invoiced orders accept payment remittance');
  }
  const inv = po.invoiceId ? db.invoices.find((i) => i.id === po.invoiceId) : null;
  if (inv && inv.status === 'PAID') {
    throw new HttpError(409, 'Invoice is already marked as paid');
  }

  const amount = inv ? roundCurrency(inv.total) : roundCurrency(po.total);
  const reference = cleanText(body && body.reference, 80);
  const description = cleanText(body && body.description, 200);
  const todayIso = isoOffsetDays(0);

  const rem = {
    id: db.counters.remittance++,
    poId: po.id,
    amount,
    reference: reference || `PAY-${Date.now().toString().slice(-6)}`,
    description: description || `Payment for PO-${po.id}`,
    paidAt: todayIso,
  };

  db.remittances.push(rem);
  po.remittanceId = rem.id;
  po.total = amount;
  if (inv) {
    inv.status = 'PAID';
    inv.updatedAt = todayIso;
  }
  po.status = 'CLOSED';
  po.reservationIds.forEach((rid) => {
    const r = db.reservations.find((resv) => resv.id === rid);
    if (r) {
      const item = db.plantItems.find((i) => i.id === r.plantItemId);
      if (item && item.location === 'RETURNED') item.location = 'IN_STORE';
    }
  });

  return { remittance: rem, invoice: inv };
}

function buildBillingWorkspace(db, user, filters = {}) {
  const clerk = isClerk(user);
  const statusFilter = cleanText(filters.status || 'ALL', 24).toUpperCase();
  const query = cleanText(filters.q || '', 80).toLowerCase();
  const fromDate = isValidIsoDate(filters.from) ? filters.from : '';
  const toDate = isValidIsoDate(filters.to) ? filters.to : '';

  const accessibleInvoices = db.invoices
    .filter((inv) => {
      const po = db.purchaseOrders.find((p) => p.id === inv.poId);
      return po && canAccessOrder(user, po);
    })
    .map((inv) => toInvoiceDTO(db, inv, user, false))
    .sort((a, b) => {
      const dateCmp = String(b.issuedAt || '').localeCompare(String(a.issuedAt || ''));
      if (dateCmp !== 0) return dateCmp;
      return b.id - a.id;
    });

  const readyOrders = clerk
    ? db.purchaseOrders
        .filter((po) => {
          if (po.status !== 'OPEN' && po.status !== 'REJECT_EXTENSION') return false;
          if (po.invoiceId) return false;
          const items = getOrderAssignedItems(db, po);
          return items.length > 0 && items.every((i) => i.location === 'RETURNED');
        })
        .sort((a, b) => b.id - a.id)
        .map((po) => {
          const entry = db.plantEntries.find((e) => e.id === po.plantId);
          const items = getOrderAssignedItems(db, po);
          return {
            id: po.id,
            customerReference: po.customerReference || '',
            siteAddress: po.siteAddress || '',
            createdby: po.createdby,
            rentalPeriod: { ...po.rentalPeriod },
            days: computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate),
            plantName: entry ? entry.name : 'Equipment',
            plantDescription: entry ? entry.description : '',
            dailyRate: entry ? entry.price : 0,
            assignedSerials: items.map((i) => i.serialNumber),
            estimatedTotal: roundCurrency(po.total),
            suggestedLineItems: buildDefaultLineItems(db, po),
          };
        })
    : [];

  const paidList = accessibleInvoices.filter((i) => i.effectiveStatus === 'PAID');
  const openList = accessibleInvoices.filter((i) => i.effectiveStatus === 'UNPAID' || i.effectiveStatus === 'OVERDUE');
  const overdueList = accessibleInvoices.filter((i) => i.effectiveStatus === 'OVERDUE');

  const summary = {
    totalInvoices: accessibleInvoices.length,
    totalBilled: roundCurrency(accessibleInvoices.reduce((s, i) => s + i.total, 0)),
    collectedTotal: roundCurrency(paidList.reduce((s, i) => s + i.total, 0)),
    collectedCount: paidList.length,
    outstandingTotal: roundCurrency(openList.reduce((s, i) => s + i.total, 0)),
    outstandingCount: openList.length,
    overdueTotal: roundCurrency(overdueList.reduce((s, i) => s + i.total, 0)),
    overdueCount: overdueList.length,
    netSubtotal: roundCurrency(accessibleInvoices.reduce((s, i) => s + i.subtotal, 0)),
    totalTax: roundCurrency(accessibleInvoices.reduce((s, i) => s + i.taxAmount, 0)),
    readyToInvoiceCount: readyOrders.length,
    readyToInvoiceTotal: roundCurrency(readyOrders.reduce((s, o) => s + o.estimatedTotal, 0)),
  };

  const filteredInvoices = accessibleInvoices.filter((inv) => {
    if (statusFilter && statusFilter !== 'ALL' && statusFilter !== 'READY') {
      if (statusFilter === 'OPEN') {
        if (inv.effectiveStatus !== 'UNPAID' && inv.effectiveStatus !== 'OVERDUE') return false;
      } else if (inv.effectiveStatus !== statusFilter) {
        return false;
      }
    }
    if (fromDate && inv.issuedAt < fromDate) return false;
    if (toDate && inv.issuedAt > toDate) return false;
    if (query) {
      const lineText = (inv.lineItems || []).map((li) => li.description).join(' ');
      const hay = [
        inv.invoiceNumber,
        `po-${inv.poId}`,
        inv.order && inv.order.customerReference,
        inv.order && inv.order.siteAddress,
        inv.order && inv.order.plantName,
        inv.order && inv.order.createdby,
        inv.order && Array.isArray(inv.order.assignedSerials) ? inv.order.assignedSerials.join(' ') : '',
        inv.remittance && inv.remittance.reference,
        lineText,
        inv.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return {
    role: clerk ? 'CLERK' : 'SITE_ENGINEER',
    summary,
    invoices: filteredInvoices,
    readyOrders,
  };
}

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildLedgerCsv(invoices) {
  const headers = [
    'Invoice Number',
    'Order',
    'Issued Date',
    'Due Date',
    'Status',
    'Customer Reference',
    'Site Address',
    'Equipment',
    'Serial Numbers',
    'Line Items',
    'Subtotal (EUR)',
    'Tax Rate (%)',
    'Tax (EUR)',
    'Total (EUR)',
    'Paid Date',
    'Payment Reference',
  ];

  const rows = invoices.map((inv) => {
    const order = inv.order || {};
    const rem = inv.remittance || {};
    const itemsSummary = (inv.lineItems || [])
      .map((li) => `${li.description} (${li.quantity} x ${Number(li.unitPrice).toFixed(2)} = ${Number(li.amount).toFixed(2)})`)
      .join(' | ');
    return [
      inv.invoiceNumber,
      `PO-${inv.poId}`,
      inv.issuedAt || '',
      inv.dueDate || '',
      inv.effectiveStatus || inv.status,
      order.customerReference || '',
      order.siteAddress || '',
      order.plantName || '',
      Array.isArray(order.assignedSerials) ? order.assignedSerials.join('; ') : '',
      itemsSummary,
      Number(inv.subtotal || 0).toFixed(2),
      Number(inv.taxRate || 0).toFixed(2),
      Number(inv.taxAmount || 0).toFixed(2),
      Number(inv.total || 0).toFixed(2),
      rem.paidAt || '',
      rem.reference || '',
    ];
  });

  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

module.exports = {
  VALID_LINE_CATEGORIES,
  roundCurrency,
  formatInvoiceNumber,
  getEffectiveInvoiceStatus,
  buildDefaultLineItems,
  normalizeInvoiceRecord,
  normalizeLineItems,
  computeInvoiceTotals,
  toInvoiceDTO,
  issueInvoiceForOrder,
  updateInvoiceRecord,
  recordRemittanceForOrder,
  buildBillingWorkspace,
  buildLedgerCsv,
};
