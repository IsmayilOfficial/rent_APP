const { isoOffsetDays } = require('../utils/dates');
const { HttpError, cleanText, parsePositiveInt } = require('../utils/validation');
const { isClerk, canAccessOrder, toOrderDTO } = require('./domainService');
const { roundCurrency, getEffectiveInvoiceStatus } = require('./billingService');

const VALID_ACCOUNT_STATUSES = ['ACTIVE', 'ON_HOLD', 'INACTIVE'];
const VALID_SITE_STATUSES = ['ACTIVE', 'PLANNED', 'COMPLETED', 'ON_HOLD'];

function escapeCsvCell(value) {
  let str = String(value == null ? '' : value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildDefaultCustomers() {
  return [
    {
      id: 1,
      code: 'CUST-001',
      name: 'BuildIt Construction',
      status: 'ACTIVE',
      primaryContact: 'Marcus Berg',
      email: 'm.berg@buildit.ee',
      phone: '+372 555 0142',
      billingAddress: '18 Harbor Way, Tallinn 10111',
      taxId: 'EE101948271',
      paymentTermsDays: 14,
      creditLimit: 25000,
      ownerUsernames: ['site-engineer', 'buildit'],
      notes: 'Preferred commercial contractor. Consolidated monthly invoicing available upon request.',
      sites: [
        {
          id: 1,
          name: 'North Yard Sector B',
          referenceCode: 'BLD-NORTH-42',
          address: '18 Harbor Way, North Yard Sector B',
          contactName: 'Marcus Berg',
          contactPhone: '+372 555 0142',
          gateCode: '4821#',
          status: 'ACTIVE',
          notes: 'Deliver before 07:30 via east gate.',
        },
        {
          id: 2,
          name: 'Ring Road Overpass',
          referenceCode: 'BLD-RING-11',
          address: '204 Ring Road Overpass, Tartu',
          contactName: 'Kati Lepp',
          contactPhone: '+372 555 0188',
          gateCode: '7710',
          status: 'ACTIVE',
          notes: 'Hard-hat and high-vis mandatory on apron.',
        },
        {
          id: 3,
          name: 'Industrial Park Plot 4',
          referenceCode: 'BLD-CIVIC-07',
          address: '95 Industrial Park Ave, Plot 4',
          contactName: 'Marcus Berg',
          contactPhone: '+372 555 0142',
          gateCode: '1204#',
          status: 'ACTIVE',
          notes: 'Utility backfill corridor behind main warehouse.',
        },
        {
          id: 4,
          name: 'Pier 6 Logistics Expansion',
          referenceCode: 'BLD-DOCK-19',
          address: 'Pier 6 Logistics Expansion',
          contactName: 'Sander Kask',
          contactPhone: '+372 555 0219',
          gateCode: 'PASS-06',
          status: 'ACTIVE',
          notes: 'Port security pass required for low-loader entry.',
        },
        {
          id: 5,
          name: 'West Quarry Access',
          referenceCode: 'BLD-WEST-03',
          address: '7 West Quarry Access Road',
          contactName: 'Marcus Berg',
          contactPhone: '+372 555 0142',
          gateCode: 'QRY-3',
          status: 'COMPLETED',
          notes: 'Phase 1 drainage completed; unit returned.',
        },
        {
          id: 6,
          name: 'Central Depot Extension',
          referenceCode: 'BLD-PARK-01',
          address: '44 Central Depot Extension',
          contactName: 'BuildIt Procurement',
          contactPhone: '+372 555 0105',
          gateCode: '',
          status: 'COMPLETED',
          notes: 'Account settled and site closed.',
        },
      ],
      createdAt: isoOffsetDays(-60),
      updatedAt: isoOffsetDays(-4),
    },
    {
      id: 2,
      code: 'CUST-002',
      name: 'Nordic Civil Works',
      status: 'ACTIVE',
      primaryContact: 'Liisa Tamm',
      email: 'dispatch@nordiccivil.ee',
      phone: '+372 555 0390',
      billingAddress: '12 Parnu mnt, Tallinn 10148',
      taxId: 'EE102445912',
      paymentTermsDays: 30,
      creditLimit: 40000,
      ownerUsernames: [],
      notes: 'Framework agreement for earthmoving and compaction fleet rentals.',
      sites: [
        {
          id: 7,
          name: 'Emajogi Bridge Approach',
          referenceCode: 'NCW-BRIDGE-08',
          address: 'Emajogi Riverfront, Sector 2',
          contactName: 'Liisa Tamm',
          contactPhone: '+372 555 0390',
          gateCode: '9002',
          status: 'ACTIVE',
          notes: 'Night deliveries require 24h prior notice.',
        },
        {
          id: 8,
          name: 'Muuga Cargo Apron',
          referenceCode: 'NCW-PORT-14',
          address: 'Muuga Harbor Road 14',
          contactName: 'Tonu Saar',
          contactPhone: '+372 555 0411',
          gateCode: 'BAY-4',
          status: 'PLANNED',
          notes: 'Site mobilization scheduled next month.',
        },
      ],
      createdAt: isoOffsetDays(-45),
      updatedAt: isoOffsetDays(-8),
    },
    {
      id: 3,
      code: 'CUST-003',
      name: 'Baltic Roadway AS',
      status: 'ON_HOLD',
      primaryContact: 'Andres Sepp',
      email: 'ap@balticroadway.ee',
      phone: '+372 555 0522',
      billingAddress: '88 Vabaduse pst, Tallinn 11620',
      taxId: 'EE100834129',
      paymentTermsDays: 14,
      creditLimit: 10000,
      ownerUsernames: [],
      notes: 'Account temporarily on hold pending updated liability insurance certificate.',
      sites: [
        {
          id: 9,
          name: 'Narva Highway Resurfacing',
          referenceCode: 'BRW-HIGHWAY-02',
          address: 'KM 42 Narva Maantee',
          contactName: 'Andres Sepp',
          contactPhone: '+372 555 0522',
          gateCode: '',
          status: 'ON_HOLD',
          notes: 'Confirm certificate renewal before next dispatch.',
        },
      ],
      createdAt: isoOffsetDays(-30),
      updatedAt: isoOffsetDays(-2),
    },
  ];
}

function formatCustomerCode(id) {
  return `CUST-${String(id).padStart(3, '0')}`;
}

function normalizeCustomerStore(db) {
  let migrated = false;
  if (!db.counters) {
    db.counters = {};
    migrated = true;
  }

  if (!Array.isArray(db.customers)) {
    db.customers = buildDefaultCustomers();
    db.counters.customer = 4;
    db.counters.site = 10;
    return true;
  }

  if (typeof db.counters.customer !== 'number') {
    const maxCustId = db.customers.reduce((m, c) => Math.max(m, Number(c.id) || 0), 0);
    db.counters.customer = maxCustId + 1;
    migrated = true;
  }

  let maxSiteId = 0;
  db.customers.forEach((cust) => {
    if (!cust.code) {
      cust.code = formatCustomerCode(cust.id);
      migrated = true;
    }
    if (!VALID_ACCOUNT_STATUSES.includes(cust.status)) {
      cust.status = 'ACTIVE';
      migrated = true;
    }
    if (!Array.isArray(cust.ownerUsernames)) {
      cust.ownerUsernames = [];
      migrated = true;
    }
    if (!Array.isArray(cust.sites)) {
      cust.sites = [];
      migrated = true;
    }
    cust.sites.forEach((site) => {
      maxSiteId = Math.max(maxSiteId, Number(site.id) || 0);
      if (!VALID_SITE_STATUSES.includes(site.status)) {
        site.status = 'ACTIVE';
        migrated = true;
      }
    });
  });

  if (typeof db.counters.site !== 'number' || db.counters.site <= maxSiteId) {
    db.counters.site = maxSiteId + 1;
    migrated = true;
  }

  return migrated;
}

function canAccessCustomer(user, customer) {
  if (!user || !customer) return false;
  if (isClerk(user)) return true;
  const owners = Array.isArray(customer.ownerUsernames) ? customer.ownerUsernames : [];
  return owners.includes(user.username);
}

function findOrdersForCustomer(customer, db, user) {
  const siteRefs = new Set(
    (customer.sites || [])
      .map((s) => String(s.referenceCode || '').trim().toUpperCase())
      .filter(Boolean)
  );
  const owners = new Set(customer.ownerUsernames || []);

  return (db.purchaseOrders || []).filter((po) => {
    if (!canAccessOrder(user, po)) return false;
    const poRef = String(po.customerReference || '').trim().toUpperCase();
    if (poRef && siteRefs.has(poRef)) return true;
    if (owners.has(po.createdby)) return true;
    return false;
  });
}

function buildCustomerDTO(customer, db, user, includeRelations = false) {
  const matchingOrders = findOrdersForCustomer(customer, db, user);
  const orderIds = new Set(matchingOrders.map((o) => o.id));
  const matchingInvoices = (db.invoices || []).filter((inv) => orderIds.has(inv.poId));

  let activeOrdersCount = 0;
  let activeRentalsCount = 0;
  let activeRentalsTotal = 0;
  let totalOrderedValue = 0;
  let lastOrderDate = '';

  const siteOrderCounts = {};
  const siteActiveCounts = {};
  const activeOrders = [];
  const todayIso = isoOffsetDays(0);
  const todayMs = Date.parse(todayIso);

  matchingOrders.forEach((po) => {
    const isActiveOrder = ['PENDING', 'OPEN', 'PENDING_EXTENSION', 'REJECT_EXTENSION'].includes(po.status);
    const isActiveRental = ['OPEN', 'PENDING_EXTENSION', 'REJECT_EXTENSION'].includes(po.status);
    if (isActiveOrder) {
      activeOrdersCount += 1;
    }
    if (isActiveRental) {
      activeRentalsCount += 1;
      activeRentalsTotal += Number(po.total || 0);
      activeOrders.push(po);
    }
    if (po.status !== 'REJECTED') {
      totalOrderedValue += Number(po.total || 0);
    }
    if (po.createdAt && (!lastOrderDate || po.createdAt > lastOrderDate)) {
      lastOrderDate = po.createdAt;
    }
    const refKey = String(po.customerReference || '').trim().toUpperCase();
    if (refKey) {
      siteOrderCounts[refKey] = (siteOrderCounts[refKey] || 0) + 1;
      if (isActiveRental) {
        siteActiveCounts[refKey] = (siteActiveCounts[refKey] || 0) + 1;
      }
    }
  });

  let collectedTotal = 0;
  let outstandingTotal = 0;
  let overdueTotal = 0;
  let unpaidInvoicesCount = 0;
  let overdueInvoicesCount = 0;

  const invoiceSummaries = matchingInvoices
    .map((inv) => {
      const effectiveStatus = getEffectiveInvoiceStatus(inv);
      const total = roundCurrency(inv.total || 0);
      if (effectiveStatus === 'PAID') {
        collectedTotal += total;
      } else if (effectiveStatus === 'OVERDUE') {
        outstandingTotal += total;
        overdueTotal += total;
        overdueInvoicesCount += 1;
      } else if (effectiveStatus === 'UNPAID') {
        outstandingTotal += total;
        unpaidInvoicesCount += 1;
      }
      const order = matchingOrders.find((o) => o.id === inv.poId) || null;
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        poId: inv.poId,
        customerReference: order ? order.customerReference : '',
        issuedAt: inv.issuedAt,
        dueDate: inv.dueDate,
        total,
        effectiveStatus,
      };
    })
    .sort((a, b) => b.id - a.id);

  // Open unbilled orders also count toward committed credit exposure
  const openUnbilledValue = matchingOrders
    .filter((po) => ['PENDING', 'OPEN', 'PENDING_EXTENSION', 'REJECT_EXTENSION'].includes(po.status) && !po.invoiceId)
    .reduce((sum, po) => sum + Number(po.total || 0), 0);

  const creditLimit = roundCurrency(customer.creditLimit || 0);
  const creditUsed = roundCurrency(outstandingTotal + openUnbilledValue);
  const creditAvailable = roundCurrency(Math.max(0, creditLimit - creditUsed));
  const creditUtilizationPct = creditLimit > 0 ? Math.min(100, Math.round((creditUsed / creditLimit) * 100)) : 0;

  const sites = (customer.sites || []).map((s) => {
    const refKey = String(s.referenceCode || '').trim().toUpperCase();
    return {
      ...s,
      customerId: customer.id,
      customerName: customer.name,
      customerCode: customer.code,
      orderCount: refKey ? siteOrderCounts[refKey] || 0 : 0,
      activeOrderCount: refKey ? siteActiveCounts[refKey] || 0 : 0,
    };
  });

  const activeSitesCount = sites.filter((s) => s.status === 'ACTIVE').length;

  const dto = {
    id: customer.id,
    code: customer.code,
    name: customer.name,
    status: customer.status,
    primaryContact: customer.primaryContact || '',
    email: customer.email || '',
    phone: customer.phone || '',
    billingAddress: customer.billingAddress || '',
    taxId: customer.taxId || '',
    paymentTermsDays: Number(customer.paymentTermsDays) || 14,
    creditLimit,
    creditUsed,
    creditAvailable,
    creditUtilizationPct,
    notes: customer.notes || '',
    ownerUsernames: Array.isArray(customer.ownerUsernames) ? [...customer.ownerUsernames] : [],
    sitesCount: sites.length,
    activeSitesCount,
    totalOrdersCount: matchingOrders.length,
    activeOrdersCount,
    activeRentalsCount,
    activeRentalsTotal: roundCurrency(activeRentalsTotal),
    totalOrderedValue: roundCurrency(totalOrderedValue),
    collectedTotal: roundCurrency(collectedTotal),
    outstandingTotal: roundCurrency(outstandingTotal),
    overdueTotal: roundCurrency(overdueTotal),
    unpaidInvoicesCount,
    overdueInvoicesCount,
    lastOrderDate: lastOrderDate || '',
    createdAt: customer.createdAt || '',
    updatedAt: customer.updatedAt || '',
    sites,
  };

  if (includeRelations) {
    dto.orders = matchingOrders
      .slice()
      .sort((a, b) => b.id - a.id)
      .map((po) => toOrderDTO(db, po));
    dto.activeRentals = activeOrders
      .slice()
      .sort((a, b) => String(a.rentalPeriod.endDate || '').localeCompare(String(b.rentalPeriod.endDate || '')))
      .map((po) => {
        const orderDto = toOrderDTO(db, po);
        const endMs = Date.parse(po.rentalPeriod && po.rentalPeriod.endDate ? po.rentalPeriod.endDate : todayIso);
        const daysRemaining = Number.isFinite(endMs) && Number.isFinite(todayMs)
          ? Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24))
          : 0;
        const entry = (db.plantCatalog || []).find((p) => p.id === po.plantId);
        return {
          ...orderDto,
          dailyRate: entry ? roundCurrency(entry.price || 0) : 0,
          daysRemaining,
          isPastDue: daysRemaining < 0,
        };
      });
    dto.invoices = invoiceSummaries;
  }

  return dto;
}

