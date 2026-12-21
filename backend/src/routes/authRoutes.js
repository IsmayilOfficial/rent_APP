const express = require('express');
const { sanitizeUser } = require('../services/authService');
const { createLoginRateLimiter } = require('../middleware/security');
const { cleanText } = require('../utils/validation');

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
    return res.json({ token, ...sanitizeUser(user) });
  });

  router.post('/auth/logout', (req, res) => {
    authService.revokeRequestToken(req);
    authService.clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.get('/auth/session', (req, res) => {
    const { user } = authService.extractUserFromRequest(req);
    if (!user) {
      return res.json({ authenticated: false });
    }
    return res.json({ authenticated: true, ...sanitizeUser(user) });
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    res.json(sanitizeUser(req.user));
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
