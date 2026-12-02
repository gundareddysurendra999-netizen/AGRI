import crypto from 'crypto';

export function validatePasswordStrength(password) {
  if (typeof password !== 'string') {
    return { valid: false, message: 'Password is required' };
  }
  if (password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, message: 'Password must include at least one letter and one number' };
  }
  return { valid: true };
}

export function hashPassword(password) {
  if (!password || typeof password !== 'string') {
    throw new Error('Cannot hash empty password');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || typeof password !== 'string') return false;
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const [salt, keyHex] = parts;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function createSignedToken(user, jwtSecret, ttlSeconds = 43200) {
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('Strong JWT secret required to sign tokens');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      email: user.email,
      iat: now,
      exp: now + ttlSeconds
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', jwtSecret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function verifySignedToken(token, jwtSecret) {
  if (!token || typeof token !== 'string' || !jwtSecret) return { valid: false, reason: 'missing' };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false, reason: 'malformed' };
  const [header, payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', jwtSecret)
    .update(`${header}.${payload}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'invalid_signature' };
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || !decoded.sub || !decoded.role) {
      return { valid: false, reason: 'invalid_claims' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof decoded.exp !== 'number' || decoded.exp <= now) {
      return { valid: false, reason: 'expired' };
    }
    return { valid: true, decoded };
  } catch {
    return { valid: false, reason: 'malformed_payload' };
  }
}
