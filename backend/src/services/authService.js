const crypto = require('crypto');
const { SESSION_COOKIE, SESSION_TTL_MS } = require('../config');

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

function sanitizeUser(user) {
  return {
    username: user.username,
    displayName: user.displayName,
    title: user.title,
    company: user.company,
    roles: user.roles,
  };
}

class AuthService {
  constructor(store) {
    this.store = store;
  }

  createSession(username) {
    this.store.pruneExpiredSessions();
    const token = crypto.randomBytes(32).toString('hex');
    this.store.data.sessions.push({
      tokenHash: hashSessionToken(token),
      username,
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
    });
    this.store.save();
    return token;
  }

  deleteSession(token) {
    const db = this.store.data;
    if (!token || !Array.isArray(db.sessions)) return;
    const targetHash = hashSessionToken(token);
    const before = db.sessions.length;
    db.sessions = db.sessions.filter((s) => s.tokenHash !== targetHash);
    if (db.sessions.length !== before) {
      this.store.save();
    }
  }

  getSessionUser(token) {
    const db = this.store.data;
    if (!token || !Array.isArray(db.sessions)) return null;
    const targetHash = hashSessionToken(token);
    const record = db.sessions.find((s) => s.tokenHash === targetHash);
    if (!record) return null;
    if (record.expiresAt < Date.now()) {
      this.deleteSession(token);
      return null;
    }
    return db.users.find((u) => u.username === record.username) || null;
  }

  authenticateCredentials(username, password) {
    const user = this.store.data.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (!user || !verifyPassword(password, user)) return null;
    return user;
  }

  extractUserFromRequest(req) {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      return { user: this.getSessionUser(header.slice(7).trim()), authScheme: 'bearer' };
    }
    if (header.startsWith('Basic ')) {
      try {
        const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
        const sep = decoded.indexOf(':');
        if (sep === -1) return { user: null, authScheme: 'basic' };
        const username = decoded.slice(0, sep);
        const password = decoded.slice(sep + 1);
        const user = this.store.data.users.find((u) => u.username === username);
        if (!user || !verifyPassword(password, user)) return { user: null, authScheme: 'basic' };
        return { user, authScheme: 'basic' };
      } catch {
        return { user: null, authScheme: 'basic' };
      }
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE]) {
      return { user: this.getSessionUser(cookies[SESSION_COOKIE]), authScheme: 'cookie' };
    }
    return { user: null, authScheme: 'none' };
  }

  setSessionCookie(req, res, token) {
    const maxAge = Math.floor(SESSION_TTL_MS / 1000);
    const parts = [
      `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
      'HttpOnly',
      'Path=/',
      `Max-Age=${maxAge}`,
    ];
    if (isSecureRequest(req)) {
      parts.push('SameSite=None', 'Secure', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  clearSessionCookie(req, res) {
    const parts = [
      `${SESSION_COOKIE}=`,
      'HttpOnly',
      'Path=/',
      'Max-Age=0',
    ];
    if (isSecureRequest(req)) {
      parts.push('SameSite=None', 'Secure', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  revokeRequestToken(req) {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      this.deleteSession(header.slice(7).trim());
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE]) {
      this.deleteSession(cookies[SESSION_COOKIE]);
    }
  }
}

module.exports = {
  AuthService,
  hashPassword,
  verifyPassword,
  sanitizeUser,
};