function buildCustomersWorkspace(db, user, query = {}) {
  const statusFilter = cleanText(query.status || 'ALL', 24).toUpperCase();
  const q = cleanText(query.q || '', 120).toLowerCase();

  const accessibleCustomers = (db.customers || [])
    .filter((cust) => canAccessCustomer(user, cust))
    .map((cust) => buildCustomerDTO(cust, db, user, false))
    .sort((a, b) => a.name.localeCompare(b.name));

  const summary = {
    totalCustomers: accessibleCustomers.length,
    activeCustomers: accessibleCustomers.filter((c) => c.status === 'ACTIVE').length,
    onHoldCustomers: accessibleCustomers.filter((c) => c.status === 'ON_HOLD').length,
    inactiveCustomers: accessibleCustomers.filter((c) => c.status === 'INACTIVE').length,
    totalSites: accessibleCustomers.reduce((sum, c) => sum + c.sitesCount, 0),
    activeSites: accessibleCustomers.reduce((sum, c) => sum + c.activeSitesCount, 0),
    totalCreditLimit: roundCurrency(accessibleCustomers.reduce((sum, c) => sum + c.creditLimit, 0)),
    totalOutstanding: roundCurrency(accessibleCustomers.reduce((sum, c) => sum + c.outstandingTotal, 0)),
    totalCollected: roundCurrency(accessibleCustomers.reduce((sum, c) => sum + c.collectedTotal, 0)),
  };

  const filteredCustomers = accessibleCustomers.filter((cust) => {
    if (statusFilter && statusFilter !== 'ALL' && cust.status !== statusFilter) {
      return false;
    }
    if (!q) return true;
    const siteMatch = (cust.sites || []).some((s) =>
      [s.name, s.referenceCode, s.address, s.contactName].some((f) =>
        String(f || '').toLowerCase().includes(q)
      )
    );
    return (
      siteMatch ||
      [cust.code, cust.name, cust.primaryContact, cust.email, cust.phone, cust.billingAddress, cust.taxId].some((f) =>
        String(f || '').toLowerCase().includes(q)
      )
    );
  });

  const sites = filteredCustomers
    .reduce((acc, cust) => acc.concat(cust.sites || []), [])
    .filter((site) => {
      if (!q) return true;
      return [
        site.name,
        site.referenceCode,
        site.address,
        site.contactName,
        site.customerName,
        site.customerCode,
      ].some((f) => String(f || '').toLowerCase().includes(q));
    })
    .sort((a, b) => a.customerName.localeCompare(b.customerName) || a.name.localeCompare(b.name));

  return {
    summary,
    customers: filteredCustomers,
    sites,
  };
}

