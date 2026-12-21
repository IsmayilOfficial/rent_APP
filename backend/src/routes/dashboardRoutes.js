const express = require('express');
const { buildDashboardPayload } = require('../services/dashboardService');
const { buildSchedulePayload } = require('../services/scheduleService');

function createDashboardRouter({ store, requireAuth }) {
  const router = express.Router();

  router.get('/dashboard', requireAuth, (req, res) => {
    const requestedDays = parseInt(req.query.days, 10);
    res.json(buildDashboardPayload(store.data, req.user, requestedDays));
  });

  router.get('/schedule', requireAuth, (req, res) => {
    res.json(buildSchedulePayload(store.data, req.user, req.query));
  });

  return router;
}

module.exports = { createDashboardRouter };
