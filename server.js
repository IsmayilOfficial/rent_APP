const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Confined local JSON database path
const DATA_DIR = process.env.RENTIT_DATA_DIR
  ? path.resolve(process.env.RENTIT_DATA_DIR)
  : path.resolve(__dirname, 'data');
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

// Persistent session store (token hashes stored in data/rentit-db.json so logins survive refresh/restart)
const SESSION_COOKIE = 'rentit_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function parseCookies(header) {
  const cookies = {};
  if (!header || typeof header !== 'string') return cookies;
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  });
  return cookies;
}

function isSecureRequest(req) {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function setSessionCookie(req, res, token) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAge}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function pruneExpiredSessions() {
  if (!Array.isArray(db.sessions)) {
    db.sessions = [];
    return;
  }
  const now = Date.now();
  db.sessions = db.sessions.filter((s) => s && s.tokenHash && s.username && s.expiresAt > now);
}

function createSession(username) {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({
    tokenHash: hashSessionToken(token),
    username,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  saveDb();
  return token;
}

function deleteSession(token) {
  if (!token || !Array.isArray(db.sessions)) return;
  const targetHash = hashSessionToken(token);
  const before = db.sessions.length;
  db.sessions = db.sessions.filter((s) => s.tokenHash !== targetHash);
  if (db.sessions.length !== before) {
    saveDb();
  }
}

function getSessionUser(token) {
  if (!token || !Array.isArray(db.sessions)) return null;
  const targetHash = hashSessionToken(token);
  const record = db.sessions.find((s) => s.tokenHash === targetHash);
  if (!record) return null;
  if (record.expiresAt < Date.now()) {
    deleteSession(token);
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
      maintenance: 6,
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
      { id: 1, serialNumber: 'EXC-101', equipmentCondition: 'SERVICEABLE', plantInfoId: 1, location: 'IN_STORE', meterHours: 740 },
      { id: 2, serialNumber: 'EXC-102', equipmentCondition: 'SERVICEABLE', plantInfoId: 1, location: 'DISPATCHED', meterHours: 980 },
      { id: 3, serialNumber: 'EXC-201', equipmentCondition: 'SERVICEABLE', plantInfoId: 2, location: 'DISPATCHED', meterHours: 1120 },
      { id: 4, serialNumber: 'EXC-202', equipmentCondition: 'SERVICEABLE', plantInfoId: 2, location: 'IN_STORE', meterHours: 890 },
      { id: 5, serialNumber: 'MID-301', equipmentCondition: 'SERVICEABLE', plantInfoId: 3, location: 'IN_STORE', meterHours: 615 },
      { id: 6, serialNumber: 'MID-401', equipmentCondition: 'NEEDS_INSPECTION', plantInfoId: 4, location: 'RETURNED', meterHours: 1480 },
      { id: 7, serialNumber: 'MAX-501', equipmentCondition: 'IN_MAINTENANCE', plantInfoId: 5, location: 'IN_STORE', meterHours: 2510 },
      { id: 8, serialNumber: 'MAX-502', equipmentCondition: 'SERVICEABLE', plantInfoId: 5, location: 'DISPATCHED', meterHours: 2190 },
      { id: 9, serialNumber: 'DMP-601', equipmentCondition: 'SERVICEABLE', plantInfoId: 6, location: 'IN_STORE', meterHours: 1620 },
      { id: 10, serialNumber: 'DMP-602', equipmentCondition: 'SERVICEABLE', plantInfoId: 6, location: 'RETURNED', meterHours: 1940 },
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
    maintenanceLogs: buildDefaultMaintenanceLogs(),
  };
}

function buildDefaultMaintenanceLogs() {
  return [
    {
      id: 1,
      plantItemId: 6,
      type: 'INSPECTION',
      title: 'Post-hire safety & hydraulic inspection',
      conditionAfter: 'NEEDS_INSPECTION',
      status: 'OPEN',
      performedAt: isoOffsetDays(0),
      blockStartDate: '',
      blockEndDate: '',
      meterHours: 1480,
      cost: 0,
      technician: 'Erik Tamm',
      checklist: [
        { item: 'Hydraulic hoses & couplings', result: 'FLAG' },
        { item: 'Tracks / tires & undercarriage', result: 'PASS' },
        { item: 'Engine fluids, filters & coolant', result: 'PASS' },
        { item: 'Safety interlocks, lights & beacon', result: 'PASS' },
        { item: 'Bucket, pins & structural frame', result: 'PASS' },
      ],
      notes: 'Minor hydraulic weeping noticed at quick-coupler on return from PO-2. Hold pending seal check.',
      createdBy: 'clerk1',
      createdAt: isoOffsetDays(0),
      resolvedAt: null,
    },
    {
      id: 2,
      plantItemId: 7,
      type: 'PREVENTIVE_SERVICE',
      title: '500-hour undercarriage & hydraulic service',
      conditionAfter: 'IN_MAINTENANCE',
      status: 'SCHEDULED',
      performedAt: isoOffsetDays(0),
      blockStartDate: isoOffsetDays(0),
      blockEndDate: isoOffsetDays(2),
      meterHours: 2510,
      cost: 420,
      technician: 'Kaur Poder',
      checklist: [
        { item: 'Hydraulic hoses & couplings', result: 'PASS' },
        { item: 'Tracks / tires & undercarriage', result: 'PASS' },
        { item: 'Engine fluids, filters & coolant', result: 'FLAG' },
        { item: 'Safety interlocks, lights & beacon', result: 'PASS' },
        { item: 'Bucket, pins & structural frame', result: 'PASS' },
      ],
      notes: 'Scheduled workshop bay service: engine oil, hydraulic return filter, and track tension calibration.',
      createdBy: 'clerk1',
      createdAt: isoOffsetDays(-1),
      resolvedAt: null,
    },
    {
      id: 3,
      plantItemId: 4,
      type: 'INSPECTION',
      title: 'Yard safety & boom pin inspection',
      conditionAfter: 'SERVICEABLE',
      status: 'COMPLETED',
      performedAt: isoOffsetDays(-8),
      blockStartDate: '',
      blockEndDate: '',
      meterHours: 890,
      cost: 95,
      technician: 'Erik Tamm',
      checklist: [
        { item: 'Hydraulic hoses & couplings', result: 'PASS' },
        { item: 'Tracks / tires & undercarriage', result: 'PASS' },
        { item: 'Engine fluids, filters & coolant', result: 'PASS' },
        { item: 'Safety interlocks, lights & beacon', result: 'PASS' },
        { item: 'Bucket, pins & structural frame', result: 'PASS' },
      ],
      notes: 'All structural pins greased and cleared for upcoming dispatch.',
      createdBy: 'clerk1',
      createdAt: isoOffsetDays(-8),
      resolvedAt: isoOffsetDays(-8),
    },
    {
      id: 4,
      plantItemId: 10,
      type: 'REPAIR',
      title: 'Tail-gate latch replacement & brake check',
      conditionAfter: 'SERVICEABLE',
      status: 'COMPLETED',
      performedAt: isoOffsetDays(-6),
      blockStartDate: isoOffsetDays(-6),
      blockEndDate: isoOffsetDays(-5),
      meterHours: 1940,
      cost: 310,
      technician: 'Kaur Poder',
      checklist: [
        { item: 'Hydraulic hoses & couplings', result: 'PASS' },
        { item: 'Tracks / tires & undercarriage', result: 'PASS' },
        { item: 'Engine fluids, filters & coolant', result: 'PASS' },
        { item: 'Safety interlocks, lights & beacon', result: 'PASS' },
        { item: 'Bucket, pins & structural frame', result: 'PASS' },
      ],
      notes: 'Replaced rear tailgate locking pin following quarry haulage on PO-5.',
      createdBy: 'clerk1',
      createdAt: isoOffsetDays(-6),
      resolvedAt: isoOffsetDays(-5),
    },
    {
      id: 5,
      plantItemId: 3,
      type: 'INSPECTION',
      title: 'Pre-dispatch safety & track check',
      conditionAfter: 'SERVICEABLE',
      status: 'COMPLETED',
      performedAt: isoOffsetDays(-3),
      blockStartDate: '',
      blockEndDate: '',
      meterHours: 1120,
      cost: 60,
      technician: 'Erik Tamm',
      checklist: [
        { item: 'Hydraulic hoses & couplings', result: 'PASS' },
        { item: 'Tracks / tires & undercarriage', result: 'PASS' },
        { item: 'Engine fluids, filters & coolant', result: 'PASS' },
        { item: 'Safety interlocks, lights & beacon', result: 'PASS' },
        { item: 'Bucket, pins & structural frame', result: 'PASS' },
      ],
      notes: 'Signed off for PO-3 dispatch.',
      createdBy: 'clerk1',
      createdAt: isoOffsetDays(-3),
      resolvedAt: isoOffsetDays(-3),
    },
  ];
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
        if (!Array.isArray(parsed.sessions)) parsed.sessions = [];
        let migrated = false;
        if (!parsed.counters) parsed.counters = {};
        if (!Array.isArray(parsed.maintenanceLogs)) {
          parsed.maintenanceLogs = buildDefaultMaintenanceLogs();
          parsed.counters.maintenance = 6;
          const defaultHours = { 1: 740, 2: 980, 3: 1120, 4: 890, 5: 615, 6: 1480, 7: 2510, 8: 2190, 9: 1620, 10: 1940 };
          parsed.plantItems.forEach((item) => {
            if (typeof item.meterHours !== 'number') {
              item.meterHours = defaultHours[item.id] || 500;
            }
            if (item.id === 6) item.equipmentCondition = 'NEEDS_INSPECTION';
            if (item.id === 7) item.equipmentCondition = 'IN_MAINTENANCE';
          });
          migrated = true;
        }
        if (typeof parsed.counters.maintenance !== 'number') {
          const maxId = parsed.maintenanceLogs.reduce((m, l) => Math.max(m, l.id || 0), 0);
          parsed.counters.maintenance = maxId + 1;
          migrated = true;
        }
        if (migrated) {
          fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf8');
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read existing data file, reseeding:', err.message);
  }
  const seeded = buildSeedData();
  seeded.sessions = [];
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf8');
  return seeded;
}

const db = loadDb();
pruneExpiredSessions();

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
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE]) {
    return getSessionUser(cookies[SESSION_COOKIE]);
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

const VALID_CONDITIONS = new Set(['SERVICEABLE', 'NEEDS_INSPECTION', 'IN_MAINTENANCE', 'OUT_OF_SERVICE']);
const VALID_MAINTENANCE_TYPES = new Set(['INSPECTION', 'PREVENTIVE_SERVICE', 'REPAIR', 'DAMAGE_REPORT']);
const VALID_MAINTENANCE_STATUSES = new Set(['OPEN', 'SCHEDULED', 'COMPLETED']);

function getMaintenanceLogsForItem(itemId) {
  return (db.maintenanceLogs || [])
    .filter((l) => l.plantItemId === itemId)
    .sort((a, b) => {
      const dateCmp = String(b.performedAt || b.createdAt || '').localeCompare(String(a.performedAt || a.createdAt || ''));
      if (dateCmp !== 0) return dateCmp;
      return (b.id || 0) - (a.id || 0);
    });
}

function recomputeItemCondition(itemId) {
  const item = db.plantItems.find((i) => i.id === itemId);
  if (!item) return null;
  const todayIso = isoOffsetDays(0);
  const logs = getMaintenanceLogsForItem(itemId);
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

function findAvailableItems(plantEntryId, startDate, endDate, ignoreReservationIds = []) {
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
  const clerk = isClerk(user);
  const entry = db.plantEntries.find((e) => e.id === item.plantInfoId);
  const location = item.location || 'IN_STORE';
  const logs = getMaintenanceLogsForItem(item.id);
  const openLogs = logs.filter((l) => l.status !== 'COMPLETED');
  const nextBlockout = openLogs
    .filter((l) => l.blockStartDate && l.blockEndDate)
    .sort((a, b) => a.blockStartDate.localeCompare(b.blockStartDate))[0] || null;
  const latestLog = logs[0] || null;
  const links = [];

  if (clerk) {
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
  setSessionCookie(req, res, token);
  return res.json({ token, ...sanitizeUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    deleteSession(header.slice(7).trim());
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE]) {
    deleteSession(cookies[SESSION_COOKIE]);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/session', (req, res) => {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.json({ authenticated: false });
  }
  return res.json({ authenticated: true, ...sanitizeUser(user) });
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
  const availabilityRate = totalUnits > 0 ? Math.round((inStoreUnits / totalUnits) * 100) : 0;

  const activeValue = activeOrders.reduce((sum, po) => sum + po.total, 0);
  const pendingValue = [...pendingApprovals, ...pendingExtensions].reduce((sum, po) => sum + po.total, 0);
  const invoicedValue = invoicedOrders.reduce((sum, po) => sum + po.total, 0);
  const collectedValue = closedOrders.reduce((sum, po) => sum + po.total, 0);
  const totalPipelineValue = activeValue + pendingValue + invoicedValue;
  const activeSitesCount = new Set(activeOrders.map((po) => (po.siteAddress || '').trim()).filter(Boolean)).size;
  const totalSpend = visibleOrders
    .filter((po) => po.status !== 'CLOSED' || po.remittanceId)
    .reduce((sum, po) => sum + po.total, 0);

  const fleetBreakdown = db.plantEntries.map((entry) => {
    const items = db.plantItems.filter((i) => i.plantInfoId === entry.id);
    const total = items.length;
    const dispatched = items.filter((i) => i.location === 'DISPATCHED').length;
    const returned = items.filter((i) => i.location === 'RETURNED').length;
    const inStore = items.filter((i) => i.location === 'IN_STORE').length;
    return {
      id: entry.id,
      name: entry.name,
      category: entry.category || 'Equipment',
      description: entry.description,
      price: entry.price,
      total,
      inStore,
      dispatched,
      returned,
      utilizationPct: total > 0 ? Math.round((dispatched / total) * 100) : 0,
    };
  });

  const categoryMap = new Map();
  fleetBreakdown.forEach((entry) => {
    const cat = entry.category || 'Equipment';
    const current = categoryMap.get(cat) || {
      category: cat,
      total: 0,
      dispatched: 0,
      returned: 0,
      inStore: 0,
    };
    current.total += entry.total;
    current.dispatched += entry.dispatched;
    current.returned += entry.returned;
    current.inStore += entry.inStore;
    categoryMap.set(cat, current);
  });
  const categoryUtilization = Array.from(categoryMap.values()).map((c) => ({
    ...c,
    utilizationPct: c.total > 0 ? Math.round((c.dispatched / c.total) * 100) : 0,
  }));

  const statusOrder = ['PENDING', 'PENDING_EXTENSION', 'OPEN', 'REJECT_EXTENSION', 'INVOICED', 'CLOSED'];
  const totalOrdersCount = visibleOrders.length;
  const statusDistribution = statusOrder
    .map((code) => {
      const count = visibleOrders.filter((po) => po.status === code).length;
      return {
        status: code,
        count,
        pct: totalOrdersCount > 0 ? Math.round((count / totalOrdersCount) * 100) : 0,
      };
    })
    .filter((s) => s.count > 0);

  const todayIso = isoOffsetDays(0);
  const activeSchedule = [...activeOrders, ...pendingExtensions]
    .sort((a, b) => a.rentalPeriod.endDate.localeCompare(b.rentalPeriod.endDate))
    .slice(0, 6)
    .map((po) => {
      const totalDays = computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
      const startMs = new Date(`${po.rentalPeriod.startDate}T00:00:00Z`).getTime();
      const endMs = new Date(`${po.rentalPeriod.endDate}T00:00:00Z`).getTime();
      const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
      let progressPct = 0;
      if (endMs > startMs) {
        progressPct = Math.max(0, Math.min(100, Math.round(((todayMs - startMs) / (endMs - startMs)) * 100)));
      }
      const daysRemaining = Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24));
      return {
        ...toOrderDTO(po, req.user, false),
        totalDays,
        progressPct,
        daysRemaining,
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

  // --- Maintenance Alerts & Upcoming Inspection Deadlines ---
  const conditionRank = { OUT_OF_SERVICE: 1, IN_MAINTENANCE: 2, NEEDS_INSPECTION: 3, SERVICEABLE: 4 };
  const openMaintenanceLogs = (db.maintenanceLogs || [])
    .filter((l) => l.status !== 'COMPLETED')
    .map((l) => {
      const unit = db.plantItems.find((i) => i.id === l.plantItemId);
      const entry = unit ? db.plantEntries.find((e) => e.id === unit.plantInfoId) : null;
      return {
        id: l.id,
        unitId: l.plantItemId,
        serialNumber: unit ? unit.serialNumber : 'Unit',
        plantName: entry ? entry.name : 'Equipment',
        location: unit ? unit.location : 'IN_STORE',
        equipmentCondition: unit ? unit.equipmentCondition : l.conditionAfter,
        type: l.type,
        title: l.title,
        status: l.status,
        conditionAfter: l.conditionAfter,
        performedAt: l.performedAt,
        blockStartDate: l.blockStartDate || '',
        blockEndDate: l.blockEndDate || '',
        technician: clerk ? (l.technician || '') : '',
        flaggedCount: Array.isArray(l.checklist) ? l.checklist.filter((c) => c.result === 'FLAG').length : 0,
      };
    })
    .sort((a, b) => (conditionRank[a.equipmentCondition] || 9) - (conditionRank[b.equipmentCondition] || 9));

  const inMaintenanceCount = db.plantItems.filter((i) => i.equipmentCondition === 'IN_MAINTENANCE').length;
  const needsInspectionCount = db.plantItems.filter((i) => i.equipmentCondition === 'NEEDS_INSPECTION').length;
  const outOfServiceCount = db.plantItems.filter((i) => i.equipmentCondition === 'OUT_OF_SERVICE').length;
  const loggedUnitIds = new Set(openMaintenanceLogs.map((l) => l.unitId));
  const unloggedAttentionCount = db.plantItems.filter(
    (i) => i.equipmentCondition !== 'SERVICEABLE' && !loggedUnitIds.has(i.id)
  ).length;
  const criticalAlertsCount = openMaintenanceLogs.length + unloggedAttentionCount;
  const criticalFlaggedChecks = openMaintenanceLogs.reduce((sum, l) => sum + (l.flaggedCount || 0), 0);

  const maintenanceAlerts = {
    openCount: openMaintenanceLogs.length,
    criticalCount: criticalAlertsCount,
    flaggedChecksCount: criticalFlaggedChecks,
    inMaintenanceCount,
    needsInspectionCount,
    outOfServiceCount,
    scheduledBlockoutsCount: openMaintenanceLogs.filter((l) => l.blockStartDate && l.blockEndDate).length,
    items: openMaintenanceLogs,
  };

  // --- Historical Trend Series (derived from persisted orders, invoices, remittances, and maintenance logs) ---
  const requestedDays = parseInt(req.query.days, 10);
  const trendDays = [7, 14, 30].includes(requestedDays) ? requestedDays : 14;
  const labelFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  const addDaysIso = (isoDate, delta) => {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + delta);
    return dt.toISOString().slice(0, 10);
  };

  const diffIsoDays = (fromIso, toIso) => {
    const a = new Date(`${fromIso}T00:00:00Z`).getTime();
    const b = new Date(`${toIso}T00:00:00Z`).getTime();
    return Math.round((b - a) / (1000 * 60 * 60 * 24));
  };

  // Upcoming 7-day inspection deadlines derived from holds, scheduled service windows, and rental handoffs
  const deadlineWindowDays = 7;
  const deadlineCutoffIso = addDaysIso(todayIso, deadlineWindowDays);
  const recentCheckCutoffIso = addDaysIso(todayIso, -7);
  const deadlineMap = new Map();

  const registerDeadline = (unit, dueDate, kind, label) => {
    if (!unit || !dueDate || dueDate > deadlineCutoffIso) return;
    const clampedDue = dueDate < todayIso ? todayIso : dueDate;
    const key = `${unit.id}:${kind}:${clampedDue}`;
    if (deadlineMap.has(key)) return;
    const entry = db.plantEntries.find((e) => e.id === unit.plantInfoId);
    deadlineMap.set(key, {
      unitId: unit.id,
      serialNumber: unit.serialNumber,
      plantName: entry ? entry.name : 'Equipment',
      equipmentCondition: unit.equipmentCondition,
      dueDate: clampedDue,
      daysUntil: Math.max(0, diffIsoDays(todayIso, clampedDue)),
      kind,
      label,
    });
  };

  db.plantItems.forEach((unit) => {
    const logs = getMaintenanceLogsForItem(unit.id);
    const hasOpenHold = logs.some(
      (l) => l.status !== 'COMPLETED' && (l.type === 'INSPECTION' || l.type === 'DAMAGE_REPORT' || l.conditionAfter === 'NEEDS_INSPECTION')
    );
    if (unit.equipmentCondition === 'NEEDS_INSPECTION' || unit.equipmentCondition === 'OUT_OF_SERVICE' || hasOpenHold) {
      registerDeadline(
        unit,
        todayIso,
        'HOLD',
        unit.equipmentCondition === 'OUT_OF_SERVICE' ? 'Out-of-service review' : 'Post-hire hold check'
      );
    }
    logs.forEach((l) => {
      if (l.status !== 'COMPLETED' && l.blockEndDate && l.blockEndDate >= todayIso && l.blockEndDate <= deadlineCutoffIso) {
        registerDeadline(unit, l.blockEndDate, 'SERVICE_SIGNOFF', 'Service bay sign-off');
      }
    });
  });

  db.purchaseOrders.forEach((po) => {
    const start = po.rentalPeriod && po.rentalPeriod.startDate;
    const end = po.rentalPeriod && po.rentalPeriod.endDate;
    const unitIds = (po.reservationIds || [])
      .map((rid) => db.reservations.find((r) => r.id === rid))
      .filter(Boolean)
      .map((r) => r.plantItemId);

    if ((po.status === 'PENDING' || po.status === 'OPEN') && start && start > todayIso && start <= deadlineCutoffIso) {
      unitIds.forEach((uid) => {
        const unit = db.plantItems.find((i) => i.id === uid);
        if (!unit) return;
        const recentPass = getMaintenanceLogsForItem(uid).some(
          (l) => l.status === 'COMPLETED' && l.conditionAfter === 'SERVICEABLE' && (l.performedAt || '') >= recentCheckCutoffIso
        );
        if (!recentPass) {
          registerDeadline(unit, start, 'PRE_DISPATCH', 'Pre-dispatch safety check');
        }
      });
    }

    if ((po.status === 'OPEN' || po.status === 'PENDING_EXTENSION' || po.status === 'REJECT_EXTENSION') && end && end >= todayIso && end <= deadlineCutoffIso) {
      unitIds.forEach((uid) => {
        const unit = db.plantItems.find((i) => i.id === uid);
        if (unit && unit.location === 'DISPATCHED') {
          registerDeadline(unit, end, 'POST_HIRE', 'Post-hire return inspection');
        }
      });
    }
  });

  const upcomingDeadlineItems = Array.from(deadlineMap.values()).sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return String(a.serialNumber).localeCompare(String(b.serialNumber));
  });

  const deadlineSeries = [];
  for (let d = 0; d <= deadlineWindowDays; d += 1) {
    const dayIso = addDaysIso(todayIso, d);
    const matching = upcomingDeadlineItems.filter((item) => item.dueDate === dayIso);
    deadlineSeries.push({
      date: dayIso,
      label: d === 0 ? 'Today' : labelFormatter.format(new Date(`${dayIso}T00:00:00Z`)),
      count: matching.length,
      detail: matching.map((m) => m.serialNumber).join(', '),
    });
  }

  const inspectionDeadlines = {
    windowDays: deadlineWindowDays,
    totalCount: upcomingDeadlineItems.length,
    dueTodayCount: upcomingDeadlineItems.filter((d) => d.daysUntil === 0).length,
    dueSoonCount: upcomingDeadlineItems.filter((d) => d.daysUntil <= 2).length,
    nextDeadline: upcomingDeadlineItems[0] || null,
    items: upcomingDeadlineItems,
    series: deadlineSeries,
  };

  const trendSeries = [];
  for (let i = trendDays - 1; i >= 0; i -= 1) {
    const dayIso = addDaysIso(todayIso, -i);
    const label = labelFormatter.format(new Date(`${dayIso}T00:00:00Z`));
    const isToday = i === 0;

    // Orders whose rental window overlaps this day (fleet-wide for utilization, scoped for user active volume)
    const activeFleetOnDay = db.purchaseOrders.filter((po) => {
      if (po.status === 'PENDING') return false;
      const start = po.rentalPeriod && po.rentalPeriod.startDate;
      const end = po.rentalPeriod && po.rentalPeriod.endDate;
      return start && end && start <= dayIso && dayIso <= end;
    });

    const activeUserOnDay = visibleOrders.filter((po) => {
      if (po.status === 'PENDING') return false;
      const start = po.rentalPeriod && po.rentalPeriod.startDate;
      const end = po.rentalPeriod && po.rentalPeriod.endDate;
      return start && end && start <= dayIso && dayIso <= end;
    });

    const fleetUnitsOnDay = activeFleetOnDay.reduce(
      (sum, po) => sum + (po.reservationIds && po.reservationIds.length > 0 ? po.reservationIds.length : 1),
      0
    );

    const utilizationOnDay = isToday
      ? utilizationRate
      : totalUnits > 0
        ? Math.min(100, Math.round((fleetUnitsOnDay / totalUnits) * 100))
        : 0;

    const activeRentalsOnDay = isToday ? activeOrders.length : activeUserOnDay.length;
    const activeValueOnDay = isToday
      ? activeValue
      : activeUserOnDay.reduce((sum, po) => sum + po.total, 0);

    // Pending approvals / extension reviews active on this day
    const pendingOnDay = isToday
      ? pendingApprovals.length + pendingExtensions.length
      : visibleOrders.filter((po) => {
          if (po.status === 'PENDING') {
            return (po.createdAt || '') <= dayIso;
          }
          if (po.status === 'PENDING_EXTENSION') {
            const ext = db.extensions.find((e) => e.id === po.extensionId);
            if (ext && ext.requestedAt && ext.requestedAt <= dayIso) return true;
            return false;
          }
          // Count previously created orders that were still before their rental start
          const start = po.rentalPeriod && po.rentalPeriod.startDate;
          return po.createdAt && start && po.createdAt <= dayIso && dayIso < start;
        }).length;

    // Cumulative collected revenue (clerk: all remittances; engineer: own paid orders)
    const collectedOnDay = db.remittances
      .filter((rem) => {
        if (!rem.paidAt || rem.paidAt > dayIso) return false;
        if (clerk) return true;
        return visibleOrders.some((po) => po.id === rem.poId);
      })
      .reduce((sum, rem) => sum + (rem.amount || 0), 0);

    // Outstanding invoiced balance on this day (invoices issued on/before day and not yet paid)
    const awaitingOnDay = isToday
      ? invoicedValue
      : db.invoices
          .filter((inv) => {
            if (!inv.issuedAt || inv.issuedAt > dayIso) return false;
            const orderMatch = visibleOrders.some((po) => po.id === inv.poId);
            if (!orderMatch) return false;
            const rem = db.remittances.find((r) => r.poId === inv.poId);
            if (rem && rem.paidAt && rem.paidAt <= dayIso) return false;
            return true;
          })
          .reduce((sum, inv) => sum + (inv.total || 0), 0);

    // Active / unresolved maintenance alerts on this day
    const maintenanceAlertsOnDay = isToday
      ? criticalAlertsCount
      : (db.maintenanceLogs || []).filter((l) => {
          const openedAt = l.createdAt || l.performedAt || '';
          if (!openedAt || openedAt > dayIso) return false;
          if (l.status === 'COMPLETED' && l.resolvedAt && l.resolvedAt <= dayIso) return false;
          if (l.status === 'COMPLETED' && !l.resolvedAt && (l.performedAt || '') <= dayIso) return false;
          return true;
        }).length;

    trendSeries.push({
      date: dayIso,
      label,
      utilizationRate: utilizationOnDay,
      activeRentals: activeRentalsOnDay,
      activeValue: activeValueOnDay,
      pendingApprovals: pendingOnDay,
      collectedRevenue: collectedOnDay,
      awaitingPayment: awaitingOnDay,
      maintenanceAlerts: maintenanceAlertsOnDay,
    });
  }

  const firstPoint = trendSeries[0] || {};
  const lastPoint = trendSeries[trendSeries.length - 1] || {};
  const trendDeltas = {
    utilizationRate: (lastPoint.utilizationRate || 0) - (firstPoint.utilizationRate || 0),
    activeRentals: (lastPoint.activeRentals || 0) - (firstPoint.activeRentals || 0),
    pendingApprovals: (lastPoint.pendingApprovals || 0) - (firstPoint.pendingApprovals || 0),
    collectedRevenue: (lastPoint.collectedRevenue || 0) - (firstPoint.collectedRevenue || 0),
    awaitingPayment: (lastPoint.awaitingPayment || 0) - (firstPoint.awaitingPayment || 0),
    maintenanceAlerts: (lastPoint.maintenanceAlerts || 0) - (firstPoint.maintenanceAlerts || 0),
  };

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
          pendingValue,
          activeRentals: activeOrders.length,
          activeSitesCount,
          readyToInvoice: readyToInvoice.length,
          dispatchedUnits,
          inStoreUnits,
          returnedUnits,
          totalUnits,
          utilizationRate,
          availabilityRate,
          activeValue,
          invoicedValue,
          collectedValue,
          totalPipelineValue,
          totalOrdersCount,
          maintenanceAlertsCount: criticalAlertsCount,
          criticalFlaggedChecks,
          inMaintenanceCount,
          needsInspectionCount,
          outOfServiceCount,
          upcomingInspectionsCount: inspectionDeadlines.totalCount,
          dueTodayInspectionsCount: inspectionDeadlines.dueTodayCount,
        }
      : {
          pendingRequests: pendingApprovals.length,
          pendingCount: pendingApprovals.length + pendingExtensions.length,
          activeRentals: activeOrders.length,
          activeSitesCount,
          openExtensions: pendingExtensions.length,
          awaitingPayment: invoicedOrders.length,
          invoicedValue,
          totalSpend,
          availableEquipment: inStoreUnits,
          dispatchedUnits,
          returnedUnits,
          utilizationRate,
          availabilityRate,
          totalUnits,
          totalOrdersCount,
          maintenanceAlertsCount: criticalAlertsCount,
          criticalFlaggedChecks,
          inMaintenanceCount,
          needsInspectionCount,
          outOfServiceCount,
          upcomingInspectionsCount: inspectionDeadlines.totalCount,
          dueTodayInspectionsCount: inspectionDeadlines.dueTodayCount,
        },
    trends: {
      days: trendDays,
      series: trendSeries,
      deltas: trendDeltas,
    },
    actionQueue,
    maintenanceAlerts,
    inspectionDeadlines,
    fleetBreakdown,
    categoryUtilization,
    statusDistribution,
    activeSchedule,
    recentOrders,
  });
});

