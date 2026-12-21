const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

app.use(express.json());

// In-memory users (derived from RentIt acceptance tests & roles)
const USERS = {
  clerk1: { password: 'clerk1', roles: ['ROLE_CLERK'] },
  'site-engineer': { password: 'password', roles: ['ROLE_USER'] },
  buildit: { password: 'buildit', roles: ['ROLE_CLIENT'] },
};

// In-memory seed catalog (PlantInventoryEntry)
const plantEntries = [
  {
    id: 1,
    name: 'Mini excavator',
    description: '1.5 Tonne Mini excavator',
    price: 150,
  },
  {
    id: 2,
    name: 'Mini excavator',
    description: '3 Tonne Mini excavator',
    price: 200,
  },
  {
    id: 3,
    name: 'Midi excavator',
    description: '5 Tonne Midi excavator',
    price: 250,
  },
  {
    id: 4,
    name: 'Midi excavator',
    description: '8 Tonne Midi excavator',
    price: 300,
  },
  {
    id: 5,
    name: 'Maxi excavator',
    description: '15 Tonne Maxi excavator',
    price: 400,
  },
  {
    id: 6,
    name: 'D-Truck',
    description: '15 Tonne articulated dump truck',
    price: 300,
  },
];

// In-memory physical plant items (PlantInventoryItem)
const plantItems = [
  { id: 1, serialNumber: 'A01', equipmentCondition: 'SERVICEABLE', plantInfoId: 1, location: 'IN_STORE' },
  { id: 2, serialNumber: 'A02', equipmentCondition: 'SERVICEABLE', plantInfoId: 1, location: 'DISPATCHED' },
  { id: 3, serialNumber: 'A03', equipmentCondition: 'SERVICEABLE', plantInfoId: 2, location: 'IN_STORE' },
  { id: 4, serialNumber: 'A04', equipmentCondition: 'SERVICEABLE', plantInfoId: 3, location: 'IN_STORE' },
  { id: 5, serialNumber: 'A05', equipmentCondition: 'SERVICEABLE', plantInfoId: 4, location: 'RETURNED' },
  { id: 6, serialNumber: 'A06', equipmentCondition: 'SERVICEABLE', plantInfoId: 5, location: 'IN_STORE' },
  { id: 7, serialNumber: 'A07', equipmentCondition: 'SERVICEABLE', plantInfoId: 6, location: 'IN_STORE' },
];

// In-memory reservations, purchase orders, invoices, remittances, extensions
let nextReservationId = 3;
let nextOrderId = 4;
let nextInvoiceId = 1;
let nextRemittanceId = 1;
let nextExtensionId = 1;

const reservations = [
  { id: 1, plantItemId: 2, startDate: '2026-12-20', endDate: '2026-12-27' },
  { id: 2, plantItemId: 5, startDate: '2026-12-10', endDate: '2026-12-15' },
];

const extensions = [];
const invoices = [];
const remittances = [];

const purchaseOrders = [
  {
    id: 1,
    plantId: 1,
    rentalPeriod: { startDate: '2026-12-20', endDate: '2026-12-27' },
    status: 'PENDING',
    total: 1050,
    createdby: 'site-engineer',
    reservationIds: [1],
    extensionId: null,
    invoiceId: null,
    remittanceId: null,
    statusMessages: [],
  },
  {
    id: 2,
    plantId: 4,
    rentalPeriod: { startDate: '2026-12-10', endDate: '2026-12-15' },
    status: 'OPEN',
    total: 1500,
    createdby: 'site-engineer',
    reservationIds: [2],
    extensionId: null,
    invoiceId: null,
    remittanceId: null,
    statusMessages: [],
  },
  {
    id: 3,
    plantId: 2,
    rentalPeriod: { startDate: '2026-12-22', endDate: '2026-12-25' },
    status: 'PENDING_EXTENSION',
    total: 600,
    createdby: 'site-engineer',
    reservationIds: [],
    extensionId: 1,
    invoiceId: null,
    remittanceId: null,
    statusMessages: [],
  },
];

extensions.push({ id: 1, oldEndDate: '2026-12-24', endDate: '2026-12-25' });

// --- Helpers ---

