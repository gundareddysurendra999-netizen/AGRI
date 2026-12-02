import { queryOne } from '../db/database.js';
import { verifySignedToken } from '../utils/auth.js';

export function createAuthMiddleware(config) {
  const attachAuthFromHeader = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return { ok: false, reason: 'missing' };
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return { ok: false, reason: 'missing' };
    }
    const result = verifySignedToken(token, config.jwtSecret);
    if (!result.valid) {
      return { ok: false, reason: result.reason };
    }
    const userRow = queryOne(`SELECT * FROM users WHERE id = ?`, [result.decoded.sub]);
    if (!userRow) {
      return { ok: false, reason: 'user_not_found' };
    }
    if (userRow.status && userRow.status.toLowerCase() !== 'active') {
      return { ok: false, reason: 'user_inactive' };
    }
    return { ok: true, decoded: result.decoded, userRow };
  };

  const optionalAuth = (req, res, next) => {
    const resAuth = attachAuthFromHeader(req);
    if (resAuth.ok) {
      req.auth = resAuth.decoded;
      req.userRow = resAuth.userRow;
    }
    next();
  };

  const authenticate = (req, res, next) => {
    const resAuth = attachAuthFromHeader(req);
    if (!resAuth.ok) {
      const msg =
        resAuth.reason === 'expired'
          ? 'Authentication token has expired'
          : resAuth.reason === 'missing'
            ? 'Authentication token is required'
            : 'Invalid authentication token';
      return res.status(401).json({ success: false, message: msg });
    }
    req.auth = resAuth.decoded;
    req.userRow = resAuth.userRow;
    next();
  };

  const requireRole = (...allowedRoles) => (req, res, next) => {
    if (!req.auth || !req.userRow) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.userRow.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: requires role ${allowedRoles.join(' or ')}`
      });
    }
    next();
  };

  return { optionalAuth, authenticate, requireRole };
}
