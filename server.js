const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

app.use(express.json({ limit: '1mb' }));

// Confined local JSON database path
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'rentit-db.json');

if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database file path');
}

// --- Password & Session Helpers ---

function hashPassword(password, salt) {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), useSalt, 64).toString('hex');
  return { salt: useSalt, hash };
}

function verifyPassword(password, user) {
  if (!user || !user.passwordSalt || !user.passwordHash) return false;
  const computed = crypto.scryptSync(String(password), user.passwordSalt, 64);
  const stored = Buffer.from(user.passwordHash, 'hex');
  if (computed.length !== stored.length) return false;
  return crypto.timingSafeEqual(computed, stored);
}

// In-memory session store (Bearer tokens issued by POST /api/auth/login)
const sessions = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function createSession(username) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    username,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function getSessionUser(token) {
  const record = sessions.get(token);
  if (!record) return null;
  if (record.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  const user = db.users.find((u) => u.username === record.username);
  return user || null;
}

// --- Seed & JSON Persistence ---

function isoOffsetDays(daysFromToday) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

function computeDays(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 1;
}

function isValidIsoDate(val) {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === val;
}

function cleanText(val, maxLen = 160) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function buildSeedData() {
  const clerkPw = hashPassword('clerk1');
  const engPw = hashPassword('password');
  const clientPw = hashPassword('buildit');

  return {
    version: 2,
    counters: {
      reservation: 6,
      order: 7,
      invoice: 3,
      remittance: 2,
      extension: 2,
    },
    users: [
      {
        username: 'clerk1',
        displayName: 'Hannah Lind',
        title: 'Rental Clerk',
        company: 'RentIt Depot',
        roles: ['ROLE_CLERK'],
        passwordSalt: clerkPw.salt,
        passwordHash: clerkPw.hash,
      },
      {
        username: 'site-engineer',
        displayName: 'Marcus Berg',
        title: 'Site Engineer',
        company: 'BuildIt Construction',
        roles: ['ROLE_SITE_ENGINEER'],
        passwordSalt: engPw.salt,
        passwordHash: engPw.hash,
      },
      {
        username: 'buildit',
        displayName: 'BuildIt Procurement',
        title: 'Client Account',
        company: 'BuildIt Construction',
        roles: ['ROLE_SITE_ENGINEER'],
        passwordSalt: clientPw.salt,
        passwordHash: clientPw.hash,
      },
    ],
    plantEntries: [
      {
        id: 1,
        name: 'Mini excavator',
        category: 'Excavators',
        description: '1.5 Tonne compact mini excavator with rubber tracks',
        price: 150,
      },
      {
        id: 2,
        name: 'Mini excavator',
        category: 'Excavators',
        description: '3 Tonne mini excavator with hydraulic thumb',
        price: 200,
      },
      {
        id: 3,
        name: 'Midi excavator',
        category: 'Excavators',
        description: '5 Tonne midi excavator for trenching and drainage',
        price: 250,
      },
      {
        id: 4,
        name: 'Midi excavator',
        category: 'Excavators',
        description: '8 Tonne midi excavator with grading blade',
        price: 300,
      },
      {
        id: 5,
        name: 'Maxi excavator',
        category: 'Excavators',
        description: '15 Tonne heavy excavator for bulk earthmoving',
        price: 400,
      },
      {
        id: 6,
        name: 'D-Truck',
        category: 'Haulage',
        description: '15 Tonne articulated site dump truck',
        price: 300,
      },
    ],
    plantItems: [
      { id: 1, serialNumber: 'EXC-101', equipmentCondition: 'SERVICEABLE', plantInfoId: 1, location: 'IN_STORE' },
      { id: 2, serialNumber: 'EXC-102', equipmentCondition: 'SERVICEABLE', plantInfoId: 1, location: 'DISPATCHED' },
      { id: 3, serialNumber: 'EXC-201', equipmentCondition: 'SERVICEABLE', plantInfoId: 2, location: 'DISPATCHED' },
      { id: 4, serialNumber: 'EXC-202', equipmentCondition: 'SERVICEABLE', plantInfoId: 2, location: 'IN_STORE' },
      { id: 5, serialNumber: 'MID-301', equipmentCondition: 'SERVICEABLE', plantInfoId: 3, location: 'IN_STORE' },
      { id: 6, serialNumber: 'MID-401', equipmentCondition: 'SERVICEABLE', plantInfoId: 4, location: 'RETURNED' },
      { id: 7, serialNumber: 'MAX-501', equipmentCondition: 'SERVICEABLE', plantInfoId: 5, location: 'IN_STORE' },
      { id: 8, serialNumber: 'MAX-502', equipmentCondition: 'SERVICEABLE', plantInfoId: 5, location: 'DISPATCHED' },
      { id: 9, serialNumber: 'DMP-601', equipmentCondition: 'SERVICEABLE', plantInfoId: 6, location: 'IN_STORE' },
      { id: 10, serialNumber: 'DMP-602', equipmentCondition: 'SERVICEABLE', plantInfoId: 6, location: 'RETURNED' },
    ],
    reservations: [
      { id: 1, plantItemId: 2, startDate: isoOffsetDays(2), endDate: isoOffsetDays(8) },
      { id: 2, plantItemId: 6, startDate: isoOffsetDays(-6), endDate: isoOffsetDays(-1) },
      { id: 3, plantItemId: 3, startDate: isoOffsetDays(-2), endDate: isoOffsetDays(5) },
      { id: 4, plantItemId: 8, startDate: isoOffsetDays(-1), endDate: isoOffsetDays(6) },
      { id: 5, plantItemId: 10, startDate: isoOffsetDays(-12), endDate: isoOffsetDays(-7) },
    ],
    extensions: [
      {
        id: 1,
        oldEndDate: isoOffsetDays(3),
        endDate: isoOffsetDays(5),
        reason: 'Foundation trenching delayed due to heavy rain',
        requestedAt: isoOffsetDays(0),
      },
    ],
    invoices: [
      { id: 1, poId: 5, total: 1500, issuedAt: isoOffsetDays(-6), status: 'UNPAID' },
      { id: 2, poId: 6, total: 1000, issuedAt: isoOffsetDays(-14), status: 'PAID' },
    ],
    remittances: [
      {
        id: 1,
        poId: 6,
        amount: 1000,
        reference: 'TRF-2026-0819',
        description: 'Wire settlement for PO-6',
        paidAt: isoOffsetDays(-10),
      },
    ],
    purchaseOrders: [
      {
        id: 1,
        plantId: 1,
        rentalPeriod: { startDate: isoOffsetDays(2), endDate: isoOffsetDays(8) },
        status: 'PENDING',
        total: 900,
        createdby: 'site-engineer',
        customerReference: 'BLD-NORTH-42',
        siteAddress: '18 Harbor Way, North Yard Sector B',
        notes: 'Deliver before 07:30 with standard bucket',
        reservationIds: [1],
        extensionId: null,
        invoiceId: null,
        remittanceId: null,
        createdAt: isoOffsetDays(0),
        statusMessages: [],
      },
      {
        id: 2,
        plantId: 4,
        rentalPeriod: { startDate: isoOffsetDays(-6), endDate: isoOffsetDays(-1) },
        status: 'OPEN',
        total: 1500,
        createdby: 'site-engineer',
        customerReference: 'BLD-RING-11',
        siteAddress: '204 Ring Road Overpass, Tartu',
        notes: 'Unit returned to yard; awaiting final invoice',
        reservationIds: [2],
        extensionId: null,
        invoiceId: null,
        remittanceId: null,
        createdAt: isoOffsetDays(-7),
        statusMessages: [],
      },
      {
        id: 3,
        plantId: 2,
        rentalPeriod: { startDate: isoOffsetDays(-2), endDate: isoOffsetDays(5) },
        status: 'PENDING_EXTENSION',
        total: 1400,
        createdby: 'site-engineer',
        customerReference: 'BLD-CIVIC-07',
        siteAddress: '95 Industrial Park Ave, Plot 4',
        notes: 'Requested 2-day extension for utility backfill',
        reservationIds: [3],
        extensionId: 1,
        invoiceId: null,
        remittanceId: null,
        createdAt: isoOffsetDays(-4),
        statusMessages: [],
      },
      {
        id: 4,
        plantId: 5,
        rentalPeriod: { startDate: isoOffsetDays(-1), endDate: isoOffsetDays(6) },
        status: 'OPEN',
        total: 2800,
        createdby: 'buildit',
        customerReference: 'BLD-DOCK-19',
        siteAddress: 'Pier 6 Logistics Expansion',
        notes: 'Active bulk excavation phase',
        reservationIds: [4],
        extensionId: null,
        invoiceId: null,
        remittanceId: null,
        createdAt: isoOffsetDays(-3),
        statusMessages: [],
      },
      {
        id: 5,
        plantId: 6,
        rentalPeriod: { startDate: isoOffsetDays(-12), endDate: isoOffsetDays(-7) },
        status: 'INVOICED',
        total: 1500,
        createdby: 'site-engineer',
        customerReference: 'BLD-WEST-03',
        siteAddress: '7 West Quarry Access Road',
        notes: 'Invoice issued upon return inspection',
        reservationIds: [5],
        extensionId: null,
        invoiceId: 1,
        remittanceId: null,
        createdAt: isoOffsetDays(-14),
        statusMessages: [],
      },
      {
        id: 6,
        plantId: 3,
        rentalPeriod: { startDate: isoOffsetDays(-20), endDate: isoOffsetDays(-16) },
        status: 'CLOSED',
        total: 1000,
        createdby: 'site-engineer',
        customerReference: 'BLD-PARK-01',
        siteAddress: '44 Central Depot Extension',
        notes: 'Settled and archived',
        reservationIds: [],
        extensionId: null,
        invoiceId: 2,
        remittanceId: 1,
        createdAt: isoOffsetDays(-22),
        statusMessages: [],
      },
    ],
  };
}

function saveDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function loadDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (parsed && parsed.version === 2 && Array.isArray(parsed.purchaseOrders)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read existing data file, reseeding:', err.message);
  }
  const seeded = buildSeedData();
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf8');
  return seeded;
}