function getCustomerDetail(db, user, customerId) {
  const cust = (db.customers || []).find((c) => c.id === customerId);
  if (!cust) {
    throw new HttpError(404, 'Customer account not found.');
  }
  if (!canAccessCustomer(user, cust)) {
    throw new HttpError(403, 'You do not have access to this customer account.');
  }
  return buildCustomerDTO(cust, db, user, true);
}

function sanitizeEmail(raw) {
  const email = cleanText(raw, 120);
  if (!email) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return email;
}

function parseNonNegativeMoney(raw, label, fallback = 0) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 10000000) {
    throw new HttpError(400, `Enter a valid ${label}.`);
  }
  return roundCurrency(num);
}

function parseTermsDays(raw, fallback = 14) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0 || num > 180) {
    throw new HttpError(400, 'Payment terms must be between 0 and 180 days.');
  }
  return num;
}

function createCustomer(db, body = {}) {
  const name = cleanText(body.name, 120);
  if (!name) throw new HttpError(400, 'Customer name is required.');

  const status = cleanText(body.status || 'ACTIVE', 24).toUpperCase();
  if (!VALID_ACCOUNT_STATUSES.includes(status)) {
    throw new HttpError(400, 'Invalid account status.');
  }

  if (!db.counters) db.counters = {};
  const id = Number(db.counters.customer) || ((db.customers || []).reduce((m, c) => Math.max(m, c.id || 0), 0) + 1);
  db.counters.customer = id + 1;

  const today = isoOffsetDays(0);
  const customer = {
    id,
    code: formatCustomerCode(id),
    name,
    status,
    primaryContact: cleanText(body.primaryContact, 100),
    email: sanitizeEmail(body.email),
    phone: cleanText(body.phone, 40),
    billingAddress: cleanText(body.billingAddress, 200),
    taxId: cleanText(body.taxId, 40),
    paymentTermsDays: parseTermsDays(body.paymentTermsDays, 14),
    creditLimit: parseNonNegativeMoney(body.creditLimit, 'credit limit', 15000),
    ownerUsernames: [],
    notes: cleanText(body.notes, 400),
    sites: [],
    createdAt: today,
    updatedAt: today,
  };

  if (!Array.isArray(db.customers)) db.customers = [];
  db.customers.push(customer);
  return customer;
}

