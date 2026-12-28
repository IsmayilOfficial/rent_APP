const path = require('path');
const express = require('express');
const { BODY_LIMIT, DIST_DIR } = require('./config');
const { RentItStore } = require('./store/jsonStore');
const { AuthService, hashPassword } = require('./services/authService');
const {
  securityHeaders,
  createAuthMiddleware,
  notFoundHandler,
  errorHandler,
} = require('./middleware/security');
const { createAuthRouter } = require('./routes/authRoutes');
const { createDashboardRouter } = require('./routes/dashboardRoutes');
const { createMaintenanceRouter } = require('./routes/maintenanceRoutes');
const { createSalesRouter } = require('./routes/salesRoutes');
const { createInventoryRouter } = require('./routes/inventoryRoutes');
const { createBillingRouter } = require('./routes/billingRoutes');
const { createCustomerRouter } = require('./routes/customerRoutes');

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use(express.json({ limit: BODY_LIMIT }));

  const store = options.store || new RentItStore(hashPassword, options.env || process.env);
  const authService = new AuthService(store);
  const { requireAuth, requireClerk } = createAuthMiddleware(authService);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'up', timestamp: new Date().toISOString() });
  });

  app.use('/api', createAuthRouter({ authService, requireAuth }));
  app.use('/api', createDashboardRouter({ store, requireAuth }));
  app.use('/api/fleet', createMaintenanceRouter({ store, requireAuth, requireClerk }));
  app.use('/api/sales', createSalesRouter({ store, requireAuth, requireClerk }));
  app.use('/api/inventory', createInventoryRouter({ store, requireAuth, requireClerk }));
  app.use('/api/billing', createBillingRouter({ store, requireAuth, requireClerk }));
  app.use('/api/customers', createCustomerRouter({ store, requireAuth, requireClerk }));

  app.use(notFoundHandler);

  const distDir = options.distDir || DIST_DIR;
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });

  app.use(errorHandler);

  return { app, store, authService };
}

module.exports = { createApp };