const db = loadDb();

// --- Auth Middleware ---

function extractUserFromRequest(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return getSessionUser(header.slice(7).trim());
  }
  if (header.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
      const sep = decoded.indexOf(':');
      if (sep === -1) return null;
      const username = decoded.slice(0, sep);
      const password = decoded.slice(sep + 1);
      const user = db.users.find((u) => u.username === username);
      if (!user || !verifyPassword(password, user)) return null;
      return user;
    } catch {
      return null;
    }
  }
  return null;
}

function sanitizeUser(user) {
  return {
    username: user.username,
    displayName: user.displayName,
    title: user.title,
    company: user.company,
    roles: user.roles,
  };
}

function requireAuth(req, res, next) {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = user;
  next();
}

function isClerk(user) {
  return Boolean(user && user.roles.includes('ROLE_CLERK'));
}

function requireClerk(req, res, next) {
  if (!isClerk(req.user)) {
    return res.status(403).json({ error: 'Clerk role required for this action' });
  }
  next();
}

function canAccessOrder(user, po) {
  if (isClerk(user)) return true;
  return po.createdby.toLowerCase() === user.username.toLowerCase();
}

// --- Domain Helpers ---

function datesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart <= bEnd && bStart <= aEnd;
}

function findAvailableItems(plantEntryId, startDate, endDate, ignoreReservationIds = []) {
  const ignoreSet = new Set(ignoreReservationIds);
  return db.plantItems.filter((item) => {
    if (item.plantInfoId !== plantEntryId) return false;
    const conflict = db.reservations.some(
      (r) =>
        !ignoreSet.has(r.id) &&
        r.plantItemId === item.id &&
        datesOverlap(r.startDate, r.endDate, startDate, endDate)
    );
    return !conflict;
  });
}