function parseBasicAuth(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) return null;
  try {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep === -1) return null;
    const username = decoded.slice(0, sep);
    const password = decoded.slice(sep + 1);
    const user = USERS[username];
    if (!user || user.password !== password) return null;
    return { username, roles: user.roles };
  } catch {
    return null;
  }
}

function getAuthenticatedUser(req) {
  return parseBasicAuth(req);
}

function requireAuth(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  req.user = user;
  next();
}

function toEntryDTO(entry) {
  if (!entry) return null;
  return {
    _id: entry.id,
    id: entry.id,
    name: entry.name,
    description: entry.description,
    price: entry.price,
  };
}

function toItemDTO(item) {
  if (!item) return null;
  const entry = plantEntries.find((e) => e.id === item.plantInfoId);
  const location = item.location || 'IN_STORE';
  const links = [];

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

  return {
    id: item.id,
    serialNumber: item.serialNumber,
    equipmentCondition: item.equipmentCondition,
    location,
    plantInfo: toEntryDTO(entry),
    links,
  };
}

function toOrderDTO(po, includeDetails = false) {
  if (!po) return null;
  const entry = plantEntries.find((e) => e.id === po.plantId);
  const poReservations = po.reservationIds
    .map((rid) => reservations.find((r) => r.id === rid))
    .filter(Boolean)
    .map((r) => plantItems.find((i) => i.id === r.plantItemId))
    .filter(Boolean);

  const links = [
    { rel: 'fetch', href: `sales/orders/${po.id}`, type: 'GET' },
  ];

  if (po.status === 'PENDING') {
    links.push({ rel: 'accept', href: `sales/orders/${po.id}/accept`, type: 'POST' });
    links.push({ rel: 'reject', href: `sales/orders/${po.id}/accept`, type: 'DELETE' });
  } else if (po.status === 'PENDING_EXTENSION') {
    links.push({ rel: 'accept-Ext', href: `sales/orders/${po.id}/extension/accept`, type: 'POST' });
    links.push({ rel: 'reject-Ext', href: `sales/orders/${po.id}/extension/reject`, type: 'DELETE' });
  } else if (po.status === 'OPEN' || po.status === 'REJECT_EXTENSION') {
    const isReturned =
      poReservations.length > 0 &&
      poReservations.every((item) => item.location === 'RETURNED');
    if (isReturned) {
      links.push({ rel: 'Invoice-PO', href: `sales/orders/${po.id}/invoice`, type: 'POST' });
    }
  }

  const dto = {
    _id: po.id,
    id: po.id,
    rentalPeriod: { ...po.rentalPeriod },
    plant: toEntryDTO(entry),
    status: po.status,
    total: po.total,
    createdby: po.createdby,
    reservations: poReservations.map(toItemDTO),
    links,
  };

  if (includeDetails) {
    dto.description = entry ? `${entry.name} - ${entry.description}` : '';
    dto.price = po.total;
  }

  return dto;
}

function datesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart <= bEnd && bStart <= aEnd;
}

function computeDays(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 1;
}

function findAvailableItems(plantEntryId, startDate, endDate) {
  return plantItems.filter((item) => {
    if (item.plantInfoId !== plantEntryId) return false;
    const conflict = reservations.some(
      (r) =>
        r.plantItemId === item.id &&
        datesOverlap(r.startDate, r.endDate, startDate, endDate)
    );
    return !conflict;
  });
}

function findAvailablePlantEntries(name, startDate, endDate) {
  const q = (name || '').toLowerCase().trim();
  return plantEntries
    .filter((entry) => {
      const matchesName =
        !q ||
        entry.name.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q);
      if (!matchesName) return false;
      if (!startDate || !endDate) return true;
      return findAvailableItems(entry.id, startDate, endDate).length > 0;
    })
    .map(toEntryDTO);
}

// --- Auth Route ---

app.get('/api/authenticate', (req, res) => {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  return res.json(user.roles);
});

// --- Sales API (used by Vue frontend) ---

app.get('/api/sales/plants', requireAuth, (req, res) => {
  const { name, startDate, endDate } = req.query;
  res.json(findAvailablePlantEntries(name, startDate, endDate));
});

app.get('/api/sales/plants/listing', requireAuth, (_req, res) => {
  res.json(plantItems.map(toItemDTO));
});