// --- Schedule Timeline Endpoint ---

app.get('/api/schedule', requireAuth, (req, res) => {
  const requestedDays = parseInt(req.query.days, 10);
  const windowDays = requestedDays === 14 ? 14 : 28;
  const todayIso = isoOffsetDays(0);

  const startIso = isValidIsoDate(req.query.start) ? req.query.start : isoOffsetDays(-3);
  const addDays = (iso, delta) => {
    const dt = new Date(`${iso}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + delta);
    return dt.toISOString().slice(0, 10);
  };
  const endIso = addDays(startIso, windowDays - 1);

  const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'UTC' });
  const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
  const weekdayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

  const dates = [];
  for (let i = 0; i < windowDays; i += 1) {
    const iso = addDays(startIso, i);
    const dt = new Date(`${iso}T00:00:00Z`);
    const dow = dt.getUTCDay();
    dates.push({
      iso,
      dayNum: dayFmt.format(dt),
      monthShort: monthFmt.format(dt),
      weekday: weekdayFmt.format(dt),
      isWeekend: dow === 0 || dow === 6,
      isToday: iso === todayIso,
      isMonthStart: dt.getUTCDate() === 1 || i === 0,
    });
  }

  const clerk = isClerk(req.user);

  const units = db.plantItems.map((item) => {
    const entry = db.plantEntries.find((e) => e.id === item.plantInfoId);
    const itemResIds = new Set(db.reservations.filter((r) => r.plantItemId === item.id).map((r) => r.id));

    const bookings = db.purchaseOrders
      .filter((po) => po.reservationIds.some((rid) => itemResIds.has(rid)))
      .filter((po) => datesOverlap(po.rentalPeriod.startDate, po.rentalPeriod.endDate, startIso, endIso))
      .map((po) => {
        const canView = canAccessOrder(req.user, po);
        const days = computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
        if (!canView) {
          return {
            id: po.id,
            restricted: true,
            status: 'RESERVED',
            startDate: po.rentalPeriod.startDate,
            endDate: po.rentalPeriod.endDate,
            days,
            label: 'Reserved',
            customerReference: '',
            siteAddress: '',
            total: null,
          };
        }
        return {
          id: po.id,
          restricted: false,
          status: po.status,
          startDate: po.rentalPeriod.startDate,
          endDate: po.rentalPeriod.endDate,
          days,
          label: `PO-${po.id}`,
          customerReference: po.customerReference || po.createdby,
          siteAddress: po.siteAddress || '',
          total: po.total,
          createdby: po.createdby,
          hasExtension: Boolean(po.extensionId),
        };
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const maintenanceBlocks = (db.maintenanceLogs || [])
      .filter(
        (l) =>
          l.plantItemId === item.id &&
          l.status !== 'COMPLETED' &&
          l.blockStartDate &&
          l.blockEndDate &&
          datesOverlap(l.blockStartDate, l.blockEndDate, startIso, endIso)
      )
      .map((l) => ({
        id: l.id,
        kind: 'MAINTENANCE',
        unitId: item.id,
        restricted: false,
        status: 'MAINTENANCE',
        conditionAfter: l.conditionAfter,
        logStatus: l.status,
        type: l.type,
        title: l.title,
        startDate: l.blockStartDate,
        endDate: l.blockEndDate,
        days: computeDays(l.blockStartDate, l.blockEndDate),
        label: l.type === 'PREVENTIVE_SERVICE' ? 'Service' : l.type === 'REPAIR' ? 'Repair' : 'Maintenance',
        customerReference: l.title,
        siteAddress: clerk && l.technician ? `Tech: ${l.technician}` : '',
        total: clerk && typeof l.cost === 'number' && l.cost > 0 ? l.cost : null,
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    return {
      id: item.id,
      serialNumber: item.serialNumber,
      equipmentCondition: item.equipmentCondition,
      location: item.location,
      meterHours: typeof item.meterHours === 'number' ? item.meterHours : 0,
      plantInfo: entry
        ? {
            id: entry.id,
            name: entry.name,
            category: entry.category || 'Equipment',
            description: entry.description,
            price: entry.price,
          }
        : null,
      bookings,
      maintenanceBlocks,
    };
  });

  // Sort units by category then model then serial for clean visual grouping
  units.sort((a, b) => {
    const catA = (a.plantInfo && a.plantInfo.category) || '';
    const catB = (b.plantInfo && b.plantInfo.category) || '';
    if (catA !== catB) return catA.localeCompare(catB);
    const nameA = (a.plantInfo && a.plantInfo.name) || '';
    const nameB = (b.plantInfo && b.plantInfo.name) || '';
    if (nameA !== nameB) return nameA.localeCompare(nameB);
    return a.serialNumber.localeCompare(b.serialNumber);
  });

  const totalUnits = units.length;
  const capacityUnitDays = totalUnits * windowDays;
  let bookedUnitDays = 0;
  let maintenanceUnitDays = 0;
  let peakDailyBooked = 0;
  const dailyUtilization = dates.map((d) => {
    const booked = units.filter((u) =>
      u.bookings.some((b) => b.startDate <= d.iso && d.iso <= b.endDate)
    ).length;
    const maintenance = units.filter((u) =>
      u.maintenanceBlocks.some((m) => m.startDate <= d.iso && d.iso <= m.endDate)
    ).length;
    bookedUnitDays += booked;
    maintenanceUnitDays += maintenance;
    if (booked > peakDailyBooked) peakDailyBooked = booked;
    return {
      date: d.iso,
      booked,
      maintenance,
      total: totalUnits,
      pct: totalUnits > 0 ? Math.round((booked / totalUnits) * 100) : 0,
    };
  });

  const uniqueVisibleBookings = new Map();
  let maintenanceBlockCount = 0;
  units.forEach((u) => {
    u.bookings.forEach((b) => {
      if (clerk || !b.restricted) {
        uniqueVisibleBookings.set(b.id, b);
      }
    });
    maintenanceBlockCount += u.maintenanceBlocks.length;
  });
  const bookingList = Array.from(uniqueVisibleBookings.values());
  const activeBookingsCount = bookingList.filter((b) => b.status === 'OPEN' || b.status === 'PENDING_EXTENSION').length;
  const pendingBookingsCount = bookingList.filter((b) => b.status === 'PENDING' || b.status === 'PENDING_EXTENSION').length;

  res.json({
    startDate: startIso,
    endDate: endIso,
    today: todayIso,
    days: windowDays,
    dates,
    units,
    dailyUtilization,
    summary: {
      totalUnits,
      bookedUnitDays,
      maintenanceUnitDays,
      maintenanceBlockCount,
      capacityUnitDays,
      windowUtilizationPct: capacityUnitDays > 0 ? Math.round((bookedUnitDays / capacityUnitDays) * 100) : 0,
      peakDailyBooked,
      peakDailyUtilizationPct: totalUnits > 0 ? Math.round((peakDailyBooked / totalUnits) * 100) : 0,
      activeBookingsCount,
      pendingBookingsCount,
      totalBookingsCount: bookingList.length,
    },
  });
});

// --- Fleet Maintenance & Inspection Logs API ---

app.get('/api/fleet/maintenance', requireAuth, (req, res) => {
  const clerk = isClerk(req.user);
  const units = db.plantItems.map((item) => toItemDTO(item, req.user));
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

app.get('/api/fleet/units/:id/maintenance', requireAuth, (req, res) => {
  const item = db.plantItems.find((i) => i.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: 'Unit not found' });
  const clerk = isClerk(req.user);
  const logs = getMaintenanceLogsForItem(item.id).map((l) => sanitizeMaintenanceLog(l, clerk));
  const totalCost = clerk ? logs.reduce((s, l) => s + (Number(l.cost) || 0), 0) : null;
  const openCount = logs.filter((l) => l.status !== 'COMPLETED').length;
  const lastInspection = logs.find((l) => l.status === 'COMPLETED') || logs[0] || null;
  res.json({
    unit: toItemDTO(item, req.user),
    logs,
    summary: {
      totalLogs: logs.length,
      openCount,
      totalCost,
      lastInspectionDate: lastInspection ? lastInspection.performedAt : null,
    },
  });
});

app.post('/api/fleet/units/:id/maintenance', requireAuth, requireClerk, (req, res) => {
  const item = db.plantItems.find((i) => i.id === Number(req.params.id));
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
  recomputeItemCondition(item.id);
  saveDb();

  res.status(201).json({
    log: sanitizeMaintenanceLog(log, true),
    unit: toItemDTO(item, req.user),
  });
});

app.patch('/api/fleet/maintenance/:logId', requireAuth, requireClerk, (req, res) => {
  const log = (db.maintenanceLogs || []).find((l) => l.id === Number(req.params.logId));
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
    if (body.status === 'COMPLETED') {
      log.resolvedAt = isoOffsetDays(0);
    } else {
      log.resolvedAt = null;
    }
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

  recomputeItemCondition(item.id);
  saveDb();

  res.json({
    log: sanitizeMaintenanceLog(log, true),
    unit: toItemDTO(item, req.user),
  });
});

app.delete('/api/fleet/maintenance/:logId', requireAuth, requireClerk, (req, res) => {
  const idx = (db.maintenanceLogs || []).findIndex((l) => l.id === Number(req.params.logId));
  if (idx === -1) return res.status(404).json({ error: 'Maintenance record not found' });
  const [removed] = db.maintenanceLogs.splice(idx, 1);
  recomputeItemCondition(removed.plantItemId);
  saveDb();
  const item = db.plantItems.find((i) => i.id === removed.plantItemId);
  res.json({
    ok: true,
    unit: item ? toItemDTO(item, req.user) : null,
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
  if (item.equipmentCondition === 'IN_MAINTENANCE' || item.equipmentCondition === 'OUT_OF_SERVICE') {
    return res.status(409).json({
      error: `Cannot dispatch ${item.serialNumber} while marked ${item.equipmentCondition.toLowerCase().replace(/_/g, ' ')}. Complete service inspection first.`,
    });
  }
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
