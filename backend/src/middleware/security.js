const { isClerk } = require('../services/domainService');
const { HttpError } = require('../utils/validation');

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

function createLoginRateLimiter({ windowMs = 5 * 60 * 1000, maxAttempts = 60 } = {}) {
  const buckets = new Map();

  return function loginRateLimiter(req, res, next) {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const record = buckets.get(key);
    if (!record || record.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    record.count += 1;
    if (record.count > maxAttempts) {
      const retryAfter = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'Too many sign-in attempts. Please wait a moment and try again.' });
    }
    return next();
  };
}

function createAuthMiddleware(authService) {
  function requireAuth(req, res, next) {
    const { user, authScheme } = authService.extractUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    // Verify Origin on cookie-authenticated mutations to block cross-site request forgery
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (isMutation && authScheme === 'cookie' && req.headers.origin) {
      try {
        const originHost = new URL(req.headers.origin).host;
        const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        if (expectedHost && originHost !== expectedHost) {
          return res.status(403).json({ error: 'Invalid request origin' });
        }
      } catch {
        return res.status(403).json({ error: 'Invalid request origin' });
      }
    }

    req.user = user;
    req.authScheme = authScheme;
    return next();
  }

  function requireClerk(req, res, next) {
    if (!isClerk(req.user)) {
      return res.status(403).json({ error: 'Clerk role required for this action' });
    }
    return next();
  }

  return { requireAuth, requireClerk };
}

function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  return next();
}

function errorHandler(err, _req, res, _next) {
  if (err && err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Malformed JSON request body' });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error('Unhandled backend error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

module.exports = {
  securityHeaders,
  createLoginRateLimiter,
  createAuthMiddleware,
  notFoundHandler,
  errorHandler,
};