app.post('/api/sales/plants/dispatch/:id', requireAuth, (req, res) => {
  const item = plantItems.find((i) => i.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: 'Plant item not found' });
  if (item.location === 'IN_STORE' || item.location === 'RETURNED' || !item.location) {
    item.location = 'DISPATCHED';
  }
  res.json(toItemDTO(item));
});

app.post('/api/sales/plants/return/:id', requireAuth, (req, res) => {
  const item = plantItems.find((i) => i.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: 'Plant item not found' });
  if (item.location === 'DISPATCHED') {
    item.location = 'RETURNED';
  }
  res.json(toItemDTO(item));
});

app.get('/api/sales/orders', requireAuth, (_req, res) => {
  res.json(purchaseOrders.map((po) => toOrderDTO(po, false)));
});

app.get('/api/sales/orders/:id', requireAuth, (req, res) => {
  const po = purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'Purchase order not found' });
  res.json(toOrderDTO(po, true));
});

app.post('/api/sales/orders', requireAuth, (req, res) => {
  const { plant, rentalPeriod } = req.body || {};
  if (!plant || !plant._id || !rentalPeriod || !rentalPeriod.startDate || !rentalPeriod.endDate) {
    return res.status(400).json({ error: 'Invalid purchase order payload' });
  }
  const entry = plantEntries.find((e) => e.id === Number(plant._id));
  if (!entry) return res.status(404).json({ error: 'Plant not found' });

  const available = findAvailableItems(entry.id, rentalPeriod.startDate, rentalPeriod.endDate);
  if (available.length === 0) {
    return res.status(409).json({ error: 'No available items for selected period' });
  }

  const reservation = {
    id: nextReservationId++,
    plantItemId: available[0].id,
    startDate: rentalPeriod.startDate,
    endDate: rentalPeriod.endDate,
  };
  reservations.push(reservation);

  const days = computeDays(rentalPeriod.startDate, rentalPeriod.endDate);
  const po = {
    id: nextOrderId++,
    plantId: entry.id,
    rentalPeriod: { startDate: rentalPeriod.startDate, endDate: rentalPeriod.endDate },
    status: 'PENDING',
    total: entry.price * days,
    createdby: req.user.username,
    reservationIds: [reservation.id],
    extensionId: null,
    invoiceId: null,
    remittanceId: null,
    statusMessages: [],
  };
  purchaseOrders.push(po);
  res.status(201).json(toOrderDTO(po, true));
});

app.post('/api/sales/orders/:id/accept', requireAuth, (req, res) => {
  const po = purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'PO Not Found' });
  if (po.status !== 'PENDING') {
    return res.status(400).json({ error: 'PO is not PENDING' });
  }
  po.status = 'OPEN';
  po.reservationIds.forEach((rid) => {
    const r = reservations.find((resv) => resv.id === rid);
    if (r) {
      const item = plantItems.find((i) => i.id === r.plantItemId);
      if (item) item.location = 'IN_STORE';
    }
  });
  res.json(toOrderDTO(po, false));
});

app.delete('/api/sales/orders/:id/accept', requireAuth, (req, res) => {
  const po = purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'PO Not Found' });
  if (po.status !== 'PENDING') {
    return res.status(400).json({ error: 'PO is not PENDING' });
  }
  po.reservationIds.forEach((rid) => {
    const idx = reservations.findIndex((resv) => resv.id === rid);
    if (idx !== -1) reservations.splice(idx, 1);
  });
  po.reservationIds = [];
  po.status = 'CLOSED';
  res.json(toOrderDTO(po, false));
});

app.post('/api/sales/orders/:id/extension/accept', requireAuth, (req, res) => {
  const po = purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'PO Not Found' });
  po.extensionId = null;
  po.status = 'OPEN';
  res.json(toOrderDTO(po, false));
});

app.delete('/api/sales/orders/:id/extension/reject', requireAuth, (req, res) => {
  const po = purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'PO Not Found' });
  const ext = extensions.find((e) => e.id === po.extensionId);
  if (ext) {
    po.rentalPeriod.endDate = ext.oldEndDate;
    const entry = plantEntries.find((e) => e.id === po.plantId);
    po.total = (entry ? entry.price : 0) * computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
  }
  po.status = 'REJECT_EXTENSION';
  res.json(toOrderDTO(po, false));
});