function toEntryDTO(entry, startDate, endDate) {
  if (!entry) return null;
  const totalUnits = db.plantItems.filter((i) => i.plantInfoId === entry.id).length;
  const availableUnits =
    startDate && endDate
      ? findAvailableItems(entry.id, startDate, endDate).length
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

function findActiveOrderForItem(itemId) {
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

function toItemDTO(item, user) {
  if (!item) return null;
  const entry = db.plantEntries.find((e) => e.id === item.plantInfoId);
  const location = item.location || 'IN_STORE';
  const links = [];

  if (isClerk(user)) {
    if (location === 'IN_STORE' || location === 'RETURNED') {
      links.push({
        rel: 'dispatch-Plants',
        href: `sales/plants/dispatch/${item.id}`,
        type: 'POST',
      });
    } else if (location === 'DISPATCHED') {
      links.push({
        rel: 'return-Plants',
        href: `sales/plants/return/${item.id}`,
        type: 'POST',
      });
    }
  }

  return {
    id: item.id,
    serialNumber: item.serialNumber,
    equipmentCondition: item.equipmentCondition,
    location,
    plantInfo: toEntryDTO(entry),
    currentOrder: findActiveOrderForItem(item.id),
    links,
  };
}

function toOrderDTO(po, user, includeDetails = false) {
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
    plant: toEntryDTO(entry),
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

function findAvailablePlantEntries(name, startDate, endDate) {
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
      return findAvailableItems(entry.id, startDate, endDate).length > 0;
    })
    .map((entry) => toEntryDTO(entry, startDate, endDate));
}

// --- Auth Endpoints ---

app.post('/api/auth/login', (req, res) => {
  const username = cleanText(req.body && req.body.username, 64).toLowerCase();
  const password = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';
  if (!username || !password) {
    return res.status(400).json({ error: 'Enter both username and password.' });
  }
  const user = db.users.find((u) => u.username.toLowerCase() === username);
  if (!user || !verifyPassword(password, user)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  const token = createSession(user.username);
  return res.json({ token, ...sanitizeUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    sessions.delete(header.slice(7).trim());
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json(sanitizeUser(req.user));
});

app.get('/api/authenticate', (req, res) => {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  return res.json(user.roles);
});

// --- Dashboard Endpoint ---

app.get('/api/dashboard', requireAuth, (req, res) => {
  const clerk = isClerk(req.user);
  const visibleOrders = db.purchaseOrders.filter((po) => canAccessOrder(req.user, po));

  const pendingApprovals = visibleOrders.filter((p) => p.status === 'PENDING');
  const pendingExtensions = visibleOrders.filter((p) => p.status === 'PENDING_EXTENSION');
  const activeOrders = visibleOrders.filter((p) => p.status === 'OPEN' || p.status === 'REJECT_EXTENSION');
  const invoicedOrders = visibleOrders.filter((p) => p.status === 'INVOICED');
  const closedOrders = visibleOrders.filter((p) => p.status === 'CLOSED');

  const readyToInvoice = activeOrders.filter((po) => {
    const items = po.reservationIds
      .map((rid) => db.reservations.find((r) => r.id === rid))
      .filter(Boolean)
      .map((r) => db.plantItems.find((i) => i.id === r.plantItemId))
      .filter(Boolean);
    return items.length > 0 && items.every((i) => i.location === 'RETURNED');
  });

  const totalUnits = db.plantItems.length;
  const dispatchedUnits = db.plantItems.filter((i) => i.location === 'DISPATCHED').length;
  const inStoreUnits = db.plantItems.filter((i) => i.location === 'IN_STORE').length;
  const returnedUnits = db.plantItems.filter((i) => i.location === 'RETURNED').length;
  const utilizationRate = totalUnits > 0 ? Math.round((dispatchedUnits / totalUnits) * 100) : 0;

  const activeValue = activeOrders.reduce((sum, po) => sum + po.total, 0);
  const invoicedValue = invoicedOrders.reduce((sum, po) => sum + po.total, 0);
  const collectedValue = closedOrders.reduce((sum, po) => sum + po.total, 0);
  const totalSpend = visibleOrders
    .filter((po) => po.status !== 'CLOSED' || po.remittanceId)
    .reduce((sum, po) => sum + po.total, 0);

  const fleetBreakdown = db.plantEntries.map((entry) => {
    const items = db.plantItems.filter((i) => i.plantInfoId === entry.id);
    return {
      id: entry.id,
      name: entry.name,
      description: entry.description,
      price: entry.price,
      total: items.length,
      inStore: items.filter((i) => i.location === 'IN_STORE').length,
      dispatched: items.filter((i) => i.location === 'DISPATCHED').length,
      returned: items.filter((i) => i.location === 'RETURNED').length,
    };
  });

  const actionQueue = [];
  if (clerk) {
    pendingApprovals.forEach((po) => {
      actionQueue.push({ kind: 'APPROVAL', priority: 1, order: toOrderDTO(po, req.user, true) });
    });
    pendingExtensions.forEach((po) => {
      actionQueue.push({ kind: 'EXTENSION', priority: 2, order: toOrderDTO(po, req.user, true) });
    });
    readyToInvoice.forEach((po) => {
      actionQueue.push({ kind: 'INVOICE', priority: 3, order: toOrderDTO(po, req.user, true) });
    });
  } else {
    invoicedOrders.forEach((po) => {
      actionQueue.push({ kind: 'PAYMENT', priority: 1, order: toOrderDTO(po, req.user, true) });
    });
    activeOrders.forEach((po) => {
      actionQueue.push({ kind: 'EXTEND', priority: 2, order: toOrderDTO(po, req.user, true) });
    });
  }

  const recentOrders = [...visibleOrders]
    .sort((a, b) => b.id - a.id)
    .slice(0, 6)
    .map((po) => toOrderDTO(po, req.user, false));

  res.json({
    role: clerk ? 'CLERK' : 'SITE_ENGINEER',
    metrics: clerk
      ? {
          pendingCount: pendingApprovals.length + pendingExtensions.length,
          pendingOrders: pendingApprovals.length,
          pendingExtensions: pendingExtensions.length,
          activeRentals: activeOrders.length,
          readyToInvoice: readyToInvoice.length,
          dispatchedUnits,
          inStoreUnits,
          returnedUnits,
          totalUnits,
          utilizationRate,
          activeValue,
          invoicedValue,
          collectedValue,
        }
      : {
          pendingRequests: pendingApprovals.length,
          activeRentals: activeOrders.length,
          openExtensions: pendingExtensions.length,
          awaitingPayment: invoicedOrders.length,
          invoicedValue,
          totalSpend,
          availableEquipment: inStoreUnits,
          totalUnits,
        },
    actionQueue,
    fleetBreakdown,
    recentOrders,
  });
});

// --- Sales API ---

app.get('/api/sales/plants', requireAuth, (req, res) => {
  const { name, startDate, endDate } = req.query;
  res.json(findAvailablePlantEntries(name, startDate, endDate));
});

app.get('/api/sales/plants/listing', requireAuth, (req, res) => {
  res.json(db.plantItems.map((item) => toItemDTO(item, req.user)));
});

app.post('/api/sales/plants/dispatch/:id', requireAuth, requireClerk, (req, res) => {
  const item = db.plantItems.find((i) => i.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: 'Plant item not found' });
  if (item.location === 'IN_STORE' || item.location === 'RETURNED' || !item.location) {
    item.location = 'DISPATCHED';
    saveDb();
  }
  res.json(toItemDTO(item, req.user));
});

app.post('/api/sales/plants/return/:id', requireAuth, requireClerk, (req, res) => {
  const item = db.plantItems.find((i) => i.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: 'Plant item not found' });
  if (item.location === 'DISPATCHED') {
    item.location = 'RETURNED';
    saveDb();
  }
  res.json(toItemDTO(item, req.user));
});

app.get('/api/sales/orders', requireAuth, (req, res) => {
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
  res.json(list.map((po) => toOrderDTO(po, req.user, false)));
});

app.get('/api/sales/orders/:id', requireAuth, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  if (!canAccessOrder(req.user, po)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  res.json(toOrderDTO(po, req.user, true));
});

app.post('/api/sales/orders', requireAuth, (req, res) => {
  const body = req.body || {};
  const plantId = Number(body.plant && (body.plant._id || body.plant.id));
  const startDate = body.rentalPeriod && body.rentalPeriod.startDate;
  const endDate = body.rentalPeriod && body.rentalPeriod.endDate;
  const customerReference = cleanText(body.customerReference, 80);
  const siteAddress = cleanText(body.siteAddress, 180);
  const notes = cleanText(body.notes, 300);

  if (!plantId || !isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
    return res.status(400).json({ error: 'Select a valid equipment model and rental dates.' });
  }
  if (endDate < startDate) {
    return res.status(400).json({ error: 'End date must be on or after the start date.' });
  }

  const entry = db.plantEntries.find((e) => e.id === plantId);
  if (!entry) return res.status(404).json({ error: 'Equipment model not found.' });

  const available = findAvailableItems(entry.id, startDate, endDate);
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
  saveDb();

  res.status(201).json(toOrderDTO(po, req.user, true));
});

app.post('/api/sales/orders/:id/accept', requireAuth, requireClerk, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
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
  saveDb();
  res.json(toOrderDTO(po, req.user, true));
});

app.delete('/api/sales/orders/:id/accept', requireAuth, requireClerk, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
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
  saveDb();
  res.json(toOrderDTO(po, req.user, true));
});