function updateCustomer(db, customerId, body = {}) {
  const cust = (db.customers || []).find((c) => c.id === customerId);
  if (!cust) throw new HttpError(404, 'Customer account not found.');

  if (body.name !== undefined) {
    const name = cleanText(body.name, 120);
    if (!name) throw new HttpError(400, 'Customer name cannot be empty.');
    cust.name = name;
  }
  if (body.status !== undefined) {
    const status = cleanText(body.status, 24).toUpperCase();
    if (!VALID_ACCOUNT_STATUSES.includes(status)) {
      throw new HttpError(400, 'Invalid account status.');
    }
    cust.status = status;
  }
  if (body.primaryContact !== undefined) cust.primaryContact = cleanText(body.primaryContact, 100);
  if (body.email !== undefined) cust.email = sanitizeEmail(body.email);
  if (body.phone !== undefined) cust.phone = cleanText(body.phone, 40);
  if (body.billingAddress !== undefined) cust.billingAddress = cleanText(body.billingAddress, 200);
  if (body.taxId !== undefined) cust.taxId = cleanText(body.taxId, 40);
  if (body.paymentTermsDays !== undefined) cust.paymentTermsDays = parseTermsDays(body.paymentTermsDays, cust.paymentTermsDays);
  if (body.creditLimit !== undefined) cust.creditLimit = parseNonNegativeMoney(body.creditLimit, 'credit limit', cust.creditLimit);
  if (body.notes !== undefined) cust.notes = cleanText(body.notes, 400);

  cust.updatedAt = isoOffsetDays(0);
  return cust;
}

