const fs = require('fs');
const { resolveDataPaths } = require('../config');
const { buildDefaultMaintenanceLogs, buildSeedData } = require('./seedData');
const { normalizeInvoiceRecord } = require('../services/billingService');
const { normalizeCustomerStore } = require('../services/customerService');

class RentItStore {
  constructor(hashPasswordFn, env = process.env) {
    const { dataDir, dbFile } = resolveDataPaths(env);
    this.dataDir = dataDir;
    this.dbFile = dbFile;
    this.hashPasswordFn = hashPasswordFn;
    this.data = this.load();
    this.pruneExpiredSessions();
  }

  save() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    const tmpFile = `${this.dbFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.dbFile);
  }

  load() {
    try {
      if (fs.existsSync(this.dbFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.dbFile, 'utf8'));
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

          if (Array.isArray(parsed.invoices)) {
            parsed.invoices.forEach((inv) => {
              if (normalizeInvoiceRecord(inv, parsed)) {
                migrated = true;
              }
            });
          }

          if (normalizeCustomerStore(parsed)) {
            migrated = true;
          }

          if (migrated) {
            fs.writeFileSync(this.dbFile, JSON.stringify(parsed, null, 2), 'utf8');
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Could not read existing data file, reseeding:', err.message);
    }

    const seeded = buildSeedData(this.hashPasswordFn);
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    fs.writeFileSync(this.dbFile, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }

  pruneExpiredSessions() {
    if (!Array.isArray(this.data.sessions)) {
      this.data.sessions = [];
      return;
    }
    const now = Date.now();
    this.data.sessions = this.data.sessions.filter(
      (s) => s && s.tokenHash && s.username && s.expiresAt > now
    );
  }
}

module.exports = { RentItStore };