app.post('/api/sales/orders/:id/cancel', requireAuth, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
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
  saveDb();
  res.json(toOrderDTO(po, req.user, true));
});

app.post('/api/sales/orders/:id/extension', requireAuth, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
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
  saveDb();

  res.status(201).json(toOrderDTO(po, req.user, true));
});

app.post('/api/sales/orders/:id/extension/accept', requireAuth, requireClerk, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  if (po.status !== 'PENDING_EXTENSION') {
    return res.status(400).json({ error: 'Order has no pending extension' });
  }
  po.extensionId = null;
  po.status = 'OPEN';
  saveDb();
  res.json(toOrderDTO(po, req.user, true));
});

app.delete('/api/sales/orders/:id/extension/reject', requireAuth, requireClerk, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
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
  saveDb();
  res.json(toOrderDTO(po, req.user, true));
});

app.post('/api/sales/orders/:id/invoice', requireAuth, requireClerk, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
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
  saveDb();
  res.json(toOrderDTO(po, req.user, true));
});

app.post('/api/sales/orders/:id/remittance', requireAuth, (req, res) => {
  const po = db.purchaseOrders.find((p) => p.id === Number(req.params.id));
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
  saveDb();
  res.json(toOrderDTO(po, req.user, true));
});

// --- Inventory API (backward compatibility with InventoryRestController) ---

