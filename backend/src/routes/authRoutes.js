const express = require('express');
const { ALLOW_ROLE_SWITCH } = require('../config');
const { sanitizeUser } = require('../services/authService');
const { createLoginRateLimiter } = require('../middleware/security');
const { cleanText } = require('../utils/validation');

const ROLE_SWITCH_TARGETS = Object.freeze({
  ROLE_CLERK: 'clerk1',
  ROLE_SITE_ENGINEER: 'site-engineer',
});

function createAuthRouter({ authService, requireAuth }) {
  const router = express.Router();
  const loginLimiter = createLoginRateLimiter();

  router.post('/auth/login', loginLimiter, (req, res) => {
    const username = cleanText(req.body && req.body.username, 64).toLowerCase();
    const password = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';
    if (!username || !password) {
      return res.status(400).json({ error: 'Enter both username and password.' });
    }
    const user = authService.authenticateCredentials(username, password);
    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const token = authService.createSession(user.username);
    authService.setSessionCookie(req, res, token);
    return res.json({ token, roleSwitchEnabled: ALLOW_ROLE_SWITCH, ...sanitizeUser(user) });
  });

  router.post('/auth/switch-role', requireAuth, loginLimiter, (req, res) => {
    if (!ALLOW_ROLE_SWITCH) {
      return res.status(403).json({ error: 'Role switching is disabled in this environment.' });
    }
    const role = cleanText(req.body && req.body.role, 32).toUpperCase();
    const targetUsername = ROLE_SWITCH_TARGETS[role];
    if (!targetUsername) {
      return res.status(400).json({ error: 'Select a valid preview role.' });
    }
    const targetUser = authService.store.data.users.find((u) => u.username === targetUsername);
    if (!targetUser) {
      return res.status(404).json({ error: 'Target demo account not found.' });
    }
    authService.revokeRequestToken(req);
    const token = authService.createSession(targetUser.username);
    authService.setSessionCookie(req, res, token);
    return res.json({ token, roleSwitchEnabled: ALLOW_ROLE_SWITCH, ...sanitizeUser(targetUser) });
  });

  router.post('/auth/logout', (req, res) => {
    authService.revokeRequestToken(req);
    authService.clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.get('/auth/session', (req, res) => {
    const { user } = authService.extractUserFromRequest(req);
    if (!user) {
      return res.json({ authenticated: false, roleSwitchEnabled: ALLOW_ROLE_SWITCH });
    }
    return res.json({ authenticated: true, roleSwitchEnabled: ALLOW_ROLE_SWITCH, ...sanitizeUser(user) });
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    res.json({ ...sanitizeUser(req.user), roleSwitchEnabled: ALLOW_ROLE_SWITCH });
  });

  router.get('/authenticate', (req, res) => {
    const { user } = authService.extractUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    return res.json(user.roles);
  });

  return router;
}

module.exports = { createAuthRouter };