app.post('/api/sales/orders/:id/invoice', requireAuth, (req, res) => {
  const po = purchaseOrders.find((p) => p.id === Number(req.params.id));
  if (!po) return res.status(404).json({ error: 'PO Not Found' });
  const invoice = { id: nextInvoiceId++, poId: po.id, total: po.total };
  invoices.push(invoice);
  po.invoiceId = invoice.id;
  po.status = 'INVOICED';
  res.json(toOrderDTO(po, false));
});

// --- Inventory API (migrated from InventoryRestController) ---

app.get('/api/inventory/plants', (req, res) => {
  const { name, startDate, endDate } = req.query;
  res.json(findAvailablePlantEntries(name, startDate, endDate));
});

app.get('/api/inventory/orders', requireAuth, (req, res) => {
  const orders = purchaseOrders
    .filter((po) => po.createdby.toLowerCase() === req.user.username.toLowerCase())
    .map((po) => toOrderDTO(po, false));
  res.json(orders);
});

app.get('/api/inventory/:id', (req, res) => {
  const entry = plantEntries.find((e) => e.id === Number(req.params.id));
  if (!entry) return res.status(404).json({ error: 'Plant not found' });
  res.json(toEntryDTO(entry));
});

app.post('/api/inventory/createpo', requireAuth, (req, res) => {
  const { plantItemId, period } = req.body || {};
  const item = plantItems.find((i) => i.id === Number(plantItemId));
  if (!item || !period || !period.startDate || !period.endDate) {
    return res.status(400).json({ error: 'Plant NOT Found or invalid period' });
  }
  const entry = plantEntries.find((e) => e.id === item.plantInfoId);
  const reservation = {
    id: nextReservationId++,
    plantItemId: item.id,
    startDate: period.startDate,
    endDate: period.endDate,
  };
  reservations.push(reservation);
  const po = {
    id: nextOrderId++,
    plantId: entry.id,
    rentalPeriod: { startDate: period.startDate, endDate: period.endDate },
    status: 'PENDING',
    total: entry.price * computeDays(period.startDate, period.endDate),
    createdby: req.user.username,
    reservationIds: [reservation.id],
    extensionId: null,
    invoiceId: null,
    remittanceId: null,
    statusMessages: [],
  };
  purchaseOrders.push(po);
  res.status(201).json(toOrderDTO(po, true));
});

app.post('/api/inventory/orders/statusupdate', requireAuth, (req, res) => {
  const { entityId, state, message } = req.body || {};
  const po = purchaseOrders.find((p) => p.id === Number(entityId));
  if (!po) return res.status(404).json({ error: 'PO not found' });
  po.status = state;
  po.statusMessages.push({ entityId, state, message: message || '' });
  res.status(202).json('ACCEPTED');
});

app.post('/api/inventory/orders/extension', requireAuth, (req, res) => {
  const { entityId, oldEndDate, endDate } = req.body || {};
  const po = purchaseOrders.find((p) => p.id === Number(entityId));
  if (!po) return res.status(404).json({ error: 'PO not found' });
  const ext = {
    id: nextExtensionId++,
    oldEndDate: oldEndDate || po.rentalPeriod.endDate,
    endDate,
  };
  extensions.push(ext);
  po.extensionId = ext.id;
  po.rentalPeriod.endDate = endDate;
  const entry = plantEntries.find((e) => e.id === po.plantId);
  po.total = (entry ? entry.price : 0) * computeDays(po.rentalPeriod.startDate, po.rentalPeriod.endDate);
  po.status = 'PENDING_EXTENSION';
  res.status(201).json('CREATED');
});

app.post('/api/inventory/orders/invoice/remittance', requireAuth, (req, res) => {
  const { poId, amount, description } = req.body || {};
  const po = purchaseOrders.find((p) => p.id === Number(poId));
  if (!po) return res.status(404).json({ error: 'PO not found' });
  const rem = { id: nextRemittanceId++, amount, description };
  remittances.push(rem);
  po.remittanceId = rem.id;
  po.status = 'CLOSED';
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