app.get('/api/inventory/plants', (req, res) => {
  const { name, startDate, endDate } = req.query;
  res.json(findAvailablePlantEntries(name, startDate, endDate));
});

app.get('/api/inventory/orders', requireAuth, (req, res) => {
  const orders = db.purchaseOrders
    .filter((po) => canAccessOrder(req.user, po))
    .map((po) => toOrderDTO(po, req.user, false));
  res.json(orders);
});

app.get('/api/inventory/:id', (req, res) => {
  const entry = db.plantEntries.find((e) => e.id === Number(req.params.id));
  if (!entry) return res.status(404).json({ error: 'Plant not found' });
  res.json(toEntryDTO(entry));
});

app.post('/api/inventory/createpo', requireAuth, (req, res) => {
  const { plantItemId, period } = req.body || {};
  const item = db.plantItems.find((i) => i.id === Number(plantItemId));
  if (!item || !period || !isValidIsoDate(period.startDate) || !isValidIsoDate(period.endDate)) {
    return res.status(400).json({ error: 'Plant NOT Found or invalid period' });
  }
  const entry = db.plantEntries.find((e) => e.id === item.plantInfoId);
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
  saveDb();
  res.status(201).json(toOrderDTO(po, req.user, true));
});

app.post('/api/inventory/orders/statusupdate', requireAuth, requireClerk, (req, res) => {
  const { entityId, state, message } = req.body || {};
  const po = db.purchaseOrders.find((p) => p.id === Number(entityId));
  if (!po) return res.status(404).json({ error: 'PO not found' });
  po.status = cleanText(state, 32);
  po.statusMessages.push({ entityId: po.id, state: po.status, message: cleanText(message, 200) });
  saveDb();
  res.status(202).json('ACCEPTED');
});

app.post('/api/inventory/orders/extension', requireAuth, (req, res) => {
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
  saveDb();
  res.status(201).json('CREATED');
});

app.post('/api/inventory/orders/invoice/remittance', requireAuth, (req, res) => {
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
  saveDb();
  res.status(202).json('ACCEPTED');
});

// --- Serve Built Vue Frontend ---

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`RentIt server listening on http://${HOST}:${PORT}`);
});