function addJobSite(db, customerId, body = {}) {
  const cust = (db.customers || []).find((c) => c.id === customerId);
  if (!cust) throw new HttpError(404, 'Customer account not found.');

  const name = cleanText(body.name, 120);
  if (!name) throw new HttpError(400, 'Job site name is required.');
  const referenceCode = cleanText(body.referenceCode, 40).toUpperCase();
  if (!referenceCode) throw new HttpError(400, 'Site reference code is required.');

  const duplicate = (cust.sites || []).some(
    (s) => String(s.referenceCode || '').toUpperCase() === referenceCode
  );
  if (duplicate) {
    throw new HttpError(409, `Site code "${referenceCode}" already exists on this account.`);
  }

  const status = cleanText(body.status || 'ACTIVE', 24).toUpperCase();
  if (!VALID_SITE_STATUSES.includes(status)) {
    throw new HttpError(400, 'Invalid job site status.');
  }

  if (!db.counters) db.counters = {};
  const nextSiteId = Number(db.counters.site) || 1;
  db.counters.site = nextSiteId + 1;

  const site = {
    id: nextSiteId,
    name,
    referenceCode,
    address: cleanText(body.address, 200),
    contactName: cleanText(body.contactName, 100),
    contactPhone: cleanText(body.contactPhone, 40),
    gateCode: cleanText(body.gateCode, 40),
    status,
    notes: cleanText(body.notes, 300),
  };

  if (!Array.isArray(cust.sites)) cust.sites = [];
  cust.sites.push(site);
  cust.updatedAt = isoOffsetDays(0);
  return { customer: cust, site };
}

function updateJobSite(db, customerId, siteIdRaw, body = {}) {
  const siteId = parsePositiveInt(siteIdRaw, 'site id');
  const cust = (db.customers || []).find((c) => c.id === customerId);
  if (!cust) throw new HttpError(404, 'Customer account not found.');

  const site = (cust.sites || []).find((s) => s.id === siteId);
  if (!site) throw new HttpError(404, 'Job site not found.');

  if (body.name !== undefined) {
    const name = cleanText(body.name, 120);
    if (!name) throw new HttpError(400, 'Job site name cannot be empty.');
    site.name = name;
  }
  if (body.referenceCode !== undefined) {
    const referenceCode = cleanText(body.referenceCode, 40).toUpperCase();
    if (!referenceCode) throw new HttpError(400, 'Site reference code cannot be empty.');
    const duplicate = (cust.sites || []).some(
      (s) => s.id !== siteId && String(s.referenceCode || '').toUpperCase() === referenceCode
    );
    if (duplicate) {
      throw new HttpError(409, `Site code "${referenceCode}" already exists on this account.`);
    }
    site.referenceCode = referenceCode;
  }
  if (body.status !== undefined) {
    const status = cleanText(body.status, 24).toUpperCase();
    if (!VALID_SITE_STATUSES.includes(status)) {
      throw new HttpError(400, 'Invalid job site status.');
    }
    site.status = status;
  }
  if (body.address !== undefined) site.address = cleanText(body.address, 200);
  if (body.contactName !== undefined) site.contactName = cleanText(body.contactName, 100);
  if (body.contactPhone !== undefined) site.contactPhone = cleanText(body.contactPhone, 40);
  if (body.gateCode !== undefined) site.gateCode = cleanText(body.gateCode, 40);
  if (body.notes !== undefined) site.notes = cleanText(body.notes, 300);

  cust.updatedAt = isoOffsetDays(0);
  return { customer: cust, site };
}

function removeJobSite(db, customerId, siteIdRaw) {
  const siteId = parsePositiveInt(siteIdRaw, 'site id');
  const cust = (db.customers || []).find((c) => c.id === customerId);
  if (!cust) throw new HttpError(404, 'Customer account not found.');

  const idx = (cust.sites || []).findIndex((s) => s.id === siteId);
  if (idx === -1) throw new HttpError(404, 'Job site not found.');

  const [removed] = cust.sites.splice(idx, 1);
  cust.updatedAt = isoOffsetDays(0);
  return { customer: cust, removed };
}

function buildCustomersCsv(customers) {
  const headers = [
    'Account Code',
    'Company Name',
    'Status',
    'Primary Contact',
    'Email',
    'Phone',
    'Tax ID',
    'Payment Terms (Days)',
    'Credit Limit (EUR)',
    'Credit Used (EUR)',
    'Outstanding (EUR)',
    'Collected (EUR)',
    'Active Sites',
    'Total Sites',
    'Total Orders',
  ];
  const rows = (customers || []).map((c) => [
    c.code,
    c.name,
    c.status,
    c.primaryContact,
    c.email,
    c.phone,
    c.taxId,
    c.paymentTermsDays,
    Number(c.creditLimit || 0).toFixed(2),
    Number(c.creditUsed || 0).toFixed(2),
    Number(c.outstandingTotal || 0).toFixed(2),
    Number(c.collectedTotal || 0).toFixed(2),
    c.activeSitesCount,
    c.sitesCount,
    c.totalOrdersCount,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

function buildSitesCsv(sites) {
  const headers = [
    'Account Code',
    'Customer Name',
    'Site Code',
    'Site Name',
    'Status',
    'Address',
    'Site Contact',
    'Site Phone',
    'Gate Code',
    'Linked Orders',
  ];
  const rows = (sites || []).map((s) => [
    s.customerCode,
    s.customerName,
    s.referenceCode,
    s.name,
    s.status,
    s.address,
    s.contactName,
    s.contactPhone,
    s.gateCode,
    s.orderCount,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

function buildCustomersJson(workspace) {
  return {
    exportedAt: new Date().toISOString(),
    currency: 'EUR',
    summary: workspace.summary,
    customers: workspace.customers,
    sites: workspace.sites,
  };
}

module.exports = {
  VALID_ACCOUNT_STATUSES,
  VALID_SITE_STATUSES,
  buildDefaultCustomers,
  normalizeCustomerStore,
  canAccessCustomer,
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
};
